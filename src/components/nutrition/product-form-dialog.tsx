"use client";

import { useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronDown, ChevronUp, Star } from "lucide-react";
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
import { localDb, upsertLocalRecord, type LocalProduct } from "@/db/local";
import type { Micros } from "@/db/schema";
import { MICRO_FIELDS } from "@/lib/nutrition";
import { cn } from "@/lib/utils";

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: LocalProduct | null;
  prefillBarcode?: string | null;
  onSaved?: (product: LocalProduct) => void;
}

function numStr(val: number | undefined | null, fallback = "0"): string {
  if (val === undefined || val === null || Number.isNaN(val)) return fallback;
  return String(val);
}

function parseNum(str: string, fallback = 0): number {
  const normalized = str.replace(",", ".").trim();
  if (!normalized) return fallback;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function buildInitialMicros(product?: LocalProduct | null): {
  inputs: Record<string, string>;
  hasAny: boolean;
} {
  const inputs: Record<string, string> = {};
  let hasAny = false;
  if (product?.microsPer100g) {
    for (const field of MICRO_FIELDS) {
      const val = product.microsPer100g[field.key];
      if (typeof val === "number" && val > 0) {
        inputs[field.key] = String(val);
        hasAny = true;
      }
    }
  }
  return { inputs, hasAny };
}

function ProductFormBody({
  product,
  prefillBarcode,
  onOpenChange,
  onSaved,
}: {
  product?: LocalProduct | null;
  prefillBarcode?: string | null;
  onOpenChange: (open: boolean) => void;
  onSaved?: (product: LocalProduct) => void;
}) {
  const categories = useLiveQuery(
    () =>
      localDb.categories
        .filter((c) => c.deletedAt === null && c.type === "product")
        .sortBy("sortOrder"),
    [],
    [],
  );

  const initialMicros = buildInitialMicros(product);

  const [name, setName] = useState(product?.name ?? "");
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [barcode, setBarcode] = useState(
    product?.barcode ?? prefillBarcode ?? "",
  );
  const [categoryId, setCategoryId] = useState<string>(
    product?.categoryId ?? "none",
  );
  const [defaultServingG, setDefaultServingG] = useState(
    numStr(product?.defaultServingG, "100"),
  );
  const [servingLabel, setServingLabel] = useState(
    product?.servingLabel ?? "",
  );
  const [isFavorite, setIsFavorite] = useState(product?.isFavorite ?? false);

  const [kcal, setKcal] = useState(numStr(product?.kcalPer100g));
  const [protein, setProtein] = useState(numStr(product?.proteinPer100g));
  const [carbs, setCarbs] = useState(numStr(product?.carbsPer100g));
  const [fat, setFat] = useState(numStr(product?.fatPer100g));
  const [fiber, setFiber] = useState(numStr(product?.fiberPer100g));
  const [sugar, setSugar] = useState(numStr(product?.sugarPer100g));
  const [salt, setSalt] = useState(numStr(product?.saltPer100g));

  const [showMicros, setShowMicros] = useState(initialMicros.hasAny);
  const [microInputs, setMicroInputs] = useState<Record<string, string>>(
    initialMicros.inputs,
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error("Bitte einen Produktnamen angeben.");
      return;
    }

    setSaving(true);
    try {
      const microsPer100g: Micros = {};
      for (const field of MICRO_FIELDS) {
        const raw = microInputs[field.key];
        if (raw && raw.trim()) {
          const parsed = parseNum(raw, 0);
          if (parsed > 0) {
            microsPer100g[field.key] = parsed;
          }
        }
      }

      const servingG = Math.max(1, parseNum(defaultServingG, 100));

      const saved = await upsertLocalRecord("products", {
        id: product?.id,
        name: cleanName,
        brand: brand.trim() || null,
        barcode: barcode.trim() || null,
        categoryId: categoryId === "none" ? null : categoryId,
        kcalPer100g: parseNum(kcal, 0),
        proteinPer100g: parseNum(protein, 0),
        carbsPer100g: parseNum(carbs, 0),
        fatPer100g: parseNum(fat, 0),
        fiberPer100g: parseNum(fiber, 0),
        sugarPer100g: parseNum(sugar, 0),
        saltPer100g: parseNum(salt, 0),
        microsPer100g,
        defaultServingG: servingG,
        servingLabel: servingLabel.trim() || null,
        source: product?.source ?? "manual",
        isFavorite,
      });

      toast.success(
        product ? "Produkt aktualisiert" : "Produkt gespeichert",
      );
      onOpenChange(false);
      onSaved?.(saved);
    } catch {
      toast.error("Produkt konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between pr-7">
          <DialogTitle>
            {product ? "Produkt bearbeiten" : "Neues Produkt anlegen"}
          </DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setIsFavorite((prev) => !prev)}
            title={isFavorite ? "Favorit entfernen" : "Als Favorit markieren"}
          >
            <Star
              className={cn(
                "size-4",
                isFavorite
                  ? "fill-amber-400 text-amber-400"
                  : "text-muted-foreground",
              )}
            />
          </Button>
        </div>
        <DialogDescription>
          Nährwerte beziehen sich jeweils auf 100 g bzw. 100 ml.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="prod-name">Produktname *</Label>
            <Input
              id="prod-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Magerquark 0,2 %"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-brand">Marke</Label>
            <Input
              id="prod-brand"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="z. B. Milbona"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-barcode">Barcode (EAN)</Label>
            <Input
              id="prod-barcode"
              inputMode="numeric"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="z. B. 4056489123456"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Kategorie</Label>
            <Select
              value={categoryId}
              onValueChange={(val) => setCategoryId(val ?? "none")}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Ohne Kategorie" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Ohne Kategorie</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="prod-serving">Portion (g)</Label>
              <Input
                id="prod-serving"
                type="number"
                step="any"
                min="1"
                value={defaultServingG}
                onChange={(e) => setDefaultServingG(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prod-serving-label">Portionsname</Label>
              <Input
                id="prod-serving-label"
                value={servingLabel}
                onChange={(e) => setServingLabel(e.target.value)}
                placeholder="Becher"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Makros pro 100 g
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="prod-kcal" className="text-xs">
                Kalorien (kcal)
              </Label>
              <Input
                id="prod-kcal"
                type="number"
                step="any"
                min="0"
                value={kcal}
                onChange={(e) => setKcal(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="prod-protein" className="text-xs">
                Eiweiß (g)
              </Label>
              <Input
                id="prod-protein"
                type="number"
                step="any"
                min="0"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="prod-carbs" className="text-xs">
                Kohlenhydrate (g)
              </Label>
              <Input
                id="prod-carbs"
                type="number"
                step="any"
                min="0"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="prod-fat" className="text-xs">
                Fett (g)
              </Label>
              <Input
                id="prod-fat"
                type="number"
                step="any"
                min="0"
                value={fat}
                onChange={(e) => setFat(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="space-y-1">
              <Label htmlFor="prod-fiber" className="text-xs">
                Ballaststoffe (g)
              </Label>
              <Input
                id="prod-fiber"
                type="number"
                step="any"
                min="0"
                value={fiber}
                onChange={(e) => setFiber(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="prod-sugar" className="text-xs">
                Zucker (g)
              </Label>
              <Input
                id="prod-sugar"
                type="number"
                step="any"
                min="0"
                value={sugar}
                onChange={(e) => setSugar(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="prod-salt" className="text-xs">
                Salz (g)
              </Label>
              <Input
                id="prod-salt"
                type="number"
                step="any"
                min="0"
                value={salt}
                onChange={(e) => setSalt(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border/70">
          <button
            type="button"
            onClick={() => setShowMicros((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <span>Mikronährstoffe pro 100 g (optional)</span>
            {showMicros ? (
              <ChevronUp className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
          </button>
          {showMicros && (
            <div className="grid grid-cols-2 gap-2.5 border-t border-border/60 p-3 sm:grid-cols-3">
              {MICRO_FIELDS.map((field) => (
                <div key={field.key} className="space-y-1">
                  <Label
                    htmlFor={`micro-${field.key}`}
                    className="text-xs text-muted-foreground"
                  >
                    {field.label} ({field.unit})
                  </Label>
                  <Input
                    id={`micro-${field.key}`}
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0"
                    value={microInputs[field.key] ?? ""}
                    onChange={(e) =>
                      setMicroInputs((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}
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
            disabled={saving}
            className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          >
            {saving ? "Speichert…" : "Speichern"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function ProductFormDialog({
  open,
  onOpenChange,
  product,
  prefillBarcode,
  onSaved,
}: ProductFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {open && (
          <ProductFormBody
            key={`${product?.id ?? "new"}-${product?.updatedAt ?? ""}-${prefillBarcode ?? ""}`}
            product={product}
            prefillBarcode={prefillBarcode}
            onOpenChange={onOpenChange}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
