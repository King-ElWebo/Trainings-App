"use client";

import {
  Camera,
  ChefHat,
  Dumbbell,
  PackagePlus,
  Scale,
  ScanBarcode,
  Search,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { MealSlot } from "@/db/schema";
import { getMealSlotLabel } from "@/lib/nutrition";

interface QuickAddSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealSlot: MealSlot;
  onScanBarcode: () => void;
  onAiScan: () => void;
  onLogProduct: () => void;
  onLogRecipe: () => void;
  onCreateProduct: () => void;
  onWeightCheckin: () => void;
  onStartWorkout: () => void;
}

export function QuickAddSheet({
  open,
  onOpenChange,
  mealSlot,
  onScanBarcode,
  onAiScan,
  onLogProduct,
  onLogRecipe,
  onCreateProduct,
  onWeightCheckin,
  onStartWorkout,
}: QuickAddSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-lg rounded-t-2xl border-border/80 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
      >
        <SheetHeader className="pb-2">
          <SheetTitle>Schnell-Eintrag</SheetTitle>
          <SheetDescription>
            Standard-Slot: {getMealSlotLabel(mealSlot)}
          </SheetDescription>
        </SheetHeader>

        <div className="grid grid-cols-1 gap-2 px-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onScanBarcode();
            }}
            className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/12 p-3 text-left transition-colors hover:bg-emerald-500/20 active:scale-[0.99]"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-emerald-950">
              <ScanBarcode className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Barcode scannen</p>
              <p className="text-xs text-muted-foreground">
                Kamera & Open Food Facts
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onAiScan();
            }}
            className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/12 p-3 text-left transition-colors hover:bg-emerald-500/20 active:scale-[0.99]"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-emerald-950">
              <Camera className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">
                KI-Scanner (Foto + Sprache)
              </p>
              <p className="text-xs text-muted-foreground">
                Mahlzeit zerlegen & prüfen
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onLogProduct();
            }}
            className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 text-left transition-colors hover:bg-accent active:scale-[0.99]"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
              <Search className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Produkt loggen</p>
              <p className="text-xs text-muted-foreground">
                Offline-Suche in Produkten
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onLogRecipe();
            }}
            className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 text-left transition-colors hover:bg-accent active:scale-[0.99]"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
              <ChefHat className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Rezept loggen</p>
              <p className="text-xs text-muted-foreground">
                1-Klick-Mahlzeit-Snapshot
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onWeightCheckin();
            }}
            className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 text-left transition-colors hover:bg-accent active:scale-[0.99]"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
              <Scale className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Gewicht & Check-In</p>
              <p className="text-xs text-muted-foreground">
                Waage + 10s Befinden
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onStartWorkout();
            }}
            className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/12 p-3 text-left transition-colors hover:bg-emerald-500/20 active:scale-[0.99]"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-emerald-950">
              <Dumbbell className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Workout starten</p>
              <p className="text-xs text-muted-foreground">
                Plan, Gym-Mode & Timer
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onCreateProduct();
            }}
            className="flex items-center gap-3 rounded-xl border border-border/80 bg-card p-3 text-left transition-colors hover:bg-accent active:scale-[0.99] sm:col-span-2"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
              <PackagePlus className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Eigenes Produkt anlegen</p>
              <p className="text-xs text-muted-foreground">
                Nährwerte & Mikros manuell speichern
              </p>
            </div>
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
