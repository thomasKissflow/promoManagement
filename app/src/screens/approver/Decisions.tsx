import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Route, Stamp } from "lucide-react";
import { briefText, parseBriefText, type BriefAnswer } from "@/ai/features";
import { useLiveAi } from "@/ai/useLiveAi";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import type { StageKey } from "@/domain/types";
import { formatAed, formatDate, formatDays, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsOf, useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { LifecycleStrip } from "@/ui/signature/LifecycleStrip";
import { approvalBriefSpec } from "../shared/aiFacts.logic";
import { APPROVAL_KEYS, DECISION_LABEL } from "../shared/approval.logic";
import { LiveAiCard } from "../shared/LiveAiCard";
import { BAND_TONE, Emphasised, ENVELOPE_TONE, PromotionRef, Trail, VerdictBlock } from "../shared/ApprovalParts";
import { decisionChoices, type DecisionKind } from "../shared/decision.logic";
import { DecisionForm } from "../shared/DecisionForm";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { formatCases, signedPct } from "../trade/reviews.logic";
import { decisionsView, type BriefSection, type DecisionItem, type DecisionsView } from "./decisions.logic";

const ME = ROLE_PERSON.approver;
const decisionLink = (id: string) => recordHref("approver", "decision", id) ?? pagePath("approver", "decisions");

const BRIEF_LABEL: Record<keyof BriefAnswer, string> = { what: "What", why: "Why", cost: "Cost", forecast: "Forecast", risks: "Risks", recommendation: "Recommendation" };

function BriefList({ sections }: { sections: ReadonlyArray<Pick<BriefSection, "key" | "label" | "text">> }) {
  return (
    <dl className="space-y-1.5">
      {sections.map((b) => (
        <div key={b.key} className="grid gap-x-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <dt className="font-semibold">{b.label}</dt>
          <dd className={cn(b.key === "recommendation" && "font-medium")}>{b.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * F4: the model writes the one-screen brief from the computed facts (Phase 7). Its recommendation must start with the
 * rules verdict or the answer is refused; the illustrative brief written by code is the fallback.
 */
function ApprovalBrief({ s }: { s: NonNullable<DecisionsView["selected"]> }) {
  const f = s.facts;
  const spec = approvalBriefSpec(f, s.forecast, s.brief);
  const ai = useLiveAi({
    feature: "approvalBrief",
    kind: "approval_brief",
    recordRef: { kind: "promotion", id: f.promotion.id },
    tag: "AI + rules",
    basis: "the rules verdict and the facts on this screen",
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => ({ text: briefText(r), textAr: null }),
    by: actorFor("approver")
  });
  return (
    <LiveAiCard
      ai={ai}
      title="Approval brief"
      tag="AI + rules"
      basis="the rules verdict and the facts on this screen"
      rulesVerdict={<RulesChip label={`Rules: ${f.verdict.label}`} />}
      fallback={{ state: "preview", illustrative: true, basis: "the rules verdict and the facts on this screen", body: <BriefList sections={s.brief} /> }}
      render={(o) => {
        const b = parseBriefText(o.text);
        return b === null ? <p>{o.text}</p> : <BriefList sections={(Object.keys(BRIEF_LABEL) as Array<keyof BriefAnswer>).map((k) => ({ key: k, label: BRIEF_LABEL[k], text: b[k] }))} />;
      }}
    />
  );
}

function QueueSection({ title, items, selectedId, empty }: { title: string; items: DecisionItem[]; selectedId: string | null; empty?: string }) {
  const now = useNow();
  return (
    <section aria-label={title}>
      <h3 className="flex items-center gap-2 border-b border-border bg-surface px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
        {title}
        <span className="rounded-[4px] bg-bg px-1.5 font-medium tabular-nums">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        empty !== undefined && <p className="px-4 py-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((i) => {
            const selected = i.id === selectedId;
            return (
              <li key={i.id}>
                <Link to={decisionLink(i.id)} aria-current={selected ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", selected && "bg-primary-soft hover:bg-primary-soft")}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">{i.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatAed(i.amount)}</span>
                  </span>
                  <span className="block truncate text-xs text-muted">
                    <span className="font-mono">{i.id}</span> · {i.partnerName}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <StatusChip tone="primary">{i.why}</StatusChip>
                    <StatusChip tone={i.group === "mine" ? "attention" : "neutral"}>{i.where}</StatusChip>
                    <span className="text-xs text-muted">
                      starts {formatDate(i.start)}
                      {i.waitingSince !== null && <> · waiting {relativeTime(i.waitingSince, now).replace(/ ago$/, "")}</>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Facts({ s }: { s: NonNullable<DecisionsView["selected"]> }) {
  const now = useNow();
  const f = s.facts;
  const tile = (label: string, value: ReactNode, note?: ReactNode) => (
    <div className="min-w-0 rounded-panel border border-border px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium tabular-nums">{value}</dd>
      {note !== undefined && <dd className="mt-0.5 text-xs text-muted">{note}</dd>}
    </div>
  );
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {tile("Cost", formatAed(f.promotion.plannedSpend), `${f.mechanicNames.join(", ")} · ${f.storeCount} stores`)}
      {tile(
        "Envelope",
        <StatusChip tone={ENVELOPE_TONE[f.envelope.tone]} className="tabular-nums">
          {f.envelope.pct} of {f.envelope.shortName}
        </StatusChip>,
        `${formatAed(f.envelope.after)} of ${formatAed(f.envelope.cap)} committed · ${formatAed(f.envelope.availableAfter)} left`
      )}
      {s.forecast !== null && tile("Forecast", `${formatCases(s.forecast.incLow)}–${formatCases(s.forecast.incHigh)} incremental cases`, `Baseline ${formatCases(s.forecast.baseline)} cases · margin return ${signedPct(s.forecast.roi)}`)}
      {tile(
        "Funds risk",
        <StatusChip tone={BAND_TONE[f.risk.band]} className="tabular-nums">
          {f.risk.score}/100 · {f.risk.bandLabel}
        </StatusChip>,
        f.risk.sentence !== null ? <Emphasised text={f.risk.sentence} /> : undefined
      )}
      {tile("Why it's here", f.route.why, f.route.reason)}
      {s.fundsNote !== null
        ? tile("Funds step", `${DECISION_LABEL[s.fundsNote.decision as keyof typeof DECISION_LABEL]} by ${s.fundsNote.byName}`, `${relativeTime(s.fundsNote.at, now)}${s.fundsNote.note !== null ? " · note in the trail below" : ""}`)
        : tile("Funds step", f.promotion.status === "pending_funds" ? "Awaiting Commercial Finance" : "Not reached yet")}
    </dl>
  );
}

function Brief({ v, write, decidedHere, onDecide }: { v: DecisionsView; write: ReturnType<typeof useAuthorityWrite>; decidedHere: boolean; onDecide: (kind: DecisionKind, note: string) => void }) {
  const s = v.selected;
  if (s === null) return <EmptyState icon={<Stamp />} title="Nothing to decide" body="Promotions the authority matrix routes to you open here with the rules verdict and the approval brief." />;
  const f = s.facts;
  const p = f.promotion;
  const mine = s.notYours === null;
  return (
    <section aria-label={`Approval brief: ${p.name}`} className="space-y-6">
      <Panel>
        <div className="space-y-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {p.name} <PromotionRef role="approver" id={p.id} className="text-sm font-normal" />
              <StatusChip tone={mine ? "attention" : p.status === "approved" ? "proof" : "neutral"}>{f.statusLabel}</StatusChip>
            </h2>
            <p className="text-sm text-muted">
              {f.brandName} × {f.partnerName} · {f.windowText} · built by {f.ownerName}
            </p>
          </div>
          <LifecycleStrip current={(p.stage === "closed" ? "review" : p.stage) as StageKey} />
        </div>
      </Panel>
      <Panel title="Rules verdict" actions={<RulesChip />}>
        <VerdictBlock verdict={f.verdict} />
      </Panel>
      <ApprovalBrief s={s} />
      <Panel title="The facts" actions={<RulesChip label="Computed now" />}>
        <Facts s={s} />
      </Panel>
      <Panel title={mine ? "Your decision" : "Decision"}>
        <div className="space-y-4">
          <p className="flex gap-2 text-sm font-medium">
            <Route className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            {f.route.reason}
          </p>
          {mine ? (
            <DecisionForm choices={decisionChoices({ step: "authority", amount: p.plannedSpend, ownerName: f.ownerName, nextApprover: null })} onDecide={onDecide} pending={write.pending} error={write.error} />
          ) : decidedHere ? (
            <section aria-label="Decision recorded" className="space-y-2 rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
              <p className="font-medium">
                {p.status === "approved"
                  ? `Approved · the plan is locked and now at ${p.stage === "publish" ? "Publish" : p.stage}: trade terms go to ${f.banner} next`
                  : p.status === "sent_back"
                    ? `Sent back to ${f.ownerName}`
                    : p.status === "rejected"
                      ? "Rejected · the envelope is released"
                      : f.statusLabel}
              </p>
              <SavedNote saved={write.saved} error={null} />
            </section>
          ) : (
            <p className="rounded-panel border border-dashed border-border p-3 text-sm text-muted">{s.notYours}</p>
          )}
        </div>
      </Panel>
      <Panel title="Approval trail">
        <Trail trail={f.trail} empty="No step decided yet." />
      </Panel>
    </section>
  );
}

function useAuthorityWrite() {
  return useWrite((s, i: { id: string; kind: DecisionKind; note: string }) => {
    switch (i.kind) {
      case "approve":
        return s.promotions.approveAuthority(i.id, { byPersonId: ME, note: null });
      case "approve_with_note":
        return s.promotions.approveAuthority(i.id, { byPersonId: ME, note: i.note });
      case "send_back":
        return s.promotions.sendBack(i.id, { byPersonId: ME, note: i.note });
      case "reject":
        return s.promotions.reject(i.id, { byPersonId: ME, note: i.note });
    }
  });
}

/** Decisions (Act 7): the Approver's queue, and beside it the rules verdict and the approval brief for the one open. */
export default function Decisions({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(APPROVAL_KEYS);
  const asOf = useAsOf();
  const [pinned, setPinned] = useState<string | null>(null);
  const target = id ?? pinned ?? undefined;
  const view = useMemo(() => (slice.data === undefined ? undefined : decisionsView(slice.data, target, ME, asOf)), [slice.data, target, asOf]);
  const write = useAuthorityWrite();
  const [decided, setDecided] = useState<string | null>(null);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Decisions" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Promotions that need your authority"
            meta={`${v.me.name} · ${v.me.title}, authority level ${v.me.level}. The authority matrix routes each plan by value, mechanic and account.`}
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <RulesChip label="Routing and verdicts by rules" />
              </>
            }
          />
          <StatStrip
            label="Decisions"
            stats={[
              { label: "Awaiting you", value: v.stats.awaiting, note: v.stats.awaiting === 0 ? "Nothing at your step" : "at the authority step" },
              { label: "Value awaiting you", value: formatAed(v.stats.value), note: "planned spend" },
              { label: "Your average decision", value: v.stats.avgDays === null ? "None yet" : formatDays(v.stats.avgDays), note: `over ${v.stats.decided} decisions` },
              { label: "Coming to you", value: v.stats.coming, note: `${formatAed(v.stats.comingValue, { compact: true })} at funds or in drafts` },
              { label: "With the Head of Sales", value: v.stats.other, note: v.stats.otherWith !== null ? `${v.stats.otherWith} decides` : "Nothing routed there" }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:sticky xl:top-6 xl:col-span-4">
              <Panel title="Approval queue" bodyClassName="p-0">
                <QueueSection title="Awaiting you" items={v.queue.mine} selectedId={v.selectedId} empty="Nothing waits on your authority right now. Plans coming to you are listed below." />
                <QueueSection title="Coming to you" items={v.queue.coming} selectedId={v.selectedId} empty="No plan above your threshold is in progress." />
                {v.queue.other.length > 0 && <QueueSection title="Routed to the Head of Sales" items={v.queue.other} selectedId={v.selectedId} />}
              </Panel>
            </div>
            <div className="min-w-0 xl:col-span-8">
              <Brief
                v={v}
                write={write}
                decidedHere={v.selected !== null && decided === v.selected.facts.promotion.id}
                onDecide={(kind, note) => {
                  const s = v.selected;
                  if (s === null) return;
                  setPinned(s.facts.promotion.id);
                  setDecided(s.facts.promotion.id);
                  void write.run({ id: s.facts.promotion.id, kind, note }).catch(() => undefined);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </Loaded>
  );
}
