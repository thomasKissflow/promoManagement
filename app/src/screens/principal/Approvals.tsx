// The principal's Approvals (rebase T2.4, Act 7's last key): the activities waiting on this principal after the internal
// levels (or for its pre-plan agreement), what it co-funds, the internal approvals on record, approve or dispute with a
// reason. A dispute returns the activity to the initiator; after the resubmit it comes back here through level 1.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CornerUpLeft, Stamp } from "lucide-react";
import { ROLE_PERSON, scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatDate, formatDateTime, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsOf, useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote, ActivitySpine, RouteList } from "../shared/ActivityParts";
import { decisionWrite, type DecisionChoice, type DecisionKind } from "../shared/decision.logic";
import { DecisionForm } from "../shared/DecisionForm";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { AgreementPrincipalApprovals } from "../agreements/AgreementApprovals";
import { principalApprovalsView, PRINCIPAL_APPROVAL_KEYS, type PrincipalApprovalsView, type PrincipalQueueItem, type PrincipalSelection } from "./approvals.logic";

const ME = ROLE_PERSON.principal;
const decisionLink = (id: string) => recordHref("principal", "decision", id) ?? pagePath("principal", "approvals");

function QueueList({ title, items, selectedId, empty }: { title: string; items: PrincipalQueueItem[]; selectedId: string | null; empty?: string }) {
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
        <ul className="divide-y divide-border border-b border-border">
          {items.map((i) => (
            <li key={i.id}>
              <Link to={decisionLink(i.id)} aria-current={i.id === selectedId ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", i.id === selectedId && "bg-primary-soft hover:bg-primary-soft")}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{i.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatAed(i.amount)}</span>
                </span>
                <span className="block truncate text-xs text-muted">
                  <span className="font-mono">{i.id}</span> · {i.partnerName}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <StatusChip tone="primary">{i.step}</StatusChip>
                  {i.cofundingPct !== null && <StatusChip className="tabular-nums">Your share {formatAed(i.share)} · {i.cofundingPct}%</StatusChip>}
                  {i.waitingSince !== null && <span className="text-xs text-muted">since {relativeTime(i.waitingSince, now)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const choices = (s: PrincipalSelection): DecisionChoice[] => {
  const amount = formatAed(s.activity.plannedSpend);
  if (s.prePlan)
    return [
      { kind: "approve", label: "Agree the plan", effect: "Planning goes ahead; it comes back to you after the internal levels.", button: `Agree · ${amount}`, noteRequired: false, tone: "primary" },
      { kind: "send_back", label: "Send back", effect: "It returns to the initiator; your note says what to change.", button: "Send back to the initiator", noteRequired: true, tone: "secondary" }
    ];
  return [
    { kind: "approve", label: "Approve", effect: `The activity moves to Approved; the agreement is issued when the distributor confirms. You co-fund ${formatAed(s.share)}.`, button: `Approve · ${amount}`, noteRequired: false, tone: "primary" },
    { kind: "send_back", label: "Dispute", effect: "It returns to the initiator with your reason, then comes back through the internal levels to you.", button: "Dispute and return", noteRequired: true, tone: "secondary" }
  ];
};

function Detail({ s, decided, onDecided }: { s: PrincipalSelection | null; decided: string | null; onDecided: (id: string) => void }) {
  const write = useWrite((svc, i: { id: string; kind: DecisionKind; note: string; by: string; prePlan: boolean }) =>
    i.prePlan
      ? decisionWrite(i.kind) === "send_back"
        ? svc.tradeActivities.sendBack(i.id, { byPersonId: i.by, note: i.note, to: "ACT.REQ" })
        : svc.tradeActivities.approve(i.id, { byPersonId: i.by })
      : svc.tradeActivities.principalDecide(i.id, { byPersonId: i.by, decision: decisionWrite(i.kind) === "send_back" ? "dispute" : "approve", reason: i.kind === "send_back" ? i.note : null })
  );
  if (s === null) return <EmptyState icon={<Stamp />} title="Nothing waits on you" body="Activities you co-fund come here after the distributor's internal levels approve them." />;
  const p = s.activity;
  const ta = p.tradeActivity;
  return (
    <section aria-label={`Principal approval: ${p.name}`} className="space-y-6">
      <Panel>
        <div className="space-y-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {p.name} <span className="font-mono text-sm font-normal">{p.id}</span>
              <StatusChip tone={s.atPrincipal ? "attention" : "neutral"}>{s.stepLabel}</StatusChip>
            </h2>
            <p className="text-sm text-muted">
              {s.brandName} × {s.partnerName} · {formatDate(p.start)} to {formatDate(p.end)} · {ta.activityTypeName}
            </p>
          </div>
          <ActivitySpine steps={s.spine} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">Activity</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatAed(p.plannedSpend)}</dd>
              <dd className="text-xs text-muted tabular-nums">{formatAed(ta.plannedSpendInclTax)} incl. tax</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Your co-funding</dt>
              <dd className="text-lg font-semibold tabular-nums">{ta.cofundingPct === null ? "Not set" : `${ta.cofundingPct}%`}</dd>
              <dd className="text-xs text-muted tabular-nums">{formatAed(s.share)} excluding tax</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Your reference</dt>
              <dd className="text-lg font-semibold">{ta.principalReference ?? "None"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Customer</dt>
              <dd className="text-lg font-semibold">{s.partnerName}</dd>
              <dd className="text-xs text-muted">{ta.customerEngagement === "portal" ? "Accepts on the portal" : "Notified by email"}</dd>
            </div>
          </dl>
        </div>
      </Panel>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="What it buys">
          <ul aria-label="Spend by mechanic" className="divide-y divide-border text-sm">
            {s.mix.map((m) => (
              <li key={m.mechanic} className="flex items-baseline justify-between gap-3 py-2">
                <span>{m.mechanic}</span>
                <span className="font-medium tabular-nums">{formatAed(m.spend)}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Approvals on record" actions={<RulesChip label="Routing of record" />}>
          <RouteList route={s.route} />
        </Panel>
      </div>
      <Panel title="Your decision">
        <div className="space-y-4">
          {s.dispute !== null && (
            <p className="flex gap-2 rounded-panel border border-attention/50 bg-attention-soft p-3 text-sm">
              <CornerUpLeft className="mt-0.5 size-4 shrink-0 text-attention-ink" aria-hidden />
              <span>
                Disputed by {s.dispute.byName} on {formatDateTime(s.dispute.at)}: {s.dispute.reason}
              </span>
            </p>
          )}
          {decided === p.id && (
            <section aria-label="Decision recorded" className="space-y-1 rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <Check className="size-4" aria-hidden />
                {ta.stageCode === "ACT.PRINCIPAL_RET" ? "Disputed · returned to the initiator with your reason" : ta.stageCode === "ACT.REQ" ? "Sent back to the initiator" : `Approved · now at ${s.stepLabel}`}
              </p>
              <SavedNote saved={write.saved} error={null} />
            </section>
          )}
          {s.atPrincipal && s.acting !== null ? (
            <>
              <ActingAsNote acting={s.acting} />
              <DecisionForm
                key={p.id}
                choices={choices(s)}
                onDecide={(kind, note) => {
                  const by = s.acting?.personId;
                  if (by === undefined) return;
                  void write.run({ id: p.id, kind, note, by, prePlan: s.prePlan }).then(() => onDecided(p.id)).catch(() => undefined);
                }}
                pending={write.pending}
                error={write.error}
              />
            </>
          ) : (
            decided !== p.id && <p className="rounded-panel border border-dashed border-border p-3 text-sm text-muted">{p.name} is at {s.stepLabel}: there is no decision for you here.</p>
          )}
        </div>
      </Panel>
    </section>
  );
}

/** Approvals for the principal (Act 7): its queue, and beside it the activity open at /principal/approvals/:id. */
export default function PrincipalApprovals({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(PRINCIPAL_APPROVAL_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const [pinned, setPinned] = useState<string | null>(null);
  const [decided, setDecided] = useState<string | null>(null);
  const target = id ?? pinned ?? undefined;
  const view = useMemo((): PrincipalApprovalsView | undefined => {
    if (slice.data === undefined) return undefined;
    const principalId = scopeFor(role, slice.data.people).principalId ?? "";
    return principalApprovalsView(slice.data, principalId, target, ME, asOf);
  }, [slice.data, target, asOf, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Approvals" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Activities awaiting your approval"
            meta={`${v.principalName}: activities you co-fund come here after the distributor's internal levels. Approve, or dispute with a reason that goes back to the initiator.`}
            chips={<StatusChip>{dataSource}</StatusChip>}
          />
          <StatStrip
            label="Principal approvals"
            stats={[
              { label: "Awaiting you", value: v.stats.awaiting, note: v.stats.awaiting === 0 ? "Nothing waiting" : "after the internal levels" },
              { label: "Your share awaiting", value: formatAed(v.stats.share), note: "at your co-funding rate, excl. tax" },
              { label: "Returned by you", value: v.stats.returned, note: "with the distributor to rework" },
              { label: "Approved by you", value: v.stats.approved, note: "on record" }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:sticky xl:top-6 xl:col-span-4">
              <Panel title="Your queue" bodyClassName="p-0">
                <QueueList title="Awaiting you" items={v.queue} selectedId={v.selectedId} empty="Nothing waits on your approval right now." />
                <QueueList title="Returned by you" items={v.returned} selectedId={v.selectedId} empty="Nothing you returned is being reworked." />
                {v.approved.length > 0 && <QueueList title="Approved by you" items={v.approved} selectedId={v.selectedId} />}
              </Panel>
            </div>
            <div className="min-w-0 xl:col-span-8">
              <Detail
                s={v.selected}
                decided={decided}
                onDecided={(x) => {
                  setPinned(x);
                  setDecided(x);
                }}
              />
            </div>
          </div>
          <AgreementPrincipalApprovals />
        </div>
      )}
    </Loaded>
  );
}
