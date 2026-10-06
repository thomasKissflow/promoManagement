import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { formatAed, formatDateTime } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { APPROVER_HISTORY_KEYS, historyView, type HistoryRow, type HistoryView } from "./history.logic";

const ME = ROLE_PERSON.approver;
const promotionLink = (id: string) => recordHref("approver", "promotion", id) ?? pagePath("approver", "portfolio");
const DECISION_TONE: Record<HistoryRow["decision"], Tone> = { approved: "proof", approved_with_note: "proof", sent_back: "attention", rejected: "critical" };

function HistoryTable({ v }: { v: HistoryView }) {
  const navigate = useNavigate();
  if (v.rows.length === 0) return <EmptyState title="No authority decisions yet" body="Promotions you approve, send back or reject at the authority step appear here." />;
  return (
    <DataTable<HistoryRow>
      caption="Your authority decisions, newest first"
      rows={v.rows}
      rowKey={(r) => `${r.promotionId}:${r.reapproval ? "r" : "l"}${r.level ?? "a"}:${r.at}`}
      onRowClick={(r) => navigate(promotionLink(r.promotionId))}
      rowLabel={(r) => `Open ${r.name}`}
      columns={[
        {
          key: "name",
          header: "Promotion",
          cell: (r) => (
            <span className="block min-w-0">
              <span className="block truncate font-medium">{r.name}</span>
              <span className="block truncate text-xs text-muted">{r.partnerName}</span>
            </span>
          )
        },
        { key: "at", header: "Decided", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatDateTime(r.at)}</span> },
        { key: "value", header: "Value", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium">{formatAed(r.value)}</span> },
        { key: "outcome", header: "Outcome", align: "end", cell: (r) => <StatusChip tone={DECISION_TONE[r.decision]}>{r.outcome}</StatusChip> },
        { key: "note", header: "Note", hideOnMobile: true, cell: (r) => <span className="block max-w-64 truncate text-muted">{r.note ?? "—"}</span> }
      ]}
    />
  );
}

/** Approver · History (directory, depth): the authority-step decisions this approver has made, from the record. */
export default function History() {
  const slice = useWorldSlice(APPROVER_HISTORY_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : historyView(slice.data, ME)), [slice.data]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Your decisions at the authority step"
        meta="Every promotion you have approved, sent back or rejected: the approval levels you decided as the approver of record, and the authority step before the rebase"
        chips={<RulesChip label="Stored decisions" />}
      />
      <Loaded slice={state} label="Decision history figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Decision history figures"
            stats={[
              { label: "Decisions made", value: String(v.stats.decided), note: `${formatAed(v.stats.value, { compact: true })} decided` },
              { label: "Approved", value: String(v.stats.approved), note: "Including approved with a note" },
              { label: "Sent back", value: String(v.stats.sentBack), note: "For rework" },
              { label: "Rejected", value: String(v.stats.rejected), note: "Envelope released" }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Decisions" bodyClassName="p-0">
        <Loaded slice={state} label="Decisions" skeleton={<Skeleton className="m-4 h-48" />}>
          {(v) => <HistoryTable v={v} />}
        </Loaded>
      </Panel>
    </div>
  );
}
