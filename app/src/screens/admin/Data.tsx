import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleCheck, Database, PlugZap, TriangleAlert } from "lucide-react";
import { useSession } from "@/app/session";
import { useDataSourceLabel, useWorldSlice, useWorldSummary } from "@/services/hooks";
import { DataTable, type Column } from "@/ui/DataTable";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { worldIntegrity } from "@/services/integrity";
import { dataRows, DATA_KEYS, type DataRow } from "./data.logic";

const COLUMNS: Column<DataRow>[] = [
  { key: "key", header: "Collection", cell: (r) => <span className="font-mono text-xs">{r.key}</span> },
  { key: "count", header: "Records", align: "end", cell: (r) => <span className="tabular-nums">{r.count}</span> }
];

function Integrity() {
  const slice = useWorldSlice(DATA_KEYS);
  const errors = useMemo(() => (slice.data === undefined ? undefined : worldIntegrity(slice.data)), [slice.data]);
  return (
    <Panel title="Integrity check" actions={errors !== undefined && <StatusChip tone={errors.length === 0 ? "proof" : "critical"} icon={errors.length === 0 ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}>{errors.length === 0 ? "0 problems" : `${errors.length} problem${errors.length === 1 ? "" : "s"}`}</StatusChip>}>
      <Loaded slice={{ ...slice, data: errors }} label="Integrity check" skeleton={<Skeleton className="h-6 w-full" />}>
        {(errs) =>
          errs.length === 0 ? (
            <p className="text-sm text-muted">Every id resolves, every date is canonical Dubai time, and every stored amount adds up: the same check the demo store runs after every write.</p>
          ) : (
            <ul aria-label="Integrity problems" className="list-disc space-y-1 ps-5 text-sm text-critical-ink">
              {errs.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

function DevLinks() {
  const { presenter } = useSession();
  if (!presenter) return null;
  return (
    <Panel title="For the presenter">
      <ul className="space-y-2 text-sm">
        <li>
          <Link to="/dev/data" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
            <Database className="size-4" aria-hidden /> Demo data: the clock, reset and the data-source switch
          </Link>
        </li>
        <li>
          <Link to="/dev/kf" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
            <PlugZap className="size-4" aria-hidden /> Kissflow connection: transport, seeding and mapping
          </Link>
        </li>
      </ul>
    </Panel>
  );
}

function Counts() {
  const summary = useWorldSummary();
  return (
    <Panel title="Records per collection" bodyClassName="p-0">
      <Loaded slice={summary} label="Record counts" skeleton={<div className="p-4"><Skeleton className="h-64 w-full" /></div>}>
        {(s) => <DataTable columns={COLUMNS} rows={dataRows(s.counts)} rowKey={(r) => r.key} caption="Records per collection" />}
      </Loaded>
    </Panel>
  );
}

function Summary() {
  const summary = useWorldSummary();
  return (
    <Loaded slice={summary} label="Data figures" skeleton={<Skeleton className="h-16 w-full" />}>
      {(s) => {
        const total = Object.values(s.counts).reduce((a, b) => a + b, 0);
        return (
          <StatStrip
            label="Data figures"
            stats={[
              { label: "Collections", value: String(Object.keys(s.counts).length) },
              { label: "Records in all", value: total.toLocaleString("en-US") },
              { label: "Promotions", value: String(s.counts.promotions) },
              { label: "Claims", value: String(s.counts.claims) },
              { label: "Agent runs", value: String(s.counts.agentRuns) }
            ]}
          />
        );
      }}
    </Loaded>
  );
}

/** Admin · Data health (directory, extra): records per collection, the data source, and a re-run integrity check. */
export default function Data() {
  const dataSource = useDataSourceLabel();
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Data" meta="Where the app's records live right now, and whether they hang together." chips={<StatusChip>{dataSource}</StatusChip>} />
      <Summary />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          <Counts />
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Integrity />
          <DevLinks />
        </div>
      </div>
    </div>
  );
}
