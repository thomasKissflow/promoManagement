import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { bulletGeometry } from "./geometry";

type InstrumentTone = "proof" | "attention" | "critical" | "primary";
const FILL: Record<InstrumentTone, string> = { proof: "bg-proof", attention: "bg-attention", critical: "bg-critical", primary: "bg-primary" };

/** A cockpit metric as a controller's instrument row, not a big-number card (DESIGN-DIRECTION §7). */
export function InstrumentRow({ label, value, progress, target, tone = "proof", note, onClick }: { label: string; value: string; progress: number; target?: number; tone?: InstrumentTone; note?: ReactNode; onClick?: () => void }) {
  const g = bulletGeometry(progress, target);
  const body = (
    <>
      <span className="text-sm text-muted">{label}</span>
      <span className="text-md font-semibold tabular-nums">{value}</span>
      <span className="relative h-1.5 rounded-full bg-surface" role="img" aria-label={`${Math.round(g.fill)}% ${g.tick !== undefined ? `against a target at ${Math.round(g.tick)}%` : ""}`}>
        <span className={cn("absolute inset-y-0 left-0 rounded-full", FILL[tone])} style={{ width: `${g.fill}%` }} />
        {g.tick !== undefined && <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink" style={{ left: `calc(${g.tick}% - 1px)` }} />}
      </span>
      <span className="text-right text-sm text-muted">{note}</span>
    </>
  );
  const grid = "grid w-full grid-cols-[minmax(0,10rem)_6rem_minmax(0,1fr)_minmax(0,8rem)] items-center gap-3 border-b border-border py-2.5 text-left last:border-0";
  return onClick !== undefined ? (
    <button type="button" onClick={onClick} className={cn(grid, "hover:bg-surface")}>
      {body}
    </button>
  ) : (
    <div className={grid}>{body}</div>
  );
}
