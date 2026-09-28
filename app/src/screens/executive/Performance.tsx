import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { MechanicReturns } from "../shared/MechanicReturns";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { formatCases, signedPct } from "../trade/reviews.logic";
import { PERFORMANCE_KEYS, performanceView, type PerformanceRow, type PerformanceView } from "./performance.logic";

const promotionLink = (id: string) => recordHref("executive", "promotion", id) ?? pagePath("executive", "promotions");

function ReviewedTable({ v }: { v: PerformanceView }) {
  const navigate = useNavigate();
  if (v.rows.length === 0) return <EmptyState title="Nothing reviewable yet" body="A promotion appears here once it has ended and the retailer's sell-out covers every week of its window." />;
  return (
    <DataTable<PerformanceRow>
      caption="Reviewable and closed promotions, most recently ended first"
      rows={v.rows}
      rowKey={(r) => r.id}
      onRowClick={(r) => navigate(promotionLink(r.id))}
      rowLabel={(r) => `Open ${r.name}`}
      columns={[
        {
          key: "name",
          header: "Promotion",
          cell: (r) => (
            <span className="block min-w-0">
              <span className="block truncate font-medium">{r.name}</span>
              <span className="block truncate text-xs text-muted">{r.partnerName} · {r.principalName}</span>
            </span>
          )
        },
        { key: "end", header: "Ended", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatDate(r.end)}</span> },
        { key: "spend", header: "Spend", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{formatAed(r.spend, { compact: true })}</span> },
        { key: "lift", header: "Gross uplift", align: "end", cell: (r) => <span className="tabular-nums">{signedPct(r.upliftPct)}</span> },
        { key: "net", header: "Net incremental", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{formatCases(r.netIncrementalUnits)} cases</span> },
        { key: "roi", header: "Margin return", align: "end", cell: (r) => <span className="tabular-nums">{signedPct(r.roi, 1)}</span> }
      ]}
    />
  );
}

/** Executive · Performance (analytics, depth): which promotions delivered, and which mechanic pays back. */
export default function Performance() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(PERFORMANCE_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : performanceView(slice.data, asOf)), [slice.data, asOf]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Which promotions delivered, and which mechanic pays back?"
        meta="Uplift, net incremental cases and margin return, computed now by the uplift engine from weekly sell-out"
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="Uplift engine" />
          </>
        }
      />
      <Loaded slice={state} label="Performance figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Performance figures"
            stats={[
              { label: "Reviewed promotions", value: String(v.stats.reviewed), note: "Ended, complete sell-out" },
              { label: "Average gross uplift", value: v.stats.avgNetUpliftPct === null ? "None yet" : signedPct(v.stats.avgNetUpliftPct), note: "Across reviewed promotions" },
              { label: "Net incremental", value: `${formatCases(v.stats.totalNetIncrementalUnits)} cases`, note: "Summed across reviewed promotions" },
              { label: "Spend reviewed", value: formatAed(v.stats.totalSpend, { compact: true }), note: `${v.stats.positiveRoi} of ${v.stats.reviewed} returned above cost` },
              { label: "Mechanics compared", value: String(v.mechanics.length), note: v.mechanics.length > 0 ? `Best: ${v.mechanics[0].name}` : "No spend to compare" }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Reviewed promotions" bodyClassName="p-0" actions={<RulesChip label="Uplift engine" />}>
        <Loaded slice={state} label="Reviewed promotions" skeleton={<Skeleton className="m-4 h-48" />}>
          {(v) => <ReviewedTable v={v} />}
        </Loaded>
      </Panel>
      <Panel title="Return by mechanic" actions={<RulesChip label="Uplift engine" />}>
        <Loaded slice={state} label="Return by mechanic" skeleton={<Skeleton className="h-40 w-full" />}>
          {(v) => <MechanicReturns rows={v.mechanics} />}
        </Loaded>
      </Panel>
    </div>
  );
}
