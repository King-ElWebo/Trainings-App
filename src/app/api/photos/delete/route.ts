import { del } from "@vercel/blob";
import { NextResponse } from "next/server";
import { z } from "zod";

const deleteSchema = z.object({
  blobPath: z.string().min(1),
});

function isAllowedDeletePath(rawPath: string): boolean {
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

export async function POST(request: Request) {
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json(
        { error: "BLOB_READ_WRITE_TOKEN ist nicht konfiguriert." },
        { status: 503 },
      );
    }

    const raw = await request.json();
    const parsed = deleteSchema.safeParse(raw);
    if (!parsed.success || !isAllowedDeletePath(parsed.data.blobPath)) {
      return NextResponse.json(
        { error: "Ungültiger blobPath." },
        { status: 400 },
      );
    }

    await del(parsed.data.blobPath);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Photo-Delete-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Foto konnte nicht gelöscht werden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
