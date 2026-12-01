import type {
  LocalDailyCheckin,
  LocalDailyState,
  LocalFoodLog,
} from "@/db/local";
import { parseLocalDateString, shiftLocalDate } from "@/lib/date";

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  todayLogged: boolean;
  todayIsRestDay: boolean;
}

/**
 * Berechnet aktuelle und längste Streak rückwärts ab heute/gestern.
 * - Erfüllt: >= 1 aktiver Food-Log ODER >= 1 aktiver Daily Check-In.
 * - Geschützter Ruhetag (bricht Streak nicht): Wochentag in `plannedRestWeekdays`
 *   ODER `dailyState.isPlannedRestDay === true`.
 * - Heute noch offen bricht die bis gestern laufende Streak nicht.
 */
export function calculateSmartStreak({
  today,
  foodLogs,
  dailyCheckins,
  dailyStates,
  plannedRestWeekdays,
}: {
  today: string;
  foodLogs: LocalFoodLog[];
  dailyCheckins: LocalDailyCheckin[];
  dailyStates: LocalDailyState[];
  plannedRestWeekdays: number[];
}): StreakSummary {
  if (!today) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      todayLogged: false,
      todayIsRestDay: false,
    };
  }

  const loggedDates = new Set<string>();
  for (const log of foodLogs) {
    if (log.deletedAt === null) loggedDates.add(log.date);
  }
  for (const checkin of dailyCheckins) {
    if (checkin.deletedAt === null) loggedDates.add(checkin.date);
  }

  const restOverrideMap = new Map<string, boolean>();
  for (const state of dailyStates) {
    if (state.deletedAt === null) {
      restOverrideMap.set(state.date, state.isPlannedRestDay);
    }
  }

  const restWeekdaySet = new Set(plannedRestWeekdays);

  const isProtectedRestDay = (dateStr: string): boolean => {
    if (restOverrideMap.get(dateStr) === true) return true;
    const weekday = parseLocalDateString(dateStr).getDay();
    return restWeekdaySet.has(weekday);
  };

  const todayLogged = loggedDates.has(today);
  const todayIsRestDay = isProtectedRestDay(today);

  // Aktuelle Streak rückwärts ab heute (oder gestern, falls heute noch offen)
  let cursor = todayLogged || todayIsRestDay ? today : shiftLocalDate(today, -1);
  let currentStreak = 0;

  for (let guard = 0; guard < 1500; guard++) {
    if (loggedDates.has(cursor)) {
      currentStreak += 1;
      cursor = shiftLocalDate(cursor, -1);
      continue;
    }
    if (isProtectedRestDay(cursor)) {
      // Geschützter Ruhetag erhält die Streak (nur vergangene Tage bis max. Streak-Kontinuität)
      if (currentStreak === 0 && cursor === today) {
        cursor = shiftLocalDate(cursor, -1);
        continue;
      }
      // Prüfe ob vor dem Ruhetag noch geloggte Tage kommen
      const prev = shiftLocalDate(cursor, -1);
      if (loggedDates.has(prev) || isProtectedRestDay(prev)) {
        cursor = prev;
        continue;
      }
      break;
    }
    break;
  }

  // Längste Streak über alle bekannten Daten berechnen
  const allKnownDates = Array.from(loggedDates).sort();
  let longestStreak = currentStreak;

  if (allKnownDates.length > 0) {
    const earliest = allKnownDates[0];
    let run = 0;
    let scan = earliest;

    for (let guard = 0; guard < 3650 && scan <= today; guard++) {
      if (loggedDates.has(scan)) {
        run += 1;
        if (run > longestStreak) longestStreak = run;
      } else if (!isProtectedRestDay(scan)) {
        run = 0;
      }
      scan = shiftLocalDate(scan, 1);
    }
  }

  return {
    currentStreak,
    longestStreak,
    todayLogged,
    todayIsRestDay,
  };
}
