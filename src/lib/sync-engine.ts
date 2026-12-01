import {
  getLocalTable,
  localDb,
  type LocalBodyMetric,
  type LocalCategory,
  type LocalDailyCheckin,
  type LocalDailyState,
  type LocalExercise,
  type LocalFoodLog,
  type LocalProduct,
  type LocalProgressPhoto,
  type LocalRecipe,
  type LocalRecipeItem,
  type LocalRecordMap,
  type LocalShoppingListItem,
  type LocalUserSettings,
  type LocalWorkout,
  type LocalWorkoutSet,
  type LocalWorkoutTemplate,
  type LocalWorkoutTemplateExercise,
  type SyncQueueItem,
  type SyncTableName,
} from "@/db/local";

export type SyncStatus = "idle" | "syncing" | "offline" | "error";

export interface SyncSnapshot {
  status: SyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface OutboxMutation<T extends SyncTableName = SyncTableName> {
  table: T;
  record: LocalRecordMap[T];
}

interface SyncApiResponse {
  ok: boolean;
  serverTime: string;
  changes: {
    userSettings: LocalUserSettings[];
    dailyState: LocalDailyState[];
    categories: LocalCategory[];
    products: LocalProduct[];
    recipes: LocalRecipe[];
    recipeItems: LocalRecipeItem[];
    foodLogs: LocalFoodLog[];
    shoppingListItems: LocalShoppingListItem[];
    bodyMetrics: LocalBodyMetric[];
    dailyCheckins: LocalDailyCheckin[];
    progressPhotos: LocalProgressPhoto[];
    exercises: LocalExercise[];
    workoutTemplates: LocalWorkoutTemplate[];
    workoutTemplateExercises: LocalWorkoutTemplateExercise[];
    workouts: LocalWorkout[];
    workoutSets: LocalWorkoutSet[];
  };
  error?: string;
}

const LAST_PULLED_AT_KEY = "lastPulledAt";
const LAST_SYNCED_AT_KEY = "lastSyncedAt";
const DEBOUNCE_MS = 1500;

let state: SyncSnapshot = {
  status: "idle",
  lastSyncedAt: null,
  lastError: null,
};

const listeners = new Set<(snapshot: SyncSnapshot) => void>();
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let inFlightSync: Promise<void> | null = null;
let queuedFollowUp = false;

function emitState(partial: Partial<SyncSnapshot>): void {
  state = { ...state, ...partial };
  for (const listener of listeners) {
    listener(state);
  }
}

export function subscribeSyncState(
  listener: (snapshot: SyncSnapshot) => void,
): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

export function getSyncSnapshot(): SyncSnapshot {
  return state;
}

export function scheduleDebouncedSync(): void {
  if (typeof window === "undefined") return;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runSync();
  }, DEBOUNCE_MS);
}

export async function initializeSyncMetadata(): Promise<void> {
  const meta = await localDb.syncMeta.get(LAST_SYNCED_AT_KEY);
  if (meta?.value) {
    emitState({ lastSyncedAt: meta.value });
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    emitState({ status: "offline" });
  }
}

async function buildOutboxMutations(queueItems: SyncQueueItem[]): Promise<{
  mutations: OutboxMutation[];
  handledItems: SyncQueueItem[];
}> {
  const mutations: OutboxMutation[] = [];
  const handledItems: SyncQueueItem[] = [];

  for (const item of queueItems) {
    const tableRef = getLocalTable(item.table);
    const record = await tableRef.get(item.recordId);
    handledItems.push(item);
    if (record) {
      mutations.push({
        table: item.table,
        record,
      });
    }
  }

  return { mutations, handledItems };
}

async function mergePulledChanges(
  changes: SyncApiResponse["changes"],
  pendingKeySet: Set<string>,
): Promise<void> {
  const applyTableChanges = async <T extends SyncTableName>(
    table: T,
    records: LocalRecordMap[T][] | undefined,
  ) => {
    if (!records || records.length === 0) return;
    const tableRef = getLocalTable(table);
    for (const serverRecord of records) {
      const key = `${table}:${serverRecord.id}`;
      if (!pendingKeySet.has(key)) {
        await tableRef.put(serverRecord);
        continue;
      }

      const localRecord = await tableRef.get(serverRecord.id);
      if (!localRecord || serverRecord.updatedAt > localRecord.updatedAt) {
        await tableRef.put(serverRecord);
      }
    }
  };

  await applyTableChanges("userSettings", changes.userSettings);
  await applyTableChanges("dailyState", changes.dailyState);
  await applyTableChanges("categories", changes.categories);
  await applyTableChanges("products", changes.products);
  await applyTableChanges("recipes", changes.recipes);
  await applyTableChanges("recipeItems", changes.recipeItems);
  await applyTableChanges("foodLogs", changes.foodLogs);
  await applyTableChanges("shoppingListItems", changes.shoppingListItems);
  await applyTableChanges("bodyMetrics", changes.bodyMetrics);
  await applyTableChanges("dailyCheckins", changes.dailyCheckins);
  await applyTableChanges("progressPhotos", changes.progressPhotos);
  await applyTableChanges("exercises", changes.exercises);
  await applyTableChanges("workoutTemplates", changes.workoutTemplates);
  await applyTableChanges(
    "workoutTemplateExercises",
    changes.workoutTemplateExercises,
  );
  await applyTableChanges("workouts", changes.workouts);
  await applyTableChanges("workoutSets", changes.workoutSets);
}

async function executeSyncPass(): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    emitState({ status: "offline", lastError: null });
    return;
  }

  emitState({ status: "syncing", lastError: null });

  try {
    const queueItems = await localDb.syncQueue.orderBy("queueId").toArray();
    const { mutations, handledItems } = await buildOutboxMutations(queueItems);
    const lastPulledMeta = await localDb.syncMeta.get(LAST_PULLED_AT_KEY);

    const response = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lastPulledAt: lastPulledMeta?.value ?? null,
        mutations,
      }),
    });

    if (response.status === 401) {
      emitState({
        status: "error",
        lastError: "Sitzung abgelaufen – bitte neu anmelden.",
      });
      return;
    }

    const payload = (await response.json()) as SyncApiResponse;

    if (!response.ok || !payload.ok) {
      throw new Error(
        payload.error ?? `Sync fehlgeschlagen (${response.status})`,
      );
    }

    await localDb.transaction(
      "rw",
      [
        localDb.userSettings,
        localDb.dailyState,
        localDb.categories,
        localDb.products,
        localDb.recipes,
        localDb.recipeItems,
        localDb.foodLogs,
        localDb.shoppingListItems,
        localDb.bodyMetrics,
        localDb.dailyCheckins,
        localDb.progressPhotos,
        localDb.exercises,
        localDb.workoutTemplates,
        localDb.workoutTemplateExercises,
        localDb.workouts,
        localDb.workoutSets,
        localDb.syncQueue,
        localDb.syncMeta,
      ],
      async () => {
        for (const item of handledItems) {
          if (item.queueId === undefined) continue;
          const current = await localDb.syncQueue.get(item.queueId);
          if (current && current.createdAt === item.createdAt) {
            await localDb.syncQueue.delete(item.queueId);
          }
        }

        const remainingQueue = await localDb.syncQueue.toArray();
        const pendingKeySet = new Set(
          remainingQueue.map((q) => `${q.table}:${q.recordId}`),
        );

        await mergePulledChanges(payload.changes, pendingKeySet);

        await localDb.syncMeta.put({
          key: LAST_PULLED_AT_KEY,
          value: payload.serverTime,
        });
        await localDb.syncMeta.put({
          key: LAST_SYNCED_AT_KEY,
          value: payload.serverTime,
        });
      },
    );

    emitState({
      status: "idle",
      lastSyncedAt: payload.serverTime,
      lastError: null,
    });
  } catch (error) {
    const isOffline =
      typeof navigator !== "undefined" && !navigator.onLine;
    const message =
      error instanceof Error ? error.message : "Sync fehlgeschlagen";
    emitState({
      status: isOffline ? "offline" : "error",
      lastError: isOffline ? null : message,
    });
  }
}

export async function runSync(): Promise<void> {
  if (inFlightSync) {
    queuedFollowUp = true;
    return inFlightSync;
  }

  inFlightSync = (async () => {
    try {
      await executeSyncPass();
      if (queuedFollowUp) {
        queuedFollowUp = false;
        await executeSyncPass();
      }
    } finally {
      inFlightSync = null;
      queuedFollowUp = false;
    }
  })();

  return inFlightSync;
}
