import { cn } from "@/lib/cn";
import { spanShare } from "./geometry";

export interface RangeRow {
  key: string;
  label: string;
  note?: string;
  /** A solid segment from zero under the range (e.g. the baseline); 0 or absent for none. */
  base?: number;
  /** The range on top of the base: low to high, with the point marked. All zero draws no range. */
  low: number;
  point: number;
  high: number;
  /** The row's figure as text: always shown, so the bars are never the only way to read it. */
  display: string;
  /** A row with nothing to draw from (no evidence) is shown muted. */
  muted?: boolean;
}

/**
 * A forecast range on one zero-based axis: an optional solid base, the low–high band in a pale hue and the point as a
 * solid tick. A legend names all three; the value is in text on every row.
 */
export function RangeChart({ rows, max, label, axis, baseLabel, rangeLabel = "Forecast range, low to high", pointLabel = "Point forecast" }: { rows: RangeRow[]; max: number; label: string; axis: (v: number) => string; baseLabel?: string; rangeLabel?: string; pointLabel?: string }) {
  const grid = "grid grid-cols-[minmax(3rem,1fr)_auto] gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,10rem)_minmax(4rem,1fr)_minmax(0,7.5rem)]";
  return (
    <figure aria-label={label} className="space-y-2">
      <ol className="space-y-3">
        {rows.map((r) => {
          const base = r.base ?? 0;
          const b = spanShare(0, base, max);
          const band = spanShare(base + r.low, base + r.high, max);
          const pt = spanShare(0, base + r.point, max);
          const hasRange = r.high > 0;
          return (
            <li key={r.key} className={cn(grid, "items-center text-sm")}>
              <span className="col-span-2 min-w-0 sm:col-span-1">
                <span className={cn("block truncate font-medium", r.muted === true && "text-muted")}>{r.label}</span>
                {r.note !== undefined && <span className="block truncate text-xs text-muted">{r.note}</span>}
              </span>
              <span aria-hidden className="relative block h-5 rounded-[3px] bg-surface">
                {base > 0 && <span className="absolute inset-y-1 rounded-[3px] bg-chart-5/45" style={{ insetInlineStart: 0, width: `${b.width * 100}%` }} />}
                {hasRange && <span className="absolute inset-y-0 rounded-[3px] border border-chart-1/60 bg-chart-1/20" style={{ insetInlineStart: `${band.start * 100}%`, width: `${Math.max(band.width * 100, 0.6)}%` }} />}
                {hasRange && <span className="absolute inset-y-[-3px] w-0.5 -translate-x-1/2 rounded-full bg-chart-1 rtl:translate-x-1/2" style={{ insetInlineStart: `${(pt.start + pt.width) * 100}%` }} />}
              </span>
              <span className={cn("text-end font-medium tabular-nums", r.muted === true && "text-muted")}>{r.display}</span>
            </li>
          );
        })}
      </ol>
      <div aria-hidden className={cn(grid, "text-xs text-muted")}>
        <span className="hidden sm:block" />
        <span className="relative block h-4 tabular-nums">
          <span className="absolute start-0">{axis(0)}</span>
          <span className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2">{axis(max / 2)}</span>
          <span className="absolute end-0">{axis(max)}</span>
        </span>
        <span />
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {baseLabel !== undefined && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-3 rounded-[2px] bg-chart-5/45" /> {baseLabel}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-3 rounded-[2px] border border-chart-1/60 bg-chart-1/20" /> {rangeLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-0.5 rounded-full bg-chart-1" /> {pointLabel}
        </span>
      </figcaption>
    </figure>
  );
}
