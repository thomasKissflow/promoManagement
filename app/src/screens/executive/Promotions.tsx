import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { formatAed, formatDate } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { PROMOTIONS_PORTFOLIO_KEYS, promotionsPortfolioView, type PortfolioGroup, type PortfolioRow, type PortfolioView } from "./promotions.logic";

const promotionLink = (id: string) => recordHref("executive", "promotion", id) ?? pagePath("executive", "promotions");

function GroupTable({ g }: { g: PortfolioGroup }) {
  const navigate = useNavigate();
  return (
    <section aria-label={g.label} className="border-b border-border last:border-b-0">
      <h3 className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
        <span>
          {g.label} <span className="rounded-[4px] bg-bg px-1.5 font-medium normal-case tabular-nums">{g.rows.length}</span>
        </span>
        <span className="tabular-nums">{formatAed(g.budget, { compact: true })}</span>
      </h3>
      <DataTable<PortfolioRow>
        caption={g.label}
        rows={g.rows}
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
          { key: "budget", header: "Budget", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium">{formatAed(r.budget, { compact: true })}</span> },
          { key: "status", header: "Status", align: "end", cell: (r) => <StatusChip>{r.statusLabel}</StatusChip> }
        ]}
      />
    </section>
  );
}

function Body({ v }: { v: PortfolioView }) {
  if (v.groups.length === 0) return <EmptyState title="No promotions on record" body="Promotions built by Trade Marketing appear here, grouped by where they stand." />;
  return (
    <Panel title="The portfolio, by phase" bodyClassName="p-0">
      {v.groups.map((g) => (
        <GroupTable key={g.key} g={g} />
      ))}
    </Panel>
  );
}

/** Executive · Promotions (calendar, extra): the whole portfolio read-only, grouped by phase. */
export default function Promotions() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(PROMOTIONS_PORTFOLIO_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : promotionsPortfolioView(slice.data)), [slice.data]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="The promotion portfolio"
        meta="Every promotion, grouped by where it stands: planning through to review"
        chips={<StatusChip>{dataSource}</StatusChip>}
      />
      <Loaded slice={state} label="Portfolio figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Portfolio figures"
            stats={[
              { label: "Promotions", value: String(v.stats.total), note: `${formatAed(v.stats.budget, { compact: true })} planned budget` },
              { label: "In market now", value: String(v.stats.inMarket), note: "Approved, inside their window" },
              { label: "Awaiting a decision", value: String(v.stats.awaitingDecision), note: "Draft, sent back or at an approval step" },
              { label: "Rejected or withdrawn", value: String(v.stats.off), note: "Off the calendar" }
            ]}
          />
        )}
      </Loaded>
      <Loaded slice={state} label="The portfolio" skeleton={<Skeleton className="h-64 w-full" />}>
        {(v) => <Body v={v} />}
      </Loaded>
    </div>
  );
}
