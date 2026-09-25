// Pure date maths for the data world. Dubai has no daylight saving, so +04:00 is fixed all year.
export const DAY_MS = 86_400_000;
const DUBAI_OFFSET_MS = 4 * 3_600_000;

/** Canonical world timestamp: "YYYY-MM-DDTHH:mm:ss+04:00". */
export const CANONICAL_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+04:00$/;

export function toDubaiIso(ms: number): string {
  return `${new Date(ms + DUBAI_OFFSET_MS).toISOString().slice(0, 19)}+04:00`;
}

/** True for a canonical world timestamp that names a real instant (rejects "2026-02-30T…"). */
export function isCanonicalIso(value: unknown): value is string {
  return typeof value === "string" && CANONICAL_ISO.test(value) && !Number.isNaN(Date.parse(value)) && toDubaiIso(Date.parse(value)) === value;
}

/** The start of a Dubai calendar day, for date inputs: dubaiDayStart("2027-02-08") → "2027-02-08T00:00:00+04:00". */
export function dubaiDayStart(date: string): string {
  const iso = `${date}T00:00:00+04:00`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isCanonicalIso(iso)) throw new RangeError(`Not a calendar date: "${date}"`);
  return iso;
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
