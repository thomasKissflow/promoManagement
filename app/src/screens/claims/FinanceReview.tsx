// The Claims Analyst's finance review desk (rebase T3.4, design v2 §2.4 ACT.FIN, §5 Claims Analyst; Act 2): the queue of
// activities at finance review, the ones out in the finance rework (each parallel arm and who holds it, re-approvals
// marked), the deduction links waiting to be applied (M1 / M2 labelled, D30), and for the activity open its claimed
// lines with match evidence and anomalies, the four outcomes with the branches they open, the comments rule, the
// posting preview (Simulated ERP) and the Settler's verdict (it clears for posting within its limits, never posts).
import { useMemo, useState, useId } from "react";
import { Link } from "react-router-dom";
import { Bot, CircleCheck, GitFork, Link2, ListChecks } from "lucide-react";
import { useAgentRuntime } from "@/agents/useAgentRuntime";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import { pagePath, recordPath } from "@/app/roles";
import { AGENTS, DEDUCTION_LABELS, ACTIVITY_LABELS, type FinanceOutcome, type TradeActivity } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatPct, relativeTime } from "@/lib/format";
import { useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { confidenceTone } from "@/ui/signature/geometry";
import { ActingAsNote, ActivitySpine } from "../shared/ActivityParts";
import { agentFailure, agentOutcome, OUTCOME_CLASS, type AgentOutcome } from "../shared/agentOutcome.logic";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { DocumentsList } from "../shared/PostingParts";
import { SIMULATED_ERP } from "../shared/postingDocs.logic";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import {
  branchPreview, changeWhichOf, decisionFromOutcomes, FINANCE_REVIEW_KEYS, financeReviewView, type ChangeWhich, type FinanceQueueItem, type FinanceReviewSlice, type FinanceReviewView, type FinanceSelection,
  type LinkItem
} from "./financeReview.logic";
import type { FinanceLineRow } from "@/domain/engines";

const ME = ROLE_PERSON.claims;
const reviewLink = (id: string) => recordPath("claims", "finance-review", id);
const OUTCOMES: FinanceOutcome[] = ["send_to_posting", "insufficient_proof", "master_data_correction", "claim_or_cofunding_change"];
const STATE_TONE = { accepted: "proof", held: "attention", disputed: "critical", changed: "primary", open: "neutral" } as const;
const STATE_LABEL = { accepted: "Accepted", held: "Held for proof", disputed: "Disputed", changed: "Claim change", open: "Not decided" } as const;

function QueueSection({ title, items, selectedId, empty }: { title: string; items: FinanceQueueItem[]; selectedId: string | null; empty: string }) {
  const now = useNow();
  return (
    <section aria-label={title}>
      <h3 className="flex items-center gap-2 border-b border-border bg-surface px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
        {title}
        <span className="rounded-[4px] bg-bg px-1.5 font-medium tabular-nums">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="border-b border-border px-4 py-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-border border-b border-border">
          {items.map((i) => (
            <li key={i.id}>
              <Link to={reviewLink(i.id)} aria-current={i.id === selectedId ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", i.id === selectedId && "bg-primary-soft hover:bg-primary-soft")}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{i.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatAed(i.claimed)}</span>
                </span>
                <span className="block truncate text-xs text-muted">
                  <span className="font-mono">{i.id}</span> · {i.partnerName}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  {i.arms.length === 0 ? <StatusChip tone="primary">{i.stageLabel}</StatusChip> : i.arms.map((a) => <StatusChip key={a.code} tone={a.reapproval ? "primary" : "attention"}>{a.label}</StatusChip>)}
                  {i.preferred && <StatusChip>Preferred reviewer: you</StatusChip>}
                  {i.settlerMay && <StatusChip tone="proof">Settler may complete</StatusChip>}
                  {i.since !== null && <span className="text-xs text-muted">since {relativeTime(i.since, now)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LinkRow({ item, onLinked }: { item: LinkItem; onLinked: (text: string) => void }) {
  const write = useWrite((s, i: LinkItem) => s.claims.linkDeduction(i.deductionId, { by: actorFor("claims"), activityId: i.activityId }));
  const [note, setNote] = useState<string | null>(null);
  const claimHref = recordHref("claims", "claim", item.deductionId);
  return (
    <li className="space-y-1.5 px-4 py-3 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate font-medium">
          {claimHref !== null ? (
            <Link to={claimHref} className="font-mono text-xs text-primary hover:underline">
              {item.deductionId}
            </Link>
          ) : (
            <span className="font-mono text-xs">{item.deductionId}</span>
          )}{" "}
          → {item.activityName}
        </span>
        <span className="shrink-0 font-semibold tabular-nums">{formatAed(item.matchedAmount)}</span>
      </span>
      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <StatusChip>{item.channel}</StatusChip>
        <span>{item.mode === "pending" ? "Recorded, waits for the assignee (M2)" : "Proposed by the Exception Queue Worker"}</span>
        <span>· activity at {item.activityStage}</span>
      </span>
      {note !== null ? (
        <p className="text-xs text-proof">{note}</p>
      ) : item.mode === "pending" ? (
        // An M2 request is on record: the holder's next action applies it, so no second request is offered (D30).
        <p className="text-xs text-muted">{item.note ?? "The link is recorded; the assignee's next action applies it."}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            icon={<Link2 aria-hidden />}
            loading={write.pending}
            onClick={() =>
              void write
                .run(item)
                .then((r) => {
                  const text = `${item.deductionId} → ${item.activityId}: ${r.mode === "M1" ? "M1 · " : r.mode === "M2" ? "M2 · " : ""}${r.note}`;
                  setNote(text);
                  onLinked(text);
                })
                .catch(() => undefined)
            }
          >
            Link {item.deductionId} to {item.activityId}
          </Button>
          <span className="text-xs text-muted">A link now is {item.modeNote}</span>
          <SavedNote saved={null} error={write.error} />
        </div>
      )}
    </li>
  );
}

function Queue({ v, onLinked }: { v: FinanceReviewView; onLinked: (text: string) => void }) {
  return (
    <Panel title="Finance review queue" bodyClassName="p-0">
      <QueueSection title="At finance review" items={v.queue.atReview} selectedId={v.selectedId} empty="Nothing waits on a finance decision." />
      <QueueSection title="In the finance rework" items={v.queue.inRework} selectedId={v.selectedId} empty="No arm is open." />
      <section aria-label="Deduction links waiting">
        <h3 className="flex items-center gap-2 border-b border-border bg-surface px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
          Deduction links waiting
          <span className="rounded-[4px] bg-bg px-1.5 font-medium tabular-nums">{v.queue.toLink.length}</span>
        </h3>
        {v.queue.toLink.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">No proposed link is waiting.</p>
        ) : (
          <ul className="divide-y divide-border">
            {v.queue.toLink.map((l) => (
              <LinkRow key={l.deductionId} item={l} onLinked={onLinked} />
            ))}
          </ul>
        )}
      </section>
    </Panel>
  );
}

function LinesTable({ lines }: { lines: FinanceLineRow[] }) {
  if (lines.length === 0) return <p className="p-4 text-sm text-muted">No claimed line yet: lines arrive by a deduction link or by the initiator's execution claim.</p>;
  return (
    <DataTable<FinanceLineRow>
      caption="Claimed lines and their evidence"
      rows={lines}
      rowKey={(r) => r.lineId}
      columns={[
        {
          key: "line",
          header: "Line",
          cell: (r) => (
            <span className="block min-w-0 py-1">
              <span className="block font-mono text-xs">{r.lineId}</span>
              <span className="block text-sm">{r.description}</span>
              {r.anomalies.length > 0 && <span className="block text-xs text-critical-ink">{r.anomalies.map((a) => a.message).join(" ")}</span>}
              {r.matchReason !== null && r.matchStatus !== "matched" && <span className="block text-xs text-muted">{r.matchReason}</span>}
              {r.openDisputeIds.length > 0 && <span className="block text-xs text-muted">Open: {r.openDisputeIds.join(", ")}</span>}
            </span>
          )
        },
        { key: "claimed", header: "Claimed", align: "end", cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatAed(r.claimed)}</span> },
        { key: "accepted", header: "Accepted", align: "end", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatAed(r.accepted)}</span> },
        {
          key: "out",
          header: "Held or disputed",
          align: "end",
          hideOnMobile: true,
          cell: (r) => <span className="whitespace-nowrap tabular-nums">{r.held > 0 ? `${formatAed(r.held)} held` : r.disputed > 0 ? `${formatAed(r.disputed)} disputed` : r.recovered > 0 ? `${formatAed(r.recovered)} recovered` : "None"}</span>
        },
        {
          key: "evidence",
          header: "Match",
          align: "end",
          cell: (r) => (
            <span className="flex flex-col items-end gap-1">
              <StatusChip tone={STATE_TONE[r.state]}>{STATE_LABEL[r.state]}</StatusChip>
              {r.confidence !== null && <StatusChip tone={confidenceTone(r.confidence)}>{`${r.matchStatus === null ? "" : `${DEDUCTION_LABELS.matchStatus[r.matchStatus]} · `}${formatPct(r.confidence)}`}</StatusChip>}
              {r.source === "execution" && <span className="text-xs text-muted">{r.proofRef ?? "No proof reference"}</span>}
            </span>
          )
        }
      ]}
    />
  );
}

function DecisionPanel({ s, onDone }: { s: FinanceSelection; onDone: (text: string) => void }) {
  const p = s.activity;
  const ids = useId();
  const [outcomes, setOutcomes] = useState<FinanceOutcome[]>(s.suggestedOutcomes);
  const [which, setWhich] = useState<ChangeWhich>(changeWhichOf(s.suggested));
  const [comments, setComments] = useState("");
  const [forPrincipal, setForPrincipal] = useState("");
  const slice = useWorldSlice(FINANCE_REVIEW_KEYS);
  const decision = decisionFromOutcomes(outcomes, which);
  const preview = slice.data === undefined ? null : branchPreview(slice.data as FinanceReviewSlice, p, decision, comments);
  const write = useWrite((svc, i: { by: string }) => svc.tradeActivities.financeDecide(p.id, { by: { kind: "human", personId: i.by }, decision, comments: comments.trim() === "" ? null : comments, commentsForPrincipal: forPrincipal.trim() === "" ? null : forPrincipal }));
  const toggle = (o: FinanceOutcome) => setOutcomes((xs) => (xs.includes(o) ? xs.filter((x) => x !== o) : [...xs, o]));
  const ok = preview !== null && preview.issues.length === 0 && s.acting !== null;
  return (
    <div className="space-y-4">
      <p className="text-sm">
        <span className="font-medium">The line decisions suggest: </span>
        {s.suggestedOutcomes.length === 0 ? "nothing yet (decide the lines first)" : s.suggestedOutcomes.map((o) => ACTIVITY_LABELS.financeOutcome[o]).join(" + ")}
        <span className="text-muted"> · you can change it before you submit.</span>
      </p>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Outcomes (choose one or more; they run in parallel)</legend>
        {OUTCOMES.map((o) => (
          <label key={o} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={outcomes.includes(o)} onChange={() => toggle(o)} />
            <span>{ACTIVITY_LABELS.financeOutcome[o]}</span>
          </label>
        ))}
      </fieldset>
      {outcomes.includes("claim_or_cofunding_change") && (
        <fieldset className="space-y-1 rounded-panel border border-border p-3">
          <legend className="px-1 text-sm font-medium">What changes?</legend>
          {(["claim", "cofunding", "both"] as const).map((w) => (
            <label key={w} className="flex items-center gap-2 text-sm">
              <input type="radio" name={`${ids}-which`} className="size-4 accent-[var(--primary)]" checked={which === w} onChange={() => setWhich(w)} />
              {w === "claim" ? "The claim on the lines" : w === "cofunding" ? "The principal co-funding" : "Both"}
            </label>
          ))}
        </fieldset>
      )}
      {preview !== null && decision.length > 0 && (
        <section aria-label="What this decision opens" className="space-y-2 rounded-panel border border-border bg-surface p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <GitFork className="size-4 text-primary" aria-hidden />
            {preview.arms.length === 0 ? "No rework arm" : `${preview.arms.length === 1 ? "One arm" : `${preview.arms.length} arms in parallel`}`}
          </p>
          {preview.arms.length > 0 && (
            <ul className="space-y-1">
              {preview.arms.map((a) => (
                <li key={a.code}>
                  <span className="font-medium">{a.label}</span> · {a.who}
                  <span className="block text-xs text-muted">{a.does}</span>
                </li>
              ))}
            </ul>
          )}
          {preview.reapprovals.length > 0 && (
            <p className="text-xs">
              <span className="font-medium">Re-approval after a finance change: </span>
              {preview.reapprovals.map((r) => `${r.label} (${r.who})`).join(", then ")}
            </p>
          )}
          <p className="text-xs text-muted">{preview.then}</p>
        </section>
      )}
      <label className="block space-y-1 text-sm">
        <span className="font-medium">
          Finance comments{preview?.commentsRequired === true ? " (required)" : " (optional when the decision is Send to posting alone)"}
        </span>
        <textarea value={comments} onChange={(e) => setComments(e.target.value)} rows={3} className="w-full rounded-control border border-border bg-bg px-2 py-1.5 text-sm" />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Comments for the principal (optional, notified)</span>
        <input value={forPrincipal} onChange={(e) => setForPrincipal(e.target.value)} className="h-9 w-full rounded-control border border-border bg-bg px-2 text-sm" />
      </label>
      {preview !== null && preview.issues.length > 0 && (
        <ul aria-label="Before you can submit" className="space-y-1 text-sm text-attention-ink">
          {preview.issues.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      <ActingAsNote acting={s.acting} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          icon={<ListChecks aria-hidden />}
          disabled={!ok}
          loading={write.pending}
          onClick={() => {
            const by = s.acting?.personId;
            if (by === undefined) return;
            void write
              .run({ by })
              .then((a: TradeActivity) => onDone(`${decision.map((d) => ACTIVITY_LABELS.financeDecision[d]).join(" + ")} · now at ${slice.data?.stageMap.find((r) => r.stageCode === a.tradeActivity.stageCode)?.label ?? a.tradeActivity.stageCode}`))
              .catch(() => undefined);
          }}
        >
          Record the finance decision
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function SettlerPanel({ s }: { s: FinanceSelection }) {
  const runtime = useAgentRuntime();
  const [summary, setSummary] = useState<AgentOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const v = s.settler;
  return (
    <div className="space-y-3 text-sm">
      <p className="font-medium">{v.mayComplete ? "Within its limits: the Settler may complete Send to posting." : "Outside its limits: this stays with you."}</p>
      <ul className="space-y-1 text-muted">
        {v.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="text-xs text-muted">It clears for posting; the round is parked and Commercial Finance approves the posting (D29). It never approves or posts.</p>
      {s.atReview && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            icon={<Bot aria-hidden />}
            disabled={!v.mayComplete}
            loading={busy}
            onClick={() => {
              setBusy(true);
              void runtime
                .settlerOn(s.activity.id)
                .then((r) => setSummary(agentOutcome(r)))
                .catch((e: unknown) => setSummary(agentFailure(e)))
                .finally(() => setBusy(false));
            }}
          >
            Let the Settler complete it
          </Button>
        </div>
      )}
      {summary !== null && <p className={`text-sm ${OUTCOME_CLASS[summary.tone]}`}>{summary.text}</p>}
    </div>
  );
}

function Detail({ v, decided, onDecided, onLinked }: { v: FinanceReviewView; decided: { id: string; text: string } | null; onDecided: (id: string, text: string) => void; onLinked: (text: string) => void }) {
  const s = v.selected;
  if (s === null)
    return <EmptyState icon={<CircleCheck />} title="Nothing to review" body="Activities arrive at finance review when a deduction is linked or the initiator submits proof from execution." />;
  const p = s.activity;
  return (
    <section aria-label={`Finance review: ${p.name}`} className="space-y-6">
      <Panel>
        <div className="space-y-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {p.name} <span className="font-mono text-sm font-normal">{p.id}</span>
              <StatusChip tone={s.atReview ? "attention" : "neutral"}>{s.stageLabel}</StatusChip>
            </h2>
            <p className="text-sm text-muted">
              {s.partnerName} · {s.principalName} · {s.source}
              {s.cofunding.now !== null && ` · co-funding ${s.cofunding.now}%${s.cofunding.initial !== null && s.cofunding.initial !== s.cofunding.now ? ` (${s.cofunding.initial}% on entry)` : ""}`}
            </p>
          </div>
          <ActivitySpine steps={s.spine} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">Claimed</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatAed(s.totals.claimed)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Accepted</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatAed(s.totals.accepted)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Held for proof</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatAed(s.totals.held)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Disputed</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatAed(s.totals.disputed)}</dd>
              {s.totals.proofDisputed > 0 && <dd className="text-xs text-muted">{formatAed(s.totals.proofDisputed)} of it for missing proof</dd>}
            </div>
          </dl>
        </div>
      </Panel>

      {s.arms.length > 0 && (
        <Panel title="Finance rework: open arms" actions={<RulesChip label="Parallel arms, joined" />}>
          <ul aria-label="Open arms" className="space-y-2 text-sm">
            {s.arms.map((a) => (
              <li key={a.code} className="flex flex-wrap items-center gap-2">
                <StatusChip tone={a.reapproval ? "primary" : "attention"}>{a.label}</StatusChip>
                <span>
                  {a.who} <span className="text-muted">· {a.holds.toLowerCase()}</span>
                </span>
                {a.reapproval && <StatusChip tone="primary">Re-approval after a finance change</StatusChip>}
              </li>
            ))}
          </ul>
          {s.lastDecision !== null && (
            <p className="mt-3 text-xs text-muted">
              Decided: {s.lastDecision.outcomes}
              {s.lastDecision.comments !== null && ` · "${s.lastDecision.comments}"`}. The join waits for every arm.
            </p>
          )}
        </Panel>
      )}

      {s.links.length > 0 && (
        <Panel title="Deductions waiting to link here" bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {s.links.map((l) => (
              <LinkRow key={l.deductionId} item={l} onLinked={onLinked} />
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Claimed lines" bodyClassName="p-0" actions={<RulesChip label="Matching and anomalies" />}>
        <LinesTable lines={s.lines} />
      </Panel>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Posting preview" actions={<StatusChip>{SIMULATED_ERP}</StatusChip>}>
          {s.preview === null ? (
            <p className="text-sm text-muted">Nothing is cleared for posting yet: accepted money not yet settled forms the next round.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm">
                <span className="font-medium">The round Send to posting parks: {formatAed(s.preview.gross, { fils: true })}</span>
                <span className="text-muted">
                  {" "}
                  · {s.preview.lineCount} {s.preview.lineCount === 1 ? "line" : "lines"} · principal {s.preview.origin.toLowerCase()}, fund check {s.preview.fundCheck}, recovery by {s.preview.method.toLowerCase()}
                </span>
              </p>
              {s.preview.status === "blocked" ? <p className="text-sm text-critical-ink">{s.preview.issues.join(" ")}</p> : <DocumentsList docs={s.preview.documents} omitted={s.preview.omitted} label="Posting preview documents" />}
            </div>
          )}
        </Panel>
        <Panel title="Straight-Through Settler" actions={<AgentChip name={AGENTS.straight_through_settler.name} kind="rules" />}>
          <SettlerPanel s={s} />
        </Panel>
      </div>

      <Panel title={s.atReview ? "Your finance decision" : "Finance decision"}>
        {decided?.id === p.id ? (
          <section aria-label="Decision recorded" className="space-y-2 rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
            <p className="font-medium">{decided.text}</p>
          </section>
        ) : s.atReview ? (
          <DecisionPanel key={p.id} s={s} onDone={(t) => onDecided(p.id, t)} />
        ) : (
          <p className="rounded-panel border border-dashed border-border p-3 text-sm text-muted">
            {p.name} is at {s.stageLabel}: there is no finance decision to make here.
            {s.arms.length > 0 && ` It returns when ${s.arms.map((a) => a.holds.toLowerCase()).join(" and ")} close${s.arms.length === 1 ? "s" : ""} the open arm${s.arms.length === 1 ? "" : "s"}.`}
          </p>
        )}
      </Panel>
    </section>
  );
}

/** Finance review (Act 2): the queue, and beside it the activity open at /claims/finance-review/:id. */
export default function FinanceReview({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(FINANCE_REVIEW_KEYS);
  const [pinned, setPinned] = useState<string | null>(null);
  const [decided, setDecided] = useState<{ id: string; text: string } | null>(null);
  const [linked, setLinked] = useState<string | null>(null);
  const target = id ?? pinned ?? undefined;
  const view = useMemo(() => (slice.data === undefined ? undefined : financeReviewView(slice.data, target, ME)), [slice.data, target]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Finance review" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Finance review: what waits on a decision"
            meta="Line decisions suggest the outcome; each outcome other than Send to posting opens its own arm, and they run in parallel. Posting approval stays with Commercial Finance."
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <RulesChip label="Figures computed by rules" />
              </>
            }
          />
          <StatStrip
            label="Finance review"
            stats={[
              { label: "At finance review", value: v.stats.atReview, note: v.queue.atReview[0]?.name ?? "Nothing waiting" },
              { label: "Claimed value", value: formatAed(v.stats.value), note: "on the activities at review" },
              { label: "In the finance rework", value: v.stats.inRework, note: "arms open with the initiator or approvers" },
              { label: "Links waiting", value: v.stats.toLink, note: "deductions matched to an activity" },
              { label: "Settler may complete", value: v.stats.settlerMay, note: "within its limits" }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-4">
              <Queue v={v} onLinked={setLinked} />
              <p className="mt-2 text-xs text-muted">
                Deductions and their match evidence: <Link to={pagePath("claims", "inbox")} className="text-primary hover:underline">Deductions</Link>.
              </p>
            </div>
            <div className="min-w-0 space-y-4 xl:col-span-8">
              {linked !== null && (
                <section aria-label="Link recorded" className="rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
                  <p className="font-medium">{linked}</p>
                </section>
              )}
              <Detail
                v={v}
                onLinked={setLinked}
                decided={decided}
                onDecided={(x, text) => {
                  setPinned(x);
                  setDecided({ id: x, text });
                }}
              />
            </div>
          </div>
        </div>
      )}
    </Loaded>
  );
}
