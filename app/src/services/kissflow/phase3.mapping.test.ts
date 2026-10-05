// Rebase T3.3-01 / T3.3-10: the Phase 3 fields through the Kissflow mapping. Seed slice S3 is written by the forward
// map into the simulated Kissflow and read back by the reader: deductions (Statement, Matching, Close), deduction lines
// (match status, decision of record), posting sets and their PG Posting Line rows, dispute routes, the activity's
// finance, deduction-link and line-claim fields. Legacy PG Claim rows the retire procedure ended, or a deduction
// replaced, are left out of the world and their children follow the deduction (D53, the D50 pattern).
import { describe, expect, it } from "vitest";
import type { TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { integrityErrors } from "@/seed/integrity";
import { createFakeKissflow } from "./fakeTransport";
import { hydrate, noSeriesCache } from "./hydrate";
import { inverse } from "./inverse";
import { listItems } from "./blueprint";
import { forwardWorld } from "./forward";

async function roundTrip(): Promise<{ seed: World; read: World; warnings: string[] }> {
  const seed = buildSeedWorld();
  const fake = createFakeKissflow({ d22Applied: true });
  fake.seedWorld(seed);
  const h = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
  return { seed, read: h.world, warnings: h.warnings };
}

describe("Phase 3 fields through the Kissflow mapping (T3.3-01)", () => {
  it("writes only list items Kissflow has for every new Select and Multiselect (P9)", () => {
    const rows = forwardWorld(buildSeedWorld());
    const off: string[] = [];
    for (const row of rows)
      for (const [f, v] of Object.entries(row.fields)) {
        const items = listItems(row.flow, f);
        if (items === null) continue;
        for (const x of Array.isArray(v) ? v : typeof v === "string" ? [v] : []) if (!items.includes(x)) off.push(`${row.flow}.${f} = ${x}`);
      }
    expect([...new Set(off)]).toEqual([]);
  });

  it("never writes the Phase 4 claim-loop fields (checklist §4): no forward map carries Claim_Route, Claimers or Force_Submitted, so no Phase 3 write can", () => {
    const keys = new Set(forwardWorld(buildSeedWorld()).flatMap((row) => Object.keys(row.fields)));
    expect(["Claim_Route", "Claimers", "Force_Submitted"].filter((k) => keys.has(k))).toEqual([]);
  });

  it("reads the deductions back: stage from the step, channel, statement, match amounts, classification, link and close", async () => {
    const { seed, read } = await roundTrip();
    const pick = (w: World, id: string) => {
      const d = w.claims.find((c) => c.id === id)?.deduction;
      return d && { stageCode: d.stageCode, channel: d.channel, statementReference: d.statementReference, statementAmount: d.statementAmount, matchedAmount: d.matchedAmount, duplicateAmount: d.duplicateAmount, unmatchedAmount: d.unmatchedAmount, classification: d.classification, closeOutcome: d.closeOutcome, linkedActivityIds: d.linkedActivityIds, proposedActivityId: d.proposedActivityId, preRebase: d.preRebase };
    };
    for (const c of seed.claims.filter((x) => x.deduction !== undefined)) expect(pick(read, c.id), c.id).toEqual(pick(seed, c.id));
    expect(read.claims.find((c) => c.id === "DN-PG-2291")).toMatchObject({ status: "open", deduction: { stageCode: "DED.MATCH", channel: "statement", matchedAmount: 445_400, duplicateAmount: 22_800, unmatchedAmount: 0 } });
    expect(read.claims.filter((c) => c.deduction !== undefined).map((c) => c.status)).toEqual(seed.claims.filter((c) => c.deduction !== undefined).map((c) => c.status));
  });

  it("reads the deduction lines' match status, invoice no., stated brand and the decision of record (the Settler's overnight clears)", async () => {
    const { seed, read } = await roundTrip();
    for (const l of seed.claimLines.filter((x) => x.match !== undefined)) expect(read.claimLines.find((x) => x.id === l.id)?.match, l.id).toEqual(l.match);
  });

  it("reads every posting set and its posting lines exactly (pre-rebase posted rounds, the overnight sets reversed before posting)", async () => {
    const { seed, read } = await roundTrip();
    for (const s of seed.settlements) expect(read.settlements.find((x) => x.id === s.id), s.id).toEqual(s);
    // Credit notes: the issue time is reconstructed (RECONSTRUCTED: the settlement instant); amount and status are read.
    expect(read.creditNotes.map((n) => [n.id, n.settlementId, n.amount, n.status])).toEqual(seed.creditNotes.map((n) => [n.id, n.settlementId, n.amount, n.status]));
  });

  it("reads the dispute routes (D59) and the activity's Phase 3 fields (0145 at finance review: co-funding snapshot, deduction link, line claims)", async () => {
    const { seed, read } = await roundTrip();
    for (const d of seed.disputes) expect(read.disputes.find((x) => x.id === d.id)?.route, d.id).toEqual(d.route);
    const ta = (w: World) => (w.promotions.find((p) => p.id === "PRM-2026-0145") as TradeActivity).tradeActivity;
    expect(ta(read)).toMatchObject({ stageCode: "ACT.FIN", cofundingInitial: ta(seed).cofundingInitial, deduction: ta(seed).deduction });
    for (const l of seed.promotionLines.filter((x) => x.tradeLine !== undefined && (x.tradeLine.claim.claimAmountGross ?? 0) > 0))
      expect({ ...read.promotionLines.find((x) => x.id === l.id)?.tradeLine?.claim, proofAt: l.tradeLine?.claim.proofAt, invoiceDate: l.tradeLine?.claim.invoiceDate }, l.id).toEqual(l.tradeLine?.claim);
  });

  it("the read world passes integrity with no Phase 3 warning", async () => {
    const { read, warnings } = await roundTrip();
    expect(integrityErrors(read)).toEqual([]);
    expect(warnings.filter((w) => /Deduction|Posting|Dispute|Claim Line/.test(w))).toEqual([]);
  });
});

describe("legacy claim rows on the PG Deduction graph (T3.3-10, D53)", () => {
  const legacy = (over: Record<string, unknown> = {}) => ({ _id: "kOld", Claim_Title: "Palmgate DN-PG-2263", Claim_Reference: "DN-PG-2263", Claimed_Total: 111_750, _status: "Completed", _current_step: "Closed", ...over });
  const line = (claimItem: string) => ({ _id: `kLine-${claimItem}`, Claim_Line_Title: "DN-PG-2263-L1 · Display", Line_Order: 1, Claim: { _id: claimItem }, Claimed_Amount: 111_750 });

  it("leaves out a legacy claim a deduction with the same id replaced; its lines follow the deduction", () => {
    const deduction = { _id: "kNew", Claim_Title: "Palmgate DN-PG-2263", Claim_Reference: "DN-PG-2263", Intake_Channel: "Email", Statement_Reference: "DN-PG-2263", Statement_Amount: 111_750, _status: "Completed", _current_step: "Closed" };
    const { world } = inverse({ claim: [legacy(), deduction], claimLine: [line("kOld")] });
    expect(world.claims.map((c) => [c.id, c.deduction?.stageCode])).toEqual([["DN-PG-2263", "DED.DONE"]]);
    expect(world.claimLines.map((l) => [l.id, l.claimId])).toEqual([["DN-PG-2263-L1", "DN-PG-2263"]]);
  });

  it("leaves out a legacy claim rejected '[RETIRED] rebase phase 3' with its children, unless seed-s3 reads it while replacing it", () => {
    const retired = legacy({ _status: "Rejected", _current_step: "Validation", _note: [{ Note: "[RETIRED] rebase phase 3", Type: "reject" }] });
    expect(inverse({ claim: [retired], claimLine: [line("kOld")] }).world.claims).toEqual([]);
    expect(inverse({ claim: [retired], claimLine: [line("kOld")] }).world.claimLines).toEqual([]);
    const kept = inverse({ claim: [retired], claimLine: [line("kOld")] }, { keepRetiredLegacyClaims: true }).world;
    expect(kept.claims.map((c) => [c.id, c.status])).toEqual([["DN-PG-2263", "void"]]);
    expect(kept.claimLines.map((l) => l.id)).toEqual(["DN-PG-2263-L1"]);
  });
});
