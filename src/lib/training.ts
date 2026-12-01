import type { LocalExercise, LocalWorkout, LocalWorkoutSet } from "@/db/local";
import { parseLocalDateString, shiftLocalDate } from "@/lib/date";
import { round1 } from "@/lib/nutrition";

export const MUSCLE_GROUPS = [
  "Brust",
  "Rücken",
  "Schultern",
  "Bizeps",
  "Trizeps",
  "Quads",
  "Hamstrings",
  "Glutes",
  "Waden",
  "Bauch/Core",
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

const SECONDARY_TAG_REGEX = /\n?\[secondary:([^\]]*)\]/;
const CARDIO_TAG_REGEX = /\n?\[cardio:([^\]]*)\]/;

export function parseExerciseNotes(rawNotes: string | null): {
  userNotes: string;
  secondaryMuscles: MuscleGroup[];
} {
  if (!rawNotes) {
    return { userNotes: "", secondaryMuscles: [] };
  }
  const match = SECONDARY_TAG_REGEX.exec(rawNotes);
  const userNotes = rawNotes.replace(SECONDARY_TAG_REGEX, "").trim();
  if (!match) {
    return { userNotes, secondaryMuscles: [] };
  }
  const parsed = match[1]
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is MuscleGroup =>
      (MUSCLE_GROUPS as readonly string[]).includes(s),
    );
  return { userNotes, secondaryMuscles: parsed };
}

export function formatExerciseNotes(
  userNotes: string,
  secondaryMuscles: MuscleGroup[],
): string | null {
  const cleanNotes = userNotes.trim();
  const tag =
    secondaryMuscles.length > 0
      ? `[secondary:${secondaryMuscles.join(",")}]`
      : "";
  const combined = [cleanNotes, tag].filter(Boolean).join("\n");
  return combined || null;
}

export interface CardioMetadata {
  distanceKm?: number;
  avgHr?: number;
  activeKcal?: number;
}

export function parseWorkoutCardio(workout: LocalWorkout): {
  isCardio: boolean;
  userNotes: string;
  cardio: CardioMetadata;
} {
  const isCardio = workout.externalSource === "cardio";
  const raw = workout.notes ?? "";
  const match = CARDIO_TAG_REGEX.exec(raw);
  const userNotes = raw.replace(CARDIO_TAG_REGEX, "").trim();

  if (!match) {
    return { isCardio, userNotes, cardio: {} };
  }

  const cardio: CardioMetadata = {};
  for (const part of match[1].split(";")) {
    const [k, v] = part.split("=");
    const num = Number(v);
    if (!Number.isFinite(num) || num <= 0) continue;
    if (k === "km") cardio.distanceKm = num;
    if (k === "hr") cardio.avgHr = Math.round(num);
    if (k === "kcal") cardio.activeKcal = Math.round(num);
  }
  return { isCardio: true, userNotes, cardio };
}

export function formatCardioNotes(
  userNotes: string,
  cardio: CardioMetadata,
): string | null {
  const parts: string[] = [];
  if (cardio.distanceKm && cardio.distanceKm > 0) {
    parts.push(`km=${round1(cardio.distanceKm)}`);
  }
  if (cardio.avgHr && cardio.avgHr > 0) {
    parts.push(`hr=${Math.round(cardio.avgHr)}`);
  }
  if (cardio.activeKcal && cardio.activeKcal > 0) {
    parts.push(`kcal=${Math.round(cardio.activeKcal)}`);
  }
  const tag = parts.length > 0 ? `[cardio:${parts.join(";")}]` : "";
  const combined = [userNotes.trim(), tag].filter(Boolean).join("\n");
  return combined || null;
}

export interface DefaultExerciseSeed {
  name: string;
  muscleGroup: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: string;
  isCompound: boolean;
}

export const DEFAULT_EXERCISES: DefaultExerciseSeed[] = [
  {
    name: "Bankdrücken (Langhantel)",
    muscleGroup: "Brust",
    secondaryMuscles: ["Schultern", "Trizeps"],
    equipment: "Langhantel",
    isCompound: true,
  },
  {
    name: "Schrägbankdrücken (Kurzhantel)",
    muscleGroup: "Brust",
    secondaryMuscles: ["Schultern", "Trizeps"],
    equipment: "Kurzhanteln",
    isCompound: true,
  },
  {
    name: "Dips",
    muscleGroup: "Brust",
    secondaryMuscles: ["Trizeps", "Schultern"],
    equipment: "Körpergewicht",
    isCompound: true,
  },
  {
    name: "Butterfly / Cable Flys",
    muscleGroup: "Brust",
    secondaryMuscles: [],
    equipment: "Kabelzug / Maschine",
    isCompound: false,
  },
  {
    name: "Klimmzüge",
    muscleGroup: "Rücken",
    secondaryMuscles: ["Bizeps"],
    equipment: "Körpergewicht",
    isCompound: true,
  },
  {
    name: "Latzug (breit)",
    muscleGroup: "Rücken",
    secondaryMuscles: ["Bizeps"],
    equipment: "Kabelzug",
    isCompound: true,
  },
  {
    name: "Langhantel-Rudern",
    muscleGroup: "Rücken",
    secondaryMuscles: ["Bizeps", "Schultern"],
    equipment: "Langhantel",
    isCompound: true,
  },
  {
    name: "Kabel-Rudern (sitzend)",
    muscleGroup: "Rücken",
    secondaryMuscles: ["Bizeps"],
    equipment: "Kabelzug",
    isCompound: true,
  },
  {
    name: "Überkopfdrücken (Langhantel)",
    muscleGroup: "Schultern",
    secondaryMuscles: ["Trizeps"],
    equipment: "Langhantel",
    isCompound: true,
  },
  {
    name: "Seitheben (Kurzhantel)",
    muscleGroup: "Schultern",
    secondaryMuscles: [],
    equipment: "Kurzhanteln",
    isCompound: false,
  },
  {
    name: "Face Pulls",
    muscleGroup: "Schultern",
    secondaryMuscles: ["Rücken"],
    equipment: "Kabelzug",
    isCompound: false,
  },
  {
    name: "Kniebeugen (Langhantel)",
    muscleGroup: "Quads",
    secondaryMuscles: ["Glutes", "Bauch/Core"],
    equipment: "Langhantel",
    isCompound: true,
  },
  {
    name: "Beinpresse",
    muscleGroup: "Quads",
    secondaryMuscles: ["Glutes"],
    equipment: "Maschine",
    isCompound: true,
  },
  {
    name: "Beinstrecker",
    muscleGroup: "Quads",
    secondaryMuscles: [],
    equipment: "Maschine",
    isCompound: false,
  },
  {
    name: "Rumänisches Kreuzheben (RDL)",
    muscleGroup: "Hamstrings",
    secondaryMuscles: ["Glutes", "Rücken"],
    equipment: "Langhantel",
    isCompound: true,
  },
  {
    name: "Beinbeuger (liegend/sitzend)",
    muscleGroup: "Hamstrings",
    secondaryMuscles: [],
    equipment: "Maschine",
    isCompound: false,
  },
  {
    name: "Hip Thrust",
    muscleGroup: "Glutes",
    secondaryMuscles: ["Hamstrings"],
    equipment: "Langhantel / Maschine",
    isCompound: true,
  },
  {
    name: "Wadenheben (stehend)",
    muscleGroup: "Waden",
    secondaryMuscles: [],
    equipment: "Maschine",
    isCompound: false,
  },
  {
    name: "Bizeps Curls (Kurzhantel)",
    muscleGroup: "Bizeps",
    secondaryMuscles: [],
    equipment: "Kurzhanteln",
    isCompound: false,
  },
  {
    name: "Trizeps Pushdowns (Kabel)",
    muscleGroup: "Trizeps",
    secondaryMuscles: [],
    equipment: "Kabelzug",
    isCompound: false,
  },
  {
    name: "Hanging Leg Raises / Planks",
    muscleGroup: "Bauch/Core",
    secondaryMuscles: [],
    equipment: "Körpergewicht",
    isCompound: false,
  },
];

export function getWeekBoundsMondayToSunday(referenceDate: string): {
  weekStart: string;
  weekEnd: string;
  prevWeekStart: string;
  prevWeekEnd: string;
} {
  const dateObj = parseLocalDateString(referenceDate);
  const day = dateObj.getDay(); // 0=So..6=Sa
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const weekStart = shiftLocalDate(referenceDate, diffToMonday);
  const weekEnd = shiftLocalDate(weekStart, 6);
  const prevWeekStart = shiftLocalDate(weekStart, -7);
  const prevWeekEnd = shiftLocalDate(weekStart, -1);
  return { weekStart, weekEnd, prevWeekStart, prevWeekEnd };
}

export interface MuscleVolumeRow {
  muscle: MuscleGroup;
  directSets: number;
  indirectSets: number;
  totalSets: number;
  prevWeekTotalSets: number;
}

export function computeWeeklyMuscleVolume({
  referenceDate,
  workouts,
  sets,
  exercises,
}: {
  referenceDate: string;
  workouts: LocalWorkout[];
  sets: LocalWorkoutSet[];
  exercises: LocalExercise[];
}): MuscleVolumeRow[] {
  const emptyRows = (): MuscleVolumeRow[] =>
    MUSCLE_GROUPS.map((muscle) => ({
      muscle,
      directSets: 0,
      indirectSets: 0,
      totalSets: 0,
      prevWeekTotalSets: 0,
    }));

  if (!referenceDate) return emptyRows();

  const { weekStart, weekEnd, prevWeekStart, prevWeekEnd } =
    getWeekBoundsMondayToSunday(referenceDate);

  const workoutDateMap = new Map<string, string>();
  for (const w of workouts) {
    if (w.deletedAt === null) {
      workoutDateMap.set(w.id, w.date);
    }
  }

  const exerciseMap = new Map<
    string,
    { primary: string; secondary: MuscleGroup[] }
  >();
  for (const ex of exercises) {
    if (ex.deletedAt !== null) continue;
    const { secondaryMuscles } = parseExerciseNotes(ex.notes);
    exerciseMap.set(ex.id, {
      primary: ex.muscleGroup,
      secondary: secondaryMuscles,
    });
  }

  const map = new Map<MuscleGroup, MuscleVolumeRow>();
  for (const row of emptyRows()) {
    map.set(row.muscle, row);
  }

  for (const set of sets) {
    if (
      set.deletedAt !== null ||
      !set.isCompleted ||
      set.setType === "warmup"
    ) {
      continue;
    }

    const wDate = workoutDateMap.get(set.workoutId);
    if (!wDate) continue;

    const exInfo = exerciseMap.get(set.exerciseId);
    if (!exInfo) continue;

    const inCurrentWeek = wDate >= weekStart && wDate <= weekEnd;
    const inPrevWeek = wDate >= prevWeekStart && wDate <= prevWeekEnd;
    if (!inCurrentWeek && !inPrevWeek) continue;

    const primaryRow = map.get(exInfo.primary as MuscleGroup);
    if (primaryRow) {
      if (inCurrentWeek) {
        primaryRow.directSets += 1;
        primaryRow.totalSets = round1(primaryRow.totalSets + 1);
      } else {
        primaryRow.prevWeekTotalSets = round1(primaryRow.prevWeekTotalSets + 1);
      }
    }

    for (const sec of exInfo.secondary) {
      const secRow = map.get(sec);
      if (!secRow) continue;
      if (inCurrentWeek) {
        secRow.indirectSets = round1(secRow.indirectSets + 0.5);
        secRow.totalSets = round1(secRow.totalSets + 0.5);
      } else {
        secRow.prevWeekTotalSets = round1(secRow.prevWeekTotalSets + 0.5);
      }
    }
  }

  return Array.from(map.values());
}
