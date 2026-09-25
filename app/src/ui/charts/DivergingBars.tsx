import { divergingLayout } from "./geometry";

export interface DivergingDatum {
  key: string;
  label: string;
  value: number;
  /** Signed value as text, e.g. "−72.7%". */
  display: string;
}

/**
 * Values either side of one zero line (ROI is margin-based and may be negative, D18 F): two opposite hues,
 * a legend naming both, the signed value in text on every row and the axis ends labelled.
 */
export function DivergingBars({ data, label, axis, positiveLabel, negativeLabel }: { data: DivergingDatum[]; label: string; axis: (v: number) => string; positiveLabel: string; negativeLabel: string }) {
  const l = divergingLayout(data.map((d) => d.value));
  return (
    <figure aria-label={label} className="space-y-2">
      <ul className="space-y-2">
        {data.map((d, i) => {
          const b = l.bars[i];
          return (
            <li key={d.key} className="grid grid-cols-[minmax(0,7rem)_minmax(4rem,1fr)_minmax(0,4.5rem)] items-center gap-3 text-sm">
              <span className="truncate">{d.label}</span>
              <span aria-hidden className="relative block h-3">
                <span className="absolute inset-y-[-3px] w-px bg-ink/40" style={{ insetInlineStart: `${l.zero * 100}%` }} />
                <span className={b.negative ? "absolute inset-y-0 rounded-s-[4px] bg-chart-2" : "absolute inset-y-0 rounded-e-[4px] bg-chart-1"} style={{ insetInlineStart: `${b.start * 100}%`, width: `${b.width * 100}%` }} />
              </span>
              <span className="text-end font-medium tabular-nums">{d.display}</span>
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="grid grid-cols-[minmax(0,7rem)_minmax(4rem,1fr)_minmax(0,4.5rem)] gap-3 text-xs text-muted">
        <span />
        <span className="relative block h-4 tabular-nums">
          <span className="absolute start-0">{axis(l.min)}</span>
          <span className="absolute -translate-x-1/2 rtl:translate-x-1/2" style={{ insetInlineStart: `${l.zero * 100}%` }}>
            {axis(0)}
          </span>
          {l.max > 0 && <span className="absolute end-0">{axis(l.max)}</span>}
        </span>
        <span />
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-[2px] bg-chart-1" /> {positiveLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-[2px] bg-chart-2" /> {negativeLabel}
        </span>
      </figcaption>
    </figure>
  );
}
