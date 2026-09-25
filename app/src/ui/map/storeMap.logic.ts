// The in-house store map (Phase 9 lite, no maps SDK and no Google key): stores projected from latitude and longitude
// into an SVG box, dots nudged apart where stores sit close together, and one label per city placed where it covers no
// dot and no other label. Pure geometry, tested; StoreMap.tsx only draws it.

export interface MapPoint {
  id: string;
  /** Store name, for the dot's title. */
  label: string;
  city: string;
  lat: number;
  lng: number;
  /** The legend key this point is drawn with, e.g. "verified". */
  kind: string;
}

export interface PlacedPoint extends MapPoint {
  x: number;
  y: number;
  /** True when the dot was moved off its true position to keep it apart from a neighbour. */
  nudged: boolean;
}

export interface CityLabel {
  city: string;
  count: number;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

export interface MapLayout {
  width: number;
  height: number;
  radius: number;
  points: PlacedPoint[];
  cities: CityLabel[];
  /** Faint parallels and meridians every half degree, so the space reads as geography. */
  graticule: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  nudged: number;
}

export interface MapOptions {
  width?: number;
  height?: number;
  /** Room kept free around the stores for labels. */
  pad?: number;
  radius?: number;
  /** The smallest span shown, in degrees, so a handful of stores in one city is not blown up to fill the box. */
  minSpanDeg?: number;
}

const LABEL_CHAR_PX = 6.6;
const LABEL_H = 12;

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Equirectangular projection around the stores' middle latitude: east is right, north is up, distances true enough at UAE scale. */
export function projection(points: readonly Pick<MapPoint, "lat" | "lng">[], o: Required<MapOptions>) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const xs = lngs.map((l) => l * kx);
  const ys = lats.map((l) => -l);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const spanX = Math.max(Math.max(...xs) - Math.min(...xs), o.minSpanDeg * kx);
  const spanY = Math.max(Math.max(...ys) - Math.min(...ys), o.minSpanDeg);
  const scale = Math.min((o.width - 2 * o.pad) / spanX, (o.height - 2 * o.pad) / spanY);
  return {
    x: (lng: number) => o.width / 2 + (lng * kx - cx) * scale,
    y: (lat: number) => o.height / 2 + (-lat - cy) * scale,
    lng: (x: number) => ((x - o.width / 2) / scale + cx) / kx,
    lat: (y: number) => -((y - o.height / 2) / scale + cy)
  };
}

/** Pushes dots apart until no two are closer than two radii and a gap; deterministic for the same input. */
export function dodge(points: Array<{ x: number; y: number }>, minDist: number, box: { width: number; height: number; margin: number }): void {
  for (let pass = 0; pass < 120; pass += 1) {
    let moved = false;
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const a = points[i];
        const b = points[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 1e-6) {
          // Same spot: split along a fixed angle per pair so the result never depends on chance.
          const angle = (i * 137.508 + j) * (Math.PI / 180);
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          d = 1;
        }
        const push = (minDist - Math.hypot(b.x - a.x, b.y - a.y)) / 2 + 0.01;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
        moved = true;
      }
    }
    for (const p of points) {
      p.x = Math.min(box.width - box.margin, Math.max(box.margin, p.x));
      p.y = Math.min(box.height - box.margin, Math.max(box.margin, p.y));
    }
    if (!moved) return;
  }
}

function labelRect(x: number, y: number, anchor: CityLabel["anchor"], text: string): Rect {
  const w = text.length * LABEL_CHAR_PX;
  const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  return { x0, y0: y - LABEL_H + 2, x1: x0 + w, y1: y + 3 };
}

/** Lays out the stores and one label per city (the city with the most stores is placed first). */
export function layoutStoreMap(input: readonly MapPoint[], opts: MapOptions = {}): MapLayout {
  const o: Required<MapOptions> = { width: 560, height: 380, pad: 44, radius: 6, minSpanDeg: 0.5, ...opts };
  if (input.length === 0) return { width: o.width, height: o.height, radius: o.radius, points: [], cities: [], graticule: [], nudged: 0 };
  const proj = projection(input, o);
  const placed = input.map((p) => ({ ...p, x: proj.x(p.lng), y: proj.y(p.lat), nudged: false }));
  const truth = placed.map((p) => ({ x: p.x, y: p.y }));
  dodge(placed, 2 * o.radius + 3, { width: o.width, height: o.height, margin: o.radius + 2 });
  placed.forEach((p, i) => (p.nudged = Math.hypot(p.x - truth[i].x, p.y - truth[i].y) > 1));

  const dots: Rect[] = placed.map((p) => ({ x0: p.x - o.radius - 1, y0: p.y - o.radius - 1, x1: p.x + o.radius + 1, y1: p.y + o.radius + 1 }));
  const inside = (r: Rect) => r.x0 >= 2 && r.y0 >= 2 && r.x1 <= o.width - 2 && r.y1 <= o.height - 2;
  const taken: Rect[] = [];
  const cityNames = [...new Set(placed.map((p) => p.city))];
  const groups = cityNames
    .map((city) => ({ city, members: placed.filter((p) => p.city === city) }))
    .sort((a, b) => b.members.length - a.members.length || a.city.localeCompare(b.city));
  const cities: CityLabel[] = groups.map(({ city, members }) => {
    const minX = Math.min(...members.map((m) => m.x));
    const maxX = Math.max(...members.map((m) => m.x));
    const minY = Math.min(...members.map((m) => m.y));
    const maxY = Math.max(...members.map((m) => m.y));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const r = o.radius;
    const candidates: Array<Omit<CityLabel, "city" | "count">> = [
      { x: midX, y: minY - r - 5, anchor: "middle" },
      { x: minX - r - 6, y: midY + 4, anchor: "end" },
      { x: maxX + r + 6, y: midY + 4, anchor: "start" },
      { x: midX, y: maxY + r + 13, anchor: "middle" },
      { x: minX - r - 6, y: minY - r - 2, anchor: "end" },
      { x: maxX + r + 6, y: minY - r - 2, anchor: "start" },
      { x: minX - r - 6, y: maxY + r + 10, anchor: "end" },
      { x: maxX + r + 6, y: maxY + r + 10, anchor: "start" }
    ];
    const fits = (c: (typeof candidates)[number]) => {
      const rect = labelRect(c.x, c.y, c.anchor, city);
      return inside(rect) && !dots.some((d) => overlaps(d, rect)) && !taken.some((t) => overlaps(t, rect));
    };
    const pick = candidates.find(fits) ?? candidates.find((c) => inside(labelRect(c.x, c.y, c.anchor, city))) ?? candidates[0];
    taken.push(labelRect(pick.x, pick.y, pick.anchor, city));
    return { city, count: members.length, ...pick };
  });

  const graticule: MapLayout["graticule"] = [];
  const lat0 = Math.ceil(proj.lat(o.height) * 2) / 2;
  for (let lat = lat0; lat <= proj.lat(0); lat += 0.5) graticule.push({ x1: 0, y1: proj.y(lat), x2: o.width, y2: proj.y(lat) });
  const lng0 = Math.ceil(proj.lng(0) * 2) / 2;
  for (let lng = lng0; lng <= proj.lng(o.width); lng += 0.5) graticule.push({ x1: proj.x(lng), y1: 0, x2: proj.x(lng), y2: o.height });

  return { width: o.width, height: o.height, radius: o.radius, points: placed, cities, graticule, nudged: placed.filter((p) => p.nudged).length };
}

/** "12 verified, 1 issue": the legend as one sentence, in the legend's order, skipping empty kinds (labels as given). */
export function legendSentence(points: readonly Pick<MapPoint, "kind">[], legend: readonly { key: string; label: string }[]): string {
  return legend
    .map((l) => [points.filter((p) => p.kind === l.key).length, l.label] as const)
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`)
    .join(", ");
}
