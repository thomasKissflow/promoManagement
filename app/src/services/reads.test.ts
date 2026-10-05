import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoStore } from "./demo/store";
import { summarize } from "./summary";
import { claimReads, executionReads, mastersReads, promotionReads } from "./reads";

const store = createDemoStore({ storage: memoryStore(), offsetMs: 0, now: () => Date.parse(DEMO_DESIGN_NOW) });

describe("demo reads", () => {
  it("filters promotions and returns copies", async () => {
    const reads = promotionReads(store);
    const pending = await reads.list({ status: ["pending_funds", "pending_authority"] });
    expect(pending.map((p) => p.id).sort()).toEqual(["PRM-2026-0157", "PRM-2026-0163", "PRM-2026-0166", "PRM-2026-0170"]);
    const sc = await reads.get("PRM-2026-0142");
    if (sc === null) throw new Error("missing");
    sc.name = "mutated";
    expect((await reads.get("PRM-2026-0142"))?.name).toBe("Summer Chill");
    expect(await reads.lines("PRM-2026-0142")).toHaveLength(17);
  });
  it("reads claims, their lines in order and today's visits", async () => {
    expect((await claimReads(store).lines({ claimId: "DN-PG-2291" })).map((l) => l.lineNo)).toEqual([1, 2, 3, 4, 5]);
    expect(await claimReads(store).matchResults({ claimId: "DN-PG-2291" })).toHaveLength(5);
    expect(await executionReads(store).visits({ merchandiserId: "ps-joel", on: "2026-09-24", status: ["scheduled"] })).toHaveLength(3);
    expect((await mastersReads(store).people({ role: "approver" })).map((p) => p.name)).toEqual([
      "Tariq Al Mansoori", "Nadia Khoury", "Farah Mansour", "Yousef Karim", "Meera Iyer", "Khalid Nasser", "Grace Mathew", "Salma Rashed", "Hamad Al Ketbi"
    ]);
  });
});

describe("masters.policy", () => {
  it("rejects its promise, rather than throwing, when no policy is configured", async () => {
    const empty = createDemoStore({ storage: memoryStore(), offsetMs: 0, now: () => Date.parse(DEMO_DESIGN_NOW) });
    empty.world().policies.length = 0;
    let pending: Promise<unknown> | undefined;
    expect(() => (pending = mastersReads(empty).policy())).not.toThrow();
    await expect(pending).rejects.toMatchObject({ code: "not_found", message: "No policy is configured." });
    await expect(mastersReads(store).policy()).resolves.toMatchObject({ id: store.world().policies[0].id });
  });
});

describe("summarize", () => {
  it("counts the design-instant world", () => {
    const s = summarize(store.world(), DEMO_DESIGN_NOW);
    expect(s).toMatchObject({
      openClaims: 3,
      claimLinesAwaitingDecision: 2,
      exceptions: 2,
      openDisputes: 3,
      disputesPastSla: 1,
      settlementsQueuedForErp: 6,
      claimPacksDraft: 1,
      termsAwaitingPartner: 2,
      readinessAwaitingPartner: 5,
      visitsToday: 3,
      envelopeRequestsPending: 1,
      agentRunsLast24h: 20,
      escalationsLast24h: 3
    });
    // By spine stage and standing, from the stage codes (D62): FUNDS ×2, L2, L2_OD at approval; REQ ×2 drafts (0174, 0007).
    expect(s.promotionsByStage.approval).toBe(4);
    expect(s.promotionsByStatus.draft).toBe(2);
    expect(s.promotionsByStatus.sent_back).toBe(2);
    expect(s.promotionsByStatus.cancelled).toBe(1);
    expect(s.counts.promotions).toBe(24);
  });
  it("scopes to one retail partner", () => {
    const s = summarize(store.world(), DEMO_DESIGN_NOW, { partnerId: "rp-palmgate" });
    expect(s).toMatchObject({ openClaims: 2, termsAwaitingPartner: 1, readinessAwaitingPartner: 5, openDisputes: 1, agentRunsLast24h: 0, claimPacksDraft: 0 });
  });
});
