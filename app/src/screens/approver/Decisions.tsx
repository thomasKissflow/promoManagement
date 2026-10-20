// Decisions on the new spine (rebase T2.4, Act 7): the queue by approval level with SLA ageing, overdue badges and
// re-approval markers; for the activity open, its level and why it runs, the brief (F4), the services' re-verification,
// the level-1 co-author editor, and the decision as the approver of record (D30: the presenter holds every slot).
import { useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, FastForward, Pencil, Save, ShieldCheck, Stamp, Undo2 } from "lucide-react";
import { briefText, parseBriefText, type BriefAnswer } from "@/ai/features";
import { useLiveAi } from "@/ai/useLiveAi";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { ActivityStageCode } from "@/domain/types";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import type { LevelQueueItem } from "../shared/activity.logic";
import { ActingAsNote, ActivitySpine, RouteList, SlaChip } from "../shared/ActivityParts";
import { approvalBriefSpec } from "../shared/aiFacts.logic";
import { APPROVAL_KEYS } from "../shared/approval.logic";
import { BAND_TONE, Emphasised, ENVELOPE_TONE, PromotionRef, VerdictBlock } from "../shared/ApprovalParts";
import { decisionWrite, type DecisionChoice, type DecisionKind } from "../shared/decision.logic";
import { DecisionForm } from "../shared/DecisionForm";
import { LiveAiCard } from "../shared/LiveAiCard";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { formatCases, signedPct } from "../trade/reviews.logic";
import type { BriefSection } from "./decisions.logic";
import { changeLine, coauthorPatch, coauthorSummary, levelDecisionsView, type CoauthorEdits, type CoauthorLine, type LevelDecisionsView, type LevelSelection } from "./levels.logic";
import { reapprovalQueue, reapprovalSelection, type ReapprovalItem, type ReapprovalSelection } from "./reapproval.logic";
import { ReapprovalDecision, ReapprovalQueue } from "./Reapprovals";
import { Phase4Decisions } from "./Phase4Decisions";
import { AgreementLevelApprovals } from "../agreements/AgreementApprovals";

const ME = ROLE_PERSON.approver;
const decisionLink = (id: string) => recordHref("approver", "decision", id) ?? pagePath("approver", "decisions");
const BRIEF_LABEL: Record<keyof BriefAnswer, string> = { what: "What", why: "Why", cost: "Cost", forecast: "Forecast", risks: "Risks", recommendation: "Recommendation" };
const cellInput = "h-8 w-24 rounded-control border border-border bg-bg px-2 text-end text-sm tabular-nums disabled:bg-surface";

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

/** F4: the model writes the brief from the computed facts; its recommendation must start with the rules verdict. */
function ApprovalBrief({ s }: { s: LevelSelection }) {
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

function QueueItem({ i, selected }: { i: LevelQueueItem; selected: boolean }) {
  return (
    <li>
      <Link to={decisionLink(i.id)} aria-current={selected ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", selected && "bg-primary-soft hover:bg-primary-soft")}>
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-medium">{i.name}</span>
          <span className="shrink-0 font-semibold tabular-nums">{formatAed(i.amount)}</span>
        </span>
        <span className="block truncate text-xs text-muted">
          <span className="font-mono">{i.id}</span> · {i.partnerName} · {i.approverNames.join(" or ")}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          {i.overdue && <StatusChip tone="critical" icon={<AlertTriangle aria-hidden />}>Escalated</StatusChip>}
          <SlaChip sla={i.sla} />
          {i.reapproval !== null && <StatusChip tone="primary">{i.reapproval}</StatusChip>}
          <span className="text-xs text-muted">starts {formatDate(i.start)}</span>
        </span>
      </Link>
    </li>
  );
}

function Queue({ v }: { v: LevelDecisionsView }) {
  return (
    <Panel title="Approval queue by level" bodyClassName="p-0">
      {v.groups.map((g) => (
        <section key={g.level} aria-label={`Level ${g.level} · ${g.title}`}>
          <h3 className="flex items-center gap-2 border-b border-border bg-surface px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            Level {g.level} · {g.title}
            <span className="rounded-[4px] bg-bg px-1.5 font-medium tabular-nums">{g.items.length}</span>
          </h3>
          {g.items.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">Nothing waits at level {g.level}.</p>
          ) : (
            <ul className="divide-y divide-border border-b border-border">
              {g.items.map((i) => (
                <QueueItem key={i.id} i={i} selected={i.id === v.selectedId} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </Panel>
  );
}

function LevelPanel({ s }: { s: LevelSelection }) {
  const l = s.level;
  if (l === null) return null;
  return (
    <Panel title={`Level ${l.level} · ${l.title}`} actions={<RulesChip label="Routing of record" />}>
      <div className="space-y-3 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <StatusChip tone={l.overdue ? "critical" : "primary"}>{l.stageLabel}</StatusChip>
          <SlaChip sla={s.sla} />
          {s.reapproval !== null && <StatusChip tone="primary">{s.reapproval}</StatusChip>}
        </p>
        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Approver of record</dt>
            <dd className="font-medium">{l.approverNames.join(" or ")}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Escalation</dt>
            <dd className="font-medium">{l.escalationNames.length > 0 ? l.escalationNames.join(" or ") : "None resolved"}</dd>
            {l.overdue && <dd className="text-xs text-muted">Can decide in the overdue step too</dd>}
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted">Why this level runs</dt>
            <dd>{l.reason}</dd>
          </div>
          {s.sla !== null && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Approval SLA</dt>
              <dd className="tabular-nums">
                Due {formatDateTime(s.sla.dueAt)} · {s.sla.ageDays} {s.sla.ageDays === 1 ? "day" : "days"} at this level
              </dd>
            </div>
          )}
        </dl>
        {s.changes.length > 0 && (
          <section aria-label="Changed since submit" className="space-y-1 border-t border-border pt-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Changed since submit</h3>
            <ul className="space-y-1">
              {s.changes.map((c) => (
                <li key={c.at + c.summary}>
                  {changeLine(c)}
                  {c.note !== null && <span className="block text-xs text-muted">{c.note}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Panel>
  );
}

function Facts({ s }: { s: LevelSelection }) {
  const f = s.facts;
  const ta = s.activity.tradeActivity;
  const tile = (label: string, value: ReactNode, note?: ReactNode) => (
    <div className="min-w-0 rounded-panel border border-border px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium tabular-nums">{value}</dd>
      {note !== undefined && <dd className="mt-0.5 text-xs text-muted">{note}</dd>}
    </div>
  );
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {tile("Cost", formatAed(f.promotion.plannedSpend), `${formatAed(ta.plannedSpendInclTax)} incl. tax · ${f.mechanicNames.join(", ")}`)}
      {tile(
        "Envelope",
        <StatusChip tone={ENVELOPE_TONE[f.envelope.tone]} className="tabular-nums">
          {f.envelope.pct} of {f.envelope.shortName}
        </StatusChip>,
        `${formatAed(f.envelope.after)} of ${formatAed(f.envelope.cap)} committed`
      )}
      {tile("Co-funding", ta.cofundingPct === null ? "Not set" : `${ta.cofundingPct}% by ${f.principalName}`, `${ta.activityTypeName} · ${ta.accountLevel === "chain" ? "chain level" : "account level"}`)}
      {tile(
        "Funds risk",
        <StatusChip tone={BAND_TONE[f.risk.band]} className="tabular-nums">
          {f.risk.score}/100 · {f.risk.bandLabel}
        </StatusChip>,
        f.risk.sentence !== null ? <Emphasised text={f.risk.sentence} /> : undefined
      )}
      {s.forecast !== null && tile("Forecast", `${formatCases(s.forecast.incLow)}–${formatCases(s.forecast.incHigh)} incremental cases`, `Baseline ${formatCases(s.forecast.baseline)} cases · margin return ${signedPct(s.forecast.roi)}`)}
    </dl>
  );
}

/** Level 1 edits header and lines as co-author (design §2.4); a change routing reads re-runs routing in this session. */
function Coauthor({ s }: { s: LevelSelection }) {
  const p = s.activity;
  const cofundId = useId();
  const [edits, setEdits] = useState<CoauthorEdits>({});
  const [cofunding, setCofunding] = useState(p.tradeActivity.cofundingPct === null ? "" : String(p.tradeActivity.cofundingPct));
  const write = useWrite((svc, i: { patch: NonNullable<ReturnType<typeof coauthorPatch>["patch"]>; by: string }) => svc.tradeActivities.update(p.id, i.patch, { byPersonId: i.by }));
  const r = coauthorPatch(s.lines, edits, { now: p.tradeActivity.cofundingPct, typed: cofunding });
  const dirty = r.changed.length > 0 || r.errors.length > 0 || cofunding !== (p.tradeActivity.cofundingPct === null ? "" : String(p.tradeActivity.cofundingPct));
  const set = (id: string, k: "qty" | "rate" | "target", value: string) => {
    write.reset();
    setEdits((e) => ({ ...e, [id]: { ...e[id], [k]: value } }));
  };
  const value = (l: CoauthorLine, k: "qty" | "rate" | "target") => edits[l.id]?.[k] ?? String(k === "qty" ? l.plannedQty : k === "rate" ? l.unitRate : (l.targetQty ?? ""));
  const by = s.acting?.personId ?? null;
  const columns: Column<CoauthorLine>[] = [
    {
      key: "item",
      header: "Line",
      cell: (l) => (
        <span className="block min-w-36 py-1.5">
          <span className="block font-medium">{l.item}</span>
          <span className="block text-xs text-muted">
            <span className="font-mono">{l.id.slice(l.id.lastIndexOf("-") + 1)}</span> · {l.mechanic}
          </span>
        </span>
      )
    },
    { key: "qty", header: "Quantity", align: "end", cell: (l) => <input aria-label={`Quantity for ${l.item}`} inputMode="decimal" value={value(l, "qty")} onChange={(e) => set(l.id, "qty", e.target.value)} className={cellInput} /> },
    { key: "rate", header: "Rate", align: "end", hideOnMobile: true, cell: (l) => (l.rateLocked ? <span className="tabular-nums">{formatAed(l.unitRate, { fils: true })}</span> : <input aria-label={`Rate for ${l.item}`} inputMode="decimal" value={value(l, "rate")} onChange={(e) => set(l.id, "rate", e.target.value)} className={cellInput} />) },
    { key: "target", header: "Target, cases", align: "end", cell: (l) => (l.targeted ? <input aria-label={`Sell-out target for ${l.item}`} inputMode="numeric" value={value(l, "target")} onChange={(e) => set(l.id, "target", e.target.value)} className={cellInput} /> : <span className="text-muted">None</span>) },
    { key: "spend", header: "Spend", align: "end", cell: (l) => <span className="whitespace-nowrap tabular-nums">{formatAed(l.plannedSpend)}</span> }
  ];
  return (
    <Panel title="Edit as co-author" actions={<StatusChip icon={<Pencil aria-hidden />}>Level 1</StatusChip>}>
      <div className="space-y-3 text-sm">
        <p className="text-muted">As level 1 you may change the lines and the co-funding before you approve. A change to scope, type, co-funding or amount runs routing again in this session; the activity stays with you.</p>
        <label htmlFor={cofundId} className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Principal co-funding, %</span>
          <input id={cofundId} inputMode="decimal" value={cofunding} onChange={(e) => setCofunding(e.target.value)} className={cn(cellInput, "w-20")} />
        </label>
        <div className="max-h-96 overflow-y-auto rounded-panel border border-border">
          <DataTable caption="Lines you can edit as co-author" rows={s.lines} rowKey={(l) => l.id} columns={columns} />
        </div>
        {(dirty || write.saved !== null || write.error !== null) && (
          <div role="region" aria-label="Co-author changes" className="flex flex-wrap items-center gap-3 rounded-panel border border-border bg-bg px-3 py-2.5">
            {dirty ? (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium tabular-nums">{coauthorSummary(p.plannedSpend, r)}</span>
                  {r.errors.length > 0 && <span className="block text-xs text-critical-ink">{r.errors[0]}</span>}
                </span>
                <Button
                  icon={<Undo2 aria-hidden />}
                  onClick={() => {
                    setEdits({});
                    setCofunding(p.tradeActivity.cofundingPct === null ? "" : String(p.tradeActivity.cofundingPct));
                  }}
                >
                  Discard
                </Button>
                <Button
                  variant="primary"
                  icon={<Save aria-hidden />}
                  disabled={r.patch === null || by === null}
                  loading={write.pending}
                  onClick={() =>
                    r.patch !== null &&
                    by !== null &&
                    void write
                      .run({ patch: r.patch, by })
                      .then(() => setEdits({}))
                      .catch(() => undefined)
                  }
                >
                  Save as co-author
                </Button>
              </>
            ) : (
              <SavedNote saved={write.saved} error={write.error} />
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function choicesFor(s: LevelSelection, target: ActivityStageCode | null): DecisionChoice[] {
  const amount = formatAed(s.activity.plannedSpend);
  const i = s.route.steps.findIndex((x) => x.state === "current");
  const next = s.route.steps[i + 1];
  const onward = next === undefined || next.key === "approved" ? "The activity moves to Approved; the agreement is issued when the distributor confirms" : next.key === "principal" ? `It goes to ${next.who} for principal approval` : `It goes to ${next.who}, ${next.role} (${next.label.toLowerCase()})`;
  const back = s.sendBack.find((x) => x.code === target) ?? s.sendBack[0];
  const level = s.level?.level ?? 0;
  const out: DecisionChoice[] = [
    { kind: "approve", label: `Approve level ${level}`, effect: `${onward}.`, button: `Approve level ${level} · ${amount}`, noteRequired: false, tone: "primary" },
    { kind: "approve_with_note", label: "Approve with note", effect: `${onward}, with your note on the record.`, button: `Approve with note · ${amount}`, noteRequired: true, tone: "primary" }
  ];
  if (back !== undefined) out.push({ kind: "send_back", label: "Send back", effect: `It returns to ${back.label}; your note says what to change.`, button: `Send back to ${back.label}`, noteRequired: true, tone: "secondary" });
  return out;
}

function Verification({ s }: { s: LevelSelection }) {
  const c = s.check;
  const raise = useWrite((svc, _: void) => svc.config.logNotifications(s.tamperNotices, actorFor("approver")));
  if (c === null) return null;
  const v = c.verification.verdict;
  if (v === "ok")
    return (
      <p className="flex items-center gap-2 text-sm text-proof">
        <ShieldCheck className="size-4" aria-hidden /> Routing re-verified: the approvers match the routing of record and the directory behind it.
      </p>
    );
  if (v === "drift")
    return (
      <div className="rounded-panel border border-attention/50 bg-attention-soft p-3 text-sm">
        <p className="font-medium">The directory changed since routing; the routing of record stands.</p>
        {c.notes.map((n) => (
          <p key={n} className="text-xs">
            {n}
          </p>
        ))}
      </div>
    );
  return (
    <div role="alert" className="space-y-2 rounded-panel border border-critical/40 bg-critical-soft p-3 text-sm text-critical-ink">
      <p className="font-medium">{v === "tampered" ? "The routing record does not hold: approval is refused." : v === "stale" ? "Routing must run again before this level can approve." : "The activity has not been routed."}</p>
      {c.verification.issues.map((n) => (
        <p key={n} className="text-xs">
          {n}
        </p>
      ))}
      {s.tamperNotices.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={raise.saved !== null} loading={raise.pending} onClick={() => void raise.run(undefined).catch(() => undefined)}>
            Alert Admin
          </Button>
          <SavedNote saved={raise.saved} error={raise.error} />
        </div>
      )}
    </div>
  );
}

/** Presenter only: decide the middle levels in one go, each as its approver of record, with the note saying so. */
function FastForwardLevels({ s }: { s: LevelSelection }) {
  const { presenter } = useSession();
  const write = useWrite(async (svc, levels: number[]) => {
    for (const level of levels) {
      const p = await svc.tradeActivities.get(s.activity.id);
      const who = p?.tradeActivity.levels[level - 1]?.approverIds[0];
      if (p === null || who === undefined) break;
      await svc.tradeActivities.approve(s.activity.id, { byPersonId: who, note: `Presenter fast-forward (demo): level ${level} approved for its approver of record.` });
    }
  });
  if (!presenter || s.fastForward.length === 0) return null;
  const names = s.fastForward.map((l) => `level ${l} (${s.route.steps.find((x) => x.key === `l${l}`)?.who ?? ""})`);
  return (
    <section aria-label="Presenter: fast-forward" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-panel border border-dashed border-primary/40 bg-primary-soft/40 px-3 py-2 text-sm">
      <StatusChip tone="primary" icon={<FastForward aria-hidden />}>
        Presenter only
      </StatusChip>
      <span className="min-w-48 flex-1">Approve {names.join(" and ")} as their approvers of record, each with a note saying it was fast-forwarded for the demo.</span>
      <Button size="sm" icon={<FastForward aria-hidden />} loading={write.pending} onClick={() => void write.run(s.fastForward).catch(() => undefined)}>
        Fast-forward {s.fastForward.length === 1 ? `level ${s.fastForward[0]}` : `levels ${s.fastForward.join(" and ")}`}
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </section>
  );
}

function useLevelWrite() {
  return useWrite((s, i: { id: string; kind: DecisionKind; note: string; by: string; to: ActivityStageCode | null }) =>
    decisionWrite(i.kind) === "send_back" ? s.tradeActivities.sendBack(i.id, { byPersonId: i.by, note: i.note, to: i.to ?? "ACT.REQ" }) : s.tradeActivities.approve(i.id, { byPersonId: i.by, note: i.kind === "approve_with_note" ? i.note : null })
  );
}

function Detail({ v, decided, onDecided, prefer, onPrefer, reapproval }: { v: LevelDecisionsView; decided: { id: string; label: string } | null; onDecided: (id: string, label: string) => void; prefer: string | null; onPrefer: (id: string) => void; reapproval: ReapprovalSelection | null }) {
  const s = v.selected;
  const write = useLevelWrite();
  const deciderId = useId();
  const targetId = useId();
  const [target, setTarget] = useState<ActivityStageCode | null>(null);
  if (s === null) return <EmptyState icon={<Stamp />} title="Nothing waits at a level" body="Activities waiting at an approval level open here with their level, the brief and the routing of record." />;
  const p = s.activity;
  const spine = s.spine;
  const to = target ?? s.sendBack.find((x) => x.code === "ACT.REQ")?.code ?? s.sendBack[0]?.code ?? null;
  const allowed = s.check?.allowed === true;
  return (
    <section aria-label={`Level decision: ${p.name}`} className="space-y-6">
      <Panel>
        <div className="space-y-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {p.name} <PromotionRef role="approver" id={p.id} className="text-sm font-normal" />
              <StatusChip tone={s.level !== null ? "attention" : "neutral"}>{s.level?.stageLabel ?? s.facts.statusLabel}</StatusChip>
            </h2>
            <p className="text-sm text-muted">
              {s.facts.brandName} × {s.facts.partnerName} · {s.facts.windowText} · built by {s.facts.ownerName}
            </p>
          </div>
          {spine.length > 0 && <ActivitySpine steps={spine} />}
        </div>
      </Panel>
      <LevelPanel s={s} />
      <Panel title="Rules verdict" actions={<RulesChip />}>
        <VerdictBlock verdict={s.facts.verdict} />
      </Panel>
      <ApprovalBrief s={s} />
      <Panel title="The facts" actions={<RulesChip label="Computed now" />}>
        <Facts s={s} />
      </Panel>
      {s.coauthor && allowed && <Coauthor key={p.id} s={s} />}
      <Panel title="Your decision">
        <div className="space-y-4">
          {s.notAtLevel !== null && reapproval !== null ? (
            <ReapprovalDecision key={reapproval.stage} r={reapproval} done={decided?.id === p.id && decided.label.startsWith(`Level ${reapproval.level} re-approved`) ? decided.label : null} onDone={(label) => onDecided(p.id, label)} />
          ) : s.notAtLevel !== null ? (
            decided?.id === p.id ? (
              <section aria-label="Decision recorded" className="space-y-2 rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
                <p className="font-medium">{decidedText(s, decided.label)}</p>
                <SavedNote saved={write.saved} error={null} />
              </section>
            ) : (
              <p className="rounded-panel border border-dashed border-border p-3 text-sm text-muted">{s.notAtLevel}</p>
            )
          ) : (
            <>
              {decided?.id === p.id && (
                <section aria-label="Decision recorded" className="space-y-1 rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
                  <p className="font-medium">{decidedText(s, decided.label)}</p>
                  <SavedNote saved={write.saved} error={null} />
                </section>
              )}
              {s.deciders.length > 1 && (
                <label htmlFor={deciderId} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">Decide as</span>
                  <select id={deciderId} value={s.acting?.personId ?? ""} onChange={(e) => onPrefer(e.target.value)} className="h-9 rounded-control border border-border bg-bg px-2 text-sm">
                    {s.deciders.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                        {d.escalation ? " (escalation)" : ""}
                      </option>
                    ))}
                  </select>
                  {prefer !== null && <span className="text-xs text-muted">chosen</span>}
                </label>
              )}
              <ActingAsNote acting={s.acting} />
              <Verification s={s} />
              {s.check !== null && !s.check.allowed && s.check.verification.verdict !== "tampered" && s.check.verification.verdict !== "stale" && (
                <ul role="alert" className="space-y-1 rounded-panel border border-critical/40 bg-critical-soft p-3 text-sm text-critical-ink">
                  {s.check.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              {s.sendBack.length > 1 && (
                <label htmlFor={targetId} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">A send-back goes to</span>
                  <select id={targetId} value={to ?? ""} onChange={(e) => setTarget(e.target.value as ActivityStageCode)} className="h-9 rounded-control border border-border bg-bg px-2 text-sm">
                    {s.sendBack.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {allowed && s.acting !== null && (
                <DecisionForm
                  key={`${p.id}-${s.level?.level ?? 0}-${to ?? ""}`}
                  choices={choicesFor(s, to)}
                  onDecide={(kind, note) => {
                    const by = s.acting?.personId;
                    if (by === undefined) return;
                    const label = kind === "send_back" ? `Sent back to ${s.sendBack.find((x) => x.code === to)?.label ?? "the request"}` : `Level ${s.level?.level ?? ""} approved`;
                    void write.run({ id: p.id, kind, note, by, to }).then(() => onDecided(p.id, label)).catch(() => undefined);
                  }}
                  pending={write.pending}
                  error={write.error}
                />
              )}
              <FastForwardLevels s={s} />
            </>
          )}
        </div>
      </Panel>
      <Panel title="Approval route of record" actions={<RulesChip label="Routing engine" />}>
        <RouteList route={s.route} />
      </Panel>
    </section>
  );
}

function decidedText(s: LevelSelection, label: string): string {
  const now = s.route.steps.find((x) => x.state === "current");
  const where = now === undefined ? s.facts.statusLabel : now.key === "principal" ? `now with ${now.who} for principal approval` : now.key === "approved" || now.key === "submit" ? `now at ${s.stage}` : `now with ${now.who}, ${now.role} (${now.label.toLowerCase()})`;
  return `${label} · ${now === undefined && s.notAtLevel !== null ? s.notAtLevel.replace(/: there is no level decision to make here\.$/, "") : where}`;
}

/** Decisions (Act 7): the queue by level, and beside it the activity open at /approver/decisions/:id. */
export default function Decisions({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(APPROVAL_KEYS);
  const asOf = useAsOf();
  const [pinned, setPinned] = useState<string | null>(null);
  const [prefer, setPrefer] = useState<string | null>(null);
  const [decided, setDecided] = useState<{ id: string; label: string } | null>(null);
  const target = id ?? pinned ?? undefined;
  const view = useMemo(() => (slice.data === undefined ? undefined : levelDecisionsView(slice.data, target, ME, asOf, prefer)), [slice.data, target, asOf, prefer]);
  const reapprovals = useMemo<ReapprovalItem[]>(() => (slice.data === undefined ? [] : reapprovalQueue(slice.data)), [slice.data]);
  const reapproval = useMemo(() => (slice.data === undefined || view?.selectedId === null || view?.selectedId === undefined ? null : reapprovalSelection(slice.data, view.selectedId, ME)), [slice.data, view?.selectedId]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Decisions" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Decisions by approval level"
            meta="Every trade activity waiting at a level, with its approval deadline. Each decision is recorded for the approver of record; in this one-account demo the presenter holds every approver slot."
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
              { label: "Waiting at a level", value: v.stats.waiting, note: v.stats.waiting === 0 ? "Nothing waiting" : "across levels 1 to 4" },
              { label: "Value waiting", value: formatAed(v.stats.value), note: "planned spend" },
              { label: "Past the deadline", value: v.stats.overdue, note: "not moved to the overdue step yet" },
              { label: "In an overdue step", value: v.stats.escalated, note: "escalation can decide" },
              { label: "Re-approvals", value: v.stats.reapprovals, note: "after a return or send-back" }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 space-y-6 xl:sticky xl:top-6 xl:col-span-4">
              <Queue v={v} />
              <ReapprovalQueue items={reapprovals} selectedId={v.selectedId} />
            </div>
            <div className="min-w-0 xl:col-span-8">
              <Detail
                v={v}
                reapproval={reapproval}
                decided={decided}
                prefer={prefer}
                onPrefer={(x) => setPrefer(x)}
                onDecided={(x, label) => {
                  setPinned(x);
                  setPrefer(null);
                  setDecided({ id: x, label });
                }}
              />
            </div>
          </div>
          <Phase4Decisions />
          <AgreementLevelApprovals />
        </div>
      )}
    </Loaded>
  );
}
