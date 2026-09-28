// The demo clock (STORYLINE time model, CAFM D70). Real time plus a presenter fast-forward, and the offset that
// moves the seed world from its design instant onto today's calendar. Always labelled as a demo control in the UI.
import { browserStore, type KeyValueStore } from "@/lib/storage";
import { DAY_MS, dubaiDayIndex, toDubaiIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";

const FF_KEY = "pg.demo.fastForwardMs";

/**
 * Whole Dubai days between the design instant and real now. Whole days keep every seeded time of day
 * (overnight agent runs, 10:30 visits) and keep "today" meaning today; gaps between records are preserved exactly.
 */
export function worldOffsetMs(designNowIso: string, realNowMs: number): number {
  return (dubaiDayIndex(realNowMs) - dubaiDayIndex(Date.parse(designNowIso))) * DAY_MS;
}

export interface DemoClock {
  /** Demo "now" in ms: real time plus any fast-forward. */
  now(): number;
  nowIso(): string;
  /**
   * The un-forwarded "now": real time, with no presenter fast-forward (the world is already shifted onto today). Panels that
   * summarise activity from before the demo (overnight agent work, trailing-window totals) read this, never `now`,
   * so a presenter fast-forward does not empty or misdate them.
   */
  realNow(): number;
  realNowIso(): string;
  /** Fixed at load: how far the seed world is shifted. */
  readonly worldOffsetMs: number;
  fastForwardMs(): number;
  /** Presenter control: moves "now" forward (Act 9). Non-positive values are ignored. */
  fastForward(ms: number): void;
  /** Back to real time. */
  reset(): void;
  subscribe(listener: () => void): () => void;
}

export function createDemoClock(opts: { designNowIso?: string; realNow?: () => number; storage?: KeyValueStore } = {}): DemoClock {
  const realNow = opts.realNow ?? (() => Date.now());
  const storage = opts.storage ?? browserStore;
  const offset = worldOffsetMs(opts.designNowIso ?? DEMO_DESIGN_NOW, realNow());
  const stored = Number(storage.get(FF_KEY) ?? "0");
  let ff = Number.isFinite(stored) && stored > 0 ? stored : 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    now: () => realNow() + ff,
    nowIso: () => toDubaiIso(realNow() + ff),
    // The seed world is already shifted onto today (worldOffsetMs), so real time needs no offset of its own.
    realNow: () => realNow(),
    realNowIso: () => toDubaiIso(realNow()),
    worldOffsetMs: offset,
    fastForwardMs: () => ff,
    fastForward(ms: number) {
      if (!(ms > 0)) return;
      ff += ms;
      storage.set(FF_KEY, String(ff));
      emit();
    },
    reset() {
      ff = 0;
      storage.remove(FF_KEY);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
