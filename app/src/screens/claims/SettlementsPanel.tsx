import { useState } from "react";
import { Link } from "react-router-dom";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import type { Person, RoleKey } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { erpDocumentNo, postingOf } from "@/integrations/erp";
import { PostToErp } from "../settlements/PostToErp";
import { recordHref } from "../shared/links";
import { actorName } from "../shared/people";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import type { AgentSettlement, ClaimRecordView } from "./claimRecord.logic";

function UndoSettlement({ a }: { a: AgentSettlement }) {
  const [confirming, setConfirming] = useState(false);
  const write = useWrite((s, runId: string) => s.agents.undo(runId, { byPersonId: ROLE_PERSON.claims }));
  if (!a.undoable) return <SavedNote saved={write.saved} error={write.error} />;
  if (!confirming) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
        Reverse this settlement
      </Button>
    );
  }
  return (
    <div role="group" aria-label="Confirm the reversal" className="flex flex-wrap items-center gap-2 rounded-control border border-critical/25 bg-critical-soft px-3 py-2 text-sm">
      <span>
        Reverse {a.settlement.id} for {formatAed(a.settlement.amount, { fils: true })}? Credit note {a.settlement.creditNoteId} is voided and the accepted amount waits for a new settlement.
      </span>
      <Button size="sm" variant="danger" loading={write.pending} onClick={() => void write.run(a.run.id).then(() => setConfirming(false), () => undefined)}>
        Reverse
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Keep it
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function ApproveSettlement({ v, pending, onApprove }: { v: ClaimRecordView; pending: boolean; onApprove: () => void }) {
  const total = v.settleable.reduce((a, x) => a + x.amount, 0);
  return (
    <div className="space-y-2 rounded-panel border border-attention/40 bg-attention-soft p-3">
      <p className="text-sm font-medium">
        {formatAed(total, { fils: true })} accepted and not yet settled on {v.settleable.map((x) => x.lineId).join(", ")}
      </p>
      <p className="text-sm text-muted">Approving issues an e-invoice-style credit note and queues the posting to the simulated ERP.</p>
      <Button variant="primary" loading={pending} onClick={onApprove}>
        Approve settlement of {formatAed(total, { fils: true })}
      </Button>
    </div>
  );
}

/** The credit note opens as its e-invoice style document where the role has a route for it. */
function CreditNoteLink({ role, id }: { role: RoleKey; id: string }) {
  const href = recordHref(role, "creditNote", id);
  if (href === null) return <span className="font-mono text-xs">{id}</span>;
  return (
    <Link to={href} className="font-mono text-xs text-primary hover:underline">
      {id}
    </Link>
  );
}

/** Settlements and their credit notes; the Settler's settlements carry its undo while the ERP posting is queued. */
export function SettlementsPanel({ v, role, people }: { v: ClaimRecordView; role: RoleKey; people: readonly Person[] }) {
  // Held here, not in ApproveSettlement, so the read-back note stays once the approved amount leaves the list.
  const approve = useWrite((s, allocations: ClaimRecordView["settleable"]) => s.settlements.approve({ claimId: v.claim.id, allocations, by: actorFor("claims") }));
  return (
    <Panel title="Settlements and credit notes">
      <div className="space-y-3">
        {role === "claims" && v.settleable.length > 0 && <ApproveSettlement v={v} pending={approve.pending} onApprove={() => void approve.run(v.settleable).catch(() => undefined)} />}
        <SavedNote saved={approve.saved} error={approve.error} />
        {v.settlements.length === 0 && v.settleable.length === 0 && <p className="text-sm text-muted">Nothing settled on this claim yet.</p>}
        <ul className="space-y-2">
          {v.settlements.map(({ settlement: s, creditNote: cn, byAgent }) => {
            const agent = v.agentSettlements.find((a) => a.settlement.id === s.id);
            return (
              <li key={s.id} className="space-y-1.5 rounded-panel border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{s.id}</span>
                  <span className="font-medium tabular-nums">{formatAed(s.amount)}</span>
                  <StatusChip tone={s.status === "reversed" ? "critical" : "proof"}>{s.status === "reversed" ? "Reversed" : s.status === "posted" ? "Posted" : "Approved"}</StatusChip>
                  <StatusChip>{s.erpPosting === "posted" ? "Posted to ERP (simulated)" : "ERP posting queued (simulated)"}</StatusChip>
                  {s.erpPosting === "posted" && s.status !== "reversed" && <span className="font-mono text-xs text-muted">{erpDocumentNo(s.id)}</span>}
                </div>
                <p className="flex flex-wrap items-center gap-2 text-muted">
                  {byAgent && s.approvedBy.kind === "agent" ? <AgentChip name="Straight-Through Settler" kind="rules" /> : <span>{actorName(people, s.approvedBy)}</span>}
                  <span className="tabular-nums">{formatDateTime(s.approvedAt)}</span>
                  <span>
                    · {s.allocations.length} {s.allocations.length === 1 ? "line" : "lines"}
                  </span>
                  {cn !== null && (
                    <span>
                      · credit note <CreditNoteLink role={role} id={cn.id} />, e-invoice style, {cn.status === "void" ? "void" : "issued"}
                    </span>
                  )}
                </p>
                <PostToErp posting={postingOf(s, cn === null ? [] : [cn])} />
                {role === "claims" && agent !== undefined && <UndoSettlement a={agent} />}
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
