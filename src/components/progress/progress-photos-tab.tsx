"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowLeftRight,
  Camera,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  PhotoCompareView,
  type EnrichedProgressPhoto,
} from "@/components/progress/photo-compare-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  localDb,
  softDeleteLocalRecord,
  upsertLocalRecord,
  type LocalBodyMetric,
} from "@/db/local";
import type { PhotoPose } from "@/db/schema";
import { compressImageToJpeg } from "@/lib/image-compress";
import { useTodayDate } from "@/lib/use-today";
import { cn } from "@/lib/utils";

const POSE_OPTIONS: { id: PhotoPose; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "side", label: "Seite" },
  { id: "back", label: "Rücken" },
  { id: "other", label: "Sonstige" },
];

const WEIGHT_TAG_REGEX = /\n?\[weight:(\d+(?:\.\d+)?)\]/;

function parsePhotoNotes(
  rawNotes: string | null,
  dateWeightFallback: number | null,
): { cleanNotes: string; weightSnapshotKg: number | null } {
  if (!rawNotes) {
    return { cleanNotes: "", weightSnapshotKg: dateWeightFallback };
  }
  const match = WEIGHT_TAG_REGEX.exec(rawNotes);
  const cleanNotes = rawNotes.replace(WEIGHT_TAG_REGEX, "").trim();
  const parsedWeight = match ? Number(match[1]) : null;
  return {
    cleanNotes,
    weightSnapshotKg:
      parsedWeight !== null && Number.isFinite(parsedWeight)
        ? parsedWeight
        : dateWeightFallback,
  };
}

function formatPhotoNotes(
  cleanNotes: string,
  weightSnapshotKg: number | null,
): string | null {
  const tag =
    weightSnapshotKg !== null && weightSnapshotKg > 0
      ? `[weight:${weightSnapshotKg}]`
      : "";
  const combined = [cleanNotes.trim(), tag].filter(Boolean).join("\n");
  return combined || null;
}

function PhotoUploadBody({
  initialDate,
  metrics,
  onClose,
}: {
  initialDate: string;
  metrics: LocalBodyMetric[];
  onClose: () => void;
}) {
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  const latestWeight = useMemo(() => {
    const valid = metrics
      .filter((m) => m.weightKg !== null)
      .sort((a, b) => b.date.localeCompare(a.date));
    const exact = valid.find((m) => m.date === initialDate);
    return exact?.weightKg ?? valid[0]?.weightKg ?? null;
  }, [metrics, initialDate]);

  const [date, setDate] = useState(initialDate);
  const [pose, setPose] = useState<PhotoPose>("front");
  const [weightInput, setWeightInput] = useState(
    latestWeight !== null ? String(latestWeight) : "",
  );
  const [notes, setNotes] = useState("");
  const [compressedBlob, setCompressedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const compressed = await compressImageToJpeg(file, 1200, 0.8);
      setCompressedBlob(compressed.blob);
      setPreviewUrl(compressed.dataUrl);
    } catch {
      toast.error("Bild konnte nicht komprimiert werden.");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!compressedBlob) {
      toast.error("Bitte zuerst ein Foto auswählen oder aufnehmen.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", compressedBlob, "progress.jpg");
      formData.append("date", date);

      const response = await fetch("/api/photos/upload", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        ok?: boolean;
        blobPath?: string;
        error?: string;
      };

      if (!response.ok || !data.ok || !data.blobPath) {
        throw new Error(data.error ?? "Upload fehlgeschlagen.");
      }

      const parsedWeight = Number(weightInput.replace(",", "."));
      const weightSnapshot =
        Number.isFinite(parsedWeight) && parsedWeight > 0
          ? Math.round(parsedWeight * 10) / 10
          : null;

      await upsertLocalRecord("progressPhotos", {
        date,
        pose,
        blobPath: data.blobPath,
        notes: formatPhotoNotes(notes, weightSnapshot),
      });

      toast.success("Form-Foto sicher im privaten Vault gespeichert");
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Upload fehlgeschlagen.",
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      {previewUrl ? (
        <div className="relative overflow-hidden rounded-xl border border-border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt="Form-Foto Vorschau"
            className="max-h-60 w-full object-contain bg-black"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="absolute right-2 bottom-2"
            onClick={() => {
              setCompressedBlob(null);
              setPreviewUrl(null);
            }}
          >
            Neu wählen
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => cameraRef.current?.click()}
          >
            <Camera className="mr-1.5 size-4" />
            Kamera
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => galleryRef.current?.click()}
          >
            <ImagePlus className="mr-1.5 size-4" />
            Galerie
          </Button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5">
        <div className="space-y-1.5">
          <Label htmlFor="photo-date">Datum</Label>
          <Input
            id="photo-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Pose</Label>
          <Select
            value={pose}
            onValueChange={(val) => {
              if (val) setPose(val as PhotoPose);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {POSE_OPTIONS.map((opt) => (
                <SelectItem key={opt.id} value={opt.id}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="photo-weight">Gewicht (kg)</Label>
          <Input
            id="photo-weight"
            type="number"
            step="0.1"
            min="20"
            value={weightInput}
            onChange={(e) => setWeightInput(e.target.value)}
            placeholder="82.4"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="photo-notes">Notiz (optional)</Label>
        <Input
          id="photo-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="z. B. morgens nüchtern, gutes Licht"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          type="submit"
          disabled={uploading || !compressedBlob}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          {uploading ? (
            <>
              <Loader2 className="mr-1.5 size-4 animate-spin" />
              Lädt hoch…
            </>
          ) : (
            "Foto speichern"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ProgressPhotosTab() {
  const today = useTodayDate();
  const [poseFilter, setPoseFilter] = useState<string>("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [compareMode, setCompareMode] = useState(false);

  const photos = useLiveQuery(
    () => localDb.progressPhotos.filter((p) => p.deletedAt === null).toArray(),
    [],
    [],
  );

  const metrics = useLiveQuery(
    () => localDb.bodyMetrics.filter((m) => m.deletedAt === null).toArray(),
    [],
    [],
  );

  const weightByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of metrics) {
      if (m.weightKg !== null) {
        map.set(m.date, m.weightKg);
      }
    }
    return map;
  }, [metrics]);

  const enrichedPhotos: EnrichedProgressPhoto[] = useMemo(
    () =>
      [...photos]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((p) => {
          const parsed = parsePhotoNotes(
            p.notes,
            weightByDate.get(p.date) ?? null,
          );
          return {
            ...p,
            weightSnapshotKg: parsed.weightSnapshotKg,
            cleanNotes: parsed.cleanNotes,
          };
        }),
    [photos, weightByDate],
  );

  const filteredPhotos = useMemo(() => {
    if (poseFilter === "all") return enrichedPhotos;
    return enrichedPhotos.filter((p) => p.pose === poseFilter);
  }, [enrichedPhotos, poseFilter]);

  async function handleDelete(photo: EnrichedProgressPhoto) {
    try {
      await fetch("/api/photos/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blobPath: photo.blobPath }),
      });
    } catch {
      // Soft-Delete lokal trotzdem durchführen
    }
    await softDeleteLocalRecord("progressPhotos", photo.id);
    toast.success("Form-Foto gelöscht");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setPoseFilter("all")}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
              poseFilter === "all"
                ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                : "border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground",
            )}
          >
            Alle ({enrichedPhotos.length})
          </button>
          {POSE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPoseFilter(opt.id)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                poseFilter === opt.id
                  ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                  : "border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {filteredPhotos.length >= 2 && (
            <Button
              type="button"
              size="sm"
              variant={compareMode ? "default" : "secondary"}
              onClick={() => setCompareMode((p) => !p)}
            >
              <ArrowLeftRight className="mr-1.5 size-4" />
              {compareMode ? "Galerie" : "Vergleichen"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
            onClick={() => setUploadOpen(true)}
          >
            <Plus className="mr-1.5 size-4" />
            Foto hochladen
          </Button>
        </div>
      </div>

      {compareMode ? (
        <PhotoCompareView photos={filteredPhotos} />
      ) : filteredPhotos.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <Camera className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Noch keine Form-Fotos im privaten Vercel-Blob-Vault.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setUploadOpen(true)}
            >
              <Plus className="mr-1.5 size-4" />
              Erstes Form-Foto hochladen
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {filteredPhotos.map((photo) => {
            const poseLabel =
              POSE_OPTIONS.find((o) => o.id === photo.pose)?.label ?? photo.pose;

            return (
              <Card
                key={photo.id}
                className="overflow-hidden border-border/70 bg-card/75"
              >
                <div className="relative aspect-[3/4] w-full bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/photos/view?path=${encodeURIComponent(photo.blobPath)}`}
                    alt={`${photo.date} ${poseLabel}`}
                    className="size-full object-cover"
                    loading="lazy"
                  />
                  <Badge
                    variant="secondary"
                    className="absolute top-2 left-2 bg-black/70 text-[10px] text-white"
                  >
                    {poseLabel}
                  </Badge>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="secondary"
                    onClick={() => void handleDelete(photo)}
                    aria-label="Foto löschen"
                    className="absolute top-2 right-2 size-7 bg-black/70 text-white hover:bg-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <CardContent className="space-y-0.5 p-2.5 text-xs">
                  <div className="flex items-center justify-between font-medium tabular-nums">
                    <span>{photo.date}</span>
                    {photo.weightSnapshotKg !== null && (
                      <span className="text-emerald-400">
                        {photo.weightSnapshotKg} kg
                      </span>
                    )}
                  </div>
                  {photo.cleanNotes && (
                    <p className="truncate text-[11px] text-muted-foreground">
                      {photo.cleanNotes}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="size-5 text-emerald-400" />
              Form-Foto hochladen
            </DialogTitle>
            <DialogDescription>
              Wird clientseitig komprimiert und privat über Vercel Blob gespeichert.
            </DialogDescription>
          </DialogHeader>
          {uploadOpen && today && (
            <PhotoUploadBody
              key={today}
              initialDate={today}
              metrics={metrics}
              onClose={() => setUploadOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
