"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowDown,
  ArrowUp,
  ClipboardList,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  localDb,
  softDeleteLocalRecord,
  softDeleteLocalRecordsBatch,
  upsertLocalRecord,
  upsertLocalRecordsBatch,
  type LocalExercise,
  type LocalWorkoutTemplate,
  type LocalWorkoutTemplateExercise,
} from "@/db/local";
import {
  getDayTypeLabel,
  normalizeDayType,
  PRIMARY_DAY_TYPES,
  type PrimaryDayType,
} from "@/lib/calorie-targets";

interface DraftTemplateExercise {
  existingId?: string;
  exerciseId: string;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSeconds: number;
}

function TemplateFormBody({
  template,
  existingItems,
  sortOrderDefault,
  onClose,
}: {
  template?: LocalWorkoutTemplate | null;
  existingItems: LocalWorkoutTemplateExercise[];
  sortOrderDefault: number;
  onClose: () => void;
}) {
  const exercises = useLiveQuery(
    () => localDb.exercises.filter((e) => e.deletedAt === null).toArray(),
    [],
    [],
  );

  const exerciseMap = useMemo(() => {
    const map = new Map<string, LocalExercise>();
    for (const ex of exercises) map.set(ex.id, ex);
    return map;
  }, [exercises]);

  const [name, setName] = useState(template?.name ?? "");
  const [dayType, setDayType] = useState<PrimaryDayType>(
    normalizeDayType(template?.dayType ?? "strength"),
  );
  const [description, setDescription] = useState(template?.description ?? "");
  const [items, setItems] = useState<DraftTemplateExercise[]>(() =>
    [...existingItems]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        existingId: item.id,
        exerciseId: item.exerciseId,
        targetSets: item.targetSets,
        targetRepsMin: item.targetRepsMin,
        targetRepsMax: item.targetRepsMax,
        restSeconds: item.restSeconds,
      })),
  );
  const [exQuery, setExQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const searchResults = useMemo(() => {
    const q = exQuery.trim().toLowerCase();
    return exercises
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, "de"))
      .slice(0, 20);
  }, [exercises, exQuery]);

  function addExercise(ex: LocalExercise) {
    setItems((prev) => [
      ...prev,
      {
        exerciseId: ex.id,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
        restSeconds: 120,
      },
    ]);
    setExQuery("");
  }

  function moveItem(idx: number, delta: -1 | 1) {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error("Bitte einen Plan-Namen eingeben.");
      return;
    }
    if (items.length === 0) {
      toast.error("Bitte mindestens eine Übung hinzufügen.");
      return;
    }

    setSaving(true);
    try {
      const templateId = template?.id ?? crypto.randomUUID();
      await upsertLocalRecord("workoutTemplates", {
        id: templateId,
        name: cleanName,
        description: description.trim() || null,
        dayType,
        sortOrder: template?.sortOrder ?? sortOrderDefault,
      });

      const keptIds = new Set(
        items
          .map((i) => i.existingId)
          .filter((id): id is string => Boolean(id)),
      );
      const removedIds = existingItems
        .filter((i) => !keptIds.has(i.id))
        .map((i) => i.id);

      if (removedIds.length > 0) {
        await softDeleteLocalRecordsBatch("workoutTemplateExercises", removedIds);
      }

      await upsertLocalRecordsBatch(
        "workoutTemplateExercises",
        items.map((item, idx) => ({
          id: item.existingId,
          templateId,
          exerciseId: item.exerciseId,
          sortOrder: idx,
          targetSets: Math.max(1, item.targetSets),
          targetRepsMin: Math.max(1, item.targetRepsMin),
          targetRepsMax: Math.max(item.targetRepsMin, item.targetRepsMax),
          restSeconds: Math.max(0, item.restSeconds),
          notes: null,
        })),
      );

      toast.success(template ? "Plan aktualisiert" : "Plan gespeichert");
      onClose();
    } catch {
      toast.error("Plan konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tpl-name">Plan-Name *</Label>
          <Input
            id="tpl-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="z. B. Upper A, Lower B, Push"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label>Tagestyp</Label>
          <Select
            value={dayType}
            onValueChange={(val) => {
              if (val) setDayType(val as PrimaryDayType);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIMARY_DAY_TYPES.map((dt) => (
                <SelectItem key={dt.id} value={dt.id}>
                  {dt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tpl-desc">Beschreibung (optional)</Label>
        <Input
          id="tpl-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="z. B. Fokus Oberkörper Kraft & Progression"
        />
      </div>

      <div className="space-y-2 rounded-xl border border-border/70 bg-muted/15 p-3">
        <Label className="text-xs font-medium text-muted-foreground uppercase">
          Übungen hinzufügen
        </Label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={exQuery}
            onChange={(e) => setExQuery(e.target.value)}
            placeholder="Übung aus Bibliothek suchen…"
            className="pl-9"
          />
        </div>

        {(exQuery.trim().length > 0 || items.length === 0) && (
          <ScrollArea className="h-36 rounded-lg border border-border/60 bg-background/60">
            {searchResults.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                Keine Übungen gefunden (im Übungen-Tab anlegen oder Standard-Übungen laden).
              </p>
            ) : (
              <div className="divide-y divide-border/40">
                {searchResults.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => addExercise(ex)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-muted/50"
                  >
                    <div>
                      <p className="font-medium">{ex.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {ex.muscleGroup}
                      </p>
                    </div>
                    <Plus className="size-4 text-emerald-400" />
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        )}

        {items.length > 0 && (
          <div className="space-y-2 pt-1">
            {items.map((item, idx) => {
              const ex = exerciseMap.get(item.exerciseId);
              return (
                <div
                  key={`${item.exerciseId}-${idx}`}
                  className="space-y-2 rounded-lg border border-border/60 bg-card/80 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold">
                      {idx + 1}. {ex?.name ?? "Übung"}
                    </p>
                    <div className="flex items-center">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={idx === items.length - 1}
                        onClick={() => moveItem(idx, 1)}
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() =>
                          setItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    <div>
                      <span className="text-[10px] text-muted-foreground">
                        Sätze
                      </span>
                      <Input
                        type="number"
                        min="1"
                        value={item.targetSets}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    targetSets: Math.max(
                                      1,
                                      Number(e.target.value) || 1,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                        className="h-7 px-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground">
                        Min Reps
                      </span>
                      <Input
                        type="number"
                        min="1"
                        value={item.targetRepsMin}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    targetRepsMin: Math.max(
                                      1,
                                      Number(e.target.value) || 1,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                        className="h-7 px-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground">
                        Max Reps
                      </span>
                      <Input
                        type="number"
                        min="1"
                        value={item.targetRepsMax}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    targetRepsMax: Math.max(
                                      1,
                                      Number(e.target.value) || 1,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                        className="h-7 px-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground">
                        Pause (s)
                      </span>
                      <Input
                        type="number"
                        min="0"
                        step="15"
                        value={item.restSeconds}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    restSeconds: Math.max(
                                      0,
                                      Number(e.target.value) || 0,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                        className="h-7 px-1.5 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          type="submit"
          disabled={saving || items.length === 0}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          {saving ? "Speichert…" : "Plan speichern"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function TemplatesTab({
  onStartTemplate,
}: {
  onStartTemplate: (template: LocalWorkoutTemplate) => void;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] =
    useState<LocalWorkoutTemplate | null>(null);

  const templates = useLiveQuery(
    () =>
      localDb.workoutTemplates
        .filter((t) => t.deletedAt === null)
        .sortBy("sortOrder"),
    [],
    [],
  );

  const templateExercises = useLiveQuery(
    () =>
      localDb.workoutTemplateExercises
        .filter((te) => te.deletedAt === null)
        .toArray(),
    [],
    [],
  );

  const exercises = useLiveQuery(
    () => localDb.exercises.filter((e) => e.deletedAt === null).toArray(),
    [],
    [],
  );

  const exerciseMap = useMemo(() => {
    const map = new Map<string, LocalExercise>();
    for (const ex of exercises) map.set(ex.id, ex);
    return map;
  }, [exercises]);

  const itemsByTemplate = useMemo(() => {
    const map = new Map<string, LocalWorkoutTemplateExercise[]>();
    for (const te of templateExercises) {
      const list = map.get(te.templateId) ?? [];
      list.push(te);
      map.set(te.templateId, list);
    }
    return map;
  }, [templateExercises]);

  async function handleDeleteTemplate(tpl: LocalWorkoutTemplate) {
    const itemIds = (itemsByTemplate.get(tpl.id) ?? []).map((i) => i.id);
    if (itemIds.length > 0) {
      await softDeleteLocalRecordsBatch("workoutTemplateExercises", itemIds);
    }
    await softDeleteLocalRecord("workoutTemplates", tpl.id);
    toast.success(`Plan "${tpl.name}" gelöscht`);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          {templates.length} Trainingspläne gespeichert
        </p>
        <Button
          type="button"
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          onClick={() => {
            setEditingTemplate(null);
            setDialogOpen(true);
          }}
        >
          <Plus className="mr-1.5 size-4" />
          Neuer Plan
        </Button>
      </div>

      {templates.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <ClipboardList className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Noch keine Trainingspläne angelegt.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingTemplate(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Ersten Plan erstellen
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {templates.map((tpl) => {
            const items = [...(itemsByTemplate.get(tpl.id) ?? [])].sort(
              (a, b) => a.sortOrder - b.sortOrder,
            );

            return (
              <Card key={tpl.id} className="border-border/70 bg-card/75">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-base font-semibold">{tpl.name}</p>
                        <Badge variant="outline" className="text-[10px]">
                          {getDayTypeLabel(tpl.dayType)}
                        </Badge>
                      </div>
                      {tpl.description && (
                        <p className="text-xs text-muted-foreground">
                          {tpl.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingTemplate(tpl);
                          setDialogOpen(true);
                        }}
                        aria-label="Plan bearbeiten"
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => void handleDeleteTemplate(tpl)}
                        aria-label="Plan löschen"
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1 rounded-xl border border-border/50 bg-muted/20 p-2.5 text-xs">
                    {items.map((item) => {
                      const ex = exerciseMap.get(item.exerciseId);
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate font-medium">
                            {ex?.name ?? "Übung"}
                          </span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">
                            {item.targetSets} × {item.targetRepsMin}–
                            {item.targetRepsMax}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <Button
                    type="button"
                    className="w-full bg-emerald-500 font-semibold text-emerald-950 hover:bg-emerald-400"
                    onClick={() => onStartTemplate(tpl)}
                  >
                    <Play className="mr-1.5 size-4 fill-current" />
                    Workout starten
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingTemplate ? "Plan bearbeiten" : "Neuer Trainingsplan"}
            </DialogTitle>
            <DialogDescription>
              Definiere Übungen, Ziel-Sätze und Wiederholungsbereiche für Progressive Overload.
            </DialogDescription>
          </DialogHeader>
          {dialogOpen && (
            <TemplateFormBody
              key={`${editingTemplate?.id ?? "new"}-${editingTemplate?.updatedAt ?? ""}`}
              template={editingTemplate}
              existingItems={
                editingTemplate
                  ? itemsByTemplate.get(editingTemplate.id) ?? []
                  : []
              }
              sortOrderDefault={templates.length}
              onClose={() => setDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
