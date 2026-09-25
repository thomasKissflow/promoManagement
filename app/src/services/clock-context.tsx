// The demo clock as React context. Kept apart from provider.tsx so UI components (AiCard) can read "now"
// without importing the demo implementation.
import { createContext, useContext, useSyncExternalStore } from "react";
import { toDubaiIso } from "@/lib/time";

export interface NowSource {
  now(): number;
  /** The un-forwarded "now": real time plus the world offset, with no presenter fast-forward. */
  realNow(): number;
  fastForwardMs(): number;
  subscribe(listener: () => void): () => void;
}

export const ClockContext = createContext<NowSource | null>(null);

const noSubscribe = () => () => undefined;

/** Demo "now" in ms; re-renders when the presenter fast-forwards or resets. Falls back to real time outside the provider. */
export function useNow(): number {
  const clock = useContext(ClockContext);
  useSyncExternalStore(clock?.subscribe ?? noSubscribe, () => clock?.fastForwardMs() ?? 0);
  return clock === null ? Date.now() : clock.now();
}

export function useClock(): NowSource | null {
  return useContext(ClockContext);
}

/**
 * The un-forwarded "now": real time plus the world offset, never the presenter fast-forward. Re-renders on the same
 * events as `useNow` (its value only moves with real time, but a subscriber needs a render to read the fresh value).
 */
export function useRealNow(): number {
  const clock = useContext(ClockContext);
  useSyncExternalStore(clock?.subscribe ?? noSubscribe, () => clock?.fastForwardMs() ?? 0);
  return clock === null ? Date.now() : clock.realNow();
}

/**
 * The engines' `asOf`: demo "now" in canonical Dubai form, floored to the minute so views memoised on it stay
 * stable between renders within a minute and move when the presenter fast-forwards.
 */
export function useAsOf(): string {
  const now = useNow();
  return toDubaiIso(Math.floor(now / 60_000) * 60_000);
}

/**
 * Like `useAsOf`, but never fast-forwarded (M9/D70): for panels that summarise activity from before the demo
 * (overnight agent work, trailing-window totals), so a presenter fast-forward does not empty or misdate them.
 */
export function useRealAsOf(): string {
  const now = useRealNow();
  return toDubaiIso(Math.floor(now / 60_000) * 60_000);
}
