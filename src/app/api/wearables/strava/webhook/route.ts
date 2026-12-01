import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { workouts } from "@/db/schema";
import { constantTimeEquals } from "@/lib/api-keys";
import {
  isStravaConfigured,
  refreshStravaAccessToken,
  upsertStravaWorkoutInDb,
  type StravaActivity,
} from "@/lib/strava";

const stravaWebhookEventSchema = z.object({
  object_type: z.string(),
  aspect_type: z.string(),
  object_id: z.union([z.number(), z.string()]),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const verifyToken = url.searchParams.get("hub.verify_token") ?? "";
  const challenge = url.searchParams.get("hub.challenge");
  const expectedToken = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim() ?? "";

  if (
    mode !== "subscribe" ||
    !challenge ||
    !expectedToken ||
    !(await constantTimeEquals(verifyToken, expectedToken))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ "hub.challenge": challenge });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger JSON-Body." }, { status: 400 });
  }

  const parsed = stravaWebhookEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültiges Webhook-Event." }, { status: 400 });
  }

  const event = parsed.data;
  if (event.object_type !== "activity") {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const externalId = `strava:${String(event.object_id)}`;

  if (event.aspect_type === "delete") {
    const now = new Date();
    await db
      .update(workouts)
      .set({
        deletedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(workouts.externalSource, "strava"),
          eq(workouts.externalId, externalId),
        ),
      );
    return NextResponse.json({ ok: true, deleted: true });
  }

  if (event.aspect_type === "create" || event.aspect_type === "update") {
    if (!isStravaConfigured()) {
      return NextResponse.json({ ok: true, skipped: "strava_not_configured" });
    }

    try {
      const accessToken = await refreshStravaAccessToken();
      const res = await fetch(
        `https://www.strava.com/api/v3/activities/${encodeURIComponent(String(event.object_id))}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        },
      );

      if (!res.ok) {
        return NextResponse.json(
          { error: `Strava Aktivität konnte nicht geladen werden (HTTP ${res.status}).` },
          { status: 502 },
        );
      }

      const activity = (await res.json()) as StravaActivity;
      await upsertStravaWorkoutInDb(activity);
      return NextResponse.json({ ok: true, synced: true });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Strava Webhook-Verarbeitung fehlgeschlagen.";
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true, ignored: true });
}
