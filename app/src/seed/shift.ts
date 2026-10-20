// Moves every date in a world (or any part of one) by the same offset, so relative gaps survive (CAFM D70).
// Every date is stored in canonical Dubai form (enforced by the integrity test), so a structural walk finds them all.
//
// Rebate periods are calendar months (D144): a whole-day shift would leave a period key on its old month while the
// dates around it move, so the Phase 5 period data moves by whole calendar months instead, the same number of months
// as "now" moved (design month → today's month). That is every date of a rebate accrual or settlement (their period
// keys re-derived) and an agreement's start, end, termination date and each term's Next_Accrual_Date; an agreement's
// workflow timestamps (created, submitted, approved) move by days like everything else, so they never land in the future.
import { CANONICAL_ISO, shiftIso } from "@/lib/time";
import { periodKeyOf } from "@/domain/engines/agreement";
import { DEMO_DESIGN_NOW } from "./constants";

function shiftValue(v: unknown, ms: number): unknown {
  if (typeof v === "string") return CANONICAL_ISO.test(v) ? shiftIso(v, ms) : v;
  if (Array.isArray(v)) return v.map((x) => shiftValue(x, ms));
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shiftValue(x, ms)]));
  return v;
}

const monthIndex = (iso: string): number => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
const lastDay = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n: number): string => String(n).padStart(2, "0");

/** How many calendar months "now" moves when a world shifted by fromOffsetMs is shifted to toOffsetMs. */
export function monthsBetweenOffsets(fromOffsetMs: number, toOffsetMs: number): number {
  return monthIndex(shiftIso(DEMO_DESIGN_NOW, toOffsetMs)) - monthIndex(shiftIso(DEMO_DESIGN_NOW, fromOffsetMs));
}

/** A canonical date moved by whole calendar months, time kept; a month's last day stays the last day (so it reverses). */
export function shiftMonthsIso(value: string, months: number): string {
  if (months === 0) return value;
  const y = Number(value.slice(0, 4)), m = Number(value.slice(5, 7)), d = Number(value.slice(8, 10));
  const idx = y * 12 + m - 1 + months;
  const ny = Math.floor(idx / 12), nm = (idx % 12) + 1;
  const nd = d === lastDay(y, m) ? lastDay(ny, nm) : Math.min(d, lastDay(ny, nm));
  return `${ny}-${pad(nm)}-${pad(nd)}${value.slice(10)}`;
}

function shiftMonthsValue(v: unknown, months: number): unknown {
  if (typeof v === "string") return CANONICAL_ISO.test(v) ? shiftMonthsIso(v, months) : v;
  if (Array.isArray(v)) return v.map((x) => shiftMonthsValue(x, months));
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shiftMonthsValue(x, months)]));
  return v;
}

type Rec = Record<string, unknown>;
const FREQUENCY_OF_KEY: Array<[RegExp, Parameters<typeof periodKeyOf>[0]]> = [[/^\d{4}-\d{2}$/, "monthly"], [/^\d{4}-Q\d$/, "quarterly"], [/^\d{4}-H\d$/, "half_yearly"], [/^\d{4}$/, "yearly"]];

/** A rebate accrual or settlement: every date by months, the period key re-derived from the moved period start. */
function shiftPeriodRow(row: Rec, months: number): Rec {
  const out = shiftMonthsValue(row, months) as Rec;
  const key = row.periodKey, start = out.periodStart;
  if (months === 0 || typeof key !== "string" || typeof start !== "string") return out;
  const freq = FREQUENCY_OF_KEY.find(([re]) => re.test(key))?.[1];
  if (freq === undefined) return out;
  const next = periodKeyOf(freq, start);
  out.periodKey = next;
  for (const k of ["accrualKey", "settlementKey"]) {
    const v = out[k];
    if (typeof v === "string" && v.endsWith(`:${key}`)) out[k] = `${v.slice(0, v.length - key.length)}${next}`;
  }
  return out;
}

/** A sell-in invoice: its date by days like every other date, the month its sell-in is for by months (with the periods). */
function shiftInvoice(row: Rec, ms: number, months: number): Rec {
  const out = shiftValue(row, ms) as Rec;
  if (typeof row.salesMonth === "string" && /^\d{4}-\d{2}$/.test(row.salesMonth)) out.salesMonth = shiftMonthsIso(`${row.salesMonth}-01T00:00:00+04:00`, months).slice(0, 7);
  return out;
}

const PERIOD_FIELDS = ["start", "end", "terminateDate"] as const;
function shiftAgreement(row: Rec, ms: number, months: number): Rec {
  const out = shiftValue(row, ms) as Rec;
  for (const k of PERIOD_FIELDS) if (typeof row[k] === "string") out[k] = shiftMonthsValue(row[k], months);
  if (Array.isArray(row.terms)) {
    out.terms = (out.terms as Rec[]).map((t, i) => ({ ...t, nextAccrualDate: shiftMonthsValue((row.terms as Rec[])[i]?.nextAccrualDate, months) }));
  }
  return out;
}

/**
 * Pure: returns a shifted deep copy and never mutates its input. `value` is a world, part of one keyed by collection, or
 * any other value (dates only, by days). `fromOffsetMs` is how far `value` is already shifted from the design instant,
 * which fixes how many calendar months the rebate period data moves (0 for the seed or the Kissflow design view).
 */
export function shiftWorld<T>(value: T, offsetMs: number, fromOffsetMs = 0): T {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return shiftValue(value, offsetMs) as T;
  const months = monthsBetweenOffsets(fromOffsetMs, fromOffsetMs + offsetMs);
  return Object.fromEntries(Object.entries(value as Rec).map(([k, v]) => {
    if (!Array.isArray(v)) return [k, shiftValue(v, offsetMs)];
    if (k === "rebateAccruals" || k === "rebateSettlements") return [k, v.map((r) => (r !== null && typeof r === "object" ? shiftPeriodRow(r as Rec, months) : r))];
    if (k === "erpInvoices") return [k, v.map((r) => (r !== null && typeof r === "object" ? shiftInvoice(r as Rec, offsetMs, months) : r))];
    if (k === "agreements") return [k, v.map((r) => (r !== null && typeof r === "object" ? shiftAgreement(r as Rec, offsetMs, months) : r))];
    return [k, shiftValue(v, offsetMs)];
  })) as T;
}
