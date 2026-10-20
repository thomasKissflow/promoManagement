// Agreements and rebates on screen (rebase Phase 5; design §2.8, §2.9, §5): the agreement list and record (header, terms
// with their slab bands, annexure, approvals of record, accruals and settlements), the builder's gate and routing
// preview, the approval queues (levels 1 and 2 for the level's approver, the principal's), the Rebates page (accruals
// by period, settlements by stage, what the Rebate Accruer would do now) and the principal's rebate statement. Every
// figure is the engines'; the Rebate Accruer is Rules; every ERP number is simulated and says so.
import {
  accrualsOf, agreementGate, agreementHolders, comboKeyOf, effectiveEnd, nextAccrualDate, periodLabel, rebateAccruerPlan, rebateSplit, rebateStatement, routeAgreement, settlementFigures, type StatementPeriod
} from "@/domain/engines";
import {
  AGREEMENT_LABELS, type Agreement, type AgreementElement, type ParkStatus, type AgreementStageCode, type AgreementTerm, type Id, type RebateAccrual, type RebateSettlement, type RebateStageCode, type World
} from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import type { AgreementInput, AgreementTermInput } from "@/services/contracts";
import type { Tone } from "@/ui/StatusChip";
import type { ActingAs } from "../shared/activity.logic";
import { linesDocuments, omittedDocuments, previewDocuments, type DocumentView, type RoundPreviewView } from "../shared/postingDocs.logic";

export const AGREEMENT_KEYS = [
  "agreements", "agreementElements", "rebateAccruals", "rebateSettlements", "principals", "retailPartners", "salesUnits", "legalEntities", "people", "approvalRules", "approverDirectory", "delegations",
  "stageMap", "policySettings", "erpInvoices", "taxClasses", "postingRules", "glAccounts", "principalMargins"
] as const;
export type AgreementSlice = Pick<World, (typeof AGREEMENT_KEYS)[number]>;

export const L = AGREEMENT_LABELS;
export const STAGE_TONE: Record<AgreementStageCode, Tone> = {
  "AGR.DRAFT": "neutral", "AGR.L1": "attention", "AGR.L2": "attention", "AGR.PRINCIPAL": "attention", "AGR.PRINCIPAL_RET": "critical", "AGR.ACTIVE": "proof", "AGR.EXPIRED": "neutral", "AGR.CLOSED": "neutral"
};
export const REB_TONE: Record<RebateStageCode, Tone> = { "REB.FIN": "attention", "REB.POST_APPR": "attention", "REB.ERP": "primary", "REB.DONE": "proof" };
export const REB_STAGES: readonly RebateStageCode[] = ["REB.FIN", "REB.POST_APPR", "REB.ERP", "REB.DONE"];

const nameOf = (w: Pick<World, "people">, id: Id | null | undefined): string => (id == null ? "" : (w.people.find((p) => p.id === id)?.name ?? id));
const names = (w: Pick<World, "people">, ids: readonly Id[]): string => ids.map((x) => nameOf(w, x)).join(" or ") || "nobody";
export const principalName = (w: Pick<World, "principals">, id: Id): string => w.principals.find((p) => p.id === id)?.name ?? id;
export const customerName = (w: Pick<World, "retailPartners">, id: Id): string => w.retailPartners.find((p) => p.id === id)?.name ?? id;
export const periodText = (a: Pick<Agreement, "start" | "end">): string => `${formatDate(a.start)} – ${formatDate(a.end)}`;
const elementName = (w: Pick<World, "agreementElements">, id: Id): string => w.agreementElements.find((e) => e.id === id)?.name ?? id;

// ── the list ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AgreementRow {
  id: Id;
  title: string;
  principal: string;
  customer: string;
  unit: string;
  period: string;
  stage: string;
  tone: Tone;
  terms: number;
  accrued: number;
  openSettlements: number;
  nextAccrual: string | null;
  waitingOn: string | null;
}

export function agreementRows(w: AgreementSlice): AgreementRow[] {
  return [...w.agreements]
    .sort((a, b) => a.stageCode.localeCompare(b.stageCode) || b.start.localeCompare(a.start))
    .map((a) => {
      const rows = accrualsOf(a, w.rebateAccruals);
      const next = a.terms.map((t) => nextAccrual(a, t, w)).filter((x): x is string => x !== null).sort()[0] ?? null;
      const waiting = ["AGR.L1", "AGR.L2", "AGR.PRINCIPAL", "AGR.PRINCIPAL_RET", "AGR.DRAFT"].includes(a.stageCode) ? names(w, agreementHolders(a, w)) : null;
      return {
        id: a.id, title: a.title, principal: principalName(w, a.principalId), customer: customerName(w, a.customerAccountId), unit: w.salesUnits.find((u) => u.id === a.routingSalesUnitId)?.name ?? a.routingSalesUnitId,
        period: periodText(a), stage: L.stage[a.stageCode], tone: STAGE_TONE[a.stageCode], terms: a.terms.length, accrued: rows.reduce((x, r) => x + r.amountGross, 0),
        openSettlements: w.rebateSettlements.filter((s) => s.agreementId === a.id && s.stageCode !== "REB.DONE").length, nextAccrual: a.stageCode === "AGR.ACTIVE" ? next : null, waitingOn: waiting
      };
    });
}

export function agreementStats(w: AgreementSlice): { active: number; inApproval: number; accrued: number; open: number; openValue: number; posted: number } {
  const open = w.rebateSettlements.filter((s) => s.stageCode !== "REB.DONE");
  return {
    active: w.agreements.filter((a) => a.stageCode === "AGR.ACTIVE").length,
    inApproval: w.agreements.filter((a) => ["AGR.L1", "AGR.L2", "AGR.PRINCIPAL", "AGR.PRINCIPAL_RET"].includes(a.stageCode)).length,
    accrued: w.rebateAccruals.filter((r) => r.status !== "void").reduce((x, r) => x + r.amountGross, 0),
    open: open.length, openValue: open.reduce((x, s) => x + s.totalGross, 0),
    posted: w.rebateSettlements.filter((s) => s.postedAt !== null).reduce((x, s) => x + s.totalGross, 0)
  };
}

// ── the record ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface TermGroup {
  key: string;
  title: string;
  element: string;
  family: string;
  calc: string;
  funded: string;
  frequency: string;
  /** Slab: one row per band (From inclusive, To exclusive, blank = no upper limit). */
  bands: Array<{ id: Id; from: number; to: number | null; ratePct: number }>;
  fixedAnnual: number | null;
  /** Fixed: annual ÷ 12. */
  monthly: number | null;
  nextAccrual: string | null;
  remarks: string | null;
}

/**
 * The next accrual per term, from the engine on what is accrued (the stored Next_Accrual_Date is a date the demo's
 * whole-day shift moves; the periods are calendar months).
 */
function nextAccrual(a: Agreement, t: AgreementTerm, w: Partial<Pick<World, "rebateAccruals">>): string | null {
  if (a.stageCode !== "AGR.ACTIVE" && a.stageCode !== "AGR.EXPIRED") return null;
  if (w.rebateAccruals === undefined) return t.nextAccrualDate;
  return nextAccrualDate(a, t, new Set(w.rebateAccruals.filter((r) => r.termId === t.id && r.status !== "void").map((r) => r.periodKey)));
}

export function termGroups(a: Agreement, w: Pick<World, "agreementElements"> & Partial<Pick<World, "rebateAccruals">>): TermGroup[] {
  const out = new Map<string, TermGroup>();
  for (const t of [...a.terms].sort((x, y) => x.order - y.order)) {
    const key = t.calcType === "slab" ? `${t.elementId}|${t.title}` : t.id;
    const funded = t.fundedBy === "shared" ? `Shared · principal ${t.sharedPrincipalPct ?? 0}%` : L.fundedBy[t.fundedBy];
    const g = out.get(key) ?? {
      key, title: t.title, element: elementName(w, t.elementId), family: L.family[t.elementFamily], calc: L.calcType[t.calcType], funded, frequency: L.frequency[t.frequency], bands: [],
      fixedAnnual: t.fixedAnnualAmount, monthly: t.fixedAnnualAmount === null ? null : t.fixedAnnualAmount / 12, nextAccrual: nextAccrual(a, t, w), remarks: t.remarks
    };
    if (t.calcType === "slab") g.bands.push({ id: t.id, from: t.slabFrom ?? 0, to: t.slabTo, ratePct: t.ratePct ?? 0 });
    out.set(key, g);
  }
  return [...out.values()];
}

export interface ApprovalStep {
  key: string;
  label: string;
  who: string;
  state: "done" | "current" | "waiting" | "skipped" | "disputed";
  at: string | null;
  note: string | null;
}

/** The approvals of record, in the graph's order: Draft, levels 1 and 2, the principal, Active (supersede said). */
export function approvalSteps(a: Agreement, w: AgreementSlice): ApprovalStep[] {
  const order: AgreementStageCode[] = ["AGR.DRAFT", "AGR.L1", "AGR.L2", "AGR.PRINCIPAL", "AGR.ACTIVE"];
  const at = order.indexOf(a.stageCode === "AGR.PRINCIPAL_RET" ? "AGR.PRINCIPAL" : a.stageCode === "AGR.EXPIRED" || a.stageCode === "AGR.CLOSED" ? "AGR.ACTIVE" : a.stageCode);
  const state = (i: number): ApprovalStep["state"] => (i < at ? "done" : i === at ? (a.stageCode === "AGR.ACTIVE" || a.stageCode === "AGR.EXPIRED" || a.stageCode === "AGR.CLOSED" ? "done" : "current") : "waiting");
  const l1 = a.levels[0], l2 = a.levels[1];
  const lvl = (n: 1 | 2, slot: typeof l1, i: number): ApprovalStep => ({
    key: `L${n}`, label: `Level ${n} · ${n === 1 ? "Sales Unit Head" : "Commercial Director"}`, who: slot === undefined || slot.approverIds.length === 0 ? "No approver (skipped)" : names(w, slot.approverIds),
    state: slot === undefined || slot.approverIds.length === 0 ? "skipped" : slot.approvedAt !== null ? "done" : state(i), at: slot?.approvedAt ?? null,
    note: slot?.approvedById != null ? `Approved by ${nameOf(w, slot.approvedById)}` : null
  });
  const pd = a.principalDecision;
  const principal: ApprovalStep = {
    key: "P", label: "Principal approval", who: a.principalApprovalRequired ? `${principalName(w, a.principalId)}${pd !== null ? ` (${nameOf(w, pd.byId)})` : ""}` : "Does not run",
    state: !a.principalApprovalRequired ? "skipped" : a.stageCode === "AGR.PRINCIPAL_RET" ? "disputed" : pd?.outcome === "approved" && at > 3 ? "done" : state(3),
    at: pd?.at ?? null, note: pd === null ? null : pd.outcome === "disputed" ? `Disputed: ${pd.reason ?? ""}` : pd.reason
  };
  const superseded = w.agreements.filter((x) => x.supersededBy === a.id).map((x) => x.id);
  return [
    { key: "D", label: "Draft", who: nameOf(w, a.ownerId), state: "done", at: a.submittedAt ?? a.createdAt, note: a.sendBackCount > 0 ? `Sent back ${a.sendBackCount} time${a.sendBackCount === 1 ? "" : "s"}` : a.submittedAt !== null ? "Submitted: routing filled levels 1 and 2" : "Not submitted yet" },
    lvl(1, l1, 1), lvl(2, l2, 2), principal,
    {
      key: "A", label: a.stageCode === "AGR.CLOSED" ? "Closed" : a.stageCode === "AGR.EXPIRED" ? "Expired" : "Active", who: "Commercial Finance",
      state: at >= 4 ? "done" : "waiting", at: at >= 4 ? a.stageEnteredAt : null,
      note: a.superseded ? `Superseded by ${a.supersededBy ?? ""}` : superseded.length > 0 ? `Supersedes ${superseded.join(", ")}` : a.terminated && a.terminateDate !== null ? `Terminated from ${formatDate(a.terminateDate)}` : null
    }
  ];
}

export interface PeriodRow {
  periodKey: string;
  label: string;
  cells: Array<{ termId: Id; amount: number; inBand: boolean; note: string }>;
  gross: number;
  base: number;
  principalShare: number;
  settlement: Pick<RebateSettlement, "id" | "stageCode"> | null;
}

/** Accruals by period × term (zero rows kept and shown as such). */
export function periodRows(a: Agreement, w: Pick<World, "rebateAccruals" | "rebateSettlements">): PeriodRow[] {
  const rows = accrualsOf(a, w.rebateAccruals);
  const keys = [...new Set(rows.map((r) => r.periodKey))];
  return keys.map((k) => {
    const rs = rows.filter((r) => r.periodKey === k);
    const f = settlementFigures(rs);
    const s = w.rebateSettlements.find((x) => x.agreementId === a.id && x.periodKey === k);
    return {
      periodKey: k, label: periodLabel(k), cells: rs.map((r) => ({ termId: r.termId, amount: r.amountGross, inBand: r.amountGross !== 0, note: r.note })), gross: f.totalGross, base: f.totalBase,
      principalShare: f.principalShare, settlement: s === undefined ? null : { id: s.id, stageCode: s.stageCode }
    };
  });
}

export interface AgreementView {
  a: Agreement;
  principal: string;
  customer: string;
  entity: string;
  unit: string;
  units: string;
  facts: Array<{ label: string; value: string }>;
  groups: TermGroup[];
  annexure: Array<{ id: Id; title: string; element: string; term: string | null; rows: Array<{ label: string; value: string }> }>;
  steps: ApprovalStep[];
  periods: PeriodRow[];
  settlements: RebateSettlement[];
  holders: string;
  canSubmit: boolean;
  canTerminate: boolean;
  routing: string[];
}

export function agreementView(w: AgreementSlice, id: Id, sessionPersonId: Id): AgreementView | null {
  const a = w.agreements.find((x) => x.id === id);
  if (a === undefined) return null;
  const unitName = (u: Id) => w.salesUnits.find((x) => x.id === u)?.name ?? u;
  const termTitle = (tid: Id | null) => (tid === null ? null : (a.terms.find((t) => t.id === tid)?.title ?? tid));
  const facts = [
    { label: "Kind", value: L.kind[a.kind] },
    { label: "Account level", value: L.accountLevel[a.accountLevel] },
    { label: "Settlement account", value: a.settlementAccount ?? "None" },
    { label: "Rebate base", value: L.rebateBase[a.rebateBase] },
    { label: "VAT basis", value: L.vatBasis[a.vatBasis] },
    { label: "Runs", value: a.terminated && a.terminateDate !== null ? `${formatDate(a.start)} – ${formatDate(effectiveEnd(a))} (terminated)` : periodText(a) },
    { label: "Combo key", value: a.comboKey },
    ...(a.supersedes !== null ? [{ label: "Supersedes", value: a.supersedes }] : []),
    ...(a.supersededBy !== null ? [{ label: "Superseded by", value: a.supersededBy }] : [])
  ];
  return {
    a, principal: principalName(w, a.principalId), customer: customerName(w, a.customerAccountId), entity: w.legalEntities.find((e) => e.id === a.legalEntityId)?.name ?? a.legalEntityId,
    unit: unitName(a.routingSalesUnitId), units: a.salesUnitIds.map(unitName).join(", "), facts, groups: termGroups(a, w),
    annexure: a.annexure.map((x) => ({
      id: x.id, title: x.title, element: elementName(w, x.elementId), term: termTitle(x.termId),
      rows: ([
        ["Guidelines", x.guidelines], ["Fixture", x.fixtureDimension], ["Displays", x.numberOfDisplays === null ? null : String(x.numberOfDisplays)], ["Flyers", x.numberOfFlyers === null ? null : String(x.numberOfFlyers)],
        ["Duration", x.duration], ["Region or branch", x.regionBranch], ["Remarks", x.supplementaryRemarks]
      ] as Array<[string, string | null]>).filter((r): r is [string, string] => r[1] !== null).map(([label, value]) => ({ label, value }))
    })),
    steps: approvalSteps(a, w), periods: periodRows(a, w), settlements: w.rebateSettlements.filter((s) => s.agreementId === a.id).sort((x, y) => x.periodStart.localeCompare(y.periodStart)),
    holders: names(w, agreementHolders(a, w)),
    canSubmit: (a.stageCode === "AGR.DRAFT" || a.stageCode === "AGR.PRINCIPAL_RET") && a.ownerId === sessionPersonId,
    canTerminate: a.stageCode === "AGR.ACTIVE" && !a.terminated, routing: a.routingNote
  };
}

// ── approval queues ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface AgreementApproval {
  a: Agreement;
  principal: string;
  customer: string;
  level: 1 | 2 | null;
  stage: string;
  acting: ActingAs | null;
  terms: number;
  groups: TermGroup[];
  estAnnual: number;
}

/** A year of the fixed terms plus nothing for sales terms (they depend on the sales): what the approver can size. */
const fixedYear = (a: Agreement) => a.terms.reduce((x, t) => x + (t.calcType === "fixed" ? (t.fixedAnnualAmount ?? 0) : 0), 0);

function actingFor(w: AgreementSlice, holders: readonly Id[], sessionPersonId: Id, holds: string): ActingAs | null {
  const id = holders.includes(sessionPersonId) ? sessionPersonId : holders[0];
  if (id === undefined) return null;
  const self = id === sessionPersonId;
  return { personId: id, name: nameOf(w, id), self, holds, note: self ? null : "The one-account demo acts as the step's holder (D30)." };
}

/** Agreements waiting at level 1 or 2 (the approver's Decisions; the session acts as the level's approver, D30). */
export function levelQueue(w: AgreementSlice, sessionPersonId: Id): AgreementApproval[] {
  return w.agreements
    .filter((a) => a.stageCode === "AGR.L1" || a.stageCode === "AGR.L2")
    .map((a) => {
      const level = a.stageCode === "AGR.L1" ? 1 : 2;
      return {
        a, principal: principalName(w, a.principalId), customer: customerName(w, a.customerAccountId), level, stage: L.stage[a.stageCode],
        acting: actingFor(w, a.levels[level - 1]?.approverIds ?? [], sessionPersonId, `Level ${level} approver`), terms: a.terms.length, groups: termGroups(a, w), estAnnual: fixedYear(a)
      };
    });
}

/** The principal's own agreements waiting at Principal approval. */
export function principalQueue(w: AgreementSlice, principalId: Id | null, sessionPersonId: Id): AgreementApproval[] {
  return w.agreements
    .filter((a) => a.stageCode === "AGR.PRINCIPAL" && a.principalId === principalId)
    .map((a) => ({
      a, principal: principalName(w, a.principalId), customer: customerName(w, a.customerAccountId), level: null, stage: L.stage[a.stageCode],
      acting: actingFor(w, agreementHolders(a, w), sessionPersonId, "Principal approver"), terms: a.terms.length, groups: termGroups(a, w), estAnnual: fixedYear(a)
    }));
}

// ── the builder ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface BuilderTerm extends AgreementTermInput {
  key: string;
}

export interface BuilderForm {
  title: string;
  kind: AgreementInput["kind"];
  principalId: string;
  customerAccountId: string;
  routingSalesUnitId: string;
  settlementAccount: string;
  start: string;
  end: string;
  rebateBase: AgreementInput["rebateBase"];
  vatBasis: AgreementInput["vatBasis"];
  terms: BuilderTerm[];
  /** One annexure note per term index (optional). */
  annexure: Record<string, { guidelines: string; regionBranch: string; numberOfDisplays: string }>;
}

let seq = 0;
export const newTermKey = (): string => `t${++seq}`;

export function emptyTerm(e: AgreementElement | undefined, calc: "fixed" | "slab"): BuilderTerm {
  return {
    key: newTermKey(), title: e?.name ?? "", elementId: e?.id ?? "", calcType: calc, slabFrom: calc === "slab" ? 0 : null, slabTo: null, ratePct: calc === "slab" ? 1 : null,
    fixedAnnualAmount: calc === "fixed" ? 60_000 : null, fundedBy: "principal", sharedPrincipalPct: null, frequency: e?.defaultFrequency === "on_actuals" ? "monthly" : (e?.defaultFrequency ?? "monthly")
  };
}

/** The builder's starting form: a Halden × Souqline draft (a pair with no agreement), one fixed term and a two-band slab. */
export function defaultForm(w: AgreementSlice): BuilderForm {
  const principal = w.principals[0];
  const taken = new Set(w.agreements.filter((a) => a.principalId === principal?.id).map((a) => a.customerAccountId));
  const partner = w.retailPartners.find((r) => !taken.has(r.id)) ?? w.retailPartners[0];
  const fixedEl = w.agreementElements.find((e) => e.code === "EL-VIS-SHELF") ?? w.agreementElements.find((e) => !e.isSalesBased);
  const slabEl = w.agreementElements.find((e) => e.code === "EL-REB-GROWTH" || e.slabAllowed);
  const slab1 = { ...emptyTerm(slabEl, "slab"), frequency: "monthly" as const, slabFrom: 0, slabTo: 1_500_000, ratePct: 0.5 };
  const slab2 = { ...emptyTerm(slabEl, "slab"), frequency: "monthly" as const, slabFrom: 1_500_000, slabTo: null, ratePct: 1 };
  return {
    title: `${principal?.name.split(" ")[0] ?? ""} × ${partner?.name.split(" ")[0] ?? ""} trade agreement 2027`, kind: "new", principalId: principal?.id ?? "", customerAccountId: partner?.id ?? "",
    routingSalesUnitId: partner?.salesUnitId ?? w.salesUnits[0]?.id ?? "", settlementAccount: partner?.settlementAccount ?? "", start: "2027-01-01", end: "2027-12-31", rebateBase: "net_excl_excise", vatBasis: "excluding",
    terms: [{ ...emptyTerm(fixedEl, "fixed"), fixedAnnualAmount: 36_000, frequency: "quarterly" }, slab1, slab2], annexure: {}
  };
}

const iso = (d: string) => `${d}T00:00:00+04:00`;

/** The form as the service's input (dates in canonical Dubai form). */
export function builderInput(f: BuilderForm, byPersonId: Id, submit: boolean): AgreementInput {
  return {
    byPersonId, title: f.title, kind: f.kind, principalId: f.principalId, customerAccountId: f.customerAccountId, accountLevel: "chain", settlementAccount: f.settlementAccount.trim() === "" ? null : f.settlementAccount,
    salesUnitIds: [f.routingSalesUnitId], routingSalesUnitId: f.routingSalesUnitId, start: iso(f.start), end: iso(f.end), rebateBase: f.rebateBase, vatBasis: f.vatBasis, submit,
    terms: f.terms.map(({ key: _k, ...t }) => t),
    annexure: f.terms.flatMap((t, i) => {
      const x = f.annexure[t.key];
      if (x === undefined || (x.guidelines.trim() === "" && x.regionBranch.trim() === "" && x.numberOfDisplays.trim() === "")) return [];
      return [{ termIndex: i, elementId: t.elementId, title: `${t.title} · execution`, guidelines: x.guidelines, regionBranch: x.regionBranch, numberOfDisplays: x.numberOfDisplays.trim() === "" ? null : Number(x.numberOfDisplays) }];
    })
  };
}

export interface BuilderCheck {
  issues: string[];
  routing: string[];
  levels: string[];
  principalStep: boolean;
  blocked: boolean;
  supersedes: string[];
  fixedYear: number;
}

/** The gate and the routing preview, live while the form changes (the same engines the submit runs). */
export function builderCheck(w: AgreementSlice, f: BuilderForm, ownerId: Id, asOf: string): BuilderCheck {
  const draft: Agreement = {
    id: "AGR-NEW", title: f.title, kind: f.kind, legalEntityId: w.retailPartners.find((r) => r.id === f.customerAccountId)?.legalEntityId ?? w.legalEntities[0]?.id ?? "", principalId: f.principalId,
    accountLevel: "chain", customerAccountId: f.customerAccountId, settlementAccount: f.settlementAccount, salesUnitIds: [f.routingSalesUnitId], routingSalesUnitId: f.routingSalesUnitId, brandId: null, categoryId: null,
    start: iso(f.start), end: iso(f.end), rebateBase: f.rebateBase, vatBasis: f.vatBasis, comboKey: "", supersedes: null, stageCode: "AGR.DRAFT", stageEnteredAt: null, ownerId, createdAt: asOf, submittedAt: null,
    levels: [], principalApprovalRequired: false, principalDecision: null, sendBackCount: 0, routingNote: [], terminated: false, terminateDate: null, superseded: false, supersededBy: null, documentRef: null, remarks: null,
    terms: f.terms.map((t, i): AgreementTerm => {
      const e = w.agreementElements.find((x) => x.id === t.elementId);
      return { ...t, id: `T${i + 1}`, agreementId: "AGR-NEW", order: i + 1, title: t.title || (e?.name ?? ""), elementFamily: e?.family ?? "visibility", isSalesBased: e?.isSalesBased ?? false, nextAccrualDate: null, customerScopeNote: null, remarks: null };
    }),
    annexure: []
  };
  draft.comboKey = comboKeyOf(draft);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(f.start) && /^\d{4}-\d{2}-\d{2}$/.test(f.end);
  const issues = valid ? agreementGate(draft) : ["Enter the start and end dates."];
  const r = f.principalId !== "" && f.customerAccountId !== "" && f.routingSalesUnitId !== "" ? routeAgreement(draft, w, asOf) : null;
  return {
    issues, routing: r?.explanation ?? [], levels: r === null ? [] : r.levels.map((l) => `Level ${l.level}: ${names(w, l.approverIds)}`), principalStep: r?.principalApprovalRequired ?? false, blocked: r?.blocked ?? false,
    supersedes: w.agreements.filter((x) => x.comboKey === draft.comboKey && (x.stageCode === "AGR.ACTIVE" || x.stageCode === "AGR.EXPIRED")).map((x) => x.id),
    fixedYear: fixedYear(draft)
  };
}

// ── the Rebates page ────────────────────────────────────────────────────────────────────────────────────────────────

export interface SettlementCard {
  s: RebateSettlement;
  title: string;
  label: string;
  rows: number;
  zero: number;
  setStatus: ParkStatus | null;
}

export interface SettlementDetail {
  s: RebateSettlement;
  agreement: Agreement | undefined;
  title: string;
  label: string;
  rows: Array<RebateAccrual & { termTitle: string }>;
  preview: RoundPreviewView | null;
  docs: DocumentView[];
  omitted: string | null;
  sets: RebateSettlement["postingSets"];
  reviewedBy: string | null;
  postedBy: string | null;
}

export interface RebatesView {
  stats: { accrued: number; rows: number; zeroRows: number; byStage: Record<RebateStageCode, { n: number; value: number }>; nextDue: string | null; dueNow: number };
  plan: string;
  periods: Array<{ agreementId: Id; title: string; label: string; periodKey: string; rows: number; zero: number; gross: number; principalShare: number; settlement: Pick<RebateSettlement, "id" | "stageCode"> | null }>;
  stages: Array<{ code: RebateStageCode; label: string; cards: SettlementCard[] }>;
  selected: SettlementDetail | null;
}

export function settlementDetail(w: AgreementSlice, s: RebateSettlement): SettlementDetail {
  const a = w.agreements.find((x) => x.id === s.agreementId);
  const rows = w.rebateAccruals.filter((r) => s.accrualIds.includes(r.id)).map((r) => ({ ...r, termTitle: a?.terms.find((t) => t.id === r.termId)?.title ?? r.termId }));
  const set = s.postingSets.at(-1);
  let preview: RoundPreviewView | null = null;
  try {
    preview = previewDocuments(rebateSplit(s, rows, w));
  } catch {
    preview = null;
  }
  const docs = set !== undefined ? linesDocuments(set.lines) : (preview?.documents ?? []);
  return {
    s, agreement: a, title: a?.title ?? s.agreementId, label: periodLabel(s.periodKey), rows, preview, docs, omitted: omittedDocuments(docs.map((d) => d.kind)), sets: s.postingSets,
    reviewedBy: s.reviewedById === null ? null : nameOf(w, s.reviewedById), postedBy: set?.postedById == null ? null : nameOf(w, set.postedById)
  };
}

export function rebatesView(w: AgreementSlice, asOf: string, selectedId: Id | undefined): RebatesView {
  const live = w.rebateAccruals.filter((r) => r.status !== "void");
  const plan = rebateAccruerPlan(w, asOf);
  const byStage = Object.fromEntries(REB_STAGES.map((c) => [c, { n: 0, value: 0 }])) as Record<RebateStageCode, { n: number; value: number }>;
  for (const s of w.rebateSettlements) {
    byStage[s.stageCode].n += 1;
    byStage[s.stageCode].value += s.totalGross;
  }
  const next = w.agreements.filter((a) => a.stageCode === "AGR.ACTIVE").flatMap((a) => a.terms.map((t) => nextAccrual(a, t, w))).filter((x): x is string => x !== null).sort()[0] ?? null;
  const periods = w.agreements.flatMap((a) =>
    periodRows(a, w).map((p) => ({ agreementId: a.id, title: a.title, label: p.label, periodKey: p.periodKey, rows: p.cells.length, zero: p.cells.filter((c) => !c.inBand).length, gross: p.gross, principalShare: p.principalShare, settlement: p.settlement }))
  ).sort((x, y) => y.periodKey.localeCompare(x.periodKey) || x.agreementId.localeCompare(y.agreementId));
  const card = (s: RebateSettlement): SettlementCard => ({
    s, title: w.agreements.find((a) => a.id === s.agreementId)?.title ?? s.agreementId, label: periodLabel(s.periodKey), rows: s.accrualIds.length,
    zero: w.rebateAccruals.filter((r) => s.accrualIds.includes(r.id) && r.amountGross === 0).length, setStatus: s.postingSets.at(-1)?.parkStatus ?? null
  });
  const sel = w.rebateSettlements.find((s) => s.id === selectedId) ?? null;
  return {
    stats: { accrued: live.reduce((x, r) => x + r.amountGross, 0), rows: live.length, zeroRows: live.filter((r) => r.amountGross === 0).length, byStage, nextDue: next, dueNow: plan.settlements.length },
    plan: plan.summary, periods,
    stages: REB_STAGES.map((code) => ({ code, label: L.rebateStage[code], cards: w.rebateSettlements.filter((s) => s.stageCode === code).sort((a, b) => b.periodKey.localeCompare(a.periodKey)).map(card) })),
    selected: sel === null ? null : settlementDetail(w, sel)
  };
}

// ── the principal's rebate statement ────────────────────────────────────────────────────────────────────────────────

export interface StatementView {
  agreements: Array<{ a: Agreement; customer: string; periods: StatementPeriod[]; totalGross: number; totalShare: number; settled: number; groups: TermGroup[] }>;
  totals: { gross: number; share: number; settled: number; pending: number };
}

export function statementView(w: AgreementSlice, principalId: Id | null): StatementView {
  const mine = w.agreements.filter((a) => a.principalId === principalId && a.stageCode !== "AGR.DRAFT");
  const agreements = mine.map((a) => {
    const periods = rebateStatement(a, w);
    return {
      a, customer: customerName(w, a.customerAccountId), periods, totalGross: periods.reduce((x, p) => x + p.gross, 0), totalShare: periods.reduce((x, p) => x + p.principalShare, 0),
      settled: periods.filter((p) => p.settlement?.stageCode === "REB.DONE").reduce((x, p) => x + p.gross, 0), groups: termGroups(a, w)
    };
  });
  const gross = agreements.reduce((x, g) => x + g.totalGross, 0);
  const settled = agreements.reduce((x, g) => x + g.settled, 0);
  return { agreements, totals: { gross, share: agreements.reduce((x, g) => x + g.totalShare, 0), settled, pending: gross - settled } };
}

/** "AED 10,000 a year" / "0.5% from AED 0 to AED 1.8M" lines for a term group. */
export function termSummary(g: TermGroup): string {
  if (g.bands.length === 0) return `${formatAed(g.fixedAnnual ?? 0)} a year · ${formatAed(g.monthly ?? 0, { fils: true })} a month`;
  return g.bands.map((b) => `${b.ratePct}% from ${formatAed(b.from, { compact: true })}${b.to === null ? " up" : ` to ${formatAed(b.to, { compact: true })}`}`).join(" · ");
}
