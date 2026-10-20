// The Phase 4 claim loop on the deduction record (rebase T4.2; design §2.7 steps 3–6; D122, D131): from matching, an
// unmatched remainder is sent to the sales unit claim (the directory's claimers for the suspected unit, shown before);
// the claim made there; and Close with one outcome for what is left: Dispute, Charge-back or Write-off (a write-off waits
// for Commercial Finance's approval). Every amount is the engines' (closePlan, claimRemainder).
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Gavel, Send, Users } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { claimRemainder, closePlan, deductionClaimers } from "@/domain/engines";
import { DEDUCTION_LABELS, type Claim, type DeductionCloseOutcome, type DeductionFields, type RoleKey, type World } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";

const ME = ROLE_PERSON.claims;
const KEYS = ["claims", "people", "promotions", "retailPartners", "approverDirectory", "policySettings", "salesUnits"] as const;
type Slice = Pick<World, (typeof KEYS)[number]>;
const nameOf = (w: Pick<World, "people">, id: string) => w.people.find((p) => p.id === id)?.name ?? id;

const OUTCOME_NOTE: Record<DeductionCloseOutcome, string> = {
  dispute: "A dispute card per remainder line, routed per the dispute routes.",
  charge_back: "Charged back to the customer account: the deduction completes.",
  write_off: "Written off: waits for Commercial Finance's approval."
};

/** Matching → the sales unit claim, for the Claims Analyst (shown when nothing linkable is left and something is unmatched). */
export function RouteToClaim({ claim, role, allowed }: { claim: Claim & { deduction: DeductionFields }; role: RoleKey; allowed: boolean }) {
  const slice = useWorldSlice(KEYS);
  const asOf = useAsOf();
  const write = useWrite((s, _x: null) => s.claims.routeToClaim(claim.id, { byPersonId: ME }));
  const d = claim.deduction;
  const preview = useMemo(() => {
    if (slice.data === undefined) return null;
    const unit = slice.data.retailPartners.find((r) => r.id === claim.partnerId)?.salesUnitId ?? null;
    const c = deductionClaimers({ suspectedSalesUnitIds: unit === null ? [] : [unit] }, claim.principalId, slice.data, asOf);
    return { c, unit: slice.data.salesUnits.find((u) => u.id === unit)?.name ?? "no sales unit" };
  }, [slice.data, claim, asOf]);
  if (d.stageCode !== "DED.MATCH" || d.unmatchedAmount <= 0 || preview === null) return null;
  return (
    <section aria-label="Sales unit claim" className="space-y-2 border-t border-border pt-3 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <Users className="size-4 text-muted" aria-hidden /> Sales unit claim
      </h3>
      <p>
        {formatAed(d.unmatchedAmount)} matched nothing. The sales unit ({preview.unit}) can claim it: <span className="font-medium">{preview.c.personIds.length === 0 ? "nobody covers it" : preview.c.personIds.map((x) => nameOf(slice.data as Slice, x)).join(", ")}</span>.
      </p>
      <p className="text-xs text-muted">{preview.c.note}</p>
      {role === "claims" && preview.c.personIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" icon={<Send aria-hidden />} disabled={!allowed} loading={write.pending} onClick={() => void write.run(null).catch(() => undefined)}>
            Send {formatAed(d.unmatchedAmount)} to the sales unit claim
          </Button>
          <SavedNote saved={write.saved} error={write.error} />
        </div>
      )}
    </section>
  );
}

/** A deduction in the claim loop: the claimers, the claim, then Close with an outcome and the write-off approval. */
export function ClaimLoop({ claim, role }: { claim: Claim & { deduction: DeductionFields }; role: RoleKey }) {
  const slice = useWorldSlice(KEYS);
  const noteId = useId();
  const [outcome, setOutcome] = useState<DeductionCloseOutcome>("dispute");
  const [note, setNote] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const write = useWrite((s, x: { outcome: DeductionCloseOutcome; note: string }) => s.claims.closeDeduction(claim.id, { byPersonId: ME, outcome: x.outcome, note: x.note.trim() === "" ? null : x.note.trim() }));
  const d = claim.deduction;
  if (slice.data === undefined) return null;
  const w = slice.data;
  const left = claimRemainder(d);
  const c = d.claim ?? null;
  const target = c?.activityId == null ? null : w.promotions.find((p) => p.id === c.activityId);
  return (
    <section aria-label="Sales unit claim" className="space-y-3 border-t border-border pt-3 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <Users className="size-4 text-muted" aria-hidden /> Sales unit claim
      </h3>
      <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        <dt className="text-muted">Claimers</dt>
        <dd>{d.claimerIds.map((x) => nameOf(w, x)).join(", ") || "Nobody"}</dd>
        {d.claimDueAt != null && (
          <>
            <dt className="text-muted">Claim window</dt>
            <dd>until {formatDate(d.claimDueAt)}</dd>
          </>
        )}
        <dt className="text-muted">Claim</dt>
        <dd>
          {c === null ? (
            <span className="text-muted">Not claimed yet{d.stageCode === "DED.UNIT_CLAIM" ? ": the claimers act on their Decisions" : ""}.</span>
          ) : (
            <span className="space-y-0.5">
              <span className="flex flex-wrap items-center gap-1.5">
                <StatusChip tone={c.kind === "retroactive" ? "primary" : "neutral"} className="h-auto min-h-5 whitespace-normal">{DEDUCTION_LABELS.claimKind[c.kind]}</StatusChip>
                <span className="font-medium tabular-nums">{formatAed(c.amount)}</span> by {nameOf(w, c.claimerId)}
                {target !== undefined && target !== null && (recordHref(role, "promotion", target.id) !== null ? (
                  <Link to={recordHref(role, "promotion", target.id) as string} className="text-primary hover:underline">
                    {target.name}
                  </Link>
                ) : (
                  <span>{target.name}</span>
                ))}
              </span>
              {c.description !== "" && <span className="block text-xs text-muted">{c.description}</span>}
              {c.kind === "link" && <span className="block text-xs text-muted">Recorded for the Claims Analyst (Link status Proposed); one claim round, the rest goes to Close (D122).</span>}
            </span>
          )}
        </dd>
        <dt className="text-muted">Left to close</dt>
        <dd className="tabular-nums">
          {formatAed(left)}
          {d.duplicateAmount > 0 ? ` · duplicates ${formatAed(d.duplicateAmount)} (always disputed)` : ""}
        </dd>
      </dl>
      {d.stageCode === "DED.CLOSE" && done === null && (
        <div className="space-y-2">
          <div role="radiogroup" aria-label="Close outcome" className="grid gap-2">
            {(["dispute", "charge_back", "write_off"] as const).map((o) => {
              const p = closePlan(d, o);
              const amount = o === "dispute" ? p.disputedAmount : o === "charge_back" ? p.chargeBackAmount : p.writeOffAmount;
              return (
                <button key={o} type="button" role="radio" aria-checked={outcome === o} onClick={() => setOutcome(o)} className={cn("rounded-panel border p-2.5 text-start", outcome === o ? "border-primary bg-primary-soft" : "border-border hover:bg-surface")}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{DEDUCTION_LABELS.closeOutcome[o]}</span>
                    <span className="tabular-nums">{formatAed(amount)}</span>
                  </span>
                  <span className="mt-1 block text-xs text-muted">{OUTCOME_NOTE[o]}</span>
                </button>
              );
            })}
          </div>
          {role === "claims" && (
            <>
              <label htmlFor={noteId} className="block text-xs text-muted">
                Close note
              </label>
              <textarea id={noteId} rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-control border border-border bg-bg px-3 py-2 text-sm" />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={outcome === "dispute" ? "secondary" : "primary"} icon={<Gavel aria-hidden />} loading={write.pending} onClick={() => void write.run({ outcome, note }).then((r) => setDone(`${r.claim.id}: ${DEDUCTION_LABELS.closeOutcome[outcome]} · now ${DEDUCTION_LABELS.stage[r.claim.deduction?.stageCode ?? "DED.DONE"]}${r.disputes.length > 0 ? `; ${r.disputes.map((x) => x.id).join(", ")} opened` : ""}.`)).catch(() => undefined)}>
                  Close with {DEDUCTION_LABELS.closeOutcome[outcome].toLowerCase()}
                </Button>
                <SavedNote saved={write.saved} error={write.error} />
              </div>
            </>
          )}
        </div>
      )}
      {done !== null && <p className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-proof">{done}</p>}
      {d.stageCode === "DED.WRITEOFF" && (
        <p className="rounded-control border border-attention/50 bg-attention-soft px-3 py-2">
          <span className="font-medium">Write-off of {formatAed(d.writeOffAmount ?? 0)} waits for Commercial Finance.</span>{" "}
          <Link to={pagePath("finance", "approvals")} className="text-primary hover:underline">
            Open the write-off approvals
          </Link>
        </p>
      )}
      {d.stageCode === "DED.DONE" && d.closeOutcome !== null && (
        <p className="flex flex-wrap items-center gap-2 text-muted">
          <RulesChip label="Closed" /> {DEDUCTION_LABELS.closeOutcome[d.closeOutcome]}
          {d.writeOffApprovedAt != null ? ` · write-off approved ${formatDateTime(d.writeOffApprovedAt)}: ${d.writeOffDecisionNote ?? ""}` : ""}
          {d.chargeBackAmount ? ` · charged back ${formatAed(d.chargeBackAmount)}` : ""}
        </p>
      )}
    </section>
  );
}
