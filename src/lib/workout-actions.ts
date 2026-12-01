import {
  localDb,
  upsertLocalRecord,
  upsertLocalRecordsBatch,
  type LocalWorkout,
  type LocalWorkoutTemplate,
  type UpsertInput,
} from "@/db/local";
import { getTodayDateString } from "@/lib/date";
import { getExerciseOverloadHint } from "@/lib/progressive-overload";

/**
 * Startet ein neues Kraft-Workout (aus einem Plan oder leer) in Dexie.
 * Übernimmt automatisch das empfohlene Gewicht aus der Progressive-Overload-Engine.
 */
export async function startStrengthWorkoutInDexie(options?: {
  template?: LocalWorkoutTemplate | null;
  date?: string;
  customName?: string;
}): Promise<LocalWorkout> {
  const date = options?.date || getTodayDateString();
  const template = options?.template ?? null;
  const nowIso = new Date().toISOString();
  const workoutId = crypto.randomUUID();

  const workout = await upsertLocalRecord("workouts", {
    id: workoutId,
    date,
    templateId: template?.id ?? null,
    name: options?.customName?.trim() || template?.name || "Freies Krafttraining",
    startedAt: nowIso,
    endedAt: null,
    durationMinutes: null,
    totalVolumeKg: null,
    notes: null,
    externalId: null,
    externalSource: "strength",
  });

  if (template) {
    const [templateExercises, allWorkouts, allSets] = await Promise.all([
      localDb.workoutTemplateExercises
        .where("templateId")
        .equals(template.id)
        .filter((te) => te.deletedAt === null)
        .sortBy("sortOrder"),
      localDb.workouts.filter((w) => w.deletedAt === null).toArray(),
      localDb.workoutSets.filter((s) => s.deletedAt === null).toArray(),
    ]);

    const initialSets: UpsertInput<"workoutSets">[] = [];
    for (const te of templateExercises) {
      const hint = getExerciseOverloadHint(
        te.exerciseId,
        allWorkouts,
        allSets,
        {
          targetSets: te.targetSets,
          targetRepsMin: te.targetRepsMin,
          targetRepsMax: te.targetRepsMax,
        },
        workoutId,
      );

      const defaultWeight = hint?.recommendedWeightKg ?? 0;
      const setCount = Math.max(1, te.targetSets);

      for (let i = 0; i < setCount; i++) {
        const defaultReps = hint?.recommendedReps[i] ?? te.targetRepsMin;
        initialSets.push({
          workoutId,
          exerciseId: te.exerciseId,
          setIndex: i + 1,
          setType: "working",
          weightKg: defaultWeight,
          reps: defaultReps,
          rpe: null,
          rir: null,
          isCompleted: false,
          notes: null,
        });
      }
    }

    if (initialSets.length > 0) {
      await upsertLocalRecordsBatch("workoutSets", initialSets);
    }
  }

  return workout;
}
