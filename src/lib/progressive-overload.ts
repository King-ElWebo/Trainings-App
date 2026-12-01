import type { LocalWorkout, LocalWorkoutSet } from "@/db/local";
import { round1 } from "@/lib/nutrition";

export interface OverloadSetSummary {
  weightKg: number;
  reps: number;
  rpe: number | null;
}

export interface ExerciseOverloadHint {
  lastDate: string;
  lastSets: OverloadSetSummary[];
  lastSummaryText: string;
  bestEstimated1RM: number;
  todayTargetText: string;
  recommendedWeightKg: number;
  recommendedReps: number[];
}

/**
 * Berechnet Epley-1RM (`weight * (1 + reps / 30)`).
 */
export function estimate1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return round1(weightKg);
  return round1(weightKg * (1 + reps / 30));
}

/**
 * Liefert für eine Übung den Vergleich zum letzten abgeschlossenen Workout
 * sowie den konkreten Double-Progression-Vorschlag für heute.
 */
export function getExerciseOverloadHint(
  exerciseId: string,
  allWorkouts: LocalWorkout[],
  allSets: LocalWorkoutSet[],
  templateConfig?: {
    targetSets?: number;
    targetRepsMin?: number;
    targetRepsMax?: number;
  },
  excludeWorkoutId?: string,
): ExerciseOverloadHint | null {
  const completedWorkouts = allWorkouts
    .filter(
      (w) =>
        w.deletedAt === null &&
        w.endedAt !== null &&
        w.id !== excludeWorkoutId,
    )
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.endedAt ?? "").localeCompare(a.endedAt ?? "");
    });

  let lastWorkout: LocalWorkout | null = null;
  let lastWorkingSets: LocalWorkoutSet[] = [];

  for (const w of completedWorkouts) {
    const setsForExercise = allSets
      .filter(
        (s) =>
          s.deletedAt === null &&
          s.workoutId === w.id &&
          s.exerciseId === exerciseId &&
          s.isCompleted &&
          s.setType !== "warmup",
      )
      .sort((a, b) => a.setIndex - b.setIndex);

    if (setsForExercise.length > 0) {
      lastWorkout = w;
      lastWorkingSets = setsForExercise;
      break;
    }
  }

  if (!lastWorkout || lastWorkingSets.length === 0) {
    return null;
  }

  const lastSets: OverloadSetSummary[] = lastWorkingSets.map((s) => ({
    weightKg: s.weightKg,
    reps: s.reps,
    rpe: s.rpe,
  }));

  // Bestes geschätztes 1RM über gesamte Historie berechnen
  let bestEstimated1RM = 0;
  for (const s of allSets) {
    if (
      s.deletedAt === null &&
      s.exerciseId === exerciseId &&
      s.isCompleted &&
      s.setType !== "warmup"
    ) {
      const e1rm = estimate1RM(s.weightKg, s.reps);
      if (e1rm > bestEstimated1RM) {
        bestEstimated1RM = e1rm;
      }
    }
  }

  // Durchschnittliches Gewicht & RPE formatieren
  const maxWeight = Math.max(...lastSets.map((s) => s.weightKg));
  const repsStr = lastSets.map((s) => s.reps).join("/");
  const rpeValues = lastSets
    .map((s) => s.rpe)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const avgRpe =
    rpeValues.length > 0
      ? round1(rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length)
      : null;
  const maxRpe = rpeValues.length > 0 ? Math.max(...rpeValues) : null;

  const weightLabel = maxWeight > 0 ? `${maxWeight} kg × ` : "BW × ";
  const lastSummaryText = `${weightLabel}${repsStr}${avgRpe !== null ? ` (Ø RPE ${avgRpe})` : ""}`;

  // Double-Progression-Vorschlag
  const targetRepsMax = templateConfig?.targetRepsMax ?? 10;
  const targetRepsMin = templateConfig?.targetRepsMin ?? 6;
  const allHitMax = lastSets.every((s) => s.reps >= targetRepsMax);
  const rpeAllowsIncrease = maxRpe === null || maxRpe <= 8.5;

  if (allHitMax && rpeAllowsIncrease) {
    if (maxWeight > 0) {
      const nextWeight = round1(maxWeight + 2.5);
      const recommendedReps = lastSets.map(() => targetRepsMin);
      return {
        lastDate: lastWorkout.date,
        lastSets,
        lastSummaryText,
        bestEstimated1RM,
        recommendedWeightKg: nextWeight,
        recommendedReps,
        todayTargetText: `${nextWeight} kg × ${recommendedReps.join("/")}`,
      };
    }

    const recommendedReps = lastSets.map((s) => s.reps + 1);
    return {
      lastDate: lastWorkout.date,
      lastSets,
      lastSummaryText,
      bestEstimated1RM,
      recommendedWeightKg: 0,
      recommendedReps,
      todayTargetText: `BW × ${recommendedReps.join("/")} (+1 Rep)`,
    };
  }

  // Schwächsten Arbeitssatz um +1 Rep steigern
  const minReps = Math.min(...lastSets.map((s) => s.reps));
  let boosted = false;
  const recommendedReps = lastSets.map((s) => {
    if (!boosted && s.reps === minReps) {
      boosted = true;
      return s.reps + 1;
    }
    return s.reps;
  });

  return {
    lastDate: lastWorkout.date,
    lastSets,
    lastSummaryText,
    bestEstimated1RM,
    recommendedWeightKg: maxWeight,
    recommendedReps,
    todayTargetText: `${maxWeight > 0 ? `${maxWeight} kg × ` : "BW × "}${recommendedReps.join("/")}`,
  };
}
