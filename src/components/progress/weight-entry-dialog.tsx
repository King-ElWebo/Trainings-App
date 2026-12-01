"use client";

import { useState, type FormEvent } from "react";
import { Scale } from "lucide-react";
import { toast } from "sonner";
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
import { upsertLocalRecord, type LocalBodyMetric } from "@/db/local";
import { useTodayDate } from "@/lib/use-today";

interface WeightEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entry?: LocalBodyMetric | null;
  defaultDate?: string;
}

function WeightEntryForm({
  entry,
  initialDate,
  onOpenChange,
}: {
  entry?: LocalBodyMetric | null;
  initialDate: string;
  onOpenChange: (open: boolean) => void;
}) {
  const [date, setDate] = useState(entry?.date ?? initialDate);
  const [weightKg, setWeightKg] = useState(
    entry?.weightKg !== null && entry?.weightKg !== undefined
      ? String(entry.weightKg)
      : "",
  );
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedWeight = Number(weightKg.replace(",", "."));
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 20 || parsedWeight > 350) {
      toast.error("Bitte ein gültiges Gewicht (kg) eingeben.");
      return;
    }

    setSaving(true);
    try {
      await upsertLocalRecord("bodyMetrics", {
        id: entry?.id,
        date,
        weightKg: Math.round(parsedWeight * 10) / 10,
        bodyFatPct: entry?.bodyFatPct ?? null,
        waistCm: entry?.waistCm ?? null,
        chestCm: entry?.chestCm ?? null,
        armCm: entry?.armCm ?? null,
        thighCm: entry?.thighCm ?? null,
        notes: notes.trim() || null,
      });
      toast.success(`Gewicht (${parsedWeight} kg) gespeichert`);
      onOpenChange(false);
    } catch {
      toast.error("Gewicht konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="weight-kg">Gewicht (kg) *</Label>
          <Input
            id="weight-kg"
            type="number"
            inputMode="decimal"
            step="0.1"
            min="20"
            max="350"
            placeholder="z. B. 82.4"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            className="h-11 text-base font-semibold"
            autoFocus
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="weight-date">Datum</Label>
          <Input
            id="weight-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="weight-notes">Notiz (optional)</Label>
        <Input
          id="weight-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="z. B. nüchtern nach dem Aufstehen"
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
          type="submit"
          disabled={saving || !weightKg.trim()}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          {saving ? "Speichert…" : "Speichern"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function WeightEntryDialog({
  open,
  onOpenChange,
  entry,
  defaultDate,
}: WeightEntryDialogProps) {
  const today = useTodayDate();
  const effectiveDate = defaultDate || today;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scale className="size-5 text-emerald-400" />
            {entry ? "Gewicht bearbeiten" : "Gewicht eintragen"}
          </DialogTitle>
          <DialogDescription>
            Der 7-Tage-Trend wird dynamisch aus deinen Messungen berechnet.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <WeightEntryForm
            key={`${entry?.id ?? "new"}-${entry?.updatedAt ?? ""}-${effectiveDate}`}
            entry={entry}
            initialDate={effectiveDate}
            onOpenChange={onOpenChange}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
