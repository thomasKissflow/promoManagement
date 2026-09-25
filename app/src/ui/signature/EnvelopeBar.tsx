import { formatAed, formatPct } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { envelopeSegments, type EnvelopeFigures, type EnvelopeSegmentKey } from "./geometry";

const FILL: Record<EnvelopeSegmentKey, string> = {
  settled: "bg-ink",
  claimed: "bg-ink/55",
  committed: "bg-primary",
  preview: "bg-[repeating-linear-gradient(135deg,var(--primary)_0_4px,var(--primary-soft)_4px_8px)]",
  available: "bg-surface"
};
const LABEL: Record<EnvelopeSegmentKey, string> = { settled: "Settled", claimed: "Claimed", committed: "Committed", preview: "This plan", available: "Available" };

/** `labels` renames segments for a party's own words, e.g. the principal's "Paid" for the settled segment. */
export function EnvelopeBar({ figures, label = "Envelope", labels = {} }: { figures: EnvelopeFigures; label?: string; labels?: Partial<Record<EnvelopeSegmentKey, string>> }) {
  const { segments, usedShare, tone } = envelopeSegments(figures);
  const name = (k: EnvelopeSegmentKey) => labels[k] ?? LABEL[k];
  const toneChip = tone === "critical" ? "critical" : tone === "attention" ? "attention" : "neutral";
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <StatusChip tone={toneChip} className="tabular-nums">
          {formatPct(usedShare)} of {formatAed(figures.cap, { compact: true })}
        </StatusChip>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full border border-border" role="img" aria-label={`${label}: ${segments.filter((s) => s.value > 0).map((s) => `${name(s.key)} ${formatAed(s.value, { compact: true })}`).join(", ")}`}>
        {segments.map((s) => (s.share > 0 ? <span key={s.key} className={FILL[s.key]} style={{ width: `${s.share * 100}%` }} /> : null))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className={`inline-block size-2 rounded-[2px] border border-border ${FILL[s.key]}`} aria-hidden />
              {name(s.key)} <span className="tabular-nums text-ink">{formatAed(s.value, { compact: true })}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}
