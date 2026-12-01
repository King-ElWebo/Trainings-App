"use client";

import { Cloud, CloudOff, Loader2, AlertCircle } from "lucide-react";
import { useSync } from "@/components/providers/sync-provider";
import { cn } from "@/lib/utils";

export function SyncStatusBadge({ compact = false }: { compact?: boolean }) {
  const { status, pendingCount, triggerSync } = useSync();

  const label = (() => {
    if (status === "syncing") return "Synct…";
    if (status === "offline") {
      return pendingCount > 0 ? `Offline (${pendingCount})` : "Offline";
    }
    if (status === "error") {
      return pendingCount > 0 ? `Fehler (${pendingCount})` : "Sync-Fehler";
    }
    if (pendingCount > 0) return `Ausstehend (${pendingCount})`;
    return "Synchronisiert";
  })();

  const colorClasses = (() => {
    if (status === "syncing") {
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";
    }
    if (status === "offline") {
      return "border-zinc-500/30 bg-zinc-500/15 text-zinc-300";
    }
    if (status === "error") {
      return "border-destructive/40 bg-destructive/15 text-red-300";
    }
    if (pendingCount > 0) {
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";
    }
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  })();

  const Icon = (() => {
    if (status === "syncing") return Loader2;
    if (status === "offline") return CloudOff;
    if (status === "error") return AlertCircle;
    return Cloud;
  })();

  return (
    <button
      type="button"
      onClick={() => void triggerSync()}
      title="Jetzt synchronisieren"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:opacity-90 active:scale-95",
        colorClasses,
      )}
    >
      <Icon
        className={cn("size-3.5 shrink-0", status === "syncing" && "animate-spin")}
      />
      {!compact && <span>{label}</span>}
    </button>
  );
}
