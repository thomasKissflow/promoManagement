// Seed slice S5 (rebase design v2 §8.1, Phase 5; scope list 2026-10-20): the agreement element catalogue, two trade
// agreements with eight terms and their annexure rows, twelve accruals and three rebate settlements at different stages.
// Only the four Phase 5 collections are written, so no Acts 1–9 story number moves. Every figure comes from the engines:
// routing from the directory, accruals from the simulated ERP sell-in invoices, the posting split per accrual row.
//
// - AGR-HAL-PAL-001 Halden Beverages × Palmgate Hypermarkets (chain, Central), 1 Jun 2026 – 31 May 2027, Active:
//   Gondola end display (fixed AED 120,000 a year, monthly, principal-funded) and the Loyalty rebate slab on sales
//   (three bands, whole amount at the band rate, shared 60% principal). June to August accrued: 4 rows a month, 12 in all
//   (the bands the sales miss are kept at 0). Settlements: June completed (posted), July at posting approval (parked),
//   August at finance review (opened by the Rebate Accruer on the 1 September catch-up).
// - AGR-HAL-DUN-001 Halden Beverages × Dunefresh Supermarkets (chain, South), 1 Jul 2026 – 30 Jun 2027, at approval
//   level 2 (Salma Rashed approved level 1; Tariq Al Mansoori next; then the principal, who has workspace access):
//   Promotional flyer (fixed AED 48,000, monthly, distributor-funded), the Volume rebate slab (two bands, principal-
//   funded) and the New listing fee (fixed AED 30,000, yearly, shared 50%). The side trip approves it, runs the Accruer
//   (July and August fall due at once: July in band 1, August in band 2) and settles August. Both agreements are
//   Halden's, so the principal's session (Daniel Brooks) approves it and reads both on its rebate statement.
// The months named here are at the design instant. On load the world moves onto today and this period data moves by
// whole calendar months (seed/shift.ts, D144), so on any day the three accrued months are the three before this one and
// Dunefresh starts two months back: its Run now always opens the two ended months, the earlier in band 1, the later in band 2.
// Free text in this slice names no month for that reason.
import type { Agreement, AgreementAnnexure, AgreementElement, AgreementTerm, Id, IsoDateTime, RebateAccrual, RebateSettlement, World } from "@/domain/types";
import { comboKeyOf, nextAccrualDate, periodsBetween, rebatePostingSet, rebateSplit, rebateTaxRate, routeAgreement, accrueTerm, salesFor, settlementFigures, settlementKeyOf } from "@/domain/engines";
import { at } from "./constants";

export const S5_AGREEMENT_IDS = ["AGR-HAL-PAL-001", "AGR-HAL-DUN-001"] as const;

type El = [code: string, name: string, family: AgreementElement["family"], sales: boolean, slab: boolean, freq: AgreementElement["defaultFrequency"]];
const ELEMENTS: El[] = [
  ["EL-VIS-GONDOLA", "Gondola end display", "visibility", false, false, "monthly"],
  ["EL-VIS-SHELF", "Shelf space share", "visibility", false, false, "quarterly"],
  ["EL-REB-LOYALTY", "Loyalty rebate", "rebates", true, true, "monthly"],
  ["EL-REB-VOLUME", "Volume rebate", "rebates", true, true, "monthly"],
  ["EL-REB-GROWTH", "Growth incentive", "rebates", true, true, "yearly"],
  ["EL-DAT-SHARE", "Sell-out data sharing", "data", false, false, "yearly"],
  ["EL-LST-LISTING", "New listing fee", "listing", false, false, "yearly"],
  ["EL-LOG-DC", "Central warehouse delivery allowance", "logistics", true, false, "monthly"],
  ["EL-EVT-LAUNCH", "In-store launch event", "events", false, false, "on_actuals"],
  ["EL-ADV-FLYER", "Promotional flyer", "advertising", false, false, "monthly"]
];
export const agreementElements: AgreementElement[] = ELEMENTS.map(([code, name, family, isSalesBased, slabAllowed, defaultFrequency]) => ({
  id: code, code, name, family, isSalesBased, slabAllowed, defaultFrequency, status: "active"
}));
const el = (code: string): AgreementElement => {
  const e = agreementElements.find((x) => x.code === code);
  if (e === undefined) throw new Error(`slice S5: no element ${code}`);
  return e;
};

type TermRow = Pick<AgreementTerm, "title" | "calcType" | "slabFrom" | "slabTo" | "ratePct" | "fixedAnnualAmount" | "fundedBy" | "sharedPrincipalPct" | "frequency"> & { element: string; remarks?: string };
function termsOf(agreementId: Id, rows: TermRow[]): AgreementTerm[] {
  return rows.map((r, i) => {
    const e = el(r.element);
    return {
      id: `${agreementId}-T${String(i + 1).padStart(2, "0")}`, agreementId, order: i + 1, title: r.title, elementId: e.id, elementFamily: e.family, isSalesBased: e.isSalesBased, calcType: r.calcType,
      slabFrom: r.slabFrom, slabTo: r.slabTo, ratePct: r.ratePct, fixedAnnualAmount: r.fixedAnnualAmount, fundedBy: r.fundedBy, sharedPrincipalPct: r.sharedPrincipalPct, frequency: r.frequency,
      nextAccrualDate: null, customerScopeNote: null, remarks: r.remarks ?? null
    };
  });
}
const fixed = (element: string, title: string, annual: number, frequency: AgreementTerm["frequency"], fundedBy: AgreementTerm["fundedBy"], shared: number | null = null): TermRow => ({
  element, title, calcType: "fixed", slabFrom: null, slabTo: null, ratePct: null, fixedAnnualAmount: annual, fundedBy, sharedPrincipalPct: shared, frequency
});
const band = (element: string, title: string, from: number, to: number | null, ratePct: number, fundedBy: AgreementTerm["fundedBy"], shared: number | null = null): TermRow => ({
  element, title, calcType: "slab", slabFrom: from, slabTo: to, ratePct, fixedAnnualAmount: null, fundedBy, sharedPrincipalPct: shared, frequency: "monthly"
});

type AnnexRow = Omit<AgreementAnnexure, "id" | "agreementId" | "elementId"> & { term: number };
function annexureOf(agreementId: Id, terms: AgreementTerm[], rows: AnnexRow[]): AgreementAnnexure[] {
  return rows.map(({ term, ...r }, i) => {
    const t = terms[term - 1] as AgreementTerm;
    return { ...r, id: `${agreementId}-X${String(i + 1).padStart(2, "0")}`, agreementId, termId: t.id, elementId: t.elementId };
  });
}

interface Header {
  id: Id;
  title: string;
  principalId: Id;
  customerAccountId: Id;
  salesUnitId: Id;
  settlementAccount: string;
  start: IsoDateTime;
  end: IsoDateTime;
  createdAt: IsoDateTime;
  submittedAt: IsoDateTime;
}
function agreementOf(w: World, h: Header, terms: AgreementTerm[], annexure: AgreementAnnexure[]): Agreement {
  const a: Agreement = {
    id: h.id, title: h.title, kind: "new", legalEntityId: "le-main", principalId: h.principalId, accountLevel: "chain", customerAccountId: h.customerAccountId, settlementAccount: h.settlementAccount,
    salesUnitIds: [h.salesUnitId], routingSalesUnitId: h.salesUnitId, brandId: null, categoryId: null, start: h.start, end: h.end, rebateBase: "net_excl_excise", vatBasis: "excluding",
    comboKey: "", supersedes: null, stageCode: "AGR.DRAFT", stageEnteredAt: h.createdAt, ownerId: "ps-arjun", createdAt: h.createdAt, submittedAt: h.submittedAt, levels: [], principalApprovalRequired: false,
    principalDecision: null, sendBackCount: 0, routingNote: [], terminated: false, terminateDate: null, superseded: false, supersededBy: null, documentRef: null, remarks: null, terms, annexure
  };
  a.comboKey = comboKeyOf(a);
  // Routing at submit, as the service does it (the directory and the Governed preset's agreement rule).
  const r = routeAgreement(a, w, h.submittedAt);
  return { ...a, levels: r.levels, principalApprovalRequired: r.principalApprovalRequired, routingNote: r.explanation };
}

const HAL_PAL: Header = {
  id: "AGR-HAL-PAL-001", title: "Halden × Palmgate trade agreement 2026–27", principalId: "pr-halden", customerAccountId: "rp-palmgate", salesUnitId: "su-central", settlementAccount: "STA-2001",
  start: at("2026-06-01"), end: at("2027-05-31"), createdAt: at("2026-05-18", "10:30"), submittedAt: at("2026-05-19", "09:15")
};
const HAL_DUN: Header = {
  id: "AGR-HAL-DUN-001", title: "Halden × Dunefresh trade agreement 2026–27", principalId: "pr-halden", customerAccountId: "rp-dunefresh", salesUnitId: "su-south", settlementAccount: "STA-2004",
  start: at("2026-07-01"), end: at("2027-06-30"), createdAt: at("2026-09-17", "14:00"), submittedAt: at("2026-09-18", "09:40")
};

/** The accrual run of one month (the Rebate Accruer on the first catch-up of the next month). */
const ACCRUED: Array<{ periodKey: string; at: IsoDateTime }> = [
  { periodKey: "2026-06", at: at("2026-07-01", "07:05") },
  { periodKey: "2026-07", at: at("2026-08-01", "07:05") },
  { periodKey: "2026-08", at: at("2026-09-01", "07:05") }
];

/** Applies slice S5 to a world (mutates it; idempotent: a world that already holds S5 is left as it is). */
export function applySliceS5(w: World): void {
  if (w.agreements.some((a) => a.id === HAL_PAL.id)) return;
  w.agreementElements = structuredClone(agreementElements);

  // ── AGR-HAL-PAL-001, Active ──
  const halTerms = termsOf(HAL_PAL.id, [
    { ...fixed("EL-VIS-GONDOLA", "Gondola end display", 120_000, "monthly", "principal"), remarks: "Two chilled gondola ends per hypermarket" },
    band("EL-REB-LOYALTY", "Loyalty rebate", 0, 1_800_000, 0.5, "shared", 60),
    band("EL-REB-LOYALTY", "Loyalty rebate", 1_800_000, 2_400_000, 1, "shared", 60),
    band("EL-REB-LOYALTY", "Loyalty rebate", 2_400_000, null, 1.5, "shared", 60)
  ]);
  const hal = agreementOf(w, HAL_PAL, halTerms, annexureOf(HAL_PAL.id, halTerms, [
    {
      term: 1, termId: null, title: "Gondola end display · execution", guidelines: "Two gondola ends per hypermarket for the chilled juice range; planogram from the principal, refreshed each quarter.",
      fixtureDimension: "1.2 m × 2.0 m", numberOfDisplays: 28, numberOfFlyers: null, duration: "12 months", regionBranch: "All 14 Palmgate hypermarkets", supplementaryRemarks: "Photo proof in the first week of each month."
    },
    {
      term: 2, termId: null, title: "Loyalty rebate · statement", guidelines: "Monthly sell-in statement from the distributor by the 5th; bands on the month's net sales, whole amount at the band rate.",
      fixtureDimension: null, numberOfDisplays: null, numberOfFlyers: null, duration: "Monthly", regionBranch: "Central", supplementaryRemarks: null
    }
  ]));
  const halL = hal.levels.map((l, i) => ({ ...l, approvedById: l.approverIds[0] ?? null, approvedAt: [at("2026-05-20", "11:10"), at("2026-05-21", "16:30")][i] ?? null }));
  const contact = w.principals.find((p) => p.id === hal.principalId)?.contactId ?? "";
  Object.assign(hal, {
    stageCode: "AGR.ACTIVE", stageEnteredAt: at("2026-05-22", "10:05"), levels: halL,
    principalDecision: hal.principalApprovalRequired ? { outcome: "approved", reason: "Agreed as negotiated in May.", byId: contact, at: at("2026-05-22", "10:05") } : null
  } satisfies Partial<Agreement>);

  // ── AGR-HAL-DUN-001, at approval level 2 ──
  const orcTerms = termsOf(HAL_DUN.id, [
    fixed("EL-ADV-FLYER", "Promotional flyer", 48_000, "monthly", "distributor"),
    band("EL-REB-VOLUME", "Volume rebate", 0, 1_300_000, 1, "principal"),
    band("EL-REB-VOLUME", "Volume rebate", 1_300_000, null, 2, "principal"),
    fixed("EL-LST-LISTING", "New listing fee", 30_000, "yearly", "shared", 50)
  ]);
  const orc = agreementOf(w, HAL_DUN, orcTerms, annexureOf(HAL_DUN.id, orcTerms, [
    {
      term: 1, termId: null, title: "Promotional flyer · execution", guidelines: "Halden juices on the Dunefresh weekend flyer, one half page a month.", fixtureDimension: "Half page", numberOfDisplays: null,
      numberOfFlyers: 12, duration: "12 issues", regionBranch: "All 9 Dunefresh supermarkets", supplementaryRemarks: "Artwork approved by the principal two weeks before print."
    }
  ]));
  orc.levels = orc.levels.map((l) => (l.level === 1 ? { ...l, approvedById: l.approverIds[0] ?? null, approvedAt: at("2026-09-21", "12:20") } : l));
  Object.assign(orc, { stageCode: "AGR.L2", stageEnteredAt: at("2026-09-21", "12:20") } satisfies Partial<Agreement>);

  // ── Accruals and settlements on AGR-HAL-PAL-001 ──
  const rate = rebateTaxRate(hal, w);
  const accruals: RebateAccrual[] = [];
  const settlements: RebateSettlement[] = [];
  let n = 0;
  ACCRUED.forEach(({ periodKey, at: accruedAt }, i) => {
    const sid = `REB-2026-${String(i + 1).padStart(4, "0")}`;
    const rows = hal.terms.map((t): RebateAccrual => {
      const p = periodsBetween("monthly", hal.start, hal.end).find((x) => x.key === periodKey);
      if (p === undefined) throw new Error(`slice S5: no period ${periodKey}`);
      const d = accrueTerm(hal, t, p, t.calcType === "slab" ? salesFor(hal, p, w.erpInvoices) : 0, rate);
      const { termTitle: _t, ...rest } = d;
      return { ...rest, id: `ACR-2026-${String(++n).padStart(4, "0")}`, status: i === 0 ? "settled" : "in_settlement", settlementId: sid, accruedAt };
    });
    accruals.push(...rows);
    const p0 = rows[0] as RebateAccrual;
    const base: RebateSettlement = {
      id: sid, agreementId: hal.id, principalId: hal.principalId, customerAccountId: hal.customerAccountId, legalEntityId: hal.legalEntityId, periodKey, periodStart: p0.periodStart, periodEnd: p0.periodEnd,
      settlementKey: settlementKeyOf(hal.id, periodKey), accrualIds: rows.map((r) => r.id), ...settlementFigures(rows), stageCode: "REB.FIN", stageEnteredAt: accruedAt, createdAt: accruedAt,
      financeComments: null, reviewedById: null, reviewedAt: null, postingSets: [], erpDocNumbers: null, postedAt: null, remarks: null
    };
    const preview = rebateSplit(base, rows, w);
    if (i === 0) {
      // June: reviewed, parked, posted by Commercial Finance and completed when the simulated ERP references came back.
      const set = rebatePostingSet(preview, { setId: `STL-${sid}-A1`, settlement: base, attempt: 1, parkStatus: "posted", parkedAt: at("2026-07-02", "10:20"), postedAt: at("2026-07-03", "09:40"), postedById: "ps-arjun", customerAccount: hal.settlementAccount });
      settlements.push({ ...base, stageCode: "REB.DONE", stageEnteredAt: at("2026-07-03", "18:00"), financeComments: "Gondola photos on file; the loyalty band checked against the month's sell-in.", reviewedById: "ps-mariam", reviewedAt: at("2026-07-02", "10:20"), postingSets: [set], erpDocNumbers: set.erpDocNumbers, postedAt: set.postedAt });
    } else if (i === 1) {
      // July: reviewed and parked on entry to posting approval; Commercial Finance has not decided yet.
      const set = rebatePostingSet(preview, { setId: `STL-${sid}-A1`, settlement: base, attempt: 1, parkStatus: "parked", parkedAt: at("2026-08-03", "11:45"), postedAt: null, postedById: null, customerAccount: hal.settlementAccount });
      settlements.push({ ...base, stageCode: "REB.POST_APPR", stageEnteredAt: at("2026-08-03", "11:45"), financeComments: "Band 2 on the month's sell-in; gondola proof complete.", reviewedById: "ps-mariam", reviewedAt: at("2026-08-03", "11:45"), postingSets: [set] });
    } else settlements.push(base);
  });
  // Next_Accrual_Date per term: the day after the next period to accrue ends (September → 1 October).
  const keys = new Set(ACCRUED.map((x) => x.periodKey));
  hal.terms = hal.terms.map((t) => ({ ...t, nextAccrualDate: nextAccrualDate(hal, t, keys) }));

  w.agreements = [hal, orc];
  w.rebateAccruals = accruals;
  w.rebateSettlements = settlements;
}
