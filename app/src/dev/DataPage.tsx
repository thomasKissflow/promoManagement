import { useState } from "react";
import { Link } from "react-router-dom";
import { COLLECTION_KEYS } from "@/domain/types";
import { formatDateTime } from "@/lib/format";
import { DAY_MS } from "@/lib/time";
import { useNow } from "@/services/clock-context";
import { useWorldSummary } from "@/services/hooks";
import { useDemoClock, useServices } from "@/services/provider";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { ErrorState } from "@/ui/ErrorState";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";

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
  const reset = async () => {
    setResetting(true);
    await services.reset();
    clock.reset();
    setResetting(false);
  };
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Demo data</h1>
        <StatusChip tone="neutral">Simulated · {services.kind} services</StatusChip>
        <Link to="/" className="ml-auto text-sm text-primary underline">
          Back to the app
        </Link>
      </header>
      <section aria-label="Demo clock" className="space-y-2 rounded-panel border border-border p-4 text-sm">
        <p>
          Demo time <span className="font-medium tabular-nums">{formatDateTime(new Date(now).toISOString())}</span> · world shifted by <span className="tabular-nums">{Math.round(clock.worldOffsetMs / DAY_MS)}</span> days · fast-forward <span className="tabular-nums">{Math.round(clock.fastForwardMs() / DAY_MS)}</span> days
        </p>
        <Button variant="danger" loading={resetting} onClick={() => void reset()}>
          Reset demo
        </Button>
      </section>
      <DataTable caption="Records per entity" columns={[{ key: "key", header: "Entity", cell: (r) => r.key }, { key: "count", header: "Records", align: "right", cell: (r) => <span className="tabular-nums">{r.count}</span> }]} rows={rows} rowKey={(r) => r.key} />
    </main>
  );
}
