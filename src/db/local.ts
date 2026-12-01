import Dexie, { type Table } from "dexie";
import type {
  CalorieMode,
  CategoryType,
  DayType,
  DayTypeTargets,
  LoggedVia,
  MacroTargets,
  MealSlot,
  Micros,
  ProductSource,
} from "@/db/schema";

// ============================================================================
// Lokale Datentypen (ISO-Strings für Timestamps in IndexedDB)
// ============================================================================

export interface LocalSyncBase {
  id: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface LocalUserSettings extends LocalSyncBase {
  calorieMode: CalorieMode;
  fixedTargets: MacroTargets;
  dayTypeTargets: DayTypeTargets;
  activityBurnFactor: number;
  plannedRestWeekdays: number[];
  microTargets: Micros;
}

export interface LocalDailyState extends LocalSyncBase {
  date: string;
  dayType: DayType;
  isPlannedRestDay: boolean;
  targetKcalOverride: number | null;
  activeKcal: number | null;
  steps: number | null;
  sleepMinutes: number | null;
  restingHr: number | null;
  wearableSyncedAt: string | null;
}

export interface LocalCategory extends LocalSyncBase {
  name: string;
  type: CategoryType;
  color: string;
  sortOrder: number;
}

export interface LocalProduct extends LocalSyncBase {
  barcode: string | null;
  name: string;
  brand: string | null;
  categoryId: string | null;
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
  isFavorite: boolean;
}

export interface LocalRecipe extends LocalSyncBase {
  name: string;
  description: string | null;
  categoryId: string | null;
  servings: number;
  totalWeightG: number;
  instructions: string | null;
  isFavorite: boolean;
}

export interface LocalRecipeItem extends LocalSyncBase {
  recipeId: string;
  productId: string;
  amountG: number;
  sortOrder: number;
}

export interface LocalFoodLog extends LocalSyncBase {
  date: string;
  mealSlot: MealSlot;
  productId: string | null;
  recipeId: string | null;
  mealGroupId: string | null;
  mealGroupLabel: string | null;
  nameSnapshot: string;
  amountG: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  salt: number;
  micros: Micros;
  loggedVia: LoggedVia;
}

export interface LocalShoppingListItem extends LocalSyncBase {
  name: string;
  amount: number;
  unit: string;
  category: string | null;
  isChecked: boolean;
  productId: string | null;
  recipeId: string | null;
  notes: string | null;
}

export interface LocalBodyMetric extends LocalSyncBase {
  date: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  waistCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  notes: string | null;
}

export interface LocalDailyCheckin extends LocalSyncBase {
  date: string;
  energy: number | null;
  hunger: number | null;
  stress: number | null;
  soreness: number | null;
  digestion: number | null;
  mood: number | null;
  notes: string | null;
}

export type SyncTableName =
  | "userSettings"
  | "dailyState"
  | "categories"
  | "products"
  | "recipes"
  | "recipeItems"
  | "foodLogs"
  | "shoppingListItems"
  | "bodyMetrics"
  | "dailyCheckins";

export interface LocalRecordMap {
  userSettings: LocalUserSettings;
  dailyState: LocalDailyState;
  categories: LocalCategory;
  products: LocalProduct;
  recipes: LocalRecipe;
  recipeItems: LocalRecipeItem;
  foodLogs: LocalFoodLog;
  shoppingListItems: LocalShoppingListItem;
  bodyMetrics: LocalBodyMetric;
  dailyCheckins: LocalDailyCheckin;
}

export interface SyncQueueItem {
  queueId?: number;
  table: SyncTableName;
  recordId: string;
  createdAt: string;
}

export interface SyncMetaItem {
  key: string;
  value: string;
}

// Deterministische Singleton-UUID für Single-User-Settings (verhindert Multi-Device-Duplikate)
export const DEFAULT_USER_SETTINGS_ID = "00000000-0000-4000-8000-000000000001";

export const DEFAULT_MACRO_TARGETS: MacroTargets = {
  kcal: 2500,
  proteinG: 180,
  carbsG: 280,
  fatG: 70,
};

export const DEFAULT_MICRO_TARGETS: Required<Micros> = {
  magnesiumMg: 400,
  zincMg: 14,
  ironMg: 12,
  calciumMg: 1000,
  potassiumMg: 4000,
  vitaminDUg: 20,
  vitaminCMg: 110,
  vitaminB12Ug: 4,
  omega3G: 2,
};

/**
 * Erzeugt für tages-eindeutige Tabellen (`dailyState`, `dailyCheckins`) eine
 * deterministische UUID aus Typ-Präfix und `YYYY-MM-DD`, damit Offline-Geräte
 * niemals Unique-Date-Kollisionen erzeugen.
 */
export function getDeterministicDateRecordId(
  namespace: "dailyState" | "dailyCheckins",
  dateStr: string,
): string {
  const digits = dateStr.replace(/\D/g, "").padStart(8, "0").slice(0, 8);
  const tag = namespace === "dailyState" ? "8001" : "8002";
  return `00000000-0000-4000-${tag}-0000${digits}`;
}

// ============================================================================
// Dexie-Datenbank-Definition (Version 2: 10 Sync-Tabellen)
// ============================================================================

class FitLocalDatabase extends Dexie {
  userSettings!: Table<LocalUserSettings, string>;
  dailyState!: Table<LocalDailyState, string>;
  categories!: Table<LocalCategory, string>;
  products!: Table<LocalProduct, string>;
  recipes!: Table<LocalRecipe, string>;
  recipeItems!: Table<LocalRecipeItem, string>;
  foodLogs!: Table<LocalFoodLog, string>;
  shoppingListItems!: Table<LocalShoppingListItem, string>;
  bodyMetrics!: Table<LocalBodyMetric, string>;
  dailyCheckins!: Table<LocalDailyCheckin, string>;
  syncQueue!: Table<SyncQueueItem, number>;
  syncMeta!: Table<SyncMetaItem, string>;

  constructor() {
    super("fit_local_db");
    this.version(1).stores({
      userSettings: "id, updatedAt, deletedAt",
      dailyState: "id, date, updatedAt, deletedAt",
      categories: "id, type, sortOrder, updatedAt, deletedAt",
      products: "id, barcode, name, categoryId, isFavorite, updatedAt, deletedAt",
      foodLogs:
        "id, date, mealSlot, [date+mealSlot], productId, updatedAt, deletedAt",
      syncQueue: "++queueId, table, recordId, [table+recordId], createdAt",
      syncMeta: "key",
    });

    this.version(2).stores({
      userSettings: "id, updatedAt, deletedAt",
      dailyState: "id, date, updatedAt, deletedAt",
      categories: "id, type, sortOrder, updatedAt, deletedAt",
      products: "id, barcode, name, categoryId, isFavorite, updatedAt, deletedAt",
      recipes: "id, name, categoryId, isFavorite, updatedAt, deletedAt",
      recipeItems: "id, recipeId, productId, sortOrder, updatedAt, deletedAt",
      foodLogs:
        "id, date, mealSlot, [date+mealSlot], productId, recipeId, mealGroupId, updatedAt, deletedAt",
      shoppingListItems:
        "id, isChecked, productId, recipeId, updatedAt, deletedAt",
      bodyMetrics: "id, date, updatedAt, deletedAt",
      dailyCheckins: "id, date, updatedAt, deletedAt",
      syncQueue: "++queueId, table, recordId, [table+recordId], createdAt",
      syncMeta: "key",
    });
  }
}

export const localDb = new FitLocalDatabase();

// ============================================================================
// Sync-Trigger-Callback (wird von sync-engine.ts registriert)
// ============================================================================

let onLocalMutationCallback: (() => void) | null = null;

export function registerMutationSyncTrigger(callback: () => void): void {
  onLocalMutationCallback = callback;
}

function notifyLocalMutation(): void {
  if (onLocalMutationCallback) {
    onLocalMutationCallback();
  }
}

// ============================================================================
// Tabellen-Accessor (streng typisiert ohne `any`)
// ============================================================================

export function getLocalTable<T extends SyncTableName>(
  table: T,
): Table<LocalRecordMap[T], string> {
  switch (table) {
    case "userSettings":
      return localDb.userSettings as unknown as Table<LocalRecordMap[T], string>;
    case "dailyState":
      return localDb.dailyState as unknown as Table<LocalRecordMap[T], string>;
    case "categories":
      return localDb.categories as unknown as Table<LocalRecordMap[T], string>;
    case "products":
      return localDb.products as unknown as Table<LocalRecordMap[T], string>;
    case "recipes":
      return localDb.recipes as unknown as Table<LocalRecordMap[T], string>;
    case "recipeItems":
      return localDb.recipeItems as unknown as Table<LocalRecordMap[T], string>;
    case "foodLogs":
      return localDb.foodLogs as unknown as Table<LocalRecordMap[T], string>;
    case "shoppingListItems":
      return localDb.shoppingListItems as unknown as Table<
        LocalRecordMap[T],
        string
      >;
    case "bodyMetrics":
      return localDb.bodyMetrics as unknown as Table<LocalRecordMap[T], string>;
    case "dailyCheckins":
      return localDb.dailyCheckins as unknown as Table<
        LocalRecordMap[T],
        string
      >;
  }
}

// ============================================================================
// Atomare CRUD-Helper mit Outbox-Queue
// ============================================================================

export type UpsertInput<T extends SyncTableName> = Omit<
  LocalRecordMap[T],
  "id" | "updatedAt" | "deletedAt"
> & {
  id?: string;
  deletedAt?: string | null;
};

/**
 * Speichert einen Datensatz lokal in einer atomaren Dexie-Transaktion,
 * legt einen deduplizierten Eintrag in `syncQueue` an und stößt den Background-Sync an.
 */
export async function upsertLocalRecord<T extends SyncTableName>(
  table: T,
  input: UpsertInput<T>,
): Promise<LocalRecordMap[T]> {
  const [saved] = await upsertLocalRecordsBatch(table, [input]);
  return saved;
}

/**
 * Atomarer Batch-Upsert mehrerer Datensätze einer Tabelle inkl. Outbox-Queue
 * in einer einzigen Dexie-Transaktion (z. B. Rezept-Logging oder Einkaufsliste).
 */
export async function upsertLocalRecordsBatch<T extends SyncTableName>(
  table: T,
  inputs: UpsertInput<T>[],
): Promise<LocalRecordMap[T][]> {
  if (inputs.length === 0) return [];

  const tableRef = getLocalTable(table);
  const now = new Date().toISOString();

  const records = inputs.map((input) => ({
    ...input,
    id: input.id ?? crypto.randomUUID(),
    updatedAt: now,
    deletedAt: input.deletedAt ?? null,
  })) as LocalRecordMap[T][];

  await localDb.transaction("rw", tableRef, localDb.syncQueue, async () => {
    await tableRef.bulkPut(records);
    for (const record of records) {
      await localDb.syncQueue
        .where("[table+recordId]")
        .equals([table, record.id])
        .delete();
    }
    await localDb.syncQueue.bulkAdd(
      records.map((record) => ({
        table,
        recordId: record.id,
        createdAt: now,
      })),
    );
  });

  notifyLocalMutation();
  return records;
}

/**
 * Markiert einen Datensatz per Soft-Delete (`deletedAt`) als gelöscht
 * und stellt sicher, dass die Löschung in die `syncQueue` wandert.
 */
export async function softDeleteLocalRecord<T extends SyncTableName>(
  table: T,
  id: string,
): Promise<void> {
  await softDeleteLocalRecordsBatch(table, [id]);
}

/**
 * Atomarer Soft-Delete für mehrere IDs einer Tabelle in einer Transaktion.
 */
export async function softDeleteLocalRecordsBatch<T extends SyncTableName>(
  table: T,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;

  const tableRef = getLocalTable(table);
  const now = new Date().toISOString();

  await localDb.transaction("rw", tableRef, localDb.syncQueue, async () => {
    const existingList = await tableRef.bulkGet(ids);
    const updatedList: LocalRecordMap[T][] = [];

    for (const existing of existingList) {
      if (!existing) continue;
      updatedList.push({
        ...existing,
        updatedAt: now,
        deletedAt: now,
      });
    }

    if (updatedList.length === 0) return;

    await tableRef.bulkPut(updatedList);
    for (const item of updatedList) {
      await localDb.syncQueue
        .where("[table+recordId]")
        .equals([table, item.id])
        .delete();
    }
    await localDb.syncQueue.bulkAdd(
      updatedList.map((item) => ({
        table,
        recordId: item.id,
        createdAt: now,
      })),
    );
  });

  notifyLocalMutation();
}

/**
 * Initialisiert deterministische Default-UserSettings lokal, falls noch kein aktiver
 * Settings-Datensatz existiert. Nutzt einen Epochen-Timestamp (1970), damit bestehende
 * Server-Settings beim ersten Pull Vorrang behalten.
 */
export async function ensureDefaultUserSettings(): Promise<LocalUserSettings> {
  const existing = await localDb.userSettings
    .filter((row) => row.deletedAt === null)
    .first();

  if (existing) {
    return existing;
  }

  const fallback: LocalUserSettings = {
    id: DEFAULT_USER_SETTINGS_ID,
    updatedAt: "1970-01-01T00:00:00.000Z",
    deletedAt: null,
    calorieMode: "fixed",
    fixedTargets: { ...DEFAULT_MACRO_TARGETS },
    dayTypeTargets: {},
    activityBurnFactor: 0.75,
    plannedRestWeekdays: [],
    microTargets: { ...DEFAULT_MICRO_TARGETS },
  };

  await localDb.userSettings.put(fallback);
  return fallback;
}
