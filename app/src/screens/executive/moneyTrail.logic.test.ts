import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { moneyTrailHeadline, moneyTrailView, postingTrail } from "./moneyTrail.logic";

describe("moneyTrailView · Executive's Money trail on the seed", () => {
  const w = buildSeedWorld();
  const v = moneyTrailView(w);

  it("computes the five stages from committed to settled", () => {
    expect(v.stages.map((s) => s.key)).toEqual(["committed", "claimed", "validated", "caught", "settled"]);
    // story-01: the last stage is "Posted": credit notes posted (734,650 = the postings panel's posted total); the six
    // overnight sets reversed before posting (486,000) never posted (was 1,220,650 "Settled").
    expect(v.totals).toEqual({ committed: 4_770_000, claimed: 1_431_050, validated: 1_220_650, caught: 19_600, settled: 734_650 });
    expect(v.totals.settled).toBe(postingTrail(w).posted);
    expect(v.stages.at(-1)).toMatchObject({ label: "Posted", note: "Credit note posted (Simulated ERP)" });
  });

  it("writes a headline from the totals", () => {
    expect(moneyTrailHeadline(v)).toBe("AED 4.8M committed, AED 1.4M claimed back, AED 19.6K disputed or caught before payment.");
  });

  it("lists claims sorted by claimed value, largest first, with retailer, promotion and status", () => {
    expect(v.claims.length).toBeGreaterThan(0);
    expect(v.claims[0].id).toBe("DN-PG-2291");
    expect([...v.claims].sort((a, b) => b.claimed - a.claimed)).toEqual(v.claims);
    expect(v.claims.every((c) => c.claimed >= c.validated)).toBe(true);
  });
});

describe("postingTrail · postings by round (D54, D67)", () => {
  it("on the seed: 8 posted rounds (pre-rebase), the 6 overnight sets reversed before posting (486,000, nothing posted)", async () => {
    const { postingTrail } = await import("./moneyTrail.logic");
    const t = postingTrail(buildSeedWorld());
    expect(t.rounds).toHaveLength(14);
    expect(t.reversed).toBe(486_000);
    expect(t.parked).toBe(0);
    const sc = t.rounds.filter((r) => r.activityId === "PRM-2026-0142");
    expect(sc.map((r) => [r.round, r.status, r.preRebase, r.gross])).toEqual([["Round 1", "posted", true, 22_800], ["Round 2", "reversed", true, 277_400]]);
    expect(sc[0].documents.length).toBe(4);
    expect(sc[1].statusLabel).toBe("Reversed before posting");
  });

  it("after Act 3 Summer Chill has 444,200 posted over its rounds", async () => {
    const { postingTrail } = await import("./moneyTrail.logic");
    const { freshServices, toPostingApproval, arjun, SC } = await import("../shared/flows.testkit");
    const svc = freshServices();
    await toPostingApproval(svc);
    await svc.tradeActivities.approvePosting(SC, { by: arjun });
    const t = postingTrail(svc.debugWorld());
    const posted = t.rounds.filter((r) => r.activityId === SC && r.status === "posted").reduce((a, r) => a + r.gross, 0);
    expect(posted).toBe(444_200);
    expect(t.rounds.find((r) => r.activityId === SC && r.round === "Round 2 · attempt 2")?.documents.map((d) => d.label)).toEqual(["Customer credit note", "Fund draw", "Distributor share", "Margin adjustment"]);
  });
  it("story-01: Posted equals the postings panel's posted total and every envelope's settled stays within claimed, at Act 1, posting approval and the Close", async () => {
    const { envelopePosition } = await import("@/domain/engines");
    const { freshServices, toPostingApproval, toPrincipalAcceptance } = await import("../shared/flows.testkit");
    const check = (world: ReturnType<typeof buildSeedWorld>, posted: number, haldenSettled: number) => {
      expect(moneyTrailView(world).totals.settled).toBe(postingTrail(world).posted);
      expect(postingTrail(world).posted).toBe(posted);
      for (const e of world.supportEnvelopes) {
        const pos = envelopePosition(e, world);
        expect(pos.settled, e.id).toBeLessThanOrEqual(pos.claimed);
      }
      expect(envelopePosition(world.supportEnvelopes.find((e) => e.id === "env-hal-fy26h2")!, world).settled).toBe(haldenSettled);
    };
    check(buildSeedWorld(), 734_650, 289_400);
    const a = freshServices();
    await toPostingApproval(a);
    // Round 2 parked (421,400): not posted yet, but its lines are in a posting round, so the envelope counts them.
    check(a.debugWorld(), 734_650, 289_400 + 421_400);
    const b = freshServices();
    await toPrincipalAcceptance(b);
    check(b.debugWorld(), 734_650 + 421_400, 289_400 + 421_400);
  });
});
