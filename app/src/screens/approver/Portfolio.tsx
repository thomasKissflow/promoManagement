import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { formatAed, formatDate } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { cn } from "@/lib/cn";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { APPROVER_PORTFOLIO_KEYS, portfolioView, type PortfolioRow, type PortfolioView } from "./portfolio.logic";

const ME = ROLE_PERSON.approver;
const promotionLink = (id: string) => recordHref("approver", "promotion", id) ?? pagePath("approver", "portfolio");
type Filter = "all" | "above";

function PortfolioTable({ v, filter }: { v: PortfolioView; filter: Filter }) {
  const navigate = useNavigate();
  const rows = filter === "above" ? v.rows.filter((r) => r.aboveThreshold) : v.rows;
  if (rows.length === 0) return <EmptyState title="Nothing in the approved portfolio" body="Approved, scheduled and live promotions appear here with their value and dates." />;
  return (
    <DataTable<PortfolioRow>
      caption="The approved portfolio, largest value first"
      rows={rows}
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
              <span className="block truncate text-xs text-muted">{r.brandName} · {r.principalName}</span>
            </span>
          )
        },
        { key: "partner", header: "Retailer", hideOnMobile: true, cell: (r) => r.partnerName },
        { key: "window", header: "Window", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatDate(r.start)} to {formatDate(r.end)}</span> },
        { key: "value", header: "Value", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium">{formatAed(r.value)}</span> },
        { key: "stage", header: "Stage", align: "end", hideOnMobile: true, cell: (r) => <StatusChip>{r.statusLabel}</StatusChip> },
        { key: "threshold", header: "Authority", align: "end", cell: (r) => (r.aboveThreshold ? <StatusChip tone="attention">Above your threshold</StatusChip> : <StatusChip tone="neutral">Below</StatusChip>) }
      ]}
    />
  );
}

/** Approver · Portfolio (calendar, extra): the approved, scheduled and live portfolio, read-only, vs your threshold. */
export default function Portfolio() {
  const slice = useWorldSlice(APPROVER_PORTFOLIO_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : portfolioView(slice.data, ME)), [slice.data]);
  const state = { ...slice, data: view };
  const [filter, setFilter] = useState<Filter>("all");
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="The approved portfolio"
        meta="Every approved, scheduled and live promotion, and whether the authority matrix routes it to you"
        chips={<RulesChip label="Authority engine" />}
      />
      <Loaded slice={state} label="Portfolio figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Portfolio figures"
            stats={[
              { label: "Approved promotions", value: String(v.stats.total), note: formatAed(v.stats.value, { compact: true }) },
              { label: "Above your threshold", value: String(v.stats.above), note: formatAed(v.stats.aboveValue, { compact: true }) },
              { label: "Below your threshold", value: String(v.stats.below), note: formatAed(v.stats.belowValue, { compact: true }) }
            ]}
          />
        )}
      </Loaded>
      <Panel
        title="Portfolio"
        bodyClassName="p-0"
        actions={
          <div role="group" aria-label="Show" className="inline-flex rounded-control border border-border p-0.5">
            {(["all", "above"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn("min-h-7 rounded-[4px] px-2.5 text-sm font-medium transition-colors duration-150", filter === f ? "bg-primary-soft text-primary" : "text-muted hover:text-ink")}
              >
                {f === "all" ? "All" : "Above your threshold"}
              </button>
            ))}
          </div>
        }
      >
        <Loaded slice={state} label="Portfolio" skeleton={<Skeleton className="m-4 h-48" />}>
          {(v) => <PortfolioTable v={v} filter={filter} />}
        </Loaded>
      </Panel>
    </div>
  );
}
