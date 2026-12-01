"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  CalendarCheck,
  Check,
  Database,
  LogOut,
  Pill,
  RefreshCw,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import { CheckinHistoryCard } from "@/components/checkin/checkin-history-card";
import { SyncStatusBadge } from "@/components/nav/sync-status-badge";
import { IntegrationsCard } from "@/components/progress/integrations-card";
import { ObjectStorageCard } from "@/components/progress/object-storage-card";
import { ProgressPhotosTab } from "@/components/progress/progress-photos-tab";
import { WeightTrendChart } from "@/components/progress/weight-trend-chart";
import { useSync } from "@/components/providers/sync-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_DAY_TYPE_TARGETS,
  DEFAULT_MACRO_TARGETS,
  DEFAULT_MICRO_TARGETS,
  DEFAULT_USER_SETTINGS_ID,
  getDeterministicDateRecordId,
  localDb,
  upsertLocalRecord,
  type LocalUserSettings,
} from "@/db/local";
import type { CalorieMode, MacroTargets, Micros } from "@/db/schema";
import {
  PRIMARY_DAY_TYPES,
  type PrimaryDayType,
} from "@/lib/calorie-targets";
import { MICRO_FIELDS } from "@/lib/nutrition";
import { useTodayDate } from "@/lib/use-today";
import { cn } from "@/lib/utils";

const WEEKDAYS_DE = [
  { day: 1, label: "Mo" },
  { day: 2, label: "Di" },
  { day: 3, label: "Mi" },
  { day: 4, label: "Do" },
  { day: 5, label: "Fr" },
  { day: 6, label: "Sa" },
  { day: 0, label: "So" },
] as const;

const CALORIE_MODES: { id: CalorieMode; label: string; hint: string }[] = [
  {
    id: "fixed",
    label: "Fixer Modus",
    hint: "Jeden Tag dieselben Kalorien & Makros.",
  },
  {
    id: "day_type",
    label: "Tagestyp (Carb Cycling)",
    hint: "Separate Ziele für Ruhetag, Kraft, Ausdauer & Spieltag.",
  },
  {
    id: "activity_adaptive",
    label: "Aktivitäts-Adaptiv",
    hint: "Basis-Ziel + Anteil der aktiven kcal (80% Carbs / 20% Fett).",
  },
];

function TargetsForm({ settings }: { settings?: LocalUserSettings }) {
  const initialTargets = settings?.fixedTargets ?? DEFAULT_MACRO_TARGETS;
  const [calorieMode, setCalorieMode] = useState<CalorieMode>(
    settings?.calorieMode ?? "fixed",
  );
  const [burnFactorPct, setBurnFactorPct] = useState(
    String(Math.round((settings?.activityBurnFactor ?? 0.75) * 100)),
  );

  const [kcal, setKcal] = useState(String(initialTargets.kcal));
  const [proteinG, setProteinG] = useState(String(initialTargets.proteinG));
  const [carbsG, setCarbsG] = useState(String(initialTargets.carbsG));
  const [fatG, setFatG] = useState(String(initialTargets.fatG));

  const [dayTypeInputs, setDayTypeInputs] = useState<
    Record<PrimaryDayType, MacroTargets>
  >(() => ({
    rest: settings?.dayTypeTargets?.rest ?? DEFAULT_DAY_TYPE_TARGETS.rest,
    strength:
      settings?.dayTypeTargets?.strength ?? DEFAULT_DAY_TYPE_TARGETS.strength,
    cardio: settings?.dayTypeTargets?.cardio ?? DEFAULT_DAY_TYPE_TARGETS.cardio,
    match: settings?.dayTypeTargets?.match ?? DEFAULT_DAY_TYPE_TARGETS.match,
  }));

  const [microInputs, setMicroInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const field of MICRO_FIELDS) {
      const val =
        settings?.microTargets?.[field.key] ??
        DEFAULT_MICRO_TARGETS[field.key];
      map[field.key] = String(val);
    }
    return map;
  });
  const [showMicroTargets, setShowMicroTargets] = useState(false);
  const [savingTargets, setSavingTargets] = useState(false);

  function updateDayTypeField(
    dayType: PrimaryDayType,
    field: keyof MacroTargets,
    value: string,
  ) {
    const num = Math.max(0, Math.round(Number(value) || 0));
    setDayTypeInputs((prev) => ({
      ...prev,
      [dayType]: {
        ...prev[dayType],
        [field]: num,
      },
    }));
  }

  async function handleSaveTargets(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextKcal = Math.max(0, Number(kcal) || 0);
    const nextProtein = Math.max(0, Number(proteinG) || 0);
    const nextCarbs = Math.max(0, Number(carbsG) || 0);
    const nextFat = Math.max(0, Number(fatG) || 0);
    const nextBurnFactor = Math.min(
      1,
      Math.max(0, (Number(burnFactorPct) || 0) / 100),
    );

    const nextMicroTargets: Micros = {};
    for (const field of MICRO_FIELDS) {
      const n = Number((microInputs[field.key] ?? "").replace(",", "."));
      nextMicroTargets[field.key] =
        Number.isFinite(n) && n > 0 ? n : field.dachDefault;
    }

    setSavingTargets(true);
    try {
      await upsertLocalRecord("userSettings", {
        id: settings?.id ?? DEFAULT_USER_SETTINGS_ID,
        calorieMode,
        fixedTargets: {
          kcal: nextKcal,
          proteinG: nextProtein,
          carbsG: nextCarbs,
          fatG: nextFat,
        },
        dayTypeTargets: {
          ...(settings?.dayTypeTargets ?? {}),
          ...dayTypeInputs,
        },
        activityBurnFactor: nextBurnFactor,
        plannedRestWeekdays: settings?.plannedRestWeekdays ?? [],
        microTargets: nextMicroTargets,
      });
      toast.success("Kalorien-Modus & Ziele gespeichert");
    } catch {
      toast.error("Ziele konnten nicht gespeichert werden.");
    } finally {
      setSavingTargets(false);
    }
  }

  return (
    <form onSubmit={handleSaveTargets} className="space-y-4">
      {/* Kalorien-Modus */}
      <div className="space-y-2">
        <Label className="text-xs font-medium text-muted-foreground uppercase">
          Kalorien-Modus
        </Label>
        <div className="grid gap-2 sm:grid-cols-3">
          {CALORIE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setCalorieMode(m.id)}
              className={cn(
                "rounded-xl border p-3 text-left transition-colors",
                calorieMode === m.id
                  ? "border-emerald-500/50 bg-emerald-500/15"
                  : "border-border/70 bg-muted/20 hover:bg-muted/35",
              )}
            >
              <p className="text-xs font-semibold">{m.label}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {m.hint}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Basis / Fixe Ziele */}
      <div className="space-y-2">
        <Label className="text-xs font-medium text-muted-foreground uppercase">
          Fixe / Fallback-Tagesziele
        </Label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="target-kcal">Kalorien (kcal)</Label>
            <Input
              id="target-kcal"
              type="number"
              min="0"
              step="10"
              value={kcal}
              onChange={(e) => setKcal(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="target-protein">Eiweiß (g)</Label>
            <Input
              id="target-protein"
              type="number"
              min="0"
              step="1"
              value={proteinG}
              onChange={(e) => setProteinG(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="target-carbs">Kohlenhydrate (g)</Label>
            <Input
              id="target-carbs"
              type="number"
              min="0"
              step="1"
              value={carbsG}
              onChange={(e) => setCarbsG(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="target-fat">Fett (g)</Label>
            <Input
              id="target-fat"
              type="number"
              min="0"
              step="1"
              value={fatG}
              onChange={(e) => setFatG(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Tagestyp-Ziele (für day_type & activity_adaptive) */}
      {(calorieMode === "day_type" || calorieMode === "activity_adaptive") && (
        <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/15 p-3">
          <Label className="text-xs font-medium text-muted-foreground uppercase">
            Ziele pro Tagestyp
          </Label>
          <div className="space-y-2">
            {PRIMARY_DAY_TYPES.map((dt) => {
              const vals = dayTypeInputs[dt.id];
              return (
                <div
                  key={dt.id}
                  className="grid grid-cols-2 items-center gap-2 rounded-lg border border-border/50 bg-card/70 p-2 sm:grid-cols-5"
                >
                  <span className="col-span-2 text-xs font-semibold sm:col-span-1">
                    {dt.shortLabel}
                  </span>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      min="0"
                      value={vals.kcal}
                      onChange={(e) =>
                        updateDayTypeField(dt.id, "kcal", e.target.value)
                      }
                      className="h-7 px-2 text-xs tabular-nums"
                    />
                    <span className="text-[10px] text-muted-foreground">
                      kcal
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      min="0"
                      value={vals.proteinG}
                      onChange={(e) =>
                        updateDayTypeField(dt.id, "proteinG", e.target.value)
                      }
                      className="h-7 px-2 text-xs tabular-nums"
                    />
                    <span className="text-[10px] text-muted-foreground">P</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      min="0"
                      value={vals.carbsG}
                      onChange={(e) =>
                        updateDayTypeField(dt.id, "carbsG", e.target.value)
                      }
                      className="h-7 px-2 text-xs tabular-nums"
                    />
                    <span className="text-[10px] text-muted-foreground">
                      KH
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      min="0"
                      value={vals.fatG}
                      onChange={(e) =>
                        updateDayTypeField(dt.id, "fatG", e.target.value)
                      }
                      className="h-7 px-2 text-xs tabular-nums"
                    />
                    <span className="text-[10px] text-muted-foreground">F</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Aktivitätsfaktor */}
      {calorieMode === "activity_adaptive" && (
        <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
          <div className="flex items-center justify-between text-xs">
            <Label htmlFor="burn-factor" className="font-semibold">
              Aktivitäts-Anrechnungsfaktor
            </Label>
            <span className="font-bold text-emerald-300 tabular-nums">
              {burnFactorPct} %
            </span>
          </div>
          <input
            id="burn-factor"
            type="range"
            min="0"
            max="100"
            step="5"
            value={burnFactorPct}
            onChange={(e) => setBurnFactorPct(e.target.value)}
            className="w-full accent-emerald-500"
          />
          <p className="text-[11px] text-muted-foreground">
            Standard: 75 %. Addiert {burnFactorPct} % der aktiven kcal (80 % KH / 20 % Fett).
          </p>
        </div>
      )}

      {/* Mikros */}
      <div className="rounded-xl border border-border/60">
        <button
          type="button"
          onClick={() => setShowMicroTargets((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <span className="flex items-center gap-1.5">
            <Pill className="size-3.5 text-emerald-400" />
            Mikronährstoff-Ziele anpassen (DACH-Referenzwerte)
          </span>
          <span>{showMicroTargets ? "Zuklappen" : "Aufklappen"}</span>
        </button>

        {showMicroTargets && (
          <div className="grid grid-cols-2 gap-2.5 border-t border-border/60 p-3 sm:grid-cols-3">
            {MICRO_FIELDS.map((field) => (
              <div key={field.key} className="space-y-1">
                <Label
                  htmlFor={`target-micro-${field.key}`}
                  className="text-xs text-muted-foreground"
                >
                  {field.label} ({field.unit})
                </Label>
                <Input
                  id={`target-micro-${field.key}`}
                  type="number"
                  step="any"
                  min="0"
                  value={microInputs[field.key] ?? ""}
                  onChange={(e) =>
                    setMicroInputs((prev) => ({
                      ...prev,
                      [field.key]: e.target.value,
                    }))
                  }
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground tabular-nums">
          Fix rechnerisch:{" "}
          {Math.round(
            (Number(proteinG) || 0) * 4 +
              (Number(carbsG) || 0) * 4 +
              (Number(fatG) || 0) * 9,
          )}{" "}
          kcal
        </p>
        <Button
          type="submit"
          disabled={savingTargets}
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
        >
          <Check className="mr-1.5 size-4" />
          {savingTargets ? "Speichert…" : "Ziele speichern"}
        </Button>
      </div>
    </form>
  );
}

export default function ProgressPage() {
  const router = useRouter();
  const today = useTodayDate();
  const [activeTab, setActiveTab] = useState("overview");
  const { status, pendingCount, lastSyncedAt, lastError, triggerSync } =
    useSync();

  const settings = useLiveQuery(
    () =>
      localDb.userSettings.filter((row) => row.deletedAt === null).first(),
    [],
  );

  const todayState = useLiveQuery(
    async () =>
      today
        ? localDb.dailyState
            .where("date")
            .equals(today)
            .filter((s) => s.deletedAt === null)
            .first()
        : undefined,
    [today],
  );

  const productCount = useLiveQuery(
    () => localDb.products.filter((p) => p.deletedAt === null).count(),
    [],
    0,
  );
  const logCount = useLiveQuery(
    () => localDb.foodLogs.filter((l) => l.deletedAt === null).count(),
    [],
    0,
  );
  const workoutCount = useLiveQuery(
    () =>
      localDb.workouts
        .filter((w) => w.deletedAt === null && w.endedAt !== null)
        .count(),
    [],
    0,
  );
  const photoCount = useLiveQuery(
    () => localDb.progressPhotos.filter((p) => p.deletedAt === null).count(),
    [],
    0,
  );

  const [loggingOut, setLoggingOut] = useState(false);

  async function toggleRestWeekday(day: number) {
    const current = settings?.plannedRestWeekdays ?? [];
    const exists = current.includes(day);
    const next = exists
      ? current.filter((d) => d !== day)
      : [...current, day].sort((a, b) => a - b);

    await upsertLocalRecord("userSettings", {
      id: settings?.id ?? DEFAULT_USER_SETTINGS_ID,
      calorieMode: settings?.calorieMode ?? "fixed",
      fixedTargets: settings?.fixedTargets ?? DEFAULT_MACRO_TARGETS,
      dayTypeTargets: settings?.dayTypeTargets ?? DEFAULT_DAY_TYPE_TARGETS,
      activityBurnFactor: settings?.activityBurnFactor ?? 0.75,
      plannedRestWeekdays: next,
      microTargets: settings?.microTargets ?? DEFAULT_MICRO_TARGETS,
    });
  }

  async function toggleTodayRestDay() {
    if (!today) return;
    const nextRest = !(todayState?.isPlannedRestDay ?? false);
    await upsertLocalRecord("dailyState", {
      id:
        todayState?.id ?? getDeterministicDateRecordId("dailyState", today),
      date: today,
      dayType: nextRest ? "rest" : todayState?.dayType ?? "strength",
      isPlannedRestDay: nextRest,
      targetKcalOverride: todayState?.targetKcalOverride ?? null,
      activeKcal: todayState?.activeKcal ?? null,
      steps: todayState?.steps ?? null,
      sleepMinutes: todayState?.sleepMinutes ?? null,
      restingHr: todayState?.restingHr ?? null,
      wearableSyncedAt: todayState?.wearableSyncedAt ?? null,
    });
    toast.success(
      nextRest
        ? "Heute als geschützten Ruhetag markiert"
        : "Ruhetag-Markierung für heute entfernt",
    );
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("Abmelden fehlgeschlagen.");
      setLoggingOut(false);
    }
  }

  const formattedLastSync = lastSyncedAt
    ? new Intl.DateTimeFormat("de-DE", {
        dateStyle: "short",
        timeStyle: "medium",
      }).format(new Date(lastSyncedAt))
    : "Noch nicht synchronisiert";

  const restWeekdays = settings?.plannedRestWeekdays ?? [];
  const isTodayRest = todayState?.isPlannedRestDay ?? false;

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            Fortschritt & Einstellungen
          </h1>
          <p className="text-xs text-muted-foreground">
            Gewichtstrend, Form-Fotos, Kalorien-Modi & System
          </p>
        </div>
        <div className="md:hidden">
          <SyncStatusBadge />
        </div>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          if (typeof val === "string") setActiveTab(val);
        }}
      >
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="overview" className="text-xs">
            Übersicht & Trends
          </TabsTrigger>
          <TabsTrigger value="photos" className="text-xs">
            Form-Fotos ({photoCount})
          </TabsTrigger>
          <TabsTrigger value="settings" className="text-xs">
            Einstellungen
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-5 pt-2">
          <WeightTrendChart />
          <CheckinHistoryCard />
        </TabsContent>

        <TabsContent value="photos" className="space-y-5 pt-2">
          <ProgressPhotosTab />
        </TabsContent>

        <TabsContent value="settings" className="space-y-5 pt-2">
          {/* Smarte Streak & Ruhetage */}
          <Card className="border-border/70 bg-card/80">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarCheck className="size-4 text-emerald-400" />
                Geplante Ruhetage (Streak-Schutz)
              </CardTitle>
              <CardDescription className="text-xs">
                Geplante Ruhetage brechen deine Streak nicht, auch wenn du nichts loggst.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS_DE.map((w) => {
                  const active = restWeekdays.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() => void toggleRestWeekday(w.day)}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                        active
                          ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                          : "border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>

              <Separator />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">
                  Sonderfall heute ({today || "…"}):
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={isTodayRest ? "default" : "outline"}
                  onClick={() => void toggleTodayRestDay()}
                  className={cn(
                    isTodayRest &&
                      "bg-emerald-500 text-emerald-950 hover:bg-emerald-400",
                  )}
                >
                  {isTodayRest
                    ? "Heute ist Ruhetag ✓"
                    : "Heute als Ruhetag markieren"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Tagesziele & Kalorien-Modi */}
          <Card className="border-border/70 bg-card/80">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Target className="size-4 text-emerald-400" />
                Kalorien-Modi, Makros & Mikros
              </CardTitle>
              <CardDescription>
                Wähle zwischen Fix, Tagestyp (Carb Cycling) oder Aktivitäts-Adaptiv.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TargetsForm
                key={`${settings?.id ?? "default"}-${settings?.updatedAt ?? "0"}`}
                settings={settings}
              />
            </CardContent>
          </Card>

          {/* Sync & System-Karte */}
          <Card className="border-border/70 bg-card/80">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Database className="size-4 text-emerald-400" />
                  Sync & System
                </CardTitle>
                <SyncStatusBadge />
              </div>
              <CardDescription>
                Alle 16 Tabellen synchronisiert: IndexedDB (`Dexie.js`) ↔ Neon Postgres
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
                  <p className="text-[11px] text-muted-foreground">Produkte</p>
                  <p className="text-lg font-bold tabular-nums">
                    {productCount}
                  </p>
                </div>
                <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
                  <p className="text-[11px] text-muted-foreground">Food-Logs</p>
                  <p className="text-lg font-bold tabular-nums">{logCount}</p>
                </div>
                <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
                  <p className="text-[11px] text-muted-foreground">Workouts</p>
                  <p className="text-lg font-bold tabular-nums">
                    {workoutCount}
                  </p>
                </div>
                <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Offene Queue
                  </p>
                  <p className="text-lg font-bold tabular-nums">
                    {pendingCount}
                  </p>
                </div>
              </div>

              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  Letzter erfolgreicher Sync:{" "}
                  <span className="font-medium text-foreground">
                    {formattedLastSync}
                  </span>
                </p>
                {lastError && (
                  <p className="text-red-400">Letzter Fehler: {lastError}</p>
                )}
              </div>

              <Separator />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={status === "syncing"}
                  onClick={() => void triggerSync()}
                >
                  <RefreshCw
                    className={`mr-1.5 size-4 ${status === "syncing" ? "animate-spin" : ""}`}
                  />
                  Jetzt synchronisieren
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={loggingOut}
                  onClick={() => void handleLogout()}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <LogOut className="mr-1.5 size-4" />
                  Abmelden
                </Button>
              </div>
            </CardContent>
          </Card>

          <IntegrationsCard />

          <ObjectStorageCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
