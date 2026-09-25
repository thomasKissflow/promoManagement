// The analyst's side of a dispute: which photos still need a person's check (the AI photo check reads a partner photo
// when it is attached and stores its reading; the image itself is not stored, so a person confirms the display, D19)
// and the resolution the evidence now supports, computed from the 2C evidence gate.
import { effectiveState } from "@/domain/engines";
import type { ThreadEntry, DisputeView } from "../shared/disputeView.logic";

export interface Proposal {
  recovered: number;
  accepted: number;
  writtenOff: number;
  basis: string;
}

const toFils = (x: number) => Math.round(x * 100) / 100;

/**
 * Photos the other party attached whose display check has not been decided yet. A photo takes one override only
 * (the services refuse a second: "This photo already has an override."), so an overridden photo is never offered again.
 */
export function photosAwaitingCheck(v: DisputeView): ThreadEntry[] {
  return v.thread.filter((t) => t.side === "external" && t.evidence !== null && t.evidence.override === null && effectiveState(t.evidence, "display") !== "pass" && effectiveState(t.evidence, "display") !== "fail");
}

/** What the evidence now supports for an open line dispute; null for claim-pack disputes and closed ones. */
export function resolveProposal(v: DisputeView): Proposal | null {
  const d = v.dispute;
  if (!v.open || d.claimLineId === null) return null;
  if (d.reason === "duplicate" || v.duplicateOf !== null) {
    return { recovered: d.amount, accepted: 0, writtenOff: 0, basis: "The line repeats an earlier deduction, so nothing is due on it." };
  }
  if (d.reason === "missing_evidence" && v.gate !== null && v.stores.length > 0) {
    const proven = v.stores.filter((s) => s.verifiedNow);
    // Whole fils, so the three parts add up to the dispute exactly (the services compare in fils).
    const accepted = toFils(Math.min(d.amount, proven.length * v.gate.perStoreAmount));
    const still = v.stores.filter((s) => !s.verifiedNow).map((s) => s.name);
    return {
      recovered: toFils(d.amount - accepted),
      accepted,
      writtenOff: 0,
      basis:
        proven.length === 0
          ? `No disputed store has a verified photo yet, so the whole amount is recovered.`
          : `${proven.map((s) => s.name).join(", ")} ${proven.length === 1 ? "now has" : "now have"} a verified photo${still.length > 0 ? `; ${still.join(", ")} still ${still.length === 1 ? "has" : "have"} none` : ""}.`
    };
  }
  return { recovered: d.amount, accepted: 0, writtenOff: 0, basis: "No new evidence changes the calculation." };
}
