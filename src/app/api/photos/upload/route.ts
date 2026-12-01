import { put } from "@vercel/blob";
import { NextResponse } from "next/server";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json(
        {
          error:
            "BLOB_READ_WRITE_TOKEN ist nicht konfiguriert. Bitte Vercel Blob Storage anbinden und den Token in .env.local / Vercel Env Vars eintragen.",
        },
        { status: 503 },
      );
    }

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    const dateEntry = formData.get("date");

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "Bitte ein Bild im Feld 'file' mitsenden." },
        { status: 400 },
      );
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_PHOTO_BYTES) {
      return NextResponse.json(
        { error: "Bild ist leer oder größer als 8 MB." },
        { status: 400 },
      );
    }

    const rawDate = typeof dateEntry === "string" ? dateEntry.trim() : "";
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : "undated";

    const pathname = `progress-photos/${safeDate}/${crypto.randomUUID()}.jpg`;
    const blob = await put(pathname, fileEntry, {
      access: "private",
      contentType: "image/jpeg",
      addRandomSuffix: true,
    });

    return NextResponse.json({
      ok: true,
      blobPath: blob.pathname,
      url: blob.url,
    });
  } catch (error) {
    console.error("Photo-Upload-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Foto-Upload fehlgeschlagen.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
