"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Pencil, Plus, ScanBarcode, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQuickActions } from "@/components/nav/quick-actions-provider";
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
  upsertLocalRecord,
  type LocalProduct,
} from "@/db/local";
import { cn } from "@/lib/utils";

export function ProductsTab({ date }: { date: string }) {
  const { openBarcodeScanner, openLogProduct, openProductForm } =
    useQuickActions();

  const [query, setQuery] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");

  const products = useLiveQuery(
    () =>
      localDb.products
        .filter((p) => p.deletedAt === null)
        .toArray(),
    [],
    [],
  );

  const categories = useLiveQuery(
    () =>
      localDb.categories
        .filter((c) => c.deletedAt === null && c.type === "product")
        .sortBy("sortOrder"),
    [],
    [],
  );

  const categoryMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const c of categories) {
      map.set(c.id, { name: c.name, color: c.color });
    }
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => {
        if (onlyFavorites && !p.isFavorite) return false;
        if (selectedCategory !== "all") {
          if (selectedCategory === "uncategorized" && p.categoryId !== null) {
            return false;
          }
          if (
            selectedCategory !== "uncategorized" &&
            p.categoryId !== selectedCategory
          ) {
            return false;
          }
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.brand?.toLowerCase().includes(q) ?? false) ||
          (p.barcode?.includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return a.name.localeCompare(b.name, "de");
      });
  }, [products, query, onlyFavorites, selectedCategory]);

  async function handleToggleFavorite(product: LocalProduct) {
    await upsertLocalRecord("products", {
      ...product,
      isFavorite: !product.isFavorite,
    });
  }

  async function handleDeleteProduct(product: LocalProduct) {
    await softDeleteLocalRecord("products", product.id);
    toast.success(`${product.name} gelöscht`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Produkt, Marke oder Barcode suchen…"
            className="pl-9"
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => openBarcodeScanner({ date })}
        >
          <ScanBarcode className="mr-1.5 size-4" />
          Scan
        </Button>
        <Button
          type="button"
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          onClick={() => openProductForm()}
        >
          <Plus className="mr-1.5 size-4" />
          Neu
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
            className={cn(
              "mr-1.5 size-3.5",
              onlyFavorites && "fill-current",
            )}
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
          {filteredProducts.length} Produkte
        </span>
      </div>

      {filteredProducts.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              {products.length === 0
                ? "Noch keine Produkte in deiner Datenbank."
                : "Keine Treffer für deine Filter."}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => openBarcodeScanner({ date })}
              >
                <ScanBarcode className="mr-1.5 size-4" />
                Barcode scannen
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => openProductForm()}
              >
                <Plus className="mr-1.5 size-4" />
                Produkt anlegen
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredProducts.map((product) => {
            const cat = product.categoryId
              ? categoryMap.get(product.categoryId)
              : undefined;

            return (
              <Card key={product.id} className="border-border/70 bg-card/70">
                <CardContent className="flex items-center justify-between gap-3 p-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(product)}
                        aria-label="Favorit umschalten"
                        className="shrink-0"
                      >
                        <Star
                          className={cn(
                            "size-4",
                            product.isFavorite
                              ? "fill-amber-400 text-amber-400"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        />
                      </button>
                      <p className="truncate text-sm font-semibold">
                        {product.name}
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

                    <p className="truncate text-xs text-muted-foreground tabular-nums">
                      {product.brand ? `${product.brand} · ` : ""}
                      {Math.round(product.kcalPer100g)} kcal · P{" "}
                      {product.proteinPer100g}g · KH {product.carbsPer100g}g · F{" "}
                      {product.fatPer100g}g
                      {product.barcode ? ` · EAN ${product.barcode}` : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      onClick={() =>
                        openLogProduct(product, { date, loggedVia: "manual" })
                      }
                    >
                      Loggen
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => openProductForm({ product })}
                      aria-label="Produkt bearbeiten"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => void handleDeleteProduct(product)}
                      aria-label="Produkt löschen"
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
    </div>
  );
}
