// Rebate accruals and settlement (rebase design v2 §2.9, Phase 5). The Rebate Accruer (Rules) accrues every due period
// of every term of an Active (or just-expired) agreement: fixed = annual ÷ 12 × the months in the period; sales = the
// whole amount at the band rate when the period's sales fall inside [From, To), else 0 (kept for the audit trail).
// Sales come from the simulated ERP sell-in invoices of the principal × customer in the period. The key carries the year,
// so a month is never matched across years, and a second accrual with the same key is refused. One settlement per
// agreement × period; its posting split reuses the activity split (posting.ts) per accrual row with the row's co-funding
// (1 Principal, 0 Distributor, the shared fraction) and the principal's margin row, summed into one set. Pure.
import type {
  Agreement, AgreementTerm, ErpInvoice, FundedBy, Id, IsoDateTime, LegalEntity, Principal, RebateAccrual, RebatePostingSet, RebateSettlement, RetailPartner, VatBasis, World
} from "@/domain/types";
import { n, round, sum } from "./common";
import { duePeriods, periodLabel, type RebatePeriod } from "./agreement";
import { postingSplit, type PostingConfig, type PostingDocument, type PostingPreview } from "./posting";
import { postingIdempotencyKey, simulatedErpNumber } from "./postingRound";
import { lineTaxClass, taxRateFor } from "./tax";

// ── one accrual ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Co-funding of a row: 100 Principal, 0 Distributor, the principal's share when Shared. */
export const cofundingOf = (fundedBy: FundedBy, sharedPrincipalPct: number | null): number => (fundedBy === "principal" ? 100 : fundedBy === "distributor" ? 0 : (sharedPrincipalPct ?? 0));

/** Fixed: annual ÷ 12 × months. */
export const fixedAccrual = (annual: number, months: number): number => round((annual / 12) * months, 2);

/** Sales slab, whole amount at the band rate: sales in [From, To) (a blank To has no upper limit) → sales × rate, else 0. */
export function slabAccrual(sales: number, from: number | null, to: number | null, ratePct: number | null): { amount: number; inBand: boolean } {
  const inBand = sales >= (from ?? 0) && (to === null || sales < to);
  return { amount: inBand ? round((sales * (ratePct ?? 0)) / 100, 2) : 0, inBand };
}

/** Gross, base and tax of a rebate amount per the VAT basis: Excluding → the amount is the base; Including → it is the gross. */
export function vatSplit(amount: number, basis: VatBasis, ratePct: number): { gross: number; base: number; tax: number } {
  if (basis === "including") {
    const base = round(amount / (1 + ratePct / 100), 2);
    return { gross: round(amount, 2), base, tax: round(amount - base, 2) };
  }
  const tax = round((amount * ratePct) / 100, 2);
  return { gross: round(amount + tax, 2), base: round(amount, 2), tax };
}

/** `<agreement>:<term>:<period key>`: the term id keeps each slab band's row its own. */
export const accrualKeyOf = (agreementId: Id, termId: Id, periodKey: string): string => `${agreementId}:${termId}:${periodKey}`;
/** `<agreement>:<period key>`. */
export const settlementKeyOf = (agreementId: Id, periodKey: string): string => `${agreementId}:${periodKey}`;

export type SalesData = Pick<World, "erpInvoices">;

/** The period's sales of the principal to the customer (simulated ERP sell-in invoices dated inside the calendar period). Units bases count cases. */
export function salesFor(a: Pick<Agreement, "principalId" | "customerAccountId" | "rebateBase">, p: Pick<RebatePeriod, "calendarStart" | "calendarNext">, invoices: readonly ErpInvoice[]): number {
  const units = a.rebateBase === "units_incl_free" || a.rebateBase === "units_excl_free";
  // By the month the sell-in is for (D144): the seed world moves its rebate periods by calendar months, its invoice dates by days.
  const from = p.calendarStart.slice(0, 7), to = p.calendarNext.slice(0, 7);
  const hits = invoices.filter((i) => i.principalId === a.principalId && i.partnerId === a.customerAccountId && i.salesMonth >= from && i.salesMonth < to);
  return round(sum(hits.flatMap((i) => i.lines.map((l) => (units ? l.qty : l.qty * l.unitPrice)))), 2);
}

/** A sales row in words: the band the period's sales fall in, or the band they miss (kept at 0). */
export function accrualNote(sales: number, from: number | null, to: number | null, ratePct: number | null, inBand: boolean): string {
  const band = `[AED ${n(from ?? 0)}, ${to === null ? "no upper limit" : `AED ${n(to)}`})`;
  return inBand ? `Sales AED ${n(sales)} fall in ${band}: the whole amount at ${ratePct ?? 0}%.` : `Sales AED ${n(sales)} are outside ${band}: 0, kept for the audit trail.`;
}

export interface AccrualDraft extends Omit<RebateAccrual, "id" | "status" | "settlementId" | "accruedAt"> {
  termTitle: string;
}

/** The accrual row of one term for one period. */
export function accrueTerm(a: Agreement, t: AgreementTerm, p: RebatePeriod, sales: number, taxRatePct: number): AccrualDraft {
  const cofundingPct = cofundingOf(t.fundedBy, t.sharedPrincipalPct);
  let amount: number, note: string, salesAmount: number | null = null, ratePct: number | null = null;
  if (t.calcType === "fixed") {
    amount = fixedAccrual(t.fixedAnnualAmount ?? 0, p.months);
    note = `Fixed: AED ${n(t.fixedAnnualAmount ?? 0)} a year ÷ 12 × ${p.months} month${p.months === 1 ? "" : "s"}.`;
  } else {
    const r = slabAccrual(sales, t.slabFrom, t.slabTo, t.ratePct);
    amount = r.amount;
    salesAmount = sales;
    ratePct = t.ratePct;
    note = accrualNote(sales, t.slabFrom, t.slabTo, t.ratePct, r.inBand);
  }
  const v = vatSplit(amount, a.vatBasis, taxRatePct);
  return {
    agreementId: a.id, termId: t.id, termTitle: t.title, periodKey: p.key, periodStart: p.periodStart, periodEnd: p.periodEnd, accrualKey: accrualKeyOf(a.id, t.id, p.key),
    basis: t.calcType === "fixed" ? "fixed" : "sales", salesAmount, ratePct, amountGross: v.gross, amountBase: v.base, amountTax: v.tax, fundedBy: t.fundedBy, cofundingPct, note
  };
}

// ── the Rebate Accruer ──────────────────────────────────────────────────────────────────────────────────────────────

export type AccruerWorld = Pick<World, "agreements" | "rebateAccruals" | "rebateSettlements" | "erpInvoices" | "taxClasses" | "legalEntities">;

export interface AccruerSettlementPlan {
  agreementId: Id;
  periodKey: string;
  settlementKey: string;
  period: RebatePeriod;
  accruals: AccrualDraft[];
}

export interface AccruerPlan {
  /** Agreements the Accruer looked at (Active, or Expired with a period still to accrue). */
  checked: Id[];
  settlements: AccruerSettlementPlan[];
  /** Keys already on record: refused, not written again (the reference made 19 items for one agreement-month). */
  refusedKeys: string[];
  summary: string;
}

/** The entity's standard rate (the rebate credit note is taxed at the entity default class). */
export function rebateTaxRate(a: Pick<Agreement, "legalEntityId">, w: Pick<World, "taxClasses" | "legalEntities">): number {
  const entity = w.legalEntities.find((e) => e.id === a.legalEntityId);
  if (entity === undefined) return 0;
  return taxRateFor(w.taxClasses, lineTaxClass({ entity }).classCode, entity.country)?.ratePct ?? 0;
}

/** What the Accruer would write now: every due period of every term not yet accrued, grouped one settlement per agreement × period. */
export function rebateAccruerPlan(w: AccruerWorld, asOf: IsoDateTime, onlyAgreementId?: Id): AccruerPlan {
  const keys = new Set(w.rebateAccruals.filter((x) => x.status !== "void").map((x) => x.accrualKey));
  const settlementKeys = new Set(w.rebateSettlements.map((s) => s.settlementKey));
  const refusedKeys: string[] = [];
  const out = new Map<string, AccruerSettlementPlan>();
  const checked: Id[] = [];
  for (const a of w.agreements) {
    if ((a.stageCode !== "AGR.ACTIVE" && a.stageCode !== "AGR.EXPIRED") || (onlyAgreementId !== undefined && a.id !== onlyAgreementId)) continue;
    checked.push(a.id);
    const rate = rebateTaxRate(a, w);
    for (const t of a.terms) {
      for (const p of duePeriods(a, t, asOf)) {
        const key = accrualKeyOf(a.id, t.id, p.key);
        if (keys.has(key)) continue;
        const sKey = settlementKeyOf(a.id, p.key);
        if (settlementKeys.has(sKey)) {
          // A settlement for this agreement × period is already open: a late row is refused, not appended (one per period).
          refusedKeys.push(key);
          continue;
        }
        const plan = out.get(sKey) ?? { agreementId: a.id, periodKey: p.key, settlementKey: sKey, period: p, accruals: [] };
        plan.accruals.push(accrueTerm(a, t, p, t.calcType === "slab" ? salesFor(a, p, w.erpInvoices) : 0, rate));
        out.set(sKey, plan);
      }
    }
  }
  const settlements = [...out.values()].sort((x, y) => x.agreementId.localeCompare(y.agreementId) || x.period.calendarStart.localeCompare(y.period.calendarStart));
  const rows = sum(settlements.map((s) => s.accruals.length));
  const summary =
    settlements.length === 0
      ? `Nothing is due: every ended period of ${checked.length} agreement${checked.length === 1 ? "" : "s"} is accrued.`
      : `${rows} accrual${rows === 1 ? "" : "s"} for ${settlements.map((s) => `${s.agreementId} ${periodLabel(s.periodKey)}`).join(", ")}; ${settlements.length} settlement${settlements.length === 1 ? "" : "s"} opened at Finance review.`;
  return { checked, settlements, refusedKeys, summary };
}

/** Settlement totals from its rows: gross, base, tax and the principal's and distributor's shares of the base. */
export function settlementFigures(rows: ReadonlyArray<Pick<RebateAccrual, "amountGross" | "amountBase" | "amountTax" | "cofundingPct">>): Pick<RebateSettlement, "totalGross" | "totalBase" | "totalTax" | "principalShare" | "distributorShare"> {
  const totalBase = round(sum(rows.map((r) => r.amountBase)), 2);
  const principalShare = round(sum(rows.map((r) => (r.amountBase * r.cofundingPct) / 100)), 2);
  return { totalGross: round(sum(rows.map((r) => r.amountGross)), 2), totalBase, totalTax: round(sum(rows.map((r) => r.amountTax)), 2), principalShare, distributorShare: round(totalBase - principalShare, 2) };
}

// ── the posting split per row (decision 19) ─────────────────────────────────────────────────────────────────────────

export type RebateSplitData = PostingConfig & Pick<World, "principals" | "legalEntities" | "retailPartners">;

/**
 * The settlement's documents: the activity split (posting.ts) applied to each accrual row with its co-funding and the
 * principal's margin row, the rows summed per document. Zero rows add nothing. Blocked when any row is blocked.
 */
export function rebateSplit(s: Pick<RebateSettlement, "id" | "principalId" | "legalEntityId" | "customerAccountId">, rows: readonly RebateAccrual[], data: RebateSplitData): PostingPreview {
  const principal = data.principals.find((p) => p.id === s.principalId) as Principal | undefined;
  const entity = data.legalEntities.find((e) => e.id === s.legalEntityId) as LegalEntity | undefined;
  if (principal === undefined || entity === undefined) throw new Error(`rebate split for ${s.id}: principal or legal entity missing`);
  const partner = data.retailPartners.find((r) => r.id === s.customerAccountId) as RetailPartner | undefined;
  const classCode = lineTaxClass({ entity }).classCode;
  const parts = rows
    .filter((r) => r.amountGross !== 0)
    .map((r) =>
      postingSplit(
        {
          itemId: r.id, lines: [{ id: r.id, amount: r.amountGross, classCode }], cofundingPct: r.cofundingPct, activityTypeId: null, activityClass: "promotion",
          postingClass: r.basis === "sales" ? "discount" : "service", principal, entity, customerCountry: partner?.originCountry ?? entity.country, fund: null
        },
        data
      )
    );
  const docs = new Map<PostingDocument["kind"], PostingDocument>();
  for (const part of parts)
    for (const d of part.documents) {
      const have = docs.get(d.kind);
      docs.set(d.kind, have === undefined ? { ...d, lines: [...d.lines], ruleIds: [...d.ruleIds] } : {
        ...have, net: round(have.net + d.net, 2), tax: round(have.tax + d.tax, 2), amount: round(have.amount + d.amount, 2), lines: [...have.lines, ...d.lines], ruleIds: [...new Set([...have.ruleIds, ...d.ruleIds])]
      });
    }
  const order: PostingDocument["kind"][] = ["customer_credit_note", "principal_debit_note", "principal_fund_draw", "distributor_share", "margin_adjustment"];
  const documents = order.flatMap((k) => (docs.has(k) ? [docs.get(k) as PostingDocument] : []));
  const t = (f: keyof PostingPreview["totals"]) => round(sum(parts.map((p) => p.totals[f])), 2);
  const first = parts[0];
  const issues = [...new Set(parts.flatMap((p) => p.issues))];
  return {
    itemId: s.id, status: issues.length === 0 ? "ready" : "blocked", issues, origin: first?.origin ?? "local", fundCheck: "na", method: first?.method ?? null, marginPct: first?.marginPct ?? 0,
    marginRuleId: first?.marginRuleId ?? null, lines: parts.flatMap((p) => p.lines),
    totals: { gross: t("gross"), base: t("base"), tax: t("tax"), recovery: t("recovery"), recoveryTax: t("recoveryTax"), distributorShare: t("distributorShare"), marginAdjustment: t("marginAdjustment") },
    documents,
    explanation: [
      `${parts.length} non-zero accrual row${parts.length === 1 ? "" : "s"}, each split as an activity with its own co-funding (Principal 100%, Distributor 0%, Shared its share) and the principal's margin ${first?.marginPct ?? 0}%; summed per document.`,
      ...parts.flatMap((p) => p.explanation.slice(1, 2))
    ]
  };
}

/** A posting set for a rebate settlement (Source Rebate settlement, D129): the documents, the simulated ERP numbers once parked. */
export function rebatePostingSet(preview: PostingPreview, o: { setId: Id; settlement: Pick<RebateSettlement, "id" | "legalEntityId">; attempt: number; parkStatus: RebatePostingSet["parkStatus"]; parkedAt: IsoDateTime | null; postedAt: IsoDateTime | null; postedById: Id | null; customerAccount: string | null; reversal?: { reason: string; at: IsoDateTime } }): RebatePostingSet {
  const numbered = o.parkStatus === "parked" || o.parkStatus === "posted" || (o.parkStatus === "reversed" && o.parkedAt !== null);
  const lines = preview.documents.map((d, i) => ({
    id: `${o.setId}-D${i + 1}`, postingSetId: o.setId, document: d.kind, docType: d.documentType, postingKey: d.postingKey, taxCode: d.taxCode, taxCalculated: d.tax > 0,
    account: d.kind === "customer_credit_note" ? o.customerAccount : d.account, amountBase: d.net, taxAmount: d.tax, amountGross: d.amount, activityLineId: null,
    erpDocNo: numbered ? simulatedErpNumber(o.setId, d.kind, null) : null, status: o.parkStatus
  }));
  return {
    id: o.setId, source: "rebate_settlement", activityId: o.settlement.id, round: 1, attempt: o.attempt, legalEntityId: o.settlement.legalEntityId, currency: "AED",
    totalGross: preview.totals.gross, totalBase: preview.totals.base, totalTax: preview.totals.tax, recoveryMethod: preview.method, fundCheck: preview.fundCheck, parkStatus: o.parkStatus,
    erpDocNumbers: numbered ? lines.map((l) => l.erpDocNo).join(" · ") : null, preRebase: false,
    idempotencyKey: postingIdempotencyKey(o.settlement.id, 1, o.attempt, o.parkStatus === "posted" ? "post" : "park"), parkedAt: o.parkedAt, postedAt: o.postedAt, postedById: o.postedById,
    reversed: o.reversal !== undefined, reversalReason: o.reversal?.reason ?? null, reversedAt: o.reversal?.at ?? null, lines
  };
}

/** The rows of an agreement, by period key then term order (the statement and the agreement record read this). */
export function accrualsOf(a: Pick<Agreement, "id" | "terms">, rows: readonly RebateAccrual[]): RebateAccrual[] {
  const order = new Map(a.terms.map((t) => [t.id, t.order]));
  return rows.filter((r) => r.agreementId === a.id && r.status !== "void").sort((x, y) => x.periodStart.localeCompare(y.periodStart) || (order.get(x.termId) ?? 0) - (order.get(y.termId) ?? 0));
}

/** The principal's rebate statement for one agreement: per period, what was accrued, its share and where the settlement stands. */
export interface StatementPeriod {
  periodKey: string;
  label: string;
  gross: number;
  base: number;
  principalShare: number;
  settlement: Pick<RebateSettlement, "id" | "stageCode" | "erpDocNumbers" | "postedAt"> | null;
}
export function rebateStatement(a: Agreement, w: Pick<World, "rebateAccruals" | "rebateSettlements">): StatementPeriod[] {
  const rows = accrualsOf(a, w.rebateAccruals);
  const keys = [...new Set(rows.map((r) => r.periodKey))];
  return keys.map((k) => {
    const rs = rows.filter((r) => r.periodKey === k);
    const f = settlementFigures(rs);
    const s = w.rebateSettlements.find((x) => x.agreementId === a.id && x.periodKey === k) ?? null;
    return { periodKey: k, label: periodLabel(k), gross: f.totalGross, base: f.totalBase, principalShare: f.principalShare, settlement: s === null ? null : { id: s.id, stageCode: s.stageCode, erpDocNumbers: s.erpDocNumbers, postedAt: s.postedAt } };
  });
}
