import type { LocalProduct, LocalRecipe, LocalRecipeItem } from "@/db/local";
import {
  calculateRecipeNutrition,
  calculateScaledMacrosFromProduct,
  round1,
} from "@/lib/nutrition";

export type MacroFinderFilter =
  | "optimal"
  | "high_protein"
  | "high_carb"
  | "low_fat"
  | "recipes_only"
  | "products_only";

export interface RemainingMacroBudget {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface MacroMatchResult {
  kind: "product" | "recipe";
  id: string;
  name: string;
  subtitle: string | null;
  suggestedAmount: number;
  unitLabel: "g" | "Port.";
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  score: number;
  product?: LocalProduct;
  recipe?: LocalRecipe;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function scoreCandidate(
  macros: { kcal: number; protein: number; carbs: number; fat: number },
  budget: RemainingMacroBudget,
  filter: MacroFinderFilter,
): number {
  if (macros.kcal <= 0) return 0;

  const targetKcal = Math.max(80, budget.kcal);
  const targetP = Math.max(10, budget.proteinG);
  const targetC = Math.max(10, budget.carbsG);
  const targetF = Math.max(5, budget.fatG);

  // Kalorien-Fit + Overflow-Strafe
  const kcalRatio = macros.kcal / targetKcal;
  const kcalOverflow = Math.max(0, macros.kcal - Math.max(0, budget.kcal));
  const kcalFit =
    kcalOverflow > 60
      ? Math.max(0, 1 - kcalOverflow / Math.max(150, targetKcal))
      : clamp(1 - Math.abs(1 - clamp(kcalRatio, 0, 1.15)), 0, 1);

  // Makro-Verhältnis-Fit
  const pCoverage = clamp(macros.protein / targetP, 0, 1.2);
  const cCoverage = clamp(macros.carbs / targetC, 0, 1.2);
  const fCoverage = clamp(macros.fat / targetF, 0, 1.2);

  const pOverflow = Math.max(0, macros.protein - targetP) / targetP;
  const cOverflow = Math.max(0, macros.carbs - targetC) / targetC;
  const fOverflow = Math.max(0, macros.fat - targetF) / targetF;

  let rawScore =
    kcalFit * 0.35 +
    clamp(pCoverage - pOverflow * 0.2, 0, 1) * 0.3 +
    clamp(cCoverage - cOverflow * 0.3, 0, 1) * 0.2 +
    clamp(fCoverage - fOverflow * 0.4, 0, 1) * 0.15;

  // Filter-spezifische Gewichtung
  const kcalBase = Math.max(1, macros.kcal);
  const proteinCalShare = (macros.protein * 4) / kcalBase;
  const carbCalShare = (macros.carbs * 4) / kcalBase;
  const fatCalShare = (macros.fat * 9) / kcalBase;

  if (filter === "high_protein") {
    rawScore = rawScore * 0.55 + proteinCalShare * 0.45;
  } else if (filter === "high_carb") {
    rawScore = rawScore * 0.55 + carbCalShare * 0.45;
  } else if (filter === "low_fat") {
    const lowFatBonus = clamp(1 - fatCalShare * 1.5, 0, 1);
    rawScore = rawScore * 0.65 + lowFatBonus * 0.35;
  }

  return Math.round(clamp(rawScore * 100, 1, 99));
}

function buildProductPortionCandidates(product: LocalProduct): number[] {
  const base = product.defaultServingG > 0 ? product.defaultServingG : 100;
  const minG = Math.max(25, Math.round((base * 0.5) / 5) * 5);
  const maxG = Math.min(400, Math.max(minG, Math.round((base * 2.5) / 5) * 5));

  const candidates = new Set<number>();
  for (const mult of [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]) {
    const g = clamp(Math.round((base * mult) / 5) * 5, minG, maxG);
    candidates.add(g);
  }
  return Array.from(candidates);
}

export function findMacroMatches({
  budget,
  filter,
  products,
  recipes,
  recipeItems,
  limit = 20,
}: {
  budget: RemainingMacroBudget;
  filter: MacroFinderFilter;
  products: LocalProduct[];
  recipes: LocalRecipe[];
  recipeItems: LocalRecipeItem[];
  limit?: number;
}): MacroMatchResult[] {
  const results: MacroMatchResult[] = [];
  const productMap = new Map<string, LocalProduct>();
  for (const p of products) {
    productMap.set(p.id, p);
  }

  const includeProducts = filter !== "recipes_only";
  const includeRecipes = filter !== "products_only";

  if (includeProducts) {
    for (const product of products) {
      if (product.kcalPer100g <= 0 && product.proteinPer100g <= 0) continue;

      if (filter === "high_protein") {
        const pShare =
          (product.proteinPer100g * 4) / Math.max(1, product.kcalPer100g);
        if (pShare < 0.25 && product.proteinPer100g < 12) continue;
      }
      if (filter === "high_carb") {
        const cShare =
          (product.carbsPer100g * 4) / Math.max(1, product.kcalPer100g);
        if (cShare < 0.35 && product.carbsPer100g < 20) continue;
      }
      if (filter === "low_fat" && product.fatPer100g > 10) {
        continue;
      }

      const candidates = buildProductPortionCandidates(product);
      let bestMatch: MacroMatchResult | null = null;

      for (const grams of candidates) {
        const scaled = calculateScaledMacrosFromProduct(product, grams);
        if (budget.kcal > 0 && scaled.kcal > budget.kcal + 120) continue;

        const score = scoreCandidate(scaled, budget, filter);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            kind: "product",
            id: product.id,
            name: product.name,
            subtitle: product.brand,
            suggestedAmount: grams,
            unitLabel: "g",
            kcal: scaled.kcal,
            protein: scaled.protein,
            carbs: scaled.carbs,
            fat: scaled.fat,
            score,
            product,
          };
        }
      }

      if (bestMatch) {
        results.push(bestMatch);
      }
    }
  }

  if (includeRecipes) {
    const itemsByRecipe = new Map<string, LocalRecipeItem[]>();
    for (const item of recipeItems) {
      const list = itemsByRecipe.get(item.recipeId) ?? [];
      list.push(item);
      itemsByRecipe.set(item.recipeId, list);
    }

    for (const recipe of recipes) {
      const items = itemsByRecipe.get(recipe.id) ?? [];
      if (items.length === 0) continue;

      const summary = calculateRecipeNutrition(recipe, items, productMap);
      if (summary.perServing.kcal <= 0) continue;

      let bestMatch: MacroMatchResult | null = null;

      for (const servings of [0.5, 1, 1.5, 2]) {
        const scaled = {
          kcal: Math.round(summary.perServing.kcal * servings),
          protein: round1(summary.perServing.protein * servings),
          carbs: round1(summary.perServing.carbs * servings),
          fat: round1(summary.perServing.fat * servings),
        };
        if (budget.kcal > 0 && scaled.kcal > budget.kcal + 150) continue;

        if (filter === "low_fat") {
          const fShare = (scaled.fat * 9) / Math.max(1, scaled.kcal);
          if (fShare > 0.32) continue;
        }

        const score = scoreCandidate(scaled, budget, filter);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            kind: "recipe",
            id: recipe.id,
            name: recipe.name,
            subtitle: `Rezept (${items.length} Zutaten)`,
            suggestedAmount: servings,
            unitLabel: "Port.",
            kcal: scaled.kcal,
            protein: scaled.protein,
            carbs: scaled.carbs,
            fat: scaled.fat,
            score,
            recipe,
          };
        }
      }

      if (bestMatch) {
        results.push(bestMatch);
      }
    }
  }

  return results
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
