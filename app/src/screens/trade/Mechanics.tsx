import { useMemo } from "react";
import { formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { mechanicRows, MECHANICS_KEYS, type MechanicRow } from "./mechanics.logic";

const signedPct = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}${formatPct(Math.abs(x), 1)}`;

const columns: Column<MechanicRow>[] = [
  {
    key: "name",
    header: "Mechanic",
    cell: (r) => (
      <span className="block min-w-0">
        <span className="block truncate font-medium">{r.mechanic.name}</span>
        <span className="block truncate text-xs text-muted">{r.rule}</span>
      </span>
    )
  },
  { key: "qty", header: "Counted in", hideOnMobile: true, cell: (r) => r.qtyUnit },
  { key: "evidence", header: "Evidence", hideOnMobile: true, cell: (r) => <StatusChip>{r.evidenceLabel}</StatusChip> },
  { key: "used", header: "Where used", align: "end", cell: (r) => <span className="tabular-nums">{r.usedIn} {r.usedIn === 1 ? "promotion" : "promotions"}</span> },
  {
    key: "cases",
    header: "Return per AED 1,000",
    align: "end",
    cell: (r) => (r.casesPerThousand === null ? <span className="text-muted">Not yet reviewed</span> : <span className="font-medium tabular-nums">{r.casesPerThousand.toFixed(1)} cases</span>)
  },
  { key: "roi", header: "Margin return", align: "end", hideOnMobile: true, cell: (r) => (r.roi === null ? <span className="text-muted">—</span> : <span className="tabular-nums">{signedPct(r.roi)}</span>) }
];

/** Trade Marketing's mechanics master (extra): every mechanic's claim rule, where it is used, and its measured return. */
export default function Mechanics() {
  const slice = useWorldSlice(MECHANICS_KEYS);
  const asOf = useAsOf();
  const rows = useMemo(() => (slice.data === undefined ? undefined : mechanicRows(slice.data, asOf)), [slice.data, asOf]);
  const state = { ...slice, data: rows };
  const reviewed = rows?.filter((r) => r.casesPerThousand !== null).length ?? 0;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Mechanics" meta={rows === undefined ? "Loading" : `${rows.length} mechanics · ${reviewed} with a measured return`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Mechanics", value: String(v.length) },
              { label: "In use", value: String(v.filter((r) => r.usedIn > 0).length) },
              { label: "With a measured return", value: String(v.filter((r) => r.casesPerThousand !== null).length), note: "From reviewed, ended promotions" },
              { label: "Best return", value: v[0] === undefined ? "—" : `${Math.max(...v.map((r) => r.casesPerThousand ?? -Infinity)).toFixed(1)} cases`, note: "Per AED 1,000 of spend" }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Mechanics master" bodyClassName="p-0">
        <Loaded slice={state} label="Mechanics" skeleton={<div className="p-4"><Skeleton className="h-64 w-full" /></div>}>
          {(v) => <DataTable caption="Mechanics" rows={v} rowKey={(r) => r.mechanic.id} columns={columns} empty={<EmptyState title="No mechanics on record" />} />}
        </Loaded>
      </Panel>
      <p className="text-xs text-muted">Return = incremental cases sold per AED 1,000 of spend, pooled over every reviewable promotion that used the mechanic (2C uplift engine). It appears once a promotion using it has run its course and its sell-out can be baselined; it is never estimated ahead of that.</p>
    </div>
  );
}
