import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatDate } from "@/lib/format";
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
import { statementsView, STATEMENTS_KEYS, type StatementRow } from "./statements.logic";

const packLink = (id: string) => recordHref("principal", "claimPack", id) ?? pagePath("principal", "claim-packs");

const STATUS_TONE: Record<string, "neutral" | "attention" | "proof" | "critical" | "primary"> = {
  Submitted: "attention",
  "Awaiting confirmation": "attention",
  Confirmed: "primary",
  Disputed: "critical",
  Paid: "proof",
  Withdrawn: "neutral"
};

const columns: Column<StatementRow>[] = [
  {
    key: "pack",
    header: "Claim pack",
    cell: (r) => (
      <span className="block min-w-0">
        <span className="block truncate font-medium">{r.row.promotionNames.join(", ")}</span>
        <span className="block truncate text-xs text-muted">
          <span className="font-mono">{r.row.pack.id}</span> · {r.periodLabel}
        </span>
      </span>
    )
  },
  { key: "status", header: "Status", cell: (r) => <StatusChip tone={STATUS_TONE[r.statusLabel] ?? "neutral"}>{r.statusLabel}</StatusChip> },
  { key: "claimed", header: "Claimed", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.row.amount, { compact: true })}</span> },
  { key: "paid", header: "Paid", align: "end", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap tabular-nums">{r.paid > 0 ? formatAed(r.paid, { compact: true }) : "—"}</span> },
  { key: "outstanding", header: "Outstanding", align: "end", cell: (r) => <span className="whitespace-nowrap tabular-nums">{r.outstanding > 0 ? formatAed(r.outstanding, { compact: true }) : "—"}</span> },
  {
    key: "payment",
    header: "Payment",
    hideOnMobile: true,
    cell: (r) => (r.reference === null ? <span className="text-muted">—</span> : <span className="whitespace-nowrap text-xs text-muted">{r.reference} · {formatDate(r.paidAt as string)}</span>)
  }
];

/** The brand owner's statement (Halden's scope, depth): claim packs and payments by period. */
export default function Statements() {
  const slice = useWorldSlice(STATEMENTS_KEYS);
  const { role } = useSession();
  const navigate = useNavigate();
  const view = useMemo(() => (slice.data === undefined ? undefined : statementsView(slice.data, scopeFor(role, slice.data.people))), [slice.data, role]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Statement" meta={view === undefined ? "Loading" : `${view.rows.length} ${view.rows.length === 1 ? "claim pack" : "claim packs"}, claimed spend to paid`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Claimed", value: formatAed(v.claimed, { compact: true }) },
              { label: "Confirmed", value: formatAed(v.confirmed, { compact: true }) },
              { label: "Disputed", value: formatAed(v.disputed, { compact: true }) },
              { label: "Paid", value: formatAed(v.paid, { compact: true }) },
              { label: "Outstanding", value: formatAed(v.outstanding, { compact: true }) }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Claim packs and payments" bodyClassName="p-0">
        <Loaded slice={state} label="Your statement" skeleton={<div className="p-4"><Skeleton className="h-64 w-full" /></div>}>
          {(v) => (
            <DataTable
              caption="Your statement"
              rows={v.rows}
              rowKey={(r) => r.row.pack.id}
              onRowClick={(r) => navigate(packLink(r.row.pack.id))}
              rowLabel={(r) => `Open claim pack ${r.row.pack.id}`}
              columns={columns}
              empty={<EmptyState title="No claim packs yet" body="Claim packs raised against your envelopes appear here once Crescent Bay submits one." />}
            />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
