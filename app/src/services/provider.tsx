// Composition root for data: the demo clock, the demo services and TanStack Query. Phase 6 swaps in the
// Kissflow implementation here; nothing else changes.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createDemoClock, type DemoClock } from "@/demo/clock";
import { ClockContext } from "./clock-context";
import type { Services } from "./contracts";
import { createDemoServices } from "./demo";
import { rootsFor } from "./queryKeys";

const ServicesContext = createContext<Services | null>(null);
const DemoClockContext = createContext<DemoClock | null>(null);

function makeQueryClient(): QueryClient {
  // Demo data only changes through services writes, which invalidate precisely; never refetch on a timer or focus.
  return new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false, refetchOnWindowFocus: false } } });
}

export function ServicesProvider({ children, services, clock }: { children: ReactNode; services?: Services; clock?: DemoClock }) {
  const [value] = useState(() => {
    const c = clock ?? createDemoClock();
    return { clock: c, services: services ?? createDemoServices({ clock: c }), queryClient: makeQueryClient() };
  });
  useEffect(() => value.services.subscribe((change) => rootsFor(change.collections).forEach((root) => void value.queryClient.invalidateQueries({ queryKey: [root] }))), [value]);
  useEffect(() => value.clock.subscribe(() => void value.queryClient.invalidateQueries({ queryKey: ["summary"] })), [value]);
  return (
    <QueryClientProvider client={value.queryClient}>
      <ServicesContext.Provider value={value.services}>
        <DemoClockContext.Provider value={value.clock}>
          <ClockContext.Provider value={value.clock}>{children}</ClockContext.Provider>
        </DemoClockContext.Provider>
      </ServicesContext.Provider>
    </QueryClientProvider>
  );
}

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (s === null) throw new Error("useServices must be used inside <ServicesProvider>");
  return s;
}

/** Presenter controls (fast-forward, reset). */
export function useDemoClock(): DemoClock {
  const c = useContext(DemoClockContext);
  if (c === null) throw new Error("useDemoClock must be used inside <ServicesProvider>");
  return c;
}
