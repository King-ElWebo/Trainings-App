"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { WeightCheckinDialog } from "@/components/checkin/weight-checkin-dialog";
import { QuickAddSheet } from "@/components/nav/quick-add-sheet";
import { AiMealScannerDialog } from "@/components/nutrition/ai-meal-scanner-dialog";
import { BarcodeScannerDialog } from "@/components/nutrition/barcode-scanner";
import { LogProductDialog } from "@/components/nutrition/log-product-dialog";
import { LogRecipeDialog } from "@/components/nutrition/log-recipe-dialog";
import { ProductFormDialog } from "@/components/nutrition/product-form-dialog";
import { ProductSearchDialog } from "@/components/nutrition/product-search-dialog";
import { RecipeSearchDialog } from "@/components/nutrition/recipe-search-dialog";
import type { LocalProduct, LocalRecipe } from "@/db/local";
import type { LoggedVia, MealSlot } from "@/db/schema";
import { getTodayDateString } from "@/lib/date";
import { useTodayDate } from "@/lib/use-today";

interface ActionTargetOptions {
  date?: string;
  mealSlot?: MealSlot;
  mealGroupId?: string | null;
  mealGroupLabel?: string | null;
}

interface ProductFormOptions {
  product?: LocalProduct | null;
  prefillBarcode?: string | null;
  onSaved?: (product: LocalProduct) => void;
}

interface QuickActionsContextValue {
  openQuickAdd: (options?: ActionTargetOptions) => void;
  openBarcodeScanner: (options?: ActionTargetOptions) => void;
  openAiScanner: (options?: ActionTargetOptions) => void;
  openProductSearch: (options?: ActionTargetOptions) => void;
  openRecipeSearch: (options?: ActionTargetOptions) => void;
  openWeightCheckin: (options?: ActionTargetOptions) => void;
  openLogProduct: (
    product: LocalProduct,
    options?: ActionTargetOptions & {
      loggedVia?: LoggedVia;
      initialAmountG?: number;
    },
  ) => void;
  openProductForm: (options?: ProductFormOptions) => void;
}

const QuickActionsContext = createContext<QuickActionsContextValue>({
  openQuickAdd: () => {},
  openBarcodeScanner: () => {},
  openAiScanner: () => {},
  openProductSearch: () => {},
  openRecipeSearch: () => {},
  openWeightCheckin: () => {},
  openLogProduct: () => {},
  openProductForm: () => {},
});

function guessCurrentMealSlot(): MealSlot {
  const hour = new Date().getHours();
  if (hour < 11) return "breakfast";
  if (hour < 15) return "lunch";
  if (hour < 21) return "dinner";
  return "snack";
}

export function QuickActionsProvider({ children }: { children: ReactNode }) {
  const today = useTodayDate();
  const [targetDate, setTargetDate] = useState<string | null>(null);
  const [targetSlot, setTargetSlot] = useState<MealSlot>("snack");
  const [targetGroupId, setTargetGroupId] = useState<string | null>(null);
  const [targetGroupLabel, setTargetGroupLabel] = useState<string | null>(null);
  const effectiveDate = targetDate ?? today;

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [aiScannerOpen, setAiScannerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [recipeSearchOpen, setRecipeSearchOpen] = useState(false);
  const [weightCheckinOpen, setWeightCheckinOpen] = useState(false);

  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [logProductTarget, setLogProductTarget] =
    useState<LocalProduct | null>(null);
  const [logVia, setLogVia] = useState<LoggedVia>("manual");
  const [logInitialAmountG, setLogInitialAmountG] = useState<
    number | undefined
  >(undefined);

  const [logRecipeTarget, setLogRecipeTarget] = useState<LocalRecipe | null>(
    null,
  );

  const [productFormOpen, setProductFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<LocalProduct | null>(
    null,
  );
  const [prefillBarcode, setPrefillBarcode] = useState<string | null>(null);
  const [onProductSaved, setOnProductSaved] = useState<
    ((product: LocalProduct) => void) | undefined
  >(undefined);

  const applyTarget = useCallback((options?: ActionTargetOptions) => {
    setTargetDate(options?.date ?? getTodayDateString());
    setTargetSlot(options?.mealSlot ?? guessCurrentMealSlot());
    setTargetGroupId(options?.mealGroupId ?? null);
    setTargetGroupLabel(options?.mealGroupLabel ?? null);
  }, []);

  const openQuickAdd = useCallback(
    (options?: ActionTargetOptions) => {
      applyTarget(options);
      setQuickAddOpen(true);
    },
    [applyTarget],
  );

  const openBarcodeScanner = useCallback(
    (options?: ActionTargetOptions) => {
      if (options) applyTarget(options);
      setScannerOpen(true);
    },
    [applyTarget],
  );

  const openAiScanner = useCallback(
    (options?: ActionTargetOptions) => {
      if (options) applyTarget(options);
      setAiScannerOpen(true);
    },
    [applyTarget],
  );

  const openProductSearch = useCallback(
    (options?: ActionTargetOptions) => {
      applyTarget(options);
      setSearchOpen(true);
    },
    [applyTarget],
  );

  const openRecipeSearch = useCallback(
    (options?: ActionTargetOptions) => {
      if (options) applyTarget(options);
      setRecipeSearchOpen(true);
    },
    [applyTarget],
  );

  const openWeightCheckin = useCallback(
    (options?: ActionTargetOptions) => {
      if (options) applyTarget(options);
      setWeightCheckinOpen(true);
    },
    [applyTarget],
  );

  const openLogProduct = useCallback(
    (
      product: LocalProduct,
      options?: ActionTargetOptions & {
        loggedVia?: LoggedVia;
        initialAmountG?: number;
      },
    ) => {
      if (options?.date || options?.mealSlot) {
        applyTarget(options);
      }
      setLogVia(options?.loggedVia ?? "manual");
      setLogInitialAmountG(options?.initialAmountG);
      setLogProductTarget(product);
      setLogDialogOpen(true);
    },
    [applyTarget],
  );

  const openProductForm = useCallback((options?: ProductFormOptions) => {
    setEditingProduct(options?.product ?? null);
    setPrefillBarcode(options?.prefillBarcode ?? null);
    setOnProductSaved(() => options?.onSaved);
    setProductFormOpen(true);
  }, []);

  return (
    <QuickActionsContext.Provider
      value={{
        openQuickAdd,
        openBarcodeScanner,
        openAiScanner,
        openProductSearch,
        openRecipeSearch,
        openWeightCheckin,
        openLogProduct,
        openProductForm,
      }}
    >
      {children}

      <QuickAddSheet
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        mealSlot={targetSlot}
        onScanBarcode={() => openBarcodeScanner()}
        onAiScan={() => openAiScanner()}
        onLogProduct={() => openProductSearch()}
        onLogRecipe={() => openRecipeSearch()}
        onWeightCheckin={() => openWeightCheckin()}
        onCreateProduct={() =>
          openProductForm({
            onSaved: (created) => openLogProduct(created),
          })
        }
      />

      <BarcodeScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onProductReady={(product) =>
          openLogProduct(product, { loggedVia: "barcode" })
        }
        onCreateMissingBarcode={(ean) =>
          openProductForm({
            prefillBarcode: ean,
            onSaved: (created) =>
              openLogProduct(created, { loggedVia: "barcode" }),
          })
        }
      />

      <AiMealScannerDialog
        open={aiScannerOpen}
        onOpenChange={setAiScannerOpen}
        defaultDate={effectiveDate}
        defaultMealSlot={targetSlot}
      />

      <ProductSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        mealSlot={targetSlot}
        onSelectProduct={(product) =>
          openLogProduct(product, { loggedVia: "manual" })
        }
        onOpenScanner={() => openBarcodeScanner()}
        onCreateProduct={() =>
          openProductForm({
            onSaved: (created) =>
              openLogProduct(created, { loggedVia: "manual" }),
          })
        }
      />

      <RecipeSearchDialog
        open={recipeSearchOpen}
        onOpenChange={setRecipeSearchOpen}
        onSelectRecipe={(recipe) => setLogRecipeTarget(recipe)}
      />

      <LogRecipeDialog
        open={logRecipeTarget !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setLogRecipeTarget(null);
        }}
        recipe={logRecipeTarget}
        defaultDate={effectiveDate}
        defaultMealSlot={targetSlot}
      />

      <WeightCheckinDialog
        open={weightCheckinOpen}
        onOpenChange={setWeightCheckinOpen}
        defaultDate={effectiveDate}
      />

      <LogProductDialog
        open={logDialogOpen}
        onOpenChange={setLogDialogOpen}
        product={logProductTarget}
        defaultDate={effectiveDate}
        defaultMealSlot={targetSlot}
        loggedVia={logVia}
        initialAmountG={logInitialAmountG}
        mealGroupId={targetGroupId}
        mealGroupLabel={targetGroupLabel}
        onEditProduct={(product) =>
          openProductForm({
            product,
            onSaved: (updated) =>
              openLogProduct(updated, { loggedVia: logVia }),
          })
        }
      />

      <ProductFormDialog
        open={productFormOpen}
        onOpenChange={setProductFormOpen}
        product={editingProduct}
        prefillBarcode={prefillBarcode}
        onSaved={onProductSaved}
      />
    </QuickActionsContext.Provider>
  );
}

export function useQuickActions(): QuickActionsContextValue {
  return useContext(QuickActionsContext);
}
