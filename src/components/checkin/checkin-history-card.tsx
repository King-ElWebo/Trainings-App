"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { HeartPulse } from "lucide-react";
import { localDb } from "@/db/local";
import { shiftLocalDate } from "@/lib/date";
import { round1 } from "@/lib/nutrition";
import { useTodayDate } from "@/lib/use-today";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function CheckinHistoryCard() {
  const today = useTodayDate();

  const checkins = useLiveQuery(
    () => localDb.dailyCheckins.filter((c) => c.deletedAt === null).toArray(),
    [],
    [],
  );

  const summary = useMemo(() => {
    const cutoff = today ? shiftLocalDate(today, -6) : "";
    const recent7d = cutoff
      ? checkins.filter((c) => c.date >= cutoff && c.date <= today)
      : checkins;

    const avgOf = (getter: (c: (typeof checkins)[number]) => number | null) => {
      const vals = recent7d
        .map(getter)
        .filter((v): v is number => typeof v === "number");
      if (vals.length === 0) return null;
      return round1(vals.reduce((a, b) => a + b, 0) / vals.length);
    };

    const recentNotes = [...checkins]
      .filter((c) => Boolean(c.notes))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5);

    return {
      count7d: recent7d.length,
      energyAvg: avgOf((c) => c.energy),
      sleepAvg: avgOf((c) => c.mood),
      hungerAvg: avgOf((c) => c.hunger),
      sorenessAvg: avgOf((c) => c.soreness),
      recentNotes,
    };
  }, [checkins, today]);

  return (
    <Card className="border-border/70 bg-card/80">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <HeartPulse className="size-4 text-emerald-400" />
          Check-In-Historie (Ø 7 Tage)
        </CardTitle>
        <CardDescription className="text-xs">
          {summary.count7d} Check-Ins in den letzten 7 Tagen
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
            <p className="text-[11px] text-muted-foreground">Energie</p>
            <p className="text-lg font-bold tabular-nums">
              {summary.energyAvg !== null ? `${summary.energyAvg}/5` : "–"}
            </p>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
            <p className="text-[11px] text-muted-foreground">Schlaf</p>
            <p className="text-lg font-bold tabular-nums">
              {summary.sleepAvg !== null ? `${summary.sleepAvg}/5` : "–"}
            </p>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
            <p className="text-[11px] text-muted-foreground">Hunger</p>
            <p className="text-lg font-bold tabular-nums">
              {summary.hungerAvg !== null ? `${summary.hungerAvg}/5` : "–"}
            </p>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
            <p className="text-[11px] text-muted-foreground">Muskelkater</p>
            <p className="text-lg font-bold tabular-nums">
              {summary.sorenessAvg !== null ? `${summary.sorenessAvg}/5` : "–"}
            </p>
          </div>
        </div>

        {summary.recentNotes.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase">
              Letzte Tagesnotizen
            </p>
            <div className="divide-y divide-border/50 rounded-xl border border-border/60">
              {summary.recentNotes.map((item) => (
                <div key={item.id} className="px-3 py-2 text-xs">
                  <span className="font-semibold tabular-nums">
                    {item.date}:
                  </span>{" "}
                  <span className="text-muted-foreground">{item.notes}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
