"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDownRight, ArrowUpRight, Check, Scale } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { localDb, upsertLocalRecord } from "@/db/local";
import { computeWeightTrend } from "@/lib/body-metrics";
import { cn } from "@/lib/utils";

export function QuickWeightCard({ date }: { date: string }) {
  const metrics = useLiveQuery(
    () => localDb.bodyMetrics.filter((m) => m.deletedAt === null).toArray(),
    [],
    [],
  );

  const summary = useMemo(() => computeWeightTrend(metrics), [metrics]);
  const todayEntry = useMemo(
    () =>
      metrics
        .filter((m) => m.date === date && m.weightKg !== null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0],
    [metrics, date],
  );

  const [quickInput, setQuickInput] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleQuickSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number(quickInput.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 20 || parsed > 350) {
      toast.error("Bitte gültiges Gewicht in kg eingeben.");
      return;
    }

    setSaving(true);
    try {
      await upsertLocalRecord("bodyMetrics", {
        id: todayEntry?.id,
        date,
        weightKg: Math.round(parsed * 10) / 10,
        bodyFatPct: todayEntry?.bodyFatPct ?? null,
        waistCm: todayEntry?.waistCm ?? null,
        chestCm: todayEntry?.chestCm ?? null,
        armCm: todayEntry?.armCm ?? null,
        thighCm: todayEntry?.thighCm ?? null,
        notes: todayEntry?.notes ?? null,
      });
      setQuickInput("");
      toast.success(`Gewicht ${parsed} kg gespeichert`);
    } catch {
      toast.error("Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-border/70 bg-card/80">
      <CardContent className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Scale className="size-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Waage & 7-Tage-Trend
            </p>
            {summary.latestWeightKg !== null ? (
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-base font-bold tabular-nums">
                  {todayEntry?.weightKg ?? summary.latestWeightKg} kg
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  Trend: <strong className="text-foreground">{summary.currentTrendKg} kg</strong>
                </span>
                {summary.deltaVsLastWeekKg !== null && (
                  <span
                    className={cn(
                      "inline-flex items-center text-xs font-medium tabular-nums",
                      summary.deltaVsLastWeekKg <= 0
                        ? "text-emerald-400"
                        : "text-amber-400",
                    )}
                  >
                    {summary.deltaVsLastWeekKg <= 0 ? (
                      <ArrowDownRight className="mr-0.5 size-3.5" />
                    ) : (
                      <ArrowUpRight className="mr-0.5 size-3.5" />
                    )}
                    {summary.deltaVsLastWeekKg > 0 ? "+" : ""}
                    {summary.deltaVsLastWeekKg} kg / 7T
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Noch kein Gewicht erfasst
              </p>
            )}
          </div>
        </div>

        <form onSubmit={handleQuickSave} className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="20"
            max="350"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder={
              todayEntry?.weightKg
                ? `${todayEntry.weightKg} kg`
                : "kg eintragen"
            }
            className="h-9 w-28 text-sm tabular-nums"
          />
          <Button
            type="submit"
            size="sm"
            disabled={saving || !quickInput.trim()}
            className="h-9 bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          >
            <Check className="mr-1 size-4" />
            OK
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
