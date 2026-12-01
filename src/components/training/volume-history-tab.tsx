"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Activity,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Dumbbell,
  Trash2,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  localDb,
  softDeleteLocalRecord,
  softDeleteLocalRecordsBatch,
  type LocalExercise,
  type LocalWorkout,
  type LocalWorkoutSet,
} from "@/db/local";
import {
  computeWeeklyMuscleVolume,
  parseWorkoutCardio,
} from "@/lib/training";
import { useTodayDate } from "@/lib/use-today";

function formatSourceBadge(source: string | null): {
  label: string;
  className: string;
} | null {
  if (source === "strava") {
    return {
      label: "Strava",
      className: "border-orange-500/40 bg-orange-500/10 text-orange-300",
    };
  }
  if (source === "apple_health") {
    return {
      label: "Apple Health",
      className: "border-rose-500/40 bg-rose-500/10 text-rose-300",
    };
  }
  if (source === "garmin") {
    return {
      label: "Garmin",
      className: "border-sky-500/40 bg-sky-500/10 text-sky-300",
    };
  }
  return null;
}

function formatPaceMinPerKm(
  durationMinutes: number | null,
  distanceKm: number | undefined,
): string | null {
  if (!durationMinutes || !distanceKm || durationMinutes <= 0 || distanceKm <= 0) {
    return null;
  }
  const totalSecPerKm = Math.round((durationMinutes * 60) / distanceKm);
  const mins = Math.floor(totalSecPerKm / 60);
  const secs = totalSecPerKm % 60;
  return `${mins}:${String(secs).padStart(2, "0")} /km`;
}

export function VolumeHistoryTab() {
  const today = useTodayDate();
  const [expandedWorkouts, setExpandedWorkouts] = useState<Set<string>>(
    () => new Set(),
  );

  const workouts = useLiveQuery(
    () => localDb.workouts.filter((w) => w.deletedAt === null).toArray(),
    [],
    [],
  );

  const sets = useLiveQuery(
    () => localDb.workoutSets.filter((s) => s.deletedAt === null).toArray(),
    [],
    [],
  );

  const exercises = useLiveQuery(
    () => localDb.exercises.filter((e) => e.deletedAt === null).toArray(),
    [],
    [],
  );

  const exerciseMap = useMemo(() => {
    const map = new Map<string, LocalExercise>();
    for (const ex of exercises) map.set(ex.id, ex);
    return map;
  }, [exercises]);

  const setsByWorkout = useMemo(() => {
    const map = new Map<string, LocalWorkoutSet[]>();
    for (const s of sets) {
      const list = map.get(s.workoutId) ?? [];
      list.push(s);
      map.set(s.workoutId, list);
    }
    return map;
  }, [sets]);

  const volumeRows = useMemo(
    () =>
      computeWeeklyMuscleVolume({
        referenceDate: today,
        workouts,
        sets,
        exercises,
      }),
    [today, workouts, sets, exercises],
  );

  const totalCurrentSets = useMemo(
    () => volumeRows.reduce((acc, r) => acc + r.directSets, 0),
    [volumeRows],
  );

  const completedHistory = useMemo(
    () =>
      [...workouts]
        .filter((w) => w.endedAt !== null)
        .sort((a, b) => {
          const d = b.date.localeCompare(a.date);
          if (d !== 0) return d;
          return (b.endedAt ?? "").localeCompare(a.endedAt ?? "");
        }),
    [workouts],
  );

  function toggleWorkout(id: string) {
    setExpandedWorkouts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleDeleteWorkout(w: LocalWorkout) {
    const wSets = setsByWorkout.get(w.id) ?? [];
    if (wSets.length > 0) {
      await softDeleteLocalRecordsBatch(
        "workoutSets",
        wSets.map((s) => s.id),
      );
    }
    await softDeleteLocalRecord("workouts", w.id);
    toast.success(`"${w.name}" gelöscht`);
  }

  return (
    <div className="space-y-5">
      {/* Wöchentliches Muskel-Volumen */}
      <Card className="border-border/70 bg-card/80">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="size-4 text-emerald-400" />
            Wochenvolumen pro Muskelgruppe (Mo–So)
          </CardTitle>
          <CardDescription className="text-xs">
            Direkt (1,0 Satz) + Indirekt (0,5 Satz) · Diese Woche:{" "}
            {totalCurrentSets} Arbeitssätze
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={volumeRows}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
              >
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  tick={{ fill: "#a1a1aa", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="muscle"
                  width={82}
                  tick={{ fill: "#e4e4e7", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#18181b",
                    borderColor: "rgba(255,255,255,0.14)",
                    borderRadius: "0.75rem",
                    fontSize: "12px",
                    color: "#f4f4f5",
                  }}
                />
                <Bar
                  dataKey="directSets"
                  name="Direkt"
                  stackId="a"
                  fill="#10b981"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="indirectSets"
                  name="Indirekt (0.5)"
                  stackId="a"
                  fill="#059669"
                  opacity={0.55}
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Workout-Historie */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-muted-foreground">
          Workout-Historie ({completedHistory.length})
        </h2>

        {completedHistory.length === 0 ? (
          <Card className="border-dashed border-border/70 bg-card/40">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              Noch keine abgeschlossenen Workouts vorhanden.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {completedHistory.map((w) => {
              const isExpanded = expandedWorkouts.has(w.id);
              const { isCardio, cardio } = parseWorkoutCardio(w);
              const sourceBadge = formatSourceBadge(w.externalSource);
              const paceLabel = formatPaceMinPerKm(
                w.durationMinutes,
                cardio.distanceKm,
              );
              const wSets = [...(setsByWorkout.get(w.id) ?? [])]
                .filter((s) => s.isCompleted)
                .sort((a, b) => a.setIndex - b.setIndex);
              const treatAsCardioDisplay =
                isCardio || (sourceBadge !== null && wSets.length === 0);

              return (
                <Card key={w.id} className="border-border/70 bg-card/75">
                  <CardContent className="p-0">
                    <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                      <button
                        type="button"
                        onClick={() => toggleWorkout(w.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        {isExpanded ? (
                          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {treatAsCardioDisplay ? (
                              <Activity className="size-3.5 shrink-0 text-sky-400" />
                            ) : (
                              <Dumbbell className="size-3.5 shrink-0 text-emerald-400" />
                            )}
                            <p className="truncate text-sm font-semibold">
                              {w.name}
                            </p>
                            <Badge variant="outline" className="text-[10px]">
                              {w.date}
                            </Badge>
                            {sourceBadge && (
                              <Badge
                                variant="outline"
                                className={`text-[10px] ${sourceBadge.className}`}
                              >
                                {sourceBadge.label}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {w.durationMinutes ?? 0} Min
                            {treatAsCardioDisplay
                              ? [
                                  cardio.distanceKm
                                    ? `${cardio.distanceKm} km`
                                    : null,
                                  paceLabel,
                                  cardio.avgHr ? `Ø ${cardio.avgHr} bpm` : null,
                                  cardio.activeKcal
                                    ? `${cardio.activeKcal} kcal`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .map((p) => ` · ${p}`)
                                  .join("")
                              : ` · ${wSets.filter((s) => s.setType !== "warmup").length} Arbeitssätze · ${w.totalVolumeKg ?? 0} kg Tonnage`}
                          </p>
                        </div>
                      </button>

                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => void handleDeleteWorkout(w)}
                        aria-label="Workout löschen"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    {isExpanded && !treatAsCardioDisplay && (
                      <div className="space-y-1 border-t border-border/50 bg-background/40 px-4 py-2.5 text-xs">
                        {wSets.length === 0 ? (
                          <p className="text-muted-foreground">
                            Keine abgeschlossenen Sätze.
                          </p>
                        ) : (
                          wSets.map((s) => {
                            const ex = exerciseMap.get(s.exerciseId);
                            return (
                              <div
                                key={s.id}
                                className="flex items-center justify-between gap-2 tabular-nums"
                              >
                                <span className="truncate">
                                  {ex?.name ?? "Übung"}{" "}
                                  {s.setType === "warmup" ? "(W)" : ""}
                                </span>
                                <span className="shrink-0 text-muted-foreground">
                                  {s.weightKg} kg × {s.reps}
                                  {s.rpe ? ` · RPE ${s.rpe}` : ""}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
