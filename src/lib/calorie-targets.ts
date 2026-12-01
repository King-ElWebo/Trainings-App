import {
  DEFAULT_DAY_TYPE_TARGETS,
  DEFAULT_MACRO_TARGETS,
  type LocalDailyState,
  type LocalUserSettings,
} from "@/db/local";
import type { CalorieMode, DayType, MacroTargets } from "@/db/schema";
import { round1 } from "@/lib/nutrition";

export type PrimaryDayType = "rest" | "strength" | "cardio" | "match";

export const PRIMARY_DAY_TYPES: {
  id: PrimaryDayType;
  label: string;
  shortLabel: string;
}[] = [
  { id: "rest", label: "Ruhetag", shortLabel: "Ruhetag" },
  { id: "strength", label: "Krafttraining", shortLabel: "Kraft" },
  { id: "cardio", label: "Ausdauer", shortLabel: "Ausdauer" },
  { id: "match", label: "Spieltag / Intensiv", shortLabel: "Spieltag" },
];

export function normalizeDayType(
  raw: DayType | undefined | null,
): PrimaryDayType {
  if (raw === "rest" || raw === "strength" || raw === "cardio" || raw === "match") {
    return raw;
  }
  return "strength";
}

export function getDayTypeLabel(dayType: DayType | undefined | null): string {
  const norm = normalizeDayType(dayType);
  return (
    PRIMARY_DAY_TYPES.find((d) => d.id === norm)?.shortLabel ?? "Kraft"
  );
}

export interface EffectiveTargetsResult {
  mode: CalorieMode;
  dayType: PrimaryDayType;
  baseTargets: MacroTargets;
  activeKcal: number;
  burnFactor: number;
  activityBonusKcal: number;
  hasOverride: boolean;
  effectiveTargets: MacroTargets;
  modeLabel: string;
}

/**
 * Zentrale Berechnung der effektiven Tagesziele aus `userSettings` und `dailyState`.
 * Unterstützt `fixed`, `day_type`, `activity_adaptive` (80% Carbs / 20% Fett)
 * sowie `dailyState.targetKcalOverride`.
 */
export function computeEffectiveTargets(
  settings: LocalUserSettings | undefined,
  dailyState: LocalDailyState | undefined,
): EffectiveTargetsResult {
  const mode: CalorieMode = settings?.calorieMode ?? "fixed";
  const dayType = normalizeDayType(dailyState?.dayType);
  const fixedTargets = settings?.fixedTargets ?? DEFAULT_MACRO_TARGETS;
  const burnFactor =
    typeof settings?.activityBurnFactor === "number" &&
    Number.isFinite(settings.activityBurnFactor)
      ? Math.min(1, Math.max(0, settings.activityBurnFactor))
      : 0.75;

  const dayTypeTargetsMap = settings?.dayTypeTargets ?? {};
  const daySpecificTargets: MacroTargets =
    dayTypeTargetsMap[dayType] ??
    DEFAULT_DAY_TYPE_TARGETS[dayType] ??
    fixedTargets;

  const baseTargets: MacroTargets =
    mode === "fixed"
      ? { ...fixedTargets }
      : mode === "day_type"
        ? { ...daySpecificTargets }
        : {
            ...(dayTypeTargetsMap[dayType] ?? fixedTargets),
          };

  const activeKcal = Math.max(0, Math.round(dailyState?.activeKcal ?? 0));
  const activityBonusKcal =
    mode === "activity_adaptive" && activeKcal > 0
      ? Math.round(activeKcal * burnFactor)
      : 0;

  let effectiveKcal = Math.round(baseTargets.kcal + activityBonusKcal);
  let effectiveCarbs = baseTargets.carbsG;
  let effectiveFat = baseTargets.fatG;

  if (activityBonusKcal > 0) {
    effectiveCarbs = round1(effectiveCarbs + (activityBonusKcal * 0.8) / 4);
    effectiveFat = round1(effectiveFat + (activityBonusKcal * 0.2) / 9);
  }

  const hasOverride =
    typeof dailyState?.targetKcalOverride === "number" &&
    Number.isFinite(dailyState.targetKcalOverride) &&
    dailyState.targetKcalOverride > 0;

  if (hasOverride && dailyState?.targetKcalOverride) {
    effectiveKcal = Math.round(dailyState.targetKcalOverride);
  }

  const modeLabel = (() => {
    if (hasOverride) return "Manueller Tages-Override";
    if (mode === "fixed") return "Fixer Modus";
    if (mode === "day_type") return `Tagestyp: ${getDayTypeLabel(dayType)}`;
    return `Aktivitäts-Adaptiv (${Math.round(burnFactor * 100)} %)`;
  })();

  return {
    mode,
    dayType,
    baseTargets,
    activeKcal,
    burnFactor,
    activityBonusKcal,
    hasOverride,
    effectiveTargets: {
      kcal: effectiveKcal,
      proteinG: baseTargets.proteinG,
      carbsG: effectiveCarbs,
      fatG: effectiveFat,
    },
    modeLabel,
  };
}
