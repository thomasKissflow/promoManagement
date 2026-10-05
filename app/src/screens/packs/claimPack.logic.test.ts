import { describe, expect, it } from "vitest";
import { postedRoundFigures, upliftReview } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { draftDispute, sendDispute } from "../claims/dispute.logic";
import { disputeView } from "../shared/disputeView.logic";
import { sendReply } from "../retail/response.logic";
import { illustrativeNarrative, LIVE_PACK_STATUSES, livePackFor, packResolveProposal, packRows, packView } from "./claimPack.logic";
import { integrityErrors } from "@/seed/integrity";

const mariam = { kind: "human" as const, personId: "ps-mariam" };
const faisal = { kind: "human" as const, personId: "ps-faisal" };

/**
 * Acts 2 and 3 on the demo services, through the same functions the screens call, on the new spine (rebase T3.4b): the
 * dispute, the link (M1) and Insufficient proof + Send to posting; Faisal's reply and the resolution; the proof arm closes,
 * Round 2 parks at 421,400 and Arjun posts it (Simulated ERP).
 */
async function afterAct3() {
  const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  const draft = draftDispute(svc.debugWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, { name: "Mariam Saleh", title: "Trade Finance Analyst" });
  if (draft === null) throw new Error("nothing to dispute");
  await sendDispute(svc, draft, draft.items, draft.letter, mariam);
  await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: "PRM-2026-0142" });
  await svc.tradeActivities.financeDecide("PRM-2026-0142", { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet; the rest is cleared." });
  const gate = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
  const dup = disputeView(svc.debugWorld(), "DSP-2026-032", DEMO_DESIGN_NOW);
  if (gate === null || dup === null) throw new Error("disputes missing");
  await sendReply(svc, gate, { kind: "stores", decisions: [{ storeId: "st-pg-silicon-oasis", action: "concede" }, { storeId: "st-pg-motor-city", action: "counter", fileName: "motor-city.jpg", takenOn: "2026-07-06" }, { storeId: "st-pg-al-qusais", action: "concede" }] }, faisal);
  await sendReply(svc, dup, { kind: "concede" }, faisal);
  const photo = svc.debugWorld().evidence.find((e) => e.capturedBy.kind === "retailer");
  if (photo === undefined) throw new Error("photo missing");
  await svc.execution.overrideVerdict(photo.id, { byPersonId: "ps-mariam", check: "display", state: "pass", note: "Display visible on the partner's photo" });
  await svc.disputes.resolve("DSP-2026-031", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
  await svc.disputes.resolve("DSP-2026-032", { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
  await svc.tradeActivities.reworkProof("PRM-2026-0142", { byPersonId: "ps-rania", note: "Motor City photo attached" });
  await svc.tradeActivities.approvePosting("PRM-2026-0142", { by: { kind: "human", personId: "ps-arjun" } });
  return svc;
}

describe("packView", () => {
  it("shows the Summer Chill draft's live figure from its posted rounds (Round 1, pre-rebase, 22,800), with the Principal Reporter's narrative as a stored record", () => {
    const w = buildSeedWorld();
    const v = packView(w, "CP-2026-014", DEMO_DESIGN_NOW);
    expect(v).not.toBeNull();
    expect([v?.amount, v?.amountIsLive]).toEqual([postedRoundFigures(w, "CP-2026-014", 0.9).amount, true]);
    expect(v?.amount).toBe(22_800);
    expect(v?.live.rounds).toEqual([{ postingSetId: "STL-2026-0306", activityId: "PRM-2026-0142", round: 1, gross: 22_800, preRebase: true }]);
    expect(v?.narrative?.id).toBe("AI-CPN-CP-2026-014");
    expect(v?.uplift.map((u) => [u.promotionId, u.upliftPct])).toEqual([["PRM-2026-0142", upliftReview(w, "PRM-2026-0142").upliftPct]]);
    expect(v?.evidence).toMatchObject({ verified: 11, total: 14 });
    expect(v?.slaDays).toBe(w.policies[0].disputeSlaDays);
  });
  it("after Acts 2 and 3: the posted rounds give the claim pack AED 444,200 (N8), 100% of posted spend evidenced, ready to submit", async () => {
    const svc = await afterAct3();
    const w = svc.debugWorld();
    const v = packView(w, "CP-2026-014", DEMO_DESIGN_NOW);
    // Round 1 (pre-rebase) 22,800 + Round 2 421,400: price-off 277,400 + the August 22,800; display 132,000 proven + 12,000 accepted.
    expect(v?.amount).toBe(postedRoundFigures(w, "CP-2026-014", 0.9).amount);
    expect(v?.amount).toBe(444_200);
    expect(v?.live.rounds.map((r) => [r.round, r.gross, r.preRebase])).toEqual([[1, 22_800, true], [2, 421_400, false]]);
    expect([v?.live.evidenceCoverage, v?.submit.allowed, v?.openLineDisputes]).toEqual([1, true, []]);
    expect(v?.byMechanic.map((m) => [m.name, m.amount])).toEqual([["Price-off", 277_400 + 22_800], ["Display support", 132_000 + 12_000]]);
    expect(v?.evidence).toMatchObject({ verified: 12, total: 14 });
  });
  it("fixes the amount at submission and lists packs for each side", async () => {
    const svc = await afterAct3();
    const amount = postedRoundFigures(svc.debugWorld(), "CP-2026-014", 0.9).amount;
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount });
    const w = svc.debugWorld();
    expect(packView(w, "CP-2026-014", DEMO_DESIGN_NOW)).toMatchObject({ amount, amountIsLive: false, submit: { allowed: false } });
    expect(packRows(w, { principalId: "pr-halden" }).map((r) => [r.pack.id, r.pack.status])).toEqual([["CP-2026-014", "submitted"], ["CP-2026-011", "paid"]]);
    expect(packRows(buildSeedWorld(), { principalId: "pr-halden" }).map((r) => r.pack.id)).toEqual(["CP-2026-011"]);
    expect(packRows(w, {}).map((r) => r.pack.id)).toContain("CP-2026-013");
  });
  it("keeps one live pack per promotion (draft, submitted or disputed), the rule the services enforce", async () => {
    expect([...LIVE_PACK_STATUSES].sort()).toEqual(["disputed", "draft", "submitted"]);
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const seed = svc.debugWorld();
    for (const p of seed.promotions) expect(seed.claimPacks.filter((c) => LIVE_PACK_STATUSES.has(c.status) && c.promotionIds.includes(p.id)).length, p.id).toBeLessThanOrEqual(1);
    const pack = seed.claimPacks.find((c) => c.id === "CP-2026-014");
    if (pack === undefined) throw new Error("CP-2026-014 missing");
    const again = { principalId: pack.principalId, promotionIds: pack.promotionIds, cadence: pack.cadence, periodStart: pack.periodStart, periodEnd: pack.periodEnd, narrativeId: null };
    const reporter = { kind: "agent" as const, agent: "principal_reporter" as const };
    await expect(svc.claimPacks.draft(again, reporter)).rejects.toThrow("already in claim pack CP-2026-014");
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    await svc.claimPacks.dispute("CP-2026-014", { byPersonId: "ps-daniel", amount: 12_000, reason: "missing_evidence", body: "Motor City has no display photo.", slaDays: 10 });
    // Disputed is still live: the promotion's pack is the same one, and a second draft is still refused.
    expect(livePackFor(svc.debugWorld(), "PRM-2026-0142")).toMatchObject({ id: "CP-2026-014", status: "disputed" });
    await expect(svc.claimPacks.draft(again, reporter)).rejects.toThrow("already in claim pack CP-2026-014");
    expect(livePackFor(seed, "PRM-2026-0133")).toBeNull();
  });
});

describe("claim-pack dispute resolution (2D carry)", () => {
  it("proposes upholding the disputed amount when evidence covers the pack, and the pack is settled with the existing services", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const v = packView(svc.debugWorld(), "CP-2026-013", DEMO_DESIGN_NOW);
    if (v === null) throw new Error("seed");
    expect([v.pack.status, v.openPackDispute?.id, v.conceded, v.amountDue]).toEqual(["disputed", "DSP-2026-029", 0, v.amount]);
    const proposal = packResolveProposal(v);
    expect(proposal).toEqual({ upheld: 25_000, conceded: 0, basis: `Evidence covers ${Math.round(v.live.evidenceCoverage * 100)}% of the posted spend now, so the disputed AED 25,000 is upheld.` });
    // The analyst concedes 5,000 of it after all: upheld is "accepted", conceded is "written off".
    await svc.disputes.resolve("DSP-2026-029", { byPersonId: "ps-mariam", recovered: 0, accepted: 20_000, writtenOff: 5_000, note: proposal?.basis });
    const after = packView(svc.debugWorld(), "CP-2026-013", DEMO_DESIGN_NOW);
    expect([after?.pack.status, after?.openPackDispute, after?.conceded, after?.amountDue]).toEqual(["submitted", null, 5_000, v.amount - 5_000]);
    expect(packResolveProposal(after ?? v)).toBeNull();
    await svc.claimPacks.confirm("CP-2026-013", { byPersonId: "ps-lina" });
    await svc.claimPacks.recordPayment("CP-2026-013", { byPersonId: "ps-lina", amount: after?.amountDue ?? 0, reference: "VD-PAY-1", proofDocumentName: "VD-PAY-1.pdf" });
    expect((await svc.claimPacks.get("CP-2026-013"))?.status).toBe("paid");
    expect(integrityErrors(svc.debugWorld())).toEqual([]);
  });
  it("concedes the share of a disputed pack that has no proof", () => {
    const w = buildSeedWorld();
    const v = packView(w, "CP-2026-013", DEMO_DESIGN_NOW);
    if (v === null) throw new Error("seed");
    const thin = { ...v, live: { ...v.live, evidenceCoverage: 0.9 } };
    const p = packResolveProposal(thin);
    expect(p?.conceded).toBe(Math.min(25_000, Math.round(v.amount * 0.1 * 100) / 100));
    expect((p?.upheld ?? 0) + (p?.conceded ?? 0)).toBe(25_000);
  });
  it("writes an illustrative narrative from the computed figures only", () => {
    const v = packView(buildSeedWorld(), "CP-2026-011", DEMO_DESIGN_NOW);
    if (v === null) throw new Error("seed");
    expect(illustrativeNarrative(v)).toMatch(/^Spring Water Summer Stack: AED [\d,]+ claimed across .+\. Evidence covers \d+% of the posted spend\./);
  });
});
