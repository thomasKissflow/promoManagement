// Shown while the app reads the live Kissflow app: per-flow progress, and per-flow errors stated as they are.
// A failed flow never silently becomes an empty list: the presenter retries, continues with what loaded, or opens demo data.
import { CircleCheck, CircleDashed, CircleX, LoaderCircle, RotateCw } from "lucide-react";
import { Button } from "@/ui/Button";
import { KissflowMark } from "@/ui/KissflowLogo";
import { StatusChip } from "@/ui/StatusChip";
import type { FlowLoad } from "./hydrate";

export interface LoadingState {
  phase: "connecting" | "loading" | "partial" | "failed";
  transport: string | null;
  flows: FlowLoad[];
  error: string | null;
}

function FlowIcon({ f }: { f: FlowLoad }) {
  if (f.state === "done" || f.state === "cached") return <CircleCheck className="size-4 text-proof" aria-hidden />;
  if (f.state === "restricted") return <CircleDashed className="size-4 text-muted" aria-hidden />;
  if (f.state === "failed") return <CircleX className="size-4 text-critical-ink" aria-hidden />;
  if (f.state === "loading") return <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden />;
  return <CircleDashed className="size-4 text-muted" aria-hidden />;
}

const stateLabel: Record<FlowLoad["state"], string> = { waiting: "waiting", loading: "reading", done: "read", cached: "from this session", restricted: "not shared with this role", failed: "failed" };

export function LoadingScreen({ state, onRetry, onContinue }: { state: LoadingState; onRetry: () => void; onContinue: () => void }) {
  const done = state.flows.filter((f) => f.state === "done" || f.state === "cached" || f.state === "restricted" || f.state === "failed").length;
  const failed = state.flows.filter((f) => f.state === "failed");
  const rows = state.flows.reduce((a, f) => a + f.rows, 0);
  const pct = state.flows.length === 0 ? 0 : Math.round((done / state.flows.length) * 100);
  const demoHref = `${window.location.pathname}?data=demo${window.location.hash}`;
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-5 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <KissflowMark size={28} />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-ink">{state.phase === "failed" ? "Kissflow could not be read" : state.phase === "partial" ? "Some Kissflow data did not load" : "Loading Promotion Governance from Kissflow"}</h1>
          <p className="text-sm text-muted">{state.transport ?? (state.phase === "failed" ? "Not connected" : "Connecting to Kissflow…")}</p>
        </div>
      </header>

      {state.phase !== "failed" && state.flows.length > 0 && (
        <div role="progressbar" aria-label="Flows read" aria-valuemin={0} aria-valuemax={state.flows.length} aria-valuenow={done} className="space-y-1.5">
          <div className="h-2 overflow-hidden rounded-full bg-surface">
            <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-sm text-muted tabular-nums">
            {done} of {state.flows.length} flows · {rows.toLocaleString("en")} records
          </p>
        </div>
      )}

      {(state.phase === "failed" || state.phase === "partial") && (
        <section role="alert" className="space-y-3 rounded-panel border border-critical/25 bg-critical-soft p-4">
          <p className="text-sm text-ink">
            {state.phase === "failed"
              ? state.error
              : `${failed.length} of ${state.flows.length} flows failed. Screens that need them would show missing records, so nothing is hidden: retry, continue with what loaded, or use demo data.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<RotateCw />} onClick={onRetry}>
              Retry
            </Button>
            {state.phase === "partial" && <Button onClick={onContinue}>Continue with what loaded</Button>}
            <a href={demoHref} className="inline-flex min-h-8 items-center rounded-control px-3 text-sm font-medium text-primary underline">
              Open demo data instead
            </a>
          </div>
        </section>
      )}

      {state.flows.length > 0 && (
        <ul aria-label="Kissflow flows" className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {state.flows.map((f) => (
            <li key={f.key} className="flex min-w-0 items-start gap-2 py-0.5">
              <span className="mt-0.5">
                <FlowIcon f={f} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-ink">{f.name}</span>
                  <span className="ms-auto shrink-0 tabular-nums text-muted">{f.rows > 0 ? f.rows.toLocaleString("en") : ""}</span>
                  {f.state === "failed" ? <StatusChip tone="critical">failed</StatusChip> : <span className="sr-only">{stateLabel[f.state]}</span>}
                </span>
                {f.error !== null && <span className="block break-words text-xs text-critical-ink">{f.error}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
