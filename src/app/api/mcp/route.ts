import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyBearerApiKey } from "@/lib/api-keys";
import { executeMcpTool, MCP_TOOLS } from "@/lib/mcp-tools";

export const maxDuration = 60;

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"] as const;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS, DELETE",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
};

const jsonRpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

interface JsonRpcResponsePayload {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

function makeJsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponsePayload {
  return {
    jsonrpc: "2.0",
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

async function handleJsonRpcMessage(
  rawMsg: unknown,
): Promise<JsonRpcResponsePayload | null> {
  const parsed = jsonRpcRequestSchema.safeParse(rawMsg);
  if (!parsed.success) {
    return makeJsonRpcError(null, -32600, "Invalid Request");
  }

  const req = parsed.data;
  const hasId = req.id !== undefined;
  const id = req.id ?? null;

  if (req.method === "notifications/initialized" || !hasId) {
    // Notifications erwarten im Streamable-HTTP-Transport keine Antwort-Payload
    return null;
  }

  switch (req.method) {
    case "initialize": {
      const clientVersion =
        typeof req.params?.protocolVersion === "string"
          ? req.params.protocolVersion
          : "";
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(
        clientVersion as (typeof SUPPORTED_PROTOCOL_VERSIONS)[number],
      )
        ? clientVersion
        : SUPPORTED_PROTOCOL_VERSIONS[0];

      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "personal-fitness-coach-mcp",
            version: "1.0.0",
          },
        },
      };
    }

    case "ping":
      return { jsonrpc: "2.0", id, result: {} };

    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };

    case "tools/call": {
      const toolName =
        typeof req.params?.name === "string" ? req.params.name : "";
      const toolArgs = req.params?.arguments ?? {};

      if (!toolName) {
        return makeJsonRpcError(id, -32602, "Missing tool name in params.name");
      }

      const knownTool = MCP_TOOLS.some((t) => t.name === toolName);
      if (!knownTool) {
        return makeJsonRpcError(
          id,
          -32602,
          `Unknown tool: ${toolName}`,
        );
      }

      try {
        const result = await executeMcpTool(toolName, toolArgs);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(result, null, 2),
              },
            ],
          },
        };
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : "Tool execution failed";
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({ error: msg }, null, 2),
              },
            ],
          },
        };
      }
    }

    default:
      return makeJsonRpcError(id, -32601, `Method not found: ${req.method}`);
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function GET(request: Request) {
  const authorized = await verifyBearerApiKey(request, "MCP_API_KEY");
  if (!authorized) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: CORS_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      name: "personal-fitness-coach-mcp",
      version: "1.0.0",
      transport: "stateless-streamable-http",
      toolCount: MCP_TOOLS.length,
    },
    { status: 200, headers: CORS_HEADERS },
  );
}

export async function POST(request: Request) {
  const authorized = await verifyBearerApiKey(request, "MCP_API_KEY");
  if (!authorized) {
    return NextResponse.json(
      makeJsonRpcError(null, -32001, "Unauthorized"),
      { status: 401, headers: CORS_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      makeJsonRpcError(null, -32700, "Parse error"),
      { status: 400, headers: CORS_HEADERS },
    );
  }

  if (Array.isArray(body)) {
    const responses: JsonRpcResponsePayload[] = [];
    for (const item of body) {
      const res = await handleJsonRpcMessage(item);
      if (res) responses.push(res);
    }
    if (responses.length === 0) {
      return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
    }
    return NextResponse.json(responses, { status: 200, headers: CORS_HEADERS });
  }

  const response = await handleJsonRpcMessage(body);
  if (!response) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  return NextResponse.json(response, { status: 200, headers: CORS_HEADERS });
}
