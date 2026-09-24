// Moves every date in a world (or any part of one) by the same offset, so relative gaps survive (CAFM D70).
// Every date is stored in canonical Dubai form (enforced by the integrity test), so a structural walk finds them all.
import { CANONICAL_ISO, shiftIso } from "@/lib/time";

function shiftValue(v: unknown, ms: number): unknown {
  if (typeof v === "string") return CANONICAL_ISO.test(v) ? shiftIso(v, ms) : v;
  if (Array.isArray(v)) return v.map((x) => shiftValue(x, ms));
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shiftValue(x, ms)]));
  return v;
}

/** Pure: returns a shifted deep copy and never mutates its input. */
export function shiftWorld<T>(value: T, offsetMs: number): T {
  return shiftValue(value, offsetMs) as T;
}
