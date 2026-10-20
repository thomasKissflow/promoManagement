// Trade agreements (rebase design v2 §2.8, Phase 5): the Draft gate (dates, at least one term, slab bands contiguous and
// non-overlapping with From inclusive and To exclusive, a blank To meaning no upper limit, rate ≤ 100), the combo key,
// routing at submit for levels 1 and 2 from the stage map positions and the directory (the routing engine with process
// "agreement"), supersede by Combo_Key on activation, and expiry at End_Date or Terminate_Date. Periods are calendar
// periods (YYYY-MM, YYYY-Qn, YYYY-Hn, YYYY) clipped to the agreement. Pure: every "now" is passed in.
import type { Agreement, AgreementLevel, AgreementTerm, Id, IsoDateTime, RebateFrequency, World } from "@/domain/types";
import { AGREEMENT_LABELS } from "@/domain/types";
import { addDays, DAY_MS } from "@/lib/time";
import { routeItem, type RoutingData, type RoutingItem, type RoutingResult } from "./routing";

// ── the gate ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The bands of one slab: the slab terms that share an element and a title. */
export function slabGroups(terms: readonly AgreementTerm[]): AgreementTerm[][] {
  const groups = new Map<string, AgreementTerm[]>();
  for (const t of terms) if (t.calcType === "slab") groups.set(`${t.elementId}|${t.title}`, [...(groups.get(`${t.elementId}|${t.title}`) ?? []), t]);
  return [...groups.values()].map((g) => [...g].sort((a, b) => (a.slabFrom ?? 0) - (b.slabFrom ?? 0)));
}

/**
 * Slab bands, per slab: From inclusive, To exclusive; each band starts where the one before ends (contiguous, no
 * overlap, no gap); only the last may leave To blank (no upper limit); 0 ≤ rate ≤ 100. One message per problem.
 */
export function bandIssues(terms: readonly AgreementTerm[]): string[] {
  const issues: string[] = [];
  for (const g of slabGroups(terms)) {
    const name = g[0]?.title ?? "Slab";
    g.forEach((t, i) => {
      const band = `${name}, band ${i + 1}`;
      if (t.slabFrom === null || !(t.slabFrom >= 0)) issues.push(`${band}: From must be a number, 0 or more.`);
      if (t.ratePct === null || !(t.ratePct >= 0 && t.ratePct <= 100)) issues.push(`${band}: the rate must be between 0 and 100%.`);
      if (t.slabTo !== null && t.slabFrom !== null && !(t.slabTo > t.slabFrom)) issues.push(`${band}: To (exclusive) must be above From.`);
      if (t.slabTo === null && i < g.length - 1) issues.push(`${band}: only the last band may leave To blank (no upper limit).`);
      const next = g[i + 1];
      if (next !== undefined && t.slabTo !== null && next.slabFrom !== null) {
        if (next.slabFrom < t.slabTo) issues.push(`${name}: bands ${i + 1} and ${i + 2} overlap (${t.slabTo} > ${next.slabFrom}).`);
        else if (next.slabFrom > t.slabTo) issues.push(`${name}: a gap between bands ${i + 1} and ${i + 2} (${t.slabTo} to ${next.slabFrom}).`);
      }
    });
  }
  return issues;
}

/** The agreement's combo key: principal + entity + customer (chain or account). */
export const comboKeyOf = (a: Pick<Agreement, "principalId" | "legalEntityId" | "customerAccountId">): string => `${a.principalId}|${a.legalEntityId}|${a.customerAccountId}`;

/** The Draft gate (§2.8 step 1): what stops a submit, in words. Empty when it may be submitted. */
export function agreementGate(a: Pick<Agreement, "start" | "end" | "terms" | "comboKey" | "title" | "principalId" | "customerAccountId" | "routingSalesUnitId">): string[] {
  const issues: string[] = [];
  if (a.title.trim() === "") issues.push("The agreement needs a title.");
  if (a.principalId === "" || a.customerAccountId === "") issues.push("Choose the principal and the customer.");
  if (a.routingSalesUnitId === "") issues.push("Choose the sales unit routing reads.");
  if (a.comboKey === "") issues.push("The combo key (principal + entity + customer) is missing.");
  if (!(Date.parse(a.end) >= Date.parse(a.start))) issues.push("The end date must be on or after the start date.");
  if (a.terms.length === 0) issues.push("Add at least one term.");
  for (const t of a.terms) {
    if (t.calcType === "fixed" && !(t.fixedAnnualAmount !== null && t.fixedAnnualAmount > 0)) issues.push(`${t.title}: a fixed term needs an annual amount above 0.`);
    if (t.calcType === "slab" && !t.isSalesBased) issues.push(`${t.title}: a slab is allowed on sales-based elements only.`);
    if (t.fundedBy === "shared" && !(t.sharedPrincipalPct !== null && t.sharedPrincipalPct > 0 && t.sharedPrincipalPct < 100)) issues.push(`${t.title}: a shared term needs the principal's share, between 0 and 100%.`);
  }
  return [...issues, ...bandIssues(a.terms)];
}

// ── routing at submit ───────────────────────────────────────────────────────────────────────────────────────────────

export type AgreementRoutingData = RoutingData & Pick<World, "retailPartners" | "principals">;

/** The routing engine's view of an agreement: process "agreement", the routing sales unit, the customer's scope. */
export function agreementRoutingItem(a: Pick<Agreement, "id" | "ownerId" | "legalEntityId" | "routingSalesUnitId" | "principalId" | "customerAccountId">, data: Pick<World, "retailPartners" | "principals">): RoutingItem {
  const partner = data.retailPartners.find((r) => r.id === a.customerAccountId);
  return {
    id: a.id, process: "agreement", initiatorId: a.ownerId,
    scope: {
      legalEntityId: a.legalEntityId, salesUnitId: a.routingSalesUnitId, principalId: a.principalId, customerGroup: partner?.customerGroup ?? null, outletClass: partner?.outletClass ?? null,
      customerChain: partner?.chainCode ?? null, customerAccountId: a.customerAccountId
    },
    activityTypeId: null, accountTier: partner?.tier ?? null, cofundingPct: 0, amount: 0, utilisationPct: null,
    principalWorkspace: data.principals.find((p) => p.id === a.principalId)?.workspaceAccess ?? true
  };
}

export interface AgreementRouting {
  levels: AgreementLevel[];
  principalApprovalRequired: boolean;
  /** The first step after Draft: the first level that runs, else the principal, else Active. */
  firstStage: "AGR.L1" | "AGR.L2" | "AGR.PRINCIPAL" | "AGR.ACTIVE";
  blocked: boolean;
  blockReasons: string[];
  /** One line per level and the principal step, in words. */
  explanation: string[];
  result: RoutingResult;
}

/**
 * Routing at submit (§2.8 step 2): levels 1 and 2 from the stage map positions (Sales Unit Head, Commercial Director)
 * through the directory for the routing sales unit; the principal step from the active preset's agreement rule (the
 * Governed preset runs it when the principal has workspace access, the Reference preset always).
 */
export function routeAgreement(a: Parameters<typeof agreementRoutingItem>[0], data: AgreementRoutingData, asOf: IsoDateTime): AgreementRouting {
  const result = routeItem(agreementRoutingItem(a, data), data, asOf);
  const levels: AgreementLevel[] = ([1, 2] as const).map((level) => {
    const lr = result.levels.find((l) => l.level === level);
    return { level, approverIds: lr?.status === "assigned" ? lr.approvers.map((x) => x.personId) : [], approvedById: null, approvedAt: null };
  });
  // The active preset's agreement rule decides (Governed: if the principal has workspace access; Reference: always).
  const principalApprovalRequired = result.principal.runs;
  const firstStage = levels[0].approverIds.length > 0 ? "AGR.L1" : levels[1].approverIds.length > 0 ? "AGR.L2" : principalApprovalRequired ? "AGR.PRINCIPAL" : "AGR.ACTIVE";
  const explanation = [
    ...result.levels.filter((l) => l.level <= 2).map((l) => l.explanation[l.explanation.length - 1] ?? `Level ${l.level}`),
    principalApprovalRequired ? "Principal approval runs (the principal has workspace access)." : "Principal approval does not run."
  ];
  return { levels, principalApprovalRequired, firstStage, blocked: result.blocked, blockReasons: result.blockReasons, explanation, result };
}

/** Where an agreement goes after an approval at a level: the next level of record, the principal, or Active. */
export function stageAfterAgreementLevel(a: Pick<Agreement, "levels" | "principalApprovalRequired">, level: 1 | 2): "AGR.L2" | "AGR.PRINCIPAL" | "AGR.ACTIVE" {
  if (level === 1 && (a.levels.find((l) => l.level === 2)?.approverIds.length ?? 0) > 0) return "AGR.L2";
  return a.principalApprovalRequired ? "AGR.PRINCIPAL" : "AGR.ACTIVE";
}

/** Who holds an agreement's current step (level approvers, the principal's contacts, the owner). */
export function agreementHolders(a: Agreement, w: Pick<World, "people" | "principals">): Id[] {
  switch (a.stageCode) {
    case "AGR.L1": return a.levels[0]?.approverIds ?? [];
    case "AGR.L2": return a.levels[1]?.approverIds ?? [];
    case "AGR.PRINCIPAL": return w.people.filter((p) => p.role === "principal" && p.orgId === a.principalId && (p.status ?? "active") === "active").map((p) => p.id);
    case "AGR.DRAFT": case "AGR.PRINCIPAL_RET": case "AGR.ACTIVE": case "AGR.EXPIRED": return [a.ownerId];
    default: return [];
  }
}

// ── supersede and expiry ────────────────────────────────────────────────────────────────────────────────────────────

/** Supersede on activation (§2.8 step 5): every other agreement with the same Combo_Key at Active or Expired closes. */
export function supersededBy(activating: Pick<Agreement, "id" | "comboKey">, all: readonly Agreement[]): Agreement[] {
  return all.filter((x) => x.id !== activating.id && x.comboKey === activating.comboKey && (x.stageCode === "AGR.ACTIVE" || x.stageCode === "AGR.EXPIRED"));
}

/** The last day the agreement runs: the terminate date when terminated, else the end date (inclusive). */
export const effectiveEnd = (a: Pick<Agreement, "end" | "terminated" | "terminateDate">): IsoDateTime => (a.terminated && a.terminateDate !== null ? a.terminateDate : a.end);

/** Expiry (§2.8 step 6): an Active agreement past its end (or terminate) date moves to Expired. */
export const expiryDue = (a: Pick<Agreement, "stageCode" | "end" | "terminated" | "terminateDate">, asOf: IsoDateTime): boolean =>
  a.stageCode === "AGR.ACTIVE" && Date.parse(asOf) >= Date.parse(effectiveEnd(a)) + DAY_MS;

// ── calendar periods ────────────────────────────────────────────────────────────────────────────────────────────────

export interface RebatePeriod {
  key: string;
  /** The calendar period: its first day, and the first day after it (exclusive). */
  calendarStart: IsoDateTime;
  calendarNext: IsoDateTime;
  /** Clipped to the agreement; periodEnd is the last day, inclusive. */
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  /** Calendar months of the period that overlap the agreement (what a fixed term accrues for). */
  months: number;
}

const MONTHS_IN: Record<Exclude<RebateFrequency, "on_actuals">, number> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };
const day = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01T00:00:00+04:00`;
/** y, m (1–12) + k months. */
const addMonths = (y: number, m: number, k: number): [number, number] => {
  const t = y * 12 + (m - 1) + k;
  return [Math.floor(t / 12), (t % 12) + 1];
};

/** The calendar period of a frequency that holds a day: YYYY-MM, YYYY-Qn, YYYY-Hn or YYYY. */
export function periodKeyOf(frequency: Exclude<RebateFrequency, "on_actuals">, iso: IsoDateTime): string {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  switch (frequency) {
    case "monthly": return `${y}-${String(m).padStart(2, "0")}`;
    case "quarterly": return `${y}-Q${Math.ceil(m / 3)}`;
    case "half_yearly": return `${y}-H${m <= 6 ? 1 : 2}`;
    case "yearly": return `${y}`;
  }
}

/** "2026-08" → "Aug 2026"; "2026-Q3" → "Q3 2026"; "2026-H2" → "H2 2026"; "2026" → "2026". */
export function periodLabel(key: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (m !== null) return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1]} ${m[1]}`;
  const q = /^(\d{4})-([QH]\d)$/.exec(key);
  return q !== null ? `${q[2]} ${q[1]}` : key;
}

/** Every calendar period of the frequency that overlaps [start, end] (end inclusive), oldest first. */
export function periodsBetween(frequency: Exclude<RebateFrequency, "on_actuals">, start: IsoDateTime, end: IsoDateTime): RebatePeriod[] {
  const span = MONTHS_IN[frequency];
  const sy = Number(start.slice(0, 4)), sm = Number(start.slice(5, 7));
  // The calendar period holding the start: months are aligned on the year (quarters on Jan, Apr, Jul, Oct).
  let [y, m] = [sy, Math.floor((sm - 1) / span) * span + 1];
  const out: RebatePeriod[] = [];
  const endMs = Date.parse(end);
  for (let guard = 0; guard < 240 && Date.parse(day(y, m)) <= endMs; guard++) {
    const [ny, nm] = addMonths(y, m, span);
    const calendarStart = day(y, m), calendarNext = day(ny, nm);
    const periodStart = Date.parse(calendarStart) < Date.parse(start) ? start : calendarStart;
    const lastDay = addDays(calendarNext, -1);
    const periodEnd = Date.parse(lastDay) > endMs ? end : lastDay;
    let months = 0;
    for (let k = 0; k < span; k++) {
      const [my, mm] = addMonths(y, m, k);
      const [ey, em] = addMonths(my, mm, 1);
      if (Date.parse(day(my, mm)) <= endMs && Date.parse(day(ey, em)) > Date.parse(start)) months += 1;
    }
    out.push({ key: periodKeyOf(frequency, calendarStart), calendarStart, calendarNext, periodStart, periodEnd, months });
    [y, m] = [ny, nm];
  }
  return out;
}

/** The term's periods that have ended by asOf (due for accrual): the calendar period is over. On actuals is never accrued. */
export function duePeriods(a: Pick<Agreement, "start" | "end" | "terminated" | "terminateDate">, t: Pick<AgreementTerm, "frequency">, asOf: IsoDateTime): RebatePeriod[] {
  if (t.frequency === "on_actuals") return [];
  return periodsBetween(t.frequency, a.start, effectiveEnd(a)).filter((p) => Date.parse(asOf) >= Date.parse(p.calendarNext));
}

/** Next_Accrual_Date: the day after the first period not yet accrued ends; null when none is left (or On actuals). */
export function nextAccrualDate(a: Pick<Agreement, "start" | "end" | "terminated" | "terminateDate">, t: Pick<AgreementTerm, "frequency">, accruedKeys: ReadonlySet<string>): IsoDateTime | null {
  if (t.frequency === "on_actuals") return null;
  return periodsBetween(t.frequency, a.start, effectiveEnd(a)).find((p) => !accruedKeys.has(p.key))?.calendarNext ?? null;
}

/** "Halden Beverages × Palmgate Hypermarkets" style header facts for screens. */
export const agreementStageLabel = (code: Agreement["stageCode"]): string => AGREEMENT_LABELS.stage[code];
