import { connection, NextResponse } from "next/server";
import { MCP_TOOLS } from "@/lib/mcp-tools";
import { isStravaConfigured } from "@/lib/strava";

export async function GET() {
  await connection();
  return NextResponse.json({
    ok: true,
    mcpConfigured: Boolean(process.env.MCP_API_KEY?.trim()),
    wearableConfigured: Boolean(process.env.WEARABLE_API_KEY?.trim()),
    stravaConfigured: isStravaConfigured(),
    toolCount: MCP_TOOLS.length,
    tools: MCP_TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description,
    })),
  });
}
