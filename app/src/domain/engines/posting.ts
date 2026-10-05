// The posting split (design v2 §3.5): one settled activity round (or rebate accrual) → up to four documents.
//   customer credit note  G, lines carry T_i              (customer-document rule)
//   principal recovery    R = c(1 − m)B, by debit note (taxed per line when the principal-tax rule says so) or,
//                         for a Foreign principal with fund check YES, by fund draw (untaxed)   (recovery rule)
//   distributor share     (1 − c)B                         (GL account), omitted when 0
//   margin adjustment     c·m·B                            (GL account), omitted when 0
// Conservation R + (1 − c)B + c·m·B = B holds to the fils and is asserted. Co-funding and margin are percents here and
// converted to fractions once. The fund check is three-state: NA when the fund module is off or the principal has no
// fund account. A missing rule blocks posting with a configuration alert rather than guessing. Pure.
import type { ActivityClass, ConfigWorld, FundCheck, GlAccount, Id, LegalEntity, PostingClass, PostingRule, Principal, PrincipalMargin, PrincipalOrigin, RecoveryMethod } from "@/domain/types";
import { n, round, sum } from "./common";
import { settingValue } from "./settings";
import { taxLines, type TaxedLine, type TaxLineInput } from "./tax";

export type PostingConfig = Pick<ConfigWorld, "taxClasses" | "postingRules" | "glAccounts" | "principalMargins" | "policySettings">;

export interface PostingInput {
  itemId: Id;
  /** Gross (tax-inclusive) claim per line, with its resolved tax class. */
  lines: readonly TaxLineInput[];
  /** Principal co-funding, 0–100. */
  cofundingPct: number;
  activityTypeId: Id | null;
  activityClass: ActivityClass;
  postingClass: PostingClass;
  principal: Pick<Principal, "id" | "originCountry" | "fundAccount" | "taxApplicable">;
  entity: Pick<LegalEntity, "country" | "defaultTaxClass">;
  customerCountry: string;
  /** The principal's fund position, the pipeline excluding this item; null when unknown (treated as NA). */
  fund: { available: number; pipeline: number } | null;
}

export type PostingDocumentKind = "customer_credit_note" | "principal_debit_note" | "principal_fund_draw" | "distributor_share" | "margin_adjustment";

export interface PostingDocument {
  kind: PostingDocumentKind;
  counterparty: "customer" | "principal" | "distributor";
  net: number;
  tax: number;
  /** net + tax. */
  amount: number;
  documentType: string | null;
  postingKey: string | null;
  taxCode: string | null;
  account: string | null;
  ruleIds: Id[];
  lines: Array<{ lineId: Id; net: number; tax: number; ratePct: number }>;
}

export interface PostingPreview {
  itemId: Id;
  status: "ready" | "blocked";
  issues: string[];
  origin: PrincipalOrigin;
  fundCheck: FundCheck;
  method: RecoveryMethod | null;
  marginPct: number;
  marginRuleId: Id | null;
  lines: TaxedLine[];
  totals: { gross: number; base: number; tax: number; recovery: number; recoveryTax: number; distributorShare: number; marginAdjustment: number };
  /** Zero documents are omitted. */
  documents: PostingDocument[];
  explanation: string[];
}

/** Local when the principal's origin country equals the entity's country (default: the entity's country). */
export function principalOrigin(principal: Pick<Principal, "originCountry">, entity: Pick<LegalEntity, "country">): PrincipalOrigin {
  return (principal.originCountry ?? entity.country) === entity.country ? "local" : "foreign";
}

/** NA (module off, no fund account or unknown position), YES (available − pipeline ≥ R) or NO. */
export function fundCheckFor(recovery: number, principal: Pick<Principal, "fundAccount">, fund: PostingInput["fund"], moduleEnabled: boolean): FundCheck {
  if (!moduleEnabled || !principal.fundAccount || fund === null) return "na";
  return round(fund.available - fund.pipeline, 2) >= round(recovery, 2) ? "yes" : "no";
}

/** Margin % for the principal: a type row beats a class row; no row = 0%. */
export function principalMarginFor(margins: readonly PrincipalMargin[], principalId: Id, activityTypeId: Id | null, activityClass: ActivityClass): { pct: number; ruleId: Id | null } {
  const active = margins.filter((m) => m.status === "active" && m.principalId === principalId);
  const byType = activityTypeId === null ? undefined : active.find((m) => m.activityTypeId === activityTypeId);
  const byClass = active.find((m) => m.activityTypeId === null && m.activityClass === activityClass);
  const hit = byType ?? byClass;
  return hit === undefined ? { pct: 0, ruleId: null } : { pct: hit.marginPct, ruleId: hit.id };
}

const activeRules = (rules: readonly PostingRule[], kind: PostingRule["kind"]) => rules.filter((r) => r.status === "active" && r.kind === kind);

export function findRecoveryRule(rules: readonly PostingRule[], origin: PrincipalOrigin, postingClass: PostingClass, fundCheck: FundCheck): PostingRule | undefined {
  return activeRules(rules, "recovery").find((r) => r.principalOrigin === origin && r.postingClass === postingClass && r.fundCheck === fundCheck);
}

export function findPrincipalTaxRule(rules: readonly PostingRule[], entityCountry: string, origin: PrincipalOrigin, postingClass: PostingClass, fundCheck: FundCheck): PostingRule | undefined {
  return activeRules(rules, "principal_tax").find((r) => r.entityCountry === entityCountry && r.principalOrigin === origin && r.postingClass === postingClass && r.fundCheck === fundCheck);
}

export function findCustomerDocumentRule(rules: readonly PostingRule[], customerCountry: string, postingClass: PostingClass): PostingRule | undefined {
  return activeRules(rules, "customer_document").find((r) => r.customerCountry === customerCountry && r.postingClass === postingClass);
}

const glFor = (accounts: readonly GlAccount[], component: GlAccount["component"]) => accounts.find((a) => a.status === "active" && a.component === component);

/** Puts the rounding remainder (target − Σ lines) on the line with the largest amount in that field. */
function placeRemainder(lines: Array<{ net: number; tax: number }>, field: "net" | "tax", target: number): void {
  const diff = round(target - sum(lines.map((l) => l[field])), 2);
  if (diff === 0 || lines.length === 0) return;
  const largest = lines.reduce((a, b) => (Math.abs(b[field]) > Math.abs(a[field]) ? b : a));
  largest[field] = round(largest[field] + diff, 2);
}

/** The four-document split for one settled round. Never throws on configuration gaps: it blocks with issues. */
export function postingSplit(input: PostingInput, config: PostingConfig): PostingPreview {
  const issues: string[] = [];
  const explanation: string[] = [];
  if (!(input.cofundingPct >= 0 && input.cofundingPct <= 100)) issues.push(`Co-funding ${input.cofundingPct}% is outside 0–100.`);
  const margin = principalMarginFor(config.principalMargins, input.principal.id, input.activityTypeId, input.activityClass);
  if (!(margin.pct >= 0 && margin.pct <= 100)) issues.push(`Margin ${margin.pct}% is outside 0–100.`);
  const c = Math.min(Math.max(input.cofundingPct, 0), 100) / 100;
  const m = Math.min(Math.max(margin.pct, 0), 100) / 100;

  const taxed = taxLines(input.lines, config.taxClasses, input.entity, "gross");
  issues.push(...taxed.issues);
  const B = taxed.base;
  const R = round(c * (1 - m) * B, 2);
  const M = round(c * m * B, 2);
  const share = round(B - R - M, 2);
  // Conservation (§3.5): exact to the fils by construction; the share may differ from (1 − c)B by rounding only.
  if (Math.abs(R + share + M - B) > 0.005 || Math.abs(share - (1 - c) * B) > 0.011) throw new Error(`posting split for ${input.itemId} does not conserve the base`);

  const origin = principalOrigin(input.principal, input.entity);
  const fundCheck = fundCheckFor(R, input.principal, input.fund, settingValue(config.policySettings, "fund.moduleEnabled"));
  const recoveryRule = findRecoveryRule(config.postingRules, origin, input.postingClass, fundCheck);
  if (recoveryRule === undefined) issues.push(`No recovery rule for a ${origin} principal × ${input.postingClass} × fund check ${fundCheck.toUpperCase()}: posting is blocked until it is configured.`);
  const method = recoveryRule?.method ?? null;

  const custRule = findCustomerDocumentRule(config.postingRules, input.customerCountry, input.postingClass);
  if (custRule === undefined) issues.push(`No customer-document rule for ${input.customerCountry} × ${input.postingClass}: posting is blocked until it is configured.`);

  const documents: PostingDocument[] = [];
  if (taxed.gross !== 0) {
    documents.push({
      kind: "customer_credit_note", counterparty: "customer", net: B, tax: taxed.tax, amount: taxed.gross,
      documentType: custRule?.documentType ?? null, postingKey: custRule?.postingKey ?? null, taxCode: custRule?.taxCode ?? null, account: null, ruleIds: custRule === undefined ? [] : [custRule.id],
      lines: taxed.lines.map((l) => ({ lineId: l.id, net: l.base, tax: l.tax, ratePct: l.ratePct }))
    });
  }

  let recoveryTax = 0;
  if (R !== 0 && method === "fund_draw") {
    documents.push({
      kind: "principal_fund_draw", counterparty: "principal", net: R, tax: 0, amount: R, documentType: recoveryRule?.documentType ?? null, postingKey: recoveryRule?.postingKey ?? null,
      taxCode: null, account: input.principal.fundAccount ?? null, ruleIds: recoveryRule === undefined ? [] : [recoveryRule.id], lines: []
    });
    explanation.push(`Recovery ${n(R)} by fund draw from ${input.principal.fundAccount} (a ${origin} principal with funds available), untaxed.`);
  } else if (R !== 0) {
    const taxRule = findPrincipalTaxRule(config.postingRules, input.entity.country, origin, input.postingClass, fundCheck);
    if (taxRule === undefined) issues.push(`No principal-tax rule for ${input.entity.country} × ${origin} × ${input.postingClass} × fund check ${fundCheck.toUpperCase()}: posting is blocked until it is configured.`);
    const taxable = taxRule?.taxCalculated === true && input.principal.taxApplicable !== false;
    const share_i = c * (1 - m);
    const lines = taxed.lines.map((l) => ({ lineId: l.id, net: round(share_i * l.base, 2), tax: taxable ? round((share_i * l.base * l.ratePct) / 100, 2) : 0, ratePct: taxable ? l.ratePct : 0 }));
    recoveryTax = taxable ? round(sum(taxed.lines.map((l) => (share_i * l.base * l.ratePct) / 100)), 2) : 0;
    // Lines are rounded one by one and the document from the total: the fils left over go on the largest line, so the
    // lines add up to the document's net and tax exactly.
    placeRemainder(lines, "net", R);
    placeRemainder(lines, "tax", recoveryTax);
    documents.push({
      kind: "principal_debit_note", counterparty: "principal", net: R, tax: recoveryTax, amount: round(R + recoveryTax, 2), documentType: recoveryRule?.documentType ?? null,
      postingKey: recoveryRule?.postingKey ?? null, taxCode: taxRule?.taxCode ?? null, account: null, ruleIds: [recoveryRule?.id, taxRule?.id].filter((x): x is Id => x !== undefined), lines
    });
    explanation.push(`Recovery ${n(R)} by debit note${taxable ? `, taxed per line (${n(recoveryTax)})` : ", untaxed"}${method === null ? "" : ` (fund check ${fundCheck.toUpperCase()})`}.`);
  }

  for (const [kind, amount, component] of [["distributor_share", share, "distributor_share"], ["margin_adjustment", M, "margin_adjustment"]] as const) {
    if (amount === 0) continue;
    const gl = glFor(config.glAccounts, component);
    if (gl === undefined) issues.push(`No GL account for ${component.replace("_", " ")}: posting is blocked until it is configured.`);
    documents.push({
      kind, counterparty: "distributor", net: amount, tax: 0, amount, documentType: gl?.documentType ?? null, postingKey: gl?.postingKey ?? null, taxCode: gl?.taxCode ?? null,
      account: gl?.account ?? null, ruleIds: gl === undefined ? [] : [gl.id], lines: []
    });
  }

  explanation.unshift(
    `Base ${n(B)} from ${taxed.lines.length} line${taxed.lines.length === 1 ? "" : "s"} taxed at their own rates; co-funding ${round(c * 100, 2)}%, margin ${round(m * 100, 2)}%${margin.ruleId === null ? " (no margin row)" : ` (${margin.ruleId})`}.`,
    `Recovery = c × (1 − m) × base = ${n(R)}; distributor share = ${n(share)}; margin adjustment = ${n(M)}; together ${n(round(R + share + M, 2))} = base.`
  );
  return {
    itemId: input.itemId, status: issues.length === 0 ? "ready" : "blocked", issues, origin, fundCheck, method, marginPct: round(m * 100, 4), marginRuleId: margin.ruleId,
    lines: taxed.lines, totals: { gross: taxed.gross, base: B, tax: taxed.tax, recovery: R, recoveryTax, distributorShare: share, marginAdjustment: M }, documents, explanation
  };
}
