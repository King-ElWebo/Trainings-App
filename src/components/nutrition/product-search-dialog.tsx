"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, ScanBarcode, Search, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { localDb, type LocalProduct } from "@/db/local";
import type { MealSlot } from "@/db/schema";
import { getMealSlotLabel } from "@/lib/nutrition";

interface ProductSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealSlot: MealSlot;
  onSelectProduct: (product: LocalProduct) => void;
  onOpenScanner: () => void;
  onCreateProduct: () => void;
}

export function ProductSearchDialog({
  open,
  onOpenChange,
  mealSlot,
  onSelectProduct,
  onOpenScanner,
  onCreateProduct,
}: ProductSearchDialogProps) {
  const [query, setQuery] = useState("");

  const products = useLiveQuery(
    () =>
      localDb.products
        .filter((p) => p.deletedAt === null)
        .toArray(),
    [],
    [],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.brand?.toLowerCase().includes(q) ?? false) ||
        (p.barcode?.includes(q) ?? false)
      );
    });

    return list.sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      return a.name.localeCompare(b.name, "de");
    });
  }, [products, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Produkt loggen</DialogTitle>
          <DialogDescription>
            Slot: {getMealSlotLabel(mealSlot)} · Offline-Suche in deinen Produkten
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, Marke oder EAN suchen…"
                className="pl-9"
                autoFocus
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={() => {
                onOpenChange(false);
                onOpenScanner();
              }}
              title="Barcode scannen"
            >
              <ScanBarcode className="size-4" />
            </Button>
          </div>

          <ScrollArea className="h-72 rounded-xl border border-border/60">
            {filtered.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  {products.length === 0
                    ? "Noch keine Produkte gespeichert."
                    : "Kein Produkt gefunden."}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenScanner();
                    }}
                  >
                    <ScanBarcode className="mr-1.5 size-4" />
                    Barcode scannen
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false);
                      onCreateProduct();
                    }}
                  >
                    <Plus className="mr-1.5 size-4" />
                    Neu anlegen
                  </Button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {filtered.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onSelectProduct(product);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {product.isFavorite && (
                          <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
                        )}
                        <p className="truncate text-sm font-medium">
                          {product.name}
                        </p>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {product.brand ? `${product.brand} · ` : ""}
                        P {product.proteinPer100g}g · KH {product.carbsPer100g}g · F{" "}
                        {product.fatPer100g}g
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums">
                        {Math.round(product.kcalPer100g)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        kcal/100g
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
}
