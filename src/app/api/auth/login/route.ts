import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getSessionCookieConfig,
  signSessionToken,
  verifyAppPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  password: z.string().min(1, "Passwort erforderlich"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Bitte gib ein Passwort ein." },
        { status: 400 },
      );
    }

    if (!process.env.APP_PASSWORD || !process.env.AUTH_SECRET) {
      return NextResponse.json(
        {
          error:
            "Server-Auth ist nicht konfiguriert (APP_PASSWORD / AUTH_SECRET fehlt).",
        },
        { status: 500 },
      );
    }

    const valid = await verifyAppPassword(parsed.data.password);
    if (!valid) {
      return NextResponse.json(
        { error: "Passwort ist nicht korrekt." },
        { status: 401 },
      );
    }

    const token = await signSessionToken();
    const response = NextResponse.json({ ok: true });
    response.cookies.set(getSessionCookieConfig(token));
    return response;
  } catch {
    return NextResponse.json(
      { error: "Ungültige Anfrage." },
      { status: 400 },
    );
  }
}
