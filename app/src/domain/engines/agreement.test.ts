import { describe, expect, it } from "vitest";
import type { Agreement, AgreementTerm } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { agreementGate, bandIssues, comboKeyOf, duePeriods, expiryDue, nextAccrualDate, periodKeyOf, periodsBetween, routeAgreement, stageAfterAgreementLevel, supersededBy } from "./agreement";

const D = (d: string) => `${d}T00:00:00+04:00`;
const band = (from: number | null, to: number | null, ratePct: number | null, id = `t-${from}`): AgreementTerm => ({
  id, agreementId: "AGR-X", order: 1, title: "Loyalty rebate", elementId: "el-loyalty", elementFamily: "rebates", isSalesBased: true, calcType: "slab", slabFrom: from, slabTo: to, ratePct,
  fixedAnnualAmount: null, fundedBy: "principal", sharedPrincipalPct: null, frequency: "monthly", nextAccrualDate: null, customerScopeNote: null, remarks: null
});
const agreementOf = (patch: Partial<Agreement> = {}): Agreement => ({
  id: "AGR-X", title: "Test agreement", kind: "new", legalEntityId: "le-main", principalId: "pr-halden", accountLevel: "chain", customerAccountId: "rp-palmgate", settlementAccount: null,
  salesUnitIds: ["su-central"], routingSalesUnitId: "su-central", brandId: null, categoryId: null, start: D("2026-06-01"), end: D("2027-05-31"), rebateBase: "net_excl_excise", vatBasis: "excluding",
  comboKey: "pr-halden|le-main|rp-palmgate", supersedes: null, stageCode: "AGR.DRAFT", stageEnteredAt: null, ownerId: "ps-arjun", createdAt: D("2026-05-20"), submittedAt: null,
  levels: [{ level: 1, approverIds: [], approvedById: null, approvedAt: null }, { level: 2, approverIds: [], approvedById: null, approvedAt: null }], principalApprovalRequired: false, principalDecision: null,
  sendBackCount: 0, routingNote: [], terminated: false, terminateDate: null, superseded: false, supersededBy: null, documentRef: null, remarks: null, terms: [band(0, 1000, 1), band(1000, null, 2)], annexure: [],
  ...patch
});

describe("agreement engine (rebase Phase 5, design §2.8)", () => {
  it("accepts contiguous bands, From inclusive / To exclusive, the last with a blank To (no upper limit)", () => {
    expect(bandIssues([band(0, 1000, 1), band(1000, 5000, 2), band(5000, null, 3)])).toEqual([]);
  });
  it("refuses overlapping or gapped bands, a blank To before the last band, and a rate above 100", () => {
    expect(bandIssues([band(0, 1000, 1), band(900, null, 2)])[0]).toMatch(/overlap/);
    expect(bandIssues([band(0, 1000, 1), band(1200, null, 2)])[0]).toMatch(/gap/);
    expect(bandIssues([band(0, null, 1), band(1000, null, 2)]).join(" ")).toMatch(/only the last band may leave To blank/);
    expect(bandIssues([band(0, null, 120)])[0]).toMatch(/between 0 and 100/);
  });
  it("gates the draft: end on or after start, at least one term, a fixed term's amount, a shared term's share", () => {
    expect(agreementGate(agreementOf())).toEqual([]);
    expect(agreementGate(agreementOf({ end: D("2026-05-01") }))).toContain("The end date must be on or after the start date.");
    expect(agreementGate(agreementOf({ terms: [] }))).toContain("Add at least one term.");
    const fixed = { ...band(null, null, null, "f"), title: "Gondola", calcType: "fixed" as const, isSalesBased: false, fixedAnnualAmount: 0, fundedBy: "shared" as const };
    expect(agreementGate(agreementOf({ terms: [fixed] })).join(" ")).toMatch(/annual amount above 0.*principal's share/);
    expect(comboKeyOf(agreementOf())).toBe("pr-halden|le-main|rp-palmgate");
  });
  it("keys periods YYYY-MM, YYYY-Qn, YYYY-Hn and YYYY, and clips calendar periods to the agreement", () => {
    expect([periodKeyOf("monthly", D("2026-08-14")), periodKeyOf("quarterly", D("2026-08-14")), periodKeyOf("half_yearly", D("2026-08-14")), periodKeyOf("yearly", D("2026-08-14"))]).toEqual(["2026-08", "2026-Q3", "2026-H2", "2026"]);
    const q = periodsBetween("quarterly", D("2026-05-10"), D("2026-12-31"));
    expect(q.map((p) => [p.key, p.periodStart.slice(0, 10), p.periodEnd.slice(0, 10), p.months])).toEqual([["2026-Q2", "2026-05-10", "2026-06-30", 2], ["2026-Q3", "2026-07-01", "2026-09-30", 3], ["2026-Q4", "2026-10-01", "2026-12-31", 3]]);
  });
  it("accrues only ended periods, up to the terminate date; Next_Accrual_Date is the day after the next period to accrue", () => {
    const a = agreementOf();
    expect(duePeriods(a, a.terms[0], D("2026-09-24")).map((p) => p.key)).toEqual(["2026-06", "2026-07", "2026-08"]);
    expect(duePeriods({ ...a, terminated: true, terminateDate: D("2026-07-15") }, a.terms[0], D("2026-12-01")).map((p) => p.key)).toEqual(["2026-06", "2026-07"]);
    expect(nextAccrualDate(a, a.terms[0], new Set(["2026-06", "2026-07"]))).toBe(D("2026-09-01"));
    expect(duePeriods(a, { frequency: "on_actuals" }, D("2026-12-01"))).toEqual([]);
  });
  it("expires after the end date or the terminate date, and supersedes Active and Expired agreements with the same combo key", () => {
    expect(expiryDue(agreementOf({ stageCode: "AGR.ACTIVE" }), D("2027-05-31"))).toBe(false);
    expect(expiryDue(agreementOf({ stageCode: "AGR.ACTIVE" }), D("2027-06-01"))).toBe(true);
    expect(expiryDue(agreementOf({ stageCode: "AGR.ACTIVE", terminated: true, terminateDate: D("2026-10-31") }), D("2026-11-01"))).toBe(true);
    const others = [agreementOf({ id: "A1", stageCode: "AGR.ACTIVE" }), agreementOf({ id: "A2", stageCode: "AGR.EXPIRED" }), agreementOf({ id: "A3", stageCode: "AGR.CLOSED" }), agreementOf({ id: "A4", stageCode: "AGR.ACTIVE", comboKey: "other" })];
    expect(supersededBy(agreementOf({ id: "NEW" }), others).map((x) => x.id)).toEqual(["A1", "A2"]);
  });
  it("routes levels 1 and 2 from the stage map positions and the directory, with the principal step when the principal has workspace access", () => {
    const w = buildSeedWorld();
    const r = routeAgreement(agreementOf({ id: "AGR-NEW" }), w, D("2026-09-24"));
    expect([r.levels[0].approverIds, r.levels[1].approverIds, r.principalApprovalRequired, r.firstStage]).toEqual([["ps-nadia"], ["ps-tariq"], true, "AGR.L1"]);
    expect(stageAfterAgreementLevel({ ...agreementOf(), levels: r.levels, principalApprovalRequired: true }, 1)).toBe("AGR.L2");
    expect(stageAfterAgreementLevel({ ...agreementOf(), levels: r.levels, principalApprovalRequired: false }, 2)).toBe("AGR.ACTIVE");
  });
});
