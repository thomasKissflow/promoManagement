import type { Evidence } from "@/domain/types";
import { formatDate } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { ShelfIllustration } from "@/ui/signature/ShelfIllustration";

/** A dense mosaic of verified shelf photos: the picture, the store and the promotion, each labelled as a drawn stand-in. */
export function PhotoMosaic({ items }: { items: Array<{ evidence: Evidence; storeName: string; promotionName: string }> }) {
  return (
    <ul aria-label="Verified shelf photos" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map(({ evidence: e, storeName, promotionName }) => (
        <li key={e.id} className="min-w-0 space-y-1">
          <div className="relative aspect-[4/3] overflow-hidden rounded-control border border-border bg-surface">
            <ShelfIllustration seed={e.photo.seed} display={e.photo.display} priceTag={e.photo.priceTag} brandHue={e.photo.brandHue} />
            <StatusChip className="absolute start-1 top-1 bg-bg">Illustrative</StatusChip>
          </div>
          <p className="truncate text-sm font-medium">{storeName}</p>
          <p className="truncate text-xs text-muted">
            {promotionName} · {formatDate(e.capturedAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}
