import { NextResponse } from "next/server";
import { getUploadsStorage, UPLOADS_BUCKET_NAME } from "@/lib/storage";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function sanitizeFilename(name: string): string {
  return name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80) || "file";
}

function sanitizePrefix(raw: string | null): string {
  if (!raw) return "progress";
  const cleaned = raw.replace(/[^a-zA-Z0-9/_-]+/g, "").replace(/^\/+|\/+$/g, "");
  return cleaned || "progress";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const prefix = url.searchParams.get("prefix") ?? undefined;

  try {
    const storage = getUploadsStorage();

    const listing = await storage.list({
      prefix,
      limit: 50,
    });

    const items = await Promise.all(
      listing.items.map(async (item) => ({
        key: item.key,
        size: item.size,
        contentType: item.contentType,
        lastModified: item.lastModified ?? null,
        url: await storage.url(item.key, { expiresIn: 3600 }),
      })),
    );

    return NextResponse.json({
      ok: true,
      bucket: UPLOADS_BUCKET_NAME,
      items,
    });
  } catch (error) {
    console.error("Object Storage List-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Speicher-Abruf fehlgeschlagen";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const fileEntry = formData.get("file");

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "Bitte eine Datei im Feld 'file' mitsenden." },
        { status: 400 },
      );
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Datei ist leer oder größer als 10 MB." },
        { status: 400 },
      );
    }

    const prefixValue = formData.get("prefix");
    const prefix = sanitizePrefix(
      typeof prefixValue === "string" ? prefixValue : null,
    );

    const safeName = sanitizeFilename(fileEntry.name);
    const key = `${prefix}/${crypto.randomUUID()}-${safeName}`;
    const contentType = fileEntry.type || "application/octet-stream";

    const storage = getUploadsStorage();
    const buffer = new Uint8Array(await fileEntry.arrayBuffer());
    const uploaded = await storage.upload(key, buffer, {
      contentType,
      cacheControl: "private, max-age=3600",
    });

    const signedUrl = await storage.url(uploaded.key, { expiresIn: 3600 });

    return NextResponse.json({
      ok: true,
      bucket: UPLOADS_BUCKET_NAME,
      key: uploaded.key,
      size: uploaded.size,
      contentType: uploaded.contentType,
      url: signedUrl,
    });
  } catch (error) {
    console.error("Object Storage Upload-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Upload fehlgeschlagen";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    let key = url.searchParams.get("key");

    if (!key) {
      const body = (await request.json().catch(() => null)) as {
        key?: unknown;
      } | null;
      if (body && typeof body.key === "string") {
        key = body.key;
      }
    }

    if (!key || key.includes("..")) {
      return NextResponse.json(
        { error: "Ungültiger Objekt-Key." },
        { status: 400 },
      );
    }

    const storage = getUploadsStorage();
    await storage.delete(key);

    return NextResponse.json({ ok: true, deletedKey: key });
  } catch (error) {
    console.error("Object Storage Delete-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Löschen fehlgeschlagen";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
