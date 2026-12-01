"use client";

import { useSyncExternalStore } from "react";
import { getTodayDateString } from "@/lib/date";

const emptySubscribe = () => () => {};

/**
 * Liefert das lokale Tagesdatum (`YYYY-MM-DD`) auf dem Client ohne Prerender-Fehler
 * (`cacheComponents`) und ohne synchrones `setState` in `useEffect`.
 */
export function useTodayDate(): string {
  return useSyncExternalStore(
    emptySubscribe,
    () => getTodayDateString(),
    () => "",
  );
}
