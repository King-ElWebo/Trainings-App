"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Dumbbell,
  Pencil,
  Plus,
  Search,
  Sparkles,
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
  upsertLocalRecord,
  upsertLocalRecordsBatch,
  type LocalExercise,
} from "@/db/local";
import {
  DEFAULT_EXERCISES,
  formatExerciseNotes,
  MUSCLE_GROUPS,
  parseExerciseNotes,
  type MuscleGroup,
} from "@/lib/training";
import { cn } from "@/lib/utils";

function ExerciseFormBody({
  exercise,
  onClose,
}: {
  exercise?: LocalExercise | null;
  onClose: () => void;
}) {
  const parsedNotes = parseExerciseNotes(exercise?.notes ?? null);

  const [name, setName] = useState(exercise?.name ?? "");
  const [muscleGroup, setMuscleGroup] = useState<string>(
    exercise?.muscleGroup ?? MUSCLE_GROUPS[0],
  );
  const [secondaryMuscles, setSecondaryMuscles] = useState<MuscleGroup[]>(
    parsedNotes.secondaryMuscles,
  );
  const [equipment, setEquipment] = useState(exercise?.equipment ?? "");
  const [isCompound, setIsCompound] = useState(exercise?.isCompound ?? true);
  const [userNotes, setUserNotes] = useState(parsedNotes.userNotes);
  const [saving, setSaving] = useState(false);

  function toggleSecondary(muscle: MuscleGroup) {
    if (muscle === muscleGroup) return;
    setSecondaryMuscles((prev) =>
      prev.includes(muscle)
        ? prev.filter((m) => m !== muscle)
        : [...prev, muscle],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error("Bitte einen Übungsnamen eingeben.");
      return;
    }

    setSaving(true);
    try {
      await upsertLocalRecord("exercises", {
        id: exercise?.id,
        name: cleanName,
        muscleGroup,
        equipment: equipment.trim() || null,
        isCompound,
        notes: formatExerciseNotes(
          userNotes,
          secondaryMuscles.filter((m) => m !== muscleGroup),
        ),
        externalId: exercise?.externalId ?? null,
      });
      toast.success(exercise ? "Übung aktualisiert" : "Übung gespeichert");
      onClose();
    } catch {
      toast.error("Übung konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="ex-name">Übungsname *</Label>
        <Input
          id="ex-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="z. B. Bankdrücken (Langhantel)"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Hauptmuskel</Label>
          <Select
            value={muscleGroup}
            onValueChange={(val) => {
              if (val) setMuscleGroup(val);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MUSCLE_GROUPS.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ex-equip">Equipment</Label>
          <Input
            id="ex-equip"
            value={equipment}
            onChange={(e) => setEquipment(e.target.value)}
            placeholder="z. B. Langhantel"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">
          Sekundärmuskeln (0,5 Satz-Volumen)
        </Label>
        <div className="flex flex-wrap gap-1.5">
          {MUSCLE_GROUPS.filter((m) => m !== muscleGroup).map((m) => {
            const active = secondaryMuscles.includes(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => toggleSecondary(m)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  active
                    ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                    : "border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground",
                )}
              >
                {m}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between rounded-xl border border-border/60 bg-muted/20 px-3 py-2">
        <span className="text-xs font-medium">Mehrgelenksübung (Compound)</span>
        <Button
          type="button"
          size="sm"
          variant={isCompound ? "default" : "outline"}
          onClick={() => setIsCompound((p) => !p)}
          className="h-7 px-3 text-xs"
        >
          {isCompound ? "Ja" : "Nein"}
        </Button>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="ex-notes">Notizen (optional)</Label>
        <Input
          id="ex-notes"
          value={userNotes}
          onChange={(e) => setUserNotes(e.target.value)}
          placeholder="z. B. Sitzposition 4, Pause unten"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          type="submit"
          disabled={saving}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          {saving ? "Speichert…" : "Speichern"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ExercisesTab() {
  const [query, setQuery] = useState("");
  const [muscleFilter, setMuscleFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState<LocalExercise | null>(
    null,
  );
  const [seeding, setSeeding] = useState(false);

  const exercises = useLiveQuery(
    () => localDb.exercises.filter((e) => e.deletedAt === null).toArray(),
    [],
    [],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises
      .filter((e) => {
        if (muscleFilter !== "all" && e.muscleGroup !== muscleFilter) {
          return false;
        }
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          (e.equipment?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
  }, [exercises, query, muscleFilter]);

  async function handleSeedDefaults() {
    setSeeding(true);
    try {
      await upsertLocalRecordsBatch(
        "exercises",
        DEFAULT_EXERCISES.map((seed) => ({
          name: seed.name,
          muscleGroup: seed.muscleGroup,
          equipment: seed.equipment,
          isCompound: seed.isCompound,
          notes: formatExerciseNotes("", seed.secondaryMuscles),
          externalId: null,
        })),
      );
      toast.success(`${DEFAULT_EXERCISES.length} Standard-Übungen geladen`);
    } catch {
      toast.error("Standard-Übungen konnten nicht geladen werden.");
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Übung oder Equipment suchen…"
            className="pl-9"
          />
        </div>

        <Select
          value={muscleFilter}
          onValueChange={(val) => setMuscleFilter(val ?? "all")}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Muskelgruppe" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Alle Muskeln</SelectItem>
            {MUSCLE_GROUPS.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          onClick={() => {
            setEditingExercise(null);
            setDialogOpen(true);
          }}
        >
          <Plus className="mr-1.5 size-4" />
          Neu
        </Button>
      </div>

      {exercises.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <Dumbbell className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Deine Übungsbibliothek ist noch leer.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                disabled={seeding}
                className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
                onClick={() => void handleSeedDefaults()}
              >
                <Sparkles className="mr-1.5 size-4" />
                {seeding ? "Lädt…" : "Standard-Übungen laden"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingExercise(null);
                  setDialogOpen(true);
                }}
              >
                <Plus className="mr-1.5 size-4" />
                Eigene Übung
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((ex) => {
            const parsed = parseExerciseNotes(ex.notes);
            return (
              <Card key={ex.id} className="border-border/70 bg-card/70">
                <CardContent className="flex items-center justify-between gap-3 p-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold">
                        {ex.name}
                      </p>
                      <Badge variant="secondary" className="text-[10px]">
                        {ex.muscleGroup}
                      </Badge>
                      {ex.equipment && (
                        <Badge variant="outline" className="text-[10px]">
                          {ex.equipment}
                        </Badge>
                      )}
                    </div>
                    {(parsed.secondaryMuscles.length > 0 ||
                      parsed.userNotes) && (
                      <p className="truncate text-xs text-muted-foreground">
                        {parsed.secondaryMuscles.length > 0
                          ? `Sekundär: ${parsed.secondaryMuscles.join(", ")}`
                          : ""}
                        {parsed.secondaryMuscles.length > 0 && parsed.userNotes
                          ? " · "
                          : ""}
                        {parsed.userNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingExercise(ex);
                        setDialogOpen(true);
                      }}
                      aria-label="Übung bearbeiten"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => {
                        void softDeleteLocalRecord("exercises", ex.id);
                        toast.success("Übung gelöscht");
                      }}
                      aria-label="Übung löschen"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingExercise ? "Übung bearbeiten" : "Neue Übung"}
            </DialogTitle>
            <DialogDescription>
              Primär- und Sekundärmuskeln steuern die wöchentliche Volumen-Auswertung.
            </DialogDescription>
          </DialogHeader>
          {dialogOpen && (
            <ExerciseFormBody
              key={`${editingExercise?.id ?? "new"}-${editingExercise?.updatedAt ?? ""}`}
              exercise={editingExercise}
              onClose={() => setDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
