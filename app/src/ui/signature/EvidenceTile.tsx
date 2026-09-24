import type { ReactNode } from "react";
import { Ban, Check, MapPin, MapPinOff, TriangleAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import type { CheckState } from "./geometry";

const TONE: Record<CheckState, Tone> = { pass: "proof", warn: "attention", fail: "critical" };
const ICON: Record<CheckState, typeof Check> = { pass: Check, warn: TriangleAlert, fail: Ban };

export interface EvidenceTileProps {
  storeName: string;
  capturedAt: string;
  geofence: "inside" | "outside" | "unknown";
  verdicts: Array<{ label: string; state: CheckState }>;
  photo: ReactNode;
  source: "ai" | "rules" | "pending";
  overriddenBy?: string;
}

export function EvidenceTile({ storeName, capturedAt, geofence, verdicts, photo, source, overriddenBy }: EvidenceTileProps) {
  return (
    <figure className="overflow-hidden rounded-panel border border-border bg-bg">
      <div className="aspect-[4/3] bg-surface">{photo}</div>
      <figcaption className="space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-medium">{storeName}</span>
          <span className="shrink-0 text-xs text-muted tabular-nums">{formatDateTime(capturedAt)}</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {verdicts.map((v) => {
            const Icon = ICON[v.state];
            return (
              <StatusChip key={v.label} tone={TONE[v.state]} icon={<Icon aria-hidden />}>
                {v.label}
              </StatusChip>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {geofence === "inside" && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" aria-hidden /> At the store
            </span>
          )}
          {geofence === "outside" && (
            <span className="inline-flex items-center gap-1 text-critical-ink">
              <MapPinOff className="size-3" aria-hidden /> Taken away from the store
            </span>
          )}
          {geofence === "unknown" && (
            <span className="inline-flex items-center gap-1">
              <MapPinOff className="size-3" aria-hidden /> No location
            </span>
          )}
          <span aria-hidden>·</span>
          {source === "ai" && <StatusChip tone="ai">AI photo check</StatusChip>}
          {source === "rules" && <span>Checked by rules</span>}
          {source === "pending" && <span>Awaiting photo check</span>}
          {overriddenBy !== undefined && <span>Overridden by {overriddenBy}</span>}
        </div>
      </figcaption>
    </figure>
  );
}
