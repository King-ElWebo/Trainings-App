import Dexie, { type Table } from "dexie";
import { getDeterministicDateRecordId } from "@/lib/date";
import type {
  CalorieMode,
  CategoryType,
  DayType,
  DayTypeTargets,
  LoggedVia,
  MacroTargets,
  MealSlot,
  Micros,
  PhotoPose,
  ProductSource,
  SetType,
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

export interface LocalProgressPhoto extends LocalSyncBase {
  date: string;
  pose: PhotoPose;
  blobPath: string;
  notes: string | null;
}

export interface LocalExercise extends LocalSyncBase {
  name: string;
  muscleGroup: string;
  equipment: string | null;
  isCompound: boolean;
  notes: string | null;
  externalId: string | null;
}

export interface LocalWorkoutTemplate extends LocalSyncBase {
  name: string;
  description: string | null;
  dayType: DayType;
  sortOrder: number;
}

export interface LocalWorkoutTemplateExercise extends LocalSyncBase {
  templateId: string;
  exerciseId: string;
  sortOrder: number;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSeconds: number;
  notes: string | null;
}

export interface LocalWorkout extends LocalSyncBase {
  date: string;
  templateId: string | null;
  name: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMinutes: number | null;
  totalVolumeKg: number | null;
  notes: string | null;
  externalId: string | null;
  externalSource: string | null;
}

export interface LocalWorkoutSet extends LocalSyncBase {
  workoutId: string;
  exerciseId: string;
  setIndex: number;
  setType: SetType;
  weightKg: number;
  reps: number;
  rpe: number | null;
  rir: number | null;
  isCompleted: boolean;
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
  | "dailyCheckins"
  | "progressPhotos"
  | "exercises"
  | "workoutTemplates"
  | "workoutTemplateExercises"
  | "workouts"
  | "workoutSets";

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
  progressPhotos: LocalProgressPhoto;
  exercises: LocalExercise;
  workoutTemplates: LocalWorkoutTemplate;
  workoutTemplateExercises: LocalWorkoutTemplateExercise;
  workouts: LocalWorkout;
  workoutSets: LocalWorkoutSet;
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

export const DEFAULT_DAY_TYPE_TARGETS: Required<
  Pick<DayTypeTargets, "rest" | "strength" | "cardio" | "match">
> = {
  rest: { kcal: 2100, proteinG: 180, carbsG: 180, fatG: 70 },
  strength: { kcal: 2500, proteinG: 185, carbsG: 280, fatG: 70 },
  cardio: { kcal: 2700, proteinG: 175, carbsG: 345, fatG: 65 },
  match: { kcal: 3000, proteinG: 175, carbsG: 420, fatG: 65 },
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

export { getDeterministicDateRecordId };

// ============================================================================
// Dexie-Datenbank-Definition (Version 3: Alle 16 Sync-Tabellen)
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
  progressPhotos!: Table<LocalProgressPhoto, string>;
  exercises!: Table<LocalExercise, string>;
  workoutTemplates!: Table<LocalWorkoutTemplate, string>;
  workoutTemplateExercises!: Table<LocalWorkoutTemplateExercise, string>;
  workouts!: Table<LocalWorkout, string>;
  workoutSets!: Table<LocalWorkoutSet, string>;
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

    this.version(3).stores({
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
      progressPhotos: "id, date, pose, updatedAt, deletedAt",
      exercises: "id, name, muscleGroup, updatedAt, deletedAt",
      workoutTemplates: "id, sortOrder, updatedAt, deletedAt",
      workoutTemplateExercises:
        "id, templateId, exerciseId, sortOrder, updatedAt, deletedAt",
      workouts: "id, date, templateId, updatedAt, deletedAt",
      workoutSets: "id, workoutId, exerciseId, setIndex, updatedAt, deletedAt",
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
    case "progressPhotos":
      return localDb.progressPhotos as unknown as Table<
        LocalRecordMap[T],
        string
      >;
    case "exercises":
      return localDb.exercises as unknown as Table<LocalRecordMap[T], string>;
    case "workoutTemplates":
      return localDb.workoutTemplates as unknown as Table<
        LocalRecordMap[T],
        string
      >;
    case "workoutTemplateExercises":
      return localDb.workoutTemplateExercises as unknown as Table<
        LocalRecordMap[T],
        string
      >;
    case "workouts":
      return localDb.workouts as unknown as Table<LocalRecordMap[T], string>;
    case "workoutSets":
      return localDb.workoutSets as unknown as Table<LocalRecordMap[T], string>;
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
 * in einer einzigen Dexie-Transaktion.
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
    dayTypeTargets: { ...DEFAULT_DAY_TYPE_TARGETS },
    activityBurnFactor: 0.75,
    plannedRestWeekdays: [],
    microTargets: { ...DEFAULT_MICRO_TARGETS },
  };

  await localDb.userSettings.put(fallback);
  return fallback;
}
