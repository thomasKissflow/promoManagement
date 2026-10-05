// Posting rounds and credit notes on a deduction's record (rebase T3.4, design v2 §2.10, D54, D55, D67): what the
// Straight-Through Settler cleared for posting overnight (line decisions: it clears, it never posts, D29), what people
// accepted, and every posting set that carries the deduction's lines: posted, parked or reversed before posting, the
// pre-rebase ones labelled, every ERP number from the Simulated ERP.
import { Link } from "react-router-dom";
import type { RoleKey } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { recordHref } from "../shared/links";
import { ROUND_STATE_TONE, type ClaimRecordView } from "./claimRecord.logic";

function CreditNoteLink({ role, id }: { role: RoleKey; id: string }) {
  const href = recordHref(role, "creditNote", id);
  if (href === null) return <span className="font-mono text-xs">{id}</span>;
  return (
    <Link to={href} className="font-mono text-xs text-primary hover:underline">
      {id}
    </Link>
  );
}

export function PostingRoundsPanel({ v, role }: { v: ClaimRecordView; role: RoleKey }) {
  const s = v.clearedBySettler;
  const p = v.acceptedByPeople;
  return (
    <Panel title="Posting rounds and credit notes">
      <div className="space-y-3 text-sm">
        {s.lines > 0 && (
          <p className="flex flex-wrap items-center gap-2">
            <AgentChip name="Straight-Through Settler" kind="rules" />
            Cleared {s.lines} {s.lines === 1 ? "line" : "lines"} for posting · <span className="font-medium tabular-nums">{formatAed(s.amount)}</span>
            {s.at !== null && <span className="text-muted tabular-nums">· {formatDateTime(s.at)}</span>}
          </p>
        )}
        {p.lines > 0 && (
          <p className="text-muted">
            Accepted by people: {p.lines} {p.lines === 1 ? "line" : "lines"} · <span className="tabular-nums">{formatAed(p.amount)}</span>
          </p>
        )}
        <p className="text-xs text-muted">Cleared lines post in a round at posting approval, by a person in Commercial Finance (D29).</p>
        {v.rounds.length === 0 ? (
          <p className="text-muted">No posting round carries these lines yet.</p>
        ) : (
          <ul aria-label="Posting rounds" className="space-y-2">
            {v.rounds.map((r) => (
              <li key={r.settlement.id} className="space-y-1 rounded-panel border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{r.settlement.id}</span>
                  {r.round !== null && (
                    <span className="text-xs text-muted">
                      Round {r.round}
                      {r.attempt !== null && r.attempt > 1 ? ` · attempt ${r.attempt}` : ""}
                    </span>
                  )}
                  <span className="font-medium tabular-nums">{formatAed(r.here)}</span>
                  <StatusChip tone={ROUND_STATE_TONE[r.state]}>{r.label}</StatusChip>
                  {r.preRebase && r.state !== "legacy" && <StatusChip>Pre-rebase</StatusChip>}
                </div>
                <p className="text-muted">
                  {r.documents} {r.documents === 1 ? "document" : "documents"} · round total {formatAed(r.gross)} · credit note{" "}
                  {r.creditNoteVoid ? <span className="font-mono text-xs">{r.creditNoteId}</span> : <CreditNoteLink role={role} id={r.creditNoteId} />}
                  {r.creditNoteVoid ? ", void" : ", e-invoice style"} · <span className="tabular-nums">{formatDateTime(r.at)}</span>
                </p>
                {r.erpNumbers !== null && <p className="font-mono text-xs text-muted">Simulated ERP: {r.erpNumbers}</p>}
                {r.reversalReason !== null && <p className="text-xs text-muted">Reversed: {r.reversalReason}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
