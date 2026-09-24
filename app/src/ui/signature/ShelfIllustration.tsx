import { shelfScene, type ShelfOptions } from "./geometry";

/** Clearly illustrative shelf "photo" for seeded evidence (no real imagery, no brands). */
export function ShelfIllustration({ seed, display, priceTag, brandHue }: { seed: string } & ShelfOptions) {
  const s = shelfScene(seed, { display, priceTag, brandHue });
  return (
    <svg viewBox="0 0 200 150" className="h-full w-full" role="img" aria-label="Illustrative shelf photo">
      <rect x="0" y="0" width="200" height="150" fill="oklch(0.93 0.01 80)" />
      <rect x="14" y="10" width="172" height="136" rx="3" fill="oklch(0.97 0.004 262)" stroke="oklch(0.8 0.01 262)" />
      {s.banner && (
        <g>
          <rect x="14" y="10" width="172" height="20" rx="3" fill="oklch(0.47 0.19 348)" />
          <text x="100" y="24" textAnchor="middle" fontSize="10" fontWeight="600" fill="oklch(1 0 0)">
            PROMOTION
          </text>
        </g>
      )}
      {[62, 100, 138].map((y) => (
        <rect key={y} x="16" y={y} width="168" height="4" fill="oklch(0.7 0.01 262)" />
      ))}
      {s.products.map((p, i) => (
        <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx="1.5" fill={`oklch(${p.light.toFixed(2)} 0.12 ${p.hue})`} />
      ))}
      {s.priceTag !== "none" && (
        <g>
          <rect x="120" y="66" width="30" height="14" rx="2" fill={s.priceTag === "promo" ? "oklch(0.74 0.15 75)" : "oklch(1 0 0)"} stroke="oklch(0.6 0.01 262)" />
          <text x="135" y="76" textAnchor="middle" fontSize="8" fontWeight="600" fill="oklch(0.22 0.018 262)">
            {s.priceTag === "promo" ? "−15%" : "7.95"}
          </text>
        </g>
      )}
      <text x="8" y="146" fontSize="7" fill="oklch(0.45 0.01 262)">
        Illustrative
      </text>
    </svg>
  );
}
