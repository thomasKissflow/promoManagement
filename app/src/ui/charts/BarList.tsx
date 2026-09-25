import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";
import { barShares } from "./geometry";

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  /** The value as text (formatAed, formatPct…): always shown, so the bar is never the only way to read it. */
  display: string;
  note?: string;
  /** Drill-down: every number opens its records. */
  to?: string;
}

/**
 * Horizontal bars for comparing magnitude: one hue, value at the tip, thin marks with a 4px rounded data end.
 * `emphasisKey` highlights the one bar the story is about and greys the rest (dataviz: emphasis form).
 */
export function BarList({ data, label, emphasisKey }: { data: BarDatum[]; label: string; emphasisKey?: string }) {
  const shares = barShares(data.map((d) => d.value));
  return (
    <ul aria-label={label} className="space-y-2.5">
      {data.map((d, i) => {
        const fill = emphasisKey === undefined || emphasisKey === d.key ? "bg-chart-1" : "bg-chart-5/45";
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{d.label}</span>
              <span className="shrink-0 font-medium tabular-nums">{d.display}</span>
            </span>
            <span aria-hidden className="mt-1 block h-2.5">
              <span className={cn("block h-full rounded-e-[4px]", fill)} style={{ width: `${Math.max(shares[i] * 100, d.value > 0 ? 0.6 : 0)}%` }} />
            </span>
            {d.note !== undefined && <span className="mt-0.5 block text-xs text-muted">{d.note}</span>}
          </>
        );
        return (
          <li key={d.key}>
            {d.to !== undefined ? (
              <Link to={d.to} className="-mx-1 block rounded-control px-1 py-0.5 hover:bg-surface">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
