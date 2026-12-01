"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ensureDefaultUserSettings,
  localDb,
  registerMutationSyncTrigger,
} from "@/db/local";
import {
  getSyncSnapshot,
  initializeSyncMetadata,
  runSync,
  scheduleDebouncedSync,
  subscribeSyncState,
  type SyncSnapshot,
} from "@/lib/sync-engine";

interface SyncContextValue extends SyncSnapshot {
  pendingCount: number;
  triggerSync: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue>({
  status: "idle",
  lastSyncedAt: null,
  lastError: null,
  pendingCount: 0,
  triggerSync: async () => {},
});

export function SyncProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<SyncSnapshot>(() =>
    getSyncSnapshot(),
  );

  const pendingCount = useLiveQuery(
    () => localDb.syncQueue.count(),
    [],
    0,
  );

  const triggerSync = useCallback(async () => {
    await runSync();
  }, []);

  useEffect(() => {
    registerMutationSyncTrigger(scheduleDebouncedSync);

    const unsubscribe = subscribeSyncState((next) => {
      setSnapshot(next);
    });

    void (async () => {
      await ensureDefaultUserSettings();
      await initializeSyncMetadata();
      await runSync();
    })();

    const handleOnline = () => {
      void runSync();
    };

    const handleOffline = () => {
      void initializeSyncMetadata();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void runSync();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      unsubscribe();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return (
    <SyncContext.Provider
      value={{
        ...snapshot,
        pendingCount,
        triggerSync,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync(): SyncContextValue {
  return useContext(SyncContext);
}
