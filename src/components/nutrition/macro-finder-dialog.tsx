"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Sparkles } from "lucide-react";
import { useQuickActions } from "@/components/nav/quick-actions-provider";
import { LogRecipeDialog } from "@/components/nutrition/log-recipe-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  localDb,
  type LocalFoodLog,
  type LocalRecipe,
} from "@/db/local";
import { computeEffectiveTargets } from "@/lib/calorie-targets";
import {
  findMacroMatches,
  type MacroFinderFilter,
  type MacroMatchResult,
} from "@/lib/macro-finder";
import { sumFoodLogs } from "@/lib/nutrition";
import { cn } from "@/lib/utils";

const FILTERS: { id: MacroFinderFilter; label: string }[] = [
  { id: "optimal", label: "Optimaler Mix" },
  { id: "high_protein", label: "High Protein" },
  { id: "high_carb", label: "High Carb" },
  { id: "low_fat", label: "Low Fat" },
  { id: "recipes_only", label: "Nur Rezepte" },
  { id: "products_only", label: "Nur Produkte" },
];

interface MacroFinderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
}

export function MacroFinderDialog({
  open,
  onOpenChange,
  date,
}: MacroFinderDialogProps) {
  const [filter, setFilter] = useState<MacroFinderFilter>("optimal");
  const { openLogProduct } = useQuickActions();
  const [recipeLogTarget, setRecipeLogTarget] = useState<{
    recipe: LocalRecipe;
    servings: number;
  } | null>(null);

  const settings = useLiveQuery(
    () =>
      localDb.userSettings.filter((row) => row.deletedAt === null).first(),
    [],
  );

  const dailyState = useLiveQuery(
    async () =>
      date
        ? localDb.dailyState
            .where("date")
            .equals(date)
            .filter((s) => s.deletedAt === null)
            .first()
        : undefined,
    [date],
  );

  const logs = useLiveQuery(
    () =>
      date
        ? localDb.foodLogs
            .where("date")
            .equals(date)
            .filter((l) => l.deletedAt === null)
            .toArray()
        : Promise.resolve([] as LocalFoodLog[]),
    [date],
    [],
  );

  const products = useLiveQuery(
    () => localDb.products.filter((p) => p.deletedAt === null).toArray(),
    [],
    [],
  );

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

  const budget = useMemo(() => {
    const { effectiveTargets } = computeEffectiveTargets(settings, dailyState);
    const eaten = sumFoodLogs(logs);
    return {
      kcal: Math.round(effectiveTargets.kcal - eaten.kcal),
      proteinG: Math.round((effectiveTargets.proteinG - eaten.protein) * 10) / 10,
      carbsG: Math.round((effectiveTargets.carbsG - eaten.carbs) * 10) / 10,
      fatG: Math.round((effectiveTargets.fatG - eaten.fat) * 10) / 10,
    };
  }, [settings, dailyState, logs]);

  const matches = useMemo(
    () =>
      findMacroMatches({
        budget,
        filter,
        products,
        recipes,
        recipeItems,
      }),
    [budget, filter, products, recipes, recipeItems],
  );

  function handleSelectMatch(match: MacroMatchResult) {
    onOpenChange(false);
    if (match.kind === "product" && match.product) {
      openLogProduct(match.product, {
        date,
        loggedVia: "manual",
        initialAmountG: match.suggestedAmount,
      });
    } else if (match.kind === "recipe" && match.recipe) {
      setRecipeLogTarget({
        recipe: match.recipe,
        servings: match.suggestedAmount,
      });
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-5 text-emerald-400" />
              Rest-Makro-Finder
            </DialogTitle>
            <DialogDescription>
              Passende Produkte & Rezepte für dein offenes Tagesbudget ({date})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {/* Rest-Budget Banner */}
            <div className="grid grid-cols-4 gap-2 rounded-xl border border-border/70 bg-muted/25 p-2.5 text-center">
              <div>
                <p className="text-[10px] text-muted-foreground">Offen</p>
                <p className="text-sm font-bold tabular-nums">
                  {budget.kcal} kcal
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Eiweiß</p>
                <p className="text-sm font-bold text-emerald-400 tabular-nums">
                  {budget.proteinG} g
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">KH</p>
                <p className="text-sm font-bold text-sky-400 tabular-nums">
                  {budget.carbsG} g
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Fett</p>
                <p className="text-sm font-bold text-amber-400 tabular-nums">
                  {budget.fatG} g
                </p>
              </div>
            </div>

            {/* Filter-Chips */}
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                    filter === f.id
                      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                      : "border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <ScrollArea className="h-80 rounded-xl border border-border/60">
              {matches.length === 0 ? (
                <div className="flex h-64 items-center justify-center p-6 text-center text-sm text-muted-foreground">
                  Keine passenden Produkte oder Rezepte gefunden (oder Tagesbudget bereits ausgeschöpft).
                </div>
              ) : (
                <div className="divide-y divide-border/50">
                  {matches.map((match) => (
                    <div
                      key={`${match.kind}-${match.id}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold">
                            {match.name}
                          </p>
                          <Badge
                            variant="secondary"
                            className="text-[10px] text-emerald-300"
                          >
                            {match.score}% Match
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {match.suggestedAmount} {match.unitLabel}
                          </Badge>
                        </div>

                        <p className="text-xs text-muted-foreground tabular-nums">
                          {match.subtitle ? `${match.subtitle} · ` : ""}
                          <strong className="text-foreground">
                            {match.kcal} kcal
                          </strong>{" "}
                          · P {match.protein}g · KH {match.carbs}g · F{" "}
                          {match.fat}g
                        </p>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        className="h-8 shrink-0 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                        onClick={() => handleSelectMatch(match)}
                      >
                        Loggen
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>

      <LogRecipeDialog
        open={recipeLogTarget !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRecipeLogTarget(null);
        }}
        recipe={recipeLogTarget?.recipe ?? null}
        defaultDate={date}
        initialServings={recipeLogTarget?.servings ?? 1}
      />
    </>
  );
}
