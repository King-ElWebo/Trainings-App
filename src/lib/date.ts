/**
 * Lokale Datums-Helfer (strikt YYYY-MM-DD in lokaler Zeitzone).
 * NIEMALS `new Date().toISOString().slice(0, 10)` verwenden, um UTC-Mitternachts-Bugs zu vermeiden.
 */

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Formatiert ein Date-Objekt als lokalen Datumsstring `YYYY-MM-DD`.
 */
export function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

/**
 * Liefert das heutige lokale Datum als `YYYY-MM-DD`.
 */
export function getTodayDateString(): string {
  return toLocalDateString(new Date());
}

/**
 * Parst einen `YYYY-MM-DD`-String sicher als lokales Datum (12:00 Uhr mittags,
 * damit Sommer-/Winterzeitumstellungen keinen Tagessprung verursachen).
 */
export function parseLocalDateString(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    return new Date();
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day, 12, 0, 0, 0);
}

/**
 * Verschiebt einen `YYYY-MM-DD`-String um `days` Tage in lokaler Zeit.
 */
export function shiftLocalDate(dateStr: string, days: number): string {
  const date = parseLocalDateString(dateStr);
  date.setDate(date.getDate() + days);
  return toLocalDateString(date);
}

/**
 * Liefert eine kompakte, deutsche Anzeige für ein Datum ("Heute", "Gestern", "Morgen" oder "Mo., 01.12.").
 */
export function formatLocalDateDisplay(
  dateStr: string,
  referenceToday: string = getTodayDateString(),
): string {
  if (!dateStr) return "";
  if (dateStr === referenceToday) return "Heute";
  if (dateStr === shiftLocalDate(referenceToday, -1)) return "Gestern";
  if (dateStr === shiftLocalDate(referenceToday, 1)) return "Morgen";

  const date = parseLocalDateString(dateStr);
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

/**
 * Formatiert ein Datum ausführlich (z. B. "Dienstag, 1. Dezember 2026").
 */
export function formatLocalDateLong(dateStr: string): string {
  const date = parseLocalDateString(dateStr);
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
