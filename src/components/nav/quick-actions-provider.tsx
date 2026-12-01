"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell, Play } from "lucide-react";
import { toast } from "sonner";
import { WeightCheckinDialog } from "@/components/checkin/weight-checkin-dialog";
import { QuickAddSheet } from "@/components/nav/quick-add-sheet";
import { AiMealScannerDialog } from "@/components/nutrition/ai-meal-scanner-dialog";
import { BarcodeScannerDialog } from "@/components/nutrition/barcode-scanner";
import { LogProductDialog } from "@/components/nutrition/log-product-dialog";
import { LogRecipeDialog } from "@/components/nutrition/log-recipe-dialog";
import { ProductFormDialog } from "@/components/nutrition/product-form-dialog";
import { ProductSearchDialog } from "@/components/nutrition/product-search-dialog";
import { RecipeSearchDialog } from "@/components/nutrition/recipe-search-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  localDb,
  type LocalProduct,
  type LocalRecipe,
  type LocalWorkoutTemplate,
} from "@/db/local";
import type { LoggedVia, MealSlot } from "@/db/schema";
import { getTodayDateString } from "@/lib/date";
import { useTodayDate } from "@/lib/use-today";
import { startStrengthWorkoutInDexie } from "@/lib/workout-actions";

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
  openStartWorkout: () => void;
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
  openStartWorkout: () => {},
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

function StartWorkoutLauncherDialog({
  open,
  onOpenChange,
  date,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
}) {
  const router = useRouter();
  const activeWorkout = useLiveQuery(
    () =>
      localDb.workouts
        .filter((w) => w.deletedAt === null && w.endedAt === null)
        .first(),
    [],
  );

  const templates = useLiveQuery(
    () =>
      localDb.workoutTemplates
        .filter((t) => t.deletedAt === null)
        .sortBy("sortOrder"),
    [],
    [],
  );

  async function launch(template?: LocalWorkoutTemplate | null) {
    await startStrengthWorkoutInDexie({ template, date });
    onOpenChange(false);
    toast.success(
      template ? `"${template.name}" gestartet` : "Workout gestartet",
    );
    router.push("/training");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Dumbbell className="size-5 text-emerald-400" />
            Workout starten
          </DialogTitle>
          <DialogDescription>
            Direkt in den Gym-Mode wechseln.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {activeWorkout ? (
            <Button
              type="button"
              className="w-full bg-emerald-500 font-semibold text-emerald-950 hover:bg-emerald-400"
              onClick={() => {
                onOpenChange(false);
                router.push("/training");
              }}
            >
              <Play className="mr-1.5 size-4 fill-current" />
              Laufendes Workout fortsetzen ({activeWorkout.name})
            </Button>
          ) : (
            <>
              <Button
                type="button"
                className="w-full bg-emerald-500 font-semibold text-emerald-950 hover:bg-emerald-400"
                onClick={() => void launch(null)}
              >
                <Play className="mr-1.5 size-4 fill-current" />
                Leeres Kraft-Workout starten
              </Button>

              {templates.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase">
                    Trainingspläne
                  </p>
                  <div className="space-y-1.5">
                    {templates.map((tpl) => (
                      <Button
                        key={tpl.id}
                        type="button"
                        variant="secondary"
                        className="w-full justify-between"
                        onClick={() => void launch(tpl)}
                      >
                        <span>{tpl.name}</span>
                        <Play className="size-3.5 fill-current text-emerald-400" />
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  onOpenChange(false);
                  router.push("/training");
                }}
              >
                Zur Trainings-Übersicht / Ausdauer
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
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
  const [startWorkoutOpen, setStartWorkoutOpen] = useState(false);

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

  const openStartWorkout = useCallback(() => {
    setStartWorkoutOpen(true);
  }, []);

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
        openStartWorkout,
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
        onStartWorkout={() => openStartWorkout()}
        onCreateProduct={() =>
          openProductForm({
            onSaved: (created) => openLogProduct(created),
          })
        }
      />

      <StartWorkoutLauncherDialog
        open={startWorkoutOpen}
        onOpenChange={setStartWorkoutOpen}
        date={effectiveDate}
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
