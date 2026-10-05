import { describe, expect, it } from "vitest";
import { caughtBeforePayment } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { draftDispute, sendDispute } from "./dispute.logic";

const MARIAM = { name: "Mariam Saleh", title: "Trade Finance Analyst" };

describe("draftDispute", () => {
  const draft = draftDispute(buildSeedWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, MARIAM);
  if (draft === null) throw new Error("nothing to dispute");

  it("disputes Act 2's 36,000 gate hold and the 22,800 duplicate, 58,800 in all, accepting the proven 132,000", () => {
    expect(draft.items.map((x) => [x.lineId, x.amount, x.accept, x.reason])).toEqual([
      ["DN-PG-2291-L4", 36_000, 132_000, "missing_evidence"],
      ["DN-PG-2291-L5", 22_800, 0, "duplicate"]
    ]);
    expect(draft.total).toBe(58_800);
    expect(draft.items[0].storeIds).toEqual(["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"]);
    expect(draft.replyBy).toBe("2026-10-04T09:00:00+04:00");
  });
  it("cites the photos, the visit log and the earlier deduction", () => {
    expect(draft.items[0].facts[0]).toBe("11 of 14 stores have a verified shelf photo inside the promotion window.");
    expect(draft.items[0].facts.slice(1).every((f) => /no photo; the planned visit on .+ was missed\.$/.test(f))).toBe(true);
    expect(draft.items[1].facts[0]).toMatch(/^Repeats PG-PO-7731: the same 3,800 cases and AED 22,800 were deducted on DN-PG-2244, received .+, and credited in posting round STL-2026-0306\.$/);
  });
  it("writes a template letter with the facts inserted, addressed to the retailer's contact, with no absolute dates", () => {
    expect(draft.letter.startsWith("Dear Faisal Qureshi,")).toBe(true);
    expect(draft.letter).toContain("We accept AED 409,400 of the AED 468,200 claimed and dispute AED 58,800:");
    expect(draft.letter).toContain("Reply within 10 days");
    // The stored letter must stay true when the world is re-dated: no dates of ours (a retailer's own line description may name a month).
    expect(draft.letter).not.toMatch(/\b20\d\d\b/);
    expect(draft.letter).not.toMatch(/visit on/);
    expect(draft.letter).not.toMatch(/please/i);
  });
  it("finds nothing to dispute on a claim that matched cleanly", () => {
    expect(draftDispute(buildSeedWorld(), "DF-CLM-0612", DEMO_DESIGN_NOW, MARIAM)).toBeNull();
  });
});

describe("sendDispute", () => {
  it("accepts the proven part, raises both disputes with the letter and sends them to the retailer", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const before = svc.debugWorld();
    const draft = draftDispute(before, "DN-PG-2291", DEMO_DESIGN_NOW, MARIAM);
    if (draft === null) throw new Error("nothing to dispute");
    const ids = await sendDispute(svc, draft, draft.items, draft.letter, { kind: "human", personId: "ps-mariam" });
    const after = svc.debugWorld();
    expect(ids).toEqual(["DSP-2026-031", "DSP-2026-032"]);
    expect(after.disputes.filter((d) => ids.includes(d.id)).map((d) => [d.amount, d.status, d.thread[0].body === draft.letter])).toEqual([
      [36_000, "with_retailer", true],
      [22_800, "with_retailer", true]
    ]);
    expect(after.claimLines.find((l) => l.id === "DN-PG-2291-L4")).toMatchObject({ acceptedAmount: 132_000, disputedAmount: 36_000 });
    expect(caughtBeforePayment(after).caught - caughtBeforePayment(before).caught).toBe(58_800);
    expect(draftDispute(after, "DN-PG-2291", DEMO_DESIGN_NOW, MARIAM)).toBeNull();
  });
});
