import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { moneyTrailHeadline, moneyTrailView } from "./moneyTrail.logic";

describe("moneyTrailView · Executive's Money trail on the seed", () => {
  const w = buildSeedWorld();
  const v = moneyTrailView(w);

  it("computes the five stages from committed to settled", () => {
    expect(v.stages.map((s) => s.key)).toEqual(["committed", "claimed", "validated", "caught", "settled"]);
    expect(v.totals).toEqual({ committed: 4_770_000, claimed: 1_431_050, validated: 1_220_650, caught: 19_600, settled: 1_220_650 });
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
});
