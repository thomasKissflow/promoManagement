// Value decoders: a raw Kissflow field value → the World's form. The exact inverse of the seeding transforms in
// tooling/kf/seed/mapping.mjs (TRANSFORMS): blank is omitted there, so a missing or empty value reads as null here.
import { toDubaiIso } from "@/lib/time";
import type { KfRow } from "./transport";

/** Kissflow returns "" for a field someone emptied and omits one never filled: both read as null. */
export function text(v: unknown): string | null {
  if (typeof v === "string") return v.trim() === "" ? null : v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

/** Numbers arrive as numbers; tolerate numeric strings (Currency-style "804973 AED" is not used by this blueprint). */
export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim().split(/\s+/)[0]);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Money: whole fils, as the seed writes it (mapping `aed`). */
export function aed(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n * 100) / 100;
}

/** Percentage points (the `_Pct` fields hold 6 for 6 %) → the World's fraction (0.06). */
export function pct(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n * 1e6) / 1e8;
}

export function bool(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  if (v === "true" || v === 1) return true;
  if (v === "false" || v === 0) return false;
  return null;
}

/** A Reference arrives as { _id, Name, …lookups } (or, from some list shapes, a one-element array of those). */
export function refId(v: unknown): string | null {
  if (Array.isArray(v)) return v.length > 0 ? refId(v[0]) : null;
  if (v === null || typeof v !== "object") return null;
  const id = (v as { _id?: unknown })._id;
  return typeof id === "string" && id !== "" ? id : null;
}

/** A Kissflow Date ("2026-07-01", the Dubai calendar day) → canonical Dubai "2026-07-01T00:00:00+04:00". */
export function date(v: unknown): string | null {
  const s = text(v);
  if (s === null) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (m === null) return null;
  // A full timestamp in a Date column (not expected) is read as its Dubai calendar day.
  if (s.length > 10) {
    const ms = Date.parse(s);
    return Number.isNaN(ms) ? `${m[1]}T00:00:00+04:00` : `${toDubaiIso(ms).slice(0, 10)}T00:00:00+04:00`;
  }
  return `${m[1]}T00:00:00+04:00`;
}

/**
 * A Kissflow DateTime (stored UTC, "2026-05-10T12:00:00Z", written without milliseconds; a read may carry them or an
 * offset) → canonical Dubai "2026-05-10T16:00:00+04:00". Sub-second parts are dropped, as the seed never has them.
 */
export function dateTime(v: unknown): string | null {
  const s = text(v);
  if (s === null) return null;
  const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00+04:00` : s);
  if (Number.isNaN(ms)) return null;
  return toDubaiIso(Math.floor(ms / 1000) * 1000);
}

/** A `… JSON` text field (Checklist JSON, Thread JSON, …): parsed, or null when blank or unreadable. */
export function json<T>(v: unknown): T | null {
  const s = text(v);
  if (s === null) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

/** Comma-separated soft keys ("st-a, st-b") → ["st-a", "st-b"]. */
export function codes(v: unknown): string[] {
  const s = text(v);
  return s === null ? [] : s.split(",").map((x) => x.trim()).filter((x) => x !== "");
}

/** "PRM-2026-0142-L1 · Price-off · …" → "PRM-2026-0142-L1": titles carry the seed id first (mapping conventions). */
export function leadId(v: unknown): string | null {
  const s = text(v);
  if (s === null) return null;
  const head = s.split(" · ")[0]?.trim();
  return head === undefined || head === "" ? null : head;
}

/** Inverts a seed → Kissflow vocabulary (mapping.mjs `V`). The first seed value wins where two share an item. */
export function invert<K extends string>(vocab: Record<K, string>): (v: unknown) => K | null {
  const back = new Map<string, K>();
  for (const [k, label] of Object.entries(vocab) as Array<[K, string]>) if (!back.has(label)) back.set(label, k);
  return (v) => {
    const s = text(v);
    return s === null ? null : (back.get(s) ?? null);
  };
}

/** Field access on a row, so the inverse reads like the mapping: f(row)("Promotion_Title"). */
export const field = (row: KfRow) => (id: string): unknown => row[id];

/** A Multiselect: a string array (a comma-separated string is tolerated) → its items; blank → []. */
export function multi(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => text(x)).filter((x): x is string => x !== null);
  return codes(v);
}

/** "le-main · Crescent Bay Distribution" → "Crescent Bay Distribution": what follows the id a configuration title leads with. */
export function afterLead(v: unknown): string {
  const s = text(v);
  return s === null ? "" : s.split(" · ").slice(1).join(" · ");
}
