// Trade agreements and rebates (rebase Phase 5; design §2.8, §2.9; PHASE45-FLOWS.md, D128, D129). Shared by the demo
// store and the Kissflow store: the rules run here against a world, and the Kissflow writer then creates or moves the PG
// Trade Agreement (Draft → levels → principal → Active → Expired / Closed), writes its PG Agreement Term and Annexure
// rows, the PG Rebate Accrual rows, and the PG Rebate Settlement with its posting set (PG Posting Set, Source Rebate
// settlement, and its PG Posting Lines).
//
// The engines decide (engines/agreement.ts, engines/rebate.ts): the Draft gate, routing at submit, supersede on
// activation, expiry, every accrual and the posting split. The Rebate Accruer is a Rules agent (no AI): it never posts;
// posting approval is a person (D29). One activity entry per write (BR14).
import {
  agreementGate, agreementHolders, comboKeyOf, expiryDue, nextAccrualDate, periodLabel, rebateAccruerPlan, rebatePostingSet, rebateSplit, routeAgreement, settlementFigures, stageAfterAgreementLevel,
  supersededBy
} from "@/domain/engines";
import { AGREEMENT_LABELS, type Agreement, type AgreementStageCode, type AgreementTerm, type RebateAccrual, type RebateSettlement, type RebateStageCode, type World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import type { AccruerReport, AgreementInput, AgreementsApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse } from "./support";
import type { WriteStore } from "./store";

type AgreementWrites = Pick<AgreementsApi, "create" | "submit" | "approve" | "sendBack" | "principalDecide" | "terminate" | "runAccruer" | "reviewSettlement" | "decideSettlement" | "completeSettlement">;

const AGREEMENT_COLLECTIONS = ["agreements"] as const;
const REBATE_COLLECTIONS = ["agreements", "rebateAccruals", "rebateSettlements"] as const;
const SETTLEMENT_COLLECTIONS = ["rebateSettlements", "rebateAccruals"] as const;
const nameOf = (w: World, id: string): string => w.people.find((x) => x.id === id)?.name ?? id;
const text = (v: string | null | undefined): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const stageName = (code: AgreementStageCode) => AGREEMENT_LABELS.stage[code];
const rebateStageName = (code: RebateStageCode) => AGREEMENT_LABELS.rebateStage[code];
/** "Halden Beverages" → "HAL" (the reference's principal + customer code pattern). */
const code3 = (name: string) => name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();

export function agreementWrites(s: WriteStore): AgreementWrites {
  const find = (w: World, id: string): Agreement => must(w.agreements.find((a) => a.id === id), `Agreement ${id}`);
  const findSettlement = (w: World, id: string): RebateSettlement => must(w.rebateSettlements.find((x) => x.id === id), `Rebate settlement ${id}`);
  const person = (w: World, id: string) => must(w.people.find((p) => p.id === id), `Person ${id}`);
  const mustRole = (w: World, id: string, roles: string[], what: string) => {
    const p = person(w, id);
    if (!roles.includes(p.role)) refuse(`${p.name} cannot ${what}: it is ${roles.length === 1 ? `the ${roles[0] === "finance" ? "Commercial Finance" : roles[0] === "claims" ? "Claims Analyst" : roles[0]} role's step` : "not their step"}.`);
    return p;
  };
  const at = (a: Agreement, code: AgreementStageCode, what: string) => {
    if (a.stageCode !== code) refuse(`${a.title} is at ${stageName(a.stageCode)}: ${what} happens at ${stageName(code)}.`);
  };
  const enter = (a: Agreement, code: AgreementStageCode) => Object.assign(a, { stageCode: code, stageEnteredAt: s.nowIso() });
  const enterReb = (x: RebateSettlement, code: RebateStageCode) => Object.assign(x, { stageCode: code, stageEnteredAt: s.nowIso() });

  /** AGR.ACTIVE on entry (M1, in the session of the last approval): Next_Accrual_Date per term and supersede by Combo_Key. */
  const activate = (w: World, a: Agreement): string => {
    enter(a, "AGR.ACTIVE");
    const keysOf = (t: AgreementTerm) => new Set(w.rebateAccruals.filter((r) => r.termId === t.id && r.status !== "void").map((r) => r.periodKey));
    a.terms = a.terms.map((t) => ({ ...t, nextAccrualDate: nextAccrualDate(a, t, keysOf(t)) }));
    const closed = supersededBy(a, w.agreements);
    for (const o of closed) Object.assign(o, { superseded: true, supersededBy: a.id, stageCode: "AGR.CLOSED", stageEnteredAt: s.nowIso() });
    if (closed.length > 0 && a.supersedes === null) a.supersedes = closed[0]?.id ?? null;
    return closed.length === 0 ? `${a.title} is Active: the Rebate Accruer accrues its terms from here.` : `${a.title} is Active and supersedes ${closed.map((o) => o.id).join(", ")} (same principal, entity and customer): closed.`;
  };

  /** Routing at submit: levels 1 and 2 from the stage map positions and the directory; the principal step from the rules. */
  const submitIn = (w: World, a: Agreement, byPersonId: string): string => {
    const gate = agreementGate(a);
    if (gate.length > 0) invalid(`${a.title} cannot be submitted: ${gate[0]}${gate.length > 1 ? ` (and ${gate.length - 1} more)` : ""}`);
    const r = routeAgreement(a, w, s.nowIso());
    if (r.blocked) refuse(`${a.title} cannot be submitted: ${r.blockReasons[0] ?? "routing found no approver"}.`);
    Object.assign(a, { levels: r.levels, principalApprovalRequired: r.principalApprovalRequired, routingNote: r.explanation, submittedAt: s.nowIso() });
    enter(a, r.firstStage);
    if (r.firstStage === "AGR.ACTIVE") return activate(w, a);
    const next = agreementHolders(a, w).map((id) => nameOf(w, id)).join(" or ");
    return `${a.title} submitted by ${nameOf(w, byPersonId)}: ${stageName(r.firstStage)}, ${next}. ${r.explanation.join(" ")}`;
  };

  return {
    create: async (input: AgreementInput) =>
      s.write([...AGREEMENT_COLLECTIONS], (w) => {
        mustRole(w, input.byPersonId, ["finance"], "draft an agreement");
        const principal = must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        const partner = must(w.retailPartners.find((p) => p.id === input.customerAccountId), `Customer ${input.customerAccountId}`);
        mustIso(input.start, "start date");
        mustIso(input.end, "end date");
        if (input.terms.length === 0) invalid("Add at least one term.");
        const prefix = `AGR-${code3(principal.name)}-${code3(partner.name)}-`;
        const id = nextNumber(w.agreements.map((a) => a.id), prefix, 3);
        const terms: AgreementTerm[] = input.terms.map((t, i) => {
          const e = must(w.agreementElements.find((x) => x.id === t.elementId), `Element ${t.elementId}`);
          if (t.calcType === "slab" && !e.slabAllowed) invalid(`${e.name} does not allow a slab: slabs are for sales-based elements.`);
          return {
            id: `${id}-T${String(i + 1).padStart(2, "0")}`, agreementId: id, order: i + 1, title: t.title.trim() || e.name, elementId: e.id, elementFamily: e.family, isSalesBased: e.isSalesBased, calcType: t.calcType,
            slabFrom: t.calcType === "slab" ? t.slabFrom : null, slabTo: t.calcType === "slab" ? t.slabTo : null, ratePct: t.calcType === "slab" ? t.ratePct : null,
            fixedAnnualAmount: t.calcType === "fixed" ? t.fixedAnnualAmount : null, fundedBy: t.fundedBy, sharedPrincipalPct: t.fundedBy === "shared" ? t.sharedPrincipalPct : null, frequency: t.frequency,
            nextAccrualDate: null, customerScopeNote: text(t.customerScopeNote), remarks: text(t.remarks)
          };
        });
        const annexure = input.annexure.map((x, i) => {
          const term = x.termIndex === null ? null : (terms[x.termIndex] ?? null);
          return {
            id: `${id}-X${String(i + 1).padStart(2, "0")}`, agreementId: id, termId: term?.id ?? null, elementId: term?.elementId ?? x.elementId, title: x.title.trim() || "Annexure",
            guidelines: text(x.guidelines), fixtureDimension: text(x.fixtureDimension), numberOfDisplays: x.numberOfDisplays ?? null, numberOfFlyers: x.numberOfFlyers ?? null, duration: text(x.duration),
            regionBranch: text(x.regionBranch), supplementaryRemarks: text(x.supplementaryRemarks)
          };
        });
        const a: Agreement = {
          id, title: input.title.trim(), kind: input.kind, legalEntityId: partner.legalEntityId ?? w.legalEntities[0]?.id ?? "", principalId: principal.id, accountLevel: input.accountLevel, customerAccountId: partner.id,
          settlementAccount: text(input.settlementAccount), salesUnitIds: input.salesUnitIds, routingSalesUnitId: input.routingSalesUnitId, brandId: input.brandId ?? null, categoryId: input.categoryId ?? null,
          start: input.start, end: input.end, rebateBase: input.rebateBase, vatBasis: input.vatBasis, comboKey: "", supersedes: null, stageCode: "AGR.DRAFT", stageEnteredAt: s.nowIso(), ownerId: input.byPersonId,
          createdAt: s.nowIso(), submittedAt: null, levels: [{ level: 1, approverIds: [], approvedById: null, approvedAt: null }, { level: 2, approverIds: [], approvedById: null, approvedAt: null }],
          principalApprovalRequired: false, principalDecision: null, sendBackCount: 0, routingNote: [], terminated: false, terminateDate: null, superseded: false, supersededBy: null, documentRef: null,
          remarks: text(input.remarks), terms, annexure
        };
        a.comboKey = comboKeyOf(a);
        const gate = agreementGate(a);
        if (gate.length > 0) invalid(`The agreement was not saved: ${gate[0]}${gate.length > 1 ? ` (and ${gate.length - 1} more)` : ""}`);
        w.agreements.push(a);
        const note = input.submit === true ? submitIn(w, a, input.byPersonId) : `${a.title} drafted with ${terms.length} term${terms.length === 1 ? "" : "s"}.`;
        log(w, s.nowIso(), human(input.byPersonId), input.submit === true ? "agreement.submitted" : "agreement.drafted", { kind: "agreement", id }, note);
        return copyOf(a);
      }),

    submit: async (id, { byPersonId }) =>
      s.write([...AGREEMENT_COLLECTIONS], (w) => {
        const a = find(w, id);
        if (a.stageCode !== "AGR.DRAFT" && a.stageCode !== "AGR.PRINCIPAL_RET") refuse(`${a.title} is at ${stageName(a.stageCode)}: it is submitted from Draft or Returned by principal.`);
        if (a.ownerId !== byPersonId) refuse(`${nameOf(w, byPersonId)} does not own ${a.title}: ${nameOf(w, a.ownerId)} submits it.`);
        const returned = a.stageCode === "AGR.PRINCIPAL_RET";
        const note = submitIn(w, a, byPersonId);
        log(w, s.nowIso(), human(byPersonId), returned ? "agreement.resubmitted" : "agreement.submitted", { kind: "agreement", id }, returned ? `Resubmitted after the principal's return: the full chain re-runs. ${note}` : note);
        return copyOf(a);
      }),

    approve: async (id, { byPersonId, note }) =>
      s.write([...AGREEMENT_COLLECTIONS], (w) => {
        const a = find(w, id);
        if (a.stageCode !== "AGR.L1" && a.stageCode !== "AGR.L2") refuse(`${a.title} is at ${stageName(a.stageCode)}: levels 1 and 2 approve.`);
        const level = a.stageCode === "AGR.L1" ? 1 : 2;
        const slot = a.levels[level - 1];
        if (slot === undefined || !slot.approverIds.includes(byPersonId)) refuse(`${nameOf(w, byPersonId)} does not hold level ${level} of ${a.title}: ${(slot?.approverIds ?? []).map((x) => nameOf(w, x)).join(" or ") || "nobody"} does.`);
        Object.assign(slot, { approvedById: byPersonId, approvedAt: s.nowIso() });
        const next = stageAfterAgreementLevel(a, level);
        const what = next === "AGR.ACTIVE" ? activate(w, a) : (enter(a, next), `${a.title} approved at level ${level}; next ${stageName(next)}${next === "AGR.PRINCIPAL" ? ` (${agreementHolders(a, w).map((x) => nameOf(w, x)).join(" or ")})` : `, ${agreementHolders(a, w).map((x) => nameOf(w, x)).join(" or ")}`}.`);
        log(w, s.nowIso(), human(byPersonId), "agreement.approved", { kind: "agreement", id }, what, text(note));
        return copyOf(a);
      }),

    sendBack: async (id, { byPersonId, note }) =>
      s.write([...AGREEMENT_COLLECTIONS], (w) => {
        const a = find(w, id);
        if (a.stageCode !== "AGR.L1" && a.stageCode !== "AGR.L2") refuse(`${a.title} is at ${stageName(a.stageCode)}: levels 1 and 2 send back.`);
        const level = a.stageCode === "AGR.L1" ? 1 : 2;
        if (!(a.levels[level - 1]?.approverIds ?? []).includes(byPersonId)) refuse(`${nameOf(w, byPersonId)} does not hold level ${level} of ${a.title}.`);
        if (text(note) === null) invalid("Say why it goes back: the note stays on the agreement.");
        a.sendBackCount += 1;
        a.levels = a.levels.map((l) => ({ ...l, approvedById: null, approvedAt: null }));
        enter(a, "AGR.DRAFT");
        log(w, s.nowIso(), human(byPersonId), "agreement.sent_back", { kind: "agreement", id }, `${a.title} sent back to Draft from level ${level} (send-back ${a.sendBackCount})`, text(note));
        return copyOf(a);
      }),

    principalDecide: async (id, { byPersonId, decision, reason }) =>
      s.write([...AGREEMENT_COLLECTIONS], (w) => {
        const a = find(w, id);
        at(a, "AGR.PRINCIPAL", "the principal's decision");
        const p = person(w, byPersonId);
        if (p.role !== "principal" || p.orgId !== a.principalId) refuse(`${p.name} cannot decide ${a.title}: only ${w.principals.find((x) => x.id === a.principalId)?.name ?? a.principalId} decides its own agreements.`);
        if (decision === "dispute" && text(reason) === null) invalid("A dispute needs the reason: it goes back to the agreement owner.");
        a.principalDecision = { outcome: decision === "approve" ? "approved" : "disputed", reason: text(reason), byId: byPersonId, at: s.nowIso() };
        let what: string;
        if (decision === "approve") what = activate(w, a);
        else {
          enter(a, "AGR.PRINCIPAL_RET");
          what = `${p.name} disputed ${a.title}: returned to ${nameOf(w, a.ownerId)}; a resubmit re-runs levels 1 and 2.`;
        }
        log(w, s.nowIso(), human(byPersonId), decision === "approve" ? "agreement.principal_approved" : "agreement.principal_disputed", { kind: "agreement", id }, what, text(reason));
        return copyOf(a);
      }),

    terminate: async (id, { byPersonId, date, reason }) =>
      s.write([...AGREEMENT_COLLECTIONS], (w) => {
        const a = find(w, id);
        at(a, "AGR.ACTIVE", "terminate");
        mustRole(w, byPersonId, ["finance"], "terminate an agreement");
        mustIso(date, "terminate date");
        if (text(reason) === null) invalid("Say why the agreement ends early.");
        if (Date.parse(date) < Date.parse(a.start) || Date.parse(date) > Date.parse(a.end)) invalid("The terminate date must fall between the agreement's start and end.");
        Object.assign(a, { terminated: true, terminateDate: date, remarks: [a.remarks, `Terminated: ${text(reason)}`].filter(Boolean).join(" · ") });
        const keysOf = (t: AgreementTerm) => new Set(w.rebateAccruals.filter((r) => r.termId === t.id && r.status !== "void").map((r) => r.periodKey));
        a.terms = a.terms.map((t) => ({ ...t, nextAccrualDate: nextAccrualDate(a, t, keysOf(t)) }));
        log(w, s.nowIso(), human(byPersonId), "agreement.terminated", { kind: "agreement", id }, `${a.title} terminated from ${date.slice(0, 10)}: accruals stop after it; the final period still accrues, then it expires.`, text(reason));
        return copyOf(a);
      }),

    runAccruer: async ({ byPersonId, trigger, agreementId }) => {
      const now = s.nowIso();
      const peek = rebateAccruerPlan(s.world(), now, agreementId);
      const inScope = (a: Agreement) => agreementId === undefined || a.id === agreementId;
      const expiring = s.world().agreements.filter((a) => inScope(a) && expiryDue(a, now));
      if (peek.settlements.length === 0 && expiring.length === 0) return { ran: false, accruals: [], settlements: [], expired: [], summary: peek.summary } satisfies AccruerReport;
      return s.write([...REBATE_COLLECTIONS], (w): AccruerReport => {
        person(w, byPersonId);
        const plan = rebateAccruerPlan(w, now, agreementId);
        const year = now.slice(0, 4);
        const made: RebateAccrual[] = [];
        const opened: RebateSettlement[] = [];
        for (const sp of plan.settlements) {
          const a = find(w, sp.agreementId);
          const sid = nextNumber(w.rebateSettlements.map((x) => x.id), `REB-${year}-`);
          const rows = sp.accruals.map(({ termTitle: _t, ...d }): RebateAccrual => {
            const row: RebateAccrual = { ...d, id: nextNumber(w.rebateAccruals.map((x) => x.id), `ACR-${year}-`), status: "in_settlement", settlementId: sid, accruedAt: now };
            w.rebateAccruals.push(row);
            return row;
          });
          made.push(...rows);
          const st: RebateSettlement = {
            id: sid, agreementId: a.id, principalId: a.principalId, customerAccountId: a.customerAccountId, legalEntityId: a.legalEntityId, periodKey: sp.periodKey, periodStart: sp.period.periodStart,
            periodEnd: sp.period.periodEnd, settlementKey: sp.settlementKey, accrualIds: rows.map((r) => r.id), ...settlementFigures(rows), stageCode: "REB.FIN", stageEnteredAt: now, createdAt: now,
            financeComments: null, reviewedById: null, reviewedAt: null, postingSets: [], erpDocNumbers: null, postedAt: null, remarks: null
          };
          w.rebateSettlements.push(st);
          opened.push(st);
        }
        // Next_Accrual_Date per term, after the rows above.
        for (const a of w.agreements.filter((x) => plan.checked.includes(x.id))) {
          const keysOf = (t: AgreementTerm) => new Set(w.rebateAccruals.filter((r) => r.termId === t.id && r.status !== "void").map((r) => r.periodKey));
          a.terms = a.terms.map((t) => ({ ...t, nextAccrualDate: nextAccrualDate(a, t, keysOf(t)) }));
        }
        // Expiry at End_Date or Terminate_Date, after the final period accrued (the Deadline Shepherd's move in the design).
        const expired = w.agreements.filter((a) => inScope(a) && expiryDue(a, now));
        for (const a of expired) enter(a, "AGR.EXPIRED");
        const summary = [
          opened.length === 0 ? null : `Rebate Accruer (Rules) accrued ${made.length} row${made.length === 1 ? "" : "s"} (${formatAed(made.reduce((x, r) => x + r.amountGross, 0))}) and opened ${opened.map((o) => `${o.id} for ${o.agreementId} ${periodLabel(o.periodKey)}`).join(", ")} at Finance review.`,
          expired.length === 0 ? null : `${expired.map((a) => a.id).join(", ")} expired (past ${expired.length === 1 ? "its" : "their"} end date).`
        ].filter((x): x is string => x !== null).join(" ");
        const ref = opened[0] !== undefined ? { kind: "rebateSettlement" as const, id: opened[0].id } : { kind: "agreement" as const, id: (expired[0] as Agreement).id };
        log(w, now, { kind: "agent", agent: "rebate_accruer" }, trigger === "catch_up" ? "rebate.accrued_catch_up" : "rebate.accrued", ref, summary, trigger === "run_now" ? `Run now by ${nameOf(w, byPersonId)}` : "First catch-up of the month");
        return { ran: true, accruals: copyOf(made), settlements: copyOf(opened), expired: expired.map((a) => a.id), summary };
      });
    },

    reviewSettlement: async (id, { byPersonId, comments }) =>
      s.write([...SETTLEMENT_COLLECTIONS], (w) => {
        const x = findSettlement(w, id);
        if (x.stageCode !== "REB.FIN") refuse(`${x.id} is at ${rebateStageName(x.stageCode)}: finance review happens at ${rebateStageName("REB.FIN")}.`);
        mustRole(w, byPersonId, ["claims"], "review a rebate settlement");
        const a = find(w, x.agreementId);
        const rows = w.rebateAccruals.filter((r) => x.accrualIds.includes(r.id));
        const preview = rebateSplit(x, rows, w);
        if (preview.status === "blocked") refuse(`${x.id} cannot go to posting approval: ${preview.issues[0]}`);
        const attempt = x.postingSets.length + 1;
        // Parked on entry to posting approval, with the simulated ERP numbers (D67, as an activity round).
        x.postingSets.push(rebatePostingSet(preview, { setId: `STL-${x.id}-A${attempt}`, settlement: x, attempt, parkStatus: "parked", parkedAt: s.nowIso(), postedAt: null, postedById: null, customerAccount: a.settlementAccount }));
        Object.assign(x, { financeComments: text(comments), reviewedById: byPersonId, reviewedAt: s.nowIso() });
        enterReb(x, "REB.POST_APPR");
        log(w, s.nowIso(), human(byPersonId), "rebate.reviewed", { kind: "rebateSettlement", id }, `${x.id} reviewed: ${preview.documents.length} documents parked for ${formatAed(preview.totals.gross)} (attempt ${attempt}); posting approval next`, text(comments));
        return copyOf(x);
      }),

    decideSettlement: async (id, { byPersonId, decision, note }) =>
      s.write([...SETTLEMENT_COLLECTIONS], (w) => {
        const x = findSettlement(w, id);
        if (x.stageCode !== "REB.POST_APPR") refuse(`${x.id} is at ${rebateStageName(x.stageCode)}: posting approval happens at ${rebateStageName("REB.POST_APPR")}.`);
        mustRole(w, byPersonId, ["finance"], "approve a rebate posting");
        const set = x.postingSets.at(-1);
        if (set === undefined || set.parkStatus !== "parked") refuse(`${x.id} has no parked posting set.`);
        if (decision === "approve") {
          const posted = { ...set, parkStatus: "posted" as const, postedAt: s.nowIso(), postedById: byPersonId, idempotencyKey: set.idempotencyKey.replace(/:park$/, ":post"), lines: set.lines.map((l) => ({ ...l, status: "posted" as const })) };
          x.postingSets[x.postingSets.length - 1] = posted;
          Object.assign(x, { erpDocNumbers: posted.erpDocNumbers, postedAt: posted.postedAt });
          enterReb(x, "REB.ERP");
          log(w, s.nowIso(), human(byPersonId), "rebate.posting_approved", { kind: "rebateSettlement", id }, `${x.id} posting approved: ${posted.lines.length} documents posted to the simulated ERP (${posted.erpDocNumbers ?? ""}); ERP posting completes when the references return`, text(note));
        } else {
          if (text(note) === null) invalid("Say why it goes back to finance review.");
          x.postingSets[x.postingSets.length - 1] = { ...set, parkStatus: "reversed", reversed: true, reversalReason: text(note), reversedAt: s.nowIso(), lines: set.lines.map((l) => ({ ...l, status: "reversed" as const })) };
          enterReb(x, "REB.FIN");
          log(w, s.nowIso(), human(byPersonId), "rebate.sent_back", { kind: "rebateSettlement", id }, `${x.id} sent back to finance review: the parked set was reversed, nothing posted`, text(note));
        }
        return copyOf(x);
      }),

    completeSettlement: async (id, { byPersonId }) =>
      s.write([...SETTLEMENT_COLLECTIONS], (w) => {
        const x = findSettlement(w, id);
        if (x.stageCode !== "REB.ERP") refuse(`${x.id} is at ${rebateStageName(x.stageCode)}: ERP posting completes at ${rebateStageName("REB.ERP")}.`);
        mustRole(w, byPersonId, ["finance"], "complete the ERP posting");
        for (const r of w.rebateAccruals) if (x.accrualIds.includes(r.id)) r.status = "settled";
        enterReb(x, "REB.DONE");
        log(w, s.nowIso(), human(byPersonId), "rebate.settled", { kind: "rebateSettlement", id }, `${x.id} completed: the simulated ERP references are back (${x.erpDocNumbers ?? ""}); ${x.accrualIds.length} accruals settled`);
        return copyOf(x);
      })
  };
}
