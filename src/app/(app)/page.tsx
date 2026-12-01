"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Activity,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Pencil,
  Plus,
  ScanBarcode,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { DailyCheckinCard } from "@/components/checkin/daily-checkin-card";
import { useQuickActions } from "@/components/nav/quick-actions-provider";
import { DateNavigator } from "@/components/nutrition/date-navigator";
import { DiaryTab } from "@/components/nutrition/diary-tab";
import { MacroFinderDialog } from "@/components/nutrition/macro-finder-dialog";
import { QuickWeightCard } from "@/components/progress/quick-weight-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  getDeterministicDateRecordId,
  localDb,
  upsertLocalRecord,
  type LocalDailyState,
  type LocalFoodLog,
} from "@/db/local";
import {
  computeEffectiveTargets,
  PRIMARY_DAY_TYPES,
  type PrimaryDayType,
} from "@/lib/calorie-targets";
import { sumFoodLogs } from "@/lib/nutrition";
import { calculateSmartStreak } from "@/lib/streak";
import { useTodayDate } from "@/lib/use-today";
import { cn } from "@/lib/utils";

function clampPercent(value: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / target) * 100)));
}

function formatSleepMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function formatWearableSyncTime(iso: string): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return "";
  return new Intl.DateTimeFormat("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function ActivityEditForm({
  date,
  dailyState,
  onClose,
}: {
  date: string;
  dailyState: LocalDailyState | undefined;
  onClose: () => void;
}) {
  const [activeKcal, setActiveKcal] = useState(
    dailyState?.activeKcal !== null && dailyState?.activeKcal !== undefined
      ? String(dailyState.activeKcal)
      : "0",
  );
  const [steps, setSteps] = useState(
    dailyState?.steps !== null && dailyState?.steps !== undefined
      ? String(dailyState.steps)
      : "0",
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!date) return;

    setSaving(true);
    try {
      const nextActive = Math.max(0, Math.round(Number(activeKcal) || 0));
      const nextSteps = Math.max(0, Math.round(Number(steps) || 0));

      await upsertLocalRecord("dailyState", {
        id:
          dailyState?.id ?? getDeterministicDateRecordId("dailyState", date),
        date,
        dayType: dailyState?.dayType ?? "strength",
        isPlannedRestDay: dailyState?.isPlannedRestDay ?? false,
        targetKcalOverride: dailyState?.targetKcalOverride ?? null,
        activeKcal: nextActive,
        steps: nextSteps,
        sleepMinutes: dailyState?.sleepMinutes ?? null,
        restingHr: dailyState?.restingHr ?? null,
        wearableSyncedAt: dailyState?.wearableSyncedAt ?? null,
      });

      toast.success("Aktivitätsdaten gespeichert");
      onClose();
    } catch {
      toast.error("Aktivität konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="daily-active-kcal">Aktive kcal</Label>
          <Input
            id="daily-active-kcal"
            type="number"
            min="0"
            step="10"
            value={activeKcal}
            onChange={(e) => setActiveKcal(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="daily-steps">Schritte</Label>
          <Input
            id="daily-steps"
            type="number"
            min="0"
            step="100"
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          type="submit"
          disabled={saving}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          Speichern
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function TodayPage() {
  const today = useTodayDate();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const date = selectedDate ?? today;
  const [macroFinderOpen, setMacroFinderOpen] = useState(false);
  const [activityDialogOpen, setActivityDialogOpen] = useState(false);
  const { openBarcodeScanner, openProductSearch, openAiScanner } =
    useQuickActions();

  const settings = useLiveQuery(
    () =>
      localDb.userSettings.filter((row) => row.deletedAt === null).first(),
    [],
  );

  const dailyState = useLiveQuery(
    async () =>
      date
        ? localDb.dailyState
            .where("date")
            .equals(date)
            .filter((s) => s.deletedAt === null)
            .first()
        : undefined,
    [date],
  );

  const logs = useLiveQuery(
    () =>
      date
        ? localDb.foodLogs
            .where("date")
            .equals(date)
            .filter((log) => log.deletedAt === null)
            .toArray()
        : Promise.resolve([] as LocalFoodLog[]),
    [date],
    [],
  );

  const allFoodLogs = useLiveQuery(
    () => localDb.foodLogs.filter((l) => l.deletedAt === null).toArray(),
    [],
    [],
  );

  const allCheckins = useLiveQuery(
    () => localDb.dailyCheckins.filter((c) => c.deletedAt === null).toArray(),
    [],
    [],
  );

  const allDailyStates = useLiveQuery(
    () => localDb.dailyState.filter((s) => s.deletedAt === null).toArray(),
    [],
    [],
  );

  const streak = useMemo(
    () =>
      calculateSmartStreak({
        today,
        foodLogs: allFoodLogs,
        dailyCheckins: allCheckins,
        dailyStates: allDailyStates,
        plannedRestWeekdays: settings?.plannedRestWeekdays ?? [],
      }),
    [today, allFoodLogs, allCheckins, allDailyStates, settings],
  );

  const targetSummary = useMemo(
    () => computeEffectiveTargets(settings, dailyState),
    [settings, dailyState],
  );

  const targets = targetSummary.effectiveTargets;
  const totals = useMemo(() => sumFoodLogs(logs), [logs]);

  const hasWearableSummary = Boolean(
    dailyState &&
      (dailyState.steps !== null ||
        dailyState.sleepMinutes !== null ||
        dailyState.restingHr !== null ||
        dailyState.activeKcal !== null ||
        dailyState.wearableSyncedAt !== null),
  );

  const kcalRemaining = Math.round(targets.kcal - totals.kcal);
  const kcalPct = clampPercent(totals.kcal, targets.kcal);

  async function handleSelectDayType(dayType: PrimaryDayType) {
    if (!date) return;
    await upsertLocalRecord("dailyState", {
      id: dailyState?.id ?? getDeterministicDateRecordId("dailyState", date),
      date,
      dayType,
      isPlannedRestDay: dailyState?.isPlannedRestDay ?? false,
      targetKcalOverride: dailyState?.targetKcalOverride ?? null,
      activeKcal: dailyState?.activeKcal ?? null,
      steps: dailyState?.steps ?? null,
      sleepMinutes: dailyState?.sleepMinutes ?? null,
      restingHr: dailyState?.restingHr ?? null,
      wearableSyncedAt: dailyState?.wearableSyncedAt ?? null,
    });
  }

  const macroCards = [
    {
      label: "Eiweiß",
      current: totals.protein,
      target: targets.proteinG,
      indicatorClass: "[&_[data-slot=progress-indicator]]:bg-emerald-400",
      textClass: "text-emerald-400",
    },
    {
      label: "Kohlenhydrate",
      current: totals.carbs,
      target: targets.carbsG,
      indicatorClass: "[&_[data-slot=progress-indicator]]:bg-sky-400",
      textClass: "text-sky-400",
    },
    {
      label: "Fett",
      current: totals.fat,
      target: targets.fatG,
      indicatorClass: "[&_[data-slot=progress-indicator]]:bg-amber-400",
      textClass: "text-amber-400",
    },
  ];

  return (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <DateNavigator
          date={date}
          onChangeDate={setSelectedDate}
          title="Heute"
        />

        {/* Streak-Badge + kompakter Tagestyp-Umschalter */}
        {today && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="secondary"
                className="gap-1.5 border border-amber-500/30 bg-amber-500/10 text-amber-300"
              >
                <Flame className="size-3.5 fill-amber-400 text-amber-400" />
                <span className="tabular-nums">
                  {streak.currentStreak}{" "}
                  {streak.currentStreak === 1 ? "Tag" : "Tage"} Streak
                </span>
                {streak.longestStreak > streak.currentStreak && (
                  <span className="text-[10px] text-amber-200/70">
                    (Rekord: {streak.longestStreak})
                  </span>
                )}
              </Badge>

              {streak.todayIsRestDay ? (
                <Badge
                  variant="outline"
                  className="border-emerald-500/40 text-emerald-300"
                >
                  Geschützter Ruhetag
                </Badge>
              ) : !streak.todayLogged ? (
                <Badge variant="outline" className="text-muted-foreground">
                  Heute noch offen
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/20 p-0.5">
              {PRIMARY_DAY_TYPES.map((dt) => {
                const active = targetSummary.dayType === dt.id;
                return (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => void handleSelectDayType(dt.id)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors",
                      active
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {dt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Kalorien- & Makro-Cockpit */}
      <Card className="border-border/70 bg-card/85">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Kalorien-Cockpit
              </p>
              <Badge variant="outline" className="text-[10px]">
                {targetSummary.modeLabel}
              </Badge>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight tabular-nums">
                {totals.kcal}
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">
                / {Math.round(targets.kcal)} kcal
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <div className="text-right">
              <p className="text-xs text-muted-foreground">
                {kcalRemaining >= 0 ? "Offen" : "Über Ziel"}
              </p>
              <p
                className={cn(
                  "text-xl font-bold tabular-nums",
                  kcalRemaining >= 0 ? "text-emerald-400" : "text-red-400",
                )}
              >
                {Math.abs(kcalRemaining)} kcal
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 px-2.5 text-xs text-emerald-300"
              onClick={() => setMacroFinderOpen(true)}
            >
              <Sparkles className="size-3.5" />
              Rest-Makro-Finder
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <Progress
            value={kcalPct}
            className={cn(
              "gap-0 [&_[data-slot=progress-track]]:h-2.5",
              kcalRemaining < 0
                ? "[&_[data-slot=progress-indicator]]:bg-red-400"
                : "[&_[data-slot=progress-indicator]]:bg-emerald-400",
            )}
          />

          {(targetSummary.mode === "activity_adaptive" ||
            targetSummary.activeKcal > 0) && (
            <button
              type="button"
              onClick={() => setActivityDialogOpen(true)}
              className="flex w-full items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-left text-xs transition-colors hover:bg-emerald-500/15"
            >
              <div className="flex items-center gap-2 text-emerald-200 tabular-nums">
                <Activity className="size-3.5 shrink-0 text-emerald-400" />
                <span>
                  Basis {Math.round(targetSummary.baseTargets.kcal)} +{" "}
                  {targetSummary.activityBonusKcal} aktiv (
                  {Math.round(targetSummary.burnFactor * 100)} % von{" "}
                  {targetSummary.activeKcal} kcal) ={" "}
                  <strong>{targets.kcal} kcal</strong>
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-emerald-300">
                <Pencil className="size-3" />
                {dailyState?.steps ? `${dailyState.steps} Schr.` : "Edit"}
              </span>
            </button>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            {macroCards.map((macro) => {
              const remaining =
                Math.round((macro.target - macro.current) * 10) / 10;
              return (
                <div
                  key={macro.label}
                  className="rounded-xl border border-border/60 bg-muted/25 p-2.5"
                >
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {macro.label}
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 text-sm font-bold tabular-nums",
                      macro.textClass,
                    )}
                  >
                    {macro.current}
                    <span className="text-xs font-normal text-muted-foreground">
                      /{macro.target}g
                    </span>
                  </p>
                  <Progress
                    value={clampPercent(macro.current, macro.target)}
                    className={cn(
                      "mt-1.5 gap-0 [&_[data-slot=progress-track]]:h-1.5",
                      macro.indicatorClass,
                    )}
                  />
                  <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">
                    {remaining >= 0
                      ? `${remaining} g offen`
                      : `${Math.abs(remaining)} g drüber`}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-muted/20 px-3 py-2 text-xs text-muted-foreground tabular-nums">
            <span>
              Ballaststoffe:{" "}
              <strong className="text-foreground">{totals.fiber} g</strong>
            </span>
            <span>
              Zucker:{" "}
              <strong className="text-foreground">{totals.sugar} g</strong>
            </span>
            <span>
              Salz: <strong className="text-foreground">{totals.salt} g</strong>
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Wearable-Summary-Leiste */}
      {hasWearableSummary && dailyState && (
        <button
          type="button"
          onClick={() => setActivityDialogOpen(true)}
          className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card/80 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-card"
        >
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 tabular-nums">
            {typeof dailyState.steps === "number" && (
              <span className="inline-flex items-center gap-1 text-foreground">
                <Footprints className="size-3.5 text-emerald-400" />
                <strong>{dailyState.steps.toLocaleString("de-DE")}</strong>{" "}
                <span className="text-muted-foreground">Schritte</span>
              </span>
            )}
            {typeof dailyState.sleepMinutes === "number" &&
              dailyState.sleepMinutes > 0 && (
                <span className="inline-flex items-center gap-1 text-foreground">
                  <Moon className="size-3.5 text-indigo-400" />
                  <strong>{formatSleepMinutes(dailyState.sleepMinutes)}</strong>
                </span>
              )}
            {typeof dailyState.restingHr === "number" &&
              dailyState.restingHr > 0 && (
                <span className="inline-flex items-center gap-1 text-foreground">
                  <HeartPulse className="size-3.5 text-rose-400" />
                  <strong>{dailyState.restingHr}</strong>{" "}
                  <span className="text-muted-foreground">bpm</span>
                </span>
              )}
            {typeof dailyState.activeKcal === "number" &&
              dailyState.activeKcal > 0 && (
                <span className="inline-flex items-center gap-1 text-foreground">
                  <Activity className="size-3.5 text-sky-400" />
                  <strong>{Math.round(dailyState.activeKcal)}</strong>{" "}
                  <span className="text-muted-foreground">aktiv kcal</span>
                </span>
              )}
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
            {dailyState.wearableSyncedAt
              ? `Sync ${formatWearableSyncTime(dailyState.wearableSyncedAt)}`
              : "Aktivität"}
            <Pencil className="size-3" />
          </span>
        </button>
      )}

      {/* Schnelle Aktionsleiste */}
      <div className="grid grid-cols-3 gap-2">
        <Button
          type="button"
          variant="secondary"
          className="h-10 justify-center gap-1.5 px-2 text-xs sm:text-sm"
          onClick={() => openBarcodeScanner({ date })}
        >
          <ScanBarcode className="size-4 shrink-0 text-emerald-400" />
          <span className="truncate">Barcode</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="h-10 justify-center gap-1.5 px-2 text-xs sm:text-sm"
          onClick={() => openAiScanner({ date })}
        >
          <Sparkles className="size-4 shrink-0 text-emerald-400" />
          <span className="truncate">KI-Scan</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="h-10 justify-center gap-1.5 px-2 text-xs sm:text-sm"
          onClick={() => openProductSearch({ date })}
        >
          <Plus className="size-4 shrink-0 text-emerald-400" />
          <span className="truncate">Produkt</span>
        </Button>
      </div>

      {/* Waage & 7-Tage-Trend + 10-Sekunden Daily Check-In */}
      {date && (
        <div className="space-y-3">
          <QuickWeightCard date={date} />
          <DailyCheckinCard date={date} />
        </div>
      )}

      {/* Heutige Mahlzeiten-Übersicht (inkl. aufklappbarer Mahlzeiten-Gruppen) */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold tracking-tight text-muted-foreground">
          Mahlzeiten-Übersicht
        </h2>
        <DiaryTab date={date} />
      </section>

      <MacroFinderDialog
        open={macroFinderOpen}
        onOpenChange={setMacroFinderOpen}
        date={date}
      />

      <Dialog open={activityDialogOpen} onOpenChange={setActivityDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Tages-Aktivität ({date})</DialogTitle>
            <DialogDescription>
              Aktive Kalorien & Schritte für den adaptiven Kalorien-Modus eintragen.
            </DialogDescription>
          </DialogHeader>
          {activityDialogOpen && (
            <ActivityEditForm
              key={`${date}-${dailyState?.updatedAt ?? "0"}`}
              date={date}
              dailyState={dailyState}
              onClose={() => setActivityDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
