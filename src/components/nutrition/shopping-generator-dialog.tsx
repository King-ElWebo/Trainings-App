"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Minus, Plus, ShoppingCart } from "lucide-react";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  localDb,
  upsertLocalRecordsBatch,
  type LocalProduct,
  type LocalRecipeItem,
  type UpsertInput,
} from "@/db/local";
import { round1 } from "@/lib/nutrition";

interface ShoppingGeneratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShoppingGeneratorDialog({
  open,
  onOpenChange,
}: ShoppingGeneratorDialogProps) {
  const [selectedServings, setSelectedServings] = useState<
    Record<string, number>
  >({});
  const [generating, setGenerating] = useState(false);

  const recipes = useLiveQuery(
    () => localDb.recipes.filter((r) => r.deletedAt === null).toArray(),
    [],
    [],
  );

  const recipeItems = useLiveQuery(
    () => localDb.recipeItems.filter((i) => i.deletedAt === null).toArray(),
    [],
    [],
  );

  const products = useLiveQuery(
    () => localDb.products.filter((p) => p.deletedAt === null).toArray(),
    [],
    [],
  );

  const categories = useLiveQuery(
    () => localDb.categories.filter((c) => c.deletedAt === null).toArray(),
    [],
    [],
  );

  const productMap = useMemo(() => {
    const map = new Map<string, LocalProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const itemsByRecipe = useMemo(() => {
    const map = new Map<string, LocalRecipeItem[]>();
    for (const item of recipeItems) {
      const list = map.get(item.recipeId) ?? [];
      list.push(item);
      map.set(item.recipeId, list);
    }
    return map;
  }, [recipeItems]);

  const aggregated = useMemo(() => {
    const map = new Map<
      string,
      { product: LocalProduct; totalG: number; recipeNames: string[] }
    >();

    for (const recipe of recipes) {
      const wantedServings = selectedServings[recipe.id] ?? 0;
      if (wantedServings <= 0) continue;

      const baseServings = recipe.servings > 0 ? recipe.servings : 1;
      const factor = wantedServings / baseServings;
      const items = itemsByRecipe.get(recipe.id) ?? [];

      for (const item of items) {
        const product = productMap.get(item.productId);
        if (!product) continue;

        const existing = map.get(product.id);
        const addG = item.amountG * factor;
        if (existing) {
          existing.totalG += addG;
          if (!existing.recipeNames.includes(recipe.name)) {
            existing.recipeNames.push(recipe.name);
          }
        } else {
          map.set(product.id, {
            product,
            totalG: addG,
            recipeNames: [recipe.name],
          });
        }
      }
    }

    return Array.from(map.values());
  }, [recipes, selectedServings, itemsByRecipe, productMap]);

  function adjustServings(recipeId: string, delta: number) {
    setSelectedServings((prev) => {
      const current = prev[recipeId] ?? 0;
      const next = Math.max(0, round1(current + delta));
      return { ...prev, [recipeId]: next };
    });
  }

  async function handleGenerate() {
    if (aggregated.length === 0) {
      toast.error("Bitte mindestens ein Rezept mit > 0 Portionen wählen.");
      return;
    }

    setGenerating(true);
    try {
      const batch: UpsertInput<"shoppingListItems">[] = aggregated.map(
        (entry) => ({
          name: entry.product.brand
            ? `${entry.product.name} (${entry.product.brand})`
            : entry.product.name,
          amount: Math.round(entry.totalG),
          unit: "g",
          category: entry.product.categoryId
            ? categoryNameMap.get(entry.product.categoryId) ?? null
            : null,
          isChecked: false,
          productId: entry.product.id,
          recipeId: null,
          notes: entry.recipeNames.join(", "),
        }),
      );

      await upsertLocalRecordsBatch("shoppingListItems", batch);
      toast.success(`${batch.length} Artikel zur Einkaufsliste hinzugefügt`);
      setSelectedServings({});
      onOpenChange(false);
    } catch {
      toast.error("Einkaufsliste konnte nicht erstellt werden.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingCart className="size-5 text-emerald-400" />
            Einkaufsliste aus Rezepten
          </DialogTitle>
          <DialogDescription>
            Wähle Rezepte & Portionen für die nächsten Tage – gleiche Zutaten werden automatisch summiert.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="h-72 rounded-xl border border-border/60">
          {recipes.length === 0 ? (
            <div className="flex h-64 items-center justify-center p-6 text-center text-sm text-muted-foreground">
              Noch keine Rezepte vorhanden.
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {recipes.map((recipe) => {
                const count = selectedServings[recipe.id] ?? 0;
                const itemCount = (itemsByRecipe.get(recipe.id) ?? []).length;

                return (
                  <div
                    key={recipe.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {recipe.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {itemCount} Zutaten · Basis {recipe.servings} Port.
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="outline"
                        disabled={count <= 0}
                        onClick={() => adjustServings(recipe.id, -1)}
                        aria-label="Portion verringern"
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <span className="w-12 text-center text-xs font-semibold tabular-nums">
                        {count} Port.
                      </span>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="outline"
                        onClick={() => adjustServings(recipe.id, 1)}
                        aria-label="Portion erhöhen"
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="sm:justify-between">
          <span className="text-xs text-muted-foreground tabular-nums">
            {aggregated.length} aggregierte Zutaten
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Abbrechen
            </Button>
            <Button
              type="button"
              disabled={generating || aggregated.length === 0}
              onClick={() => void handleGenerate()}
              className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
            >
              {generating ? "Generiert…" : "Übernehmen"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
