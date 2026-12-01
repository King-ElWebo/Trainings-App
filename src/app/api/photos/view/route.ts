import { get } from "@vercel/blob";
import { NextResponse } from "next/server";

function isAllowedBlobPath(rawPath: string): boolean {
  if (!rawPath || rawPath.includes("..")) return false;
  if (rawPath.startsWith("progress-photos/")) return true;

  try {
    const parsed = new URL(rawPath);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.endsWith(".blob.vercel-storage.com") &&
      parsed.pathname.startsWith("/progress-photos/")
    );
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "";

  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json(
        { error: "BLOB_READ_WRITE_TOKEN ist nicht konfiguriert." },
        { status: 503 },
      );
    }

    if (!isAllowedBlobPath(path)) {
      return NextResponse.json(
        { error: "Ungültiger Foto-Pfad." },
        { status: 400 },
      );
    }

    const result = await get(path, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return NextResponse.json(
        { error: "Foto nicht gefunden." },
        { status: 404 },
      );
    }

    return new Response(result.stream, {
      status: 200,
      headers: {
        "Content-Type": result.blob.contentType || "image/jpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    console.error("Photo-Proxy-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Foto konnte nicht geladen werden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
