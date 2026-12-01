import { NextResponse } from "next/server";
import { getUploadsStorage } from "@/lib/storage";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key");

  try {
    if (!key || key.includes("..")) {
      return NextResponse.json(
        { error: "Parameter 'key' fehlt oder ist ungültig." },
        { status: 400 },
      );
    }

    const storage = getUploadsStorage();
    const exists = await storage.exists(key);
    if (!exists) {
      return NextResponse.json(
        { error: "Objekt nicht gefunden." },
        { status: 404 },
      );
    }

    const expiresIn = 3600;
    const signedUrl = await storage.url(key, { expiresIn });

    return NextResponse.json({
      ok: true,
      key,
      url: signedUrl,
      expiresIn,
    });
  } catch (error) {
    console.error("Object Storage URL-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Signierte URL fehlgeschlagen";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
