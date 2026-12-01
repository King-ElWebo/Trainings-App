import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isStravaConfigured,
  refreshStravaAccessToken,
  upsertStravaWorkoutInDb,
  type StravaActivity,
} from "@/lib/strava";

const stravaSyncRequestSchema = z.object({
  days: z.number().int().min(1).max(60).optional(),
});

export async function POST(request: Request) {
  if (!isStravaConfigured()) {
    return NextResponse.json(
      {
        error:
          "Strava ist nicht konfiguriert (STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN in den Env-Variablen setzen).",
      },
      { status: 503 },
    );
  }

  let days = 14;
  try {
    const rawText = await request.text();
    if (rawText.trim()) {
      const parsed = stravaSyncRequestSchema.safeParse(JSON.parse(rawText));
      if (parsed.success && parsed.data.days) {
        days = parsed.data.days;
      }
    }
  } catch {
    return NextResponse.json({ error: "Ungültiger JSON-Body." }, { status: 400 });
  }

  try {
    const accessToken = await refreshStravaAccessToken();
    const afterEpoch = Math.floor(Date.now() / 1000) - days * 24 * 60 * 60;

    const stravaRes = await fetch(
      `https://www.strava.com/api/v3/athlete/activities?after=${afterEpoch}&per_page=100`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        cache: "no-store",
      },
    );

    if (!stravaRes.ok) {
      return NextResponse.json(
        { error: `Strava API-Fehler (HTTP ${stravaRes.status}).` },
        { status: 502 },
      );
    }

    const activities = (await stravaRes.json()) as StravaActivity[];
    if (!Array.isArray(activities)) {
      return NextResponse.json(
        { error: "Unerwartetes Strava-Antwortformat." },
        { status: 502 },
      );
    }

    let imported = 0;
    let skipped = 0;

    for (const activity of activities) {
      if (!activity || !activity.id) {
        skipped += 1;
        continue;
      }
      const res = await upsertStravaWorkoutInDb(activity);
      if (res.inserted) {
        imported += 1;
      } else {
        skipped += 1;
      }
    }

    return NextResponse.json({
      ok: true,
      imported,
      skipped,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Strava-Synchronisation fehlgeschlagen.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
