"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowDown,
  ArrowUp,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  localDb,
  softDeleteLocalRecordsBatch,
  upsertLocalRecord,
  upsertLocalRecordsBatch,
  type LocalProduct,
  type LocalRecipe,
  type LocalRecipeItem,
} from "@/db/local";
import { calculateRecipeNutrition } from "@/lib/nutrition";
import { cn } from "@/lib/utils";

interface DraftIngredient {
  existingId?: string;
  productId: string;
  amountG: string;
}

interface RecipeFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipe?: LocalRecipe | null;
  existingItems?: LocalRecipeItem[];
  onSaved?: (recipe: LocalRecipe) => void;
}

function RecipeFormBody({
  recipe,
  existingItems,
  onOpenChange,
  onSaved,
}: {
  recipe?: LocalRecipe | null;
  existingItems: LocalRecipeItem[];
  onOpenChange: (open: boolean) => void;
  onSaved?: (recipe: LocalRecipe) => void;
}) {
  const categories = useLiveQuery(
    () =>
      localDb.categories
        .filter((c) => c.deletedAt === null && c.type === "recipe")
        .sortBy("sortOrder"),
    [],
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

  const [name, setName] = useState(recipe?.name ?? "");
  const [categoryId, setCategoryId] = useState(recipe?.categoryId ?? "none");
  const [servings, setServings] = useState(String(recipe?.servings ?? 1));
  const [instructions, setInstructions] = useState(recipe?.instructions ?? "");
  const [isFavorite, setIsFavorite] = useState(recipe?.isFavorite ?? false);

  const [ingredients, setIngredients] = useState<DraftIngredient[]>(() =>
    [...existingItems]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        existingId: item.id,
        productId: item.productId,
        amountG: String(item.amountG),
      })),
  );

  const [productQuery, setProductQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const searchResults = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.brand?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return a.name.localeCompare(b.name, "de");
      })
      .slice(0, 20);
  }, [products, productQuery]);

  const parsedServings = useMemo(() => {
    const n = Number(servings.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [servings]);

  const nutritionSummary = useMemo(() => {
    const normalizedItems = ingredients.map((ing) => ({
      productId: ing.productId,
      amountG: Math.max(0, Number(ing.amountG.replace(",", ".")) || 0),
    }));
    return calculateRecipeNutrition(
      { servings: parsedServings },
      normalizedItems,
      productMap,
    );
  }, [ingredients, parsedServings, productMap]);

  function addIngredient(product: LocalProduct) {
    setIngredients((prev) => [
      ...prev,
      {
        productId: product.id,
        amountG: String(product.defaultServingG || 100),
      },
    ]);
    setProductQuery("");
  }

  function moveIngredient(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= ingredients.length) return;
    setIngredients((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  function removeIngredient(index: number) {
    setIngredients((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error("Bitte einen Rezeptnamen eingeben.");
      return;
    }
    if (ingredients.length === 0) {
      toast.error("Bitte mindestens eine Zutat hinzufügen.");
      return;
    }

    setSaving(true);
    try {
      const recipeId = recipe?.id ?? crypto.randomUUID();
      const savedRecipe = await upsertLocalRecord("recipes", {
        id: recipeId,
        name: cleanName,
        description: recipe?.description ?? null,
        categoryId: categoryId === "none" ? null : categoryId,
        servings: parsedServings,
        totalWeightG: nutritionSummary.totalWeightG,
        instructions: instructions.trim() || null,
        isFavorite,
      });

      const keptExistingIds = new Set(
        ingredients
          .map((ing) => ing.existingId)
          .filter((id): id is string => Boolean(id)),
      );
      const removedIds = existingItems
        .filter((item) => !keptExistingIds.has(item.id))
        .map((item) => item.id);

      if (removedIds.length > 0) {
        await softDeleteLocalRecordsBatch("recipeItems", removedIds);
      }

      await upsertLocalRecordsBatch(
        "recipeItems",
        ingredients.map((ing, idx) => ({
          id: ing.existingId,
          recipeId,
          productId: ing.productId,
          amountG: Math.max(0, Number(ing.amountG.replace(",", ".")) || 0),
          sortOrder: idx,
        })),
      );

      toast.success(recipe ? "Rezept aktualisiert" : "Rezept gespeichert");
      onOpenChange(false);
      onSaved?.(savedRecipe);
    } catch {
      toast.error("Rezept konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between pr-7">
          <DialogTitle>
            {recipe ? "Rezept bearbeiten" : "Neues Rezept erstellen"}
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
          Zutaten aus deiner Produktdatenbank kombinieren – Portionen & Makros berechnen sich live.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="recipe-name">Rezeptname *</Label>
            <Input
              id="recipe-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. High-Protein Porridge oder Meal-Prep Chicken Bowl"
              required
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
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

          <div className="space-y-1.5">
            <Label htmlFor="recipe-servings">Portionen</Label>
            <Input
              id="recipe-servings"
              type="number"
              step="0.5"
              min="0.5"
              value={servings}
              onChange={(e) => setServings(e.target.value)}
            />
          </div>
        </div>

        {/* Zutaten hinzufügen */}
        <div className="space-y-2 rounded-xl border border-border/70 bg-muted/15 p-3">
          <Label className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Zutaten hinzufügen
          </Label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder="Produkt suchen & antippen zum Hinzufügen…"
              className="pl-9"
            />
          </div>

          {(productQuery.trim().length > 0 || ingredients.length === 0) && (
            <ScrollArea className="h-36 rounded-lg border border-border/60 bg-background/60">
              {searchResults.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">
                  Keine passenden Produkte gefunden.
                </p>
              ) : (
                <div className="divide-y divide-border/40">
                  {searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addIngredient(p)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{p.name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {Math.round(p.kcalPer100g)} kcal · P {p.proteinPer100g}g · KH{" "}
                          {p.carbsPer100g}g · F {p.fatPer100g}g / 100g
                        </p>
                      </div>
                      <Plus className="size-4 shrink-0 text-emerald-400" />
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          )}

          {/* Ausgewählte Zutaten */}
          {ingredients.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {ingredients.map((ing, idx) => {
                const product = productMap.get(ing.productId);
                return (
                  <div
                    key={`${ing.productId}-${idx}`}
                    className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/80 px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">
                        {product?.name ?? "Produkt nicht gefunden"}
                      </p>
                      {product && (
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {Math.round(
                            (product.kcalPer100g *
                              (Number(ing.amountG.replace(",", ".")) || 0)) /
                              100,
                          )}{" "}
                          kcal
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <Input
                        type="number"
                        step="any"
                        min="1"
                        value={ing.amountG}
                        onChange={(e) =>
                          setIngredients((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, amountG: e.target.value }
                                : item,
                            ),
                          )
                        }
                        className="h-7 w-20 text-right text-xs tabular-nums"
                      />
                      <span className="text-xs text-muted-foreground">g</span>
                    </div>

                    <div className="flex items-center">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() => moveIngredient(idx, -1)}
                        aria-label="Nach oben"
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={idx === ingredients.length - 1}
                        onClick={() => moveIngredient(idx, 1)}
                        aria-label="Nach unten"
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => removeIngredient(idx)}
                        aria-label="Zutat entfernen"
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Live-Nährwert-Vorschau */}
        <div className="grid gap-2 rounded-xl border border-border/70 bg-muted/25 p-3 sm:grid-cols-2">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground uppercase">
              Pro Portion ({parsedServings} Port. gesamt)
            </p>
            <p className="mt-0.5 text-sm font-bold tabular-nums">
              {nutritionSummary.perServing.kcal} kcal ·{" "}
              <span className="text-emerald-400">
                P {nutritionSummary.perServing.protein}g
              </span>{" "}
              ·{" "}
              <span className="text-sky-400">
                KH {nutritionSummary.perServing.carbs}g
              </span>{" "}
              ·{" "}
              <span className="text-amber-400">
                F {nutritionSummary.perServing.fat}g
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Ballastst. {nutritionSummary.perServing.fiber}g · Zucker{" "}
              {nutritionSummary.perServing.sugar}g · Salz{" "}
              {nutritionSummary.perServing.salt}g
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground uppercase">
              Gesamtrezept ({nutritionSummary.totalWeightG} g)
            </p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">
              {nutritionSummary.total.kcal} kcal · P {nutritionSummary.total.protein}g · KH{" "}
              {nutritionSummary.total.carbs}g · F {nutritionSummary.total.fat}g
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {Object.keys(nutritionSummary.total.micros).length} Mikronährstoffe aggregiert
            </p>
          </div>
        </div>

        {/* Zubereitungsnotizen */}
        <div className="space-y-1.5">
          <Label htmlFor="recipe-notes">Zubereitungsnotizen</Label>
          <textarea
            id="recipe-notes"
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Kurze Zubereitungsschritte, Temperatur, Meal-Prep-Hinweise…"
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
            type="submit"
            disabled={saving || ingredients.length === 0}
            className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          >
            {saving ? "Speichert…" : "Rezept speichern"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function RecipeFormDialog({
  open,
  onOpenChange,
  recipe,
  existingItems = [],
  onSaved,
}: RecipeFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {open && (
          <RecipeFormBody
            key={`${recipe?.id ?? "new"}-${recipe?.updatedAt ?? ""}-${existingItems.length}`}
            recipe={recipe}
            existingItems={existingItems}
            onOpenChange={onOpenChange}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
