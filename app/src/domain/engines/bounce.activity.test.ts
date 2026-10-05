import { describe, expect, it } from "vitest";
import type { TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { envelopeWithPlan, isTradeActivity, predictActivityBounce, predictBounce, routeActivity } from "./index";

const NOW = "2026-09-24T09:00:00+04:00";

function activity(w: World, id: string): TradeActivity {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p)) throw new Error(id);
  return p;
}
/** The Builder's routing preview for Ramadan Hydration (who will approve, before submit). */
function preview(w: World) {
  const rh = activity(w, "PRM-2027-0007");
  return routeActivity(rh, w, NOW, { trigger: "submit", utilisationPct: envelopeWithPlan(rh, w.supportEnvelopes, w).utilisationWithPreview * 100 }).result;
}
const summary = (r: ReturnType<typeof predictActivityBounce>) => r.flags.map((f) => [f.code, f.severity, f.refs[0]]);

describe("predictActivityBounce: the trade-activity checks (design v2 §4)", () => {
  it("Act 6: Ramadan Hydration bounces on the 2 stores without targets and 1 brand not under Halden; segregation of duties is clean", () => {
    const w = buildSeedWorld();
    const r = predictActivityBounce(w, "PRM-2027-0007", { routing: preview(w) });
    expect(summary(r)).toEqual([
      ["missing_field", "advisory", "partnerCommitment"],
      ["store_without_target", "blocking", "st-pg-al-ain"],
      ["store_without_target", "blocking", "st-pg-rak"],
      ["brand_not_under_principal", "blocking", "PRM-2027-0007-L1"]
    ]);
    expect(r.flags[3].message).toBe("Orchardline Crisps is not a brand of this activity's principal.");
    expect(r.storesWithoutTargets).toEqual(["st-pg-al-ain", "st-pg-rak"]);
    expect(r.willBounce).toBe(true);
  });

  it("clears once the targets are set and the line takes Halden Chill", () => {
    const w = buildSeedWorld();
    for (const l of w.promotionLines) {
      if (l.promotionId !== "PRM-2027-0007") continue;
      if (l.mechanicId === "mech-display" && l.targetQty === null) l.targetQty = 600;
      if (l.tradeLine !== undefined) l.tradeLine.brandId = l.id === "PRM-2027-0007-L1" ? "br-halden-chill" : l.tradeLine.brandId;
    }
    expect(summary(predictActivityBounce(w, "PRM-2027-0007", { routing: preview(w) }))).toEqual([["missing_field", "advisory", "partnerCommitment"]]);
  });

  it("asks for the three-party agreement only when the pre-plan checkpoint runs", () => {
    const w = buildSeedWorld();
    expect(predictBounce(w, "PRM-2027-0007").flags[0].refs).toEqual(["proposalAgreedAt"]);
    activity(w, "PRM-2027-0007").tradeActivity.principalCheckpoint = "pre_plan";
    expect(predictActivityBounce(w, "PRM-2027-0007").flags[0]).toMatchObject({ code: "missing_field", severity: "blocking", refs: ["proposalAgreedAt"] });
  });

  it("flags an early draft without its principal reference, document reference or co-funding", () => {
    const r = predictActivityBounce(buildSeedWorld(), "PRM-2026-0174");
    expect(summary(r).filter(([code]) => code !== "missing_field")).toEqual([
      ["missing_principal_reference", "blocking", "principalReference"],
      ["missing_document_reference", "blocking", "supportingDocumentRef"],
      ["cofunding_missing", "blocking", "cofundingPct"]
    ]);
  });

  it("does not ask a bulk import for a document or a retroactive item for either reference; checks co-funding stays within 0–100", () => {
    const w = buildSeedWorld();
    const ta = activity(w, "PRM-2026-0174").tradeActivity;
    ta.activityOrigin = "bulk_import";
    ta.cofundingPct = 120;
    expect(summary(predictActivityBounce(w, "PRM-2026-0174")).filter(([code]) => code !== "missing_field")).toEqual([
      ["missing_principal_reference", "blocking", "principalReference"],
      ["cofunding_missing", "blocking", "cofundingPct"]
    ]);
    ta.activityOrigin = "retroactive";
    ta.cofundingPct = 0;
    expect(summary(predictActivityBounce(w, "PRM-2026-0174")).filter(([code]) => code !== "missing_field")).toEqual([]);
  });

  it("refuses a chain-level scope without the chain's settlement account (Dunefresh has none)", () => {
    const w = buildSeedWorld();
    const ta = activity(w, "PRM-2026-0170").tradeActivity;
    expect(predictActivityBounce(w, "PRM-2026-0170").flags.filter((f) => f.code === "chain_without_settlement_account")).toEqual([]);
    ta.accountLevel = "chain";
    expect(predictActivityBounce(w, "PRM-2026-0170").flags.find((f) => f.code === "chain_without_settlement_account")).toMatchObject({ severity: "blocking", refs: ["accountLevel"] });
  });

  it("flags lines whose brand is delisted", () => {
    const w = buildSeedWorld();
    const brand = w.brands.find((b) => b.id === "br-halden-chill");
    if (brand === undefined) throw new Error("seed");
    brand.delisted = true;
    const delisted = predictActivityBounce(w, "PRM-2027-0007").flags.filter((f) => f.code === "brand_delisted");
    expect(delisted).toHaveLength(17);
    expect(delisted[0]).toMatchObject({ severity: "blocking", message: "Halden Chill is delisted and cannot go on a new line.", refs: ["PRM-2027-0007-L2"] });
  });

  it("shows a routing gap and a segregation-of-duties block from the routing preview before submit", () => {
    const w = buildSeedWorld();
    const rh = activity(w, "PRM-2027-0007");
    rh.tradeActivity.customerGroup = "food_service";
    expect(predictActivityBounce(w, rh.id, { routing: preview(w) }).flags.find((f) => f.code === "no_directory_match")).toEqual({
      code: "no_directory_match", severity: "blocking", message: "Key Account Lead for Central: no directory row matches. Submit is blocked.", refs: ["ACT.L1"]
    });
    rh.tradeActivity.customerGroup = "modern_trade";
    rh.ownerId = "ps-farah";
    expect(predictActivityBounce(w, rh.id, { routing: preview(w) }).flags.find((f) => f.code === "segregation_of_duties")).toEqual({
      code: "segregation_of_duties", severity: "blocking", message: "Key Account Lead for Central: the only candidate, Farah Mansour, is the initiator. Submit is blocked.", refs: ["ACT.L1"]
    });
  });

  it("warns when segregation of duties is off and the initiator ends up approving", () => {
    const w = buildSeedWorld();
    const sod = w.policySettings.find((s) => s.key === "routing.sod");
    if (sod === undefined) throw new Error("seed");
    sod.value = "off";
    activity(w, "PRM-2027-0007").ownerId = "ps-farah";
    expect(predictActivityBounce(w, "PRM-2027-0007", { routing: preview(w) }).flags.find((f) => f.code === "segregation_of_duties")).toEqual({
      code: "segregation_of_duties", severity: "advisory", message: "Farah Mansour is the initiator and approves at level 1 (segregation of duties is off).", refs: ["ACT.L1"]
    });
  });

  it("gives a record without trade-activity fields the legacy report unchanged", () => {
    const w = buildSeedWorld();
    for (const p of w.promotions) delete p.tradeActivity;
    expect(predictActivityBounce(w, "PRM-2027-0007")).toEqual(predictBounce(w, "PRM-2027-0007"));
  });
});
