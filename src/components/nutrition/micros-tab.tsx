"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  DEFAULT_MICRO_TARGETS,
  localDb,
  type LocalFoodLog,
} from "@/db/local";
import { shiftLocalDate } from "@/lib/date";
import {
  DACH_BASICS_REFERENCE,
  MICRO_FIELDS,
  round1,
  round2,
  sumFoodLogs,
  sumMicros,
} from "@/lib/nutrition";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

function clampPct(value: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / target) * 100)));
}

function MetricProgressRow({
  label,
  unit,
  todayValue,
  avg7dValue,
  target,
  isUpperLimit = false,
}: {
  label: string;
  unit: string;
  todayValue: number;
  avg7dValue: number;
  target: number;
  isUpperLimit?: boolean;
}) {
  const pct = clampPct(todayValue, target);
  const avgPct = clampPct(avg7dValue, target);
  const overLimit = isUpperLimit && todayValue > target;

  return (
    <div className="space-y-1.5 rounded-xl border border-border/60 bg-muted/20 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-semibold">{label}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          <strong className={cn("text-foreground", overLimit && "text-red-400")}>
            {todayValue}
          </strong>{" "}
          / {isUpperLimit ? `max. ${target}` : target} {unit} · Ø 7T:{" "}
          <strong className="text-foreground">{avg7dValue}</strong> {unit}
        </span>
      </div>

      <Progress
        value={pct}
        className={cn(
          "gap-0 [&_[data-slot=progress-track]]:h-2",
          overLimit
            ? "[&_[data-slot=progress-indicator]]:bg-red-400"
            : isUpperLimit
              ? "[&_[data-slot=progress-indicator]]:bg-sky-400"
              : "[&_[data-slot=progress-indicator]]:bg-emerald-400",
        )}
      />

      <div className="flex items-center justify-between text-[10px] text-muted-foreground tabular-nums">
        <span>Heute: {pct}%</span>
        <span>Ø 7T: {avgPct}%</span>
      </div>
    </div>
  );
}

export function MicrosTab({ date }: { date: string }) {
  const settings = useLiveQuery(
    () =>
      localDb.userSettings.filter((row) => row.deletedAt === null).first(),
    [],
  );

  const windowStart = date ? shiftLocalDate(date, -6) : "";

  const logsInWindow = useLiveQuery(
    () =>
      date && windowStart
        ? localDb.foodLogs
            .where("date")
            .between(windowStart, date, true, true)
            .filter((l) => l.deletedAt === null)
            .toArray()
        : Promise.resolve([] as LocalFoodLog[]),
    [date, windowStart],
    [],
  );

  const stats = useMemo(() => {
    const todayLogs = logsInWindow.filter((l) => l.date === date);
    const todayBasics = sumFoodLogs(todayLogs);
    const todayMicros = sumMicros(todayLogs.map((l) => l.micros ?? {}));

    const activeDays = new Set(logsInWindow.map((l) => l.date)).size;
    const divisor = Math.max(1, activeDays);

    const windowBasics = sumFoodLogs(logsInWindow);
    const windowMicros = sumMicros(logsInWindow.map((l) => l.micros ?? {}));

    const avgBasics = {
      fiber: round1(windowBasics.fiber / divisor),
      sugar: round1(windowBasics.sugar / divisor),
      salt: round2(windowBasics.salt / divisor),
    };

    return {
      activeDays,
      todayBasics,
      todayMicros,
      avgBasics,
      windowMicros,
      divisor,
    };
  }, [logsInWindow, date]);

  const microTargets = {
    ...DEFAULT_MICRO_TARGETS,
    ...(settings?.microTargets ?? {}),
  };

  return (
    <div className="space-y-4">
      <Card className="border-border/70 bg-card/80">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">
            Basis-Werte (Heute vs. Ø {stats.activeDays} aktive Tage im 7T-Fenster)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <MetricProgressRow
            label="Ballaststoffe"
            unit="g"
            todayValue={stats.todayBasics.fiber}
            avg7dValue={stats.avgBasics.fiber}
            target={DACH_BASICS_REFERENCE.fiberTargetG}
          />
          <MetricProgressRow
            label="Zucker (Obergrenze)"
            unit="g"
            todayValue={stats.todayBasics.sugar}
            avg7dValue={stats.avgBasics.sugar}
            target={DACH_BASICS_REFERENCE.sugarMaxG}
            isUpperLimit
          />
          <MetricProgressRow
            label="Salz (Obergrenze)"
            unit="g"
            todayValue={stats.todayBasics.salt}
            avg7dValue={stats.avgBasics.salt}
            target={DACH_BASICS_REFERENCE.saltMaxG}
            isUpperLimit
          />
        </CardContent>
      </Card>

      <Card className="border-border/70 bg-card/80">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">
            Vitamine & Mineralstoffe (gegen DACH / eigene Ziele)
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-2">
          {MICRO_FIELDS.map((field) => {
            const todayVal = round2(stats.todayMicros[field.key] ?? 0);
            const avgVal = round2(
              (stats.windowMicros[field.key] ?? 0) / stats.divisor,
            );
            const target =
              microTargets[field.key] && (microTargets[field.key] ?? 0) > 0
                ? (microTargets[field.key] as number)
                : field.dachDefault;

            return (
              <MetricProgressRow
                key={field.key}
                label={field.label}
                unit={field.unit}
                todayValue={todayVal}
                avg7dValue={avgVal}
                target={target}
              />
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
