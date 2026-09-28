import { formatAed } from "@/lib/format";
import { cn } from "@/lib/cn";
import { envelopeSegments, type EnvelopeSegmentKey } from "@/ui/signature/geometry";

const FILL: Record<EnvelopeSegmentKey, string> = {
  settled: "bg-ink",
  claimed: "bg-ink/55",
  committed: "bg-primary",
  preview: "bg-[repeating-linear-gradient(135deg,var(--primary)_0_4px,var(--primary-soft)_4px_8px)]",
  available: "bg-surface"
};
export const ENVELOPE_LEGEND: Array<[EnvelopeSegmentKey, string]> = [
  ["settled", "Settled"],
  ["claimed", "Claimed"],
  ["committed", "Committed"],
  ["available", "Available"]
];

/** The same segmented bar FundsControl draws (settled, claimed, committed, available), for the Envelopes directory and record. */
export function EnvelopeMeter({ cap, settled, claimed, committed, label, className }: { cap: number; settled: number; claimed: number; committed: number; label: string; className?: string }) {
  const { segments } = envelopeSegments({ cap, settled, claimed, committed, preview: 0 });
  return (
    <span
      role="img"
      aria-label={`${label}: ${segments.filter((s) => s.value > 0 && s.key !== "preview").map((s) => `${ENVELOPE_LEGEND.find(([k]) => k === s.key)?.[1]} ${formatAed(s.value, { compact: true })}`).join(", ")}`}
      className={cn("flex h-2.5 overflow-hidden rounded-full border border-border", className)}
    >
      {segments.map((s) => (s.share > 0 ? <span key={s.key} className={FILL[s.key]} style={{ width: `${s.share * 100}%` }} /> : null))}
    </span>
  );
}
