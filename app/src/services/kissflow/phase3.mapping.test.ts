// Rebase T3.3-01 / T3.3-10: the Phase 3 fields through the Kissflow mapping. Seed slice S3 is written by the forward
// map into the simulated Kissflow and read back by the reader: deductions (Statement, Matching, Close), deduction lines
// (match status, decision of record), posting sets and their PG Posting Line rows, dispute routes, the activity's
// finance, deduction-link and line-claim fields. Legacy PG Claim rows the retire procedure ended, or a deduction
// replaced, are left out of the world and their children follow the deduction (D53, the D50 pattern).
import { describe, expect, it } from "vitest";
import type { Promotion, TradeActivity, World } from "@/domain/types";
import { buildS3World, buildSeedWorld } from "@/seed/world";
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
  it("live-05: the activities seeded past finance review read Send to posting on both sides (0131, 0133, 0135 done; 0137 at review)", async () => {
    const { seed, read } = await roundTrip();
    const fd = (w: World) => ["PRM-2026-0131", "PRM-2026-0133", "PRM-2026-0135", "PRM-2026-0137"].map((id) => (w.promotions.find((p) => p.id === id) as TradeActivity).tradeActivity.finance.financeDecision);
    expect(fd(seed)).toEqual([["send_to_posting"], ["send_to_posting"], ["send_to_posting"], ["send_to_posting"]]);
    expect(fd(read)).toEqual(fd(seed));
    const off = seed.promotions.filter((p) => p.tradeActivity !== undefined).filter((p) => JSON.stringify(p.tradeActivity?.finance.financeDecision) !== JSON.stringify(read.promotions.find((x) => x.id === p.id)?.tradeActivity?.finance.financeDecision)).map((p) => p.id);
    expect(off).toEqual([]);
  });

  it("live-01: the seeded decisions read back at their instants (their activity rows, D114): the decisions of record, the final approval and Tariq's History equal Rehearsal's", async () => {
    const { decisionsOfRecord, finalApprovalAt, isTradeActivity } = await import("@/domain/engines");
    const { historyRows } = await import("@/screens/approver/history.logic");
    const { seed, read } = await roundTrip();
    const off: string[] = [];
    for (const p of seed.promotions.filter(isTradeActivity)) {
      const q = read.promotions.find((x) => x.id === p.id);
      if (q === undefined) { off.push(`${p.id} missing`); continue; }
      // Every decision of record (the approval trail and the Activity 360 notes read these), at its instant.
      const dec = (x: Promotion, w: World) => decisionsOfRecord(x, w).map((d) => [d.step, d.level ?? d.round, d.outcome, d.by?.kind === "human" ? d.by.personId : d.by?.kind === "agent" ? d.by.agent : null, Date.parse(d.at), d.note]);
      if (JSON.stringify(dec(p, seed)) !== JSON.stringify(dec(q, read))) off.push(`${p.id} decisions`);
      const fa = (x: Promotion, w: World) => { const at = finalApprovalAt(x, w); return at === null ? null : Date.parse(at); };
      if (fa(p, seed) !== fa(q, read)) off.push(`${p.id} final approval`);
    }
    expect(off).toEqual([]);
    const rows = (w: World) => historyRows(w, "ps-tariq").map((r) => [r.promotionId, r.level, Date.parse(r.at)]);
    expect(rows(read)).toEqual(rows(seed));
    expect(rows(read)).toHaveLength(7);
  });

  it("story-01: the derived Settled_Amount counts only what settles money (a set reversed before posting never does): Summer Chill 22,800 on the seed, 444,200 after Act 3–4 (was 721,600)", async () => {
    const settled = (w: World) => Object.fromEntries(forwardWorld(w).filter((r) => "Settled_Amount" in r.fields && ["PRM-2026-0142", "DN-PG-2291", "env-hal-fy26h2"].includes(r.key)).map((r) => [r.key, r.fields.Settled_Amount]));
    expect(settled(buildSeedWorld())).toEqual({ "PRM-2026-0142": 22_800, "DN-PG-2291": 0, "env-hal-fy26h2": 289_400 });
    const { freshServices, toPrincipalAcceptance } = await import("@/screens/shared/flows.testkit");
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    expect(settled(svc.debugWorld())).toEqual({ "PRM-2026-0142": 444_200, "DN-PG-2291": 421_400, "env-hal-fy26h2": 289_400 + 421_400 });
  });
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
    // On the S3 world: slice S4 seeds two deductions in the Phase 4 claim loop, which carry them (D124).
    const keys = new Set(forwardWorld(buildS3World()).flatMap((row) => Object.keys(row.fields)));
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
