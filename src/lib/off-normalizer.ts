import type { Micros, ProductSource } from "@/db/schema";

export interface NormalizedOffProduct {
  barcode: string;
  name: string;
  brand: string | null;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number;
  sugarPer100g: number;
  saltPer100g: number;
  microsPer100g: Micros;
  defaultServingG: number;
  servingLabel: string | null;
  source: ProductSource;
}

interface OffNutriments {
  [key: string]: unknown;
}

interface OffProductPayload {
  product_name?: unknown;
  product_name_de?: unknown;
  generic_name?: unknown;
  generic_name_de?: unknown;
  brands?: unknown;
  serving_quantity?: unknown;
  serving_size?: unknown;
  nutriments?: OffNutriments;
}

export interface OffApiResponse {
  status?: number;
  code?: string;
  product?: OffProductPayload;
}

function toSafeNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value.replace(",", "."));
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return fallback;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toCleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractKcalPer100g(
  nutriments: OffNutriments,
  protein: number,
  carbs: number,
  fat: number,
): number {
  const directKcal = nutriments["energy-kcal_100g"];
  if (directKcal !== undefined && directKcal !== null) {
    const val = toSafeNumber(directKcal, -1);
    if (val >= 0) return round1(val);
  }

  const kjVal = nutriments["energy-kj_100g"];
  if (kjVal !== undefined && kjVal !== null) {
    const val = toSafeNumber(kjVal, -1);
    if (val >= 0) return round1(val / 4.184);
  }

  const genericEnergy = nutriments["energy_100g"];
  if (genericEnergy !== undefined && genericEnergy !== null) {
    const val = toSafeNumber(genericEnergy, -1);
    if (val >= 0) {
      const unit = toCleanString(nutriments["energy_unit"])?.toLowerCase();
      if (unit === "kcal") {
        return round1(val);
      }
      if (unit === "kj") {
        return round1(val / 4.184);
      }

      // Plausibilitätsprüfung gegen aus Makros geschätzte Kalorien
      const estimatedKcal = protein * 4 + carbs * 4 + fat * 9;
      if (val > 900 || (estimatedKcal > 0 && val > estimatedKcal * 2.5)) {
        return round1(val / 4.184);
      }
      return round1(val);
    }
  }

  // Letzter Fallback aus Makros
  const fallbackFromMacros = protein * 4 + carbs * 4 + fat * 9;
  return round1(fallbackFromMacros);
}

/**
 * Konvertiert OFF-Mikronährstoffwerte (`_100g`) in die Ziel-Einheit (`mg`, `ug` oder `g`).
 * Open Food Facts liefert `_100g` meist in Gramm, manchmal aber mit explizitem `_unit`.
 */
function extractMicro(
  nutriments: OffNutriments,
  key: string,
  targetUnit: "mg" | "ug" | "g",
): number | undefined {
  const raw = nutriments[`${key}_100g`];
  if (raw === undefined || raw === null) return undefined;

  const val = toSafeNumber(raw, -1);
  if (val <= 0) return undefined;

  const unit = toCleanString(nutriments[`${key}_unit`])?.toLowerCase();

  let inGrams: number;
  if (unit === "mg") {
    inGrams = val / 1000;
  } else if (unit === "µg" || unit === "ug" || unit === "mcg") {
    inGrams = val / 1_000_000;
  } else if (unit === "g") {
    inGrams = val;
  } else {
    // Ohne Einheit liefert OFF `_100g` standardmäßig in Gramm
    inGrams = val;
  }

  if (targetUnit === "g") return round2(inGrams);
  if (targetUnit === "mg") return round2(inGrams * 1000);
  return round2(inGrams * 1_000_000);
}

export function normalizeOpenFoodFactsProduct(
  ean: string,
  response: OffApiResponse,
): NormalizedOffProduct | null {
  if (response.status !== 1 || !response.product) {
    return null;
  }

  const p = response.product;
  const nutriments: OffNutriments = p.nutriments ?? {};

  const name =
    toCleanString(p.product_name_de) ??
    toCleanString(p.product_name) ??
    toCleanString(p.generic_name_de) ??
    toCleanString(p.generic_name) ??
    `Produkt ${ean}`;

  const rawBrand = toCleanString(p.brands);
  const brand = rawBrand ? rawBrand.split(",")[0]?.trim() || null : null;

  const proteinPer100g = round1(toSafeNumber(nutriments["proteins_100g"], 0));
  const carbsPer100g = round1(
    toSafeNumber(nutriments["carbohydrates_100g"], 0),
  );
  const fatPer100g = round1(toSafeNumber(nutriments["fat_100g"], 0));
  const fiberPer100g = round1(toSafeNumber(nutriments["fiber_100g"], 0));
  const sugarPer100g = round1(toSafeNumber(nutriments["sugars_100g"], 0));

  const directSalt = nutriments["salt_100g"];
  let saltPer100g = 0;
  if (directSalt !== undefined && directSalt !== null) {
    saltPer100g = round2(toSafeNumber(directSalt, 0));
  } else if (nutriments["sodium_100g"] !== undefined) {
    saltPer100g = round2(toSafeNumber(nutriments["sodium_100g"], 0) * 2.5);
  }

  const kcalPer100g = extractKcalPer100g(
    nutriments,
    proteinPer100g,
    carbsPer100g,
    fatPer100g,
  );

  const microsPer100g: Micros = {};
  const magnesiumMg = extractMicro(nutriments, "magnesium", "mg");
  if (magnesiumMg !== undefined) microsPer100g.magnesiumMg = magnesiumMg;

  const zincMg = extractMicro(nutriments, "zinc", "mg");
  if (zincMg !== undefined) microsPer100g.zincMg = zincMg;

  const ironMg = extractMicro(nutriments, "iron", "mg");
  if (ironMg !== undefined) microsPer100g.ironMg = ironMg;

  const calciumMg = extractMicro(nutriments, "calcium", "mg");
  if (calciumMg !== undefined) microsPer100g.calciumMg = calciumMg;

  const potassiumMg = extractMicro(nutriments, "potassium", "mg");
  if (potassiumMg !== undefined) microsPer100g.potassiumMg = potassiumMg;

  const vitaminDUg = extractMicro(nutriments, "vitamin-d", "ug");
  if (vitaminDUg !== undefined) microsPer100g.vitaminDUg = vitaminDUg;

  const vitaminCMg = extractMicro(nutriments, "vitamin-c", "mg");
  if (vitaminCMg !== undefined) microsPer100g.vitaminCMg = vitaminCMg;

  const vitaminB12Ug = extractMicro(nutriments, "vitamin-b12", "ug");
  if (vitaminB12Ug !== undefined) microsPer100g.vitaminB12Ug = vitaminB12Ug;

  const omega3G = extractMicro(nutriments, "omega-3-fat", "g");
  if (omega3G !== undefined) microsPer100g.omega3G = omega3G;

  const parsedServing = toSafeNumber(p.serving_quantity, 0);
  const defaultServingG = parsedServing > 0 ? round1(parsedServing) : 100;
  const servingLabel = toCleanString(p.serving_size);

  return {
    barcode: ean,
    name,
    brand,
    kcalPer100g,
    proteinPer100g,
    carbsPer100g,
    fatPer100g,
    fiberPer100g,
    sugarPer100g,
    saltPer100g,
    microsPer100g,
    defaultServingG,
    servingLabel,
    source: "off",
  };
}
