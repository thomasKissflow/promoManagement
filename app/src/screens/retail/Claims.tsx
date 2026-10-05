import { useMemo } from "react";
import { Link } from "react-router-dom";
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
import { retailClaimRows, RETAIL_CLAIMS_KEYS, type RetailClaimRow } from "./claims.logic";

const creditNoteLink = (id: string) => recordHref("retail", "creditNote", id) ?? pagePath("retail", "credit-notes");

const columns: Column<RetailClaimRow>[] = [
  {
    key: "reference",
    header: "Reference",
    cell: (r) => (
      <span className="block min-w-0">
        <span className="block truncate font-mono text-xs">{r.claim.id}</span>
        <span className="block truncate text-xs text-muted">
          {formatDate(r.claim.receivedAt)}
          {r.channelLabel !== "" && ` · ${r.portal ? "Portal claim (you uploaded it)" : r.channelLabel}`}
        </span>
      </span>
    )
  },
  { key: "promotion", header: "Activity", hideOnMobile: true, cell: (r) => (r.promotionName === null ? <span className="text-muted">Not matched yet</span> : r.promotionName) },
  { key: "claimed", header: "Claimed", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.claimed, { compact: true })}</span> },
  { key: "validated", header: "Validated", align: "end", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatAed(r.validated, { compact: true })}</span> },
  { key: "disputed", header: "Disputed", align: "end", cell: (r) => <span className="whitespace-nowrap tabular-nums">{r.disputed > 0 ? formatAed(r.disputed, { compact: true }) : "—"}</span> },
  { key: "status", header: "Status", cell: (r) => <StatusChip tone={r.closed ? "proof" : r.disputed > 0 ? "attention" : "neutral"}>{r.statusLabel}</StatusChip> },
  {
    key: "creditNote",
    header: "Credit note",
    align: "end",
    cell: (r) =>
      r.creditNoteId === null ? (
        <span className="text-muted">—</span>
      ) : !r.creditNoteOpens ? (
        <span className="font-mono text-xs">{r.creditNoteId}</span>
      ) : (
        <Link to={creditNoteLink(r.creditNoteId)} onClick={(e) => e.stopPropagation()} className="font-mono text-xs text-primary hover:underline">
          {r.creditNoteId}
        </Link>
      )
  }
];

/** The retail partner's own deductions (Palmgate's scope, depth): reference and channel, activity, validated and disputed, where it stands, the credit note once posted. */
export default function Claims() {
  const slice = useWorldSlice(RETAIL_CLAIMS_KEYS);
  const { role } = useSession();
  const rows = useMemo(() => (slice.data === undefined ? undefined : retailClaimRows(slice.data, scopeFor(role, slice.data.people).partnerId ?? "")), [slice.data, role]);
  const state = { ...slice, data: rows };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Your claims" meta={rows === undefined ? "Loading" : `${rows.length} claims and debit notes you submitted, portal claims included`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Claims", value: String(v.length) },
              { label: "Being checked", value: String(v.filter((r) => !r.closed).length) },
              { label: "Claimed", value: formatAed(v.reduce((a, r) => a + r.claimed, 0), { compact: true }) },
              { label: "Validated", value: formatAed(v.reduce((a, r) => a + r.validated, 0), { compact: true }) },
              { label: "In dispute", value: formatAed(v.reduce((a, r) => a + r.disputed, 0), { compact: true }), note: `${formatAed(v.reduce((a, r) => a + r.posted, 0), { compact: true })} credited (posted)` }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Claims and debit notes" bodyClassName="p-0">
        <Loaded slice={state} label="Your claims" skeleton={<div className="p-4"><Skeleton className="h-64 w-full" /></div>}>
          {(v) => <DataTable caption="Your claims" rows={v} rowKey={(r) => r.claim.id} columns={columns} empty={<EmptyState title="No claims yet" body="Claims and debit notes you submit appear here once they are received." />} />}
        </Loaded>
      </Panel>
    </div>
  );
}
