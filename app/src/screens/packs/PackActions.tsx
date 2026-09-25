import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCheck, Gavel, Send } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import type { DisputeReason, RoleKey } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import { Button } from "@/ui/Button";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { DISPUTE_REASON_LABEL } from "../shared/labels";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { packResolveProposal, type PackResolveProposal, type PackView } from "./claimPack.logic";
import { useDataSourceLabel } from "@/services/hooks";

const input = "h-11 w-full rounded-control border border-border bg-bg px-2 text-sm sm:h-8";

function Submit({ v }: { v: PackView }) {
  const write = useWrite((s, amount: number) => s.claimPacks.submit(v.pack.id, { byPersonId: ROLE_PERSON.claims, amount }));
  return (
    <div className="space-y-2">
      <p className="text-sm">
        Submitting fixes the amount at <span className="font-medium tabular-nums">{formatAed(v.live.amount)}</span>, the settled spend computed now, and sends the pack to {v.principalName}.
      </p>
      {v.openLineDisputes.length > 0 && <p className="text-sm text-attention-ink">{v.openLineDisputes.length} disputes on these promotions are still open; their lines are not in the amount.</p>}
      {v.submit.reason !== null && <p className="text-sm text-critical-ink">{v.submit.reason}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Send />} disabled={!v.submit.allowed} loading={write.pending} onClick={() => void write.run(v.live.amount).catch(() => undefined)}>
          Submit to {v.principalName} · {formatAed(v.live.amount)}
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function ConfirmOrDispute({ v }: { v: PackView }) {
  const ids = { amount: useId(), reason: useId(), body: useId() };
  const [disputing, setDisputing] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState<DisputeReason>("missing_evidence");
  const [body, setBody] = useState("");
  const confirm = useWrite((s, _: void) => s.claimPacks.confirm(v.pack.id, { byPersonId: ROLE_PERSON.principal }));
  const dispute = useWrite((s, a: number) => s.claimPacks.dispute(v.pack.id, { byPersonId: ROLE_PERSON.principal, amount: a, reason, body, slaDays: v.slaDays }));
  const a = Number(amount) || 0;
  const valid = a > 0 && a <= v.amountDue && body.trim() !== "";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<CheckCheck />} className="min-h-11 sm:min-h-8" loading={confirm.pending} onClick={() => void confirm.run(undefined).catch(() => undefined)}>
          Confirm {formatAed(v.amountDue, { fils: true })}
        </Button>
        <Button className="min-h-11 sm:min-h-8" onClick={() => setDisputing(!disputing)} aria-expanded={disputing}>
          Dispute part of it
        </Button>
        <SavedNote saved={confirm.saved} error={confirm.error} />
      </div>
      {disputing && (
        <div className="space-y-2 rounded-panel border border-border p-3">
          <label htmlFor={ids.amount} className="block text-sm font-medium">
            Amount you dispute (AED)
          </label>
          <input id={ids.amount} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} className={input} />
          <label htmlFor={ids.reason} className="block text-sm font-medium">
            Reason
          </label>
          <select id={ids.reason} value={reason} onChange={(e) => setReason(e.target.value as DisputeReason)} className={input}>
            {(["missing_evidence", "over_claim", "not_in_plan", "price_mismatch", "duplicate"] as const).map((r) => (
              <option key={r} value={r}>
                {DISPUTE_REASON_LABEL[r]}
              </option>
            ))}
          </select>
          <label htmlFor={ids.body} className="block text-sm font-medium">
            What is wrong
          </label>
          <textarea id={ids.body} value={body} onChange={(e) => setBody(e.target.value)} rows={3} className="w-full rounded-control border border-border bg-bg p-2 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" disabled={!valid} loading={dispute.pending} onClick={() => void dispute.run(a).catch(() => undefined)}>
              Send the dispute
            </Button>
            <SavedNote saved={dispute.saved} error={dispute.error} />
          </div>
        </div>
      )}
    </div>
  );
}

function RecordPayment({ v }: { v: PackView }) {
  const dataSource = useDataSourceLabel();
  const ids = { ref: useId(), file: useId() };
  const [reference, setReference] = useState("");
  const [file, setFile] = useState("");
  const write = useWrite((s, _: void) => s.claimPacks.recordPayment(v.pack.id, { byPersonId: ROLE_PERSON.principal, amount: v.amountDue, reference, proofDocumentName: file }));
  return (
    <div className="space-y-2">
      <p className="text-sm">Record the payment of {formatAed(v.amountDue, { fils: true })} against statement {v.pack.statementNo}.</p>
      <label htmlFor={ids.ref} className="block text-sm font-medium">
        Payment reference
      </label>
      <input id={ids.ref} value={reference} onChange={(e) => setReference(e.target.value)} className={input} />
      <label htmlFor={ids.file} className="block text-sm font-medium">
        Payment proof
      </label>
      <input id={ids.file} type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} className="block w-full text-sm file:me-2 file:h-9 file:rounded-control file:border file:border-border file:bg-bg file:px-3" />
      <p className="text-xs text-muted">{dataSource === "Demo data" ? "Demo data: only the file name is kept." : "Only the file name is kept; the proof file is not uploaded to Kissflow."}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={reference.trim() === "" || file === ""} loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
          Record payment
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

/**
 * The Claims Analyst settles the brand owner's dispute on the pack (2D carry) with the existing disputes.resolve: the
 * upheld part is "accepted", the conceded part "written off". The pack goes back to the brand owner to confirm what is due.
 */
function ResolvePackDispute({ v, proposal }: { v: PackView; proposal: PackResolveProposal }) {
  const d = v.openPackDispute;
  const ids = { upheld: useId(), conceded: useId() };
  const [upheld, setUpheld] = useState(String(proposal.upheld));
  const [conceded, setConceded] = useState(String(proposal.conceded));
  const u = Number(upheld) || 0;
  const c = Number(conceded) || 0;
  const fils = (x: number) => Math.round(x * 100);
  // Compared in fils, as the services do.
  const balanced = d !== null && u >= 0 && c >= 0 && fils(u) + fils(c) === fils(d.amount);
  const write = useWrite((s, _: void) => s.disputes.resolve(d?.id ?? "", { byPersonId: ROLE_PERSON.claims, recovered: 0, accepted: u, writtenOff: c, note: proposal.basis }));
  if (d === null) return null;
  const href = recordHref("claims", "dispute", d.id);
  const claim = d.thread[0]?.body;
  return (
    <div className="space-y-3">
      <p className="text-sm">
        {v.principalName} disputes <span className="font-medium tabular-nums">{formatAed(d.amount, { fils: true })}</span> of this pack
        {href !== null && (
          <>
            {" "}
            (
            <Link to={href} className="font-mono text-xs text-primary hover:underline">
              {d.id}
            </Link>
            )
          </>
        )}
        {claim !== undefined && <>: &ldquo;{claim}&rdquo;</>}
      </p>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <RulesChip label="Proposed by rules" /> {proposal.basis}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label htmlFor={ids.upheld} className="block space-y-1 text-sm">
          <span className="text-muted">Upheld: {v.principalName} pays it (AED)</span>
          <input id={ids.upheld} inputMode="decimal" value={upheld} onChange={(e) => setUpheld(e.target.value.replace(/[^\d.]/g, ""))} className={input + " tabular-nums"} />
        </label>
        <label htmlFor={ids.conceded} className="block space-y-1 text-sm">
          <span className="text-muted">Conceded: taken off the pack (AED)</span>
          <input id={ids.conceded} inputMode="decimal" value={conceded} onChange={(e) => setConceded(e.target.value.replace(/[^\d.]/g, ""))} className={input + " tabular-nums"} />
        </label>
      </div>
      {!balanced && <p className="text-sm text-critical-ink">The two amounts must add up to {formatAed(d.amount, { fils: true })}.</p>}
      {balanced && (
        <p className="text-sm text-muted">
          The pack goes back to {v.principalName} to confirm <span className="tabular-nums">{formatAed(v.amountDue - c, { fils: true })}</span>.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Gavel />} disabled={!balanced} loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
          Resolve: {formatAed(u, { fils: true })} upheld, {formatAed(c, { fils: true })} conceded
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

/** What each side can do with the pack now: the analyst submits a draft and settles a dispute; the brand owner confirms or disputes, then pays. */
export function PackActions({ v, role }: { v: PackView; role: RoleKey }) {
  const s = v.pack.status;
  if (role === "claims" && s === "draft") return <Submit v={v} />;
  const proposal = packResolveProposal(v);
  if (role === "claims" && s === "disputed" && proposal !== null) return <ResolvePackDispute v={v} proposal={proposal} />;
  if (role === "principal" && s === "submitted") return <ConfirmOrDispute v={v} />;
  if (role === "principal" && s === "confirmed") return <RecordPayment v={v} />;
  if (s === "paid" && v.payment !== null) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <StatusChip tone="proof">Paid</StatusChip> {formatAed(v.payment.amount)} · reference <span className="font-mono text-xs">{v.payment.reference}</span> · {formatDateTime(v.payment.paidAt)} · proof {v.payment.proofDocumentName}
      </p>
    );
  }
  if (s === "disputed") {
    const d = v.packDisputes.find((x) => x.status !== "resolved" && x.status !== "written_off");
    const href = d === undefined ? null : recordHref(role, "dispute", d.id);
    return (
      <p className="text-sm">
        {v.principalName} disputed part of this pack. It stays the live pack for its promotions until the dispute is settled
        {d !== undefined && href !== null ? (
          <>
            {" "}
            (
            <Link to={href} className="font-mono text-xs text-primary hover:underline">
              {d.id}
            </Link>
            )
          </>
        ) : null}
        .
      </p>
    );
  }
  if (s === "submitted") {
    return (
      <p className="text-sm text-muted">
        With {v.principalName} for confirmation
        {v.conceded > 0 && (
          <>
            {" "}
            of <span className="tabular-nums">{formatAed(v.amountDue, { fils: true })}</span>, after <span className="tabular-nums">{formatAed(v.conceded, { fils: true })}</span> conceded in the dispute
          </>
        )}
        .
      </p>
    );
  }
  if (s === "confirmed") return <p className="text-sm text-muted">Confirmed by {v.principalName}; payment is recorded when it arrives.</p>;
  if (s === "draft") return <p className="text-sm text-muted">A draft: the Claims Analyst submits it.</p>;
  return <p className="text-sm text-muted">Withdrawn.</p>;
}
