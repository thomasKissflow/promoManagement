import { barShares } from "./geometry";

export interface ColumnDatum {
  key: string;
  label: string;
  value: number;
  display: string;
}

/** Columns over time from one baseline: value on the cap (non-zero only), a hairline baseline, one hue. */
export function ColumnChart({ data, label, height = 112 }: { data: ColumnDatum[]; label: string; height?: number }) {
  const shares = barShares(data.map((d) => d.value));
  return (
    <ul aria-label={label} className="flex items-end gap-2 border-b border-border" style={{ height: height + 20 }}>
      {data.map((d, i) => (
        <li key={d.key} className="flex min-w-0 flex-1 flex-col items-center justify-end">
          <span className="sr-only">
            {d.label}: {d.display}
          </span>
          {d.value > 0 && (
            <span aria-hidden className="mb-1 truncate text-xs font-medium tabular-nums">
              {d.display}
            </span>
          )}
          <span aria-hidden className="block w-full max-w-6 rounded-t-[4px] bg-chart-1" style={{ height: Math.round(shares[i] * height) }} />
        </li>
      ))}
    </ul>
  );
}

/** The month labels under a ColumnChart, kept outside the plot so the baseline stays clean. */
export function ColumnAxis({ labels }: { labels: string[] }) {
  return (
    <div aria-hidden className="mt-1 flex gap-2 text-xs text-muted">
      {labels.map((l) => (
        <span key={l} className="min-w-0 flex-1 truncate text-center">
          {l}
        </span>
      ))}
    </div>
  );
}
