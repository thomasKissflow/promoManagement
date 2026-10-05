// Seed slice S3: the 14 settlements as PG Posting Sets (checklist §2.3; D54, D64, D67): eight posted pre-rebase rounds,
// the six overnight ones reversed before posting, each with its documents from the Phase 1 split.
import { describe, expect, it } from "vitest";
import type { PostingSetFields, TradeActivity } from "@/domain/types";
import { fundPosition, previewRound, roundLinesOf } from "@/domain/engines";
import { S3_REVERSAL_REASON } from "./sliceS3";
import { buildSeedWorld } from "./world";

const w = buildSeedWorld();
const ps = (id: string) => w.settlements.find((s) => s.id === id)?.postingSet as PostingSetFields;
const fils = (x: number) => Math.round(x * 100);

describe("seed slice S3: posting rounds", () => {
  it("numbers the rounds per activity: posted ones by approval date, the reversed ones as the next round's attempts", () => {
    expect(Object.fromEntries(w.settlements.map((s) => [s.id, [s.postingSet?.activityId, s.postingSet?.round, s.postingSet?.attempt, s.postingSet?.parkStatus]]))).toEqual({
      "STL-2026-0301": ["PRM-2026-0131", 1, 1, "posted"], "STL-2026-0302": ["PRM-2026-0133", 1, 1, "posted"], "STL-2026-0305": ["PRM-2026-0133", 2, 1, "posted"],
      "STL-2026-0306": ["PRM-2026-0142", 1, 1, "posted"], "STL-2026-0309": ["PRM-2026-0135", 1, 1, "posted"], "STL-2026-0311": ["PRM-2026-0137", 1, 1, "posted"],
      "STL-2026-0312": ["PRM-2026-0137", 2, 1, "posted"], "STL-2026-0314": ["PRM-2026-0145", 1, 1, "posted"],
      "STL-2026-0318": ["PRM-2026-0142", 2, 1, "reversed"], "STL-2026-0319": ["PRM-2026-0147", 1, 1, "reversed"], "STL-2026-0320": ["PRM-2026-0144", 1, 1, "reversed"],
      "STL-2026-0321": ["PRM-2026-0145", 2, 1, "reversed"], "STL-2026-0322": ["PRM-2026-0144", 1, 2, "reversed"], "STL-2026-0323": ["PRM-2026-0147", 1, 2, "reversed"]
    });
  });
  it("labels every seeded set pre-rebase; posted ones carry the CN number and simulated ERP numbers, reversed ones a reason and no numbers", () => {
    expect(w.settlements.every((s) => s.postingSet?.preRebase === true)).toBe(true);
    expect(ps("STL-2026-0306")).toMatchObject({ erpDocNumbers: "CN-2026-0406 · SIM-DN-2026-0306 · SIM-DS-2026-0306 · SIM-MA-2026-0306", idempotencyKey: "PRM-2026-0142:R1:A1:post", fundCheck: "na", recoveryMethod: "debit_note", postedById: null });
    for (const s of w.settlements.filter((x) => x.postingSet?.parkStatus === "reversed")) {
      expect(s.postingSet, s.id).toMatchObject({ reversed: true, reversalReason: S3_REVERSAL_REASON, reversedAt: "2026-09-24T06:30:00+04:00", erpDocNumbers: null, parkedAt: null, postedAt: null });
      expect(s.postingSet?.lines.every((l) => l.erpDocNo === null && l.status === "reversed"), s.id).toBe(true);
    }
  });
  it("Summer Chill: Round 1 (22,800, pre-rebase, DN-PG-2244) posted; the overnight 277,400 reversed before posting; no Round 2 set yet", () => {
    expect([ps("STL-2026-0306").totalGross, ps("STL-2026-0318").totalGross]).toEqual([22_800, 277_400]);
    expect(w.settlements.filter((s) => s.postingSet?.activityId === "PRM-2026-0142" && s.postingSet.parkStatus === "posted").map((s) => s.id)).toEqual(["STL-2026-0306"]);
    // No posting set yet for 0142 Round 2, 0144, 0145 Round 2 or 0147: created on entry to posting approval.
    expect(w.settlements.filter((s) => s.postingSet?.parkStatus === "parked")).toEqual([]);
  });
  it("ties every set to its settled lines: gross = Σ allocations; the documents are the split of those lines (fund check NA for history)", () => {
    for (const s of w.settlements) {
      const p = s.postingSet as PostingSetFields;
      const act = w.promotions.find((x) => x.id === p.activityId) as TradeActivity;
      expect(fils(p.totalGross), s.id).toBe(fils(s.allocations.reduce((a, x) => a + x.amount, 0)));
      const preview = previewRound(act, roundLinesOf(s, w.claimLines), w.promotionLines.filter((l) => l.promotionId === act.id), w, null);
      expect(p.lines.map((l) => [l.document, l.amountBase, l.taxAmount]), s.id).toEqual(preview.documents.map((d) => [d.kind, d.net, d.tax]));
    }
  });
  it("conserves every set: recovery + distributor share + margin = base; one credit note equal to the round", () => {
    for (const s of w.settlements) {
      const p = s.postingSet as PostingSetFields;
      const cn = p.lines.filter((l) => l.document === "customer_credit_note");
      expect([cn.length, fils(cn[0].amountGross)], s.id).toEqual([1, fils(p.totalGross)]);
      expect(fils(p.lines.filter((l) => l.document !== "customer_credit_note").reduce((a, l) => a + l.amountBase, 0)), s.id).toBe(fils(p.totalBase));
    }
  });
  it("posts nothing for a cancelled activity, and keeps the legacy settlement values the unrebuilt screens read (D62)", () => {
    expect(w.settlements.every((s) => w.promotions.find((p) => p.id === s.postingSet?.activityId)?.tradeActivity?.stageCode !== "ACT.CANCELLED")).toBe(true);
    expect(w.settlements.filter((s) => s.status === "approved").map((s) => s.id)).toEqual(["STL-2026-0318", "STL-2026-0319", "STL-2026-0320", "STL-2026-0321", "STL-2026-0322", "STL-2026-0323"]);
    expect(w.creditNotes.every((c) => c.status === "issued")).toBe(true);
  });
  it("has the fund position Act 3 posts with: Halden FY26 H2, 580,000 available, 353,400 in the pipeline (D73)", () => {
    const sc = w.promotions.find((p) => p.id === "PRM-2026-0142") as TradeActivity;
    expect(fundPosition(sc, w)).toMatchObject({ available: 580_000, pipeline: 353_400 });
  });
});
