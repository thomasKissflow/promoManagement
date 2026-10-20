// Write-off approvals (rebase Phase 4; design §2.7 step 5, BR8): a deduction closed with a write-off waits at
// "Write-off approval" for Commercial Finance; approving completes it with the note. A person approves (no agent, D29).
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCheck, Stamp } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { claimRemainder } from "@/domain/engines";
import type { Claim, DeductionFields } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";

const ME = ROLE_PERSON.finance;
const KEYS = ["claims", "people", "retailPartners", "promotions"] as const;

function WriteOff({ c, partner, claimedTo, onDone }: { c: Claim & { deduction: DeductionFields }; partner: string; claimedTo: string | null; onDone: (s: string) => void }) {
  const noteId = useId();
  const [note, setNote] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const write = useWrite((s, x: string) => s.claims.decideWriteOff(c.id, { byPersonId: ME, note: x }));
  const d = c.deduction;
  return (
    <li aria-label={`Write-off ${c.id}`} className="space-y-2 rounded-panel border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={recordPath("claims", "inbox", c.id)} className="font-mono text-xs text-primary hover:underline">
          {c.id}
        </Link>
        <span className="font-medium">{partner}</span>
        <StatusChip tone="attention">Write-off {formatAed(d.writeOffAmount ?? claimRemainder(d))}</StatusChip>
        <span className="ms-auto text-xs text-muted">statement {formatAed(d.statementAmount)}</span>
      </div>
      <p className="text-xs text-muted">
        Matched {formatAed(d.matchedAmount)} · claimed {formatAed(d.claimedAmount)}
        {claimedTo !== null ? ` to ${claimedTo}` : ""} · closed {d.closedAt != null ? formatDateTime(d.closedAt) : ""}
      </p>
      {d.closeNote != null && <p>{d.closeNote}</p>}
      {done !== null ? (
        <p className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-proof">{done}</p>
      ) : (
        <>
          <label htmlFor={noteId} className="block text-xs text-muted">
            Approval note (stays on the deduction)
          </label>
          <input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} className="h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" icon={<Stamp aria-hidden />} disabled={note.trim() === ""} loading={write.pending} onClick={() => void write.run(note.trim()).then((r) => { const m = `Approved: ${r.id} is closed, ${formatAed(r.deduction?.writeOffAmount ?? 0)} written off.`; setDone(m); onDone(m); }).catch(() => undefined)}>
              Approve the write-off
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </>
      )}
    </li>
  );
}

/** The write-offs waiting for Commercial Finance (DED.WRITEOFF). */
export function WriteOffApprovals() {
  const slice = useWorldSlice(KEYS);
  const [recorded, setRecorded] = useState<string | null>(null);
  const items = useMemo(() => {
    if (slice.data === undefined) return null;
    const w = slice.data;
    return w.claims
      .filter((c): c is Claim & { deduction: DeductionFields } => c.status !== "void" && c.deduction?.stageCode === "DED.WRITEOFF")
      .map((c) => ({ c, partner: w.retailPartners.find((r) => r.id === c.partnerId)?.name ?? c.partnerId, claimedTo: c.deduction.claim?.activityId != null ? (w.promotions.find((p) => p.id === c.deduction.claim?.activityId)?.name ?? null) : null }));
  }, [slice.data]);
  if (items === null) return null;
  return (
    <Panel title={`Write-off approvals · ${items.length}`} actions={<RulesChip label="A person approves" />}>
      {recorded !== null && (
        <section aria-label="Write-off recorded" className="mb-3 rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">
          {recorded}
        </section>
      )}
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <CheckCheck className="size-4" aria-hidden /> No write-off waits for approval.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((x) => (
            <WriteOff key={x.c.id} {...x} onDone={setRecorded} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
