import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CircleCheck, ClipboardCheck, Route } from "lucide-react";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { planStanding } from "@/domain/engines";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDate, formatDays, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsOf, useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import type { ApprovalFacts } from "../shared/approval.logic";
import { FundsRiskNote } from "../shared/LiveNotes";
import { BAND_TONE, ENVELOPE_TONE, EnvelopeImpactBlock, FundsRiskBlock, GuardianCompare, PromotionRef, Trail, VerdictBlock } from "../shared/ApprovalParts";
import { decisionChoices, type DecisionKind } from "../shared/decision.logic";
import { DecisionForm } from "../shared/DecisionForm";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { FUNDS_KEYS } from "./funds.logic";
import { ActingAsNote, ActivitySpine, RouteList } from "../shared/ActivityParts";
import { approvalsView, suggestedFundsNote, type ApprovalsView, type FundsActivity } from "./approvals.logic";

const ME = ROLE_PERSON.finance;
const decisionLink = (id: string) => recordHref("finance", "decision", id) ?? pagePath("finance", "approvals");

function Queue({ v }: { v: ApprovalsView }) {
  const now = useNow();
  if (v.queue.length === 0) return <EmptyState icon={<ClipboardCheck />} title="Nothing waits on the funds step" body="Submitted promotions arrive here with their envelope impact and funds risk." />;
  return (
    <ul aria-label="Awaiting your funds approval" className="divide-y divide-border">
      {v.queue.map((q) => {
        const selected = q.id === v.selectedId;
        return (
          <li key={q.id}>
            <Link to={decisionLink(q.id)} aria-current={selected ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", selected && "bg-primary-soft hover:bg-primary-soft")}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{q.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatAed(q.amount)}</span>
              </span>
              <span className="block truncate text-xs text-muted">
                <span className="font-mono">{q.id}</span> · {q.partnerName}
              </span>
              <span className="flex flex-wrap gap-1.5">
                <StatusChip tone={ENVELOPE_TONE[q.envelopeTone]} className="tabular-nums">
                  {q.envelopePct} of {q.envelopeShort}
                </StatusChip>
                <StatusChip tone={BAND_TONE[q.riskBand]} className="tabular-nums">
                  Risk {q.riskScore} · {q.riskLabel}
                </StatusChip>
                {q.submittedAt !== null && <span className="text-xs text-muted">submitted {relativeTime(q.submittedAt, now)}</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Recent({ v }: { v: ApprovalsView }) {
  const now = useNow();
  if (v.recent.length === 0) return <p className="text-sm text-muted">You have not decided a funds step yet.</p>;
  return (
    <ul aria-label="Your recent funds decisions" className="space-y-2 text-sm">
      {v.recent.map((r) => (
        <li key={`${r.id}-${r.at}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
          <span className="min-w-0">
            <span className="block truncate">{r.name}</span>
            <span className="block truncate text-xs text-muted">
              <PromotionRef role="finance" id={r.id} /> · {relativeTime(r.at, now)}
            </span>
          </span>
          <StatusChip tone={r.decision.startsWith("Approved") ? "proof" : "critical"}>{r.decision}</StatusChip>
        </li>
      ))}
    </ul>
  );
}

function RouteLine({ f }: { f: ApprovalFacts }) {
  const now = useNow();
  const p = f.promotion;
  const standing = planStanding(p);
  const steps = [
    { key: "submit", label: "Submitted", who: f.ownerName, when: p.submittedAt !== null ? relativeTime(p.submittedAt, now) : "", state: "done" },
    { key: "funds", label: "Funds step", who: "You", when: standing === "pending_funds" ? "now" : "decided", state: standing === "pending_funds" ? "current" : "done" },
    ...(f.authority.next === "authority"
      ? [{ key: "authority", label: `Authority · level ${f.authority.requiredLevel}`, who: f.route.approverName ?? f.route.approverTitle ?? "", when: `${f.route.approverTitle ?? ""}${standing === "pending_authority" ? " · now" : ""}`, state: standing === "pending_authority" ? "current" : standing === "approved" ? "done" : "next" }]
      : []),
    { key: "publish", label: "Publish", who: `Terms to ${f.banner}`, when: "", state: standing === "approved" ? "current" : "next" }
  ];
  return (
    <ol aria-label="Approval route" className="grid gap-2 sm:grid-cols-4">
      {steps.map((s) => (
        <li key={s.key} className={cn("rounded-panel border px-2.5 py-2 text-xs", s.state === "current" ? "border-primary bg-primary-soft" : "border-border", s.state === "next" && "text-muted")}>
          <span className="flex items-center gap-1 font-semibold text-ink">
            {s.state === "done" && <CircleCheck className="size-3.5 text-proof" aria-hidden />}
            {s.label}
            {s.state === "current" && <span className="sr-only"> (now)</span>}
          </span>
          <span className="block truncate">{s.who}</span>
          {s.when !== "" && <span className="block text-muted">{s.when}</span>}
        </li>
      ))}
    </ol>
  );
}

function Detail({ f, a, decidedHere, write, onDecide }: { f: ApprovalFacts; a: FundsActivity | null; decidedHere: boolean; write: ReturnType<typeof useFundsWrite>; onDecide: (kind: DecisionKind, note: string) => void }) {
  const p = f.promotion;
  const standing = planStanding(p);
  const pending = standing === "pending_funds";
  const nextApprover = a !== null ? a.nextWho : f.authority.next === "authority" ? `${f.route.approverName ?? f.route.approverTitle}, ${f.route.approverTitle}` : null;
  return (
    <section aria-label={`Funds decision: ${p.name}`} className="space-y-6">
      <Panel>
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                {p.name} <PromotionRef role="finance" id={p.id} className="text-sm font-normal" />
                <StatusChip tone={pending ? "attention" : standing === "sent_back" || standing === "cancelled" ? "critical" : "proof"}>{f.statusLabel}</StatusChip>
              </h2>
              <p className="text-sm text-muted">
                {f.brandName} × {f.partnerName} · {f.windowText} · {f.storeCount} stores · {f.mechanicNames.join(", ")} · built by {f.ownerName}
              </p>
            </div>
            {p.origin === "agent" && <AgentChip name={AGENTS.next_cycle_planner.name} kind="ai+rules" />}
          </div>
          {f.spine !== null && <ActivitySpine steps={f.spine} />}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">Amount requested</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatAed(p.requestedSpend ?? p.plannedSpend)}</dd>
              <dd className="text-xs text-muted">{p.requestedSpend !== null && p.requestedSpend !== p.plannedSpend ? `planned now ${formatAed(p.plannedSpend)}` : "as planned"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Envelope impact</dt>
              <dd className="text-lg font-semibold tabular-nums">{f.envelope.pct}</dd>
              <dd className="text-xs text-muted">{" "}of {f.envelope.shortName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Funds risk</dt>
              <dd className="text-lg font-semibold tabular-nums">{f.risk.score}/100</dd>
              <dd className="text-xs text-muted">{f.risk.bandLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">After the funds step</dt>
              <dd className="text-lg font-semibold">{a !== null ? a.nextShort : (f.route.approverTitle ?? "No authority step")}</dd>
              <dd className="text-xs text-muted">{a !== null ? (a.nextWho ?? "The agreement is issued") : f.route.why}</dd>
            </div>
          </dl>
        </div>
      </Panel>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Envelope impact" actions={<RulesChip label="Envelope engine" />}>
          <EnvelopeImpactBlock e={f.envelope} planAmount={p.plannedSpend} />
        </Panel>
        <Panel title="Funds risk" actions={<RulesChip label="Funds risk · Rules" />}>
          <div className="space-y-4">
            <FundsRiskBlock risk={f.risk} role="finance" banner={f.banner} />
            <FundsRiskNote promotionId={p.id} risk={f.risk} banner={f.banner} by={actorFor("finance")} />
          </div>
        </Panel>
      </div>

      <Panel title={pending ? "Your decision" : "Decision"}>
        <div className="space-y-4">
          {a !== null ? (
            <details className="group rounded-panel border border-border">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Approval route of record · {a.route.explanation}</summary>
              <div className="border-t border-border p-3">
                <RouteList route={a.route} />
              </div>
            </details>
          ) : (
            <RouteLine f={f} />
          )}
          <p className="flex gap-2 text-sm font-medium">
            <Route className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            {a !== null ? a.next : f.route.next}
          </p>
          <div className="rounded-panel border border-border p-3">
            <div className="mb-2 flex justify-end">
              <RulesChip label="Rules verdict" />
            </div>
            <VerdictBlock verdict={f.verdict} />
          </div>
          {pending && a !== null && <ActingAsNote acting={a.acting} />}
          {pending ? (
            <DecisionForm
              choices={decisionChoices({ step: "funds", amount: p.plannedSpend, ownerName: f.ownerName, nextApprover })}
              suggestedNote={suggestedFundsNote(f)}
              onDecide={onDecide}
              pending={write.pending}
              error={write.error}
            />
          ) : (
            <section aria-label="Decision recorded" className="space-y-2 rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
              <p className="font-medium">
                {standing === "pending_authority" && a !== null
                  ? `Funds approved · now with ${a.route.steps.find((x) => x.state === "current")?.who ?? ""}, ${a.route.steps.find((x) => x.state === "current")?.role ?? ""}`
                  : standing === "pending_authority"
                  ? `Funds approved · now with ${f.route.approverName ?? f.route.approverTitle}, ${f.route.approverTitle}`
                  : standing === "sent_back"
                    ? `Sent back to ${f.ownerName}`
                    : standing === "approved"
                      ? "Approved · the plan is locked and moves to publish"
                      : `${f.statusLabel}: not at the funds step`}
              </p>
              {decidedHere && <SavedNote saved={write.saved} error={null} />}
            </section>
          )}
        </div>
      </Panel>

      <Panel title="Budget Guardian on this envelope" actions={<AgentChip name={AGENTS.budget_guardian.name} kind="ai+rules" />}>
        <GuardianCompare g={f.guardian} role="finance" planName={p.name} promotionId={p.id} by={actorFor("finance")} />
      </Panel>

      <Panel title="Approval trail">
        <Trail trail={f.trail} empty={p.submittedAt !== null ? `Submitted by ${f.ownerName} on ${formatDate(p.submittedAt)}; no step decided yet.` : "Not submitted yet."} />
      </Panel>
    </section>
  );
}

function useFundsWrite() {
  return useWrite(async (s, i: { id: string; kind: DecisionKind; note: string; next: "authority" | "none"; activityBy: string | null }) => {
    // A trade activity moves on the new spine: funds review approves or sends back to the request (rebase T2.4).
    if (i.activityBy !== null)
      return i.kind === "send_back"
        ? s.tradeActivities.sendBack(i.id, { byPersonId: i.activityBy, note: i.note, to: "ACT.REQ" })
        : s.tradeActivities.approve(i.id, { byPersonId: i.activityBy, note: i.kind === "approve_with_note" ? i.note : null });
    return i.kind === "send_back" ? s.promotions.sendBack(i.id, { byPersonId: ME, note: i.note }) : s.promotions.approveFunds(i.id, { byPersonId: ME, note: i.kind === "approve_with_note" ? i.note : null, next: i.next });
  });
}

/** Approvals, the funds step (Act 7): the queue, and beside it the promotion open at /finance/approvals/:id or the largest. */
export default function Approvals({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(FUNDS_KEYS);
  const asOf = useAsOf();
  // The promotion decided here stays open after the write, even when it came in as the default selection.
  const [pinned, setPinned] = useState<string | null>(null);
  const target = id ?? pinned ?? undefined;
  const view = useMemo(() => (slice.data === undefined ? undefined : approvalsView(slice.data, target, ME, asOf)), [slice.data, target, asOf]);
  const write = useFundsWrite();
  const [decided, setDecided] = useState<string | null>(null);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Funds approvals" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Funds step: what waits on you"
            meta="Largest first. Envelope impact, funds risk and the route are computed now; the authority matrix decides where an approval goes next."
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <RulesChip label="Figures computed by rules" />
              </>
            }
          />
          <StatStrip
            label="Funds step"
            stats={[
              { label: "Awaiting you", value: v.stats.awaiting, note: v.queue[0] !== undefined ? `Largest: ${v.queue[0].name}` : "Nothing waiting" },
              { label: "Value awaiting", value: formatAed(v.stats.value), note: "requested at submission" },
              { label: "Highest envelope impact", value: v.stats.highestPct?.pct ?? "None", note: v.stats.highestPct?.envelope ?? "Nothing waiting" },
              { label: "Your average decision", value: v.stats.avgDays === null ? "None yet" : formatDays(v.stats.avgDays), note: `from submission · ${v.stats.decided} decisions` },
              { label: "Sent back, with Trade", value: v.stats.sentBack, note: "waiting on a resubmission" }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 space-y-6 xl:sticky xl:top-6 xl:col-span-4">
              <Panel title={`Awaiting you · ${v.queue.length}`} bodyClassName="p-0">
                <Queue v={v} />
              </Panel>
              <Panel title="Recently decided by you">
                <Recent v={v} />
              </Panel>
            </div>
            <div className="min-w-0 xl:col-span-8">
              {v.facts === null ? (
                <EmptyState
                  icon={<ClipboardCheck />}
                  title={id !== undefined ? `Promotion ${id} was not found` : "Nothing to decide"}
                  body="When Trade Marketing submits a promotion, it opens here with its envelope impact, funds risk and route."
                  action={
                    <Link to={pagePath("finance", "funds")} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                      Back to Funds control <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  }
                />
              ) : (
                <Detail
                  f={v.facts}
                  a={v.activity}
                  write={write}
                  decidedHere={decided === v.facts.promotion.id}
                  onDecide={(kind, note) => {
                    const f = v.facts;
                    if (f === null) return;
                    setPinned(f.promotion.id);
                    setDecided(f.promotion.id);
                    void write.run({ id: f.promotion.id, kind, note, next: f.authority.next, activityBy: v.activity?.acting?.personId ?? null }).catch(() => undefined);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </Loaded>
  );
}
