import { useMemo, useState } from "react";
import { FastForward, History } from "lucide-react";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { useDemoClock, useServices } from "@/services/provider";
import { Button } from "@/ui/Button";
import { StatusChip } from "@/ui/StatusChip";
import { act9State, runSimulation, simulationPlan, SIMULATED_LABEL, type SimResult } from "./fieldActivity.logic";

const SIM_KEYS = ["promotions", "stores", "storeVisits", "evidence", "people", "skus", "policies"] as const;

/**
 * Presenter only (Act 9): moves the demo clock into Ramadan Hydration 2027's window and writes the field activity that
 * would have happened by then, each record labelled "Simulated field activity". Never shown to a real user.
 */
export function FastForwardCard({ className }: { className?: string }) {
  const { presenter } = useSession();
  if (!presenter) return null;
  return <Card className={className} />;
}

function Card({ className }: { className?: string }) {
  const slice = useWorldSlice(SIM_KEYS);
  const asOf = useAsOf();
  const clock = useDemoClock();
  const services = useServices();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<SimResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const state = useMemo(() => (slice.data === undefined ? null : act9State(slice.data, asOf)), [slice.data, asOf]);
  if (state === null || state.kind === "missing") return null;
  const running = progress !== null && result === null && error === null;

  const run = async () => {
    if (slice.data === undefined || state.kind !== "ready") return;
    setError(null);
    setResult(null);
    setProgress({ done: 0, total: state.steps });
    try {
      // Land on the target instant, unless the demo is already on that day (moving back would put saved work in the future).
      if (asOf.slice(0, 10) !== state.target.slice(0, 10)) {
        clock.reset();
        const delta = Date.parse(state.target) - clock.now();
        if (delta > 0) clock.fastForward(delta);
      }
      const plan = simulationPlan(slice.data, state.promotion, state.target);
      setResult(await runSimulation(services, state.promotion, plan, (done, total) => setProgress({ done, total })));
    } catch (e) {
      setError(e);
    }
  };

  if (state.kind === "done") {
    return (
      <section aria-label="Presenter: demo clock" className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-panel border border-dashed border-primary/40 bg-primary-soft/40 px-3 py-2 text-sm", className)}>
        <StatusChip tone="primary" icon={<FastForward aria-hidden />}>
          Presenter only
        </StatusChip>
        <span className="min-w-48 flex-1">
          {result !== null
            ? `Simulated field activity written: ${result.photos} verified shelf photos, ${result.visitsPlanned} visits planned.`
            : `In the window of ${state.promotion.name}, with simulated field activity at 12 of the 14 stores.`}
        </span>
        <Button size="sm" variant="ghost" icon={<History />} onClick={() => clock.reset()}>
          Back to real time
        </Button>
      </section>
    );
  }
  return (
    <section aria-label="Presenter: demo clock" className={cn("min-w-0 space-y-2 rounded-panel border border-dashed border-primary/40 bg-primary-soft/40 p-3 text-sm", className)}>
      <header className="flex flex-wrap items-center gap-2">
        <StatusChip tone="primary" icon={<FastForward aria-hidden />}>
          Presenter only
        </StatusChip>
        <span className="font-medium">Act 9 · into the Ramadan window</span>
      </header>
      {state.kind === "not_approved" && (
        <>
          <p className="text-muted">{state.promotion.name} is not approved yet. Run Acts 6 to 8 first: submit it, approve it, and have Palmgate accept the terms.</p>
          <Button size="sm" icon={<FastForward />} disabled>
            Fast-forward into Ramadan
          </Button>
        </>
      )}
      {state.kind === "ended" && (
        <>
          <p className="text-muted">The demo clock is past the window of {state.promotion.name}.</p>
          <Button size="sm" icon={<History />} onClick={() => clock.reset()}>
            Back to real time
          </Button>
        </>
      )}
      {state.kind === "ready" && (
        <>
          <p className="text-muted">
            Moves the demo clock to {formatDateTime(state.target)}, five days before {state.promotion.name} ends, and writes what the field would have done by then: verified shelf photos at 12 of the 14 Palmgate stores, labelled &ldquo;{SIMULATED_LABEL.toLowerCase()}&rdquo;. Palmgate Al Barsha stays as today&apos;s visit; Palmgate Mirdif has no visit yet.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" icon={<FastForward />} loading={running} onClick={() => void run()}>
              Fast-forward to {formatDate(state.target)}
            </Button>
            {running && progress !== null && (
              <span role="status" className="text-xs text-muted tabular-nums">
                Writing simulated field activity · {progress.done} of {progress.total}
              </span>
            )}
          </div>
        </>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-critical-ink">
          Not saved: {errorMessage(error)}
        </p>
      )}
    </section>
  );
}
