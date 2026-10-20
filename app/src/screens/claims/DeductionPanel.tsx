// The deduction's own panel on its record (rebase T3.4, design v2 §2.7; D30, D58, D63): its steps on the PG Deduction
// graph, the channel and who read it, the classification, and the three things the Claims Analyst does here: record the
// match the rules found, link the matched lines to the activity (M1 or M2, said before and after), and close the remainder
// with a dispute. Phase 4: an unmatched remainder goes to the sales unit claim, and a deduction in that loop closes with
// Dispute, Charge-back or Write-off (ClaimLoop.tsx).
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Gavel, Link2, ListChecks } from "lucide-react";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { DEDUCTION_LABELS, type Claim, type DeductionFields, type RoleKey } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { ClaimLoop, RouteToClaim } from "./ClaimLoop";
import { matchInputFrom, matchSummary, matchWouldChange, type ClaimRecordView, type DeductionView } from "./claimRecord.logic";

const ME = ROLE_PERSON.claims;

function Steps({ d }: { d: DeductionView }) {
  return (
    <ol className="flex w-full gap-1" aria-label="Deduction steps">
      {d.steps.map((s) => (
        <li key={s.code} className="min-w-0 flex-1">
          <span className="sr-only">{`${s.label}: ${s.state === "current" ? "current step" : s.state}`}</span>
          <span aria-hidden className={cn("block h-1.5 rounded-full", s.state === "done" && "bg-ink", s.state === "current" && "bg-primary", s.state === "next" && "bg-border")} />
          <span aria-hidden className={cn("mt-1.5 block truncate text-xs", s.state === "next" ? "text-muted" : "text-ink", s.state === "current" && "font-semibold text-primary")}>
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function MatchBlock({ v, role }: { v: ClaimRecordView; role: RoleKey }) {
  const d = v.deduction as DeductionView;
  const s = d.suggestion;
  const write = useWrite((svc, _x: null) => {
    const input = matchInputFrom(s as NonNullable<typeof s>);
    return svc.claims.matchDeduction(v.claim.id, { by: actorFor("claims"), lines: input.lines, proposedActivityId: input.proposedActivityId, note: "Matched by the rules: account, stage, period, brand, invoice no., then confidence." });
  });
  if (s === null) return null;
  const changes = matchWouldChange(v);
  return (
    <section aria-label="Match" className="space-y-2 border-t border-border pt-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ListChecks className="size-4 text-muted" aria-hidden /> Match
      </h3>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <RulesChip label="Rules · computed now" /> {matchSummary(s)}
      </p>
      <p className="text-xs text-muted">The hard filters run in order (account, stage, period, brand, invoice no.); a line that passes them is scored by plan, evidence, ERP invoice and amount. Each line shows its trail below.</p>
      {role === "claims" && changes && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" icon={<ListChecks aria-hidden />} loading={write.pending} onClick={() => void write.run(null).catch(() => undefined)}>
            Record the match: {DEDUCTION_LABELS.classification[s.classification]}
          </Button>
          <SavedNote saved={write.saved} error={write.error} />
        </div>
      )}
      {role === "claims" && !changes && <SavedNote saved={write.saved} error={write.error} />}
    </section>
  );
}

function LinkBlock({ v, role }: { v: ClaimRecordView; role: RoleKey }) {
  const d = v.deduction as DeductionView;
  const l = d.link;
  const [note, setNote] = useState<string | null>(null);
  const write = useWrite((svc, activityId: string) => svc.claims.linkDeduction(v.claim.id, { by: actorFor("claims"), activityId }));
  if (l.activity === null && l.state === "none") {
    return (
      <section aria-label="Link to the activity" className="space-y-1 border-t border-border pt-3 text-sm">
        <h3 className="flex items-center gap-2 font-semibold">
          <Link2 className="size-4 text-muted" aria-hidden /> Link to the activity
        </h3>
        <p className="text-muted">{l.refusal ?? "No activity to link."}</p>
      </section>
    );
  }
  const a = l.activity;
  return (
    <section aria-label="Link to the activity" className="space-y-2 border-t border-border pt-3 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <Link2 className="size-4 text-muted" aria-hidden /> Link to the activity
      </h3>
      {a !== null && (
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{a.name}</span>
          <span className="font-mono text-xs text-muted">{a.id}</span>
          <StatusChip tone={l.atFinanceReview ? "primary" : "neutral"}>{a.stageLabel}</StatusChip>
          <StatusChip tone={l.state === "applied" ? "proof" : "attention"}>{l.state === "applied" ? "Linked" : l.state === "requested" ? "Link requested (M2)" : "Proposed"}</StatusChip>
        </p>
      )}
      {l.proposedBy !== null && <p className="text-muted">{l.state === "requested" ? `Recorded by ${l.proposedBy}; it waits for ${l.holders} (M2, D30).` : `Proposed by ${l.proposedBy}: the Claims Analyst applies it (D55).`}</p>}
      {l.state === "applied" && d.matchNote !== null && <p className="text-muted">{d.matchNote}</p>}
      {l.state !== "applied" && l.modeNote !== null && l.refusal === null && role === "claims" && (
        <p className="rounded-control border border-border bg-surface px-3 py-2 text-xs">
          With {l.holders} holding the step, a link now is <span className="font-medium">{l.modeNote}</span>
        </p>
      )}
      {l.state !== "applied" && l.modeNote !== null && l.refusal === null && role !== "claims" && (
        <p className="text-xs text-muted">
          The Claims Analyst links it{l.mode !== null ? ` (${l.mode} in the one-account demo, D30)` : ""}.
        </p>
      )}
      {l.state !== "applied" && l.refusal !== null && <p className="text-muted">{l.refusal}</p>}
      {role === "claims" && l.state !== "applied" && l.state !== "requested" && l.refusal === null && a !== null && note === null && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            icon={<Link2 aria-hidden />}
            loading={write.pending}
            onClick={() =>
              void write
                .run(a.id)
                .then((r) => setNote(`${v.claim.id} → ${a.id}: ${r.mode === "M1" ? "M1 · " : r.mode === "M2" ? "M2 · " : ""}${r.note}`))
                .catch(() => undefined)
            }
          >
            Link {v.claim.id} to {a.name}
          </Button>
          <SavedNote saved={null} error={write.error} />
        </div>
      )}
      {note !== null && (
        <section aria-label="Link recorded" className="rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">
          {note}
        </section>
      )}
      {l.atFinanceReview && a !== null && role === "claims" && (
        <Link to={recordPath("claims", "finance-review", a.id)} className="inline-block text-primary hover:underline">
          Open {a.name} at finance review
        </Link>
      )}
    </section>
  );
}

function CloseBlock({ v, role }: { v: ClaimRecordView; role: RoleKey }) {
  const d = v.deduction as DeductionView;
  const c = d.close;
  const noteId = useId();
  const [text, setText] = useState("");
  const write = useWrite((svc, note: string) => svc.claims.closeDeduction(v.claim.id, { byPersonId: ME, outcome: "dispute", note: note.trim() === "" ? null : note.trim() }));
  const [done, setDone] = useState<string | null>(null);
  if (d.stageCode === "DED.DONE") {
    return (
      <section aria-label="Close the remainder" className="space-y-1 border-t border-border pt-3 text-sm">
        <h3 className="flex items-center gap-2 font-semibold">
          <Gavel className="size-4 text-muted" aria-hidden /> Close the remainder
        </h3>
        <p className="text-muted">
          Closed{d.closedAt !== null ? ` ${formatDateTime(d.closedAt)}` : ""}
          {d.preRebase ? " (before the rebase)" : ""}. {d.closeNote ?? ""}
        </p>
        {done !== null && <p className="text-proof">{done}</p>}
      </section>
    );
  }
  if (!c.open) return null;
  const label = c.remainderTotal > 0 ? `Close with a dispute · ${formatAed(c.remainderTotal)}` : "Close: nothing left to dispute";
  return (
    <section aria-label="Close the remainder" className="space-y-2 border-t border-border pt-3 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <Gavel className="size-4 text-muted" aria-hidden /> Close the remainder
      </h3>
      {c.remainder.length === 0 ? (
        <p className="text-muted">Every line matched: closing completes the deduction.</p>
      ) : (
        <ul aria-label="Remainder lines" className="divide-y divide-border rounded-panel border border-border">
          {c.remainder.map((r) => (
            <li key={r.lineId} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
              <span className="min-w-0">
                <span className="font-mono text-xs">{r.lineId}</span> <StatusChip tone={r.status === "duplicate" ? "critical" : "attention"}>{r.status === "duplicate" ? "Duplicate" : "Unmatched"}</StatusChip>
                <span className="block text-xs text-muted">
                  {r.alreadyDisputed && r.toDispute === 0 ? "Already disputed" : `A dispute card opens for ${formatAed(r.toDispute)}`}
                  {r.route !== null && ` · route: ${r.route.label} → ${r.route.owner}, reply in ${r.route.slaDays} days`}
                </span>
              </span>
              <span className="font-medium tabular-nums">{formatAed(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">Here the remainder closes with a dispute. A remainder nothing matched can go to the sales unit claim first; after the claim, Close also offers Charge-back and Write-off.</p>
      {role === "claims" && (
        <>
          <label htmlFor={noteId} className="block text-xs text-muted">
            Close note (optional)
          </label>
          <textarea id={noteId} rows={2} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-control border border-border bg-bg px-3 py-2 text-sm" />
          {!c.allowed && c.reason !== null && <p className="text-attention-ink">{c.reason}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              icon={<Gavel aria-hidden />}
              disabled={!c.allowed}
              loading={write.pending}
              onClick={() =>
                void write
                  .run(text)
                  .then((r) => setDone(r.disputes.length === 0 ? `Closed ${v.claim.id}: ${c.remainderTotal > 0 ? "the remainder was already disputed" : "nothing left to dispute"}.` : `Closed ${v.claim.id} with ${r.disputes.length === 1 ? "a dispute" : `${r.disputes.length} disputes`}: ${r.disputes.map((x) => x.id).join(", ")}.`))
                  .catch(() => undefined)
              }
            >
              {label}
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </>
      )}
    </section>
  );
}

/** The deduction: steps, channel and reader, classification, then match, link and close. */
export function DeductionPanel({ v, role }: { v: ClaimRecordView; role: RoleKey }) {
  const d = v.deduction;
  if (d === null) return null;
  return (
    <Panel title="Deduction" actions={<StatusChip tone={d.stageCode === "DED.DONE" ? "proof" : "primary"}>{d.stageLabel}</StatusChip>}>
      <div className="space-y-4">
        <Steps d={d} />
        <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted">Channel</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            {d.channel}
            {d.simulated && <StatusChip>Simulated</StatusChip>}
            {d.uploadedBy !== null && <span className="text-xs text-muted">uploaded by {d.uploadedBy}</span>}
          </dd>
          <dt className="text-muted">Read</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            {d.readBy.ai && <StatusChip tone="ai">AI + rules</StatusChip>}
            <span>{d.readBy.label}</span>
          </dd>
          <dt className="text-muted">Statement</dt>
          <dd>
            <span className="font-mono text-xs">{d.statementReference}</span> · {formatDate(d.statementDate)} · <span className="font-medium tabular-nums">{formatAed(d.statementAmount)}</span>
          </dd>
          <dt className="text-muted">Classification</dt>
          <dd>{d.classification ?? <span className="text-muted">Set when the lines are matched</span>}</dd>
          <dt className="text-muted">Matched</dt>
          <dd className="tabular-nums">
            {formatAed(d.matchedAmount)} · duplicate {formatAed(d.duplicateAmount)} · unmatched {formatAed(d.unmatchedAmount)}
          </dd>
        </dl>
        <MatchBlock v={v} role={role} />
        {v.claim.deduction?.claimRoute == null && <LinkBlock v={v} role={role} />}
        {v.claim.deduction?.claimRoute != null ? (
          <ClaimLoop claim={v.claim as Claim & { deduction: DeductionFields }} role={role} />
        ) : (
          <>
            <RouteToClaim claim={v.claim as Claim & { deduction: DeductionFields }} role={role} allowed={d.close.allowed} />
            <CloseBlock v={v} role={role} />
          </>
        )}
      </div>
    </Panel>
  );
}
