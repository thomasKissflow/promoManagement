// Agreement approvals (rebase Phase 5; design §2.8 steps 3–4): levels 1 and 2 on the approver's Decisions (approve, or
// send back to Draft with a note; the session acts as the level's approver, D30) and the principal's decision on its own
// agreements (approve, or dispute with a reason that returns it to the owner; the full chain re-runs). One write each.
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCheck, Stamp, Undo2 } from "lucide-react";
import { ROLE_PERSON, scopeFor } from "@/app/identity";
import { recordPath, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote } from "../shared/ActivityParts";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { ApprovalTimeline, TermsList } from "./AgreementParts";
import { AGREEMENT_KEYS, approvalSteps, levelQueue, periodText, principalQueue, type AgreementApproval, type AgreementSlice } from "./agreements.logic";

function Card({ item, w, mode, onDone }: { item: AgreementApproval; w: AgreementSlice; mode: "level" | "principal"; onDone: (s: string) => void }) {
  const noteId = useId();
  const [note, setNote] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const by = item.acting?.personId ?? "";
  const yes = useWrite((s, _: void) => (mode === "level" ? s.agreements.approve(item.a.id, { byPersonId: by, note: note.trim() === "" ? null : note.trim() }) : s.agreements.principalDecide(item.a.id, { byPersonId: by, decision: "approve", reason: note.trim() === "" ? null : note.trim() })));
  const no = useWrite((s, _: void) => (mode === "level" ? s.agreements.sendBack(item.a.id, { byPersonId: by, note: note.trim() }) : s.agreements.principalDecide(item.a.id, { byPersonId: by, decision: "dispute", reason: note.trim() })));
  const finish = (text: string) => {
    setDone(text);
    onDone(text);
  };
  const steps = useMemo(() => approvalSteps(item.a, w), [item.a, w]);
  return (
    <li aria-label={`Agreement ${item.a.title}`} className="space-y-3 rounded-panel border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {mode === "level" ? (
          <Link to={recordPath("finance", "agreements", item.a.id)} className="font-medium text-primary hover:underline">{item.a.title}</Link>
        ) : (
          <span className="font-medium">{item.a.title}</span>
        )}
        <span className="font-mono text-xs text-muted">{item.a.id}</span>
        <StatusChip tone="attention">{item.stage}</StatusChip>
        <span className="ms-auto text-xs text-muted">{item.principal} × {item.customer} · {periodText(item.a)}</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="min-w-0 space-y-2 lg:col-span-3">
          <TermsList groups={item.groups} label={`Terms of ${item.a.id}`} />
          <p className="text-xs text-muted">Fixed terms {formatAed(item.estAnnual)} a year; sales terms accrue on the simulated ERP sell-in at the band rate.</p>
        </div>
        <div className="min-w-0 lg:col-span-2">
          <ApprovalTimeline steps={steps} />
        </div>
      </div>
      {done !== null ? (
        <p role="status" className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-proof">{done}</p>
      ) : (
        <>
          <ActingAsNote acting={item.acting} />
          <label htmlFor={noteId} className="block text-xs text-muted">
            {mode === "level" ? "Note (needed to send back)" : "Reason (needed to dispute)"}
          </label>
          <input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} className="h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" icon={<Stamp aria-hidden />} loading={yes.pending} onClick={() => void yes.run(undefined).then((a) => finish(`${a.title} is now at ${a.stageCode === "AGR.ACTIVE" ? "Active: the Rebate Accruer accrues it from here" : a.stageCode === "AGR.PRINCIPAL" ? "Principal approval" : a.stageCode === "AGR.L2" ? "Approval level 2" : a.stageCode}.`)).catch(() => undefined)}>
              {mode === "level" ? `Approve at level ${item.level ?? ""}` : "Approve the agreement"}
            </Button>
            <Button size="sm" icon={<Undo2 aria-hidden />} disabled={note.trim() === ""} loading={no.pending} onClick={() => void no.run(undefined).then((a) => finish(mode === "level" ? `${a.title} went back to Draft with your note.` : `${a.title} is returned to the owner with your reason.`)).catch(() => undefined)}>
              {mode === "level" ? "Send back" : "Dispute"}
            </Button>
            <SavedNote saved={yes.saved ?? no.saved} error={yes.error ?? no.error} />
          </div>
        </>
      )}
    </li>
  );
}

function Section({ title, items, w, mode, empty }: { title: string; items: AgreementApproval[]; w: AgreementSlice; mode: "level" | "principal"; empty: string }) {
  const [recorded, setRecorded] = useState<string | null>(null);
  return (
    <Panel title={`${title} · ${items.length}`} actions={<RulesChip label={mode === "level" ? "Routing of record" : "Your own agreements"} />}>
      {recorded !== null && (
        <section aria-label="Agreement decision recorded" className="mb-3 rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">{recorded}</section>
      )}
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted"><CheckCheck className="size-4" aria-hidden /> {empty}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((x) => <Card key={x.a.id} item={x} w={w} mode={mode} onDone={setRecorded} />)}
        </ul>
      )}
    </Panel>
  );
}

/** The approver's Decisions: agreements at level 1 or 2. */
export function AgreementLevelApprovals() {
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const w = slice.data;
  const items = useMemo(() => (w === undefined ? null : levelQueue(w, ROLE_PERSON.approver)), [w]);
  if (w === undefined || items === null) return null;
  return <Section title="Agreement approvals" items={items} w={w} mode="level" empty="No agreement waits at level 1 or 2." />;
}

/** The principal's Approvals: its own agreements at Principal approval. */
export function AgreementPrincipalApprovals() {
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const { role } = useSession();
  const w = slice.data;
  const items = useMemo(() => {
    if (w === undefined) return null;
    const principalId = scopeFor(role as RoleKey, w.people).principalId ?? null;
    return principalQueue(w, principalId, ROLE_PERSON.principal);
  }, [w, role]);
  if (w === undefined || items === null) return null;
  return <Section title="Agreements awaiting you" items={items} w={w} mode="principal" empty="No agreement waits on your approval." />;
}
