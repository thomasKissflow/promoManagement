// Evidence gate (BR6 "no payout without evidence") and the execution live status (a Rules sentence, not AI).
import type { CheckState, ClaimCalcRule, Evidence, EvidenceCheck, Id, Promotion, StoreVisit } from "@/domain/types";
import { round } from "./common";
import { capturedInWindow } from "./geofence";

/** Policy.evidenceCoverageThreshold when no policy record is at hand. */
export const DEFAULT_EVIDENCE_COVERAGE_THRESHOLD = 0.9;

/** A verdict after any human override of that check. */
export function effectiveState(e: Evidence, check: EvidenceCheck): CheckState | null {
  if (e.override !== null && e.override.check === check) return e.override.state;
  return e.verdicts.find((v) => v.check === check)?.state ?? null;
}

/** Verified = checked (not pending), inside the geofence, and every check passes (after overrides). */
export function isVerified(e: Evidence): boolean {
  if (e.source === "pending" || e.verdicts.length === 0 || e.geofence === "outside") return false;
  return e.verdicts.every((v) => effectiveState(e, v.check) === "pass");
}

/** Stores of a promotion with at least one verified photo captured inside its window. */
export function verifiedStoreIds(evidence: readonly Evidence[], p: Pick<Promotion, "id" | "start" | "end">): Set<Id> {
  return new Set(evidence.filter((e) => e.promotionId === p.id && capturedInWindow(e.capturedAt, p) && isVerified(e)).map((e) => e.storeId));
}

export interface EvidenceGateInput {
  /** The mechanic's claimRule.evidence. */
  proof: ClaimCalcRule["evidence"];
  claimedAmount: number;
  /** Photo proof: the stores in scope (the line's stores, or the promotion's when the line names none). */
  storeIds: readonly Id[];
  verified: ReadonlySet<Id>;
  /** Policy.evidenceCoverageThreshold, e.g. 0.9. */
  threshold: number;
  /** Non-photo proof: whether the sell-out, invoice or document exists. */
  hasProof: boolean;
}

export interface EvidenceGateResult {
  proof: ClaimCalcRule["evidence"];
  requiredStoreIds: Id[];
  verifiedStoreIds: Id[];
  blockedStoreIds: Id[];
  /** Verified share of the stores in scope (1 for non-photo proof that exists, 0 when it does not). */
  coverage: number;
  threshold: number;
  /** Promotion-level test used by claim packs and the Principal Reporter. */
  meetsThreshold: boolean;
  perStoreAmount: number;
  /** Money the gate holds: every blocked store's share, or the whole line when non-photo proof is missing. */
  heldAmount: number;
  provenAmount: number;
  /** The line may settle straight through only when nothing is held. */
  passed: boolean;
  /** pass = all proven · warn = partly proven · fail = no proof. */
  state: CheckState;
}

export function evidenceGate(i: EvidenceGateInput): EvidenceGateResult {
  if (i.proof !== "photo") {
    const held = i.hasProof ? 0 : i.claimedAmount;
    return { proof: i.proof, requiredStoreIds: [], verifiedStoreIds: [], blockedStoreIds: [], coverage: i.hasProof ? 1 : 0, threshold: i.threshold, meetsThreshold: i.hasProof, perStoreAmount: 0, heldAmount: held, provenAmount: i.claimedAmount - held, passed: i.hasProof, state: i.hasProof ? "pass" : "fail" };
  }
  const required = [...new Set(i.storeIds)];
  const verified = required.filter((s) => i.verified.has(s));
  const blocked = required.filter((s) => !i.verified.has(s));
  const coverage = required.length === 0 ? 0 : verified.length / required.length;
  const perStoreAmount = required.length === 0 ? 0 : round(i.claimedAmount / required.length, 2);
  // One rounding of the blocked share (not a rounded per-store amount times the stores), so held + proven = claimed in fils.
  const heldAmount = required.length === 0 ? i.claimedAmount : round((i.claimedAmount * blocked.length) / required.length, 2);
  return {
    proof: i.proof,
    requiredStoreIds: required,
    verifiedStoreIds: verified,
    blockedStoreIds: blocked,
    coverage,
    threshold: i.threshold,
    meetsThreshold: coverage >= i.threshold,
    perStoreAmount,
    heldAmount,
    provenAmount: round(i.claimedAmount - heldAmount, 2),
    passed: required.length > 0 && blocked.length === 0,
    state: coverage === 1 ? "pass" : coverage > 0 ? "warn" : "fail"
  };
}

export interface ExecutionStatus {
  total: number;
  verifiedStoreIds: Id[];
  issues: Array<{ storeId: Id; checks: EvidenceCheck[] }>;
  notVisitedStoreIds: Id[];
  missedStoreIds: Id[];
  /** e.g. "12 of 14 stores verified; 1 price issue; 1 store not yet visited". */
  text: string;
}

const ISSUE_NOUN: Record<EvidenceCheck, string> = { display: "display issue", skus: "SKU issue", price: "price issue" };
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function executionStatus(p: Pick<Promotion, "id" | "storeIds" | "start" | "end">, evidence: readonly Evidence[], visits: readonly StoreVisit[]): ExecutionStatus {
  const own = evidence.filter((e) => e.promotionId === p.id);
  const verified = verifiedStoreIds(own, p);
  const issues: ExecutionStatus["issues"] = [];
  const notVisited: Id[] = [];
  const missed: Id[] = [];
  for (const storeId of p.storeIds) {
    if (verified.has(storeId)) continue;
    const photos = own.filter((e) => e.storeId === storeId);
    if (photos.length > 0) {
      const checks = [...new Set(photos.flatMap((e) => e.verdicts.map((v) => v.check).filter((c) => effectiveState(e, c) !== "pass")))];
      issues.push({ storeId, checks });
    } else if (visits.some((v) => v.promotionId === p.id && v.storeId === storeId && v.status === "missed")) missed.push(storeId);
    else notVisited.push(storeId);
  }
  const parts = [`${verified.size} of ${p.storeIds.length} stores verified`];
  for (const check of ["display", "skus", "price"] as const) {
    const k = issues.filter((x) => x.checks.includes(check)).length;
    if (k > 0) parts.push(plural(k, ISSUE_NOUN[check], `${ISSUE_NOUN[check]}s`));
  }
  if (notVisited.length > 0) parts.push(plural(notVisited.length, "store not yet visited", "stores not yet visited"));
  if (missed.length > 0) parts.push(plural(missed.length, "visit missed", "visits missed"));
  return { total: p.storeIds.length, verifiedStoreIds: p.storeIds.filter((s) => verified.has(s)), issues, notVisitedStoreIds: notVisited, missedStoreIds: missed, text: parts.join("; ") };
}
