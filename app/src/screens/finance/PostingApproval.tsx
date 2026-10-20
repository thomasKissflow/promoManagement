// Commercial Finance's posting approval (rebase T3.4, design v2 §2.4 ACT.POST_APPR, §3.5; Act 3): the rounds parked on
// entry to posting approval, each with its four documents (credit note with per-line tax, the debit note or fund draw
// the recovery rule chose, distributor share, margin adjustment; zero ones omitted and said so), the simulated ERP
// numbers and the idempotency key. Approve is a person's decision (D29: no agent acts here); Send back goes to finance
// review and reverses the parked set first (D67). Principal disputes routed to Finance are reviewed below.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CornerUpLeft, Stamp } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath, recordPath } from "@/app/roles";
import { cn } from "@/lib/cn";
import { formatAed, formatDateTime, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import type { TradeActivity } from "@/domain/types";
import { ActingAsNote, ActivitySpine } from "../shared/ActivityParts";
import { Loaded } from "../shared/Loaded";
import { DocumentsList } from "../shared/PostingParts";
import { PARK_TONE, SIMULATED_ERP } from "../shared/postingDocs.logic";
import { ProofDisputeList } from "../shared/ProofDisputes";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { POSTING_KEYS, postingView, type PostingSelection, type PostingView, type SetView } from "./posting.logic";

import { RebatePostingQueue } from "../agreements/RebatePosting";
const ME = ROLE_PERSON.finance;
const FINANCE_DISPUTE = ["ACT.P_DISPUTE"] as const;
const postingLink = (id: string) => recordPath("finance", "posting", id);

function Queue({ v }: { v: PostingView }) {
  const now = useNow();
  if (v.queue.length === 0) return <EmptyState icon={<Stamp />} title="Nothing waits on posting approval" body="A round arrives here, parked, when finance review sends it to posting." />;
  return (
    <ul aria-label="Awaiting posting approval" className="divide-y divide-border">
      {v.queue.map((q) => (
        <li key={q.id}>
          <Link to={postingLink(q.id)} aria-current={q.id === v.selectedId ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", q.id === v.selectedId && "bg-primary-soft hover:bg-primary-soft")}>
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-medium">{q.name}</span>
              <span className="shrink-0 font-semibold tabular-nums">{formatAed(q.gross, { fils: true })}</span>
            </span>
            <span className="block truncate text-xs text-muted">
              <span className="font-mono">{q.id}</span> · {q.partnerName}
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <StatusChip tone="attention">{q.round} parked</StatusChip>
              <StatusChip>{q.documents} documents</StatusChip>
              {q.parkedAt !== null && <span className="text-xs text-muted">parked {relativeTime(q.parkedAt, now)}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SetFacts({ set }: { set: SetView }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
      <div>
        <dt className="text-xs text-muted">Round</dt>
        <dd className="font-semibold">{set.round}</dd>
        <dd className="font-mono text-xs text-muted">{set.setId}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Customer side</dt>
        <dd className="font-semibold tabular-nums">{formatAed(set.gross, { fils: true })}</dd>
        <dd className="text-xs text-muted tabular-nums">
          {formatAed(set.base, { fils: true })} + tax {formatAed(set.tax, { fils: true })}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Recovery</dt>
        <dd className="font-semibold">{set.method}</dd>
        <dd className="text-xs text-muted">Fund check {set.fundCheck}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-muted">Idempotency key</dt>
        <dd className="break-all font-mono text-xs">{set.idempotencyKey}</dd>
        <dd className="text-xs text-muted">a repeat writes nothing</dd>
      </div>
    </dl>
  );
}

function Decide({ s, onDone, stageName }: { s: PostingSelection; onDone: (text: string) => void; stageName: (code: string) => string }) {
  const [reason, setReason] = useState("");
  const approve = useWrite((svc, by: string) => svc.tradeActivities.approvePosting(s.activity.id, { by: { kind: "human", personId: by } }));
  const back = useWrite((svc, i: { by: string; note: string }) => svc.tradeActivities.sendBack(s.activity.id, { byPersonId: i.by, note: i.note, to: "ACT.FIN" }));
  const by = s.acting?.personId;
  const label = (a: TradeActivity) => `now at ${stageName(a.tradeActivity.stageCode)}`;
  return (
    <div className="space-y-4">
      <p className="text-sm">{s.next}</p>
      <p className="text-xs text-muted">No agent acts at posting approval: the Straight-Through Settler clears for posting, a person approves it (D29).</p>
      <ActingAsNote acting={s.acting} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          icon={<Stamp aria-hidden />}
          disabled={by === undefined || s.set === null}
          loading={approve.pending}
          onClick={() => by !== undefined && void approve.run(by).then((a) => onDone(`Posted to the ${SIMULATED_ERP} · ${label(a)}`)).catch(() => undefined)}
        >
          Approve posting · {formatAed(s.set?.gross ?? 0, { fils: true })}
        </Button>
        <SavedNote saved={approve.saved} error={approve.error} />
      </div>
      <div className="space-y-2 border-t border-border pt-3">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Send back to {s.sendBackTo}: why</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="w-full rounded-control border border-border bg-bg px-2 py-1.5 text-sm" />
        </label>
        <p className="text-xs text-muted">The parked set is reversed first (documents kept, nothing posts, the credit note is void); the next entry parks the same round as the next attempt.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            icon={<CornerUpLeft aria-hidden />}
            disabled={by === undefined || reason.trim() === ""}
            loading={back.pending}
            onClick={() => by !== undefined && void back.run({ by, note: reason }).then(() => onDone(`Sent back to ${s.sendBackTo} · the parked set is reversed before posting`)).catch(() => undefined)}
          >
            Send back and reverse
          </Button>
          <SavedNote saved={back.saved} error={back.error} />
        </div>
      </div>
    </div>
  );
}

function Rounds({ rounds }: { rounds: SetView[] }) {
  if (rounds.length === 0) return <p className="text-sm text-muted">No posting set on this activity yet.</p>;
  return (
    <ul aria-label="Rounds of this activity" className="divide-y divide-border text-sm">
      {rounds.map((r) => (
        <li key={r.setId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
          <span className="min-w-0">
            <span className="font-medium">{r.round}</span> <span className="font-mono text-xs text-muted">{r.setId}</span>
            {r.preRebase && (
              <StatusChip className="ms-2" tone="neutral">
                Pre-rebase
              </StatusChip>
            )}
            {r.reversalReason !== null && <span className="block text-xs text-muted">{r.reversalReason}</span>}
          </span>
          <span className="flex items-center gap-2">
            <StatusChip tone={PARK_TONE[r.status]}>{r.statusLabel}</StatusChip>
            <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.gross, { fils: true })}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Detail({ v, decided, onDecided, stageName }: { v: PostingView; decided: { id: string; text: string } | null; onDecided: (id: string, text: string) => void; stageName: (code: string) => string }) {
  const s = v.selected;
  if (s === null) return <EmptyState icon={<Stamp />} title="Nothing to approve" body="Parked rounds open here with their four documents and the simulated ERP numbers." />;
  const p = s.activity;
  return (
    <section aria-label={`Posting approval: ${p.name}`} className="space-y-6">
      <Panel>
        <div className="space-y-3">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {p.name} <span className="font-mono text-sm font-normal">{p.id}</span>
            <StatusChip tone={s.atApproval ? "attention" : "neutral"}>{s.stageLabel}</StatusChip>
          </h2>
          <p className="text-sm text-muted">
            {s.partnerName} · {s.principalName}
            {s.financeDecision !== null && ` · finance review: ${s.financeDecision}`}
          </p>
          <ActivitySpine steps={s.spine} />
        </div>
      </Panel>
      <Panel
        title="Four-document posting"
        actions={
          s.set !== null ? (
            <StatusChip tone={PARK_TONE[s.set.status]}>{s.set.statusLabel}</StatusChip>
          ) : (
            <StatusChip>{SIMULATED_ERP}</StatusChip>
          )
        }
      >
        {s.set === null ? (
          <p className="text-sm text-muted">No posting set is parked for this activity.</p>
        ) : (
          <div className="space-y-4">
            <SetFacts set={s.set} />
            <DocumentsList docs={s.set.docs} omitted={s.set.omitted} label="Documents to post" />
            {s.set.erpNumbers !== null && (
              <p className="text-xs text-muted">
                {SIMULATED_ERP} numbers: <span className="font-mono">{s.set.erpNumbers}</span>
                {s.set.parkedAt !== null && ` · parked ${formatDateTime(s.set.parkedAt)}`}
                {s.set.postedAt !== null && ` · posted ${formatDateTime(s.set.postedAt)}${s.set.postedBy !== null ? ` by ${s.set.postedBy}` : ""}`}
              </p>
            )}
          </div>
        )}
      </Panel>
      <Panel title={s.atApproval ? "Your decision" : "Decision"}>
        {decided?.id === p.id ? (
          <section aria-label="Decision recorded" className="space-y-2 rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
            <p className="font-medium">{decided.text}</p>
            <Link to={pagePath("finance", "erp")} className="inline-flex items-center gap-1 text-primary hover:underline">
              Open the ERP monitor <ArrowRight className="size-4" aria-hidden />
            </Link>
          </section>
        ) : s.atApproval ? (
          <Decide key={p.id} s={s} stageName={stageName} onDone={(t) => onDecided(p.id, t)} />
        ) : (
          <p className="rounded-panel border border-dashed border-border p-3 text-sm text-muted">
            {p.name} is at {s.stageLabel}: there is no posting decision to make here.
          </p>
        )}
      </Panel>
      <Panel title="Rounds of this activity">
        <Rounds rounds={s.rounds} />
      </Panel>
    </section>
  );
}

/** Posting approval (Act 3): the parked rounds, and beside it the activity open at /finance/posting/:id. */
export default function PostingApproval({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(POSTING_KEYS);
  const asOf = useAsOf();
  const [pinned, setPinned] = useState<string | null>(null);
  const [decided, setDecided] = useState<{ id: string; text: string } | null>(null);
  const target = id ?? pinned ?? undefined;
  const view = useMemo(() => (slice.data === undefined ? undefined : postingView(slice.data, target, ME, asOf)), [slice.data, target, asOf]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Posting approval" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Posting approval: what is parked for you"
            meta={`Each round was parked on entry with its documents and ${SIMULATED_ERP} numbers. Approve posts it; Send back reverses it first.`}
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <StatusChip>{SIMULATED_ERP}</StatusChip>
                <RulesChip label="Posting split by rules" />
              </>
            }
          />
          <StatStrip
            label="Posting approval"
            stats={[
              { label: "Awaiting you", value: v.stats.waiting, note: v.queue[0]?.name ?? "Nothing parked" },
              { label: "Value parked", value: formatAed(v.stats.value, { compact: true }), note: "customer side, incl. tax" },
              { label: "Documents", value: v.stats.documents, note: "zero documents are not posted" },
              { label: "Awaiting ERP references", value: v.stats.awaitingErp, note: "posted, not yet returned", to: pagePath("finance", "erp") },
              { label: "Posted today", value: v.stats.postedToday, note: SIMULATED_ERP, to: pagePath("finance", "erp") }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 space-y-6 xl:col-span-4">
              <Panel title={`Awaiting posting approval · ${v.queue.length}`} bodyClassName="p-0">
                <Queue v={v} />
              </Panel>
              <Panel title="Principal disputes for Finance">
                <ProofDisputeList stages={FINANCE_DISPUTE} personId={ME} empty="No principal dispute is routed to Finance." />
              </Panel>
            </div>
            <div className="min-w-0 xl:col-span-8">
              <Detail
                v={v}
                stageName={(code) => slice.data?.stageMap.find((r) => r.stageCode === code)?.label ?? code}
                decided={decided}
                onDecided={(x, text) => {
                  setPinned(x);
                  setDecided({ id: x, text });
                }}
              />
            </div>
          </div>
          <RebatePostingQueue />
        </div>
      )}
    </Loaded>
  );
}
