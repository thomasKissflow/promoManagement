import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileSearch } from "lucide-react";
import { pagePath } from "@/app/roles";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import type { Person } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { DISPUTE_KEYS, disputeView, type DisputeView, type ThreadEntry } from "../shared/disputeView.logic";
import { DISPUTE_REASON_LABEL, DISPUTE_STATUS_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { StoredPhotoCheck } from "../shared/PartnerPhotoCheck";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { Thread } from "../shared/Thread";
import { useWrite } from "../shared/useWrite";
import { photosAwaitingCheck, resolveProposal, type Proposal } from "./disputeRecord.logic";

function OurCase({ v }: { v: DisputeView }) {
  if (v.duplicateOf !== null) {
    return (
      <p className="text-sm">
        Repeats <span className="font-mono text-xs">{v.duplicateOf.retailerRef}</span>, already deducted on <span className="font-mono text-xs">{v.duplicateOf.claimId}</span>
        {v.duplicateOf.settlementId !== null && (
          <>
            {" "}
            and settled on <span className="font-mono text-xs">{v.duplicateOf.settlementId}</span>
          </>
        )}
        .
      </p>
    );
  }
  if (v.stores.length === 0) return <p className="text-sm text-muted">No stores named on this dispute.</p>;
  return (
    <ul className="divide-y divide-border rounded-panel border border-border text-sm">
      {v.stores.map((s) => (
        <li key={s.storeId} className="flex flex-wrap items-center gap-2 px-3 py-2">
          <span className="min-w-0 flex-1 font-medium">{s.name}</span>
          {s.verifiedNow ? <StatusChip tone="proof">Verified photo</StatusChip> : <StatusChip tone="critical">No verified photo</StatusChip>}
          {s.missedOn !== null && <span className="text-xs text-muted">Visit missed {formatDate(s.missedOn)}</span>}
        </li>
      ))}
    </ul>
  );
}

function CheckPhoto({ entry }: { entry: ThreadEntry }) {
  const noteId = useId();
  const [note, setNote] = useState("");
  const write = useWrite((s, state: "pass" | "fail") => s.execution.overrideVerdict(entry.evidence?.id ?? "", { byPersonId: ROLE_PERSON.claims, check: "display", state, note }));
  return (
    <div className="space-y-3 rounded-panel border border-attention/40 p-3">
      <p className="text-sm font-medium">
        {entry.storeName}: the display on this photo needs a person's check
      </p>
      {entry.evidence !== null && <StoredPhotoCheck evidenceId={entry.evidence.id} />}
      <label htmlFor={noteId} className="block text-sm font-medium">
        What you checked
      </label>
      <input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: gondola end with the promotion banner and promoted SKUs visible" className="h-8 w-full rounded-control border border-border bg-bg px-2 text-sm" />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" disabled={note.trim() === ""} loading={write.pending} onClick={() => void write.run("pass").catch(() => undefined)}>
          Display is present
        </Button>
        <Button size="sm" variant="danger" disabled={note.trim() === ""} loading={write.pending} onClick={() => void write.run("fail").catch(() => undefined)}>
          No display on this photo
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function Resolve({ v, proposal }: { v: DisputeView; proposal: Proposal }) {
  const [recovered, setRecovered] = useState(String(proposal.recovered));
  const [accepted, setAccepted] = useState(String(proposal.accepted));
  const [writtenOff, setWrittenOff] = useState(String(proposal.writtenOff));
  const r = Number(recovered) || 0;
  const a = Number(accepted) || 0;
  const wo = Number(writtenOff) || 0;
  const fils = (x: number) => Math.round(x * 100);
  // Compared in fils, as the services do, so 0.1 + 0.2 style sums balance.
  const balanced = fils(r) + fils(a) + fils(wo) === fils(v.dispute.amount) && r >= 0 && a >= 0 && wo >= 0;
  const write = useWrite((s, _: void) => s.disputes.resolve(v.dispute.id, { byPersonId: ROLE_PERSON.claims, recovered: r, accepted: a, writtenOff: wo, note: proposal.basis }));
  const field = (label: string, value: string, set: (x: string) => void) => (
    <label className="block space-y-1 text-sm">
      <span className="text-muted">{label}</span>
      <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ""))} className="h-8 w-full rounded-control border border-border bg-bg px-2 tabular-nums" />
    </label>
  );
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <RulesChip label="Proposed by rules" /> {proposal.basis}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {field("Recovered (AED)", recovered, setRecovered)}
        {field("Accepted (AED)", accepted, setAccepted)}
        {field("Written off (AED)", writtenOff, setWrittenOff)}
      </div>
      {!balanced && <p className="text-sm text-critical-ink">The three amounts must add up to {formatAed(v.dispute.amount, { fils: true })}.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!balanced} loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
          Resolve: {formatAed(r, { fils: true })} recovered, {formatAed(a, { fils: true })} accepted
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function SendToRetailer({ v }: { v: DisputeView }) {
  const write = useWrite((s, _: void) => s.disputes.move(v.dispute.id, "with_retailer", actorFor("claims")));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
        Send to {v.party}
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function Body({ v, people }: { v: DisputeView; people: readonly Person[] }) {
  const d = v.dispute;
  const pending = photosAwaitingCheck(v);
  const proposal = resolveProposal(v);
  const claimHref = v.claim === null ? null : recordHref("claims", "claim", v.claim.id);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            <span className="font-mono">{d.id}</span> · {v.party}
          </>
        }
        chips={
          <>
            <StatusChip tone={v.open ? "attention" : "proof"}>{DISPUTE_STATUS_LABEL[d.status]}</StatusChip>
            <StatusChip>{DISPUTE_REASON_LABEL[d.reason]}</StatusChip>
            {v.clock !== null && <StatusChip tone={v.clock.tone}>{v.clock.label}</StatusChip>}
          </>
        }
        meta={
          <>
            {formatAed(d.amount)} disputed ·{" "}
            {claimHref !== null && v.line !== null ? (
              <Link to={claimHref} className="text-primary hover:underline">
                {v.line.id}
              </Link>
            ) : v.pack !== null ? (
              <Link to={recordHref("claims", "claimPack", v.pack.id) ?? pagePath("claims", "claim-packs")} className="text-primary hover:underline">
                Claim pack {v.pack.id}
              </Link>
            ) : null}
            {v.promotion !== null && ` · ${v.promotion.name}`}
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <Panel title="Thread" className="xl:col-span-7">
          <Thread entries={v.thread} people={people} />
        </Panel>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="Our case" actions={<RulesChip label="Evidence gate, computed now" />}>
            <OurCase v={v} />
          </Panel>
          {pending.length > 0 && (
            <Panel title="Check the partner's photo">
              <div className="space-y-3">
                {pending.map((t, i) => (
                  <CheckPhoto key={`${t.at}-${i}`} entry={t} />
                ))}
              </div>
            </Panel>
          )}
          {d.status === "raised" && (
            <Panel title="Not sent yet">
              <SendToRetailer v={v} />
            </Panel>
          )}
          {proposal !== null && (
            <Panel title="Resolve">
              <Resolve key={`${proposal.recovered}-${proposal.accepted}`} v={v} proposal={proposal} />
            </Panel>
          )}
          {v.pack !== null && v.open && <p className="text-sm text-muted">Claim-pack disputes are settled with the brand owner on the claim pack.</p>}
          {d.outcome !== null && (
            <Panel title="Outcome">
              <div className="space-y-2 text-sm">
                <p className="flex flex-wrap gap-1.5">
                  <StatusChip tone="proof">Recovered {formatAed(d.outcome.recovered)}</StatusChip>
                  <StatusChip>Accepted {formatAed(d.outcome.accepted)}</StatusChip>
                  {d.outcome.writtenOff > 0 && <StatusChip>Written off {formatAed(d.outcome.writtenOff)}</StatusChip>}
                </p>
                {d.outcome.accepted > 0 && claimHref !== null && (
                  <Link to={claimHref} className="text-primary hover:underline">
                    Approve the settlement on {v.claim?.id}
                  </Link>
                )}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

/** One dispute for the Claims Analyst: the thread, our case, the partner's photos to check, and the resolution (Act 3). */
export default function DisputeRecord({ id }: { id: string }) {
  const slice = useWorldSlice(DISPUTE_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: disputeView(slice.data, id, asOf), people: slice.data.people }), [slice.data, id, asOf]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This dispute" skeleton={<PageSkeleton />}>
      {({ v, people }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState icon={<FileSearch />} title={`Dispute ${id} was not found`} body="The board lists every dispute, open and closed." action={<Link to={pagePath("claims", "disputes")} className="text-primary underline">Back to the board</Link>} />
          </div>
        ) : (
          <Body v={v} people={people} />
        )
      }
    </Loaded>
  );
}
