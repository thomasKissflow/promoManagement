import { linePath, pointShare } from "./geometry";

export interface BaselinePoint {
  key: string;
  /** Short date for the value table, e.g. "6 Jul". */
  label: string;
  /** Month label shown on the axis at the first week of each month. */
  month?: string;
  actual: number;
  baseline: number | null;
  inWindow: boolean;
}

/**
 * Actual vs baseline over time on one zero-based axis: the actual line solid, the baseline dashed, the promotion window
 * shaded and the lift between them filled. The values are also in a visually hidden list, so the lines are never the
 * only way to read them.
 */
export function BaselineChart({ points, max, label, actualLabel, baselineLabel, windowLabel, axis, height = 200 }: { points: BaselinePoint[]; max: number; label: string; actualLabel: string; baselineLabel: string; windowLabel: string; axis: (v: number) => string; height?: number }) {
  const n = points.length;
  const step = n > 1 ? 100 / (n - 1) : 100;
  const first = points.findIndex((p) => p.inWindow);
  const last = points.length - 1 - [...points].reverse().findIndex((p) => p.inWindow);
  const x = (i: number) => pointShare(i, n) * 100;
  const y = (v: number) => 100 - Math.min(1, Math.max(0, v / max)) * 100;
  const lift = first < 0 ? "" : [...points.slice(first, last + 1).map((p, k) => `${x(first + k)},${y(p.actual)}`), ...points.slice(first, last + 1).map((p, k) => `${x(first + k)},${y(p.baseline ?? p.actual)}`).reverse()].join(" ");
  const ticks = [max, max / 2, 0];
  return (
    <figure aria-label={label} className="space-y-2">
      {/* A time axis reads left to right in both directions; the overlays share the SVG's coordinates. */}
      <div dir="ltr" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden className="relative w-12 text-end text-xs text-muted tabular-nums" style={{ height }}>
          {ticks.map((t, i) => (
            <span key={t} className="absolute end-0 -translate-y-1/2" style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}>
              {axis(t)}
            </span>
          ))}
        </div>
        <div className="relative" style={{ height }}>
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {first >= 0 && <rect x={Math.max(0, x(first) - step / 2)} y={0} width={Math.min(100, x(last) + step / 2) - Math.max(0, x(first) - step / 2)} height={100} fill="var(--surface)" />}
            {[0, 50, 100].map((g) => (
              <line key={g} x1={0} x2={100} y1={g} y2={g} stroke="var(--border)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {lift !== "" && <polygon points={lift} fill="var(--chart-1)" opacity={0.14} />}
            <path d={linePath(points.map((p) => p.baseline), max)} fill="none" stroke="var(--chart-5)" strokeWidth={1.75} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
            <path d={linePath(points.map((p) => p.actual), max)} fill="none" stroke="var(--chart-1)" strokeWidth={2.25} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {points.map((p, i) => (
            <span key={p.key} aria-hidden className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-chart-1" style={{ left: `${x(i)}%`, top: `${y(p.actual)}%` }} />
          ))}
          {first >= 0 && (
            <span aria-hidden className="absolute top-1 truncate px-1 text-xs font-medium text-muted" style={{ left: `${Math.max(0, x(first) - step / 2)}%`, maxWidth: `${Math.min(100, x(last) + step / 2) - Math.max(0, x(first) - step / 2)}%` }}>
              {windowLabel}
            </span>
          )}
        </div>
        <span />
        <div aria-hidden className="relative mt-2 h-4 text-xs text-muted">
          {points.map((p, i) =>
            p.month !== undefined ? (
              <span key={p.key} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(i)}%` }}>
                {p.month}
              </span>
            ) : null
          )}
        </div>
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 ps-14 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-chart-1" /> {actualLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="w-4 border-t-2 border-dashed border-chart-5" /> {baselineLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[2px] bg-chart-1/15" /> Lift over the baseline
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[2px] border border-border bg-surface" /> {windowLabel}
        </span>
      </figcaption>
      {/* The values as text for screen readers: a list, whose items stay inside the visually hidden box. */}
      <ul className="sr-only">
        {points.map((p) => (
          <li key={p.key}>
            {p.label}: {actualLabel.toLowerCase()} {axis(p.actual)}; {p.baseline === null ? "baseline period" : `${baselineLabel.toLowerCase()} ${axis(p.baseline)}`}
          </li>
        ))}
      </ul>
    </figure>
  );
}
