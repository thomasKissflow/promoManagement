import { Link } from "react-router-dom";
import type { RoleKey } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { DataTable, type Column } from "@/ui/DataTable";
import { StatusChip } from "@/ui/StatusChip";
import { recordHref } from "../shared/links";
import { PostToErp } from "./PostToErp";
import { creditNoteVoid, type SettlementRow } from "./settlements.logic";

const POSTING = {
  queued: { tone: "attention", label: "Queued · simulated ERP" },
  parked: { tone: "attention", label: "Parked · posts at posting approval" },
  posted: { tone: "proof", label: "Posted · simulated ERP" },
  reversed: { tone: "critical", label: "Reversed · not posted" }
} as const;

export function PostingChip({ state }: { state: SettlementRow["posting"]["state"] }) {
  return <StatusChip tone={POSTING[state].tone}>{POSTING[state].label}</StatusChip>;
}

/** Settlements with their credit notes and ERP posting: the credit note opens as its document; queued rows carry the presenter's post. */
export function SettlementTable({ rows, role, showPartner, caption }: { rows: SettlementRow[]; role: RoleKey; showPartner: boolean; caption: string }) {
  const columns: Column<SettlementRow>[] = [
    {
      key: "cn",
      header: "Credit note",
      cell: (r) => {
        const cn = r.posting.creditNote;
        if (cn === null) return <span className="text-muted">None</span>;
        const href = recordHref(role, "creditNote", cn.id);
        return (
          <span className="block min-w-0">
            {href !== null ? (
              <Link to={href} className="whitespace-nowrap font-mono text-primary hover:underline">
                {cn.id}
              </Link>
            ) : (
              <span className="whitespace-nowrap font-mono">{cn.id}</span>
            )}
            <span className="block text-xs text-muted">{creditNoteVoid(r.posting) ? "Void" : "E-invoice style"}</span>
          </span>
        );
      }
    },
    {
      key: "settlement",
      header: "Settlement",
      hideOnMobile: true,
      cell: (r) => (
        <span className="block">
          <span className="whitespace-nowrap font-mono text-xs">{r.posting.settlement.id}</span>
          <span className="block whitespace-nowrap text-xs text-muted">
            {r.claimId} · {r.posting.settlement.allocations.length} {r.posting.settlement.allocations.length === 1 ? "line" : "lines"}
          </span>
        </span>
      )
    },
    ...(showPartner ? [{ key: "partner", header: "Retail partner", hideOnMobile: true, cell: (r: SettlementRow) => r.partnerName }] : []),
    { key: "amount", header: "Amount", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.posting.settlement.amount, { fils: true })}</span> },
    {
      key: "approved",
      header: "Settled",
      hideOnMobile: true,
      cell: (r) => (
        <span className="block text-sm">
          <span className="whitespace-nowrap tabular-nums">{formatDate(r.posting.settlement.approvedAt)}</span>
          <span className="block text-xs text-muted">{r.approvedByName}</span>
        </span>
      )
    },
    {
      key: "erp",
      header: "ERP posting",
      cell: (r) => (
        <span className="flex flex-col items-start gap-1">
          <PostingChip state={r.posting.state} />
          {r.posting.documentNo !== null && <span className="font-mono text-xs text-muted">{r.posting.documentNo}</span>}
          <PostToErp posting={r.posting} />
        </span>
      )
    }
  ];
  return <DataTable columns={columns} rows={rows} rowKey={(r) => r.posting.settlement.id} caption={caption} />;
}
