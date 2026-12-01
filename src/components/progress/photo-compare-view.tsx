"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Columns2, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { LocalProgressPhoto } from "@/db/local";
import { parseLocalDateString } from "@/lib/date";
import { round1 } from "@/lib/nutrition";

export interface EnrichedProgressPhoto extends LocalProgressPhoto {
  weightSnapshotKg: number | null;
  cleanNotes: string;
}

function daysBetween(dateA: string, dateB: string): number {
  const a = parseLocalDateString(dateA).getTime();
  const b = parseLocalDateString(dateB).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function PhotoCompareView({
  photos,
  initialPhotoAId,
  initialPhotoBId,
}: {
  photos: EnrichedProgressPhoto[];
  initialPhotoAId?: string;
  initialPhotoBId?: string;
}) {
  const sortedAsc = useMemo(
    () => [...photos].sort((a, b) => a.date.localeCompare(b.date)),
    [photos],
  );

  const [photoAId, setPhotoAId] = useState<string>(
    initialPhotoAId ?? sortedAsc[0]?.id ?? "",
  );
  const [photoBId, setPhotoBId] = useState<string>(
    initialPhotoBId ?? sortedAsc[sortedAsc.length - 1]?.id ?? "",
  );
  const [mode, setMode] = useState<"side" | "slider">("side");
  const [sliderPct, setSliderPct] = useState(50);

  const photoA =
    sortedAsc.find((p) => p.id === photoAId) ?? sortedAsc[0] ?? null;
  const photoB =
    sortedAsc.find((p) => p.id === photoBId) ??
    sortedAsc[sortedAsc.length - 1] ??
    null;

  if (sortedAsc.length < 2 || !photoA || !photoB) {
    return (
      <Card className="border-dashed border-border/70 bg-card/40">
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Lade mindestens 2 Form-Fotos hoch, um Vorher/Nachher zu vergleichen.
        </CardContent>
      </Card>
    );
  }

  const dayDelta = daysBetween(photoA.date, photoB.date);
  const weightDelta =
    photoA.weightSnapshotKg !== null && photoB.weightSnapshotKg !== null
      ? round1(photoB.weightSnapshotKg - photoA.weightSnapshotKg)
      : null;

  const urlA = `/api/photos/view?path=${encodeURIComponent(photoA.blobPath)}`;
  const urlB = `/api/photos/view?path=${encodeURIComponent(photoB.blobPath)}`;

  return (
    <Card className="border-border/70 bg-card/80">
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ArrowLeftRight className="size-4 text-emerald-400" />
            Form-Vergleich
          </CardTitle>

          <div className="flex items-center gap-1 rounded-lg border border-border/70 bg-muted/30 p-0.5">
            <Button
              type="button"
              size="sm"
              variant={mode === "side" ? "default" : "ghost"}
              onClick={() => setMode("side")}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Columns2 className="size-3.5" />
              Nebeneinander
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "slider" ? "default" : "ghost"}
              onClick={() => setMode("slider")}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <SlidersHorizontal className="size-3.5" />
              Slider
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Select
            value={photoA.id}
            onValueChange={(val) => {
              if (val) setPhotoAId(val);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortedAsc.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  A: {p.date} ({p.pose})
                  {p.weightSnapshotKg ? ` · ${p.weightSnapshotKg} kg` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={photoB.id}
            onValueChange={(val) => {
              if (val) setPhotoBId(val);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortedAsc.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  B: {p.date} ({p.pose})
                  {p.weightSnapshotKg ? ` · ${p.weightSnapshotKg} kg` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline" className="tabular-nums">
            {dayDelta >= 0 ? `+${dayDelta}` : dayDelta} Tage
          </Badge>
          {weightDelta !== null && (
            <Badge
              variant="secondary"
              className="border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 tabular-nums"
            >
              {weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {mode === "side" ? (
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: "Vorher (A)", photo: photoA, url: urlA },
              { label: "Nachher (B)", photo: photoB, url: urlB },
            ].map((entry) => (
              <div
                key={entry.label}
                className="overflow-hidden rounded-xl border border-border/70 bg-black/50"
              >
                <div className="aspect-[3/4] w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={entry.url}
                    alt={entry.label}
                    className="size-full object-cover"
                  />
                </div>
                <div className="flex items-center justify-between px-2.5 py-2 text-xs">
                  <span className="font-medium tabular-nums">
                    {entry.photo.date}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {entry.photo.weightSnapshotKg !== null
                      ? `${entry.photo.weightSnapshotKg} kg`
                      : entry.photo.pose}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative mx-auto aspect-[3/4] max-w-md overflow-hidden rounded-xl border border-border/70 bg-black select-none">
              {/* Foto B als Hintergrund */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlB}
                alt="Nachher"
                className="absolute inset-0 size-full object-cover"
              />

              {/* Foto A geclippt per Slider */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urlA}
                  alt="Vorher"
                  className="size-full object-cover"
                />
              </div>

              {/* Trennlinie */}
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]"
                style={{ left: `${sliderPct}%` }}
              />

              <div className="pointer-events-none absolute top-2 left-2 rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white tabular-nums">
                {photoA.date}
                {photoA.weightSnapshotKg ? ` · ${photoA.weightSnapshotKg} kg` : ""}
              </div>
              <div className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white tabular-nums">
                {photoB.date}
                {photoB.weightSnapshotKg ? ` · ${photoB.weightSnapshotKg} kg` : ""}
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={sliderPct}
              onChange={(e) => setSliderPct(Number(e.target.value))}
              aria-label="Vorher-Nachher-Slider"
              className="w-full accent-emerald-500"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
