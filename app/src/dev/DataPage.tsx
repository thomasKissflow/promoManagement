import { useState } from "react";
import { Link } from "react-router-dom";
import { COLLECTION_KEYS } from "@/domain/types";
import { formatDateTime } from "@/lib/format";
import { useNow } from "@/services/clock-context";
import { useWorldSummary } from "@/services/hooks";
import { useDemoClock, useServices } from "@/services/provider";
import { GuideButton } from "@/shell/GuideButton";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { ErrorState } from "@/ui/ErrorState";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { clockReadout, reanchorWarning, withBusy } from "./dataPage.logic";

/** Developer view of the data world: record counts per entity, the demo clock and Reset demo. */
export default function DataPage() {
  const summary = useWorldSummary();
  const services = useServices();
  const clock = useDemoClock();
  const now = useNow();
  const [resetting, setResetting] = useState(false);
  if (summary.isPending) return <PageSkeleton />;
  if (summary.isError) return <ErrorState title="The demo data could not load" body="Reload the page. If it keeps failing, clear this site's storage." onAction={() => window.location.reload()} />;
  const rows = COLLECTION_KEYS.map((key) => ({ key, count: summary.data.counts[key] }));
  const reset = () =>
    withBusy(setResetting, async () => {
      await services.reset();
      clock.reset();
    });
  const readout = clockReadout(clock.worldOffsetMs, clock.fastForwardMs());
  const warning = reanchorWarning(clock.worldOffsetMs);
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Demo data</h1>
        <StatusChip tone="neutral">Simulated · {services.kind} services</StatusChip>
        <span className="ms-auto" />
        <GuideButton />
        <Link to="/" className="text-sm text-primary underline">
          Back to the app
        </Link>
      </header>
      <section aria-label="Demo clock" className="space-y-2 rounded-panel border border-border p-4 text-sm">
        <p>
          Demo time <span className="font-medium tabular-nums">{formatDateTime(new Date(now).toISOString())}</span> · world shifted by <span className="tabular-nums">{readout.shifted}</span> · fast-forward <span className="tabular-nums">{readout.fastForward}</span>
        </p>
        {warning !== null && (
          <p role="status" className="flex flex-wrap items-center gap-2">
            <StatusChip tone="attention">Re-anchor</StatusChip>
            {warning}
          </p>
        )}
        <Button variant="danger" loading={resetting} onClick={() => void reset()}>
          Reset demo
        </Button>
      </section>
      <DataTable caption="Records per entity" columns={[{ key: "key", header: "Entity", cell: (r) => r.key }, { key: "count", header: "Records", align: "end", cell: (r) => <span className="tabular-nums">{r.count}</span> }]} rows={rows} rowKey={(r) => r.key} />
    </main>
  );
}
