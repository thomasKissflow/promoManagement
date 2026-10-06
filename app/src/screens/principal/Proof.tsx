// The principal's proof acceptance (rebase T3.4, design v2 §2.4 ACT.P_ACCEPT, §5 Principal; Act 4): the posted
// activities this principal co-funds, each with the proof pack the Principal Reporter assembles by rules (lines and the
// proof on each, verified shelf photos, the posted documents the principal may see), and Accept or Dispute with a
// reason, showing before it is sent who will review it (PG Dispute Route, D59). Filtered to the principal's own
// activities (the Kissflow assignee is the Principal role, D36).
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ClipboardCheck, Gavel } from "lucide-react";
import { ROLE_PERSON, scopeFor } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { DisputeRouteReason, Evidence } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, relativeTime } from "@/lib/format";
import { useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote, ActivitySpine } from "../shared/ActivityParts";
import { Loaded } from "../shared/Loaded";
import { SIMULATED_ERP } from "../shared/postingDocs.logic";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { PhotoMosaic } from "./PhotoMosaic";
import { PROOF_KEYS, proofView, type ProofLine, type ProofQueueItem, type ProofSelection, type ProofView } from "./proof.logic";

const ME = ROLE_PERSON.principal;
const proofLink = (id: string) => recordPath("principal", "proof", id);

function QueueList({ title, items, selectedId, empty }: { title: string; items: ProofQueueItem[]; selectedId: string | null; empty: string }) {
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
              <Link to={proofLink(i.id)} aria-current={i.id === selectedId ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", i.id === selectedId && "bg-primary-soft hover:bg-primary-soft")}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{i.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatAed(i.posted)}</span>
                </span>
                <span className="block truncate text-xs text-muted">
                  <span className="font-mono">{i.id}</span> · {i.partnerName}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <StatusChip tone="primary">{i.stageLabel}</StatusChip>
                  {i.cofundingPct !== null && <StatusChip>You co-fund {i.cofundingPct}%</StatusChip>}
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

function LinesTable({ lines }: { lines: ProofLine[] }) {
  return (
    <DataTable<ProofLine>
      caption="Claimed lines and their proof"
      rows={lines}
      rowKey={(l) => l.lineId}
      empty={<p className="p-4 text-sm text-muted">No line is claimed on this activity.</p>}
      columns={[
        {
          key: "line",
          header: "Line",
          cell: (l) => (
            <span className="block min-w-0 py-1">
              <span className="block truncate text-sm">{l.item}</span>
              <span className="block font-mono text-xs text-muted">{l.lineId}</span>
            </span>
          )
        },
        { key: "proof", header: "Proof", hideOnMobile: true, cell: (l) => <span className="break-all text-xs">{l.proofRef ?? (l.photos > 0 ? `${l.photos} verified photo${l.photos === 1 ? "" : "s"}` : "None")}</span> },
        { key: "status", header: "Status", cell: (l) => <StatusChip tone={l.proofStatus === "Verified" ? "proof" : l.proofStatus === "Submitted" ? "primary" : l.proofStatus === "Rejected" ? "critical" : "neutral"}>{l.proofStatus}</StatusChip> },
        { key: "claimed", header: "Claimed", align: "end", cell: (l) => <span className="whitespace-nowrap tabular-nums">{formatAed(l.claimed, { fils: true })}</span> }
      ]}
    />
  );
}

function Decide({ s, onDone, stageName }: { s: ProofSelection; onDone: (text: string) => void; stageName: (code: string) => string }) {
  const [mode, setMode] = useState<"accept" | "dispute">("accept");
  const [reason, setReason] = useState<DisputeRouteReason | "">("");
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const accept = useWrite((svc, by: string) => svc.tradeActivities.principalAccept(s.activity.id, { byPersonId: by, comment: comment.trim() === "" ? null : comment }));
  const dispute = useWrite((svc, by: string) => svc.tradeActivities.principalDispute(s.activity.id, { byPersonId: by, reason: reason as DisputeRouteReason, note }));
  const route = s.routes.find((r) => r.reason === reason);
  const by = s.acting?.personId;
  return (
    <div className="space-y-4 text-sm">
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">Your decision</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="proof-decision" className="size-4 accent-[var(--primary)]" checked={mode === "accept"} onChange={() => setMode("accept")} />
          Accept the proof
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="proof-decision" className="size-4 accent-[var(--primary)]" checked={mode === "dispute"} onChange={() => setMode("dispute")} />
          Dispute it
        </label>
      </fieldset>
      <ActingAsNote acting={s.acting} />
      {mode === "accept" ? (
        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="font-medium">Comment for the distributor (optional)</span>
            <input value={comment} onChange={(e) => setComment(e.target.value)} className="h-9 w-full rounded-control border border-border bg-bg px-2 text-sm" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Check aria-hidden />} disabled={by === undefined} loading={accept.pending} onClick={() => by !== undefined && void accept.run(by).then((a) => onDone(`Accepted · now at ${stageName(a.tradeActivity.stageCode)}`)).catch(() => undefined)}>
              Accept the proof
            </Button>
            <SavedNote saved={accept.saved} error={accept.error} />
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="font-medium">Reason</span>
            <select value={reason} onChange={(e) => setReason(e.target.value as DisputeRouteReason | "")} className="h-9 w-full rounded-control border border-border bg-bg px-2 text-sm">
              <option value="">Choose a reason</option>
              {s.routes.map((r) => (
                <option key={r.reason} value={r.reason}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          {route !== undefined && (
            <p className="rounded-panel border border-border bg-surface p-2 text-xs">
              {route.goesTo}
              {route.redirected !== null && <span className="block text-muted">{route.redirected}</span>}
            </p>
          )}
          <label className="block space-y-1">
            <span className="font-medium">What is disputed (the reviewer reads it)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="w-full rounded-control border border-border bg-bg px-2 py-1.5 text-sm" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={<Gavel aria-hidden />} disabled={by === undefined || reason === "" || note.trim() === ""} loading={dispute.pending} onClick={() => by !== undefined && void dispute.run(by).then((a) => onDone(`Disputed · now at ${stageName(a.tradeActivity.stageCode)}. ${route?.goesTo ?? ""}`.trim())).catch(() => undefined)}>
              Send the dispute
            </Button>
            <SavedNote saved={dispute.saved} error={dispute.error} />
          </div>
        </div>
      )}
    </div>
  );
}

function Detail({ v, decided, onDecided, stageName }: { v: ProofView; decided: { id: string; text: string } | null; onDecided: (id: string, text: string) => void; stageName: (code: string) => string }) {
  const s = v.selected;
  if (s === null) return <EmptyState icon={<ClipboardCheck />} title="No proof waits on you" body="After posting, the activities you co-fund come here with their proof pack for your acceptance." />;
  const p = s.activity;
  return (
    <section aria-label={`Proof acceptance: ${p.name}`} className="space-y-6">
      <Panel>
        <div className="space-y-3">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {p.name} <span className="font-mono text-sm font-normal">{p.id}</span>
            <StatusChip tone={s.atAcceptance ? "attention" : "neutral"}>{s.stageLabel}</StatusChip>
          </h2>
          <p className="text-sm text-muted">
            {s.partnerName} · claimed on the lines {formatAed(s.claimed, { fils: true })} · posted {formatAed(s.posted, { fils: true })}
          </p>
          <ActivitySpine steps={s.spine} />
        </div>
      </Panel>
      <Panel title="Proof pack" actions={<RulesChip label="Assembled by rules" />} bodyClassName="p-0">
        <p className="border-b border-border px-4 py-2 text-xs text-muted">The Principal Reporter assembles the pack from the claimed lines, the proof on each and the posted documents. No AI text is in it.</p>
        <LinesTable lines={s.lines} />
      </Panel>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Posted documents" actions={<StatusChip>{SIMULATED_ERP}</StatusChip>}>
          {s.documents.length === 0 ? (
            <p className="text-sm text-muted">Nothing is posted on this activity yet.</p>
          ) : (
            <ul aria-label="Posted documents" className="divide-y divide-border text-sm">
              {s.documents.map((d) => (
                <li key={`${d.setId}-${d.label}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{d.label}</span> <span className="text-muted">· {d.round}</span>
                    {d.preRebase && <StatusChip className="ms-2">Pre-rebase</StatusChip>}
                    {d.erpDocNo !== null && <span className="block font-mono text-xs text-muted">{d.erpDocNo}</span>}
                  </span>
                  <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(d.amount, { fils: true })}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted">Shown to you: your recovery document and the customer credit note. The distributor's internal share and margin are not shown.</p>
        </Panel>
        <Panel title="Verified shelf photos">
          {s.photos.length === 0 ? (
            <p className="text-sm text-muted">No verified photo on this activity: its proof is by sell-out, invoices or documents.</p>
          ) : (
            <ProofPhotos photos={s.photos} promotionName={p.name} />
          )}
        </Panel>
      </div>
      <Panel title={s.atAcceptance ? "Your decision" : "Decision"}>
        {decided?.id === p.id ? (
          <section aria-label="Decision recorded" className="rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
            <p className="font-medium">{decided.text}</p>
          </section>
        ) : s.atAcceptance ? (
          <div className="space-y-3">
            {s.outcome !== null && s.outcome.response !== null && (
              <p className="rounded-panel border border-border bg-surface p-3 text-sm">
                <span className="font-medium">Response to your dispute: </span>
                {s.outcome.response}
              </p>
            )}
            <Decide key={p.id} s={s} stageName={stageName} onDone={(t) => onDecided(p.id, t)} />
          </div>
        ) : (
          <p className="rounded-panel border border-dashed border-border p-3 text-sm text-muted">{s.outcome?.text ?? `${p.name} is at ${s.stageLabel}.`}</p>
        )}
      </Panel>
    </section>
  );
}

/** Proof acceptance (Act 4): the posted activities waiting on this principal, and the one open at /principal/proof/:id. */
/** The verified photos: the first nine, then all of them on request (the count is always said; story-05). */
function ProofPhotos({ photos, promotionName }: { photos: Array<{ evidence: Evidence; storeName: string }>; promotionName: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? photos : photos.slice(0, PHOTOS_SHOWN);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">
        {photos.length} verified photo{photos.length === 1 ? "" : "s"}
        {shown.length < photos.length ? `; showing ${shown.length}` : ""}
      </p>
      <PhotoMosaic items={shown.map((x) => ({ evidence: x.evidence, storeName: x.storeName, promotionName }))} />
      {photos.length > PHOTOS_SHOWN && (
        <button type="button" onClick={() => setAll((x) => !x)} className="text-sm text-primary hover:underline">
          {all ? `Show the first ${PHOTOS_SHOWN} only` : `Show all ${photos.length} verified photos`}
        </button>
      )}
    </div>
  );
}
const PHOTOS_SHOWN = 9;

export default function Proof({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const { role } = useSession();
  const slice = useWorldSlice(PROOF_KEYS);
  const [pinned, setPinned] = useState<string | null>(null);
  const [decided, setDecided] = useState<{ id: string; text: string } | null>(null);
  const target = id ?? pinned ?? undefined;
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const principalId = scopeFor(role, slice.data.people).principalId ?? slice.data.people.find((x) => x.id === ME)?.orgId ?? "";
    return proofView(slice.data, principalId, target, ME);
  }, [slice.data, target, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Proof acceptance" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title={`Proof to accept for ${v.principalName}`}
            meta="After posting, you accept the proof on the activities you co-fund, or dispute it with a reason. The reason decides who reviews your dispute."
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <RulesChip label="Pack assembled by rules" />
              </>
            }
          />
          <StatStrip
            label="Proof acceptance"
            stats={[
              { label: "Awaiting you", value: v.stats.waiting, note: v.waiting[0]?.name ?? "Nothing waiting" },
              { label: "Posted value awaiting", value: formatAed(v.stats.posted, { compact: true }), note: "customer side, posted rounds" },
              { label: "In dispute review", value: v.stats.inDispute, note: "with the reviewer the route named" },
              { label: "Accepted", value: v.stats.accepted, note: "on the new spine" },
              { label: "ERP", value: "Simulated", note: "document numbers are simulated" }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-4">
              <Panel title="Proof acceptance queue" bodyClassName="p-0">
                <QueueList title="Awaiting your acceptance" items={v.waiting} selectedId={v.selectedId} empty="No posted activity waits on you." />
                <QueueList title="In dispute review" items={v.inDispute} selectedId={v.selectedId} empty="No dispute of yours is under review." />
                <QueueList title="Accepted" items={v.accepted} selectedId={v.selectedId} empty="Nothing accepted yet." />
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
        </div>
      )}
    </Loaded>
  );
}
