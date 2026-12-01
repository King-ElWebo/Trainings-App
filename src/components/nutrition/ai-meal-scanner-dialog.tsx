"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { upsertLocalRecordsBatch, type UpsertInput } from "@/db/local";
import type { MealSlot } from "@/db/schema";
import { compressImageToJpeg } from "@/lib/image-compress";
import { MEAL_SLOTS, round1, round2 } from "@/lib/nutrition";
import { useTodayDate } from "@/lib/use-today";
import { cn } from "@/lib/utils";

interface EditableAiItem {
  id: string;
  name: string;
  amountG: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  salt: number;
  confidence: "high" | "medium" | "low";
}

interface AiScanApiItem {
  name: string;
  amountG: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  salt: number;
  confidence: "high" | "medium" | "low";
}

interface AiScanApiResponse {
  ok?: boolean;
  error?: string;
  result?: {
    mealName: string;
    notes: string;
    items: AiScanApiItem[];
  };
}

interface AiMealScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate?: string;
  defaultMealSlot?: MealSlot;
}

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function AiMealScannerBody({
  initialDate,
  defaultMealSlot,
  onOpenChange,
}: {
  initialDate: string;
  defaultMealSlot: MealSlot;
  onOpenChange: (open: boolean) => void;
}) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  const [textInput, setTextInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  // Review state
  const [mealName, setMealName] = useState("");
  const [notes, setNotes] = useState("");
  const [mealSlot, setMealSlot] = useState<MealSlot>(defaultMealSlot);
  const [date, setDate] = useState(initialDate);
  const [items, setItems] = useState<EditableAiItem[] | null>(null);
  const [saving, setSaving] = useState(false);

  const stopRecordingCleanup = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      stopRecordingCleanup();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl, stopRecordingCleanup]);

  async function handleImagePicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const compressed = await compressImageToJpeg(file);
      setImageBlob(compressed.blob);
      setImagePreview(compressed.dataUrl);
    } catch {
      toast.error("Bild konnte nicht komprimiert werden.");
    }
  }

  async function startRecording() {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast.error("Audioaufnahme wird in diesem Browser nicht unterstützt.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunks, { type: finalType });
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));

        if (streamRef.current) {
          for (const track of streamRef.current.getTracks()) track.stop();
          streamRef.current = null;
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      toast.error("Mikrofon-Zugriff wurde blockiert.");
    }
  }

  function stopRecording() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  }

  async function handleAnalyze() {
    if (!imageBlob && !audioBlob && !textInput.trim()) {
      toast.error("Bitte Foto, Sprachmemo oder Text angeben.");
      return;
    }

    setAnalyzing(true);
    try {
      const formData = new FormData();
      if (imageBlob) {
        formData.append("image", imageBlob, "meal.jpg");
      }
      if (audioBlob) {
        const ext = audioBlob.type.includes("mp4") ? "m4a" : "webm";
        formData.append("audio", audioBlob, `memo.${ext}`);
      }
      if (textInput.trim()) {
        formData.append("text", textInput.trim());
      }

      const response = await fetch("/api/ai-scan", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as AiScanApiResponse;
      if (!response.ok || !payload.ok || !payload.result) {
        throw new Error(payload.error ?? "KI-Analyse fehlgeschlagen.");
      }

      setMealName(payload.result.mealName);
      setNotes(payload.result.notes);
      setItems(
        payload.result.items.map((item) => ({
          ...item,
          id: crypto.randomUUID(),
        })),
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "KI-Analyse fehlgeschlagen.",
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function handleAmountChange(id: string, nextAmountRaw: string) {
    const nextAmount = Math.max(0, Number(nextAmountRaw.replace(",", ".")) || 0);
    setItems((prev) =>
      prev
        ? prev.map((item) => {
            if (item.id !== id) return item;
            const prevAmount = item.amountG > 0 ? item.amountG : 100;
            const factor = nextAmount / prevAmount;
            return {
              ...item,
              amountG: nextAmount,
              kcal: Math.round(item.kcal * factor),
              protein: round1(item.protein * factor),
              carbs: round1(item.carbs * factor),
              fat: round1(item.fat * factor),
              fiber: round1(item.fiber * factor),
              sugar: round1(item.sugar * factor),
              salt: round2(item.salt * factor),
            };
          })
        : null,
    );
  }

  function handleFieldChange(
    id: string,
    field: "name" | "kcal" | "protein" | "carbs" | "fat",
    value: string,
  ) {
    setItems((prev) =>
      prev
        ? prev.map((item) => {
            if (item.id !== id) return item;
            if (field === "name") return { ...item, name: value };
            const num = Math.max(0, Number(value.replace(",", ".")) || 0);
            return { ...item, [field]: num };
          })
        : null,
    );
  }

  function handleAddManualRow() {
    setItems((prev) => [
      ...(prev ?? []),
      {
        id: crypto.randomUUID(),
        name: "Weitere Zutat",
        amountG: 100,
        kcal: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: 0,
        sugar: 0,
        salt: 0,
        confidence: "medium",
      },
    ]);
  }

  const reviewTotals = useMemo(() => {
    if (!items) return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    return items.reduce(
      (acc, i) => ({
        kcal: Math.round(acc.kcal + i.kcal),
        protein: round1(acc.protein + i.protein),
        carbs: round1(acc.carbs + i.carbs),
        fat: round1(acc.fat + i.fat),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    );
  }, [items]);

  async function handleConfirmLog() {
    if (!items || items.length === 0) {
      toast.error("Keine Zutaten zum Loggen vorhanden.");
      return;
    }

    setSaving(true);
    try {
      const mealGroupId = crypto.randomUUID();
      const label = mealName.trim() || "KI-Mahlzeit";

      const batch: UpsertInput<"foodLogs">[] = items
        .filter((i) => i.name.trim())
        .map((i) => ({
          date,
          mealSlot,
          productId: null,
          recipeId: null,
          mealGroupId,
          mealGroupLabel: label,
          nameSnapshot: i.name.trim(),
          amountG: i.amountG,
          kcal: Math.round(i.kcal),
          protein: round1(i.protein),
          carbs: round1(i.carbs),
          fat: round1(i.fat),
          fiber: round1(i.fiber),
          sugar: round1(i.sugar),
          salt: round2(i.salt),
          micros: {},
          loggedVia: "ai_scan",
        }));

      await upsertLocalRecordsBatch("foodLogs", batch);
      toast.success(`${label} (${batch.length} Zutaten) geloggt`);
      onOpenChange(false);
    } catch {
      toast.error("Mahlzeit konnte nicht geloggt werden.");
    } finally {
      setSaving(false);
    }
  }

  if (items !== null) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-3">
            <Label htmlFor="ai-meal-name">Mahlzeit-Titel</Label>
            <Input
              id="ai-meal-name"
              value={mealName}
              onChange={(e) => setMealName(e.target.value)}
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <Label>Mahlzeit-Slot</Label>
            <Select
              value={mealSlot}
              onValueChange={(val) => {
                if (val) setMealSlot(val as MealSlot);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MEAL_SLOTS.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="ai-date">Datum</Label>
            <Input
              id="ai-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        {notes && (
          <p className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            {notes}
          </p>
        )}

        <div className="grid grid-cols-4 gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-2.5 text-center">
          <div>
            <p className="text-[10px] text-muted-foreground">Gesamt</p>
            <p className="text-sm font-bold tabular-nums">
              {reviewTotals.kcal} kcal
            </p>
          </div>
          <div>
            <p className="text-[10px] text-muted-foreground">Eiweiß</p>
            <p className="text-sm font-bold text-emerald-400 tabular-nums">
              {reviewTotals.protein} g
            </p>
          </div>
          <div>
            <p className="text-[10px] text-muted-foreground">KH</p>
            <p className="text-sm font-bold text-sky-400 tabular-nums">
              {reviewTotals.carbs} g
            </p>
          </div>
          <div>
            <p className="text-[10px] text-muted-foreground">Fett</p>
            <p className="text-sm font-bold text-amber-400 tabular-nums">
              {reviewTotals.fat} g
            </p>
          </div>
        </div>

        <ScrollArea className="h-64 rounded-xl border border-border/60 p-2">
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.id}
                className="space-y-2 rounded-lg border border-border/60 bg-card/70 p-2.5"
              >
                <div className="flex items-center gap-2">
                  <Input
                    value={item.name}
                    onChange={(e) =>
                      handleFieldChange(item.id, "name", e.target.value)
                    }
                    className="h-8 flex-1 text-xs font-medium"
                  />
                  <Badge
                    variant="outline"
                    className={cn(
                      "shrink-0 text-[10px]",
                      item.confidence === "high" && "text-emerald-400",
                      item.confidence === "medium" && "text-amber-400",
                      item.confidence === "low" && "text-red-400",
                    )}
                  >
                    {item.confidence}
                  </Badge>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    onClick={() =>
                      setItems((prev) =>
                        prev ? prev.filter((x) => x.id !== item.id) : null,
                      )
                    }
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  <div>
                    <span className="text-[10px] text-muted-foreground">g</span>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      value={item.amountG}
                      onChange={(e) =>
                        handleAmountChange(item.id, e.target.value)
                      }
                      className="h-7 px-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground">
                      kcal
                    </span>
                    <Input
                      type="number"
                      step="1"
                      min="0"
                      value={item.kcal}
                      onChange={(e) =>
                        handleFieldChange(item.id, "kcal", e.target.value)
                      }
                      className="h-7 px-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground">
                      P (g)
                    </span>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      value={item.protein}
                      onChange={(e) =>
                        handleFieldChange(item.id, "protein", e.target.value)
                      }
                      className="h-7 px-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground">
                      KH (g)
                    </span>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      value={item.carbs}
                      onChange={(e) =>
                        handleFieldChange(item.id, "carbs", e.target.value)
                      }
                      className="h-7 px-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground">
                      F (g)
                    </span>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      value={item.fat}
                      onChange={(e) =>
                        handleFieldChange(item.id, "fat", e.target.value)
                      }
                      className="h-7 px-1.5 text-xs tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ))}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddManualRow}
              className="w-full"
            >
              <Plus className="mr-1.5 size-3.5" />
              Zutat hinzufügen
            </Button>
          </div>
        </ScrollArea>

        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setItems(null)}
          >
            Zurück zur Eingabe
          </Button>
          <Button
            type="button"
            disabled={saving || items.length === 0}
            onClick={() => void handleConfirmLog()}
            className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          >
            <Check className="mr-1.5 size-4" />
            {saving ? "Loggt…" : "Mahlzeit loggen"}
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Foto-Bereich */}
      <div className="space-y-2">
        <Label className="text-xs font-medium text-muted-foreground uppercase">
          1. Foto (optional)
        </Label>
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void handleImagePicked(e)}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleImagePicked(e)}
          className="hidden"
        />

        {imagePreview ? (
          <div className="relative overflow-hidden rounded-xl border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imagePreview}
              alt="Mahlzeit Vorschau"
              className="max-h-48 w-full object-cover"
            />
            <Button
              type="button"
              size="icon-sm"
              variant="secondary"
              onClick={() => {
                setImageBlob(null);
                setImagePreview(null);
              }}
              className="absolute top-2 right-2"
              aria-label="Foto entfernen"
            >
              <X className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="mr-1.5 size-4" />
              Kamera
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => galleryInputRef.current?.click()}
            >
              <ImagePlus className="mr-1.5 size-4" />
              Galerie
            </Button>
          </div>
        )}
      </div>

      {/* Sprachmemo-Bereich */}
      <div className="space-y-2">
        <Label className="text-xs font-medium text-muted-foreground uppercase">
          2. Sprachmemo (optional)
        </Label>

        <div className="flex flex-wrap items-center gap-2">
          {recording ? (
            <Button
              type="button"
              variant="destructive"
              onClick={stopRecording}
              className="gap-2"
            >
              <Square className="size-3.5 fill-current" />
              Stopp ({recordSeconds}s)
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void startRecording()}
              className="gap-2"
            >
              <Mic className="size-4 text-emerald-400" />
              {audioBlob ? "Neu aufnehmen" : "Sprachmemo aufnehmen"}
            </Button>
          )}

          {audioUrl && !recording && (
            <div className="flex flex-1 items-center gap-2">
              <audio src={audioUrl} controls className="h-9 flex-1" />
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => {
                  if (audioUrl) URL.revokeObjectURL(audioUrl);
                  setAudioBlob(null);
                  setAudioUrl(null);
                }}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Textbeschreibung */}
      <div className="space-y-1.5">
        <Label
          htmlFor="ai-text-desc"
          className="text-xs font-medium text-muted-foreground uppercase"
        >
          3. Textbeschreibung (optional)
        </Label>
        <textarea
          id="ai-text-desc"
          rows={3}
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder="z. B. 200g Hühnerbrust in 1 EL Olivenöl, 80g Basmatireis roh, etwas Ketchup"
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
        >
          Abbrechen
        </Button>
        <Button
          type="button"
          disabled={
            analyzing ||
            recording ||
            (!imageBlob && !audioBlob && !textInput.trim())
          }
          onClick={() => void handleAnalyze()}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          {analyzing ? (
            <>
              <Loader2 className="mr-1.5 size-4 animate-spin" />
              Analysiert…
            </>
          ) : (
            <>
              <Sparkles className="mr-1.5 size-4" />
              Mit KI analysieren
            </>
          )}
        </Button>
      </DialogFooter>
    </div>
  );
}

export function AiMealScannerDialog({
  open,
  onOpenChange,
  defaultDate,
  defaultMealSlot = "lunch",
}: AiMealScannerDialogProps) {
  const today = useTodayDate();
  const effectiveDate = defaultDate || today;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5 text-emerald-400" />
            KI-Mahlzeiten-Scanner
          </DialogTitle>
          <DialogDescription>
            Kombiniere Foto, Sprachmemo und/oder Text – anschließend jede Zutat prüfen & loggen.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <AiMealScannerBody
            key={`${effectiveDate}-${defaultMealSlot}`}
            initialDate={effectiveDate}
            defaultMealSlot={defaultMealSlot}
            onOpenChange={onOpenChange}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
