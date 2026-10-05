// Re-approvals after a finance change in the Approver's Decisions (rebase T3.4, design v2 §2.4 ACT.R1–R4; D49, D82):
// the queue of re-approval levels (each marked), and for the activity open the re-approval decision with what changed
// and the services' own re-verification for the approver this session acts as (D30).
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { formatAed, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { recordHref } from "../shared/links";
import { ActingAsNote } from "../shared/ActivityParts";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { REAPPROVAL_MARKER, type ReapprovalItem, type ReapprovalSelection } from "./reapproval.logic";

const link = (id: string) => recordHref("approver", "decision", id) ?? "#";

export function ReapprovalQueue({ items, selectedId }: { items: ReapprovalItem[]; selectedId: string | null }) {
  return (
    <Panel title={`Re-approvals after a finance change · ${items.length}`} bodyClassName="p-0">
      {items.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">No activity waits on a re-approval.</p>
      ) : (
        <ul aria-label="Re-approvals after a finance change" className="divide-y divide-border">
          {items.map((i) => (
            <li key={i.id}>
              <Link to={link(i.id)} aria-current={i.id === selectedId ? "true" : undefined} className={cn("block space-y-1.5 px-4 py-3 hover:bg-surface", i.id === selectedId && "bg-primary-soft hover:bg-primary-soft")}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{i.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatAed(i.amount)}</span>
                </span>
                <span className="block truncate text-xs text-muted">
                  <span className="font-mono">{i.id}</span> · {i.partnerName} · {i.approverNames.join(" or ")}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <StatusChip tone="primary">{REAPPROVAL_MARKER}</StatusChip>
                  <StatusChip>{i.label}</StatusChip>
                  {i.since !== null && <span className="text-xs text-muted">since {formatDate(i.since)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ReapprovalDecision({ r, onDone, done }: { r: ReapprovalSelection; onDone: (text: string) => void; done: string | null }) {
  const write = useWrite((s, by: string) => s.tradeActivities.reapprove(r.activity.id, { byPersonId: by }));
  const allowed = r.check?.allowed === true && r.acting !== null;
  return (
    <section aria-label={`Re-approval: ${r.activity.name}`} className="space-y-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <StatusChip tone="primary">{REAPPROVAL_MARKER}</StatusChip>
        <span className="font-medium">{r.label}</span>
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted">Co-funding</dt>
          <dd className="font-semibold tabular-nums">
            {r.cofunding.initial !== null && r.cofunding.initial !== r.cofunding.now ? `${r.cofunding.initial}% → ${r.cofunding.now ?? "not set"}%` : `${r.cofunding.now ?? "not set"}% (unchanged)`}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Claim incl. tax</dt>
          <dd className="font-semibold tabular-nums">{r.claimTotal === null ? "No line claim" : formatAed(r.claimTotal, { fils: true })}</dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-xs text-muted">Finance comments</dt>
          <dd>{r.financeComments ?? "None"}</dd>
        </div>
      </dl>
      {r.otherArms.length > 0 && <p className="text-xs text-muted">Open in parallel: {r.otherArms.join(" and ")}.</p>}
      <p className="text-xs text-muted">{r.next}</p>
      {done !== null ? (
        <section aria-label="Decision recorded" className="rounded-panel border border-proof/25 bg-proof-soft p-3">
          <p className="font-medium">{done}</p>
        </section>
      ) : (
        <>
          <ActingAsNote acting={r.acting} />
          {r.check !== null && !r.check.allowed && (
            <ul className="space-y-1 rounded-panel border border-critical/40 bg-critical-soft p-3 text-critical-ink">
              {r.check.reasons.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Check aria-hidden />} disabled={!allowed} loading={write.pending} onClick={() => r.acting !== null && void write.run(r.acting.personId).then(() => onDone(`Level ${r.level} re-approved · ${r.next.replace(/^Then /, "now ")}`)).catch(() => undefined)}>
              Re-approve level {r.level}
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </>
      )}
    </section>
  );
}
