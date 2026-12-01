"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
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
  localDb,
  upsertLocalRecordsBatch,
  type LocalProduct,
  type LocalRecipe,
  type UpsertInput,
} from "@/db/local";
import type { MealSlot } from "@/db/schema";
import {
  calculateRecipeNutrition,
  calculateScaledMacrosFromProduct,
  MEAL_SLOTS,
  round1,
} from "@/lib/nutrition";
import { useTodayDate } from "@/lib/use-today";

interface LogRecipeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipe: LocalRecipe | null;
  defaultDate?: string;
  defaultMealSlot?: MealSlot;
  initialServings?: number;
  onLogged?: () => void;
}

const SERVING_PRESETS = [0.5, 1, 1.5, 2] as const;

function LogRecipeForm({
  recipe,
  initialDate,
  defaultMealSlot,
  initialServings,
  onOpenChange,
  onLogged,
}: {
  recipe: LocalRecipe;
  initialDate: string;
  defaultMealSlot: MealSlot;
  initialServings: number;
  onOpenChange: (open: boolean) => void;
  onLogged?: () => void;
}) {
  const [servingsInput, setServingsInput] = useState(String(initialServings));
  const [mealSlot, setMealSlot] = useState<MealSlot>(defaultMealSlot);
  const [date, setDate] = useState(initialDate);
  const [saving, setSaving] = useState(false);

  const items = useLiveQuery(
    () =>
      localDb.recipeItems
        .where("recipeId")
        .equals(recipe.id)
        .filter((i) => i.deletedAt === null)
        .sortBy("sortOrder"),
    [recipe.id],
    [],
  );

  const products = useLiveQuery(
    () => localDb.products.filter((p) => p.deletedAt === null).toArray(),
    [],
    [],
  );

  const productMap = useMemo(() => {
    const map = new Map<string, LocalProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const loggedServings = useMemo(() => {
    const n = Number(servingsInput.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [servingsInput]);

  const summary = useMemo(
    () => calculateRecipeNutrition(recipe, items, productMap),
    [recipe, items, productMap],
  );

  const preview = useMemo(() => {
    const f = loggedServings;
    return {
      kcal: Math.round(summary.perServing.kcal * f),
      protein: round1(summary.perServing.protein * f),
      carbs: round1(summary.perServing.carbs * f),
      fat: round1(summary.perServing.fat * f),
    };
  }, [summary, loggedServings]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loggedServings <= 0) {
      toast.error("Bitte gültige Portionen (> 0) angeben.");
      return;
    }
    if (items.length === 0) {
      toast.error("Rezept enthält keine Zutaten.");
      return;
    }

    setSaving(true);
    try {
      const mealGroupId = crypto.randomUUID();
      const mealGroupLabel = `${recipe.name} (${loggedServings} Port.)`;
      const baseServings = recipe.servings > 0 ? recipe.servings : 1;
      const factor = loggedServings / baseServings;

      const batch: UpsertInput<"foodLogs">[] = [];
      for (const item of items) {
        const product = productMap.get(item.productId);
        if (!product) continue;

        const amountG = round1(item.amountG * factor);
        if (amountG <= 0) continue;

        const scaled = calculateScaledMacrosFromProduct(product, amountG);
        batch.push({
          date,
          mealSlot,
          productId: product.id,
          recipeId: recipe.id,
          mealGroupId,
          mealGroupLabel,
          nameSnapshot: product.brand
            ? `${product.name} (${product.brand})`
            : product.name,
          amountG,
          kcal: scaled.kcal,
          protein: scaled.protein,
          carbs: scaled.carbs,
          fat: scaled.fat,
          fiber: scaled.fiber,
          sugar: scaled.sugar,
          salt: scaled.salt,
          micros: scaled.micros,
          loggedVia: "recipe",
        });
      }

      if (batch.length === 0) {
        toast.error("Keine gültigen Zutaten gefunden.");
        setSaving(false);
        return;
      }

      await upsertLocalRecordsBatch("foodLogs", batch);
      toast.success(`${mealGroupLabel} geloggt`);
      onOpenChange(false);
      onLogged?.();
    } catch {
      toast.error("Rezept konnte nicht geloggt werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="log-recipe-servings">Portionen</Label>
        <Input
          id="log-recipe-servings"
          type="number"
          inputMode="decimal"
          step="any"
          min="0.1"
          value={servingsInput}
          onChange={(e) => setServingsInput(e.target.value)}
          className="h-11 text-base font-medium"
        />
        <div className="flex flex-wrap gap-1.5">
          {SERVING_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={loggedServings === preset ? "default" : "secondary"}
              onClick={() => setServingsInput(String(preset))}
              className="h-7 px-3 text-xs"
            >
              {preset} Port.
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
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

        <div className="space-y-1.5">
          <Label htmlFor="log-recipe-date">Datum</Label>
          <Input
            id="log-recipe-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 text-center">
        <div>
          <p className="text-[11px] text-muted-foreground">Kalorien</p>
          <p className="text-sm font-semibold tabular-nums">{preview.kcal}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Eiweiß</p>
          <p className="text-sm font-semibold text-emerald-400 tabular-nums">
            {preview.protein} g
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">KH</p>
          <p className="text-sm font-semibold text-sky-400 tabular-nums">
            {preview.carbs} g
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Fett</p>
          <p className="text-sm font-semibold text-amber-400 tabular-nums">
            {preview.fat} g
          </p>
        </div>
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
          disabled={saving || loggedServings <= 0 || items.length === 0}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          {saving ? "Loggt…" : `${items.length} Zutaten loggen`}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function LogRecipeDialog({
  open,
  onOpenChange,
  recipe,
  defaultDate,
  defaultMealSlot = "lunch",
  initialServings = 1,
  onLogged,
}: LogRecipeDialogProps) {
  const today = useTodayDate();
  const effectiveDate = defaultDate || today;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {recipe && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-8 leading-snug">
                {recipe.name}
              </DialogTitle>
              <DialogDescription>
                Rezept-Snapshot mit editierbaren Einzelzutaten im Tagebuch loggen
              </DialogDescription>
            </DialogHeader>
            <LogRecipeForm
              key={`${recipe.id}-${recipe.updatedAt}-${effectiveDate}-${defaultMealSlot}-${initialServings}-${open}`}
              recipe={recipe}
              initialDate={effectiveDate}
              defaultMealSlot={defaultMealSlot}
              initialServings={initialServings}
              onOpenChange={onOpenChange}
              onLogged={onLogged}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
