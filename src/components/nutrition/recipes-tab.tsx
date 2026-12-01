"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ChefHat,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { LogRecipeDialog } from "@/components/nutrition/log-recipe-dialog";
import { RecipeFormDialog } from "@/components/nutrition/recipe-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  softDeleteLocalRecordsBatch,
  upsertLocalRecord,
  type LocalProduct,
  type LocalRecipe,
  type LocalRecipeItem,
} from "@/db/local";
import { calculateRecipeNutrition } from "@/lib/nutrition";
import { cn } from "@/lib/utils";

export function RecipesTab({ date }: { date: string }) {
  const [query, setQuery] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<LocalRecipe | null>(null);
  const [loggingRecipe, setLoggingRecipe] = useState<LocalRecipe | null>(null);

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
    () =>
      localDb.categories
        .filter((c) => c.deletedAt === null && c.type === "recipe")
        .sortBy("sortOrder"),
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

  const categoryMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const c of categories) {
      map.set(c.id, { name: c.name, color: c.color });
    }
    return map;
  }, [categories]);

  const filteredRecipes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes
      .filter((r) => {
        if (onlyFavorites && !r.isFavorite) return false;
        if (selectedCategory !== "all") {
          if (selectedCategory === "uncategorized" && r.categoryId !== null) {
            return false;
          }
          if (
            selectedCategory !== "uncategorized" &&
            r.categoryId !== selectedCategory
          ) {
            return false;
          }
        }
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          (r.instructions?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return a.name.localeCompare(b.name, "de");
      });
  }, [recipes, query, onlyFavorites, selectedCategory]);

  async function handleToggleFavorite(recipe: LocalRecipe) {
    await upsertLocalRecord("recipes", {
      ...recipe,
      isFavorite: !recipe.isFavorite,
    });
  }

  async function handleDeleteRecipe(recipe: LocalRecipe) {
    const itemIds = (itemsByRecipe.get(recipe.id) ?? []).map((i) => i.id);
    if (itemIds.length > 0) {
      await softDeleteLocalRecordsBatch("recipeItems", itemIds);
    }
    await softDeleteLocalRecord("recipes", recipe.id);
    toast.success(`Rezept "${recipe.name}" gelöscht`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rezept suchen…"
            className="pl-9"
          />
        </div>
        <Button
          type="button"
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          onClick={() => {
            setEditingRecipe(null);
            setFormOpen(true);
          }}
        >
          <Plus className="mr-1.5 size-4" />
          Neues Rezept
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={onlyFavorites ? "default" : "outline"}
          onClick={() => setOnlyFavorites((prev) => !prev)}
          className="h-8"
        >
          <Star
            className={cn("mr-1.5 size-3.5", onlyFavorites && "fill-current")}
          />
          Favoriten
        </Button>

        <Select
          value={selectedCategory}
          onValueChange={(val) => setSelectedCategory(val ?? "all")}
        >
          <SelectTrigger className="h-8 w-48">
            <SelectValue placeholder="Alle Kategorien" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Alle Kategorien</SelectItem>
            <SelectItem value="uncategorized">Ohne Kategorie</SelectItem>
            {categories.map((cat) => (
              <SelectItem key={cat.id} value={cat.id}>
                {cat.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {filteredRecipes.length} Rezepte
        </span>
      </div>

      {filteredRecipes.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <ChefHat className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {recipes.length === 0
                ? "Noch keine Rezepte erstellt."
                : "Keine Rezepte für deine Filter gefunden."}
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingRecipe(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Erstes Rezept anlegen
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredRecipes.map((recipe) => {
            const items = itemsByRecipe.get(recipe.id) ?? [];
            const summary = calculateRecipeNutrition(recipe, items, productMap);
            const cat = recipe.categoryId
              ? categoryMap.get(recipe.categoryId)
              : undefined;

            return (
              <Card key={recipe.id} className="border-border/70 bg-card/70">
                <CardContent className="flex items-start justify-between gap-3 p-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(recipe)}
                        aria-label="Favorit umschalten"
                        className="shrink-0"
                      >
                        <Star
                          className={cn(
                            "size-4",
                            recipe.isFavorite
                              ? "fill-amber-400 text-amber-400"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        />
                      </button>
                      <p className="truncate text-sm font-semibold">
                        {recipe.name}
                      </p>
                      {cat && (
                        <Badge
                          variant="secondary"
                          className="hidden shrink-0 text-[10px] sm:inline-flex"
                          style={{
                            borderColor: `${cat.color}55`,
                            color: cat.color,
                          }}
                        >
                          {cat.name}
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground tabular-nums">
                      Pro Portion ({recipe.servings} Port. · {items.length} Zutaten):{" "}
                      <strong className="text-foreground">
                        {summary.perServing.kcal} kcal
                      </strong>{" "}
                      · P {summary.perServing.protein}g · KH{" "}
                      {summary.perServing.carbs}g · F {summary.perServing.fat}g
                    </p>

                    {recipe.instructions && (
                      <p className="line-clamp-2 text-[11px] text-muted-foreground">
                        {recipe.instructions}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      onClick={() => setLoggingRecipe(recipe)}
                    >
                      Loggen
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingRecipe(recipe);
                        setFormOpen(true);
                      }}
                      aria-label="Rezept bearbeiten"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => void handleDeleteRecipe(recipe)}
                      aria-label="Rezept löschen"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <RecipeFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        recipe={editingRecipe}
        existingItems={
          editingRecipe ? itemsByRecipe.get(editingRecipe.id) ?? [] : []
        }
      />

      <LogRecipeDialog
        open={loggingRecipe !== null}
        onOpenChange={(open) => {
          if (!open) setLoggingRecipe(null);
        }}
        recipe={loggingRecipe}
        defaultDate={date}
      />
    </div>
  );
}
