// The demo clock as React context. Kept apart from provider.tsx so UI components (AiCard) can read "now"
// without importing the demo implementation.
import { createContext, useContext, useSyncExternalStore } from "react";
import { toDubaiIso } from "@/lib/time";

export interface NowSource {
  now(): number;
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
 * The engines' `asOf`: demo "now" in canonical Dubai form, floored to the minute so views memoised on it stay
 * stable between renders within a minute and move when the presenter fast-forwards.
 */
export function useAsOf(): string {
  const now = useNow();
  return toDubaiIso(Math.floor(now / 60_000) * 60_000);
}
