import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { delegationIssues } from "@/domain/engines";
import { CONFIG_LABELS, type Delegation, type DelegationStatus } from "@/domain/types";
import { formatDate } from "@/lib/format";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { SavedNote } from "../../shared/SavedNote";
import type { HubSlice } from "../config.logic";
import { blankRow, configFields } from "../configFields";
import { RetireDialog, RetiredToggle, RowActions, RowDialog, useConfigWrite, useRowEditor } from "./parts";

const L = CONFIG_LABELS;
const TONE: Record<DelegationStatus, Tone> = { planned: "primary", active: "proof", ended: "neutral", cancelled: "neutral" };
const live = (d: Delegation) => d.status === "planned" || d.status === "active";

export function DelegationTab({ w, asOf }: { w: HubSlice; asOf: string }) {
  const write = useConfigWrite();
  const ed = useRowEditor<Partial<Delegation>>();
  const [showClosed, setShowClosed] = useState(false);
  const name = (id: string) => w.people.find((p) => p.id === id)?.name ?? id;
  const closed = w.delegations.filter((d) => !live(d));
  const rows = (showClosed ? w.delegations : w.delegations.filter(live)).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const open = (row: Partial<Delegation>, isNew: boolean) => {
    write.reset();
    ed.setEditing({ row, isNew });
  };
  const check = (row: Record<string, unknown>) => delegationIssues({ ...(row as unknown as Delegation), id: (row.id as string | undefined) ?? "(new)" }, w.delegations, w.approverDirectory, w.people);
  return (
    <div className="space-y-6">
      <Panel
        title="Delegation and handover"
        actions={
          <Button size="sm" variant="primary" icon={<Plus />} onClick={() => open(blankRow("delegations", w, asOf), true)}>
            Add cover
          </Button>
        }
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
          <RetiredToggle count={closed.length} shown={showClosed} onChange={setShowClosed} label="Show ended and cancelled" />
          <SavedNote saved={write.saved} error={ed.editing === null && ed.retiring === null ? write.error : null} />
        </div>
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No cover planned" body="Add a temporary cover when someone is away, or a handover when a position changes hands." />
          </div>
        ) : (
          <ul aria-label="Delegations" className="divide-y divide-border">
            {rows.map((d) => {
              const inForce = live(d) && d.startDate.slice(0, 10) <= asOf.slice(0, 10) && (d.endDate === null || asOf.slice(0, 10) <= d.endDate.slice(0, 10));
              const label = `${name(d.fromPersonId)} to ${name(d.toPersonId)}`;
              return (
                <li key={d.id} className="space-y-1.5 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 font-semibold">
                      {name(d.fromPersonId)} <ArrowRight className="size-4 text-muted rtl:rotate-180" aria-label="covered by" /> {name(d.toPersonId)}
                    </span>
                    <StatusChip>{L.delegationKind[d.kind]}</StatusChip>
                    <StatusChip tone={TONE[d.status]}>{L.delegationStatus[d.status]}</StatusChip>
                    {inForce && <StatusChip tone="proof">In force today</StatusChip>}
                    <RowActions
                      name={label}
                      retired={!live(d)}
                      canRestore={false}
                      retireLabel="Cancel"
                      onEdit={() => open(d, false)}
                      onRetire={() => {
                        write.reset();
                        ed.setRetiring({ id: d.id, name: `the cover from ${label}` });
                      }}
                    />
                  </div>
                  <p className="text-sm text-muted tabular-nums">
                    {formatDate(d.startDate)} to {d.endDate === null ? "open-ended" : formatDate(d.endDate)} · {d.position === null ? "every position" : L.position[d.position]} ·{" "}
                    {d.salesUnitId === null ? "every unit" : (w.salesUnits.find((u) => u.id === d.salesUnitId)?.name ?? d.salesUnitId)} · {d.reassignOpenTasks ? "open tasks move" : "new resolutions only"}
                  </p>
                  {d.log.length > 0 && (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-primary hover:underline">Tasks moved ({d.log.length})</summary>
                      <ul className="mt-1 space-y-0.5 text-muted">
                        {d.log.map((x, i) => (
                          <li key={i}>
                            {formatDate(x.at)} · {x.itemId}: {x.note}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="border-t border-border px-4 py-2 text-xs text-muted">
          A cover applies from its start date to its last day, inclusive; the simulator shows it inside those dates. One cover per person and position at a time. A cancelled cover stays on record and cannot be brought back: add a new one.
          For now a handover routes like an open-ended cover: the directory and the segregation-of-duties report keep showing the person away. Retire their rows and add the new holder's on Approver directory; Phase 6 (delegation) does this automatically at the start date.
        </p>
      </Panel>
      <RowDialog
        open={ed.editing !== null}
        onOpenChange={(o) => !o && ed.setEditing(null)}
        title={ed.editing?.isNew === true ? "New cover" : "Edit cover"}
        description="Who stands in for whom, for which position and unit, and when."
        sections={ed.editing === null ? [] : configFields("delegations", w, ed.editing.row)}
        row={(ed.editing?.row ?? {}) as Record<string, unknown>}
        check={check}
        onSave={(row) => write.run({ op: "save", collection: "delegations", row: row as never })}
        pending={write.pending}
        error={write.error}
      />
      <RetireDialog
        open={ed.retiring !== null}
        onOpenChange={(o) => !o && ed.setRetiring(null)}
        name={ed.retiring?.name ?? ""}
        verb="Cancel"
        description="Nothing is deleted: the cover stays on record as cancelled, and new resolutions stop using it. A cancelled cover cannot be brought back."
        onRetire={(note) => write.run({ op: "retire", collection: "delegations", id: ed.retiring?.id ?? "", note })}
        pending={write.pending}
        error={write.error}
      />
    </div>
  );
}
