/** The instant the seed world is authored around. Every seed date is absolute and relative to this (STORYLINE time model). */
export const DEMO_DESIGN_NOW = "2026-09-24T09:00:00+04:00";
/** mulberry32 seed for every generated series. */
export const SEED = 20260924;
/** Bump when the seed changes shape: persisted demo snapshots from an older version are discarded. */
export const SEED_VERSION = 1;

/** A seed timestamp in canonical Dubai form: at("2026-07-01") → "2026-07-01T00:00:00+04:00". */
export function at(date: string, time = "00:00"): string {
  return `${date}T${time}:00+04:00`;
}
