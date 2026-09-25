import { useState } from "react";
import { Ban, ChevronDown } from "lucide-react";
import type { Person } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { EvidenceCard } from "../shared/EvidenceCard";
import { ProofMark } from "../shared/ProofMark";
import type { GateStore, LineView } from "./claimRecord.logic";

function BlockedStore({ store }: { store: GateStore }) {
  const [open, setOpen] = useState(false);
  const visit = store.visit;
  return (
    <li className="rounded-panel border border-critical/25">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-critical-soft">
        <Ban className="size-4 shrink-0 text-critical-ink" aria-hidden />
        <span className="min-w-0 flex-1 font-medium">{store.storeName}</span>
        <StatusChip tone="critical">Blocked</StatusChip>
        <ChevronDown className={cn("size-4 text-muted transition-transform duration-150", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-1 border-t border-critical/25 px-3 py-2 text-sm">
          <p className="font-medium">What the gate saw</p>
          <ul className="list-disc space-y-0.5 ps-5 text-muted">
            <li>{store.evidence === null ? "No shelf photo from this store inside the promotion window." : "A photo exists, but it did not pass every check."}</li>
            <li>{visit === null ? "No visit was planned for this store." : visit.status === "missed" ? `The planned visit on ${formatDate(visit.scheduledFor)} was missed${visit.note !== null ? `: ${visit.note.replace(/^Visit missed: /, "").toLowerCase()}` : ""}.` : `Visit ${visit.status} on ${formatDate(visit.scheduledFor)}.`}</li>
          </ul>
        </div>
      )}
    </li>
  );
}

/** The evidence gate on a photo line: verified stores as tiles, blocked stores with what the gate saw (Act 2). */
export function EvidenceGatePanel({ line, people }: { line: LineView; people: readonly Person[] }) {
  const [showAll, setShowAll] = useState(false);
  const stores = line.stores ?? [];
  const verified = stores.filter((s) => s.verified && s.evidence !== null);
  const blocked = stores.filter((s) => !s.verified);
  const g = line.match.gate;
  const shown = showAll ? verified : verified.slice(0, 6);
  return (
    <Panel title={`Evidence gate · line ${line.line.lineNo}`} actions={<RulesChip label="Gate computed by rules" />}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ProofMark verified={g.verifiedStoreIds.length} total={g.requiredStoreIds.length} blocked={g.blockedStoreIds.length} />
          {g.heldAmount > 0 ? <StatusChip tone="critical">{formatAed(g.heldAmount, { fils: true })} held for {g.blockedStoreIds.length} stores</StatusChip> : <StatusChip tone="proof">Nothing held</StatusChip>}
          <span className="text-sm text-muted">{formatAed(g.perStoreAmount, { fils: true })} per store</span>
        </div>
        {blocked.length > 0 && (
          <section aria-label="Blocked stores" className="space-y-2">
            <h3 className="text-sm font-semibold">Blocked stores</h3>
            <ul className="space-y-2">
              {blocked.map((s) => (
                <BlockedStore key={s.storeId} store={s} />
              ))}
            </ul>
          </section>
        )}
        <section aria-label="Verified stores" className="space-y-2">
          <h3 className="text-sm font-semibold">Verified stores</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((s) => (s.evidence !== null ? <EvidenceCard key={s.storeId} evidence={s.evidence} storeName={s.storeName} people={people} /> : null))}
          </div>
          {verified.length > shown.length && (
            <button type="button" onClick={() => setShowAll(true)} className="text-sm text-primary hover:underline">
              Show all {verified.length} verified stores
            </button>
          )}
        </section>
      </div>
    </Panel>
  );
}
