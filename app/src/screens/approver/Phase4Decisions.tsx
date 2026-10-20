// The approver's Phase 4 work on Decisions (rebase T4.2): cancellation approvals (finance controller, level 3: approve,
// or reverse with a note) and the sales unit claim (link an activity of the account, or propose a retroactive one, with
// the over-claim guard and the draft the claim would create shown before submit). The session acts as the step's holder
// (D30); each decision is one services write.
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Ban, CheckCheck, FilePlus2, HandCoins, Link2, Undo2 } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { cn } from "@/lib/cn";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote } from "../shared/ActivityParts";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { cancellationQueue, claimPreview, claimQueue, PHASE4_KEYS, type CancellationItem, type ClaimForm, type ClaimItem, type Phase4Slice } from "./phase4.logic";

const ME = ROLE_PERSON.approver;
const field = "h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm";

function CancellationCard({ c, onDone }: { c: CancellationItem; onDone: (s: string) => void }) {
  const noteId = useId();
  const [note, setNote] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const write = useWrite((s, x: { decision: "approve" | "reverse" }) => s.tradeActivities.cancelDecide(c.activity.id, { byPersonId: c.acting?.personId ?? "", decision: x.decision, note: note.trim() === "" ? null : note.trim() }));
  return (
    <li aria-label={`Cancellation of ${c.activity.name}`} className="space-y-2 rounded-panel border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={recordPath("approver", "portfolio", c.activity.id) + "?tab=approvals"} className="font-medium text-primary hover:underline">
          {c.activity.name}
        </Link>
        <span className="font-mono text-xs text-muted">{c.activity.id}</span>
        <StatusChip tone="critical">{c.stage}</StatusChip>
        {c.phase !== "" && <StatusChip>{c.phase}</StatusChip>}
        <span className="ms-auto font-medium tabular-nums">{formatAed(c.activity.plannedSpend)}</span>
      </div>
      <p>{c.reason}</p>
      <p className="text-xs text-muted">
        Raised by {c.raisedBy}
        {c.raisedAt !== null ? ` · ${formatDateTime(c.raisedAt)}` : ""}
        {c.requestId !== null ? ` · ${c.requestId}` : ""} · {c.next}
      </p>
      {done !== null ? (
        <p className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-proof">{done}</p>
      ) : (
        <>
          <ActingAsNote acting={c.acting} />
          <label htmlFor={noteId} className="block text-xs text-muted">
            Note (needed to reverse)
          </label>
          <input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="danger" icon={<Ban aria-hidden />} loading={write.pending} onClick={() => void write.run({ decision: "approve" }).then((p) => { const m = `${p.name} is now at ${p.tradeActivity.stageCode === "ACT.CANCELLED" ? "Cancelled: rejected in the same session with the reason" : "the next cancellation approval"}.`; setDone(m); onDone(m); }).catch(() => undefined)}>
              Approve the cancellation
            </Button>
            <Button size="sm" icon={<Undo2 aria-hidden />} disabled={note.trim() === ""} loading={write.pending} onClick={() => void write.run({ decision: "reverse" }).then((p) => { const m = `Reversed: ${p.name} is back, the cancellation flag off.`; setDone(m); onDone(m); }).catch(() => undefined)}>
              Reverse
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </>
      )}
    </li>
  );
}

function ClaimCard({ w, item, onDone }: { w: Phase4Slice; item: ClaimItem; onDone: (s: string) => void }) {
  const asOf = useAsOf();
  const ids = { amount: useId(), desc: useId(), act: useId(), brand: useId(), type: useId(), cof: useId() };
  const [f, setF] = useState<ClaimForm>({ kind: "retroactive", amount: item.left, description: w.claimLines.find((l) => l.claimId === item.claim.id && l.match?.matchStatus === "unmatched")?.description ?? "", activityId: item.linkable[0]?.id ?? null, brandId: w.claimLines.find((l) => l.claimId === item.claim.id && l.match?.brandId != null && item.brands.some((b) => b.id === l.match?.brandId))?.match?.brandId ?? item.brands[0]?.id ?? null, activityTypeId: item.types.find((t) => t.id === "at-in-store")?.id ?? item.types[0]?.id ?? null, cofundingPct: 60 });
  const [done, setDone] = useState<string | null>(null);
  const claimerId = item.acting?.personId ?? "";
  const preview = useMemo(() => claimPreview(w, item, f, claimerId, asOf), [w, item, f, claimerId, asOf]);
  const write = useWrite((s, x: ClaimForm) =>
    s.claims.claimDeduction(item.claim.id, { byPersonId: claimerId, claim: { kind: x.kind, amount: x.amount, description: x.description, activityId: x.activityId, principalId: item.claim.principalId, brandId: x.brandId, activityTypeId: x.activityTypeId, cofundingPct: x.cofundingPct } })
  );
  const set = (patch: Partial<ClaimForm>) => setF((x) => ({ ...x, ...patch }));
  const lines = w.claimLines.filter((l) => l.claimId === item.claim.id);
  return (
    <li aria-label={`Claim ${item.claim.id}`} className="space-y-3 rounded-panel border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={recordPath("claims", "inbox", item.claim.id)} className="font-mono text-xs text-primary hover:underline">
          {item.claim.id}
        </Link>
        <span className="font-medium">{item.partnerName}</span>
        <StatusChip tone="attention">Unclaimed {formatAed(item.left)}</StatusChip>
        {item.dueAt !== null && <span className="text-xs text-muted">claim by {formatDate(item.dueAt)}</span>}
      </div>
      <ul className="space-y-0.5 text-xs text-muted">
        {lines.map((l) => (
          <li key={l.id}>
            <span className="font-mono">{l.id}</span> · {l.description} · <span className="tabular-nums">{formatAed(l.claimedAmount)}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Claimers from the directory for the suspected sales unit: {item.claimers}.</p>
      {done !== null ? (
        <p className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-proof">{done}</p>
      ) : (
        <>
          <ActingAsNote acting={item.acting} />
          <div role="radiogroup" aria-label="Claim kind" className="inline-flex rounded-control border border-border p-0.5">
            {(["retroactive", "link"] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={f.kind === k} onClick={() => set({ kind: k })} className={cn("inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1 text-sm", f.kind === k ? "bg-primary text-on-primary" : "text-ink hover:bg-surface")}>
                {k === "link" ? <Link2 className="size-3.5" aria-hidden /> : <FilePlus2 className="size-3.5" aria-hidden />}
                {k === "link" ? "Link an activity" : "Propose a retroactive activity"}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label htmlFor={ids.amount} className="block space-y-1">
              <span className="block text-xs text-muted">Amount claimed (AED, at most {formatAed(item.left)})</span>
              <input id={ids.amount} type="number" min={0} value={Number.isFinite(f.amount) ? f.amount : ""} onChange={(e) => set({ amount: Number(e.target.value) })} className={cn(field, "text-end tabular-nums")} />
            </label>
            {f.kind === "link" ? (
              <label htmlFor={ids.act} className="block space-y-1">
                <span className="block text-xs text-muted">Activity of the account</span>
                <select id={ids.act} value={f.activityId ?? ""} onChange={(e) => set({ activityId: e.target.value === "" ? null : e.target.value })} className={field}>
                  {item.linkable.length === 0 && <option value="">No activity of this account can take a claim</option>}
                  {item.linkable.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {a.stage}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label htmlFor={ids.brand} className="block space-y-1">
                  <span className="block text-xs text-muted">Brand</span>
                  <select id={ids.brand} value={f.brandId ?? ""} onChange={(e) => set({ brandId: e.target.value })} className={field}>
                    {item.brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label htmlFor={ids.type} className="block space-y-1">
                  <span className="block text-xs text-muted">Activity type</span>
                  <select id={ids.type} value={f.activityTypeId ?? ""} onChange={(e) => set({ activityTypeId: e.target.value })} className={field}>
                    {item.types.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label htmlFor={ids.cof} className="block space-y-1">
                  <span className="block text-xs text-muted">Principal's co-funding (%)</span>
                  <input id={ids.cof} type="number" min={0} max={100} value={f.cofundingPct ?? ""} onChange={(e) => set({ cofundingPct: e.target.value === "" ? null : Number(e.target.value) })} className={cn(field, "text-end tabular-nums")} />
                </label>
              </>
            )}
          </div>
          <label htmlFor={ids.desc} className="block space-y-1">
            <span className="block text-xs text-muted">What the amount is for</span>
            <input id={ids.desc} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="e.g. Weekend tasting stand, 15–20 Sep" className={field} />
          </label>
          <section aria-label="Claim check" className={cn("space-y-1.5 rounded-panel border px-3 py-2", preview.issues.length === 0 ? "border-proof/30 bg-proof-soft/40" : "border-border bg-surface")}>
            <p className="flex flex-wrap items-center gap-2">
              <RulesChip label="Over-claim guard and claim rules" />
              <StatusChip tone={preview.issues.length === 0 ? "proof" : "attention"}>{preview.issues.length === 0 ? "Ready to claim" : "Not ready"}</StatusChip>
            </p>
            {preview.issues.length > 0 && (
              <ul className="list-disc space-y-0.5 ps-5 text-attention-ink">
                {preview.issues.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            {preview.draft !== null && (
              <div className="space-y-0.5">
                <p className="font-medium">The retroactive activity this creates (straight to finance review):</p>
                <p>
                  {preview.draft.name} · {formatDate(preview.draft.start)} to {formatDate(preview.draft.end)} · one lump-sum line of <span className="tabular-nums">{formatAed(preview.draft.line.unitRate)}</span>
                </p>
                <p className="text-xs text-muted">Origin Retroactive, Claim source Deduction ({preview.draft.deduction.statementReference}); created in the claimer's session (M1); no approval levels run, finance review is the control (D123).</p>
              </div>
            )}
            {f.kind === "link" && preview.issues.length === 0 && <p className="text-xs text-muted">The link is recorded on the deduction for the Claims Analyst (Link status Proposed).</p>}
          </section>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={<HandCoins aria-hidden />}
              disabled={preview.issues.length > 0}
              loading={write.pending}
              onClick={() =>
                void write
                  .run(f)
                  .then((r) => { const m = r.activity !== null ? `Claimed ${formatAed(f.amount)}: ${r.activity.id} ${r.activity.name} is at finance review; ${r.claim.id} is ${r.claim.deduction?.stageCode === "DED.DONE" ? "closed, matched" : "at Close for the rest"}.` : `Claimed ${formatAed(f.amount)} to ${item.linkable.find((a) => a.id === f.activityId)?.name ?? ""}: recorded for the Claims Analyst; ${r.claim.id} goes to Close for the rest.`; setDone(m); onDone(m); })
                  .catch(() => undefined)
              }
            >
              Claim {formatAed(Number.isFinite(f.amount) ? f.amount : 0)}
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </>
      )}
    </li>
  );
}

/** Cancellation approvals and the sales unit claim, under the level queue. */
function Recorded({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <section aria-label="Decision recorded" className="mb-3 rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">
      {text}
    </section>
  );
}

export function Phase4Decisions() {
  const slice = useWorldSlice(PHASE4_KEYS);
  const [cancelNote, setCancelNote] = useState<string | null>(null);
  const [claimNote, setClaimNote] = useState<string | null>(null);
  const v = useMemo(() => (slice.data === undefined ? null : { w: slice.data, cancels: cancellationQueue(slice.data, ME), claims: claimQueue(slice.data, ME) }), [slice.data]);
  if (v === null) return null;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Panel title={`Cancellation approvals · ${v.cancels.length}`} actions={<RulesChip label="Cancel approver chain" />}>
        <Recorded text={cancelNote} />
        {v.cancels.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <CheckCheck className="size-4" aria-hidden /> No cancellation waits for a decision.
          </p>
        ) : (
          <ul className="space-y-3">
            {v.cancels.map((c) => (
              <CancellationCard key={`${c.activity.id}:${c.activity.tradeActivity.stageCode}`} c={c} onDone={setCancelNote} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={`Sales unit claims · ${v.claims.length}`} actions={<RulesChip label="Claimers from the directory" />}>
        <Recorded text={claimNote} />
        {v.claims.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <CheckCheck className="size-4" aria-hidden /> No deduction waits for a claim.
          </p>
        ) : (
          <ul className="space-y-3">
            {v.claims.map((c) => (
              <ClaimCard key={c.claim.id} w={v.w} item={c} onDone={setClaimNote} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
