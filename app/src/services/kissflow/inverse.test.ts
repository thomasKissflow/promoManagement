import { describe, expect, it } from "vitest";
import { integrityErrors } from "@/seed/integrity";
import { inverse, type RawFlows } from "./inverse";
import type { KfRow } from "./transport";

// Sample rows in the shapes the live app returns (probed 25 Sep): references as { _id, Name, lookups }, Selects as
// list-item strings, Dates as "YYYY-MM-DD", DateTimes as UTC without milliseconds, JSON fields as text.
const r = (id: string) => ({ _id: id, Name: "from Thomas" });

function sample(): RawFlows {
  return {
    principal: [{ _id: "kPr", Principal_Name: "Halden Beverages", Principal_Code: "pr-halden", Market: "UAE", Trade_Contact_Name: "Daniel Brooks", Reporting_Expectations: "Claim pack per promotion", Is_Active: true }],
    category: [
      { _id: "kCat0", Category_Name: "Beverages", Category_Code: "cat-beverages", Sort_Order: 1 },
      { _id: "kCat1", Category_Name: "Water", Category_Code: "cat-water", Parent_Category: "Beverages", Sort_Order: 2 }
    ],
    retailPartner: [{ _id: "kRp", Retail_Partner_Name: "Dunefresh Supermarkets", Partner_Code: "rp-dunefresh", Banner_Format: "Supermarket", Account_Tier: "Tier 2", Claim_Format: "Excel Claim", Claims_Contact_Name: "Ahmed Rahimi", Retail_Group: "Dunefresh Holdings" }],
    mechanic: [{ _id: "kMe", Mechanic_Name: "Price-off", Mechanic_Code: "mech-price-off", Short_Name: "Price-off", Claim_Calc_Rule: "Units x Discount per Unit", Claim_Calc_Description: "Cases sold × discount per case (qty unit: cases; proof: sell_out)", Tolerance_Pct: 2 }],
    brand: [{ _id: "kBr", Brand_Name: "Halden Spring", Brand_Code: "br-halden-spring", Principal: r("kPr"), Category: r("kCat1") }],
    sku: [{ _id: "kSku", SKU_Name: "Spring 500ml ×12", SKU_Code: "HS-500-12", Barcode: "6290004200010", Brand: r("kBr"), Category: r("kCat1"), UOM: "Case", Units_Per_Case: 12, Unit_Cost: 9.6, List_Price: 14.4 }],
    person: [
      { _id: "kP1", Person_Name: "Omar Haddad", Persona: "Trade Marketing", Job_Title: "Trade Marketing Manager", Org_Type: "Distributor" },
      { _id: "kP2", Person_Name: "Arjun Menon", Persona: "Commercial Finance", Org_Type: "Distributor" },
      { _id: "kP3", Person_Name: "Daniel Brooks", Persona: "Principal", Org_Type: "Principal", Principal: r("kPr") },
      { _id: "kP4", Person_Name: "Ahmed Rahimi", Persona: "Retail Partner", Org_Type: "Retail Partner", Retail_Partner: r("kRp") },
      { _id: "kP5", Person_Name: "Joel Fernandes", Persona: "Field Merchandiser", Org_Type: "Distributor" }
    ],
    store: [{ _id: "kSt", Store_Name: "Dunefresh Jumeirah", Store_Code: "st-df-jumeirah", Retail_Partner: r("kRp"), City: "Dubai", Channel: "Supermarket", Store_Tier: "A", Latitude: 25.2128, Longitude: 55.2558 }],
    tradeBudget: [{ _id: "kTb", Budget_Title: "Halden Beverages FY26 trade budget", Principal: r("kPr"), Fiscal_Year: "FY26", Budget_Amount: 3600000, Budget_Notes: "Seed record tb-halden-fy26." }],
    supportEnvelope: [
      { _id: "kEnv", Envelope_Title: "Halden FY26 H2 Support", Envelope_Reference: "env-hal-fy26h2", Principal: r("kPr"), Trade_Budget: r("kTb"), Period_Start: "2026-07-01", Period_End: "2026-12-31", Envelope_Status: "Approved", Support_Rate_Pct: 6, Envelope_Cap: 1800000, Categories_Covered: "Water", Expected_Reporting: "Per Promotion", Principal_Approved_On: "2026-04-15", Brand_Codes: "br-halden-spring" },
      // GATE-13: the Requested row of a pending New Envelope request is not an envelope in the UI world
      { _id: "kEnvReq", Envelope_Title: "Halden FY27", Envelope_Reference: "env-er-2026-017", Principal: r("kPr"), Trade_Budget: r("kTb"), Envelope_Status: "Requested", Envelope_Cap: 2600000 }
    ],
    envelopeRequest: [{ _id: "kEr", Request_Title: "Halden FY27", Request_Reference: "ER-2026-017", Request_Type: "New Envelope", Support_Envelope: r("kEnvReq"), Principal_Name: "Halden Beverages", Requested_Amount: 2600000, Requested_Period_Start: "2027-01-01", Requested_Period_End: "2027-06-30", Justification: "FY27 H1 plan", Brand_Codes: "br-halden-spring", _status: "InProgress", _current_step: "Principal Approval" }],
    promotion: [
      {
        _id: "kPrm", Promotion_Title: "Spring Water Summer Stack", Promotion_Reference: "PRM-2026-0131", Principal: r("kPr"), Retail_Partner: r("kRp"), Support_Envelope: r("kEnv"), Primary_Brand: r("kBr"), Promotion_Owner: r("kP1"),
        Objective: "Grow multipack share", Success_Metric: "Incremental cases", Start_Date: "2026-07-01", End_Date: "2026-07-31", Origin: "Manual", Planned_Spend: 5000, Store_Codes: "st-df-jumeirah", Principal_Agreed_On: "2026-04-27",
        Agreed_Slots: "End-cap", Requested_Spend: 5200, _status: "InProgress", _current_step: "Funds Approval", _activity_instance_id: "kPrm-a"
      }
    ],
    promotionLine: [
      { _id: "kL1", Line_Title: "PRM-2026-0131-L1 · Price-off · Spring 500ml ×12", Line_Order: 1, Promotion: r("kPrm"), SKU: r("kSku"), Mechanic: r("kMe"), Planned_Quantity: 40000, Unit_Rate: 0.13, Planned_Spend: 5000, Target_Quantity: 4000 }
    ],
    storeVisit: [
      {
        _id: "kV", Visit_Title: "VS-2026-0131-jumeirah · Dunefresh Jumeirah", Promotion: r("kPrm"), Store: r("kSt"), Merchandiser: r("kP5"), Visit_Status: "Scheduled", Planned_Date: "2026-07-02", Scheduled_For: "2026-07-02T06:00:00Z",
        Checklist_JSON: '[{"label":"Display built","done":false},{"label":"Photo captured","done":false}]',
        Updates_JSON: '[{"at":"2026-07-02T10:05:00+04:00","byId":"ps-joel","text":"Old price tag on the end-cap","channel":"typed","issue":{"check":"price","owner":"Store manager","dueAt":"2026-07-02T18:00:00+04:00"}}]'
      }
    ],
    activityLog: [
      { _id: "kA1", Log_Title: "ACT-0001 · Created Spring Water Summer Stack", Occurred_At: "2026-04-20T05:00:00Z", Actor_Type: "Human", Actor_Name: "Omar Haddad", Action: "promotion.created", Record_Type: "Promotion", Record_Number: "PRM-2026-0131", Detail: "Created Spring Water Summer Stack" },
      { _id: "kA2", Log_Title: "ACT-0002 · Submitted", Occurred_At: "2026-05-04T05:30:00Z", Actor_Type: "Human", Actor_Name: "Omar Haddad", Action: "promotion.submitted", Record_Type: "Promotion", Record_Number: "PRM-2026-0131", Detail: "Submitted for funds approval" },
      { _id: "kA3", Log_Title: "ACT-0003 · Held", Occurred_At: "2026-05-04T06:00:00Z", Actor_Type: "Agent", Agent: "Budget Guardian", Actor_Name: "Budget Guardian", Action: "agent.done", Record_Type: "Promotion", Record_Number: "PRM-2026-0131", Detail: "Checked the envelope", Reason: "Within the envelope" }
    ]
  };
}

describe("the inverse mapping on sample Kissflow items", () => {
  const { world, ids, warnings } = inverse(sample());

  it("builds a world that passes integrity, with no warnings", () => {
    expect(warnings).toEqual([]);
    expect(integrityErrors(world)).toEqual([]);
  });

  it("maps business ids to Kissflow item ids from the business-id fields", () => {
    expect(ids.byBusinessId.promotion.get("PRM-2026-0131")).toBe("kPrm");
    expect(ids.byBusinessId.promotionLine.get("PRM-2026-0131-L1")).toBe("kL1");
    expect(ids.byItemId.get("kSt")).toEqual({ flow: "store", id: "st-df-jumeirah" });
    expect(ids.activityInstance.get("kPrm")).toBe("kPrm-a");
  });

  it("resolves references to business ids and people by name", () => {
    const p = world.promotions[0];
    expect(p).toMatchObject({ principalId: "pr-halden", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy26h2", brandId: "br-halden-spring", ownerId: "ps-omar", storeIds: ["st-df-jumeirah"], mechanicIds: ["mech-price-off"] });
    expect(world.principals[0]?.contactId).toBe("ps-daniel");
    expect(world.retailPartners[0]?.contactId).toBe("ps-ahmed");
    expect(world.people.find((x) => x.id === "ps-daniel")).toMatchObject({ orgKind: "principal", orgId: "pr-halden", role: "principal" });
    expect(world.categories.find((c) => c.id === "cat-water")?.parentId).toBe("cat-beverages");
    expect(world.skus[0]).toMatchObject({ id: "HS-500-12", code: "HS-500-12", brandId: "br-halden-spring" });
  });

  it("inverts lists, percentage points and the process step", () => {
    expect(world.retailPartners[0]).toMatchObject({ format: "supermarket", tier: "key", claimFormat: "excel_claim" });
    expect(world.mechanics[0]?.claimRule).toEqual({ formula: "units_x_unit_rate", description: "Cases sold × discount per case", qtyUnit: "cases", tolerancePct: 0.02, evidence: "sell_out" });
    expect(world.supportEnvelopes.map((e) => e.id)).toEqual(["env-hal-fy26h2"]);
    expect(world.supportEnvelopes[0]).toMatchObject({ supportRatePct: 0.06, categoryIds: ["cat-water"], brandIds: ["br-halden-spring"], approvedById: "ps-daniel", reportingCadence: "per_promotion" });
    expect(world.promotions[0]).toMatchObject({ stage: "approve", status: "pending_funds", requestedSpend: 5200 });
    expect(world.envelopeRequests[0]).toMatchObject({ status: "pending", kind: "new", principalId: "pr-halden", envelopeId: null, requestedById: "ps-arjun" });
  });

  it("reads dates and DateTimes into canonical Dubai form, and activity rows into who and when", () => {
    const p = world.promotions[0];
    expect(p).toMatchObject({ start: "2026-07-01T00:00:00+04:00", end: "2026-07-31T00:00:00+04:00", proposalAgreedAt: "2026-04-27T00:00:00+04:00", createdAt: "2026-04-20T09:00:00+04:00", submittedAt: "2026-05-04T09:30:00+04:00" });
    expect(world.activity.find((a) => a.id === "ACT-0003")).toMatchObject({ actor: { kind: "agent", agent: "budget_guardian" }, recordRef: { kind: "promotion", id: "PRM-2026-0131" }, note: "Within the envelope" });
  });

  it("parses the JSON fields (checklist, field updates) and keeps their canonical instants", () => {
    const v = world.storeVisits[0];
    expect(v?.scheduledFor).toBe("2026-07-02T10:00:00+04:00");
    expect(v?.checklist).toEqual([{ label: "Display built", done: false }, { label: "Photo captured", done: false }]);
    expect(v?.updates?.[0]).toMatchObject({ byId: "ps-joel", issue: { check: "price", dueAt: "2026-07-02T18:00:00+04:00" } });
    expect(v?.nudges).toBeUndefined();
  });

  it("recovers a rate the seeding map rounded to fils from the exact planned spend", () => {
    expect(world.promotionLines[0]).toMatchObject({ plannedQty: 40000, unitRate: 0.125, plannedSpend: 5000, targetQty: 4000 });
  });

  it("skips [TEST] rows and reports rows without a business id", () => {
    const raw = sample();
    raw.promotion = [...(raw.promotion as KfRow[]), { _id: "kT", Promotion_Reference: "[TEST self-test 09-25 10:00] promotion", _status: "Rejected" }, { _id: "kNo", Promotion_Title: "No reference" }];
    const out = inverse(raw);
    expect(out.world.promotions.map((p) => p.id)).toEqual(["PRM-2026-0131"]);
    expect(out.warnings).toEqual(["PG Promotion: item kNo has no Promotion_Reference; skipped"]);
  });

  it("states a reference it cannot resolve instead of guessing", () => {
    const raw = sample();
    raw.brand = [{ ...(raw.brand?.[0] as KfRow), Principal: r("kMissing") }];
    const out = inverse(raw);
    expect(out.warnings).toContain("PG Principal: a reference to item kMissing did not resolve (not in Kissflow, or not loaded)");
    expect(integrityErrors(out.world)).toContain("brand br-halden-spring points to principals/, which does not exist");
  });
});

describe("rows left out of the world", () => {
  it("leaves out [TEST] items, [RETIRED] rows and every row that points at one, and keeps the board's status ids", () => {
    const raw = sample();
    const promo = (raw.promotion ?? [])[0] as KfRow;
    raw.promotion = [...(raw.promotion ?? []), { ...promo, _id: "kTest", Promotion_Title: "[TEST] contract run", Promotion_Reference: "PRM-2027-0099" }];
    raw.promotionLine = [...(raw.promotionLine ?? []), { _id: "kTestL1", Line_Title: "PRM-2027-0099-L1 · Price-off · x", Promotion: r("kTest"), Mechanic: r("kMe"), Planned_Quantity: 1, Planned_Spend: 1 }, { _id: "kOld", Line_Title: "[RETIRED] PRM-2026-0131-L9 · Price-off · x", Promotion: r(promo._id), Mechanic: r("kMe"), Planned_Quantity: 1, Planned_Spend: 1 }];
    raw.activityLog = [...(raw.activityLog ?? []), { _id: "kTestA", Log_Title: "ACT-9999 · test", Occurred_At: "2026-09-24T05:00:00Z", Actor_Type: "Agent", Agent: "Budget Guardian", Action: "note.added", Record_Type: "Promotion", Record_Id: "kTest", Record_Number: "PRM-2027-0099", Detail: "test" }];
    raw.dispute = [{ _id: "PGD-0001", Dispute_Title: "DSP-2026-001 · Other · AED 1", Disputed_Amount: 1, _status_name: "Raised", _status_id: "Status_x1" }];
    const { world, ids } = inverse(raw);
    expect(world.promotions.map((p) => p.id)).not.toContain("PRM-2027-0099");
    expect(world.promotionLines.map((l) => l.id)).not.toContain("PRM-2027-0099-L1");
    expect(world.promotionLines.some((l) => l.id.includes("L9"))).toBe(false);
    expect(world.activity.map((a) => a.id)).not.toContain("ACT-9999");
    expect(ids.statusIds.get("Raised")).toBe("Status_x1");
  });
  it("leaves out legacy promotions the retire procedure ended (reject note or title, no trade-activity fields), and names their open child items (check-v2 #29–#31)", () => {
    const raw = sample();
    const promo = (raw.promotion ?? [])[0] as KfRow;
    raw.promotion = [
      { ...promo, _status: "Rejected", _current_step: null, _note: [{ Type: "reject", Note: "[RETIRED] rebase phase 2", NotifiedBy: "x" }] },
      { ...promo, _id: "kDraft", Promotion_Title: "[RETIRED] Old draft", Promotion_Reference: "PRM-2026-0177", _status: "Draft", _current_step: "Promotion Build" },
      // A legacy reject for any other reason is still a legacy promotion.
      { ...promo, _id: "kRej", Promotion_Reference: "PRM-2026-0178", _status: "Rejected", _current_step: null, _note: [{ Type: "reject", Note: "Over budget" }] }
    ];
    raw.claim = [{ _id: "kClm", Claim_Title: "Dunefresh July", Claim_Reference: "DF-CLM-0901", Promotion: r("kPrm"), Retail_Partner: r("kRp"), _status: "InProgress", _current_step: "Validation" }];
    const { world, warnings } = inverse(raw);
    expect(world.promotions.map((p) => p.id)).toEqual(["PRM-2026-0178"]);
    expect(world.promotionLines.map((l) => l.id)).toEqual([]);
    expect(world.storeVisits).toEqual([]);
    expect(world.claims.map((c) => c.id)).toEqual([]);
    expect(warnings).toContain("PG Claim DF-CLM-0901 is open on the retired legacy promotion PRM-2026-0131, which has no trade activity; it is left out of the world (close it in Kissflow)");
  });
  it("reads a legacy promotion that the phase reseed replaced as the trade activity with the same id: one promotion, and its children follow it", () => {
    const raw = sample();
    const promo = (raw.promotion ?? [])[0] as KfRow;
    raw.promotion = [
      { ...promo, _status: "Rejected", _current_step: null, _note: [{ Type: "reject", Note: "[RETIRED] rebase phase 2" }] },
      { ...promo, _id: "kNew", Stage_Code: "ACT.FUNDS", _status: "InProgress", _current_step: "Funds review", _activity_instance_id: "kNew-a" }
    ];
    raw.claim = [{ _id: "kClm", Claim_Title: "Dunefresh July", Claim_Reference: "DF-CLM-0901", Promotion: r("kPrm"), Retail_Partner: r("kRp"), _status: "InProgress", _current_step: "Validation" }];
    const { world, ids, warnings } = inverse(raw);
    expect(world.promotions.map((p) => [p.id, p.tradeActivity?.stageCode])).toEqual([["PRM-2026-0131", "ACT.FUNDS"]]);
    expect(ids.byBusinessId.promotion.get("PRM-2026-0131")).toBe("kNew");
    expect(world.promotionLines.map((l) => [l.id, l.promotionId])).toEqual([["PRM-2026-0131-L1", "PRM-2026-0131"]]);
    expect(world.storeVisits.map((v) => v.promotionId)).toEqual(["PRM-2026-0131"]);
    expect(world.claims.map((c) => [c.id, c.promotionId])).toEqual([["DF-CLM-0901", "PRM-2026-0131"]]);
    expect(warnings).toContain("PG Claim DF-CLM-0901 is open on the retired legacy promotion PRM-2026-0131; it now reads under the trade activity with the same id");
    expect(warnings.some((x) => x.includes("appears more than once"))).toBe(false);
  });
  it("reads one line where a replaced legacy draft kept its old line row and the activity has a fresh one with the same id (live 5 Oct)", () => {
    const raw = sample();
    const promo = (raw.promotion ?? [])[0] as KfRow;
    const line = (raw.promotionLine ?? [])[0] as KfRow;
    raw.promotion = [
      { ...promo, _id: "kDraft", Promotion_Title: "[RETIRED] Spring Water Summer Stack", _status: "Draft", _current_step: "Promotion Build" },
      { ...promo, _id: "kNew", Stage_Code: "ACT.REQ", _status: "Draft", _current_step: "Request", _activity_instance_id: "kNew-a" }
    ];
    raw.promotionLine = [
      { ...line, _id: "kOldL1", Promotion: r("kDraft"), Planned_Spend: 1 },
      { ...line, _id: "kNewL1", Promotion: r("kNew") }
    ];
    const { world, ids, warnings } = inverse(raw);
    expect(world.promotionLines.map((l) => [l.id, l.promotionId, l.plannedSpend])).toEqual([["PRM-2026-0131-L1", "PRM-2026-0131", line.Planned_Spend]]);
    expect(ids.byBusinessId.promotionLine.get("PRM-2026-0131-L1")).toBe("kNewL1");
    expect(warnings.some((x) => x.includes("appears more than once"))).toBe(false);
  });
  it("dates a scorecard with no activity row from its first AI output (the verdict written when the review opens), else the promotion's end", () => {
    const raw = sample();
    raw.scorecard = [
      { _id: "kSc1", Scorecard_Title: "SC-PRM-2026-0131 · Spring Water Summer Stack", Promotion: r("kPrm"), Scorecard_Scope: "Overall" },
      { _id: "kSc2", Scorecard_Title: "SC-PRM-2026-0132 · Spring Water Summer Stack", Promotion: r("kPrm"), Scorecard_Scope: "Overall" }
    ];
    raw.aiOutput = [
      { _id: "kAi1", Output_Title: "AI-RV-SC-PRM-2026-0131 · F10 Review Verdict", AI_Feature: "F10 Review Verdict", Record_Type: "Scorecard", Record_Number: "SC-PRM-2026-0131", AI_Tag: "AI + rules", Output_Text: "Verdict", Generated_At: "2026-08-03T22:30:00Z" }
    ];
    const { world } = inverse(raw);
    expect(world.scorecards.find((s) => s.id === "SC-PRM-2026-0131")?.createdAt).toBe("2026-08-04T02:30:00+04:00");
    expect(world.scorecards.find((s) => s.id === "SC-PRM-2026-0132")?.createdAt).toBe("2026-07-31T00:00:00+04:00");
  });
  it("leaves out an AI output that names a left-out dispute card, though AI outputs are read before disputes (the live kf:contract letters)", () => {
    const raw = sample();
    const promo = (raw.promotion ?? [])[0] as KfRow;
    raw.promotion = [...(raw.promotion ?? []), { ...promo, _id: "kTest", Promotion_Title: "[TEST] contract run", Promotion_Reference: "PRM-2027-0099" }];
    raw.claim = [{ _id: "kTestClm", Claim_Title: "[TEST]-CLM-1 · contract run", Claim_Reference: "[TEST]-CLM-1", Promotion: r("kTest") }];
    raw.aiOutput = [{ _id: "kAiN1", Output_Title: "AI-N-0001 · F9 Dispute Letter", AI_Feature: "F9 Dispute Letter", Record_Type: "Dispute", Record_Id: "PGD-0006", Record_Number: "DSP-2026-031", AI_Tag: "AI", Output_Text: "[TEST] letter", Generated_At: "2026-09-25T17:44:00Z" }];
    raw.dispute = [{ _id: "PGD-0006", Dispute_Title: "DSP-2026-031 · Over-claim vs Plan · AED 500", Claim: r("kTestClm"), Disputed_Amount: 500, _status_name: "Resolved", _status_id: "Status_r" }];
    const { world } = inverse(raw);
    expect(world.disputes.map((d) => d.id)).not.toContain("DSP-2026-031");
    expect(world.aiOutputs.map((o) => o.id)).not.toContain("AI-N-0001");
    expect(integrityErrors(world).filter((e) => e.includes("AI-N-0001"))).toEqual([]);
  });
});
