import { NextResponse } from "next/server";
import {
  normalizeOpenFoodFactsProduct,
  type OffApiResponse,
} from "@/lib/off-normalizer";

export async function GET(
  _request: Request,
  context: { params: Promise<{ ean: string }> },
) {
  const { ean } = await context.params;
  const cleanEan = ean.replace(/\D/g, "");

  if (cleanEan.length < 6 || cleanEan.length > 14) {
    return NextResponse.json(
      { found: false, error: "Ungültiger Barcode." },
      { status: 400 },
    );
  }

  try {
    const response = await fetch(
      `https://world.openfoodfacts.org/api/v0/product/${cleanEan}.json`,
      {
        headers: {
          "User-Agent": "PersonalFitnessPWA/1.0 (https://vercel.app)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      },
    );

    if (!response.ok) {
      return NextResponse.json(
        { found: false, error: `Open Food Facts HTTP ${response.status}` },
        { status: 200 },
      );
    }

    const data = (await response.json()) as OffApiResponse;
    const normalized = normalizeOpenFoodFactsProduct(cleanEan, data);

    if (!normalized) {
      return NextResponse.json({ found: false }, { status: 200 });
    }

    return NextResponse.json(
      { found: true, product: normalized },
      { status: 200 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Open Food Facts Timeout/Fehler";
    return NextResponse.json(
      { found: false, error: message },
      { status: 200 },
    );
  }
}
