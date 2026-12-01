"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Flame, Plus, ScanBarcode, Sparkles } from "lucide-react";
import { DailyCheckinCard } from "@/components/checkin/daily-checkin-card";
import { useQuickActions } from "@/components/nav/quick-actions-provider";
import { DateNavigator } from "@/components/nutrition/date-navigator";
import { DiaryTab } from "@/components/nutrition/diary-tab";
import { MacroFinderDialog } from "@/components/nutrition/macro-finder-dialog";
import { QuickWeightCard } from "@/components/progress/quick-weight-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  DEFAULT_MACRO_TARGETS,
  localDb,
  type LocalFoodLog,
} from "@/db/local";
import { sumFoodLogs } from "@/lib/nutrition";
import { calculateSmartStreak } from "@/lib/streak";
import { useTodayDate } from "@/lib/use-today";
import { cn } from "@/lib/utils";

function clampPercent(value: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / target) * 100)));
}

export default function TodayPage() {
  const today = useTodayDate();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const date = selectedDate ?? today;
  const [macroFinderOpen, setMacroFinderOpen] = useState(false);
  const { openBarcodeScanner, openProductSearch, openAiScanner } =
    useQuickActions();

  const settings = useLiveQuery(
    () =>
      localDb.userSettings.filter((row) => row.deletedAt === null).first(),
    [],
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

  const targets = settings?.fixedTargets ?? DEFAULT_MACRO_TARGETS;
  const totals = useMemo(() => sumFoodLogs(logs), [logs]);

  const kcalRemaining = Math.round(targets.kcal - totals.kcal);
  const kcalPct = clampPercent(totals.kcal, targets.kcal);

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
      <div className="space-y-2">
        <DateNavigator
          date={date}
          onChangeDate={setSelectedDate}
          title="Heute"
        />

        {/* Streak-Badge */}
        {today && (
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
        )}
      </div>

      {/* Kalorien- & Makro-Cockpit */}
      <Card className="border-border/70 bg-card/85">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Kalorien-Cockpit
            </p>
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
    </div>
  );
}
