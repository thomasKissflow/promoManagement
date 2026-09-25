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

/** A floating bar on a zero-based axis, as shares of the track: where it starts and how wide it is. */
export interface SpanShare {
  start: number;
  width: number;
}

/** One waterfall step from `from` to `to` (either order) on an axis from zero to `max`. */
export function spanShare(from: number, to: number, max: number): SpanShare {
  if (!(max > 0)) return { start: 0, width: 0 };
  const lo = Math.max(0, Math.min(from, to));
  const hi = Math.min(max, Math.max(from, to));
  return { start: lo / max, width: Math.max(0, hi - lo) / max };
}

/**
 * An SVG path through a series on a 0–100 × 0–100 box (y grows downwards), one x step per point. A null value breaks
 * the line, so a series that only exists for part of the period (a baseline over the promotion window) draws only there.
 */
export function linePath(values: ReadonlyArray<number | null>, max: number): string {
  const n = values.length;
  if (n === 0 || !(max > 0)) return "";
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - Math.min(1, Math.max(0, v / max)) * 100;
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${Number(x(i).toFixed(3))} ${Number(y(v).toFixed(3))} `;
    pen = true;
  });
  return d.trim();
}

/** The x position (share of the width) of point i of n, matching linePath. */
export function pointShare(i: number, n: number): number {
  return n <= 1 ? 0.5 : i / (n - 1);
}
