// Execution and proof for one trade activity (rebase T3.4, design v2 §2.4 ACT.EXEC / EXEC_LATE and the initiator's
// finance rework arms; Act 3, Act 9): per line the invoice no., contract no., gross claim with base and tax at the line's
// rate, the proof reference and its status, the type's proof rule, the cap (D56), the gate's issues and anomalies, and
// Proof_Due_Date. Save or submit proof to finance review; in the proof or master data arm the Exception Queue Worker
// re-checks before the arm returns; in the finance return arm the co-funding goes back for re-approval by the levels of
// record. A principal dispute routed to the initiator is answered here too.
import { useMemo, useState } from "react";
import { CornerDownLeft, Save, Send } from "lucide-react";
import { useAgentRuntime } from "@/agents/useAgentRuntime";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { AGENTS, type Id } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote, ActivitySpine } from "../shared/ActivityParts";
import { Loaded } from "../shared/Loaded";
import { ProofDisputeList } from "../shared/ProofDisputes";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { useWrite } from "../shared/useWrite";
import { editsFrom, formOf, PROOF_RECORD_KEYS, proofRecordView, recheckWith, type ArmTask, type LineForm, type ProofLineView, type ProofRecordSlice, type ProofRecordView } from "./proof.logic";

const ME = ROLE_PERSON.trade;
const INIT = ["ACT.P_DISPUTE_INIT"] as const;
const money = (x: number | null) => (x === null ? "None" : formatAed(x, { fils: true }));

function LineRow({ l, form, editable, onChange }: { l: ProofLineView; form: LineForm; editable: boolean; onChange: (f: LineForm) => void }) {
  const field = (key: keyof LineForm, label: string, mono = false) => (
    <label className="block min-w-0 space-y-0.5">
      <span className="text-xs text-muted">{label}</span>
      <input
        aria-label={`${label} for ${l.item}`}
        value={form[key]}
        disabled={!editable}
        onChange={(e) => onChange({ ...form, [key]: e.target.value })}
        inputMode={key === "gross" ? "decimal" : undefined}
        className={cn("h-8 w-full rounded-control border border-border bg-bg px-2 text-sm disabled:bg-surface disabled:text-muted", mono && "font-mono")}
      />
    </label>
  );
  return (
    <li className="space-y-2 px-4 py-3 text-sm" aria-label={`Line ${l.lineId}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="min-w-0">
          <span className="font-medium">{l.item}</span>
          <span className="text-muted">
            {" "}
            · {l.mechanic} · {l.lineType}
          </span>
          <span className="block font-mono text-xs text-muted">{l.lineId}</span>
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          <StatusChip tone={l.claim.proofStatus === "verified" ? "proof" : l.claim.proofStatus === "submitted" ? "primary" : l.claim.proofStatus === "rejected" ? "critical" : "neutral"}>Proof {l.proofStatus.toLowerCase()}</StatusChip>
        </span>
      </div>
      <p className="text-xs text-muted">
        Proof rule: {l.ruleLabel}
        {l.refRequired ? " · a proof reference is required" : ""} · {l.cap.lifted ? "no cap: " : ""}
        {l.cap.why}
      </p>
      <div className="grid gap-2 sm:grid-cols-4">
        {field("invoiceNo", "Customer invoice no.", true)}
        {field("contractNo", "Contract no.", true)}
        {field("gross", "Gross claim, AED")}
        {field("proofRef", "Proof reference", true)}
      </div>
      <p className="text-xs text-muted tabular-nums">
        {l.claim.claimAmountGross === null ? "Not claimed yet" : `Base ${money(l.claim.claimBase)} + ${l.ratePct}% tax ${money(l.claim.claimTax)} = ${money(l.claim.claimAmountGross)}`} · amount incl. tax planned {formatAed(l.amountInclTax, { fils: true })}
      </p>
      {l.shelf !== null && (
        <p aria-label={`Proof at the shelf for ${l.item}`} className={cn("flex flex-wrap items-center gap-1.5 text-xs", l.shelf.verified > 0 ? "text-proof" : "text-muted")}>
          <StatusChip tone={l.shelf.verified > 0 ? "proof" : "neutral"}>{l.shelf.verified > 0 ? "Proof at the shelf" : "No shelf proof yet"}</StatusChip>
          <span>{l.shelf.text}</span>
        </p>
      )}
      {[...l.issues, ...l.anomalies].length > 0 && (
        <ul className="space-y-0.5 text-xs text-attention-ink">
          {[...l.issues, ...l.anomalies].map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ArmPanel({ a, v, edits, w, onDone }: { a: ArmTask; v: ProofRecordView; edits: ReturnType<typeof editsFrom>; w: ProofRecordSlice; onDone: (t: string) => void }) {
  const runtime = useAgentRuntime();
  const p = v.activity;
  const [note, setNote] = useState("");
  const [cofunding, setCofunding] = useState(p.tradeActivity.cofundingPct === null ? "" : String(p.tradeActivity.cofundingPct));
  const [issues, setIssues] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const proof = useWrite((s, by: string) => s.tradeActivities.reworkProof(p.id, { byPersonId: by, lines: edits.edits, note: note.trim() === "" ? null : note }));
  const md = useWrite((s, by: string) => s.tradeActivities.reworkMasterData(p.id, { byPersonId: by, note: note.trim() === "" ? null : note }));
  const ret = useWrite((s, i: { by: string; pct: number | null }) => s.tradeActivities.financeReturn(p.id, { byPersonId: i.by, cofundingPct: i.pct, lines: edits.edits, note: note.trim() === "" ? null : note }));
  const live = a.code === "ACT.FIN_PROOF" || a.code === "ACT.FIN_MD" ? recheckWith(w, p, a.code, a.code === "ACT.FIN_PROOF" ? edits.edits : []) : null;
  const by = a.acting?.personId;
  const stageName = (code: string) => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;
  /** The Worker re-checks (and logs its run) first; the arm returns only when it passes. */
  const returnArm = async () => {
    if (by === undefined) return;
    setBusy(true);
    try {
      const r = await runtime.recheck(p.id, a.code === "ACT.FIN_PROOF" ? edits.edits : []);
      const d = r.decisions.find((x) => x.arm === a.code);
      if (d !== undefined && !d.ready) {
        setIssues(d.issues);
        return;
      }
      setIssues(null);
      const after = a.code === "ACT.FIN_PROOF" ? await proof.run(by) : await md.run(by);
      onDone(`${a.label} closed · now at ${stageName(after.tradeActivity.stageCode)}`);
    } catch {
      // The refusal shows in the write's own note.
    } finally {
      setBusy(false);
    }
  };
  const pct = cofunding.trim() === "" ? null : Number(cofunding);
  const pctOk = pct === null || (Number.isFinite(pct) && pct >= 0 && pct <= 100);
  return (
    <Panel title={a.label}>
      <div className="space-y-3 text-sm">
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {a.code !== "ACT.FIN_RET" ? (
            <>
              <AgentChip name={AGENTS.exception_worker.name} kind="rules" /> re-checks before the arm returns
            </>
          ) : (
            <>
              <RulesChip label="Re-approval of record" /> the levels of record re-approve the change
            </>
          )}
        </p>
        {v.financeDecision !== null && (
          <p className="text-muted">
            Finance review decided {v.financeDecision}
            {v.financeComments !== null && `: "${v.financeComments}"`}
          </p>
        )}
        <ActingAsNote acting={a.acting} />
        {live !== null && (
          <section aria-label={`Exception Queue Worker re-check: ${a.label}`} className="space-y-1 rounded-panel border border-border bg-surface p-3">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              <StatusChip tone={live.ready ? "proof" : "attention"}>{live.ready ? "Re-check passes" : "Still open"}</StatusChip>
              {live.ready ? "Nothing is still open: the arm may return." : `${live.issues.length} ${live.issues.length === 1 ? "thing is" : "things are"} still open.`}
            </p>
            {!live.ready && (
              <ul className="space-y-0.5 text-xs text-attention-ink">
                {live.issues.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </section>
        )}
        {a.code === "ACT.FIN_RET" && (
          <>
            <label className="block space-y-1">
              <span className="font-medium">Principal co-funding, %</span>
              <input value={cofunding} onChange={(e) => setCofunding(e.target.value)} inputMode="decimal" className="h-9 w-32 rounded-control border border-border bg-bg px-2 text-sm" />
            </label>
            <p className="text-xs text-muted">
              Re-approval after a finance change by the levels of record:{" "}
              {v.reapprovals.length === 0 ? "none runs (no level of record)." : v.reapprovals.map((r) => `level ${r.level}`).join(", then ")}. Levels 3 and 4 run on the co-funding you return.
            </p>
          </>
        )}
        <label className="block space-y-1">
          <span className="font-medium">Note for finance (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} className="h-9 w-full rounded-control border border-border bg-bg px-2 text-sm" />
        </label>
        {issues !== null && issues.length > 0 && (
          <ul className="space-y-0.5 text-sm text-attention-ink" aria-label="The re-check keeps the arm open">
            {issues.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {a.code === "ACT.FIN_RET" ? (
            <Button
              variant="primary"
              icon={<CornerDownLeft aria-hidden />}
              disabled={by === undefined || !pctOk || edits.errors.length > 0}
              loading={ret.pending}
              onClick={() => by !== undefined && void ret.run({ by, pct }).then((x) => onDone(`${a.label} closed · now at ${stageName(x.tradeActivity.stageCode)}`)).catch(() => undefined)}
            >
              Return for re-approval
            </Button>
          ) : (
            <Button variant="primary" icon={<CornerDownLeft aria-hidden />} disabled={by === undefined || live?.ready !== true || edits.errors.length > 0} loading={busy} onClick={() => void returnArm()}>
              Return to finance review
            </Button>
          )}
          <SavedNote saved={a.code === "ACT.FIN_PROOF" ? proof.saved : a.code === "ACT.FIN_MD" ? md.saved : ret.saved} error={a.code === "ACT.FIN_PROOF" ? proof.error : a.code === "ACT.FIN_MD" ? md.error : ret.error} />
        </div>
      </div>
    </Panel>
  );
}

function Body({ v, w }: { v: ProofRecordView; w: ProofRecordSlice }) {
  const p = v.activity;
  const [forms, setForms] = useState<Record<Id, LineForm>>(() => Object.fromEntries(v.lines.map((l) => [l.lineId, formOf(l.claim)])));
  const [done, setDone] = useState<string | null>(null);
  const edits = editsFrom(v.lines, forms);
  const proofArm = v.arms.some((a) => a.code === "ACT.FIN_PROOF");
  const editable = v.via === "execution" && (v.atExecution || proofArm || v.arms.some((a) => a.code === "ACT.FIN_RET"));
  const save = useWrite((s, i: { by: string; submit: boolean }) => s.tradeActivities.submitProof(p.id, { byPersonId: i.by, lines: edits.edits.length > 0 ? edits.edits : v.lines.filter((l) => (l.claim.claimAmountGross ?? 0) > 0).map((l) => ({ lineId: l.lineId, claimAmountGross: l.claim.claimAmountGross ?? 0 })), submit: i.submit }));
  const by = v.acting?.personId;
  const stageName = (code: string) => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            Execution and proof: {p.name} · <span className="font-mono text-base">{p.id}</span>
          </>
        }
        meta={`${v.partnerName} · ${v.principalName} · ${formatDate(p.start)} to ${formatDate(p.end)} · ${v.typeProof}`}
        chips={
          <>
            <StatusChip tone="primary">{v.stageLabel}</StatusChip>
            {v.due !== null && <StatusChip tone={v.due.overdue ? "critical" : "neutral"}>{v.due.text}</StatusChip>}
          </>
        }
        actions={<ButtonLink to={pagePath("trade", "execution")}>Back to execution</ButtonLink>}
      />
      <Panel>
        <div className="space-y-3 text-sm">
          <ActivitySpine steps={v.spine} />
          <p className="text-muted">{v.viaNote}</p>
          {v.due !== null && (
            <p className="text-muted">
              Proof_Due_Date {formatDate(v.due.at)}
              {v.due.recorded ? "" : " (the end date plus the grace days; written at execution)"}. After it the Deadline Shepherd moves the activity to {stageName("ACT.EXEC_LATE")}; the cap still applies. The Evidence Chaser nudges before.
            </p>
          )}
        </div>
      </Panel>
      {done !== null && (
        <section aria-label="Saved" className="rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
          <p className="font-medium">{done}</p>
        </section>
      )}
      <Panel title="Claim and proof per line" bodyClassName="p-0" actions={<RulesChip label="Proof gate by rules" />}>
        {v.shelfCoverage !== null && (
          <p aria-label="Shelf proof on the lines" className="border-b border-border px-4 py-2 text-sm">
            <span className="font-medium">
              Verified shelf photos on {v.shelfCoverage.proven} of {v.shelfCoverage.of} photo lines
            </span>
            <span className="text-muted"> · a photo counts once it is verified, at the store and inside the window</span>
          </p>
        )}
        {v.lines.length === 0 ? (
          <p className="p-4 text-sm text-muted">No activity line on this record.</p>
        ) : (
          <ul aria-label="Activity lines" className="divide-y divide-border">
            {v.lines.map((l) => (
              <LineRow key={l.lineId} l={l} form={forms[l.lineId] ?? formOf(l.claim)} editable={editable} onChange={(f) => setForms((x) => ({ ...x, [l.lineId]: f }))} />
            ))}
          </ul>
        )}
        {edits.errors.length > 0 && (
          <ul className="space-y-0.5 border-t border-border px-4 py-2 text-sm text-attention-ink">
            {edits.errors.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
        {v.atExecution && v.via === "execution" && (
          <div className="space-y-2 border-t border-border px-4 py-3">
            <p className="text-sm">
              <span className="font-medium">Claim incl. tax: {formatAed(v.gate.totals.gross, { fils: true })}</span>
              <span className="text-muted">
                {" "}
                · {formatAed(v.gate.totals.base, { fils: true })} + tax {formatAed(v.gate.totals.tax, { fils: true })}
              </span>
            </p>
            {v.gate.issues.length > 0 && (
              <ul aria-label="The proof gate" className="space-y-0.5 text-sm text-attention-ink">
                {v.gate.issues.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            <ActingAsNote acting={v.acting} />
            <div className="flex flex-wrap items-center gap-2">
              <Button icon={<Save aria-hidden />} disabled={by === undefined || edits.edits.length === 0 || edits.errors.length > 0} loading={save.pending} onClick={() => by !== undefined && void save.run({ by, submit: false }).then(() => setDone("Line claims saved: still in execution.")).catch(() => undefined)}>
                Save line claims
              </Button>
              <Button
                variant="primary"
                icon={<Send aria-hidden />}
                disabled={by === undefined || edits.errors.length > 0}
                loading={save.pending}
                onClick={() => by !== undefined && void save.run({ by, submit: true }).then((a) => setDone(`Proof submitted · now at ${stageName(a.tradeActivity.stageCode)}`)).catch(() => undefined)}
              >
                Submit proof to finance review
              </Button>
              <SavedNote saved={save.saved} error={save.error} />
            </div>
          </div>
        )}
      </Panel>
      {v.arms.map((a) => (
        <ArmPanel key={a.code} a={a} v={v} edits={edits} w={w} onDone={setDone} />
      ))}
      {p.tradeActivity.stageCode === "ACT.P_DISPUTE_INIT" && (
        <Panel title="The principal's dispute, routed to you">
          <ProofDisputeList stages={INIT} personId={ME} activityId={p.id} empty="No dispute waits on you here." onSettled={setDone} />
        </Panel>
      )}
    </div>
  );
}

/** The record at /trade/execution/:id. */
export default function ProofRecord({ id }: { id: string }) {
  const slice = useWorldSlice(PROOF_RECORD_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: proofRecordView(slice.data, id, ME, asOf), w: slice.data }), [slice.data, id, asOf]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Execution and proof" skeleton={<PageSkeleton />}>
      {({ v, w }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState title={`No trade activity ${id}`} body="Execution and proof open for activities on the new spine." action={<ButtonLink to={pagePath("trade", "execution")}>Back to execution</ButtonLink>} />
          </div>
        ) : (
          <Body key={v.activity.id} v={v} w={w} />
        )
      }
    </Loaded>
  );
}
