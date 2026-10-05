import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { principalPromotionsView, PRINCIPAL_PROMOTIONS_KEYS, type PrincipalPromotionRow } from "./promotions.logic";

const promotionLink = (id: string) => recordHref("principal", "promotion", id) ?? pagePath("principal", "promotions");

/** Tone by where the activity stands on the spine (stage-code groups, D62). */
const GROUP_TONE: Record<PrincipalPromotionRow["group"], "neutral" | "attention" | "proof" | "primary"> = {
  in_progress: "neutral", at_approval: "attention", scheduled: "proof", in_market: "proof", finance: "primary", posting: "primary", principal_acceptance: "attention", review: "neutral", closed: "neutral", off: "neutral"
};

const columns: Column<PrincipalPromotionRow>[] = [
  {
    key: "name",
    header: "Promotion",
    cell: (r) => (
      <span className="block min-w-0">
        <span className="block truncate font-medium">{r.promotion.name}</span>
        <span className="block truncate text-xs text-muted">
          {r.brandName} · <span className="font-mono">{r.promotion.id}</span>
        </span>
      </span>
    )
  },
  { key: "partner", header: "Retailer", hideOnMobile: true, cell: (r) => r.partnerName },
  {
    key: "dates",
    header: "Dates",
    hideOnMobile: true,
    cell: (r) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(r.promotion.start)} – {formatDate(r.promotion.end)}
      </span>
    )
  },
  { key: "status", header: "Status", cell: (r) => <StatusChip tone={GROUP_TONE[r.group]}>{r.statusLabel}</StatusChip> },
  { key: "budget", header: "Budget", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.promotion.plannedSpend, { compact: true })}</span> }
];

/** The brand owner's own promotions (Halden's scope, depth): every promotion its envelopes fund, read only. */
export default function Promotions() {
  const slice = useWorldSlice(PRINCIPAL_PROMOTIONS_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const navigate = useNavigate();
  const view = useMemo(() => (slice.data === undefined ? undefined : principalPromotionsView(slice.data, asOf, scopeFor(role, slice.data.people).principalId ?? "")), [slice.data, asOf, role]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Your promotions" meta={view === undefined ? "Loading" : `${view.rows.length} promotions funded by your envelopes`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Promotions", value: String(v.rows.length) },
              { label: "In market now", value: String(v.inMarket) },
              { label: "Upcoming", value: String(v.upcoming) },
              { label: "Total budget", value: formatAed(v.totalBudget, { compact: true }) }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Promotions" bodyClassName="p-0">
        <Loaded slice={state} label="Your promotions" skeleton={<div className="p-4"><Skeleton className="h-64 w-full" /></div>}>
          {(v) => (
            <DataTable
              caption="Your promotions"
              rows={v.rows}
              rowKey={(r) => r.promotion.id}
              onRowClick={(r) => navigate(promotionLink(r.promotion.id))}
              rowLabel={(r) => `Open ${r.promotion.name}`}
              columns={columns}
              empty={<EmptyState title="No promotions yet" body="Promotions funded by your envelopes appear here once Crescent Bay drafts one." />}
            />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
