"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChefHat, Search, Star } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  localDb,
  type LocalProduct,
  type LocalRecipe,
  type LocalRecipeItem,
} from "@/db/local";
import { calculateRecipeNutrition } from "@/lib/nutrition";

interface RecipeSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectRecipe: (recipe: LocalRecipe) => void;
}

export function RecipeSearchDialog({
  open,
  onOpenChange,
  onSelectRecipe,
}: RecipeSearchDialogProps) {
  const [query, setQuery] = useState("");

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

  const productMap = useMemo(() => {
    const map = new Map<string, LocalProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const itemsByRecipe = useMemo(() => {
    const map = new Map<string, LocalRecipeItem[]>();
    for (const item of recipeItems) {
      const list = map.get(item.recipeId) ?? [];
      list.push(item);
      map.set(item.recipeId, list);
    }
    return map;
  }, [recipeItems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return a.name.localeCompare(b.name, "de");
      });
  }, [recipes, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ChefHat className="size-5 text-emerald-400" />
            Rezept loggen
          </DialogTitle>
          <DialogDescription>
            Wähle ein eigenes Rezept für das 1-Klick-Snapshot-Logging.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rezept suchen…"
              className="pl-9"
              autoFocus
            />
          </div>

          <ScrollArea className="h-72 rounded-xl border border-border/60">
            {filtered.length === 0 ? (
              <div className="flex h-64 items-center justify-center p-6 text-center text-sm text-muted-foreground">
                {recipes.length === 0
                  ? "Noch keine Rezepte erstellt (unter Ernährung → Rezepte)."
                  : "Kein Rezept gefunden."}
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {filtered.map((recipe) => {
                  const items = itemsByRecipe.get(recipe.id) ?? [];
                  const summary = calculateRecipeNutrition(
                    recipe,
                    items,
                    productMap,
                  );

                  return (
                    <button
                      key={recipe.id}
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        onSelectRecipe(recipe);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {recipe.isFavorite && (
                            <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
                          )}
                          <p className="truncate text-sm font-medium">
                            {recipe.name}
                          </p>
                        </div>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {items.length} Zutaten · P {summary.perServing.protein}g · KH{" "}
                          {summary.perServing.carbs}g · F{" "}
                          {summary.perServing.fat}g
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums">
                          {summary.perServing.kcal}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          kcal/Port.
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
}
