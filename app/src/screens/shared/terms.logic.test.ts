import { beforeAll, describe, expect, it } from "vitest";
import type { Actor, World } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { promotionStatusLabel } from "./labels";
import { ltr, partnerTermsView, proposedSlots, termsDocument, termsStep } from "./terms.logic";
import { approveThrough } from "@/services/approvals.testkit";

const RH = "PRM-2027-0007";
const rania: Actor = { kind: "human", personId: "ps-rania" };

/** Acts 6–7 through the services: the fixes, submit, funds with a note, the General Manager's approval. */
async function ramadanAtPublish(svc: DemoServices): Promise<void> {
  const lines = await svc.promotions.lines(RH);
  const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
  await svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true }, rania);
  await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
  await approveThrough(svc, RH, { funds: "Approved with the AED 40,000 reallocation from PRM-2026-0158-L12." });
}

describe("trade terms on the seed", () => {
  const w = buildSeedWorld();
  it("offers nothing to generate while Ramadan is a draft, and keeps Spring Water Multipack's draft terms to send", () => {
    expect(termsStep(w, RH)?.kind).toBe("not_ready");
    expect(termsStep(w, "PRM-2026-0161")?.kind).toBe("send");
    expect(termsStep(w, "PRM-2026-0152")).toMatchObject({ kind: "awaiting", note: "Sent 22 Sep 2026, 11:00: waiting on Faisal Qureshi at Palmgate Hypermarkets to accept and commit the slots." });
  });
  it("shows Palmgate only sent terms, never a draft: National Day Hydration to accept, then the accepted ones", () => {
    const v = partnerTermsView(w, "rp-palmgate");
    expect(v.items[0]).toMatchObject({ promotionName: "National Day Hydration", status: "sent", when: "Sent 22 Sep 2026" });
    expect(v.items.some((i) => i.terms.id === "TT-2026-0161")).toBe(false);
    expect([v.toAccept, v.selectedId]).toEqual([1, "TT-2026-0152"]);
    expect(partnerTermsView(w, "rp-dunefresh", "TT-2026-0152").selected).toBeNull();
  });
});

describe("Act 8 · trade terms for Ramadan Hydration 2027 (carry R-3)", () => {
  const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  let atPublish: World;
  beforeAll(async () => {
    await ramadanAtPublish(svc);
    atPublish = svc.debugWorld();
  });

  it("fills Palmgate's bilingual template from the locked plan: five support lines that add up to AED 610,000", () => {
    expect(termsStep(atPublish, RH)?.kind).toBe("generate");
    const doc = termsDocument(atPublish, RH);
    expect([doc?.status, doc?.reference, doc?.formCode, doc?.titleEn, doc?.titleAr]).toEqual(["not_generated", "TT-2027-0007", "PG-SPT", "Supplier promotion terms", "شروط العرض الترويجي للمورّد"]);
    expect(doc?.lines.map((l) => [l.mechanicEn, l.itemEn, l.qty, l.unitEn, l.rate, l.spend])).toEqual([
      ["Display support", "All 14 stores", 56, "store-weeks", 4_500, 252_000],
      ["Price-off", "Halden Chill Orange 1.5L", 13_200, "cases", 5, 66_000],
      ["Price-off", "Halden Chill Lemon Mint 1.5L", 16_500, "cases", 4, 66_000],
      ["Price-off", "Halden Chill Apple 1.5L", 13_200, "cases", 5, 66_000],
      ["Free goods (FOC)", "Halden Chill Mango 1L", 4_000, "free cases", 40, 160_000]
    ]);
    expect(doc?.lines.map((l) => [l.mechanicAr, l.unitAr])).toEqual([["دعم العرض", "أسبوع عرض"], ["خصم على السعر", "كرتون"], ["خصم على السعر", "كرتون"], ["خصم على السعر", "كرتون"], ["بضاعة مجانية", "كرتون مجاني"]]);
    expect(doc?.total).toBe(610_000);
    expect(doc?.total).toBe(atPublish.promotions.find((p) => p.id === RH)?.plannedSpend);
  });

  it("writes both sides from fixed template text, with Dubai dates in each language and Latin names isolated in the Arabic", () => {
    const doc = termsDocument(atPublish, RH);
    const clause = (key: string) => doc?.clauses.find((c) => c.key === key);
    expect(clause("parties")?.en.text).toBe("Supplier: Crescent Bay Distribution, for Halden Beverages. Retailer: Palmgate Hypermarkets.");
    expect(clause("parties")?.ar.text).toBe(`المورّد: ${ltr("Crescent Bay Distribution")} نيابةً عن ${ltr("Halden Beverages")}. بائع التجزئة: ${ltr("Palmgate Hypermarkets")}.`);
    expect(clause("promotion")?.en.text).toBe("Ramadan Hydration 2027 (Halden Chill) runs from 8 Feb 2027 to 9 Mar 2027 in the stores in clause 3.");
    expect(clause("promotion")?.ar.text).toContain("من 8 فبراير 2027 إلى 9 مارس 2027");
    expect(clause("stores")?.en.items).toHaveLength(14);
    expect(clause("proof")?.en.text).toBe("Palmgate claims support after the promotion window, and each claim is paid against its proof. Display support: store photos; price-off: sell-out data; free goods: the ERP invoice.");
    expect(clause("readiness")?.ar.text).toContain("خلال 3 أيام من قبول هذه الشروط");
    expect(clause("slots")?.en.text).toBe("Proposed: A gondola end in each of the 14 stores for 4 weeks from 8 Feb 2027. Palmgate commits the slots when accepting.");
    const p = atPublish.promotions.find((x) => x.id === RH);
    if (p === undefined) throw new Error(RH);
    expect(proposedSlots(p, atPublish.promotionLines.filter((l) => l.promotionId === RH)).ar).toBe("رأس جندولا في كل فرع من الفروع الـ14 لمدة 4 أسابيع اعتباراً من 8 فبراير 2027");
  });

  it("generates, sends and is accepted through the services: Palmgate sees it first, and the plan is Scheduled", async () => {
    await svc.execution.generateTerms(RH, rania);
    expect(termsStep(svc.debugWorld(), RH)).toMatchObject({ kind: "send", note: "Generated 24 Sep 2026, 09:00. Check the document, then send it to Faisal Qureshi at Palmgate Hypermarkets." });
    expect(partnerTermsView(svc.debugWorld(), "rp-palmgate").items.some((i) => i.terms.id === "TT-2027-0007")).toBe(false);
    await svc.execution.sendTerms("TT-2027-0007", rania);
    // Sending to a portal customer issues the agreement (TermsPanel): the activity moves on to the customer's acceptance.
    await svc.tradeActivities.confirm(RH, { byPersonId: "ps-rania" });
    const sent = partnerTermsView(svc.debugWorld(), "rp-palmgate");
    expect([sent.selectedId, sent.toAccept, sent.selected?.status]).toEqual(["TT-2027-0007", 2, "sent"]);
    expect(sent.selected?.clauses.find((c) => c.key === "acceptance")?.en.text).toBe("Sent on 24 Sep 2026; awaiting acceptance by Palmgate Hypermarkets.");
    expect(partnerTermsView(svc.debugWorld(), "rp-dunefresh", "TT-2027-0007").selected).toBeNull();

    await svc.execution.acceptTerms("TT-2027-0007", { byPersonId: "ps-faisal", slotsCommitted: "Gondola end in all 14 stores from 8 Feb 2027" });
    const w = svc.debugWorld();
    const doc = termsDocument(w, RH);
    expect(doc?.clauses.find((c) => c.key === "acceptance")?.en.text).toBe("Accepted by Faisal Qureshi, Claims Desk Lead, Palmgate Hypermarkets, on 24 Sep 2026. Order SO-2027-0007 recorded to the simulated ERP.");
    expect(doc?.clauses.find((c) => c.key === "slots")?.en.text).toBe("Committed by Palmgate: Gondola end in all 14 stores from 8 Feb 2027");
    expect(termsStep(w, RH)?.kind).toBe("accepted");
    const p = w.promotions.find((x) => x.id === RH);
    expect(p !== undefined && promotionStatusLabel(p)).toBe("Scheduled");
    expect(partnerTermsView(w, "rp-palmgate").items.map((i) => [i.terms.id, i.status]).slice(0, 2)).toEqual([["TT-2026-0152", "sent"], ["TT-2027-0007", "accepted"]]);
  });
});
