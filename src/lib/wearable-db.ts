import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { bodyMetrics, dailyState, workouts } from "@/db/schema";
import { getDeterministicDateRecordId } from "@/lib/date";
import { round1 } from "@/lib/nutrition";
import { formatCardioNotes, parseWorkoutCardio } from "@/lib/training";

export interface ExternalWorkoutInput {
  externalSource: "apple_health" | "strava" | "garmin";
  externalId: string;
  date: string;
  name: string;
  workoutCategory: "strength" | "cardio" | "sport";
  durationMinutes: number | null;
  distanceKm?: number;
  avgHr?: number;
  activeKcal?: number;
  startedAt?: Date | null;
  endedAt?: Date | null;
  userNotes?: string;
}

/**
 * Idempotenter Upsert eines externen Workouts in Neon Postgres über `(externalSource, externalId)`.
 */
export async function upsertExternalWorkoutInDb(
  input: ExternalWorkoutInput,
): Promise<{ workoutId: string; inserted: boolean }> {
  const now = new Date();
  const existingRows = await db
    .select({ id: workouts.id })
    .from(workouts)
    .where(
      and(
        eq(workouts.externalSource, input.externalSource),
        eq(workouts.externalId, input.externalId),
      ),
    )
    .limit(1);

  const notes =
    input.workoutCategory === "strength" &&
    !input.distanceKm &&
    !input.avgHr &&
    !input.activeKcal
      ? input.userNotes?.trim() || null
      : formatCardioNotes(input.userNotes ?? "", {
          distanceKm: input.distanceKm,
          avgHr: input.avgHr,
          activeKcal: input.activeKcal,
        });

  const endedAt = input.endedAt ?? now;
  const startedAt =
    input.startedAt ??
    (input.durationMinutes && input.durationMinutes > 0
      ? new Date(endedAt.getTime() - input.durationMinutes * 60_000)
      : endedAt);

  if (existingRows.length > 0) {
    const existingId = existingRows[0].id;
    await db
      .update(workouts)
      .set({
        updatedAt: now,
        deletedAt: null,
        date: input.date,
        name: input.name,
        startedAt,
        endedAt,
        durationMinutes: input.durationMinutes,
        notes,
        externalId: input.externalId,
        externalSource: input.externalSource,
      })
      .where(eq(workouts.id, existingId));
    return { workoutId: existingId, inserted: false };
  }

  const [created] = await db
    .insert(workouts)
    .values({
      updatedAt: now,
      deletedAt: null,
      date: input.date,
      templateId: null,
      name: input.name,
      startedAt,
      endedAt,
      durationMinutes: input.durationMinutes,
      totalVolumeKg: null,
      notes,
      externalId: input.externalId,
      externalSource: input.externalSource,
    })
    .returning({ id: workouts.id });

  return { workoutId: created.id, inserted: true };
}

export interface DailyWearablePatch {
  date: string;
  steps?: number;
  activeKcal?: number;
  sleepMinutes?: number;
  restingHr?: number;
}

/**
 * Upserts `dailyState` für ein Datum mit selektiven Wearable-Feldern
 * und aktualisiert `updatedAt` + `wearableSyncedAt`, sodass Dexie beim Pull synct.
 */
export async function upsertDailyStateFromWearable(
  patch: DailyWearablePatch,
): Promise<void> {
  const now = new Date();
  const [existing] = await db
    .select()
    .from(dailyState)
    .where(eq(dailyState.date, patch.date))
    .limit(1);

  if (existing) {
    await db
      .update(dailyState)
      .set({
        updatedAt: now,
        deletedAt: null,
        wearableSyncedAt: now,
        steps:
          patch.steps !== undefined
            ? Math.max(0, Math.round(patch.steps))
            : existing.steps,
        activeKcal:
          patch.activeKcal !== undefined
            ? Math.max(0, Math.round(patch.activeKcal))
            : existing.activeKcal,
        sleepMinutes:
          patch.sleepMinutes !== undefined
            ? Math.max(0, Math.round(patch.sleepMinutes))
            : existing.sleepMinutes,
        restingHr:
          patch.restingHr !== undefined
            ? Math.max(25, Math.min(220, Math.round(patch.restingHr)))
            : existing.restingHr,
      })
      .where(eq(dailyState.id, existing.id));
    return;
  }

  await db.insert(dailyState).values({
    id: getDeterministicDateRecordId("dailyState", patch.date),
    updatedAt: now,
    deletedAt: null,
    date: patch.date,
    dayType: "strength",
    isPlannedRestDay: false,
    targetKcalOverride: null,
    steps:
      patch.steps !== undefined ? Math.max(0, Math.round(patch.steps)) : null,
    activeKcal:
      patch.activeKcal !== undefined
        ? Math.max(0, Math.round(patch.activeKcal))
        : null,
    sleepMinutes:
      patch.sleepMinutes !== undefined
        ? Math.max(0, Math.round(patch.sleepMinutes))
        : null,
    restingHr:
      patch.restingHr !== undefined
        ? Math.max(25, Math.min(220, Math.round(patch.restingHr)))
        : null,
    wearableSyncedAt: now,
  });
}

/**
 * Ergänzt optionales Gewicht in `bodyMetrics`, falls am Tag noch kein identischer Wert existiert.
 */
export async function insertWeightIfNotDuplicate(
  date: string,
  weightKg: number,
): Promise<boolean> {
  const normalizedWeight = round1(weightKg);
  if (!Number.isFinite(normalizedWeight) || normalizedWeight <= 0) {
    return false;
  }

  const existing = await db
    .select({ weightKg: bodyMetrics.weightKg })
    .from(bodyMetrics)
    .where(and(eq(bodyMetrics.date, date), isNull(bodyMetrics.deletedAt)));

  const alreadyExists = existing.some(
    (row) =>
      typeof row.weightKg === "number" &&
      Math.abs(row.weightKg - normalizedWeight) < 0.05,
  );

  if (alreadyExists) {
    return false;
  }

  await db.insert(bodyMetrics).values({
    updatedAt: new Date(),
    deletedAt: null,
    date,
    weightKg: normalizedWeight,
  });
  return true;
}

/**
 * Doppel-Kalorien-Schutz für Strava: Setzt/summiert Strava-activeKcal auf `dailyState` nur dann,
 * wenn für den Tag noch keine `wearableSyncedAt`-Tagesdaten (Apple Health / Garmin) vorliegen.
 */
export async function applyStravaActiveKcalIfNoDailyWearable(
  date: string,
): Promise<void> {
  const [stateRow] = await db
    .select()
    .from(dailyState)
    .where(eq(dailyState.date, date))
    .limit(1);

  if (stateRow?.wearableSyncedAt) {
    return;
  }

  const dayStravaWorkouts = await db
    .select()
    .from(workouts)
    .where(
      and(
        eq(workouts.date, date),
        eq(workouts.externalSource, "strava"),
        isNull(workouts.deletedAt),
      ),
    );

  let stravaKcalSum = 0;
  for (const w of dayStravaWorkouts) {
    const parsed = parseWorkoutCardio({
      id: w.id,
      updatedAt: w.updatedAt.toISOString(),
      deletedAt: w.deletedAt ? w.deletedAt.toISOString() : null,
      date: w.date,
      templateId: w.templateId,
      name: w.name,
      startedAt: w.startedAt ? w.startedAt.toISOString() : null,
      endedAt: w.endedAt ? w.endedAt.toISOString() : null,
      durationMinutes: w.durationMinutes,
      totalVolumeKg: w.totalVolumeKg,
      notes: w.notes,
      externalId: w.externalId,
      externalSource: w.externalSource,
    });
    if (parsed.cardio.activeKcal) {
      stravaKcalSum += parsed.cardio.activeKcal;
    }
  }

  if (stravaKcalSum <= 0) {
    return;
  }

  const now = new Date();
  if (!stateRow) {
    await db.insert(dailyState).values({
      id: getDeterministicDateRecordId("dailyState", date),
      updatedAt: now,
      deletedAt: null,
      date,
      dayType: "cardio",
      isPlannedRestDay: false,
      targetKcalOverride: null,
      activeKcal: Math.round(stravaKcalSum),
      steps: null,
      sleepMinutes: null,
      restingHr: null,
      wearableSyncedAt: null,
    });
    return;
  }

  const nextActiveKcal = Math.max(
    stateRow.activeKcal ?? 0,
    Math.round(stravaKcalSum),
  );
  await db
    .update(dailyState)
    .set({
      updatedAt: now,
      deletedAt: null,
      activeKcal: nextActiveKcal,
    })
    .where(eq(dailyState.id, stateRow.id));
}
