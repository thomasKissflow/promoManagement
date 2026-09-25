// The visit on Joel's phone (EXPERIENCE §4.6 "Visit", Act 9): the checklist, the shelf photo with its geofence computed
// at capture (M4), the AI photo check (F6, live from Phase 7: the model reports what it sees, code decides the verdicts),
// and the update: spoken or typed, read by the model into a structure the presenter confirms (F12, final pass), or read
// by rules when the model is not used; code turns it into an execution update plus an exception.
import { executionStatus, geofenceCheck, type GeofenceResult, type LatLng } from "@/domain/engines";
import type { CheckState, Evidence, EvidenceCheck, EvidenceVerdict, Id, Promotion, Store, StoreVisit, VisitUpdate, World } from "@/domain/types";
import { shiftIso } from "@/lib/time";
import { priceReading, type PhotoExpect, type PhotoObservation } from "@/ai/features";
import { minutesOf, type VoiceIssue, type VoiceUpdate } from "@/ai/voice";
import type { EvidenceInput } from "@/services/contracts";
import { photoExpect } from "../shared/aiFacts.logic";
import { brandHue, nearStore, rangeSize } from "../shared/fieldActivity.logic";
import { storeTasks } from "./today.logic";

export const CAPTURE_KEYS = ["promotions", "promotionLines", "storeVisits", "evidence", "stores", "mechanics", "people", "skus", "brands", "policies", "retailPartners"] as const;
export type CaptureSlice = Pick<World, (typeof CAPTURE_KEYS)[number]>;

export interface CaptureView {
  visit: StoreVisit;
  store: Store;
  promotion: Promotion;
  partnerName: string;
  tasks: string[];
  /** The promoted range on the gondola end (every SKU of the brand). */
  rangeSize: number;
  brandHue: number;
  radiusM: number;
  /** This visit's photos, newest first. */
  photos: Evidence[];
  updates: VisitUpdate[];
  /** Rania's live status for the promotion, from the same engine (executionStatus). */
  liveStatus: string;
  /** What the photo check looks for: the brand's range and the tag price of the first price-off SKU (null: nothing to check). */
  expect: PhotoExpect | null;
}

export function captureView(w: CaptureSlice, visitId: Id): CaptureView | null {
  const visit = w.storeVisits.find((v) => v.id === visitId);
  if (visit === undefined) return null;
  const store = w.stores.find((s) => s.id === visit.storeId);
  const promotion = w.promotions.find((p) => p.id === visit.promotionId);
  if (store === undefined || promotion === undefined) return null;
  return {
    visit,
    store,
    promotion,
    partnerName: w.retailPartners.find((r) => r.id === promotion.partnerId)?.name ?? promotion.partnerId,
    tasks: storeTasks(w, promotion, store.id),
    rangeSize: rangeSize(w, promotion.brandId),
    brandHue: brandHue(w, promotion.brandId),
    radiusM: w.policies[0]?.geofenceRadiusM ?? 150,
    photos: w.evidence.filter((e) => e.visitId === visit.id).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.id.localeCompare(a.id)),
    updates: visit.updates ?? [],
    liveStatus: executionStatus(promotion, w.evidence, w.storeVisits).text,
    expect: expectFor(w, promotion, store.name)
  };
}

function expectFor(w: CaptureSlice, p: Promotion, storeName: string): PhotoExpect | null {
  const range = w.skus.filter((s) => s.brandId === p.brandId);
  const priceOff = w.promotionLines.find((l) => l.promotionId === p.id && l.mechanicId === "mech-price-off" && l.skuId !== null);
  return priceOff === undefined || priceOff.skuId === null ? null : photoExpect(storeName, range, priceOff.skuId, priceOff.unitRate);
}

/** The Capture tab with no visit named opens Joel's next visit today that is not done, else his next planned one. */
export function nextVisitId(w: Pick<World, "storeVisits">, personId: Id, asOf: string): Id | null {
  const today = asOf.slice(0, 10);
  const mine = w.storeVisits.filter((v) => v.merchandiserId === personId).sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.id.localeCompare(b.id));
  return (mine.find((v) => v.scheduledFor.startsWith(today) && v.status === "scheduled") ?? mine.find((v) => v.status === "scheduled" && v.scheduledFor.slice(0, 10) >= today))?.id ?? null;
}

// ── Location and geofence (M4) ────────────────────────────────────────────────
export type LocationSource = "device" | "demo";

/** When the browser has not been allowed to share its location: a point beside the store, always labelled "demo location". */
export function demoLocation(store: Store, visitId: Id): LatLng {
  return nearStore(store, visitId);
}

export interface CaptureFix {
  point: LatLng;
  source: LocationSource;
  geofence: GeofenceResult;
}

/** The geofence is computed at capture, from the photo's location and the store's coordinates (Policy.geofenceRadiusM). */
export function fixAtCapture(point: LatLng, source: LocationSource, store: Store, radiusM: number): CaptureFix {
  return { point, source, geofence: geofenceCheck(point, store, radiusM) };
}

export function geofenceText(f: CaptureFix, storeName: string): string {
  const m = Math.round(f.geofence.distanceM);
  const where = f.source === "demo" ? "demo location" : "this phone's location";
  if (f.geofence.verdict === "inside") return `At ${storeName}: ${m} m from the store, inside the ${f.geofence.radiusM} m geofence (${where})`;
  const far = m >= 10_000 ? `${Math.round(m / 1000).toLocaleString("en-US")} km` : `${m.toLocaleString("en-US")} m`;
  return `Away from ${storeName}: ${far} from the store, outside the ${f.geofence.radiusM} m geofence (${where})`;
}

// ── The photo check ───────────────────────────────────────────────────────────
/**
 * The SKU check passes when at least 4 in 5 of the promoted range face on the shelf (the storyline's "4 of 5 promoted
 * SKUs visible" is a present display with one gap, not a failed one).
 */
export const SKU_PASS_SHARE = 0.8;

export function skuState(visible: number, total: number): CheckState {
  if (total <= 0) return "warn";
  return visible / total >= SKU_PASS_SHARE ? "pass" : visible === 0 ? "fail" : "warn";
}

export interface PhotoChecks {
  display: boolean;
  skusVisible: number;
  promoPrice: boolean;
}

/** The fallback when the model is not used: illustrative checks for the demo shelf, labelled as such, never model output. */
export function illustrativeChecks(rangeTotal: number): PhotoChecks {
  return { display: true, skusVisible: Math.max(0, rangeTotal - 1), promoPrice: false };
}

/** The verdicts saved with the photo: the checks as Joel confirms them, labelled for the evidence tile. */
export function verdictsFrom(c: PhotoChecks, rangeTotal: number): EvidenceVerdict[] {
  return [
    c.display ? { check: "display", state: "pass", label: "Display present" } : { check: "display", state: "fail", label: "No display" },
    { check: "skus", state: skuState(c.skusVisible, rangeTotal), label: `SKUs ${c.skusVisible}/${rangeTotal}` },
    c.promoPrice ? { check: "price", state: "pass", label: "Promo price" } : { check: "price", state: "warn", label: "Old price tag" }
  ];
}

/** Plain sentences for the preview chips. */
export function checkSentences(c: PhotoChecks, rangeTotal: number): Record<EvidenceCheck, string> {
  return {
    display: c.display ? "Display present" : "No display",
    skus: `${c.skusVisible} of ${rangeTotal} promoted SKUs visible`,
    price: c.promoPrice ? "Price tag shows the promo price" : "Price tag shows the old price"
  };
}

/** Code turns what the model saw into the three checks (F6: the model reports, code decides). */
export function checksFromObservation(o: PhotoObservation, e: PhotoExpect): PhotoChecks {
  return { display: o.displayPresent, skusVisible: o.skusSeen.length, promoPrice: priceReading(o, e) === "promo" };
}

/** Code's decision on the photo: verified only when the display, the range and the promo price all pass inside the geofence. */
export function verifiedByCode(c: PhotoChecks, rangeTotal: number, geofence: GeofenceResult["verdict"]): boolean {
  return c.display && skuState(c.skusVisible, rangeTotal) === "pass" && c.promoPrice && geofence === "inside";
}

export const sameChecks = (a: PhotoChecks, b: PhotoChecks): boolean => a.display === b.display && a.skusVisible === b.skusVisible && a.promoPrice === b.promoPrice;

/**
 * The evidence record for a photo taken now. The checks are the AI photo check's, decided by code, when Joel keeps
 * them (source "ai", the model's reported confidence); otherwise they are his own confirmation, a rules-and-person
 * check (D19 (3)): source "rules", no model confidence.
 */
export function captureInput(v: CaptureView, fix: CaptureFix, checks: PhotoChecks, byPersonId: Id, capturedAt: string, ai: { confidence: number } | null = null): EvidenceInput {
  return {
    visitId: v.visit.id,
    promotionId: v.promotion.id,
    storeId: v.store.id,
    capturedBy: { kind: "field", personId: byPersonId },
    capturedAt,
    lat: fix.point.lat,
    lng: fix.point.lng,
    geofence: fix.geofence.verdict,
    photo: { kind: "illustration", seed: `capture-${v.visit.id}-${v.photos.length + 1}`, display: checks.display, priceTag: checks.promoPrice ? "promo" : "old", brandHue: v.brandHue },
    verdicts: verdictsFrom(checks, v.rangeSize),
    source: ai === null ? "rules" : "ai",
    aiConfidence: ai === null ? null : ai.confidence
  };
}

// ── The update: typed and read by rules when the model is not used ──────────────────────────
export interface ParsedUpdate {
  issue: EvidenceCheck | null;
  owner: string | null;
  dueAt: string | null;
}

const PROBLEM = /\b(wrong|old|missing|incorrect|not|no|broken|damaged|empty|fix|gap|torn|removed)\b/i;
const MENTIONS: Array<[EvidenceCheck, RegExp]> = [
  ["price", /\b(price|prices|tag|tags|label|labels)\b/i],
  ["skus", /\b(sku|skus|facing|facings|out of stock|stock|gap)\b/i],
  ["display", /\b(display|gondola|stand|banner|end cap)\b/i]
];
const OWNER = /\b(store manager|shift manager|duty manager|supervisor|manager|retailer)\b/i;
const BY_TIME = /\bby\s+(noon|(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?)/i;

/**
 * Rules read the update when the model is not used (AI off, no key, a failed call): a problem word
 * with a check it names raises that exception; "by 4 pm" is today's fix-by time in Dubai; "store manager" is who fixes it.
 */
export function parseUpdate(text: string, asOf: string): ParsedUpdate {
  const problem = PROBLEM.test(text);
  const issue = problem ? (MENTIONS.find(([, re]) => re.test(text))?.[0] ?? null) : null;
  const owner = OWNER.exec(text)?.[1].toLowerCase() ?? null;
  let dueAt: string | null = null;
  const m = BY_TIME.exec(text);
  if (m !== null) {
    let h = m[1].toLowerCase() === "noon" ? 12 : Number(m[2]);
    const min = m[3] === undefined ? 0 : Number(m[3]);
    const suffix = (m[4] ?? "").replace(/\./g, "").toLowerCase();
    if (suffix === "pm" && h < 12) h += 12;
    else if (suffix === "am" && h === 12) h = 0;
    // No am or pm: a fix "by 4" in store hours is the afternoon.
    else if (suffix === "" && m[1].toLowerCase() !== "noon" && h >= 1 && h <= 7) h += 12;
    if (h <= 23 && min <= 59) dueAt = shiftIso(`${asOf.slice(0, 10)}T00:00:00+04:00`, (h * 60 + min) * 60_000);
  }
  return issue === null ? { issue: null, owner: null, dueAt: null } : { issue, owner, dueAt };
}

// ── The voice update (F12, final pass): the model hears or reads it, code decides what is written ─────────────
/** The model's issue → the exception check it raises; "other" raises none (it is not one of the photo checks). */
export const VOICE_CHECK: Record<VoiceIssue, EvidenceCheck | null> = { price: "price", display: "display", sku: "skus", other: null };
export const VOICE_ISSUE_LABEL: Record<VoiceIssue, string> = { price: "Price tag", display: "Display", sku: "Promoted SKUs", other: "Other" };

/**
 * Code's reading of a confirmed voice update: the exception check from the model's issue, today's fix-by time in Dubai
 * from its HH:MM, and who fixes it from the words themselves (the same rule as the typed update).
 */
export function voiceToUpdate(v: VoiceUpdate, asOf: string): ParsedUpdate {
  const issue = v.issue === null ? null : VOICE_CHECK[v.issue];
  if (issue === null) return { issue: null, owner: null, dueAt: null };
  const owner = OWNER.exec(v.transcript)?.[1].toLowerCase() ?? null;
  const dueAt = v.fixBy === null ? null : shiftIso(`${asOf.slice(0, 10)}T00:00:00+04:00`, minutesOf(v.fixBy) * 60_000);
  return { issue, owner, dueAt };
}

export const ISSUE_LABEL: Record<EvidenceCheck, string> = { display: "Display issue", skus: "SKU issue", price: "Price issue" };

/** The checklist to save on completion: what Joel ticked, with the photo item ticked by a saved photo. */
export function completionChecklist(items: StoreVisit["checklist"], photoSaved: boolean): StoreVisit["checklist"] {
  return items.map((c) => (/photo/i.test(c.label) ? { label: c.label, done: c.done || photoSaved } : { label: c.label, done: c.done }));
}
