// Pure date maths for the data world. Dubai has no daylight saving, so +04:00 is fixed all year.
export const DAY_MS = 86_400_000;
const DUBAI_OFFSET_MS = 4 * 3_600_000;

/** Canonical world timestamp: "YYYY-MM-DDTHH:mm:ss+04:00". */
export const CANONICAL_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+04:00$/;

export function toDubaiIso(ms: number): string {
  return `${new Date(ms + DUBAI_OFFSET_MS).toISOString().slice(0, 19)}+04:00`;
}

export function shiftIso(iso: string, ms: number): string {
  return toDubaiIso(Date.parse(iso) + ms);
}

export function addDays(iso: string, days: number): string {
  return shiftIso(iso, days * DAY_MS);
}

/** Whole Dubai calendar days since the epoch. */
export function dubaiDayIndex(ms: number): number {
  return Math.floor((ms + DUBAI_OFFSET_MS) / DAY_MS);
}
