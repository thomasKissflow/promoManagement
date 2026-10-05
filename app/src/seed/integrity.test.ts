import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS, type World } from "@/domain/types";
import { integrityErrors } from "./integrity";
import { buildSeedWorld } from "./world";

/** The errors a single edit to a fresh seed world causes. */
function errorsAfter(edit: (w: World) => void): string[] {
  const w = buildSeedWorld();
  edit(w);
  return integrityErrors(w);
}
function find<T extends { id: string }>(xs: T[], id: string): T {
  const x = xs.find((r) => r.id === id);
  if (x === undefined) throw new Error(`seed has no ${id}`);
  return x;
}

describe("seed world integrity", () => {
  it("resolves every foreign key, has unique ids, canonical dates and money that adds up", () => {
    expect(integrityErrors(buildSeedWorld())).toEqual([]);
  });
  it("catches a dangling reference", () => {
    const w = buildSeedWorld();
    w.promotionLines[0].skuId = "sku-missing";
    expect(integrityErrors(w)).toEqual([`promotion line ${w.promotionLines[0].id} points to skus/sku-missing, which does not exist`]);
  });
  it("catches any date-like string that is not canonical Dubai form", () => {
    expect(errorsAfter((w) => (find(w.promotions, "PRM-2026-0142").start = "2026-07-01"))).toEqual(["promotions/PRM-2026-0142.start is not a canonical Dubai date (2026-07-01)"]);
    expect(errorsAfter((w) => (find(w.evidence, "EV-2026-0142-al-barsha").capturedAt = "2026-07-03T06:20:00Z"))).toEqual(["evidence/EV-2026-0142-al-barsha.capturedAt is not a canonical Dubai date (2026-07-03T06:20:00Z)"]);
    expect(errorsAfter((w) => (find(w.disputes, "DSP-2026-027").thread[0].at = "2026-09-10 10:30"))).toEqual(["disputes/DSP-2026-027.thread[0].at is not a canonical Dubai date (2026-09-10 10:30)"]);
    expect(errorsAfter((w) => (find(w.evidence, "EV-2026-0142-al-barsha").capturedAt = "2026-07-03T06:20:00.000Z"))).toEqual(["evidence/EV-2026-0142-al-barsha.capturedAt is not a canonical Dubai date (2026-07-03T06:20:00.000Z)"]);
  });
  it("treats free text that merely starts with a date as prose, not a malformed date", () => {
    expect(errorsAfter((w) => (find(w.disputes, "DSP-2026-027").thread[0].body = "2026-10-01 works for the revisit"))).toEqual([]);
  });
  it("catches claim-line amounts that are negative or decide more than was claimed", () => {
    expect(errorsAfter((w) => (find(w.claimLines, "DN-PG-2291-L4").writtenOffAmount = -1))).toEqual(["claim line DN-PG-2291-L4 has a negative or missing written-off amount"]);
    expect(errorsAfter((w) => (find(w.claimLines, "DN-PG-2291-L4").acceptedAmount = 168_001))).toEqual(["claim line DN-PG-2291-L4 decides more than its claimed amount"]);
    expect(errorsAfter((w) => (find(w.claimLines, "DN-PG-2291-L4").acceptedAmount = Number.NaN))).toContain("claim line DN-PG-2291-L4 has a negative or missing accepted amount");
  });
  it("catches settlements beyond the accepted amount, but not reversed ones", () => {
    // STL-2026-0318 is a posting set reversed before posting (S3, D67): as a legacy settlement (no posting set) it settles money.
    const overpay = (w: World) => {
      const st = find(w.settlements, "STL-2026-0318");
      delete st.postingSet;
      st.allocations = [...st.allocations, { lineId: "DN-PG-2291-L1", amount: 99_400 }];
      st.amount += 99_400;
      find(w.creditNotes, st.creditNoteId).amount = st.amount;
    };
    expect(errorsAfter(overpay)).toEqual(["claim line DN-PG-2291-L1 is settled beyond its accepted amount"]);
    expect(errorsAfter((w) => (overpay(w), (find(w.settlements, "STL-2026-0318").status = "reversed")))).toEqual([]);
    // A posting set reversed before posting settles nothing, whatever its legacy status still reads (D74, T3.3).
    expect(errorsAfter((w) => {
      const st = find(w.settlements, "STL-2026-0318");
      st.allocations = [...st.allocations, { lineId: "DN-PG-2291-L1", amount: 99_400 }];
      st.amount += 99_400;
      find(w.creditNotes, st.creditNoteId).amount = st.amount;
    })).toEqual([]);
  });
  it("catches a disputed amount that open disputes do not account for", () => {
    expect(errorsAfter((w) => (find(w.claimLines, "DN-PG-2263-L1").disputedAmount = 1_000))).toEqual(["claim line DN-PG-2263-L1 has a disputed amount that does not match its open disputes"]);
    expect(errorsAfter((w) => (find(w.disputes, "DSP-2026-027").amount = 2_000))).toEqual(["claim line DN-PG-2263-L1 has a disputed amount that does not match its open disputes"]);
  });
  it("catches settlement totals, allocations on another claim and credit notes that disagree", () => {
    expect(errorsAfter((w) => (find(w.settlements, "STL-2026-0319").amount = 1))).toEqual(["settlement STL-2026-0319 does not equal the sum of its allocations", "credit note CN-2026-0419 does not match the amount of STL-2026-0319"]);
    expect(errorsAfter((w) => (find(w.settlements, "STL-2026-0319").claimId = "DF-CLM-0613"))).toContain("settlement STL-2026-0319 allocates to DF-CLM-0612-L1, which is not on DF-CLM-0613");
    expect(errorsAfter((w) => (find(w.creditNotes, "CN-2026-0419").amount = 1))).toEqual(["credit note CN-2026-0419 does not match the amount of STL-2026-0319"]);
  });
  it("catches plan spend that is not quantity × rate or not the sum of the lines", () => {
    expect(errorsAfter((w) => (find(w.promotionLines, "PRM-2026-0172-L1").plannedQty = 20_000))).toEqual(["promotion line PRM-2026-0172-L1 spend is not quantity × rate"]);
    expect(errorsAfter((w) => (find(w.promotions, "PRM-2026-0172").plannedSpend = 1))).toEqual(["promotion PRM-2026-0172 planned spend is not the sum of its lines"]);
  });
  it("catches a closed dispute whose outcome does not add up, or has none", () => {
    expect(errorsAfter((w) => (find(w.disputes, "DSP-2026-024").outcome = { recovered: 7_000, accepted: 0, writtenOff: 0 }))).toEqual(["dispute DSP-2026-024 outcome does not add up to its amount"]);
    expect(errorsAfter((w) => (find(w.disputes, "DSP-2026-024").outcome = null))).toEqual(["dispute DSP-2026-024 is closed without an outcome"]);
  });
  it("compares money in whole fils, so float noise is not an error", () => {
    expect(errorsAfter((w) => (find(w.claimLines, "DN-PG-2291-L4").acceptedAmount = 0.1 + 0.2 - 0.3))).toEqual([]);
  });
  it("fills every collection except AI conversations and the notification outbox (empty until a notice is sent)", () => {
    const w = buildSeedWorld();
    for (const k of COLLECTION_KEYS) if (k !== "aiConversations" && k !== "notificationLog") expect(w[k].length, k).toBeGreaterThan(0);
    expect(w.notificationLog).toEqual([]);
  });
  it("hands out fresh copies", () => {
    const a = buildSeedWorld();
    a.promotions[0].name = "changed";
    expect(buildSeedWorld().promotions[0].name).not.toBe("changed");
  });
});
