// The proof gate on an activity's own lines and the projection of a line-claim edit (checklist T3.4-01; D56), on 0149.
import { describe, expect, it } from "vitest";
import type { TradeActivity } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { activityProofGate, activityProofLines, projectLineClaim, projectLineClaims } from "./activityProof";
import { EMPTY_LINE_CLAIM } from "@/domain/types";

const w = buildSeedWorld();
const p = w.promotions.find((x) => x.id === "PRM-2026-0149") as TradeActivity;
const own = w.promotionLines.filter((l) => l.promotionId === p.id);

describe("activityProofGate", () => {
  it("holds 0149 before any claim: nothing claimed, no proof, no invoice no.", () => {
    const g = activityProofGate(p, w, "2026-09-24T09:00:00+04:00");
    expect(g.ok).toBe(false);
    expect(g.issues).toEqual(["No line is claimed.", "At least one proof is needed.", "At least one customer invoice no. is needed."]);
    expect(activityProofLines(p, w)).toHaveLength(own.length);
  });

  it("refuses a claim before the start date", () => {
    expect(activityProofGate(p, w, "2026-08-01T09:00:00+04:00").issues[0]).toBe("The activity has not started: a claim can be submitted from the start date.");
  });

  it("passes a display line claimed within its cap with an invoice no. and a verified store photo, as the services' submit would", () => {
    const display = own.find((l) => l.storeId !== null && w.evidence.some((e) => e.promotionId === p.id && e.storeId === l.storeId));
    if (display === undefined) throw new Error("no display line with evidence");
    const lines = projectLineClaims(w.promotionLines, [{ lineId: display.id, claimAmountGross: 5_000, customerInvoiceNo: "PG-INV-9001" }]);
    const g = activityProofGate(p, { ...w, promotionLines: lines }, "2026-09-24T09:00:00+04:00");
    const line = g.lines.find((l) => l.activityLineId === display.id);
    expect(line?.claimed).toBe(true);
    expect(g.totals.gross).toBe(5_000);
  });
});

describe("projectLineClaim", () => {
  it("splits the gross at the line's rate and sets the proof status from the reference", () => {
    const c = projectLineClaim({ ...EMPTY_LINE_CLAIM }, 5, { lineId: "x", claimAmountGross: 10_500, proofRef: "photo.jpg", customerInvoiceNo: " INV-1 " });
    expect(c).toMatchObject({ claimAmountGross: 10_500, claimBase: 10_000, claimTax: 500, proofRef: "photo.jpg", proofStatus: "submitted", customerInvoiceNo: "INV-1" });
    expect(projectLineClaim(c, 5, { lineId: "x", claimAmountGross: 0 })).toMatchObject({ claimAmountGross: null, claimBase: null, claimTax: null });
    expect(projectLineClaim({ ...EMPTY_LINE_CLAIM }, 5, { lineId: "x", claimAmountGross: 100 }).proofStatus).toBe("none");
  });
});
