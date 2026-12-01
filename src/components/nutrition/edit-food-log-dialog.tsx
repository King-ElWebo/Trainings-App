"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  softDeleteLocalRecord,
  upsertLocalRecord,
  type LocalFoodLog,
} from "@/db/local";
import type { MealSlot } from "@/db/schema";
import { MEAL_SLOTS, scaleMicros } from "@/lib/nutrition";

interface EditFoodLogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  log: LocalFoodLog | null;
}

function EditFoodLogForm({
  log,
  onOpenChange,
}: {
  log: LocalFoodLog;
  onOpenChange: (open: boolean) => void;
}) {
  const [amountG, setAmountG] = useState(String(log.amountG));
  const [mealSlot, setMealSlot] = useState<MealSlot>(log.mealSlot);
  const [saving, setSaving] = useState(false);

  const numericAmount = useMemo(() => {
    const parsed = Number(amountG.replace(",", "."));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [amountG]);

  const scaledPreview = useMemo(() => {
    const base = log.amountG > 0 ? log.amountG : 100;
    const ratio = numericAmount / base;
    return {
      kcal: Math.round(log.kcal * ratio),
      protein: Math.round(log.protein * ratio * 10) / 10,
      carbs: Math.round(log.carbs * ratio * 10) / 10,
      fat: Math.round(log.fat * ratio * 10) / 10,
      fiber: Math.round(log.fiber * ratio * 10) / 10,
      sugar: Math.round(log.sugar * ratio * 10) / 10,
      salt: Math.round(log.salt * ratio * 100) / 100,
      micros: scaleMicros(log.micros ?? {}, ratio),
    };
  }, [log, numericAmount]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (numericAmount <= 0) {
      toast.error("Bitte eine gültige Menge (> 0 g) eingeben.");
      return;
    }

    setSaving(true);
    try {
      await upsertLocalRecord("foodLogs", {
        id: log.id,
        date: log.date,
        mealSlot,
        productId: log.productId,
        recipeId: log.recipeId,
        mealGroupId: log.mealGroupId,
        mealGroupLabel: log.mealGroupLabel,
        nameSnapshot: log.nameSnapshot,
        amountG: numericAmount,
        kcal: scaledPreview.kcal,
        protein: scaledPreview.protein,
        carbs: scaledPreview.carbs,
        fat: scaledPreview.fat,
        fiber: scaledPreview.fiber,
        sugar: scaledPreview.sugar,
        salt: scaledPreview.salt,
        micros: scaledPreview.micros,
        loggedVia: log.loggedVia,
      });
      toast.success("Eintrag aktualisiert");
      onOpenChange(false);
    } catch {
      toast.error("Aktualisierung fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await softDeleteLocalRecord("foodLogs", log.id);
      toast.success("Eintrag gelöscht");
      onOpenChange(false);
    } catch {
      toast.error("Löschen fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="edit-log-amount">Menge (g / ml)</Label>
          <Input
            id="edit-log-amount"
            type="number"
            inputMode="decimal"
            step="any"
            min="1"
            value={amountG}
            onChange={(e) => setAmountG(e.target.value)}
            className="h-10"
          />
        </div>

        <div className="space-y-1.5">
          <Label>Mahlzeit</Label>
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
              {MEAL_SLOTS.map((slot) => (
                <SelectItem key={slot.id} value={slot.id}>
                  {slot.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 text-center">
        <div>
          <p className="text-[11px] text-muted-foreground">Kalorien</p>
          <p className="text-sm font-semibold tabular-nums">
            {scaledPreview.kcal}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Eiweiß</p>
          <p className="text-sm font-semibold text-emerald-400 tabular-nums">
            {scaledPreview.protein} g
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">KH</p>
          <p className="text-sm font-semibold text-sky-400 tabular-nums">
            {scaledPreview.carbs} g
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Fett</p>
          <p className="text-sm font-semibold text-amber-400 tabular-nums">
            {scaledPreview.fat} g
          </p>
        </div>
      </div>

      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={saving}
          onClick={() => void handleDelete()}
        >
          <Trash2 className="mr-1.5 size-3.5" />
          Löschen
        </Button>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Abbrechen
          </Button>
          <Button
            type="submit"
            disabled={saving || numericAmount <= 0}
            className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          >
            Speichern
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

export function EditFoodLogDialog({
  open,
  onOpenChange,
  log,
}: EditFoodLogDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {log && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-8 leading-snug">
                {log.nameSnapshot}
              </DialogTitle>
              <DialogDescription>
                Menge oder Mahlzeit anpassen oder Eintrag entfernen.
              </DialogDescription>
            </DialogHeader>
            <EditFoodLogForm
              key={`${log.id}-${log.updatedAt}`}
              log={log}
              onOpenChange={onOpenChange}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
