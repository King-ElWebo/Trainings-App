import { and, gte, inArray, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import type {
  LocalBodyMetric,
  LocalDailyCheckin,
  LocalDailyState,
  LocalExercise,
  LocalFoodLog,
  LocalUserSettings,
  LocalWorkout,
  LocalWorkoutSet,
} from "@/db/local";
import {
  bodyMetrics,
  dailyCheckins,
  dailyState,
  exercises,
  foodLogs,
  userSettings,
  workoutSets,
  workouts,
} from "@/db/schema";
import { computeWeightTrend } from "@/lib/body-metrics";
import {
  computeEffectiveTargets,
  normalizeDayType,
} from "@/lib/calorie-targets";
import { getTodayDateInTimeZone, shiftLocalDate } from "@/lib/date";
import { MICRO_FIELDS, round1, round2, sumMicros } from "@/lib/nutrition";
import { estimate1RM } from "@/lib/progressive-overload";
import { calculateSmartStreak } from "@/lib/streak";
import {
  computeWeeklyMuscleVolume,
  parseWorkoutCardio,
} from "@/lib/training";

// ============================================================================
// MCP Tool Definitionen (JSON Schema)
// ============================================================================

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "get_weekly_summary",
    description:
      "Aggregiert Tages- und Wochenwerte für Ernährung (kcal, Makros, Ballaststoffe, Ziel-Abweichung), Körpergewicht + 7-Tage-Trend, Wearables (Schritte, Schlaf, Ruhepuls), Workouts, Muskelgruppen-Volumen und Streak.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Anzahl Tage rückwärts inkl. endDate (Default 7, max 90).",
          minimum: 1,
          maximum: 90,
        },
        endDate: {
          type: "string",
          description: "Enddatum im Format YYYY-MM-DD (Default: heute Europe/Vienna).",
        },
      },
    },
  },
  {
    name: "correlate_performance_and_nutrition",
    description:
      "Erstellt eine datengetriebene Zeitreihe, Wochen-Buckets (Ø kcal vs. 7T-Gewichtstrend → implizites Defizit/Überschuss) und erkannte Regenerations-/Performance-Signale über 4–26 Wochen.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Analysefenster in Tagen (Default 28, max 180).",
          minimum: 7,
          maximum: 180,
        },
      },
    },
  },
  {
    name: "get_daily_notes_and_checkins",
    description:
      "Liefert chronologisch alle Daily Check-Ins (Energie, Hunger, Stress, Muskelkater, Verdauung, Stimmung, Notizen), Schlafdauer, Gewichts-Notizen und Workout-Notizen inkl. Durchschnitten.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Zeitraum in Tagen (Default 28, max 180).",
          minimum: 1,
          maximum: 180,
        },
      },
    },
  },
  {
    name: "get_training_progression",
    description:
      "Zeigt Übungshistorie, Arbeitssätze, geschätztes Epley-1RM, Tonnage, 1RM-Progression und aktuelles Wochenvolumen pro Muskelgruppe.",
    inputSchema: {
      type: "object",
      properties: {
        exerciseName: {
          type: "string",
          description: "Optionaler Teilname einer Übung (case-insensitiv).",
        },
        days: {
          type: "integer",
          description: "Zeitraum in Tagen (Default 56, max 365).",
          minimum: 7,
          maximum: 365,
        },
      },
    },
  },
  {
    name: "get_nutrition_breakdown",
    description:
      "Analysiert Makros nach Tagestyp (Ruhetag, Kraft, Ausdauer, Spieltag), Mikronährstoff-Deckung vs. Tagesziele und die Top-15 meistgeloggten Lebensmittel/Rezepte.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Zeitraum in Tagen (Default 14, max 90).",
          minimum: 1,
          maximum: 90,
        },
      },
    },
  },
  {
    name: "get_coaching_snapshot",
    description:
      "Kompaktes All-in-One Coaching-Briefing (Einstellungen, Wochen-Buckets, Check-In-Trends, Top-Übungs-Progressionen, Muskelvolumen, Wearables und Mikronährstoff-Lücken).",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Analysefenster in Tagen (Default 28, max 180).",
          minimum: 7,
          maximum: 180,
        },
      },
    },
  },
];

// ============================================================================
// Drizzle → Local* Serialisierung (wiederverwendbar für alle Domain-Helper)
// ============================================================================

function toLocalUserSettings(
  row: typeof userSettings.$inferSelect | undefined,
): LocalUserSettings | undefined {
  if (!row) return undefined;
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    calorieMode: row.calorieMode,
    fixedTargets: row.fixedTargets,
    dayTypeTargets: row.dayTypeTargets,
    activityBurnFactor: row.activityBurnFactor,
    plannedRestWeekdays: row.plannedRestWeekdays,
    microTargets: row.microTargets,
  };
}

function toLocalDailyState(row: typeof dailyState.$inferSelect): LocalDailyState {
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    date: row.date,
    dayType: row.dayType,
    isPlannedRestDay: row.isPlannedRestDay,
    targetKcalOverride: row.targetKcalOverride,
    activeKcal: row.activeKcal,
    steps: row.steps,
    sleepMinutes: row.sleepMinutes,
    restingHr: row.restingHr,
    wearableSyncedAt: row.wearableSyncedAt
      ? row.wearableSyncedAt.toISOString()
      : null,
  };
}

function toLocalFoodLog(row: typeof foodLogs.$inferSelect): LocalFoodLog {
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    date: row.date,
    mealSlot: row.mealSlot,
    productId: row.productId,
    recipeId: row.recipeId,
    mealGroupId: row.mealGroupId,
    mealGroupLabel: row.mealGroupLabel,
    nameSnapshot: row.nameSnapshot,
    amountG: row.amountG,
    kcal: row.kcal,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    fiber: row.fiber,
    sugar: row.sugar,
    salt: row.salt,
    micros: row.micros,
    loggedVia: row.loggedVia,
  };
}

function toLocalBodyMetric(row: typeof bodyMetrics.$inferSelect): LocalBodyMetric {
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    date: row.date,
    weightKg: row.weightKg,
    bodyFatPct: row.bodyFatPct,
    waistCm: row.waistCm,
    chestCm: row.chestCm,
    armCm: row.armCm,
    thighCm: row.thighCm,
    notes: row.notes,
  };
}

function toLocalDailyCheckin(
  row: typeof dailyCheckins.$inferSelect,
): LocalDailyCheckin {
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    date: row.date,
    energy: row.energy,
    hunger: row.hunger,
    stress: row.stress,
    soreness: row.soreness,
    digestion: row.digestion,
    mood: row.mood,
    notes: row.notes,
  };
}

function toLocalExercise(row: typeof exercises.$inferSelect): LocalExercise {
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    name: row.name,
    muscleGroup: row.muscleGroup,
    equipment: row.equipment,
    isCompound: row.isCompound,
    notes: row.notes,
    externalId: row.externalId,
  };
}

function toLocalWorkout(row: typeof workouts.$inferSelect): LocalWorkout {
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    date: row.date,
    templateId: row.templateId,
    name: row.name,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    durationMinutes: row.durationMinutes,
    totalVolumeKg: row.totalVolumeKg,
    notes: row.notes,
    externalId: row.externalId,
    externalSource: row.externalSource,
  };
}

function toLocalWorkoutSet(row: typeof workoutSets.$inferSelect): LocalWorkoutSet {
  return {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    workoutId: row.workoutId,
    exerciseId: row.exerciseId,
    setIndex: row.setIndex,
    setType: row.setType,
    weightKg: row.weightKg,
    reps: row.reps,
    rpe: row.rpe,
    rir: row.rir,
    isCompleted: row.isCompleted,
    notes: row.notes,
  };
}

function avgOrNull(values: number[], decimals = 1): number | null {
  if (values.length === 0) return null;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  if (decimals === 0) return Math.round(mean);
  if (decimals === 2) return round2(mean);
  return round1(mean);
}

function enumerateDates(startDate: string, endDate: string): string[] {
  const result: string[] = [];
  let cursor = startDate;
  for (let guard = 0; guard < 400 && cursor <= endDate; guard++) {
    result.push(cursor);
    cursor = shiftLocalDate(cursor, 1);
  }
  return result;
}

async function fetchActiveUserSettings(): Promise<LocalUserSettings | undefined> {
  const rows = await db
    .select()
    .from(userSettings)
    .where(isNull(userSettings.deletedAt))
    .limit(1);
  return toLocalUserSettings(rows[0]);
}

async function fetchWorkoutSetsForWorkouts(
  workoutIds: string[],
): Promise<LocalWorkoutSet[]> {
  if (workoutIds.length === 0) return [];
  const rows = await db
    .select()
    .from(workoutSets)
    .where(
      and(
        inArray(workoutSets.workoutId, workoutIds),
        isNull(workoutSets.deletedAt),
      ),
    );
  return rows.map(toLocalWorkoutSet);
}

// ============================================================================
// Tool 1: get_weekly_summary
// ============================================================================

const weeklySummaryArgsSchema = z.object({
  days: z.number().int().min(1).max(90).optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export async function getWeeklySummary(rawArgs: unknown) {
  const parsed = weeklySummaryArgsSchema.parse(rawArgs ?? {});
  const days = parsed.days ?? 7;
  const endDate = parsed.endDate ?? getTodayDateInTimeZone("Europe/Vienna");
  const startDate = shiftLocalDate(endDate, -(days - 1));
  const metricLookbackStart = shiftLocalDate(startDate, -7);
  const workoutLookbackStart =
    startDate < shiftLocalDate(endDate, -14)
      ? startDate
      : shiftLocalDate(endDate, -14);

  const [
    settings,
    stateRows,
    logRows,
    metricRows,
    checkinRows,
    workoutRows,
    exerciseRows,
  ] = await Promise.all([
    fetchActiveUserSettings(),
    db
      .select()
      .from(dailyState)
      .where(
        and(
          gte(dailyState.date, shiftLocalDate(endDate, -60)),
          lte(dailyState.date, endDate),
          isNull(dailyState.deletedAt),
        ),
      ),
    db
      .select()
      .from(foodLogs)
      .where(
        and(
          gte(foodLogs.date, shiftLocalDate(endDate, -60)),
          lte(foodLogs.date, endDate),
          isNull(foodLogs.deletedAt),
        ),
      ),
    db
      .select()
      .from(bodyMetrics)
      .where(
        and(
          gte(bodyMetrics.date, metricLookbackStart),
          lte(bodyMetrics.date, endDate),
          isNull(bodyMetrics.deletedAt),
        ),
      ),
    db
      .select()
      .from(dailyCheckins)
      .where(
        and(
          gte(dailyCheckins.date, shiftLocalDate(endDate, -60)),
          lte(dailyCheckins.date, endDate),
          isNull(dailyCheckins.deletedAt),
        ),
      ),
    db
      .select()
      .from(workouts)
      .where(
        and(
          gte(workouts.date, workoutLookbackStart),
          lte(workouts.date, endDate),
          isNull(workouts.deletedAt),
        ),
      ),
    db.select().from(exercises).where(isNull(exercises.deletedAt)),
  ]);

  const states = stateRows.map(toLocalDailyState);
  const logs = logRows.map(toLocalFoodLog);
  const metrics = metricRows.map(toLocalBodyMetric);
  const checkins = checkinRows.map(toLocalDailyCheckin);
  const localWorkouts = workoutRows.map(toLocalWorkout);
  const localExercises = exerciseRows.map(toLocalExercise);
  const localSets = await fetchWorkoutSetsForWorkouts(
    localWorkouts.map((w) => w.id),
  );

  const stateByDate = new Map(states.map((s) => [s.date, s]));
  const logsInRange = logs.filter(
    (l) => l.date >= startDate && l.date <= endDate,
  );

  const dailyLogAgg = new Map<
    string,
    {
      kcal: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number;
    }
  >();

  for (const log of logsInRange) {
    const prev = dailyLogAgg.get(log.date) ?? {
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
    };
    dailyLogAgg.set(log.date, {
      kcal: prev.kcal + log.kcal,
      protein: prev.protein + log.protein,
      carbs: prev.carbs + log.carbs,
      fat: prev.fat + log.fat,
      fiber: prev.fiber + log.fiber,
    });
  }

  const loggedDates = Array.from(dailyLogAgg.keys()).sort();
  const targetKcalList: number[] = [];
  const deltaKcalList: number[] = [];

  for (const d of loggedDates) {
    const dayAgg = dailyLogAgg.get(d)!;
    const eff = computeEffectiveTargets(settings, stateByDate.get(d));
    targetKcalList.push(eff.effectiveTargets.kcal);
    deltaKcalList.push(Math.round(dayAgg.kcal - eff.effectiveTargets.kcal));
  }

  // Gewicht & 7-Tage-Trend
  const trendSummary = computeWeightTrend(metrics);
  const weightsInWindow = trendSummary.points.filter(
    (p) => p.date >= startDate && p.date <= endDate,
  );
  const weightTrendStart = weightsInWindow[0]?.movingAvg7d ?? null;
  const weightTrendEnd =
    weightsInWindow[weightsInWindow.length - 1]?.movingAvg7d ?? null;
  const weightTrendDeltaKg =
    weightTrendStart !== null && weightTrendEnd !== null
      ? round2(weightTrendEnd - weightTrendStart)
      : null;

  // Wearables im Fenster
  const statesInRange = states.filter(
    (s) => s.date >= startDate && s.date <= endDate,
  );
  const stepsValues = statesInRange
    .map((s) => s.steps)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const sleepHourValues = statesInRange
    .map((s) => s.sleepMinutes)
    .filter((v): v is number => typeof v === "number" && v > 0)
    .map((m) => round2(m / 60));
  const restingHrValues = statesInRange
    .map((s) => s.restingHr)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const activeKcalValues = statesInRange
    .map((s) => s.activeKcal)
    .filter((v): v is number => typeof v === "number" && v > 0);

  // Workouts im Fenster
  const workoutsInRange = localWorkouts.filter(
    (w) => w.date >= startDate && w.date <= endDate && w.endedAt !== null,
  );
  let strengthCount = 0;
  let cardioCount = 0;
  for (const w of workoutsInRange) {
    const cardioParsed = parseWorkoutCardio(w);
    if (
      cardioParsed.isCardio ||
      w.externalSource === "strava" ||
      w.externalSource === "apple_health"
    ) {
      if ((w.totalVolumeKg ?? 0) > 0) strengthCount += 1;
      else cardioCount += 1;
    } else {
      strengthCount += 1;
    }
  }

  const weeklyMuscleVolume = computeWeeklyMuscleVolume({
    referenceDate: endDate,
    workouts: localWorkouts,
    sets: localSets,
    exercises: localExercises,
  }).filter((row) => row.totalSets > 0 || row.prevWeekTotalSets > 0);

  const streak = calculateSmartStreak({
    today: endDate,
    foodLogs: logs,
    dailyCheckins: checkins,
    dailyStates: states,
    plannedRestWeekdays: settings?.plannedRestWeekdays ?? [],
  });

  return {
    period: { startDate, endDate, days },
    nutrition: {
      loggedDays: loggedDates.length,
      avgKcal: avgOrNull(
        loggedDates.map((d) => dailyLogAgg.get(d)!.kcal),
        0,
      ),
      avgTargetKcal: avgOrNull(targetKcalList, 0),
      avgKcalDelta: avgOrNull(deltaKcalList, 0),
      avgProteinG: avgOrNull(loggedDates.map((d) => dailyLogAgg.get(d)!.protein)),
      avgCarbsG: avgOrNull(loggedDates.map((d) => dailyLogAgg.get(d)!.carbs)),
      avgFatG: avgOrNull(loggedDates.map((d) => dailyLogAgg.get(d)!.fat)),
      avgFiberG: avgOrNull(loggedDates.map((d) => dailyLogAgg.get(d)!.fiber)),
    },
    bodyWeight: {
      measurementsInWindow: weightsInWindow.length,
      avgWeightKg: avgOrNull(weightsInWindow.map((p) => p.weightKg), 2),
      trend7dStartKg: weightTrendStart,
      trend7dEndKg: weightTrendEnd,
      trend7dDeltaKg: weightTrendDeltaKg,
    },
    wearables: {
      avgSteps: avgOrNull(stepsValues, 0),
      avgSleepHours: avgOrNull(sleepHourValues, 2),
      avgRestingHr: avgOrNull(restingHrValues, 0),
      avgActiveKcal: avgOrNull(activeKcalValues, 0),
    },
    training: {
      totalWorkouts: workoutsInRange.length,
      strengthWorkouts: strengthCount,
      cardioWorkouts: cardioCount,
      weeklyMuscleVolume,
    },
    streak,
  };
}

// ============================================================================
// Tool 2: correlate_performance_and_nutrition
// ============================================================================

const daysOnlyArgsSchema = z.object({
  days: z.number().int().min(1).max(180).optional(),
});

export async function correlatePerformanceAndNutrition(rawArgs: unknown) {
  const parsed = daysOnlyArgsSchema.parse(rawArgs ?? {});
  const days = parsed.days ?? 28;
  const endDate = getTodayDateInTimeZone("Europe/Vienna");
  const startDate = shiftLocalDate(endDate, -(days - 1));
  const metricLookbackStart = shiftLocalDate(startDate, -7);

  const [
    settings,
    stateRows,
    logRows,
    metricRows,
    checkinRows,
    workoutRows,
  ] = await Promise.all([
    fetchActiveUserSettings(),
    db
      .select()
      .from(dailyState)
      .where(
        and(
          gte(dailyState.date, startDate),
          lte(dailyState.date, endDate),
          isNull(dailyState.deletedAt),
        ),
      ),
    db
      .select()
      .from(foodLogs)
      .where(
        and(
          gte(foodLogs.date, startDate),
          lte(foodLogs.date, endDate),
          isNull(foodLogs.deletedAt),
        ),
      ),
    db
      .select()
      .from(bodyMetrics)
      .where(
        and(
          gte(bodyMetrics.date, metricLookbackStart),
          lte(bodyMetrics.date, endDate),
          isNull(bodyMetrics.deletedAt),
        ),
      ),
    db
      .select()
      .from(dailyCheckins)
      .where(
        and(
          gte(dailyCheckins.date, startDate),
          lte(dailyCheckins.date, endDate),
          isNull(dailyCheckins.deletedAt),
        ),
      ),
    db
      .select()
      .from(workouts)
      .where(
        and(
          gte(workouts.date, startDate),
          lte(workouts.date, endDate),
          isNull(workouts.deletedAt),
        ),
      ),
  ]);

  const states = stateRows.map(toLocalDailyState);
  const logs = logRows.map(toLocalFoodLog);
  const metrics = metricRows.map(toLocalBodyMetric);
  const checkins = checkinRows.map(toLocalDailyCheckin);
  const localWorkouts = workoutRows.map(toLocalWorkout).filter((w) => w.endedAt !== null);
  const localSets = await fetchWorkoutSetsForWorkouts(
    localWorkouts.map((w) => w.id),
  );

  const stateByDate = new Map(states.map((s) => [s.date, s]));
  const checkinByDate = new Map(checkins.map((c) => [c.date, c]));
  const trendSummary = computeWeightTrend(metrics);
  const weightPointByDate = new Map(
    trendSummary.points.map((p) => [p.date, p]),
  );

  const foodByDate = new Map<
    string,
    { kcal: number; protein: number; carbs: number; fat: number }
  >();
  for (const log of logs) {
    const prev = foodByDate.get(log.date) ?? {
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
    };
    foodByDate.set(log.date, {
      kcal: prev.kcal + log.kcal,
      protein: prev.protein + log.protein,
      carbs: prev.carbs + log.carbs,
      fat: prev.fat + log.fat,
    });
  }

  const setsByWorkout = new Map<string, LocalWorkoutSet[]>();
  for (const s of localSets) {
    const list = setsByWorkout.get(s.workoutId) ?? [];
    list.push(s);
    setsByWorkout.set(s.workoutId, list);
  }

  const workoutsByDate = new Map<string, LocalWorkout[]>();
  for (const w of localWorkouts) {
    const list = workoutsByDate.get(w.date) ?? [];
    list.push(w);
    workoutsByDate.set(w.date, list);
  }

  const dates = enumerateDates(startDate, endDate);
  const series = dates.map((d) => {
    const st = stateByDate.get(d);
    const ch = checkinByDate.get(d);
    const food = foodByDate.get(d);
    const wp = weightPointByDate.get(d);
    const eff = computeEffectiveTargets(settings, st);
    const dayWorkouts = workoutsByDate.get(d) ?? [];

    let workingSets = 0;
    let tonnageKg = 0;
    const rpeValues: number[] = [];

    for (const w of dayWorkouts) {
      const wSets = (setsByWorkout.get(w.id) ?? []).filter(
        (s) => s.isCompleted && s.setType !== "warmup",
      );
      workingSets += wSets.length;
      tonnageKg += w.totalVolumeKg ?? 0;
      for (const s of wSets) {
        if (typeof s.rpe === "number" && Number.isFinite(s.rpe)) {
          rpeValues.push(s.rpe);
        }
      }
    }

    return {
      date: d,
      dayType: normalizeDayType(st?.dayType),
      kcal: food ? Math.round(food.kcal) : null,
      proteinG: food ? round1(food.protein) : null,
      carbsG: food ? round1(food.carbs) : null,
      fatG: food ? round1(food.fat) : null,
      targetKcal: eff.effectiveTargets.kcal,
      kcalDelta: food ? Math.round(food.kcal - eff.effectiveTargets.kcal) : null,
      weightKg: wp?.weightKg ?? null,
      trend7dKg: wp?.movingAvg7d ?? null,
      steps: st?.steps ?? null,
      sleepHours:
        typeof st?.sleepMinutes === "number" && st.sleepMinutes > 0
          ? round2(st.sleepMinutes / 60)
          : null,
      restingHr: st?.restingHr ?? null,
      energy: ch?.energy ?? null,
      hunger: ch?.hunger ?? null,
      stress: ch?.stress ?? null,
      soreness: ch?.soreness ?? null,
      digestion: ch?.digestion ?? null,
      mood: ch?.mood ?? null,
      workoutCount: dayWorkouts.length,
      workoutVolumeSets: workingSets,
      workoutTonnageKg: round1(tonnageKg),
      avgRpe: avgOrNull(rpeValues),
    };
  });

  // Wochen-Buckets (7-Tage-Blöcke)
  const weeklyBuckets: Array<{
    weekIndex: number;
    startDate: string;
    endDate: string;
    loggedFoodDays: number;
    avgKcal: number | null;
    avgTargetKcal: number | null;
    avgProteinG: number | null;
    trend7dStartKg: number | null;
    trend7dEndKg: number | null;
    trendDeltaKg: number | null;
    estimatedDailyBalanceKcal: number | null;
    avgEnergy: number | null;
    avgHunger: number | null;
    avgStress: number | null;
    avgSoreness: number | null;
    avgSleepHours: number | null;
    totalWorkouts: number;
    totalWorkingSets: number;
    totalTonnageKg: number;
  }> = [];

  for (let i = 0; i < series.length; i += 7) {
    const chunk = series.slice(i, i + 7);
    const trends = chunk
      .map((c) => c.trend7dKg)
      .filter((v): v is number => v !== null);
    const tStart = trends[0] ?? null;
    const tEnd = trends[trends.length - 1] ?? null;
    const tDelta =
      tStart !== null && tEnd !== null ? round2(tEnd - tStart) : null;
    const estimatedDailyBalanceKcal =
      tDelta !== null && chunk.length > 0
        ? Math.round((tDelta * 7700) / Math.max(1, chunk.length))
        : null;

    weeklyBuckets.push({
      weekIndex: Math.floor(i / 7) + 1,
      startDate: chunk[0].date,
      endDate: chunk[chunk.length - 1].date,
      loggedFoodDays: chunk.filter((c) => c.kcal !== null).length,
      avgKcal: avgOrNull(
        chunk.map((c) => c.kcal).filter((v): v is number => v !== null),
        0,
      ),
      avgTargetKcal: avgOrNull(
        chunk.map((c) => c.targetKcal),
        0,
      ),
      avgProteinG: avgOrNull(
        chunk.map((c) => c.proteinG).filter((v): v is number => v !== null),
      ),
      trend7dStartKg: tStart,
      trend7dEndKg: tEnd,
      trendDeltaKg: tDelta,
      estimatedDailyBalanceKcal,
      avgEnergy: avgOrNull(
        chunk.map((c) => c.energy).filter((v): v is number => v !== null),
      ),
      avgHunger: avgOrNull(
        chunk.map((c) => c.hunger).filter((v): v is number => v !== null),
      ),
      avgStress: avgOrNull(
        chunk.map((c) => c.stress).filter((v): v is number => v !== null),
      ),
      avgSoreness: avgOrNull(
        chunk.map((c) => c.soreness).filter((v): v is number => v !== null),
      ),
      avgSleepHours: avgOrNull(
        chunk.map((c) => c.sleepHours).filter((v): v is number => v !== null),
        2,
      ),
      totalWorkouts: chunk.reduce((acc, c) => acc + c.workoutCount, 0),
      totalWorkingSets: chunk.reduce((acc, c) => acc + c.workoutVolumeSets, 0),
      totalTonnageKg: round1(
        chunk.reduce((acc, c) => acc + c.workoutTonnageKg, 0),
      ),
    });
  }

  // Signale & Auffälligkeiten
  const loggedFoodRows = series.filter((s) => s.kcal !== null);
  const compliantDays = loggedFoodRows.filter(
    (s) => Math.abs((s.kcal ?? 0) - s.targetKcal) <= s.targetKcal * 0.1,
  );
  const calorieCompliancePct =
    loggedFoodRows.length > 0
      ? Math.round((compliantDays.length / loggedFoodRows.length) * 100)
      : null;

  const lowSleepWorkoutDays = series.filter(
    (s) =>
      s.workoutCount > 0 &&
      ((s.sleepHours !== null && s.sleepHours < 6.5) ||
        (s.energy !== null && s.energy <= 2)),
  );
  const normalWorkoutDays = series.filter(
    (s) =>
      s.workoutCount > 0 &&
      !lowSleepWorkoutDays.some((low) => low.date === s.date),
  );

  return {
    period: { startDate, endDate, days },
    weeklyBuckets,
    signals: {
      calorieCompliancePct,
      loggedFoodDays: loggedFoodRows.length,
      lowSleepOrLowEnergyWorkoutDays: lowSleepWorkoutDays.length,
      avgRpeLowRecoveryDays: avgOrNull(
        lowSleepWorkoutDays
          .map((d) => d.avgRpe)
          .filter((v): v is number => v !== null),
      ),
      avgRpeNormalDays: avgOrNull(
        normalWorkoutDays
          .map((d) => d.avgRpe)
          .filter((v): v is number => v !== null),
      ),
    },
    dailySeries: series,
  };
}

// ============================================================================
// Tool 3: get_daily_notes_and_checkins
// ============================================================================

export async function getDailyNotesAndCheckins(rawArgs: unknown) {
  const parsed = daysOnlyArgsSchema.parse(rawArgs ?? {});
  const days = parsed.days ?? 28;
  const endDate = getTodayDateInTimeZone("Europe/Vienna");
  const startDate = shiftLocalDate(endDate, -(days - 1));

  const [checkinRows, stateRows, metricRows, workoutRows] = await Promise.all([
    db
      .select()
      .from(dailyCheckins)
      .where(
        and(
          gte(dailyCheckins.date, startDate),
          lte(dailyCheckins.date, endDate),
          isNull(dailyCheckins.deletedAt),
        ),
      ),
    db
      .select()
      .from(dailyState)
      .where(
        and(
          gte(dailyState.date, startDate),
          lte(dailyState.date, endDate),
          isNull(dailyState.deletedAt),
        ),
      ),
    db
      .select()
      .from(bodyMetrics)
      .where(
        and(
          gte(bodyMetrics.date, startDate),
          lte(bodyMetrics.date, endDate),
          isNull(bodyMetrics.deletedAt),
        ),
      ),
    db
      .select()
      .from(workouts)
      .where(
        and(
          gte(workouts.date, startDate),
          lte(workouts.date, endDate),
          isNull(workouts.deletedAt),
        ),
      ),
  ]);

  const checkins = checkinRows
    .map(toLocalDailyCheckin)
    .sort((a, b) => a.date.localeCompare(b.date));
  const stateByDate = new Map(
    stateRows.map((s) => [s.date, toLocalDailyState(s)]),
  );

  const averages = {
    energy: avgOrNull(
      checkins
        .map((c) => c.energy)
        .filter((v): v is number => typeof v === "number"),
    ),
    hunger: avgOrNull(
      checkins
        .map((c) => c.hunger)
        .filter((v): v is number => typeof v === "number"),
    ),
    stress: avgOrNull(
      checkins
        .map((c) => c.stress)
        .filter((v): v is number => typeof v === "number"),
    ),
    soreness: avgOrNull(
      checkins
        .map((c) => c.soreness)
        .filter((v): v is number => typeof v === "number"),
    ),
    digestion: avgOrNull(
      checkins
        .map((c) => c.digestion)
        .filter((v): v is number => typeof v === "number"),
    ),
    mood: avgOrNull(
      checkins
        .map((c) => c.mood)
        .filter((v): v is number => typeof v === "number"),
    ),
    sleepHours: avgOrNull(
      Array.from(stateByDate.values())
        .map((s) => s.sleepMinutes)
        .filter((v): v is number => typeof v === "number" && v > 0)
        .map((m) => m / 60),
      2,
    ),
  };

  return {
    period: { startDate, endDate, days },
    averages,
    checkins: checkins.map((c) => {
      const st = stateByDate.get(c.date);
      return {
        date: c.date,
        energy: c.energy,
        hunger: c.hunger,
        stress: c.stress,
        soreness: c.soreness,
        digestion: c.digestion,
        mood: c.mood,
        sleepHours:
          typeof st?.sleepMinutes === "number" && st.sleepMinutes > 0
            ? round2(st.sleepMinutes / 60)
            : null,
        notes: c.notes,
      };
    }),
    bodyMetricNotes: metricRows
      .filter((m) => m.notes && m.notes.trim().length > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((m) => ({
        date: m.date,
        weightKg: m.weightKg,
        notes: m.notes,
      })),
    workoutNotes: workoutRows
      .filter((w) => w.endedAt !== null)
      .map(toLocalWorkout)
      .map((w) => ({
        date: w.date,
        name: w.name,
        userNotes: parseWorkoutCardio(w).userNotes,
      }))
      .filter((w) => w.userNotes.length > 0)
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

// ============================================================================
// Tool 4: get_training_progression
// ============================================================================

const progressionArgsSchema = z.object({
  exerciseName: z.string().max(120).optional(),
  days: z.number().int().min(7).max(365).optional(),
});

export async function getTrainingProgression(rawArgs: unknown) {
  const parsed = progressionArgsSchema.parse(rawArgs ?? {});
  const days = parsed.days ?? 56;
  const endDate = getTodayDateInTimeZone("Europe/Vienna");
  const startDate = shiftLocalDate(endDate, -(days - 1));
  const queryStart =
    startDate < shiftLocalDate(endDate, -14)
      ? startDate
      : shiftLocalDate(endDate, -14);

  const [exerciseRows, workoutRows] = await Promise.all([
    db.select().from(exercises).where(isNull(exercises.deletedAt)),
    db
      .select()
      .from(workouts)
      .where(
        and(
          gte(workouts.date, queryStart),
          lte(workouts.date, endDate),
          isNull(workouts.deletedAt),
        ),
      ),
  ]);

  const localExercises = exerciseRows.map(toLocalExercise);
  const localWorkouts = workoutRows
    .map(toLocalWorkout)
    .filter((w) => w.endedAt !== null);
  const localSets = await fetchWorkoutSetsForWorkouts(
    localWorkouts.map((w) => w.id),
  );

  const filterTerm = parsed.exerciseName?.trim().toLowerCase() ?? "";
  const matchingExercises = localExercises.filter((ex) =>
    filterTerm ? ex.name.toLowerCase().includes(filterTerm) : true,
  );
  const matchingExerciseIds = new Set(matchingExercises.map((e) => e.id));
  const exerciseById = new Map(localExercises.map((e) => [e.id, e]));

  const workoutsInWindow = localWorkouts
    .filter((w) => w.date >= startDate && w.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date));
  const workoutById = new Map(workoutsInWindow.map((w) => [w.id, w]));

  const sessionsByExercise = new Map<
    string,
    Array<{
      date: string;
      workoutId: string;
      workoutName: string;
      sets: Array<{ weightKg: number; reps: number; rpe: number | null }>;
      bestEstimated1RM: number;
      tonnageKg: number;
    }>
  >();

  // Gruppieren nach (exerciseId, workoutId)
  const grouped = new Map<string, LocalWorkoutSet[]>();
  for (const s of localSets) {
    if (
      !s.isCompleted ||
      s.setType === "warmup" ||
      !matchingExerciseIds.has(s.exerciseId) ||
      !workoutById.has(s.workoutId)
    ) {
      continue;
    }
    const key = `${s.exerciseId}:${s.workoutId}`;
    const list = grouped.get(key) ?? [];
    list.push(s);
    grouped.set(key, list);
  }

  for (const [key, wSets] of grouped.entries()) {
    const [exerciseId, workoutId] = key.split(":");
    const w = workoutById.get(workoutId);
    if (!w) continue;
    const sortedSets = [...wSets].sort((a, b) => a.setIndex - b.setIndex);

    let best1RM = 0;
    let tonnageKg = 0;
    for (const s of sortedSets) {
      const e1rm = estimate1RM(s.weightKg, s.reps);
      if (e1rm > best1RM) best1RM = e1rm;
      tonnageKg += s.weightKg * s.reps;
    }

    const list = sessionsByExercise.get(exerciseId) ?? [];
    list.push({
      date: w.date,
      workoutId: w.id,
      workoutName: w.name,
      sets: sortedSets.map((s) => ({
        weightKg: s.weightKg,
        reps: s.reps,
        rpe: s.rpe,
      })),
      bestEstimated1RM: round1(best1RM),
      tonnageKg: round1(tonnageKg),
    });
    sessionsByExercise.set(exerciseId, list);
  }

  const exerciseProgressions = Array.from(sessionsByExercise.entries())
    .map(([exerciseId, sessions]) => {
      const ex = exerciseById.get(exerciseId);
      const sortedSessions = [...sessions].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      const first = sortedSessions[0];
      const latest = sortedSessions[sortedSessions.length - 1];
      const delta1RMKg = round1(
        latest.bestEstimated1RM - first.bestEstimated1RM,
      );

      const pickTopSet = (
        setsList: Array<{ weightKg: number; reps: number; rpe: number | null }>,
      ) =>
        [...setsList].sort(
          (a, b) =>
            estimate1RM(b.weightKg, b.reps) - estimate1RM(a.weightKg, a.reps),
        )[0] ?? null;

      return {
        exerciseId,
        exerciseName: ex?.name ?? "Übung",
        muscleGroup: ex?.muscleGroup ?? "",
        sessionCount: sortedSessions.length,
        firstBest1RM: first.bestEstimated1RM,
        latestBest1RM: latest.bestEstimated1RM,
        delta1RMKg,
        firstTopSet: pickTopSet(first.sets),
        latestTopSet: pickTopSet(latest.sets),
        sessions: sortedSessions,
      };
    })
    .sort((a, b) => b.sessionCount - a.sessionCount);

  const weeklyMuscleVolume = computeWeeklyMuscleVolume({
    referenceDate: endDate,
    workouts: localWorkouts,
    sets: localSets,
    exercises: localExercises,
  });

  return {
    period: { startDate, endDate, days },
    exerciseCount: exerciseProgressions.length,
    exercises: exerciseProgressions,
    weeklyMuscleVolume,
  };
}

// ============================================================================
// Tool 5: get_nutrition_breakdown
// ============================================================================

const nutritionBreakdownArgsSchema = z.object({
  days: z.number().int().min(1).max(90).optional(),
});

export async function getNutritionBreakdown(rawArgs: unknown) {
  const parsed = nutritionBreakdownArgsSchema.parse(rawArgs ?? {});
  const days = parsed.days ?? 14;
  const endDate = getTodayDateInTimeZone("Europe/Vienna");
  const startDate = shiftLocalDate(endDate, -(days - 1));

  const [settings, stateRows, logRows] = await Promise.all([
    fetchActiveUserSettings(),
    db
      .select()
      .from(dailyState)
      .where(
        and(
          gte(dailyState.date, startDate),
          lte(dailyState.date, endDate),
          isNull(dailyState.deletedAt),
        ),
      ),
    db
      .select()
      .from(foodLogs)
      .where(
        and(
          gte(foodLogs.date, startDate),
          lte(foodLogs.date, endDate),
          isNull(foodLogs.deletedAt),
        ),
      ),
  ]);

  const states = stateRows.map(toLocalDailyState);
  const logs = logRows.map(toLocalFoodLog);
  const stateByDate = new Map(states.map((s) => [s.date, s]));

  // Tages-Summen
  const dayTotals = new Map<
    string,
    {
      kcal: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number;
      sugar: number;
      salt: number;
      microsList: LocalFoodLog["micros"][];
    }
  >();

  const topItemAgg = new Map<
    string,
    { name: string; count: number; totalKcal: number; totalProteinG: number }
  >();

  for (const log of logs) {
    const prev = dayTotals.get(log.date) ?? {
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      sugar: 0,
      salt: 0,
      microsList: [],
    };
    prev.kcal += log.kcal;
    prev.protein += log.protein;
    prev.carbs += log.carbs;
    prev.fat += log.fat;
    prev.fiber += log.fiber;
    prev.sugar += log.sugar;
    prev.salt += log.salt;
    prev.microsList.push(log.micros);
    dayTotals.set(log.date, prev);

    const key = log.nameSnapshot.trim() || "Unbenannt";
    const itemPrev = topItemAgg.get(key) ?? {
      name: key,
      count: 0,
      totalKcal: 0,
      totalProteinG: 0,
    };
    itemPrev.count += 1;
    itemPrev.totalKcal += log.kcal;
    itemPrev.totalProteinG += log.protein;
    topItemAgg.set(key, itemPrev);
  }

  // Makros nach Tagestyp
  const byDayTypeMap = new Map<
    string,
    Array<{
      kcal: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number;
      targetKcal: number;
    }>
  >();

  for (const [dateStr, tot] of dayTotals.entries()) {
    const st = stateByDate.get(dateStr);
    const dayType = normalizeDayType(st?.dayType);
    const eff = computeEffectiveTargets(settings, st);
    const arr = byDayTypeMap.get(dayType) ?? [];
    arr.push({
      kcal: tot.kcal,
      protein: tot.protein,
      carbs: tot.carbs,
      fat: tot.fat,
      fiber: tot.fiber,
      targetKcal: eff.effectiveTargets.kcal,
    });
    byDayTypeMap.set(dayType, arr);
  }

  const macrosByDayType = Array.from(byDayTypeMap.entries()).map(
    ([dayType, entries]) => ({
      dayType,
      loggedDays: entries.length,
      avgKcal: avgOrNull(
        entries.map((e) => e.kcal),
        0,
      ),
      avgTargetKcal: avgOrNull(
        entries.map((e) => e.targetKcal),
        0,
      ),
      avgProteinG: avgOrNull(entries.map((e) => e.protein)),
      avgCarbsG: avgOrNull(entries.map((e) => e.carbs)),
      avgFatG: avgOrNull(entries.map((e) => e.fat)),
      avgFiberG: avgOrNull(entries.map((e) => e.fiber)),
    }),
  );

  // Mikronährstoffe vs Targets
  const loggedDayCount = dayTotals.size;
  const allMicros = sumMicros(logs.map((l) => l.micros));
  const microBreakdown = MICRO_FIELDS.map((field) => {
    const totalVal = allMicros[field.key] ?? 0;
    const avgDaily = loggedDayCount > 0 ? round2(totalVal / loggedDayCount) : 0;
    const target = settings?.microTargets?.[field.key] ?? field.dachDefault;
    const pct = target > 0 ? Math.round((avgDaily / target) * 100) : 0;
    return {
      key: field.key,
      label: field.label,
      unit: field.unit,
      avgDaily,
      target,
      coveragePct: pct,
    };
  });

  const topFoods = Array.from(topItemAgg.values())
    .sort((a, b) => b.totalKcal - a.totalKcal)
    .slice(0, 15)
    .map((item) => ({
      name: item.name,
      logCount: item.count,
      totalKcal: Math.round(item.totalKcal),
      totalProteinG: round1(item.totalProteinG),
    }));

  return {
    period: { startDate, endDate, days, loggedDays: loggedDayCount },
    macrosByDayType,
    micronutrients: {
      details: microBreakdown,
      lowOrMissing: microBreakdown.filter((m) => m.coveragePct < 75),
    },
    topFoods,
  };
}

// ============================================================================
// Tool 6: get_coaching_snapshot
// ============================================================================

const coachingSnapshotArgsSchema = z.object({
  days: z.number().int().min(7).max(180).optional(),
});

export async function getCoachingSnapshot(rawArgs: unknown) {
  const parsed = coachingSnapshotArgsSchema.parse(rawArgs ?? {});
  const days = parsed.days ?? 28;

  const [
    settings,
    weeklySummary,
    correlation,
    notesAndCheckins,
    progression,
    nutrition,
  ] = await Promise.all([
    fetchActiveUserSettings(),
    getWeeklySummary({ days }),
    correlatePerformanceAndNutrition({ days }),
    getDailyNotesAndCheckins({ days }),
    getTrainingProgression({ days: Math.max(days, 28) }),
    getNutritionBreakdown({ days: Math.min(days, 30) }),
  ]);

  const recentNotesCutoff = shiftLocalDate(
    weeklySummary.period.endDate,
    -6,
  );

  return {
    period: weeklySummary.period,
    userSettings: settings
      ? {
          calorieMode: settings.calorieMode,
          fixedTargets: settings.fixedTargets,
          dayTypeTargets: settings.dayTypeTargets,
          activityBurnFactor: settings.activityBurnFactor,
          plannedRestWeekdays: settings.plannedRestWeekdays,
        }
      : null,
    weeklyBuckets: correlation.weeklyBuckets,
    signals: correlation.signals,
    wearablesAvg: weeklySummary.wearables,
    streak: weeklySummary.streak,
    checkinAverages: notesAndCheckins.averages,
    recentNotesLast7Days: {
      checkins: notesAndCheckins.checkins.filter(
        (c) => c.date >= recentNotesCutoff && (c.notes ?? "").trim().length > 0,
      ),
      workouts: notesAndCheckins.workoutNotes.filter(
        (w) => w.date >= recentNotesCutoff,
      ),
    },
    topExerciseProgressions: progression.exercises.slice(0, 8).map((ex) => ({
      exerciseName: ex.exerciseName,
      muscleGroup: ex.muscleGroup,
      sessionCount: ex.sessionCount,
      firstBest1RM: ex.firstBest1RM,
      latestBest1RM: ex.latestBest1RM,
      delta1RMKg: ex.delta1RMKg,
      latestTopSet: ex.latestTopSet,
    })),
    weeklyMuscleVolume: progression.weeklyMuscleVolume.filter(
      (m) => m.totalSets > 0 || m.prevWeekTotalSets > 0,
    ),
    micronutrientGaps: nutrition.micronutrients.lowOrMissing,
    macrosByDayType: nutrition.macrosByDayType,
  };
}

// ============================================================================
// Zentraler Tool-Dispatcher
// ============================================================================

export async function executeMcpTool(
  name: string,
  rawArgs: unknown,
): Promise<unknown> {
  switch (name) {
    case "get_weekly_summary":
      return getWeeklySummary(rawArgs);
    case "correlate_performance_and_nutrition":
      return correlatePerformanceAndNutrition(rawArgs);
    case "get_daily_notes_and_checkins":
      return getDailyNotesAndCheckins(rawArgs);
    case "get_training_progression":
      return getTrainingProgression(rawArgs);
    case "get_nutrition_breakdown":
      return getNutritionBreakdown(rawArgs);
    case "get_coaching_snapshot":
      return getCoachingSnapshot(rawArgs);
    default:
      throw new Error(`Unbekanntes MCP-Tool: ${name}`);
  }
}
