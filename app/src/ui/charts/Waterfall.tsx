import { cn } from "@/lib/cn";
import { spanShare } from "./geometry";

export interface WaterfallStep {
  key: string;
  label: string;
  from: number;
  to: number;
  /** The step as text (signed for changes): always shown, so the bar is never the only way to read it. */
  display: string;
  note?: string;
  tone: "base" | "up" | "down" | "total";
}

const FILL: Record<WaterfallStep["tone"], string> = { base: "bg-chart-5/45", up: "bg-chart-1", down: "bg-chart-2", total: "bg-ink" };

/**
 * A decomposition as floating bars on one zero-based axis: each step starts where the last one ended, gains in one hue,
 * losses in the opposite hue, the total in ink. A hairline links each step to the next.
 */
export function Waterfall({ steps, max, label, axis }: { steps: WaterfallStep[]; max: number; label: string; axis: (v: number) => string }) {
  return (
    <figure aria-label={label} className="space-y-2">
      <ol className="space-y-2.5">
        {steps.map((s) => {
          const b = spanShare(s.from, s.to, max);
          return (
            <li key={s.key} className="grid grid-cols-[minmax(0,12rem)_minmax(4rem,1fr)_minmax(0,6.5rem)] items-center gap-x-3 gap-y-0.5 text-sm">
              <span className="min-w-0">
                <span className={cn("block truncate", s.tone === "total" && "font-semibold")}>{s.label}</span>
                {s.note !== undefined && <span className="block truncate text-xs text-muted">{s.note}</span>}
              </span>
              <span aria-hidden className="relative block h-4 rounded-[3px] bg-surface">
                <span className={cn("absolute inset-y-0 rounded-[3px]", FILL[s.tone])} style={{ insetInlineStart: `${b.start * 100}%`, width: `${Math.max(b.width * 100, 0.6)}%` }} />
              </span>
              <span className={cn("text-end tabular-nums", s.tone === "total" ? "font-semibold" : "font-medium")}>{s.display}</span>
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="grid grid-cols-[minmax(0,12rem)_minmax(4rem,1fr)_minmax(0,6.5rem)] gap-x-3 text-xs text-muted">
        <span />
        <span className="relative block h-4 tabular-nums">
          <span className="absolute start-0">{axis(0)}</span>
          <span className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2">{axis(max / 2)}</span>
          <span className="absolute end-0">{axis(max)}</span>
        </span>
        <span />
      </div>
    </figure>
  );
}
