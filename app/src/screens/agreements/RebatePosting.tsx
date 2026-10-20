// Rebate settlements in Commercial Finance's posting screens (rebase Phase 5; design §2.9, D29, D129): on Posting
// approval, the parked rebate sets (approve posts them to the simulated ERP; send back reverses the parked set and returns
// the settlement to finance review); on the ERP monitor, the posted ones waiting on the references (complete) and every
// rebate posting set by status. A person decides: no agent approves a posting.
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCheck, Plug, Stamp, Undo2 } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { formatAed, formatDateTime } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { DocumentsList } from "../shared/PostingParts";
import { PARK_TONE, parkLabel, SIMULATED_ERP } from "../shared/postingDocs.logic";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { AGREEMENT_KEYS, settlementDetail, type SettlementDetail } from "./agreements.logic";

const ME = ROLE_PERSON.finance;

function ParkedCard({ d, onDone }: { d: SettlementDetail; onDone: (s: string) => void }) {
  const noteId = useId();
  const [note, setNote] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const write = useWrite((s, x: "approve" | "send_back") => s.agreements.decideSettlement(d.s.id, { byPersonId: ME, decision: x, note: note.trim() === "" ? null : note.trim() }));
  const set = d.sets.at(-1);
  const finish = (t: string) => {
    setDone(t);
    onDone(t);
  };
  return (
    <li aria-label={`Rebate posting ${d.s.id}`} className="space-y-3 rounded-panel border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={recordPath("finance", "rebates", d.s.id)} className="font-mono text-xs text-primary hover:underline">{d.s.id}</Link>
        <span className="font-medium">{d.title}</span>
        <StatusChip>{d.label}</StatusChip>
        {set !== undefined && <StatusChip tone={PARK_TONE[set.parkStatus]}>{parkLabel(set.parkStatus)}</StatusChip>}
        <span className="ms-auto font-semibold tabular-nums">{formatAed(d.s.totalGross, { fils: true })}</span>
      </div>
      <p className="text-xs text-muted">
        {d.rows.length} accrual rows · principal share {formatAed(d.s.principalShare, { fils: true })} · reviewed by {d.reviewedBy ?? "nobody"}
        {d.s.reviewedAt !== null ? ` ${formatDateTime(d.s.reviewedAt)}` : ""}
        {d.s.financeComments !== null ? `: ${d.s.financeComments}` : ""}
        {set !== undefined ? ` · key ${set.idempotencyKey}` : ""}
      </p>
      <DocumentsList docs={d.docs} omitted={d.omitted} label={`Documents of ${d.s.id}`} />
      {done !== null ? (
        <p role="status" className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-proof">{done}</p>
      ) : (
        <>
          <label htmlFor={noteId} className="block text-xs text-muted">Note (needed to send back)</label>
          <input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} className="h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" icon={<Stamp aria-hidden />} loading={write.pending} onClick={() => void write.run("approve").then((x) => finish(`${x.id} posted to the ${SIMULATED_ERP}: ${x.erpDocNumbers ?? ""}. ERP posting completes when the references return.`)).catch(() => undefined)}>
              Approve and post
            </Button>
            <Button size="sm" icon={<Undo2 aria-hidden />} disabled={note.trim() === ""} loading={write.pending} onClick={() => void write.run("send_back").then((x) => finish(`${x.id} sent back to finance review: the parked set was reversed.`)).catch(() => undefined)}>
              Send back
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </>
      )}
    </li>
  );
}

/** Posting approval: the rebate settlements parked for Commercial Finance. */
export function RebatePostingQueue() {
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const [recorded, setRecorded] = useState<string | null>(null);
  const items = useMemo(() => (slice.data === undefined ? null : slice.data.rebateSettlements.filter((s) => s.stageCode === "REB.POST_APPR").map((s) => settlementDetail(slice.data as NonNullable<typeof slice.data>, s))), [slice.data]);
  if (items === null) return null;
  return (
    <Panel title={`Rebate settlements · ${items.length}`} actions={<RulesChip label="A person approves" />}>
      {recorded !== null && <section aria-label="Rebate posting recorded" className="mb-3 rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">{recorded}</section>}
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted"><CheckCheck className="size-4" aria-hidden /> No rebate settlement is parked for posting.</p>
      ) : (
        <ul className="space-y-3">{items.map((d) => <ParkedCard key={d.s.id} d={d} onDone={setRecorded} />)}</ul>
      )}
    </Panel>
  );
}

function AwaitingRebate({ d, onDone }: { d: SettlementDetail; onDone: (s: string) => void }) {
  const write = useWrite((s, _: void) => s.agreements.completeSettlement(d.s.id, { byPersonId: ME }));
  const [done, setDone] = useState<string | null>(null);
  return (
    <li aria-label={`Rebate awaiting ERP references: ${d.s.id}`} className="space-y-2 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Link to={recordPath("finance", "rebates", d.s.id)} className="font-medium text-primary hover:underline">{d.s.id} · {d.label}</Link>
        <span className="tabular-nums">{formatAed(d.s.totalGross, { fils: true })}</span>
      </div>
      <p className="text-xs text-muted">Posted{d.s.postedAt !== null ? ` ${formatDateTime(d.s.postedAt)}` : ""}{d.postedBy !== null ? ` by ${d.postedBy}` : ""} · <span className="font-mono">{d.s.erpDocNumbers ?? ""}</span></p>
      {done !== null ? (
        <p className="text-proof">{done}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" loading={write.pending} onClick={() => void write.run(undefined).then((x) => { const t = `${x.id}: ${SIMULATED_ERP} references returned: completed, ${x.accrualIds.length} accruals settled.`; setDone(t); onDone(t); }).catch(() => undefined)}>
            Complete ERP posting
          </Button>
          <SavedNote saved={null} error={write.error} />
        </div>
      )}
    </li>
  );
}

/** ERP monitor: rebate settlements waiting on the references, and every rebate posting set by status. */
export function RebateErpPanel() {
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const [done, setDone] = useState<string | null>(null);
  const v = useMemo(() => {
    const w = slice.data;
    if (w === undefined) return null;
    return {
      awaiting: w.rebateSettlements.filter((s) => s.stageCode === "REB.ERP").map((s) => settlementDetail(w, s)),
      sets: w.rebateSettlements.flatMap((s) => s.postingSets.map((p) => ({ s, p }))).sort((a, b) => (b.p.reversedAt ?? b.p.postedAt ?? b.p.parkedAt ?? "").localeCompare(a.p.reversedAt ?? a.p.postedAt ?? a.p.parkedAt ?? ""))
    };
  }, [slice.data]);
  if (v === null) return null;
  return (
    <Panel title="Rebate settlements" bodyClassName="p-0">
      {done !== null && <section aria-label="Rebate ERP update" className="m-3 rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">{done}</section>}
      <div className="grid xl:grid-cols-12">
        <div className="border-b border-border xl:col-span-5 xl:border-b-0 xl:border-e">
          <p className="border-b border-border px-4 py-2 text-xs font-medium text-muted">Awaiting ERP references · {v.awaiting.length}</p>
          {v.awaiting.length === 0 ? (
            <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted"><Plug className="size-4" aria-hidden /> No rebate posting waits on the ERP.</p>
          ) : (
            <ul className="divide-y divide-border">{v.awaiting.map((d) => <AwaitingRebate key={d.s.id} d={d} onDone={setDone} />)}</ul>
          )}
        </div>
        <div className="min-w-0 xl:col-span-7">
          <p className="border-b border-border px-4 py-2 text-xs font-medium text-muted">Rebate posting sets · Source Rebate settlement</p>
          <ul aria-label="Rebate posting sets" className="divide-y divide-border">
            {v.sets.map(({ s, p }) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
                <span className="font-mono text-xs">{p.id}</span>
                <span className="text-muted">{s.periodKey}</span>
                <StatusChip tone={PARK_TONE[p.parkStatus]}>{parkLabel(p.parkStatus)}</StatusChip>
                <span className="ms-auto font-medium tabular-nums">{formatAed(p.totalGross, { fils: true })}</span>
                {p.erpDocNumbers !== null && <span className="basis-full truncate font-mono text-xs text-muted">{p.erpDocNumbers}</span>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}
