"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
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
import { upsertLocalRecord, type LocalProduct } from "@/db/local";
import type { LoggedVia, MealSlot } from "@/db/schema";
import {
  calculateScaledMacrosFromProduct,
  MEAL_SLOTS,
} from "@/lib/nutrition";
import { useTodayDate } from "@/lib/use-today";

interface LogProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: LocalProduct | null;
  defaultDate?: string;
  defaultMealSlot?: MealSlot;
  loggedVia?: LoggedVia;
  initialAmountG?: number;
  mealGroupId?: string | null;
  mealGroupLabel?: string | null;
  onEditProduct?: (product: LocalProduct) => void;
  onLogged?: () => void;
}

function LogProductForm({
  product,
  initialDate,
  defaultMealSlot,
  loggedVia,
  initialAmountG,
  mealGroupId,
  mealGroupLabel,
  onOpenChange,
  onEditProduct,
  onLogged,
}: {
  product: LocalProduct;
  initialDate: string;
  defaultMealSlot: MealSlot;
  loggedVia: LoggedVia;
  initialAmountG?: number;
  mealGroupId?: string | null;
  mealGroupLabel?: string | null;
  onOpenChange: (open: boolean) => void;
  onEditProduct?: (product: LocalProduct) => void;
  onLogged?: () => void;
}) {
  const [amountG, setAmountG] = useState(
    String(initialAmountG ?? (product.defaultServingG || 100)),
  );
  const [mealSlot, setMealSlot] = useState<MealSlot>(defaultMealSlot);
  const [date, setDate] = useState<string>(initialDate);
  const [saving, setSaving] = useState(false);

  const numericAmount = useMemo(() => {
    const parsed = Number(amountG.replace(",", "."));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [amountG]);

  const preview = useMemo(
    () => calculateScaledMacrosFromProduct(product, numericAmount),
    [product, numericAmount],
  );

  const quickAmounts = Array.from(
    new Set(
      [product.defaultServingG, 50, 100, 150, 250].filter(
        (v) => typeof v === "number" && v > 0,
      ),
    ),
  ).sort((a, b) => a - b);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (numericAmount <= 0) {
      toast.error("Bitte eine gültige Menge (> 0 g) eingeben.");
      return;
    }

    setSaving(true);
    try {
      const scaled = calculateScaledMacrosFromProduct(product, numericAmount);
      await upsertLocalRecord("foodLogs", {
        date,
        mealSlot,
        productId: product.id,
        recipeId: null,
        mealGroupId: mealGroupId ?? null,
        mealGroupLabel: mealGroupLabel ?? null,
        nameSnapshot: product.brand
          ? `${product.name} (${product.brand})`
          : product.name,
        amountG: numericAmount,
        kcal: scaled.kcal,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
        fiber: scaled.fiber,
        sugar: scaled.sugar,
        salt: scaled.salt,
        micros: scaled.micros,
        loggedVia,
      });

      toast.success(`${product.name} (${numericAmount} g) geloggt`);
      onOpenChange(false);
      onLogged?.();
    } catch {
      toast.error("Eintrag konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="log-amount">Menge (g / ml)</Label>
        <Input
          id="log-amount"
          type="number"
          inputMode="decimal"
          step="any"
          min="1"
          value={amountG}
          onChange={(e) => setAmountG(e.target.value)}
          className="h-11 text-base font-medium"
          autoFocus
        />
        <div className="flex flex-wrap gap-1.5 pt-1">
          {quickAmounts.map((grams) => {
            const isDefault =
              grams === product.defaultServingG && product.servingLabel;
            return (
              <Button
                key={grams}
                type="button"
                size="sm"
                variant={numericAmount === grams ? "default" : "secondary"}
                onClick={() => setAmountG(String(grams))}
                className="h-7 px-2.5 text-xs"
              >
                {grams} g{isDefault ? ` (${product.servingLabel})` : ""}
              </Button>
            );
          })}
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
          <Label htmlFor="log-date">Datum</Label>
          <Input
            id="log-date"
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

      <DialogFooter className="sm:justify-between">
        {onEditProduct ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onEditProduct(product);
            }}
            className="justify-start text-muted-foreground"
          >
            <Pencil className="mr-1.5 size-3.5" />
            Nährwerte korrigieren
          </Button>
        ) : (
          <div />
        )}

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
            {saving ? "Loggt…" : "Loggen"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

export function LogProductDialog({
  open,
  onOpenChange,
  product,
  defaultDate,
  defaultMealSlot = "snack",
  loggedVia = "manual",
  initialAmountG,
  mealGroupId,
  mealGroupLabel,
  onEditProduct,
  onLogged,
}: LogProductDialogProps) {
  const today = useTodayDate();
  const effectiveDate = defaultDate || today;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {product && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-8 leading-snug">
                {product.name}
              </DialogTitle>
              <DialogDescription>
                {product.brand ? `${product.brand} · ` : ""}
                {Math.round(product.kcalPer100g)} kcal / 100 g
              </DialogDescription>
            </DialogHeader>
            <LogProductForm
              key={`${product.id}-${product.updatedAt}-${effectiveDate}-${defaultMealSlot}-${initialAmountG ?? "def"}-${mealGroupId ?? ""}-${open}`}
              product={product}
              initialDate={effectiveDate}
              defaultMealSlot={defaultMealSlot}
              loggedVia={loggedVia}
              initialAmountG={initialAmountG}
              mealGroupId={mealGroupId}
              mealGroupLabel={mealGroupLabel}
              onOpenChange={onOpenChange}
              onEditProduct={onEditProduct}
              onLogged={onLogged}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
