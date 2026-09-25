// Small pure helpers shared by the 2C engines. No I/O and no clock: every "now" is passed in.
import type { CheckState, ClaimLine } from "@/domain/types";
import { DAY_MS, dubaiDayIndex, toDubaiIso } from "@/lib/time";

export const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** Rounds half away from zero to `dp` decimals (money to 2, shares to 4). */
export function round(x: number, dp = 0): number {
  const f = 10 ** dp;
  return (Math.sign(x) * Math.round(Math.abs(x) * f)) / f;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** A share as a whole percent for copy, e.g. 0.9708 → 97. */
export const pct = (share: number): number => Math.round(share * 100);

/**
 * Window ends are the last day, inclusive, stored as 00:00 of that day (2B convention).
 * An instant is inside when start ≤ t < end + 1 day.
 */
export function inWindow(iso: string, start: string, end: string): boolean {
  const t = Date.parse(iso);
  return t >= Date.parse(start) && t < Date.parse(end) + DAY_MS;
}

/** Sell-out convention (2B): a week counts toward a window when its weekStart falls inside it (inclusive days). */
export const weekInWindow = (weekStart: string, start: string, end: string): boolean => weekStart >= start && weekStart <= end;

/** 1970-01-01 (Dubai day 0) was a Thursday, so the Dubai day indexes ≡ 4 (mod 7) are Mondays. */
const MONDAY = 4;
const weekday = (iso: string): number => ((dubaiDayIndex(Date.parse(iso)) % 7) + 7) % 7;

/**
 * The days (00:00) from start to end, inclusive, that fall on the same weekday as `anchor`, a weekStart of the series
 * being counted (Mondays when there is no anchor). The demo world is re-dated to today by whole days, so a series'
 * week starts on the design Monday's weekday moved by that offset: count by the data's own weekday, never a fixed one.
 */
export function weekStartsIn(start: string, end: string, anchor?: string): string[] {
  const target = anchor === undefined ? MONDAY : weekday(anchor);
  const out: string[] = [];
  for (let d = dubaiDayIndex(Date.parse(start)); d <= dubaiDayIndex(Date.parse(end)); d += 1) {
    if (((d % 7) + 7) % 7 === target) out.push(`${toDubaiIso(d * DAY_MS).slice(0, 10)}T00:00:00+04:00`);
  }
  return out;
}

/** The Dubai Mondays (00:00) from start to end, inclusive days (an unshifted series' weekStarts). */
export const mondaysIn = (start: string, end: string): string[] => weekStartsIn(start, end);

/** Fractional days from a to b. */
export const daysBetween = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / DAY_MS;

/** True when [aStart, aEnd] and [bStart, bEnd] share at least one day (inclusive ends). */
export const periodsOverlap = (aStart: string, aEnd: string, bStart: string, bEnd: string): boolean => aStart <= bEnd && bStart <= aEnd;

/** Score of a check in the confidence formula: pass 1, warn 0.5, fail 0. */
export const CHECK_SCORE: Record<CheckState, number> = { pass: 1, warn: 0.5, fail: 0 };

/** "14,200" — thousands separators, no currency (formatAed stays in lib/format for the UI). */
export const n = (x: number): string => x.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** What is still to decide on a claim line: claimed − accepted − disputed − recovered − written off. Unrounded, the same sum as services/summary.ts. */
export function undecidedAmount(l: Pick<ClaimLine, "claimedAmount" | "acceptedAmount" | "disputedAmount" | "recoveredAmount" | "writtenOffAmount">): number {
  return l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;
}
