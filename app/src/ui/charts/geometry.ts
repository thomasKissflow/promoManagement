// Pure layout for the chart components. One axis per chart, always from zero (dataviz: no dual axes, bars grow
// from one baseline). Components render these shares with logical CSS, so charts mirror correctly in RTL.

/** The smallest 1, 2 or 5 × 10^k at or above x, so an axis maximum reads cleanly (69,000 → 100,000). */
export function niceCeil(x: number): number {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  const step = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  return Number((step * p).toPrecision(12));
}

/** Each value as a share (0–1) of a common axis maximum. */
export function barShares(values: readonly number[], max = niceCeil(Math.max(0, ...values))): number[] {
  return values.map((v) => (max > 0 ? Math.min(1, Math.max(0, v / max)) : 0));
}

export interface DivergingBar {
  value: number;
  negative: boolean;
  /** Where the bar begins, as a share of the track from its start edge. */
  start: number;
  width: number;
}

export interface DivergingLayout {
  min: number;
  max: number;
  /** The zero line, as a share of the track from its start edge. */
  zero: number;
  bars: DivergingBar[];
}

/** Bars either side of one zero line (ROI can be negative, D18 F). The domain always includes zero. */
export function divergingLayout(values: readonly number[]): DivergingLayout {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const min = lo < 0 ? -niceCeil(-lo) : 0;
  const max = hi > 0 ? niceCeil(hi) : 0;
  const span = max - min > 0 ? max - min : 1;
  const zero = -min / span;
  return { min, max, zero, bars: values.map((v) => ({ value: v, negative: v < 0, start: v < 0 ? (v - min) / span : zero, width: Math.abs(v) / span })) };
}
