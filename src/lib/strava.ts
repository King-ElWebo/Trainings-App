import { getTodayDateInTimeZone } from "@/lib/date";
import { round1 } from "@/lib/nutrition";
import {
  applyStravaActiveKcalIfNoDailyWearable,
  upsertExternalWorkoutInDb,
  type ExternalWorkoutInput,
} from "@/lib/wearable-db";

export interface StravaActivity {
  id: number | string;
  name: string;
  type?: string;
  sport_type?: string;
  start_date?: string;
  start_date_local?: string;
  moving_time?: number;
  elapsed_time?: number;
  distance?: number;
  average_heartrate?: number;
  calories?: number;
  kilojoules?: number;
}

export function isStravaConfigured(): boolean {
  return Boolean(
    process.env.STRAVA_CLIENT_ID?.trim() &&
      process.env.STRAVA_CLIENT_SECRET?.trim() &&
      process.env.STRAVA_REFRESH_TOKEN?.trim(),
  );
}

/**
 * Tauscht den konfigurierten `STRAVA_REFRESH_TOKEN` gegen ein frisches Access-Token.
 */
export async function refreshStravaAccessToken(): Promise<string> {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  const refreshToken = process.env.STRAVA_REFRESH_TOKEN?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Strava ist nicht vollständig konfiguriert (STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET oder STRAVA_REFRESH_TOKEN fehlt).",
    );
  }

  const response = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `Strava Token-Refresh fehlgeschlagen (HTTP ${response.status}).`,
    );
  }

  const payload = (await response.json()) as { access_token?: unknown };
  if (typeof payload.access_token !== "string" || !payload.access_token) {
    throw new Error("Strava lieferte kein gültiges access_token.");
  }

  return payload.access_token;
}

function classifyStravaWorkoutType(
  rawType: string | undefined,
): "strength" | "cardio" | "sport" {
  const normalized = (rawType ?? "").toLowerCase();
  if (
    normalized.includes("weight") ||
    normalized.includes("strength") ||
    normalized.includes("crossfit")
  ) {
    return "strength";
  }
  if (
    normalized.includes("soccer") ||
    normalized.includes("football") ||
    normalized.includes("tennis") ||
    normalized.includes("basketball") ||
    normalized.includes("badminton") ||
    normalized.includes("squash") ||
    normalized.includes("padel") ||
    normalized.includes("hockey") ||
    normalized.includes("volleyball")
  ) {
    return "sport";
  }
  return "cardio";
}

/**
 * Mapped eine Strava-Aktivität auf unser `workouts`-Schema (inkl. Cardio-Metadaten für `formatCardioNotes`).
 */
export function mapStravaActivityToWorkout(
  activity: StravaActivity,
): ExternalWorkoutInput {
  const localDateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(
    activity.start_date_local ?? "",
  );
  const date =
    localDateMatch?.[1] ?? getTodayDateInTimeZone("Europe/Vienna");

  const durationSeconds =
    typeof activity.moving_time === "number" && activity.moving_time > 0
      ? activity.moving_time
      : typeof activity.elapsed_time === "number" && activity.elapsed_time > 0
        ? activity.elapsed_time
        : 0;

  const durationMinutes =
    durationSeconds > 0 ? Math.max(1, Math.round(durationSeconds / 60)) : null;

  const distanceKm =
    typeof activity.distance === "number" && activity.distance > 0
      ? round1(activity.distance / 1000)
      : undefined;

  const avgHr =
    typeof activity.average_heartrate === "number" &&
    activity.average_heartrate > 0
      ? Math.round(activity.average_heartrate)
      : undefined;

  const activeKcal =
    typeof activity.calories === "number" && activity.calories > 0
      ? Math.round(activity.calories)
      : typeof activity.kilojoules === "number" && activity.kilojoules > 0
        ? Math.round(activity.kilojoules)
        : undefined;

  const startedAt =
    activity.start_date && !Number.isNaN(Date.parse(activity.start_date))
      ? new Date(activity.start_date)
      : null;

  const endedAt =
    startedAt && durationMinutes
      ? new Date(startedAt.getTime() + durationMinutes * 60_000)
      : startedAt;

  const workoutCategory = classifyStravaWorkoutType(
    activity.sport_type ?? activity.type,
  );

  return {
    externalSource: "strava",
    externalId: `strava:${String(activity.id)}`,
    date,
    name: activity.name?.trim() || activity.sport_type || activity.type || "Strava Workout",
    workoutCategory,
    durationMinutes,
    distanceKm,
    avgHr,
    activeKcal,
    startedAt,
    endedAt,
  };
}

/**
 * Idempotenter Strava-Upsert inkl. Doppel-Kalorien-Schutz auf `dailyState.activeKcal`.
 */
export async function upsertStravaWorkoutInDb(
  activity: StravaActivity,
): Promise<{ workoutId: string; inserted: boolean; date: string }> {
  const mapped = mapStravaActivityToWorkout(activity);
  const result = await upsertExternalWorkoutInDb(mapped);
  await applyStravaActiveKcalIfNoDailyWearable(mapped.date);
  return { ...result, date: mapped.date };
}
