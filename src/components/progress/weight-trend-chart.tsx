"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Pencil, Plus, Scale, Trash2 } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { WeightEntryDialog } from "@/components/progress/weight-entry-dialog";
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
  type LocalBodyMetric,
} from "@/db/local";
import {
  computeWeightTrend,
  filterWeightPointsByRange,
  formatShortAxisDate,
} from "@/lib/body-metrics";
import { useTodayDate } from "@/lib/use-today";

type RangeOption = "14d" | "30d" | "90d" | "all";

const RANGES: { id: RangeOption; label: string }[] = [
  { id: "14d", label: "14T" },
  { id: "30d", label: "30T" },
  { id: "90d", label: "90T" },
  { id: "all", label: "Alle" },
];

export function WeightTrendChart() {
  const today = useTodayDate();
  const [range, setRange] = useState<RangeOption>("30d");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LocalBodyMetric | null>(
    null,
  );

  const metrics = useLiveQuery(
    () => localDb.bodyMetrics.filter((m) => m.deletedAt === null).toArray(),
    [],
    [],
  );

  const summary = useMemo(() => computeWeightTrend(metrics), [metrics]);

  const chartData = useMemo(
    () =>
      filterWeightPointsByRange(summary.points, range, today).map((pt) => ({
        ...pt,
        label: formatShortAxisDate(pt.date),
      })),
    [summary.points, range, today],
  );

  const recentEntries = useMemo(
    () =>
      [...metrics]
        .filter((m) => m.weightKg !== null)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 12),
    [metrics],
  );

  async function handleDelete(entry: LocalBodyMetric) {
    await softDeleteLocalRecord("bodyMetrics", entry.id);
    toast.success("Messung gelöscht");
  }

  return (
    <Card className="border-border/70 bg-card/80">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Scale className="size-4 text-emerald-400" />
            Körpergewicht & 7-Tage-Trend
          </CardTitle>
          <CardDescription className="text-xs tabular-nums">
            {summary.latestWeightKg !== null
              ? `Aktuell: ${summary.latestWeightKg} kg · 7T-Trend: ${summary.currentTrendKg} kg${
                  summary.deltaVsLastWeekKg !== null
                    ? ` (${summary.deltaVsLastWeekKg > 0 ? "+" : ""}${summary.deltaVsLastWeekKg} kg zur Vorwoche)`
                    : ""
                }`
              : "Noch keine Gewichtsmessungen eingetragen."}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-border/70 bg-muted/30 p-0.5">
            {RANGES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  range === opt.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            size="sm"
            className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
            onClick={() => {
              setEditingEntry(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="mr-1 size-4" />
            Messen
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {chartData.length > 0 ? (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 10, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#a1a1aa", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={["dataMin - 1", "dataMax + 1"]}
                  tick={{ fill: "#a1a1aa", fontSize: 11 }}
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
                <Line
                  type="monotone"
                  dataKey="weightKg"
                  name="Rohgewicht (kg)"
                  stroke="#71717a"
                  strokeWidth={1.5}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
                <Scatter
                  dataKey="weightKg"
                  name="Messwert"
                  fill="#a1a1aa"
                />
                <Line
                  type="monotone"
                  dataKey="movingAvg7d"
                  name="7-Tage-Trend (kg)"
                  stroke="#10b981"
                  strokeWidth={2.75}
                  dot={false}
                  activeDot={{ r: 5, fill: "#10b981" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border/70 text-sm text-muted-foreground">
            Trage deine erste Messung ein, um den 7-Tage-Trend zu sehen.
          </div>
        )}

        {recentEntries.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase">
              Letzte Messungen
            </p>
            <div className="divide-y divide-border/50 rounded-xl border border-border/60">
              {recentEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium tabular-nums">
                      {entry.date}
                    </span>
                    <span className="mx-2 text-muted-foreground">·</span>
                    <span className="font-bold text-emerald-400 tabular-nums">
                      {entry.weightKg} kg
                    </span>
                    {entry.notes && (
                      <span className="ml-2 text-muted-foreground">
                        ({entry.notes})
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingEntry(entry);
                        setDialogOpen(true);
                      }}
                      aria-label="Messung bearbeiten"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => void handleDelete(entry)}
                      aria-label="Messung löschen"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      <WeightEntryDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        entry={editingEntry}
      />
    </Card>
  );
}
