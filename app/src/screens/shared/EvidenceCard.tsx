import { effectiveState } from "@/domain/engines";
import type { Evidence, EvidenceCheck, Person } from "@/domain/types";
import { EvidenceTile } from "@/ui/signature/EvidenceTile";
import { ShelfIllustration } from "@/ui/signature/ShelfIllustration";
import { personName } from "./people";

const PASS_LABEL: Record<EvidenceCheck, string> = { display: "Display present", skus: "SKUs confirmed", price: "Promo price" };

/** An Evidence record as a tile: verdict chips after any human override (2C effectiveState), the drawn stand-in labelled. */
export function EvidenceCard({ evidence: e, storeName, people }: { evidence: Evidence; storeName: string; people: readonly Person[] }) {
  const verdicts = e.verdicts.map((v) => {
    const state = effectiveState(e, v.check) ?? v.state;
    return { label: state !== v.state && state === "pass" ? PASS_LABEL[v.check] : v.label, state };
  });
  return (
    <EvidenceTile
      storeName={storeName}
      capturedAt={e.capturedAt}
      geofence={e.geofence}
      source={e.source}
      verdicts={verdicts}
      illustrative={e.photo.kind === "illustration"}
      overriddenBy={e.override !== null ? personName(people, e.override.byId) : undefined}
      photo={<ShelfIllustration seed={e.photo.seed} display={e.photo.display} priceTag={e.photo.priceTag} brandHue={e.photo.brandHue} />}
    />
  );
}
