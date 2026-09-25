import type { Person } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import type { ThreadEntry } from "./disputeView.logic";
import { EvidenceCard } from "./EvidenceCard";

/** A dispute's messages in order, each with its author's side, and any photo with the rules check on its date. */
export function Thread({ entries, people }: { entries: ThreadEntry[]; people: readonly Person[] }) {
  return (
    <ol aria-label="Dispute thread" className="space-y-3">
      {entries.map((t, i) => (
        <li key={`${t.at}-${i}`} className={cn("space-y-2 rounded-panel border p-3 text-sm", t.side === "external" ? "border-primary/25 bg-primary-soft/40" : "border-border")}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{t.actorName}</span>
            <StatusChip>{t.side === "external" ? "Other party" : t.side === "agent" ? "Agent" : "Crescent Bay"}</StatusChip>
            <span className="ms-auto text-xs text-muted tabular-nums">{formatDateTime(t.at)}</span>
          </div>
          <p className="whitespace-pre-line leading-relaxed">{t.body}</p>
          {t.evidence !== null && (
            <div className="grid gap-2 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
              <EvidenceCard evidence={t.evidence} storeName={t.storeName ?? ""} people={people} />
              <div className="space-y-1.5 text-sm">
                <RulesChip label="Rules checks" />
                <p>{t.inWindow === true ? "Taken inside the promotion window." : t.inWindow === false ? "Taken outside the promotion window." : "No promotion window to check against."}</p>
                <p>{t.evidence.geofence === "unknown" ? "No location on an uploaded file, so the geofence cannot be checked." : t.evidence.geofence === "inside" ? "Taken at the store (geofence)." : "Taken away from the store (geofence)."}</p>
              </div>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
