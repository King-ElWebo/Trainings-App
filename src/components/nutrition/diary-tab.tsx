"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ChevronDown,
  ChevronRight,
  Layers,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useQuickActions } from "@/components/nav/quick-actions-provider";
import { EditFoodLogDialog } from "@/components/nutrition/edit-food-log-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  localDb,
  softDeleteLocalRecordsBatch,
  type LocalFoodLog,
} from "@/db/local";
import type { MealSlot } from "@/db/schema";
import { MEAL_SLOTS, sumFoodLogs } from "@/lib/nutrition";

interface DiaryTabProps {
  date: string;
}

type SlotRenderEntry =
  | { kind: "single"; log: LocalFoodLog }
  | {
      kind: "group";
      groupId: string;
      label: string;
      logs: LocalFoodLog[];
    };

function buildSlotRenderEntries(slotLogs: LocalFoodLog[]): SlotRenderEntry[] {
  const entries: SlotRenderEntry[] = [];
  const seenGroups = new Map<string, LocalFoodLog[]>();

  for (const log of slotLogs) {
    if (!log.mealGroupId) {
      entries.push({ kind: "single", log });
      continue;
    }

    const existing = seenGroups.get(log.mealGroupId);
    if (existing) {
      existing.push(log);
    } else {
      const groupLogs = [log];
      seenGroups.set(log.mealGroupId, groupLogs);
      entries.push({
        kind: "group",
        groupId: log.mealGroupId,
        label: log.mealGroupLabel ?? "Mahlzeit",
        logs: groupLogs,
      });
    }
  }

  return entries;
}

export function DiaryTab({ date }: DiaryTabProps) {
  const { openProductSearch } = useQuickActions();
  const [editingLog, setEditingLog] = useState<LocalFoodLog | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    () => new Set(),
  );

  const logs = useLiveQuery(
    () =>
      date
        ? localDb.foodLogs
            .where("date")
            .equals(date)
            .filter((log) => log.deletedAt === null)
            .toArray()
        : Promise.resolve([] as LocalFoodLog[]),
    [date],
    [],
  );

  const logsBySlot = useMemo(() => {
    const map = new Map<MealSlot, LocalFoodLog[]>();
    for (const slot of MEAL_SLOTS) {
      map.set(slot.id, []);
    }
    for (const log of logs) {
      const bucket = map.get(log.mealSlot);
      if (bucket) {
        bucket.push(log);
      } else {
        map.set(log.mealSlot, [log]);
      }
    }
    return map;
  }, [logs]);

  function toggleGroup(groupId: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  async function handleDeleteMealGroup(label: string, groupLogs: LocalFoodLog[]) {
    await softDeleteLocalRecordsBatch(
      "foodLogs",
      groupLogs.map((l) => l.id),
    );
    toast.success(`"${label}" komplett gelöscht`);
  }

  return (
    <div className="space-y-3">
      {MEAL_SLOTS.map((slot) => {
        const slotLogs = logsBySlot.get(slot.id) ?? [];
        const totals = sumFoodLogs(slotLogs);
        const entries = buildSlotRenderEntries(slotLogs);

        return (
          <Card key={slot.id} className="border-border/70 bg-card/70">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 px-4 py-3">
              <div>
                <CardTitle className="text-sm font-semibold">
                  {slot.label}
                </CardTitle>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {slotLogs.length === 0
                    ? "Keine Einträge"
                    : `${totals.kcal} kcal · P ${totals.protein}g · KH ${totals.carbs}g · F ${totals.fat}g`}
                </p>
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="secondary"
                onClick={() => openProductSearch({ date, mealSlot: slot.id })}
                aria-label={`Zu ${slot.label} hinzufügen`}
              >
                <Plus className="size-4" />
              </Button>
            </CardHeader>

            {entries.length > 0 && (
              <CardContent className="space-y-2 px-4 pt-0 pb-3">
                {entries.map((entry) => {
                  if (entry.kind === "single") {
                    const log = entry.log;
                    return (
                      <button
                        key={log.id}
                        type="button"
                        onClick={() => setEditingLog(log)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-border/40 bg-background/40 px-3 py-2 text-left transition-colors hover:bg-muted/40"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {log.nameSnapshot}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {log.amountG} g · P {log.protein}g · KH {log.carbs}g ·
                            F {log.fat}g
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {Math.round(log.kcal)} kcal
                        </span>
                      </button>
                    );
                  }

                  const isExpanded = expandedGroups.has(entry.groupId);
                  const groupTotals = sumFoodLogs(entry.logs);

                  return (
                    <div
                      key={entry.groupId}
                      className="overflow-hidden rounded-xl border border-emerald-500/25 bg-emerald-500/5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroup(entry.groupId)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-emerald-500/10"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="size-4 shrink-0 text-emerald-400" />
                          ) : (
                            <ChevronRight className="size-4 shrink-0 text-emerald-400" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <Layers className="size-3.5 shrink-0 text-emerald-400" />
                              <p className="truncate text-sm font-semibold">
                                {entry.label}
                              </p>
                              <Badge
                                variant="secondary"
                                className="shrink-0 text-[10px]"
                              >
                                {entry.logs.length} Zutaten
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              P {groupTotals.protein}g · KH {groupTotals.carbs}g ·
                              F {groupTotals.fat}g
                            </p>
                          </div>
                        </div>

                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {groupTotals.kcal} kcal
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-emerald-500/20 bg-background/50 px-3 py-2">
                          <div className="divide-y divide-border/40">
                            {entry.logs.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setEditingLog(item)}
                                className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-muted/30"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-medium">
                                    {item.nameSnapshot}
                                  </p>
                                  <p className="text-[11px] text-muted-foreground tabular-nums">
                                    {item.amountG} g · P {item.protein}g · KH{" "}
                                    {item.carbs}g · F {item.fat}g
                                  </p>
                                </div>
                                <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                                  {Math.round(item.kcal)} kcal
                                </span>
                              </button>
                            ))}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                              onClick={() =>
                                void handleDeleteMealGroup(
                                  entry.label,
                                  entry.logs,
                                )
                              }
                            >
                              <Trash2 className="mr-1 size-3.5" />
                              Ganze Mahlzeit löschen
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="h-7 px-2.5 text-xs"
                              onClick={() =>
                                openProductSearch({
                                  date,
                                  mealSlot: slot.id,
                                  mealGroupId: entry.groupId,
                                  mealGroupLabel: entry.label,
                                })
                              }
                            >
                              <Plus className="mr-1 size-3.5" />
                              Zutat ergänzen
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            )}
          </Card>
        );
      })}

      <EditFoodLogDialog
        open={editingLog !== null}
        onOpenChange={(open) => {
          if (!open) setEditingLog(null);
        }}
        log={editingLog}
      />
    </div>
  );
}
