// Composition root for data: the demo clock, the services and TanStack Query. The services are the demo ones, or the
// Kissflow ones when the page runs inside Kissflow (or ?data=kf in dev, through the dev proxy); see source.ts. Tests,
// the standalone demo and the presenter's Rehearsal choice inside Kissflow keep the demo services. Screens never know
// which: they read through the contract.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createDemoClock, type DemoClock } from "@/demo/clock";
import { ClockContext } from "./clock-context";
import type { Services } from "./contracts";
import { createDemoServices } from "./demo";
import type { BootResult } from "./kissflow/boot";
import type { HydrateProgress } from "./kissflow/hydrate";
import { LoadingScreen, type LoadingState } from "./kissflow/LoadingScreen";
import { rootsFor } from "./queryKeys";
import { currentDataSource, type DataSource } from "./source";

const ServicesContext = createContext<Services | null>(null);
const DemoClockContext = createContext<DemoClock | null>(null);
const DataSourceContext = createContext<DataSource>({ kind: "demo", why: "services given" });

function makeQueryClient(): QueryClient {
  // Data only changes through services writes, which invalidate precisely; never refetch on a timer or focus.
  return new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false, refetchOnWindowFocus: false } } });
}

function ReadyProvider({ children, services, clock }: { children: ReactNode; services: Services; clock: DemoClock }) {
  const [queryClient] = useState(makeQueryClient);
  useEffect(() => services.subscribe((change) => rootsFor(change.collections).forEach((root) => void queryClient.invalidateQueries({ queryKey: [root] }))), [services, queryClient]);
  useEffect(() => clock.subscribe(() => void queryClient.invalidateQueries({ queryKey: ["summary"] })), [clock, queryClient]);
  return (
    <QueryClientProvider client={queryClient}>
      <ServicesContext.Provider value={services}>
        <DemoClockContext.Provider value={clock}>
          <ClockContext.Provider value={clock}>{children}</ClockContext.Provider>
        </DemoClockContext.Provider>
      </ServicesContext.Provider>
    </QueryClientProvider>
  );
}

function DemoProvider({ children, services, clock }: { children: ReactNode; services?: Services; clock?: DemoClock }) {
  const [value] = useState(() => {
    const c = clock ?? createDemoClock();
    return { clock: c, services: services ?? createDemoServices({ clock: c }) };
  });
  return (
    <ReadyProvider services={value.services} clock={value.clock}>
      {children}
    </ReadyProvider>
  );
}

/**
 * Reads the live Kissflow app before the screens mount. The Kissflow world is the design-date world (Phase 5), so
 * the same demo clock applies: its whole-day offset shows it as today, exactly as the demo does.
 */
function KissflowProvider({ children, source, clock: given }: { children: ReactNode; source: "sdk" | "proxy"; clock?: DemoClock }) {
  const [clock] = useState(() => given ?? createDemoClock());
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState<LoadingState>({ phase: "connecting", transport: null, flows: [], error: null });
  const [ready, setReady] = useState<BootResult | null>(null);
  const [partial, setPartial] = useState<BootResult | null>(null);
  // One load per attempt, even when StrictMode runs the effect twice.
  const inflight = useRef<{ attempt: number; promise: Promise<BootResult> } | null>(null);

  useEffect(() => {
    let live = true;
    if (inflight.current === null || inflight.current.attempt !== attempt) {
      setLoading({ phase: "connecting", transport: null, flows: [], error: null });
      // Progress is not tied to one effect run: StrictMode's second run keeps the first run's load.
      const onProgress = (p: HydrateProgress) => setLoading((s) => ({ ...s, phase: "loading", flows: p.flows }));
      const onTransport = (label: string) => setLoading((s) => ({ ...s, transport: label }));
      inflight.current = { attempt, promise: import("./kissflow/boot").then((m) => m.bootKissflow(source, { clock, onProgress, onTransport })) };
    }
    inflight.current.promise.then(
      (r) => {
        if (!live) return;
        const failed = r.hydrated.flows.filter((f) => f.state === "failed");
        if (failed.length === 0) setReady(r);
        else {
          setPartial(r);
          setLoading((s) => ({ ...s, phase: "partial", flows: r.hydrated.flows }));
        }
      },
      (e: unknown) => {
        if (live) setLoading((s) => ({ ...s, phase: "failed", error: e instanceof Error ? e.message : String(e) }));
      }
    );
    return () => {
      live = false;
    };
  }, [attempt, source, clock]);

  if (ready !== null)
    return (
      <ReadyProvider services={ready.services} clock={clock}>
        {children}
      </ReadyProvider>
    );
  return <LoadingScreen state={loading} onRetry={() => setAttempt((a) => a + 1)} onContinue={() => setReady(partial)} />;
}

export function ServicesProvider({ children, services, clock }: { children: ReactNode; services?: Services; clock?: DemoClock }) {
  const [source] = useState<DataSource>(() => (services !== undefined ? { kind: "demo", why: "services given" } : currentDataSource()));
  return (
    <DataSourceContext.Provider value={source}>
      {source.kind === "demo" ? (
        <DemoProvider services={services} clock={clock}>
          {children}
        </DemoProvider>
      ) : (
        <KissflowProvider source={source.kind} clock={clock}>
          {children}
        </KissflowProvider>
      )}
    </DataSourceContext.Provider>
  );
}

/** Where the data came from and why (the presenter's data switch and the Rehearsal chip read it). */
export function useDataSource(): DataSource {
  return useContext(DataSourceContext);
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
