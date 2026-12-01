import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyBearerApiKey } from "@/lib/api-keys";
import { getTodayDateInTimeZone } from "@/lib/date";
import {
  insertWeightIfNotDuplicate,
  upsertDailyStateFromWearable,
  upsertExternalWorkoutInDb,
} from "@/lib/wearable-db";

const healthWorkoutSchema = z.object({
  externalId: z.string().min(1).max(200),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  name: z.string().min(1).max(200),
  type: z.enum(["strength", "cardio", "sport"]).optional(),
  durationMin: z.number().min(0).max(1440).optional(),
  distanceKm: z.number().min(0).max(500).optional(),
  avgHr: z.number().min(30).max(240).optional(),
  activeKcal: z.number().min(0).max(20000).optional(),
});

const healthPayloadSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  steps: z.number().min(0).max(250000).optional(),
  activeKcal: z.number().min(0).max(25000).optional(),
  sleepMinutes: z.number().min(0).max(1440).optional(),
  restingHr: z.number().min(25).max(220).optional(),
  weightKg: z.number().min(20).max(400).optional(),
  workouts: z.array(healthWorkoutSchema).max(50).optional(),
});

export async function POST(request: Request) {
  const authorized = await verifyBearerApiKey(request, "WEARABLE_API_KEY");
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger JSON-Body." }, { status: 400 });
  }

  const parsed = healthPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Ungültige Wearable-Daten.",
        issues: parsed.error.issues.slice(0, 5),
      },
      { status: 400 },
    );
  }

  const payload = parsed.data;
  const targetDate = payload.date ?? getTodayDateInTimeZone("Europe/Vienna");

  try {
    await upsertDailyStateFromWearable({
      date: targetDate,
      steps: payload.steps,
      activeKcal: payload.activeKcal,
      sleepMinutes: payload.sleepMinutes,
      restingHr: payload.restingHr,
    });

    if (typeof payload.weightKg === "number") {
      await insertWeightIfNotDuplicate(targetDate, payload.weightKg);
    }

    let workoutsUpserted = 0;
    for (const workout of payload.workouts ?? []) {
      const externalId = workout.externalId.startsWith("health:")
        ? workout.externalId
        : `health:${workout.externalId}`;

      await upsertExternalWorkoutInDb({
        externalSource: "apple_health",
        externalId,
        date: workout.date ?? targetDate,
        name: workout.name.trim(),
        workoutCategory: workout.type ?? "cardio",
        durationMinutes:
          typeof workout.durationMin === "number"
            ? Math.max(1, Math.round(workout.durationMin))
            : null,
        distanceKm: workout.distanceKm,
        avgHr: workout.avgHr,
        activeKcal: workout.activeKcal,
      });
      workoutsUpserted += 1;
    }

    return NextResponse.json({
      ok: true,
      date: targetDate,
      updatedDailyState: true,
      workoutsUpserted,
    });
  } catch (error) {
    console.error("Wearable Health Sync Fehler:", error);
    return NextResponse.json(
      { error: "Wearable-Daten konnten nicht gespeichert werden." },
      { status: 500 },
    );
  }
}
