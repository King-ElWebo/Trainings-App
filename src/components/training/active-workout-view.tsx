"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Activity,
  Award,
  Check,
  Clock,
  Dumbbell,
  Flame,
  Play,
  Plus,
  RotateCcw,
  Search,
  Timer,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  getDeterministicDateRecordId,
  localDb,
  softDeleteLocalRecord,
  softDeleteLocalRecordsBatch,
  upsertLocalRecord,
  type LocalExercise,
  type LocalWorkoutSet,
  type LocalWorkoutTemplate,
  type LocalWorkoutTemplateExercise,
} from "@/db/local";
import { round1 } from "@/lib/nutrition";
import {
  estimate1RM,
  getExerciseOverloadHint,
} from "@/lib/progressive-overload";
import { formatCardioNotes } from "@/lib/training";
import { useTodayDate } from "@/lib/use-today";
import { startStrengthWorkoutInDexie } from "@/lib/workout-actions";
import { cn } from "@/lib/utils";

interface CompletionSummary {
  workoutName: string;
  durationMinutes: number;
  totalVolumeKg: number;
  completedSets: number;
  newPrNames: string[];
}

function formatDurationClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ActiveWorkoutView({
  onSwitchToTemplates,
}: {
  onSwitchToTemplates?: () => void;
}) {
  const today = useTodayDate();

  // Laufender Sekunden-Tick für Dauer & Pausen-Timer (ausschließlich im Intervall)
  const [nowMs, setNowMs] = useState<number>(0);
  const [restRemainingSec, setRestRemainingSec] = useState<number>(0);
  const [restRunning, setRestRunning] = useState(false);
  const [restPresetSec, setRestPresetSec] = useState(120);

  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [exSearch, setExSearch] = useState("");
  const [completionSummary, setCompletionSummary] =
    useState<CompletionSummary | null>(null);

  // Cardio / Sport Launcher Form State
  const [cardioOpen, setCardioOpen] = useState(false);
  const [cardioName, setCardioName] = useState("Lauf / Ausdauer");
  const [cardioDuration, setCardioDuration] = useState("45");
  const [cardioDistance, setCardioDistance] = useState("");
  const [cardioAvgHr, setCardioAvgHr] = useState("");
  const [cardioActiveKcal, setCardioActiveKcal] = useState("350");
  const [addCardioToDaily, setAddCardioToDaily] = useState(true);

  const allWorkouts = useLiveQuery(
    () => localDb.workouts.filter((w) => w.deletedAt === null).toArray(),
    [],
    [],
  );

  const allSets = useLiveQuery(
    () => localDb.workoutSets.filter((s) => s.deletedAt === null).toArray(),
    [],
    [],
  );

  const exercises = useLiveQuery(
    () => localDb.exercises.filter((e) => e.deletedAt === null).toArray(),
    [],
    [],
  );

  const templates = useLiveQuery(
    () =>
      localDb.workoutTemplates
        .filter((t) => t.deletedAt === null)
        .sortBy("sortOrder"),
    [],
    [],
  );

  const templateExercises = useLiveQuery(
    () =>
      localDb.workoutTemplateExercises
        .filter((te) => te.deletedAt === null)
        .toArray(),
    [],
    [],
  );

  const activeWorkout = useMemo(
    () =>
      allWorkouts
        .filter((w) => w.endedAt === null)
        .sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""))[0] ??
      null,
    [allWorkouts],
  );

  // Live-Timer für aktives Workout + Pausen-Countdown
  useEffect(() => {
    if (!activeWorkout && !restRunning) return;

    const tick = setInterval(() => {
      setNowMs(Date.now());
      if (restRunning) {
        setRestRemainingSec((prev) => {
          if (prev <= 1) {
            setRestRunning(false);
            if (typeof navigator !== "undefined" && navigator.vibrate) {
              navigator.vibrate(200);
            }
            toast.info("Pause vorbei – nächster Satz!");
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => clearInterval(tick);
  }, [activeWorkout, restRunning]);

  const exerciseMap = useMemo(() => {
    const map = new Map<string, LocalExercise>();
    for (const ex of exercises) map.set(ex.id, ex);
    return map;
  }, [exercises]);

  const activeSets = useMemo(() => {
    if (!activeWorkout) return [];
    return allSets
      .filter((s) => s.workoutId === activeWorkout.id)
      .sort((a, b) => a.setIndex - b.setIndex);
  }, [allSets, activeWorkout]);

  // Gruppierung der Übungen in Reihenfolge des Auftretens (plus Template-Reihenfolge)
  const groupedExercises = useMemo(() => {
    if (!activeWorkout) return [];
    const groups = new Map<string, LocalWorkoutSet[]>();
    for (const s of activeSets) {
      const list = groups.get(s.exerciseId) ?? [];
      list.push(s);
      groups.set(s.exerciseId, list);
    }

    const templateConfigMap = new Map<string, LocalWorkoutTemplateExercise>();
    if (activeWorkout.templateId) {
      for (const te of templateExercises) {
        if (te.templateId === activeWorkout.templateId) {
          templateConfigMap.set(te.exerciseId, te);
        }
      }
    }

    return Array.from(groups.entries()).map(([exerciseId, sets]) => ({
      exerciseId,
      exercise: exerciseMap.get(exerciseId) ?? null,
      sets: [...sets].sort((a, b) => a.setIndex - b.setIndex),
      templateConfig: templateConfigMap.get(exerciseId),
    }));
  }, [activeWorkout, activeSets, exerciseMap, templateExercises]);

  const elapsedSeconds = useMemo(() => {
    if (!activeWorkout?.startedAt || nowMs <= 0) return 0;
    const startMs = new Date(activeWorkout.startedAt).getTime();
    return Math.max(0, Math.floor((nowMs - startMs) / 1000));
  }, [activeWorkout, nowMs]);

  function startRestTimer(seconds: number) {
    setRestPresetSec(seconds);
    setRestRemainingSec(seconds);
    setRestRunning(seconds > 0);
  }

  async function handleStartEmpty() {
    setCompletionSummary(null);
    await startStrengthWorkoutInDexie({ date: today });
    toast.success("Workout gestartet");
  }

  async function handleStartTemplate(tpl: LocalWorkoutTemplate) {
    setCompletionSummary(null);
    await startStrengthWorkoutInDexie({ template: tpl, date: today });
    toast.success(`"${tpl.name}" gestartet`);
  }

  async function handleLogCardio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = cardioName.trim() || "Ausdauer-Einheit";
    const duration = Math.max(1, Math.round(Number(cardioDuration) || 0));
    const distanceKm = Number(cardioDistance.replace(",", ".")) || undefined;
    const avgHr = Number(cardioAvgHr) || undefined;
    const activeKcal = Math.max(0, Math.round(Number(cardioActiveKcal) || 0));

    const nowIso = new Date().toISOString();
    await upsertLocalRecord("workouts", {
      date: today,
      templateId: null,
      name: cleanName,
      startedAt: nowIso,
      endedAt: nowIso,
      durationMinutes: duration,
      totalVolumeKg: 0,
      notes: formatCardioNotes("", { distanceKm, avgHr, activeKcal }),
      externalId: null,
      externalSource: "cardio",
    });

    if (addCardioToDaily && activeKcal > 0 && today) {
      const currentState = await localDb.dailyState
        .where("date")
        .equals(today)
        .filter((s) => s.deletedAt === null)
        .first();

      await upsertLocalRecord("dailyState", {
        id:
          currentState?.id ??
          getDeterministicDateRecordId("dailyState", today),
        date: today,
        dayType: currentState?.dayType ?? "cardio",
        isPlannedRestDay: currentState?.isPlannedRestDay ?? false,
        targetKcalOverride: currentState?.targetKcalOverride ?? null,
        activeKcal: (currentState?.activeKcal ?? 0) + activeKcal,
        steps: currentState?.steps ?? null,
        sleepMinutes: currentState?.sleepMinutes ?? null,
        restingHr: currentState?.restingHr ?? null,
        wearableSyncedAt: currentState?.wearableSyncedAt ?? null,
      });
    }

    toast.success(`"${cleanName}" gespeichert`);
    setCardioOpen(false);
  }

  async function handleAddExerciseToWorkout(ex: LocalExercise) {
    if (!activeWorkout) return;
    const hint = getExerciseOverloadHint(
      ex.id,
      allWorkouts,
      allSets,
      undefined,
      activeWorkout.id,
    );
    await upsertLocalRecord("workoutSets", {
      workoutId: activeWorkout.id,
      exerciseId: ex.id,
      setIndex: 1,
      setType: "working",
      weightKg: hint?.recommendedWeightKg ?? 0,
      reps: hint?.recommendedReps[0] ?? 8,
      rpe: null,
      rir: null,
      isCompleted: false,
      notes: null,
    });
    setAddExerciseOpen(false);
    setExSearch("");
  }

  async function handleAddSet(
    exerciseId: string,
    existingSets: LocalWorkoutSet[],
  ) {
    if (!activeWorkout) return;
    const lastSet = existingSets[existingSets.length - 1];
    await upsertLocalRecord("workoutSets", {
      workoutId: activeWorkout.id,
      exerciseId,
      setIndex: existingSets.length + 1,
      setType: "working",
      weightKg: lastSet?.weightKg ?? 0,
      reps: lastSet?.reps ?? 8,
      rpe: null,
      rir: null,
      isCompleted: false,
      notes: null,
    });
  }

  async function handleUpdateSet(
    set: LocalWorkoutSet,
    patch: Partial<
      Pick<LocalWorkoutSet, "weightKg" | "reps" | "rpe" | "setType" | "isCompleted">
    >,
  ) {
    const nextCompleted = patch.isCompleted ?? set.isCompleted;
    await upsertLocalRecord("workoutSets", {
      ...set,
      ...patch,
    });

    if (patch.isCompleted === true && nextCompleted && !set.isCompleted) {
      startRestTimer(restPresetSec);
    }
  }

  async function handleFinishWorkout() {
    if (!activeWorkout) return;

    const completedWorkingSets = activeSets.filter(
      (s) => s.isCompleted && s.setType !== "warmup",
    );
    const totalVolumeKg = round1(
      completedWorkingSets.reduce((acc, s) => acc + s.weightKg * s.reps, 0),
    );

    const startMs = activeWorkout.startedAt
      ? new Date(activeWorkout.startedAt).getTime()
      : Date.now();
    const durationMinutes = Math.max(
      1,
      Math.round((Date.now() - startMs) / 60000),
    );

    // Neue 1RM-PRs erkennen
    const newPrNames: string[] = [];
    for (const group of groupedExercises) {
      const priorBest =
        getExerciseOverloadHint(
          group.exerciseId,
          allWorkouts,
          allSets,
          undefined,
          activeWorkout.id,
        )?.bestEstimated1RM ?? 0;

      const todayBest = Math.max(
        0,
        ...group.sets
          .filter((s) => s.isCompleted && s.setType !== "warmup")
          .map((s) => estimate1RM(s.weightKg, s.reps)),
      );

      if (todayBest > priorBest && todayBest > 0 && group.exercise) {
        newPrNames.push(`${group.exercise.name} (${todayBest} kg 1RM)`);
      }
    }

    await upsertLocalRecord("workouts", {
      ...activeWorkout,
      endedAt: new Date().toISOString(),
      durationMinutes,
      totalVolumeKg,
    });

    // Optional dailyState.dayType auf "strength" setzen, falls noch Standard
    if (activeWorkout.date) {
      const currentState = await localDb.dailyState
        .where("date")
        .equals(activeWorkout.date)
        .filter((s) => s.deletedAt === null)
        .first();
      if (!currentState || currentState.dayType === "training") {
        const tpl = activeWorkout.templateId
          ? templates.find((t) => t.id === activeWorkout.templateId)
          : undefined;
        await upsertLocalRecord("dailyState", {
          id:
            currentState?.id ??
            getDeterministicDateRecordId("dailyState", activeWorkout.date),
          date: activeWorkout.date,
          dayType: tpl?.dayType ?? "strength",
          isPlannedRestDay: currentState?.isPlannedRestDay ?? false,
          targetKcalOverride: currentState?.targetKcalOverride ?? null,
          activeKcal: currentState?.activeKcal ?? null,
          steps: currentState?.steps ?? null,
          sleepMinutes: currentState?.sleepMinutes ?? null,
          restingHr: currentState?.restingHr ?? null,
          wearableSyncedAt: currentState?.wearableSyncedAt ?? null,
        });
      }
    }

    setRestRunning(false);
    setRestRemainingSec(0);
    setCompletionSummary({
      workoutName: activeWorkout.name,
      durationMinutes,
      totalVolumeKg,
      completedSets: completedWorkingSets.length,
      newPrNames,
    });
    toast.success("Workout abgeschlossen!");
  }

  async function handleDiscardWorkout() {
    if (!activeWorkout) return;
    if (activeSets.length > 0) {
      await softDeleteLocalRecordsBatch(
        "workoutSets",
        activeSets.map((s) => s.id),
      );
    }
    await softDeleteLocalRecord("workouts", activeWorkout.id);
    setRestRunning(false);
    setRestRemainingSec(0);
    toast.success("Workout verworfen");
  }

  const filteredExercises = useMemo(() => {
    const q = exSearch.trim().toLowerCase();
    return exercises
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
  }, [exercises, exSearch]);

  if (!activeWorkout) {
    return (
      <div className="space-y-4">
        {completionSummary && (
          <Card className="border-emerald-500/40 bg-emerald-500/10">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-emerald-300">
                <Award className="size-5" />
                {completionSummary.workoutName} abgeschlossen!
              </CardTitle>
              <CardDescription className="text-xs text-emerald-200/80">
                {completionSummary.durationMinutes} Min ·{" "}
                {completionSummary.completedSets} Arbeitssätze ·{" "}
                {completionSummary.totalVolumeKg} kg Gesamttonnage
              </CardDescription>
            </CardHeader>
            {completionSummary.newPrNames.length > 0 && (
              <CardContent className="pt-0 text-xs text-emerald-200">
                <strong>Neue e1RM Bestwerte:</strong>{" "}
                {completionSummary.newPrNames.join(", ")}
              </CardContent>
            )}
          </Card>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="border-emerald-500/30 bg-emerald-500/5">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Dumbbell className="size-5 text-emerald-400" />
                Kraft-Workout starten
              </CardTitle>
              <CardDescription className="text-xs">
                Frei trainieren oder aus einem gespeicherten Plan mit Progressive Overload starten.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button
                type="button"
                className="w-full bg-emerald-500 font-semibold text-emerald-950 hover:bg-emerald-400"
                onClick={() => void handleStartEmpty()}
              >
                <Play className="mr-1.5 size-4 fill-current" />
                Leeres Workout starten
              </Button>

              {templates.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-medium text-muted-foreground uppercase">
                    Schnellstart Plan
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {templates.map((tpl) => (
                      <Button
                        key={tpl.id}
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleStartTemplate(tpl)}
                        className="h-8 text-xs"
                      >
                        <Play className="mr-1 size-3 fill-current text-emerald-400" />
                        {tpl.name}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                onSwitchToTemplates && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={onSwitchToTemplates}
                    className="w-full text-xs text-muted-foreground"
                  >
                    Oder zuerst einen Trainingsplan anlegen →
                  </Button>
                )
              )}
            </CardContent>
          </Card>

          <Card className="border-border/70 bg-card/80">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="size-5 text-sky-400" />
                Ausdauer / Sport loggen
              </CardTitle>
              <CardDescription className="text-xs">
                Laufen, Radfahren, Spielsport – optional inkl. Addition zu den Tages-Aktivitätskalorien.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={() => setCardioOpen(true)}
              >
                <Flame className="mr-1.5 size-4 text-sky-400" />
                Ausdauer-Einheit eintragen
              </Button>
            </CardContent>
          </Card>
        </div>

        <Dialog open={cardioOpen} onOpenChange={setCardioOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Ausdauer / Sport loggen</DialogTitle>
              <DialogDescription>
                Datum: {today} – Krafttraining wird nicht doppelt gezählt.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleLogCardio} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="cardio-name">Aktivität *</Label>
                <Input
                  id="cardio-name"
                  value={cardioName}
                  onChange={(e) => setCardioName(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cardio-dur">Dauer (Min.)</Label>
                  <Input
                    id="cardio-dur"
                    type="number"
                    min="1"
                    value={cardioDuration}
                    onChange={(e) => setCardioDuration(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cardio-dist">Distanz (km)</Label>
                  <Input
                    id="cardio-dist"
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="optional"
                    value={cardioDistance}
                    onChange={(e) => setCardioDistance(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cardio-hr">Ø HF (bpm)</Label>
                  <Input
                    id="cardio-hr"
                    type="number"
                    min="40"
                    max="230"
                    placeholder="optional"
                    value={cardioAvgHr}
                    onChange={(e) => setCardioAvgHr(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cardio-kcal">Aktive kcal</Label>
                  <Input
                    id="cardio-kcal"
                    type="number"
                    min="0"
                    value={cardioActiveKcal}
                    onChange={(e) => setCardioActiveKcal(e.target.value)}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-xs">
                <input
                  type="checkbox"
                  checked={addCardioToDaily}
                  onChange={(e) => setAddCardioToDaily(e.target.checked)}
                  className="size-4 accent-emerald-500"
                />
                <span>Aktivitätskalorien zu heute (`dailyState.activeKcal`) addieren</span>
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCardioOpen(false)}
                >
                  Abbrechen
                </Button>
                <Button
                  type="submit"
                  className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
                >
                  Speichern
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Live-Header & Pausen-Timer */}
      <Card className="sticky top-2 z-20 border-emerald-500/35 bg-card/95 backdrop-blur-md">
        <CardContent className="space-y-3 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold">{activeWorkout.name}</p>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                <Clock className="size-3.5 text-emerald-400" />
                Dauer: {formatDurationClock(elapsedSeconds)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleDiscardWorkout()}
                className="h-8 text-xs text-muted-foreground hover:text-destructive"
              >
                Verwerfen
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 bg-emerald-500 font-semibold text-emerald-950 hover:bg-emerald-400"
                onClick={() => void handleFinishWorkout()}
              >
                <Check className="mr-1 size-4" />
                Abschließen
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
            <div className="flex items-center gap-2">
              <Timer
                className={cn(
                  "size-4",
                  restRunning ? "animate-pulse text-amber-400" : "text-muted-foreground",
                )}
              />
              <span className="text-xs font-semibold tabular-nums">
                Pause:{" "}
                {restRemainingSec > 0
                  ? formatDurationClock(restRemainingSec)
                  : "Bereit"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {[60, 90, 120, 180].map((sec) => (
                <Button
                  key={sec}
                  type="button"
                  size="sm"
                  variant={restPresetSec === sec && restRunning ? "default" : "secondary"}
                  onClick={() => startRestTimer(sec)}
                  className="h-7 px-2 text-[11px]"
                >
                  {sec}s
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => startRestTimer(restRemainingSec + 30)}
                className="h-7 px-2 text-[11px]"
              >
                +30s
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => {
                  setRestRunning(false);
                  setRestRemainingSec(0);
                }}
                aria-label="Timer zurücksetzen"
                className="size-7"
              >
                <RotateCcw className="size-3.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Übungs-Karten */}
      {groupedExercises.map((group) => {
        const overload = getExerciseOverloadHint(
          group.exerciseId,
          allWorkouts,
          allSets,
          group.templateConfig
            ? {
                targetSets: group.templateConfig.targetSets,
                targetRepsMin: group.templateConfig.targetRepsMin,
                targetRepsMax: group.templateConfig.targetRepsMax,
              }
            : undefined,
          activeWorkout.id,
        );

        return (
          <Card key={group.exerciseId} className="border-border/70 bg-card/80">
            <CardHeader className="space-y-2 px-4 pt-3.5 pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-bold">
                    {group.exercise?.name ?? "Übung"}
                  </CardTitle>
                  {group.exercise && (
                    <p className="text-[11px] text-muted-foreground">
                      {group.exercise.muscleGroup}
                      {group.templateConfig
                        ? ` · Ziel ${group.templateConfig.targetSets} × ${group.templateConfig.targetRepsMin}–${group.templateConfig.targetRepsMax}`
                        : ""}
                    </p>
                  )}
                </div>
              </div>

              {overload && (
                <div className="flex flex-col gap-0.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs">
                  <span className="text-muted-foreground tabular-nums">
                    Letztes Mal ({overload.lastDate}):{" "}
                    <strong className="text-foreground">
                      {overload.lastSummaryText}
                    </strong>
                  </span>
                  <span className="flex items-center gap-1 font-semibold text-emerald-300 tabular-nums">
                    <TrendingUp className="size-3.5 shrink-0" />
                    Ziel heute: {overload.todayTargetText}
                    {overload.bestEstimated1RM > 0
                      ? ` · Best e1RM: ${overload.bestEstimated1RM} kg`
                      : ""}
                  </span>
                </div>
              )}
            </CardHeader>

            <CardContent className="space-y-2 px-3 pb-3.5">
              <div className="grid grid-cols-[2.25rem_1fr_1fr_3.5rem_2.5rem_2rem] items-center gap-1.5 px-1 text-[10px] font-medium text-muted-foreground uppercase">
                <span className="text-center">Satz</span>
                <span>kg</span>
                <span>Reps</span>
                <span>RPE</span>
                <span className="text-center">OK</span>
                <span />
              </div>

              {group.sets.map((set, idx) => {
                const isWarmup = set.setType === "warmup";

                return (
                  <div
                    key={set.id}
                    className={cn(
                      "grid grid-cols-[2.25rem_1fr_1fr_3.5rem_2.5rem_2rem] items-center gap-1.5 rounded-xl border px-1.5 py-1.5 transition-colors",
                      set.isCompleted
                        ? "border-emerald-500/40 bg-emerald-500/10"
                        : "border-border/60 bg-background/40",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSet(set, {
                          setType: isWarmup ? "working" : "warmup",
                        })
                      }
                      title="Tippen für Warmup (W) / Arbeitssatz"
                      className={cn(
                        "flex h-8 items-center justify-center rounded-lg text-xs font-bold",
                        isWarmup
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-secondary text-foreground",
                      )}
                    >
                      {isWarmup ? "W" : idx + 1}
                    </button>

                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="0"
                      value={set.weightKg}
                      onChange={(e) =>
                        void handleUpdateSet(set, {
                          weightKg: Math.max(
                            0,
                            Number(e.target.value.replace(",", ".")) || 0,
                          ),
                        })
                      }
                      className="h-9 px-2 text-center text-sm font-semibold tabular-nums"
                    />

                    <Input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={set.reps}
                      onChange={(e) =>
                        void handleUpdateSet(set, {
                          reps: Math.max(
                            0,
                            Math.round(Number(e.target.value) || 0),
                          ),
                        })
                      }
                      className="h-9 px-2 text-center text-sm font-semibold tabular-nums"
                    />

                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="6"
                      max="10"
                      placeholder="–"
                      value={set.rpe ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        void handleUpdateSet(set, {
                          rpe: raw
                            ? Math.min(10, Math.max(5, Number(raw) || 8))
                            : null,
                        });
                      }}
                      className="h-9 px-1 text-center text-xs tabular-nums"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSet(set, {
                          isCompleted: !set.isCompleted,
                        })
                      }
                      aria-label="Satz abhaken"
                      className={cn(
                        "flex h-9 items-center justify-center rounded-lg border transition-colors",
                        set.isCompleted
                          ? "border-emerald-400 bg-emerald-500 text-emerald-950"
                          : "border-border bg-secondary text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Check className="size-4 stroke-[2.5]" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void softDeleteLocalRecord("workoutSets", set.id)
                      }
                      aria-label="Satz löschen"
                      className="flex h-8 items-center justify-center text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                );
              })}

              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleAddSet(group.exerciseId, group.sets)}
                className="w-full h-8 text-xs"
              >
                <Plus className="mr-1 size-3.5" />
                Satz hinzufügen
              </Button>
            </CardContent>
          </Card>
        );
      })}

      <Button
        type="button"
        variant="outline"
        className="h-11 w-full border-dashed"
        onClick={() => setAddExerciseOpen(true)}
      >
        <Plus className="mr-1.5 size-4" />
        Übung hinzufügen
      </Button>

      <Dialog open={addExerciseOpen} onOpenChange={setAddExerciseOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Übung zum Workout hinzufügen</DialogTitle>
            <DialogDescription>
              Wähle eine Übung aus deiner Bibliothek.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={exSearch}
                onChange={(e) => setExSearch(e.target.value)}
                placeholder="Übung suchen…"
                className="pl-9"
                autoFocus
              />
            </div>

            <ScrollArea className="h-72 rounded-xl border border-border/60">
              {filteredExercises.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  Keine Übungen gefunden.
                </p>
              ) : (
                <div className="divide-y divide-border/50">
                  {filteredExercises.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => void handleAddExerciseToWorkout(ex)}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-muted/50"
                    >
                      <div>
                        <p className="text-sm font-medium">{ex.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {ex.muscleGroup}
                        </p>
                      </div>
                      <Plus className="size-4 text-emerald-400" />
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
