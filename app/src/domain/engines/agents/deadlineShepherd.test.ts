import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { deadlineShepherd, readinessPosition } from "./deadlineShepherd";

const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "deadline_shepherd");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const NON_RESPONDERS = ["st-pg-jvc", "st-pg-marina", "st-pg-al-nahda", "st-pg-al-ain", "st-pg-rak"];

describe("deadlineShepherd on Autumn Crisps Display (window closes 27 Sep 18:00)", () => {
  const w = buildSeedWorld();
  it("lists the 5 non-responders on the morning tick", () => {
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-24T06:02:00+04:00", policy(w))).toMatchObject({ action: "list", outcome: "done", deadline: "2026-09-27T18:00:00+04:00", nonResponderStoreIds: NON_RESPONDERS, reasons: ["5 stores have not confirmed quantities."] });
  });
  it("reminds from T−1h (inclusive) and not a minute earlier", () => {
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T16:59:00+04:00", policy(w)).action).toBe("list");
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T17:00:00+04:00", policy(w))).toMatchObject({ action: "remind", reasons: ["The window closes within 1 hour. 5 stores have not confirmed quantities."] });
  });
  it("locks at the deadline and escalates the missing tier A store (Dubai Marina)", () => {
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T18:00:00+04:00", policy(w))).toMatchObject({ action: "lock", outcome: "escalated", escalatedTo: "trade", criticalMissingStoreIds: ["st-pg-marina"] });
  });
  it("does nothing when everyone confirmed or when switched off", () => {
    expect(deadlineShepherd("PRM-2026-0149", w, "2026-09-24T06:02:00+04:00", policy(w))).toMatchObject({ action: "none", outcome: "skipped" });
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T18:00:00+04:00", policy(w, { enabled: false })).outcome).toBe("skipped");
  });
});

describe("readinessPosition", () => {
  it("derives the 2 stores short of ERP stock and the Deira receipt 40 cases short", () => {
    const w = buildSeedWorld();
    const short = w.storeReadiness.filter((r) => r.promotionId === "PRM-2026-0153").map(readinessPosition).filter((r) => r.stockShortfall > 0);
    expect(short.map((r) => [r.storeId, r.stockShortfall])).toEqual([["st-pg-al-nahda", 180], ["st-pg-al-ain", 180]]);
    const deira = w.storeReadiness.find((r) => r.id === "RD-2026-0142-deira");
    if (deira === undefined) throw new Error("seed");
    expect(readinessPosition(deira)).toMatchObject({ confirmed: true, receiptVariance: -40, stockShortfall: 0 });
  });
});
