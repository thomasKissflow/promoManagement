import { useId, useMemo } from "react";
import { cn } from "@/lib/cn";
import { layoutStoreMap, legendSentence, type MapPoint } from "./storeMap.logic";

export type MarkShape = "circle" | "ring" | "triangle" | "diamond";
export interface LegendItem {
  key: string;
  label: string;
  shape: MarkShape;
  /** A token name: the mark is drawn in var(--<color>). */
  color: "proof" | "critical" | "muted" | "primary" | "ink" | "chart-1" | "chart-2" | "chart-3";
}

function Mark({ shape, color, x, y, r }: { shape: MarkShape; color: LegendItem["color"]; x: number; y: number; r: number }) {
  const c = `var(--${color})`;
  if (shape === "ring") return <circle cx={x} cy={y} r={r - 1} fill="var(--bg)" stroke={c} strokeWidth={2} />;
  if (shape === "triangle") {
    const h = r * 1.15;
    return <path d={`M ${x} ${y - h} L ${x + h} ${y + h * 0.8} L ${x - h} ${y + h * 0.8} Z`} fill={c} stroke="var(--bg)" strokeWidth={1} />;
  }
  if (shape === "diamond") return <path d={`M ${x} ${y - r - 1} L ${x + r + 1} ${y} L ${x} ${y + r + 1} L ${x - r - 1} ${y} Z`} fill={c} stroke="var(--bg)" strokeWidth={1} />;
  return <circle cx={x} cy={y} r={r} fill={c} stroke="var(--bg)" strokeWidth={1} />;
}

/** One legend swatch: the same mark as on the map, so shape and colour both carry the state. */
export function LegendMark({ item, size = 14 }: { item: LegendItem; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden className="shrink-0">
      <Mark shape={item.shape} color={item.color} x={7} y={7.5} r={5} />
    </svg>
  );
}

/**
 * Stores on an in-house SVG map (no maps SDK, no key): projected from their latitude and longitude, with the city names
 * and a text legend. The picture is one image to a screen reader, described by its title and the legend sentence; the
 * caller keeps a list of the same stores beside it as the accessible alternative.
 */
export function StoreMap({ points, legend, title, legendLabel, className, note }: { points: MapPoint[]; legend: LegendItem[]; title: string; legendLabel?: string; className?: string; note?: string }) {
  const id = useId();
  const layout = useMemo(() => layoutStoreMap(points), [points]);
  const byKey = new Map(legend.map((l) => [l.key, l]));
  const sentence = legendSentence(points, legend);
  return (
    <figure aria-label={title} className={cn("min-w-0 space-y-2", className)}>
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-labelledby={`${id}-t ${id}-d`} className="block h-auto w-full rounded-control border border-border bg-surface">
        <title id={`${id}-t`}>{title}</title>
        <desc id={`${id}-d`}>{`${points.length} stores: ${sentence}. The same stores are listed beside the map.`}</desc>
        {layout.graticule.map((g, i) => (
          <line key={i} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke="var(--border)" strokeWidth={1} strokeDasharray="2 4" />
        ))}
        {layout.points.map((p) => {
          const item = byKey.get(p.kind);
          if (item === undefined) return null;
          return (
            <g key={p.id}>
              <title>{`${p.label}, ${p.city}: ${item.label}`}</title>
              <Mark shape={item.shape} color={item.color} x={p.x} y={p.y} r={layout.radius} />
            </g>
          );
        })}
        {layout.cities.map((c) => (
          <text key={c.city} x={c.x} y={c.y} textAnchor={c.anchor} fontSize={11} fontWeight={600} fill="var(--muted)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke" style={{ fontFamily: "var(--font-sans)" }}>
            {c.city}
          </text>
        ))}
      </svg>
      <figcaption className="space-y-1">
        <ul aria-label={legendLabel ?? "Map legend"} className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          {legend.map((l) => {
            const n = points.filter((p) => p.kind === l.key).length;
            if (n === 0) return null;
            return (
              <li key={l.key} className="inline-flex items-center gap-1.5">
                <LegendMark item={l} />
                <span>
                  <span className="tabular-nums text-ink">{n}</span> {l.label}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted">
          {note ?? "Drawn in-house from each store's latitude and longitude; no map service is called."}
          {layout.nudged > 0 && ` Dots of stores close together are spaced apart (${layout.nudged} moved), so read exact places from the list.`}
        </p>
      </figcaption>
    </figure>
  );
}
