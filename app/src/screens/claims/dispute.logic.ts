// Draft dispute (Act 2). Code picks what to dispute and the evidence to cite from the 2C engines; the letter is a
// template with those facts inserted by code (Rules). The AI drafter (F9, Phase 7) writes a bilingual letter on request.
import { matchClaimLine } from "@/domain/engines";
import type { Actor, DisputeReason } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import type { Services } from "@/services/contracts";
import { personName } from "../shared/people";
import { roundState, type ClaimSlice } from "./claimRecord.logic";
import { undecidedAmount } from "./desk.logic";

export interface DisputeItem {
  lineId: string;
  lineNo: number;
  description: string;
  /** What is disputed. */
  amount: number;
  /** The proven part of the line, accepted before the rest is disputed. */
  accept: number;
  reason: DisputeReason;
  storeIds: string[];
  /** Evidence picked by code, shown on screen (dates allowed here; the stored letter carries none). */
  facts: string[];
  /** The reason as one sentence for the letter. */
  sentence: string;
}

export interface DisputeDraft {
  claimId: string;
  partnerName: string;
  contactName: string;
  items: DisputeItem[];
  total: number;
  acceptTotal: number;
  /** Already accepted on the claim before this draft (e.g. settled straight through). */
  acceptedBefore: number;
  slaDays: number;
  /** When the reply falls due, canonical Dubai form. */
  replyBy: string;
  letter: string;
  /** Who signs the letter, and the promotion it is about (the AI drafter's facts, Phase 7). */
  analyst: { name: string; title: string };
  promotionName: string | null;
}

const join = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
/** Disputed and accepted amounts come from gate shares and calculations, so they keep their fils when they have any. */
const aed = (x: number) => formatAed(x, { fils: true });

function itemFor(w: ClaimSlice, lineId: string): DisputeItem | null {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) return null;
  const open = undecidedAmount(line);
  if (open <= 0) return null;
  const m = matchClaimLine(w, line.id);
  const base = { lineId: line.id, lineNo: line.lineNo, description: line.description };
  if (m.duplicateOfLineId !== null) {
    const dup = w.claimLines.find((l) => l.id === m.duplicateOfLineId);
    const dupClaim = w.claims.find((c) => c.id === dup?.claimId);
    // The posted round that carried the earlier line (a set reversed before posting credited nothing, D54).
    const settlement = w.settlements.find((s) => roundState(s) === "posted" && s.allocations.some((a) => a.lineId === dup?.id));
    return {
      ...base,
      amount: open,
      accept: 0,
      reason: "duplicate",
      storeIds: [],
      facts: [`Repeats ${line.retailerRef}: the same ${line.claimedQty.toLocaleString("en-US")} cases and ${aed(line.claimedAmount)} were deducted on ${dupClaim?.id ?? m.duplicateOfLineId}${dupClaim !== undefined ? `, received ${formatDate(dupClaim.receivedAt)}` : ""}${settlement !== undefined ? `, and credited in posting round ${settlement.id}` : ""}.`],
      sentence: `This line repeats your reference ${line.retailerRef}, already deducted in full on ${dupClaim?.id ?? m.duplicateOfLineId}.`
    };
  }
  if (m.gate.proof === "photo" && m.gate.heldAmount > 0) {
    const amount = Math.min(open, m.gate.heldAmount);
    const promotionId = line.promotionId;
    const blocked = m.gate.blockedStoreIds.map((id) => ({ id, name: w.stores.find((s) => s.id === id)?.name ?? id, visit: w.storeVisits.filter((v) => v.promotionId === promotionId && v.storeId === id).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))[0] }));
    return {
      ...base,
      amount,
      accept: Math.min(open - amount, m.gate.provenAmount),
      reason: "missing_evidence",
      storeIds: m.gate.blockedStoreIds,
      facts: [
        `${m.gate.verifiedStoreIds.length} of ${m.gate.requiredStoreIds.length} stores have a verified shelf photo inside the promotion window.`,
        ...blocked.map((b) => `${b.name}: no photo${b.visit !== undefined && b.visit.status === "missed" ? `; the planned visit on ${formatDate(b.visit.scheduledFor)} was missed` : ""}.`)
      ],
      sentence: `No proof of display for ${join(blocked.map((b) => b.name))}: there is no shelf photo from ${blocked.length === 1 ? "this store" : "these stores"} inside the promotion window and the planned ${blocked.length === 1 ? "visit was" : "visits were"} missed. Verified photos exist for the other ${plural(m.gate.verifiedStoreIds.length, "store", "stores")}.`
    };
  }
  if (!m.calc.withinTolerance && m.calc.variance > 0) {
    const amount = Math.min(open, m.calc.variance);
    return {
      ...base,
      amount,
      accept: open - amount,
      reason: "over_claim",
      storeIds: [],
      facts: [`${aed(line.claimedAmount)} claimed; ${aed(m.calc.expectedAmount)} calculated (${m.calc.working}).`],
      sentence: `${aed(line.claimedAmount)} is claimed; the agreed terms support ${aed(m.calc.expectedAmount)}.`
    };
  }
  return null;
}

/** Everything on the claim the rules say should be disputed, and the letter; null when nothing is disputable. */
export function draftDispute(w: ClaimSlice, claimId: string, asOf: string, analyst: { name: string; title: string }): DisputeDraft | null {
  const claim = w.claims.find((c) => c.id === claimId);
  if (claim === undefined || claim.status === "void") return null;
  const lines = w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo);
  const items = lines.map((l) => itemFor(w, l.id)).filter((x): x is DisputeItem => x !== null);
  if (items.length === 0) return null;
  const partner = w.retailPartners.find((p) => p.id === claim.partnerId);
  const promotion = w.promotions.find((p) => p.id === claim.promotionId);
  const contactName = personName(w.people, partner?.contactId ?? null);
  const slaDays = w.policies[0]?.disputeSlaDays ?? 10;
  const total = items.reduce((a, x) => a + x.amount, 0);
  const acceptTotal = items.reduce((a, x) => a + x.accept, 0);
  const acceptedBefore = lines.reduce((a, l) => a + l.acceptedAmount, 0);
  const letter = [
    `Dear ${contactName},`,
    "",
    `We have reviewed deduction note ${claim.id}${promotion !== undefined ? ` for ${promotion.name}` : ""}. We accept ${aed(acceptedBefore + acceptTotal)} of the ${aed(claim.documentTotal)} claimed and dispute ${aed(total)}:`,
    "",
    ...items.map((x, i) => `${i + 1}. Line ${x.lineNo}, ${x.description}: ${aed(x.amount)}. ${x.sentence}`),
    "",
    `Reply within ${slaDays} days with evidence for any line you believe is due, or confirm the deductions to be reversed.`,
    "",
    "Regards,",
    analyst.name,
    `${analyst.title}, Crescent Bay Distribution`
  ].join("\n");
  return { claimId, partnerName: partner?.name ?? claim.partnerId, contactName, items, total, acceptTotal, acceptedBefore, slaDays, replyBy: toDubaiIso(Date.parse(asOf) + slaDays * DAY_MS), letter, analyst, promotionName: promotion?.name ?? null };
}

/**
 * Sends the dispute: for each line, accept its proven part, raise the dispute with the letter as its first message,
 * then move the card to "With retailer". Writes run one after another (spec §6: never Promise.all on writes).
 */
export async function sendDispute(s: Services, draft: DisputeDraft, items: readonly DisputeItem[], letter: string, by: Actor): Promise<string[]> {
  const ids: string[] = [];
  for (const x of items) {
    if (x.accept > 0) await s.claims.decideLine({ lineId: x.lineId, action: "accept", amount: x.accept, by, note: "Proven part accepted" });
    const { dispute } = await s.claims.decideLine({ lineId: x.lineId, action: "dispute", amount: x.amount, by, note: letter, dispute: { reason: x.reason, storeIds: x.storeIds, slaDays: draft.slaDays } });
    if (dispute !== null) {
      await s.disputes.move(dispute.id, "with_retailer", by);
      ids.push(dispute.id);
    }
  }
  return ids;
}
