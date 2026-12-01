import type {
  LocalFoodLog,
  LocalProduct,
  LocalRecipe,
  LocalRecipeItem,
} from "@/db/local";
import type { MealSlot, Micros } from "@/db/schema";

export interface MealSlotMeta {
  id: MealSlot;
  label: string;
  shortLabel: string;
}

export const MEAL_SLOTS: MealSlotMeta[] = [
  { id: "breakfast", label: "Frühstück", shortLabel: "Frühstück" },
  { id: "pre_workout", label: "Pre-Workout", shortLabel: "Pre" },
  { id: "lunch", label: "Mittagessen", shortLabel: "Mittag" },
  { id: "post_workout", label: "Post-Workout", shortLabel: "Post" },
  { id: "dinner", label: "Abendessen", shortLabel: "Abend" },
  { id: "snack", label: "Snacks", shortLabel: "Snacks" },
];

export function getMealSlotLabel(slot: MealSlot): string {
  return MEAL_SLOTS.find((item) => item.id === slot)?.label ?? slot;
}

export interface MacroTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  salt: number;
}

export const EMPTY_MACRO_TOTALS: MacroTotals = {
  kcal: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fiber: 0,
  sugar: 0,
  salt: 0,
};

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function scaleMicros(micros: Micros, factor: number): Micros {
  const result: Micros = {};
  const entries = Object.entries(micros) as [keyof Micros, number | undefined][];
  for (const [key, val] of entries) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      result[key] = round2(val * factor);
    }
  }
  return result;
}

export function sumMicros(microsList: Micros[]): Micros {
  const result: Micros = {};
  for (const micros of microsList) {
    const entries = Object.entries(micros) as [
      keyof Micros,
      number | undefined,
    ][];
    for (const [key, val] of entries) {
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        result[key] = round2((result[key] ?? 0) + val);
      }
    }
  }
  return result;
}

export function calculateScaledMacrosFromProduct(
  product: Pick<
    LocalProduct,
    | "kcalPer100g"
    | "proteinPer100g"
    | "carbsPer100g"
    | "fatPer100g"
    | "fiberPer100g"
    | "sugarPer100g"
    | "saltPer100g"
    | "microsPer100g"
  >,
  amountG: number,
): MacroTotals & { micros: Micros } {
  const safeAmount = Math.max(0, amountG);
  const factor = safeAmount / 100;

  return {
    kcal: Math.round(product.kcalPer100g * factor),
    protein: round1(product.proteinPer100g * factor),
    carbs: round1(product.carbsPer100g * factor),
    fat: round1(product.fatPer100g * factor),
    fiber: round1(product.fiberPer100g * factor),
    sugar: round1(product.sugarPer100g * factor),
    salt: round2(product.saltPer100g * factor),
    micros: scaleMicros(product.microsPer100g ?? {}, factor),
  };
}

export function sumFoodLogs(logs: LocalFoodLog[]): MacroTotals {
  const totals: MacroTotals = { ...EMPTY_MACRO_TOTALS };
  for (const log of logs) {
    totals.kcal += log.kcal;
    totals.protein += log.protein;
    totals.carbs += log.carbs;
    totals.fat += log.fat;
    totals.fiber += log.fiber;
    totals.sugar += log.sugar;
    totals.salt += log.salt;
  }

  return {
    kcal: Math.round(totals.kcal),
    protein: round1(totals.protein),
    carbs: round1(totals.carbs),
    fat: round1(totals.fat),
    fiber: round1(totals.fiber),
    sugar: round1(totals.sugar),
    salt: round2(totals.salt),
  };
}

export interface RecipeNutritionSummary {
  totalWeightG: number;
  total: MacroTotals & { micros: Micros };
  perServing: MacroTotals & { micros: Micros };
}

export function calculateRecipeNutrition(
  recipe: Pick<LocalRecipe, "servings">,
  items: Pick<LocalRecipeItem, "productId" | "amountG">[],
  productMap: Map<string, LocalProduct>,
): RecipeNutritionSummary {
  const servings = recipe.servings > 0 ? recipe.servings : 1;
  let totalWeightG = 0;
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;
  let sugar = 0;
  let salt = 0;
  const microsParts: Micros[] = [];

  for (const item of items) {
    const product = productMap.get(item.productId);
    if (!product || item.amountG <= 0) continue;
    totalWeightG += item.amountG;
    const scaled = calculateScaledMacrosFromProduct(product, item.amountG);
    kcal += scaled.kcal;
    protein += scaled.protein;
    carbs += scaled.carbs;
    fat += scaled.fat;
    fiber += scaled.fiber;
    sugar += scaled.sugar;
    salt += scaled.salt;
    microsParts.push(scaled.micros);
  }

  const totalMicros = sumMicros(microsParts);
  const invServings = 1 / servings;

  return {
    totalWeightG: round1(totalWeightG),
    total: {
      kcal: Math.round(kcal),
      protein: round1(protein),
      carbs: round1(carbs),
      fat: round1(fat),
      fiber: round1(fiber),
      sugar: round1(sugar),
      salt: round2(salt),
      micros: totalMicros,
    },
    perServing: {
      kcal: Math.round(kcal * invServings),
      protein: round1(protein * invServings),
      carbs: round1(carbs * invServings),
      fat: round1(fat * invServings),
      fiber: round1(fiber * invServings),
      sugar: round1(sugar * invServings),
      salt: round2(salt * invServings),
      micros: scaleMicros(totalMicros, invServings),
    },
  };
}

export const CATEGORY_COLORS = [
  "#10b981",
  "#3b82f6",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#06b6d4",
  "#ef4444",
  "#84cc16",
] as const;

export interface MicroFieldMeta {
  key: keyof Micros;
  label: string;
  unit: string;
  dachDefault: number;
}

export const MICRO_FIELDS: MicroFieldMeta[] = [
  { key: "magnesiumMg", label: "Magnesium", unit: "mg", dachDefault: 400 },
  { key: "zincMg", label: "Zink", unit: "mg", dachDefault: 14 },
  { key: "ironMg", label: "Eisen", unit: "mg", dachDefault: 12 },
  { key: "calciumMg", label: "Kalzium", unit: "mg", dachDefault: 1000 },
  { key: "potassiumMg", label: "Kalium", unit: "mg", dachDefault: 4000 },
  { key: "vitaminDUg", label: "Vitamin D", unit: "µg", dachDefault: 20 },
  { key: "vitaminCMg", label: "Vitamin C", unit: "mg", dachDefault: 110 },
  { key: "vitaminB12Ug", label: "Vitamin B12", unit: "µg", dachDefault: 4 },
  { key: "omega3G", label: "Omega-3", unit: "g", dachDefault: 2 },
];

export const DACH_BASICS_REFERENCE = {
  fiberTargetG: 30,
  sugarMaxG: 50,
  saltMaxG: 6,
} as const;
