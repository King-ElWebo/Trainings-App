import type { LocalBodyMetric } from "@/db/local";
import { parseLocalDateString, shiftLocalDate } from "@/lib/date";
import { round1, round2 } from "@/lib/nutrition";

export interface WeightTrendPoint {
  date: string;
  weightKg: number;
  movingAvg7d: number;
  entryId: string;
  notes: string | null;
}

export interface WeightTrendSummary {
  points: WeightTrendPoint[];
  latestWeightKg: number | null;
  latestDate: string | null;
  currentTrendKg: number | null;
  deltaVsLastWeekKg: number | null;
}

/**
 * Berechnet den dynamischen 7-Tage-Durchschnitt (Moving Average) clientseitig
 * aus `bodyMetrics` (sortiert nach `date`; Fenster `[date - 6 Tage, date]`).
 */
export function computeWeightTrend(
  metrics: LocalBodyMetric[],
): WeightTrendSummary {
  const valid = metrics
    .filter(
      (m) =>
        m.deletedAt === null &&
        typeof m.weightKg === "number" &&
        Number.isFinite(m.weightKg) &&
        m.weightKg > 0,
    )
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.updatedAt.localeCompare(b.updatedAt);
    });

  if (valid.length === 0) {
    return {
      points: [],
      latestWeightKg: null,
      latestDate: null,
      currentTrendKg: null,
      deltaVsLastWeekKg: null,
    };
  }

  // Bei mehreren Messungen am selben Tag den letzten Eintrag für die Tageskurve nutzen
  const byDate = new Map<string, LocalBodyMetric>();
  for (const entry of valid) {
    byDate.set(entry.date, entry);
  }

  const dailyEntries = Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const points: WeightTrendPoint[] = dailyEntries.map((entry, idx) => {
    const windowStart = shiftLocalDate(entry.date, -6);
    let sum = 0;
    let count = 0;

    for (let i = idx; i >= 0; i--) {
      const candidate = dailyEntries[i];
      if (candidate.date < windowStart) break;
      if (candidate.weightKg !== null) {
        sum += candidate.weightKg;
        count += 1;
      }
    }

    const weightKg = round1(entry.weightKg ?? 0);
    const movingAvg7d = count > 0 ? round2(sum / count) : weightKg;

    return {
      date: entry.date,
      weightKg,
      movingAvg7d,
      entryId: entry.id,
      notes: entry.notes,
    };
  });

  const latest = points[points.length - 1];
  const weekAgoTargetDate = shiftLocalDate(latest.date, -7);

  let prevWeekPoint: WeightTrendPoint | null = null;
  for (let i = points.length - 2; i >= 0; i--) {
    if (points[i].date <= weekAgoTargetDate) {
      prevWeekPoint = points[i];
      break;
    }
  }

  const deltaVsLastWeekKg = prevWeekPoint
    ? round2(latest.movingAvg7d - prevWeekPoint.movingAvg7d)
    : null;

  return {
    points,
    latestWeightKg: latest.weightKg,
    latestDate: latest.date,
    currentTrendKg: round1(latest.movingAvg7d),
    deltaVsLastWeekKg,
  };
}

export function filterWeightPointsByRange(
  points: WeightTrendPoint[],
  range: "14d" | "30d" | "90d" | "all",
  referenceDate: string,
): WeightTrendPoint[] {
  if (range === "all" || points.length === 0 || !referenceDate) {
    return points;
  }

  const days = range === "14d" ? 13 : range === "30d" ? 29 : 89;
  const cutoff = shiftLocalDate(referenceDate, -days);
  return points.filter((p) => p.date >= cutoff);
}

export function formatShortAxisDate(dateStr: string): string {
  const date = parseLocalDateString(dateStr);
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}
