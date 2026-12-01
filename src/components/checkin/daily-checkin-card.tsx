"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CheckCircle2, ChevronDown, ChevronUp, HeartPulse } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getDeterministicDateRecordId,
  localDb,
  upsertLocalRecord,
  type LocalDailyCheckin,
} from "@/db/local";
import { cn } from "@/lib/utils";

interface ScaleMetricConfig {
  field: "energy" | "mood" | "hunger" | "soreness";
  label: string;
  lowHint: string;
  highHint: string;
  invertColors?: boolean;
}

// `mood` im Schema repräsentiert Schlafqualität (1-5) im 10-Sekunden-Check-In
const CHECKIN_SCALES: ScaleMetricConfig[] = [
  {
    field: "energy",
    label: "Energie",
    lowHint: "müde",
    highHint: "top",
  },
  {
    field: "mood",
    label: "Schlafqualität",
    lowHint: "schlecht",
    highHint: "erholsam",
  },
  {
    field: "hunger",
    label: "Hunger",
    lowHint: "kein",
    highHint: "stark",
    invertColors: true,
  },
  {
    field: "soreness",
    label: "Muskelkater",
    lowHint: "frisch",
    highHint: "stark",
    invertColors: true,
  },
];

function getScaleButtonStyle(
  value: number,
  active: boolean,
  invertColors?: boolean,
): string {
  if (!active) {
    return "border-border/70 bg-muted/20 text-muted-foreground hover:bg-muted/40 hover:text-foreground";
  }
  const goodLevel = invertColors ? 6 - value : value;
  if (goodLevel >= 4) {
    return "border-emerald-500/60 bg-emerald-500/25 text-emerald-300";
  }
  if (goodLevel === 3) {
    return "border-amber-500/60 bg-amber-500/25 text-amber-300";
  }
  return "border-red-500/60 bg-red-500/25 text-red-300";
}

function CheckinNotesInput({
  checkin,
  date,
}: {
  checkin?: LocalDailyCheckin;
  date: string;
}) {
  const [notes, setNotes] = useState(checkin?.notes ?? "");

  async function saveNotes() {
    const trimmed = notes.trim() || null;
    if (trimmed === (checkin?.notes ?? null)) return;

    await upsertLocalRecord("dailyCheckins", {
      id: checkin?.id ?? getDeterministicDateRecordId("dailyCheckins", date),
      date,
      energy: checkin?.energy ?? null,
      hunger: checkin?.hunger ?? null,
      stress: checkin?.stress ?? null,
      soreness: checkin?.soreness ?? null,
      digestion: checkin?.digestion ?? null,
      mood: checkin?.mood ?? null,
      notes: trimmed,
    });
    toast.success("Check-In Notiz gespeichert");
  }

  return (
    <div className="flex gap-2 pt-1">
      <Input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => void saveNotes()}
        placeholder="Notiz (z. B. Training, Stress, Restaurantbesuch…)"
        className="h-9 text-xs"
      />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-9 shrink-0 text-xs"
        onClick={() => void saveNotes()}
      >
        Notiz sichern
      </Button>
    </div>
  );
}

export function DailyCheckinCard({ date }: { date: string }) {
  const checkin = useLiveQuery(
    async () =>
      date
        ? localDb.dailyCheckins
            .where("date")
            .equals(date)
            .filter((c) => c.deletedAt === null)
            .first()
        : undefined,
    [date],
  );

  const isComplete = Boolean(
    checkin &&
      checkin.energy !== null &&
      checkin.mood !== null &&
      checkin.hunger !== null &&
      checkin.soreness !== null,
  );

  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const expanded = manualExpanded ?? !isComplete;

  async function handleSelectRating(
    field: ScaleMetricConfig["field"],
    value: number,
  ) {
    if (!date) return;

    await upsertLocalRecord("dailyCheckins", {
      id: checkin?.id ?? getDeterministicDateRecordId("dailyCheckins", date),
      date,
      energy: field === "energy" ? value : checkin?.energy ?? null,
      hunger: field === "hunger" ? value : checkin?.hunger ?? null,
      stress: checkin?.stress ?? null,
      soreness: field === "soreness" ? value : checkin?.soreness ?? null,
      digestion: checkin?.digestion ?? null,
      mood: field === "mood" ? value : checkin?.mood ?? null,
      notes: checkin?.notes ?? null,
    });
  }

  return (
    <Card className="border-border/70 bg-card/80">
      <CardHeader className="px-4 py-3">
        <button
          type="button"
          onClick={() => setManualExpanded(!expanded)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2">
            {isComplete ? (
              <CheckCircle2 className="size-4 text-emerald-400" />
            ) : (
              <HeartPulse className="size-4 text-emerald-400" />
            )}
            <CardTitle className="text-sm font-semibold">
              10-Sekunden Daily Check-In
            </CardTitle>
            {isComplete && !expanded && checkin && (
              <span className="text-xs text-muted-foreground tabular-nums">
                E {checkin.energy}/5 · S {checkin.mood}/5 · H {checkin.hunger}/5 · MK{" "}
                {checkin.soreness}/5
              </span>
            )}
          </div>
          {expanded ? (
            <ChevronUp className="size-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="size-4 text-muted-foreground" />
          )}
        </button>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-3 px-4 pt-0 pb-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {CHECKIN_SCALES.map((scale) => {
              const currentValue = checkin?.[scale.field] ?? null;

              return (
                <div
                  key={scale.field}
                  className="space-y-1.5 rounded-xl border border-border/60 bg-muted/20 p-2.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{scale.label}</span>
                    <span className="text-[10px] text-muted-foreground">
                      1={scale.lowHint} · 5={scale.highHint}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => void handleSelectRating(scale.field, num)}
                        className={cn(
                          "h-8 rounded-lg border text-xs font-semibold tabular-nums transition-colors",
                          getScaleButtonStyle(
                            num,
                            currentValue === num,
                            scale.invertColors,
                          ),
                        )}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <CheckinNotesInput
            key={`${date}-${checkin?.updatedAt ?? "empty"}`}
            checkin={checkin}
            date={date}
          />
        </CardContent>
      )}
    </Card>
  );
}
