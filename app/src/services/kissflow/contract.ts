// The Kissflow contract check (npm run kf:contract): every services write once, on [TEST] records, through the real
// Kissflow services, so each write is saved to Kissflow and read back by the writer. Nothing is deleted: the [TEST]
// process items that are still open at the end are rejected, and the reader leaves every [TEST] row (and every row
// that points at one) out of the world. Not imported by the app; the CLI is scripts/kf-contract.ts and a test
// rehearses the whole run on the simulated Kissflow (contract.test.ts).
//
// Two writes touch real records, with nothing changed: agents.updatePolicy re-saves a policy with its own values and
// config.setPolicy re-saves a configuration policy key with its own value; their activity rows are the real rows a run
// adds. Everything else lives on records created by the run (configuration: a [TEST] legal entity, saved, edited,
// retired and brought back, and a [TEST] notice in the outbox).
import { actorsOfRecord, authorityForPromotion, deductionClaimers, levelOfStage, stageAssignees, verifyApproval } from "@/domain/engines";
import type { ActivityStageCode, Actor, Promotion, TradeActivity, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { FLOWS, type FlowKey } from "./flows";
import { hydrate, noSeriesCache } from "./hydrate";
import { createKissflowServices, type KissflowServices } from "./index";
import type { KfTransport } from "./transport";

export type ContractOutcome = "ok" | "failed" | "blocked";
export interface ContractResult {
  write: string;
  outcome: ContractOutcome;
  detail: string;
  ms: number;
}

interface Ctx {
  svc: KissflowServices;
  w: World;
  stamp: string;
  nowIso: string;
  v: Record<string, string>;
  /** [TEST] process items the run created, for the clean-up. */
  items: Array<{ flow: FlowKey; key: string }>;
}

interface Step {
  write: string;
  needs: string[];
  run(c: Ctx): Promise<string | void>;
}

const human = (personId: string): Actor => ({ kind: "human", personId });
const person = (w: World, role: string) => w.people.find((p) => p.role === role)?.id ?? "";

/** The [TEST] promotion's plan: an approved envelope, one of its brands, and a spend that needs the authority step. */
function planFor(c: Ctx, name: string, needAuthority: boolean) {
  const { w } = c;
  const env = w.supportEnvelopes.find((e) => e.status === "approved" && e.periodEnd > c.nowIso && e.brandIds.length > 0) ?? w.supportEnvelopes[0];
  if (env === undefined) throw new Error("no approved envelope to plan against");
  const brandId = env.brandIds[0] as string;
  const brand = w.brands.find((b) => b.id === brandId);
  const sku = w.skus.find((s) => s.brandId === brandId);
  const partner = w.retailPartners[0];
  if (brand === undefined || sku === undefined || partner === undefined) throw new Error("no brand, SKU or partner for the plan");
  const start = env.periodStart > c.nowIso ? env.periodStart : addDays(`${c.nowIso.slice(0, 10)}T00:00:00+04:00`, 7);
  const end = addDays(start, 10) < env.periodEnd ? addDays(start, 10) : env.periodEnd;
  const lines = (qty: number) => [{ mechanicId: "mech-price-off", skuId: sku.id, storeId: null, plannedQty: qty, unitRate: 10, targetQty: null, note: null }];
  let qty = 100;
  for (const q of [100, 5_000, 20_000, 60_000, 120_000]) {
    qty = q;
    const probe = { plannedSpend: q * 10, mechanicIds: ["mech-price-off"], partnerId: partner.id } as Pick<Promotion, "plannedSpend" | "mechanicIds" | "partnerId">;
    if ((authorityForPromotion(probe, w).authorityRequired === 1) === needAuthority) break;
  }
  // The legacy storyline advances P1 to review: on the trade-activity graph the Review step runs only for a type that has it.
  const type = w.activityTypes.find((t) => t.status === "active" && t.optionalSteps.includes("review"));
  return {
    name: `[TEST] ${name} ${c.stamp}`, brandId, partnerId: partner.id, envelopeId: env.id, ownerId: person(w, "trade"), start, end, seasonalWindowId: null, objective: "[TEST] kf:contract run",
    successMetric: "[TEST]", lines: lines(qty), ...(type !== undefined ? { activity: { activityTypeId: type.id } } : {})
  };
}

/**
 * The [TEST] trade activity's plan: the same envelope and brand as the promotion plan, a customer account that engages
 * through the portal when there is one, an activity type that runs readiness and review, and principal co-funding
 * below 100% (the principal step), so one activity walks every Phase 2 stage.
 */
function activityPlanFor(c: Ctx, name: string) {
  const base = planFor(c, name, false);
  const partner = c.w.retailPartners.find((r) => r.engagement === "portal" && r.legalEntityId !== undefined) ?? c.w.retailPartners.find((r) => r.id === base.partnerId);
  const type = c.w.activityTypes.find((t) => t.status === "active" && t.optionalSteps.includes("readiness") && t.optionalSteps.includes("review")) ?? c.w.activityTypes.find((t) => t.status === "active");
  return { ...base, partnerId: partner?.id ?? base.partnerId, activity: { activityTypeId: type?.id, cofundingPct: 60, principalReference: `[TEST]-REF-${c.stamp}`, supportingDocumentRef: "[TEST] plan.pdf" } };
}

const codeOf = async (c: Ctx, id: string): Promise<ActivityStageCode | undefined> => (await c.svc.tradeActivities.get(id))?.tradeActivity.stageCode;
const isApproval = (code: ActivityStageCode | undefined) => code === "ACT.FUNDS" || code === "ACT.PRE" || (code !== undefined && levelOfStage(code) !== null);

/** Approves a [TEST] activity until it leaves funds review, the pre-agreement and the levels; each time by someone who may. */
async function approveThrough(c: Ctx, id: string): Promise<string[]> {
  const done: string[] = [];
  for (let guard = 0; guard < 12; guard++) {
    const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
    const code = p.tradeActivity.stageCode;
    if (!isApproval(code)) return done;
    const w = c.svc.debugWorld();
    const people = stageAssignees(p, w).personIds;
    const who = levelOfStage(code) !== null ? people.find((x) => verifyApproval(p, w, x).allowed) : people.find((x) => x !== p.ownerId);
    if (who === undefined) throw new Error(`nobody may approve ${id} at ${code}`);
    await c.svc.tradeActivities.approve(id, { byPersonId: who, note: "[TEST] approved by the contract run" });
    done.push(code);
  }
  throw new Error(`${id} did not leave the approval steps`);
}

export const CONTRACT_STEPS: Step[] = [
  // ── envelopes: a [TEST] new-envelope request, submitted, then rejected (its Requested envelope row is never approved)
  { write: "envelopes.createRequest", needs: [], async run(c) {
    const env = c.w.supportEnvelopes.find((e) => e.status === "approved");
    const r = await c.svc.envelopes.createRequest({ kind: "new", principalId: env?.principalId ?? "", envelopeId: null, name: `[TEST] Envelope request ${c.stamp}`, amount: 1_000, brandIds: env?.brandIds.slice(0, 1) ?? [], periodStart: env?.periodStart ?? c.nowIso, periodEnd: env?.periodEnd ?? c.nowIso, objective: "[TEST] kf:contract run", requestedById: person(c.w, "finance") }, human(person(c.w, "finance")));
    c.v.er = r.id;
    c.items.push({ flow: "envelopeRequest", key: r.id });
    return r.id;
  } },
  { write: "envelopes.submitRequest", needs: ["er"], async run(c) { await c.svc.envelopes.submitRequest(c.v.er as string, human(person(c.w, "finance"))); } },
  { write: "envelopes.decideRequest", needs: ["er"], async run(c) { await c.svc.envelopes.decideRequest(c.v.er as string, { decision: "rejected", byPersonId: person(c.w, "principal"), note: "[TEST] rejected by the contract run" }); } },
  // ── promotions: P1 walks into execution on its own steps; P2 is discarded by an agent undo; P3 is withdrawn at funds review
  { write: "promotions.createDraft", needs: [], async run(c) {
    // P1 engages its customer through the portal and runs readiness: the terms are accepted at the customer's acceptance step.
    const p1 = await c.svc.promotions.createDraft(activityPlanFor(c, "Contract promotion"), human(person(c.w, "trade")));
    const p2 = await c.svc.promotions.createDraft(planFor(c, "Contract draft to discard", false), human(person(c.w, "trade")));
    const p3 = await c.svc.promotions.createDraft(planFor(c, "Contract promotion to reject", false), human(person(c.w, "trade")));
    Object.assign(c.v, { p1: p1.id, p2: p2.id, p3: p3.id });
    c.items.push({ flow: "promotion", key: p1.id }, { flow: "promotion", key: p2.id }, { flow: "promotion", key: p3.id });
    return `${p1.id}, ${p2.id}, ${p3.id}`;
  } },
  { write: "promotions.updateDraft", needs: ["p1"], async run(c) {
    await c.svc.promotions.updateDraft(c.v.p1 as string, { objective: "[TEST] kf:contract run, edited" }, human(person(c.w, "trade")));
    await c.svc.promotions.updateDraft(c.v.p1 as string, { agreeProposal: true, partnerCommitment: "[TEST] gondola ends" }, human(person(c.w, "trade")));
  } },
  { write: "promotions.setHold", needs: ["p1"], async run(c) {
    await c.svc.promotions.setHold(c.v.p1 as string, { hold: true, reason: "[TEST] hold", by: { kind: "agent", agent: "budget_guardian" } });
    await c.svc.promotions.setHold(c.v.p1 as string, { hold: false, reason: "[TEST] release", by: human(person(c.w, "finance")) });
  } },
  // P1 and P3 move on their own steps (D62, fix-1): the legacy submit / funds / authority / reject writes are gone.
  { write: "tradeActivities.submit (P1 through approval)", needs: ["p1"], async run(c) {
    const id = c.v.p1 as string;
    await c.svc.tradeActivities.submit(id, { byPersonId: person(c.w, "trade") });
    c.v.submitted = "1";
    const passed = await approveThrough(c, id);
    if ((await codeOf(c, id)) === "ACT.PRINCIPAL") {
      const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
      await c.svc.tradeActivities.principalDecide(id, { byPersonId: stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "", decision: "approve" });
      passed.push("ACT.PRINCIPAL", ...(await approveThrough(c, id)));
    }
    const code = await codeOf(c, id);
    if (code === "ACT.APPROVED") c.v.approved = "1";
    return `approved ${passed.join(", ") || "nothing"}; now at ${code ?? "?"}`;
  } },
  { write: "tradeActivities.withdraw (P3 at funds review)", needs: ["p3"], async run(c) {
    await c.svc.tradeActivities.submit(c.v.p3 as string, { byPersonId: person(c.w, "trade") });
    await c.svc.tradeActivities.withdraw(c.v.p3 as string, { byPersonId: person(c.w, "trade"), note: "[TEST] withdrawn by the contract run" });
  } },
  // ── trade activities (rebase T2.3): A1 walks the Phase 2 graph; A2 is submitted and withdrawn; A3 stays a draft and is retired
  { write: "tradeActivities.create", needs: [], async run(c) {
    const owner = human(person(c.w, "trade"));
    const a1 = await c.svc.tradeActivities.create(activityPlanFor(c, "Contract activity"), owner);
    const a2 = await c.svc.tradeActivities.create(activityPlanFor(c, "Contract activity to withdraw"), owner);
    const a3 = await c.svc.tradeActivities.create(activityPlanFor(c, "Contract draft to retire"), owner);
    Object.assign(c.v, { a1: a1.id, a2: a2.id, a3: a3.id });
    c.items.push({ flow: "promotion", key: a1.id }, { flow: "promotion", key: a2.id }, { flow: "promotion", key: a3.id });
    return `${a1.id}, ${a2.id}, ${a3.id}`;
  } },
  { write: "tradeActivities.update", needs: ["a1"], async run(c) { await c.svc.tradeActivities.update(c.v.a1 as string, { objective: "[TEST] kf:contract run, edited" }, { byPersonId: person(c.w, "trade") }); } },
  { write: "tradeActivities.submit", needs: ["a1"], async run(c) {
    const p = await c.svc.tradeActivities.submit(c.v.a1 as string, { byPersonId: person(c.w, "trade") });
    c.v.a1submitted = "1";
    return `routed: ${p.tradeActivity.routing?.explanation || "no level runs"}; now at ${p.tradeActivity.stageCode}`;
  } },
  // P10 on the live graph: at the first approval step the header is read-only. The services refuse first (nothing
  // sent); then the raw assignee route is tried and must answer 400 050313 naming the field, landing nothing.
  { write: "tradeActivities.approve (P10 step permissions)", needs: ["a1submitted"], async run(c) {
    const id = c.v.a1 as string;
    let code = await codeOf(c, id);
    if (code === "ACT.L1" || code === "ACT.L1_OD") {
      // Level 1 co-authors the header: its approver of record approves, and the check runs at level 2 (Remarks only).
      const at1 = (await c.svc.tradeActivities.get(id)) as TradeActivity;
      const w = c.svc.debugWorld();
      const approver = stageAssignees(at1, w).personIds.find((x) => verifyApproval(at1, w, x).allowed);
      if (approver !== undefined) await c.svc.tradeActivities.approve(id, { byPersonId: approver, note: "[TEST] approved by the contract run" });
      code = await codeOf(c, id);
    }
    if (!isApproval(code) || code === "ACT.L1" || code === "ACT.L1_OD") return `skipped: ${id} is at ${code ?? "?"}, where no read-only approval step can be tried`;
    const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
    const holder = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? person(c.w, "finance");
    const refused = await c.svc.tradeActivities.update(id, { objective: "[TEST] P10" }, { byPersonId: holder }).then(() => false, () => true);
    if (!refused) throw new Error(`the services let ${holder} edit the header at ${code}`);
    const ids = c.svc.connection().hydrated.ids;
    const itemId = ids.byBusinessId.promotion.get(id) as string;
    const aiid = ids.activityInstance.get(itemId) as string;
    const answer = await c.svc.connection().transport.api("POST", `/process/2/{acc}/${FLOWS.promotion.id}/${itemId}/${aiid}`, { Objective: "[TEST] P10 write outside the step's rights" }).then(() => "accepted", (e: unknown) => (e instanceof Error ? e.message : String(e)));
    if (!/050313|PermissionDeniedToUpdate/.test(answer) || !/Objective/.test(answer)) throw new Error(`Kissflow did not refuse Objective at ${code}: ${answer}`);
    return `refused at ${code}: ${answer.slice(0, 120)}`;
  } },
  { write: "tradeActivities.sendBack", needs: ["a1submitted"], async run(c) {
    const id = c.v.a1 as string;
    const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
    const code = p.tradeActivity.stageCode;
    if (!isApproval(code)) return `skipped: ${id} is at ${code}`;
    const holder = stageAssignees(p, c.svc.debugWorld()).personIds.find((x) => x !== p.ownerId) ?? "";
    await c.svc.tradeActivities.sendBack(id, { byPersonId: holder, note: "[TEST] sent back by the contract run", to: "ACT.REQ" });
    await c.svc.tradeActivities.submit(id, { byPersonId: person(c.w, "trade") });
    return `sent back from ${code} to Request and resubmitted`;
  } },
  { write: "tradeActivities.escalate", needs: ["a1submitted"], async run(c) {
    const id = c.v.a1 as string;
    for (let guard = 0; guard < 4 && ((await codeOf(c, id)) === "ACT.FUNDS" || (await codeOf(c, id)) === "ACT.PRE"); guard++) {
      const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
      await c.svc.tradeActivities.approve(id, { byPersonId: stageAssignees(p, c.svc.debugWorld()).personIds.find((x) => x !== p.ownerId) ?? "", note: "[TEST] approved by the contract run" });
    }
    const code = await codeOf(c, id);
    if (code === undefined || levelOfStage(code) === null || levelOfStage(code)?.overdue === true) return `skipped: ${id} is not at a level (${code ?? "?"})`;
    // The level was just entered: the Deadline Shepherd would wait for the deadline; an administrator escalates early.
    const p = await c.svc.tradeActivities.escalate(id, { by: human(person(c.w, "admin")), early: true });
    return `moved to ${p.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.approve", needs: ["a1submitted"], async run(c) {
    const passed = await approveThrough(c, c.v.a1 as string);
    c.v.a1approved = "1";
    return `approved ${passed.join(", ") || "nothing (no approval step ran)"}; now at ${(await codeOf(c, c.v.a1 as string)) ?? "?"}`;
  } },
  { write: "tradeActivities.principalDecide", needs: ["a1approved"], async run(c) {
    const id = c.v.a1 as string;
    const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
    if (p.tradeActivity.stageCode !== "ACT.PRINCIPAL") return `skipped: the principal step does not run for ${id} (${p.tradeActivity.stageCode})`;
    const contact = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "";
    // The return loop: disputed, resubmitted, the levels again, then approved.
    await c.svc.tradeActivities.principalDecide(id, { byPersonId: contact, decision: "dispute", reason: "[TEST] returned by the contract run" });
    await c.svc.tradeActivities.submit(id, { byPersonId: person(c.w, "trade") });
    await approveThrough(c, id);
    await c.svc.tradeActivities.principalDecide(id, { byPersonId: contact, decision: "approve" });
    return `returned, resubmitted, approved; now at ${(await codeOf(c, id)) ?? "?"}`;
  } },
  { write: "tradeActivities.hold", needs: ["a1approved"], async run(c) {
    if ((await codeOf(c, c.v.a1 as string)) !== "ACT.APPROVED") return `skipped: ${c.v.a1 as string} is not at Approved`;
    await c.svc.tradeActivities.hold(c.v.a1 as string, { byPersonId: person(c.w, "trade"), reason: "[TEST] held by the contract run" });
    c.v.a1held = "1";
  } },
  { write: "tradeActivities.resume", needs: ["a1held"], async run(c) { await c.svc.tradeActivities.resume(c.v.a1 as string, { byPersonId: person(c.w, "trade") }); } },
  { write: "tradeActivities.confirm", needs: ["a1approved"], async run(c) {
    if ((await codeOf(c, c.v.a1 as string)) !== "ACT.APPROVED") return `skipped: ${c.v.a1 as string} is not at Approved`;
    const p = await c.svc.tradeActivities.confirm(c.v.a1 as string, { byPersonId: person(c.w, "trade") });
    return `agreement issued; now at ${p.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.accept", needs: ["a1approved"], async run(c) {
    const p = (await c.svc.tradeActivities.get(c.v.a1 as string)) as TradeActivity;
    if (p.tradeActivity.stageCode !== "ACT.ACCEPT") return `skipped: customer acceptance does not run for ${p.id} (${p.tradeActivity.stageCode})`;
    const contact = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "";
    return `now at ${(await c.svc.tradeActivities.accept(p.id, { byPersonId: contact })).tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.confirmReady", needs: ["a1approved"], async run(c) {
    const p = (await c.svc.tradeActivities.get(c.v.a1 as string)) as TradeActivity;
    if (p.tradeActivity.stageCode !== "ACT.READY") return `skipped: readiness does not run for ${p.id} (${p.tradeActivity.stageCode})`;
    return `now at ${(await c.svc.tradeActivities.confirmReady(p.id, { byPersonId: p.ownerId })).tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.withdraw", needs: ["a2"], async run(c) {
    await c.svc.tradeActivities.submit(c.v.a2 as string, { byPersonId: person(c.w, "trade") });
    await c.svc.tradeActivities.withdraw(c.v.a2 as string, { byPersonId: person(c.w, "trade"), note: "[TEST] withdrawn by the contract run" });
  } },
  { write: "tradeActivities.retire", needs: ["a3"], async run(c) { await c.svc.tradeActivities.retire(c.v.a3 as string, { byPersonId: person(c.w, "trade"), note: "[TEST] retired by the contract run" }); } },
  // ── execution on P1
  { write: "execution.generateTerms", needs: ["approved"], async run(c) { c.v.tt = (await c.svc.execution.generateTerms(c.v.p1 as string, human(person(c.w, "trade")))).id; } },
  { write: "execution.sendTerms", needs: ["tt"], async run(c) {
    await c.svc.execution.sendTerms(c.v.tt as string, human(person(c.w, "trade")));
    // As the Terms panel does for a portal customer: sending issues the agreement, on to the customer's acceptance.
    const p = (await c.svc.tradeActivities.get(c.v.p1 as string)) as TradeActivity;
    if (p.tradeActivity.stageCode === "ACT.APPROVED" && p.tradeActivity.customerEngagement === "portal") await c.svc.tradeActivities.confirm(p.id, { byPersonId: person(c.w, "trade") });
    return `P1 at ${(await codeOf(c, p.id)) ?? "?"}`;
  } },
  { write: "execution.acceptTerms", needs: ["tt"], async run(c) {
    const p = (await c.svc.tradeActivities.get(c.v.p1 as string)) as TradeActivity;
    const contact = p.tradeActivity.stageCode === "ACT.ACCEPT" ? (stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? person(c.w, "retail")) : person(c.w, "retail");
    await c.svc.execution.acceptTerms(c.v.tt as string, { byPersonId: contact, slotsCommitted: "[TEST] gondola ends" });
    const rows = await c.svc.execution.readiness({ promotionId: c.v.p1 as string });
    c.v.rd = rows[0]?.id ?? "";
  } },
  { write: "execution.confirmReadiness", needs: ["rd"], async run(c) { await c.svc.execution.confirmReadiness(c.v.rd as string, { byPersonId: person(c.w, "retail"), confirmedQty: 10 }); } },
  { write: "execution.recordReceipt", needs: ["rd"], async run(c) { await c.svc.execution.recordReceipt(c.v.rd as string, { byPersonId: person(c.w, "retail"), receivedQty: 10 }); } },
  { write: "tradeActivities.confirm (P1 into execution)", needs: ["rd"], async run(c) {
    const id = c.v.p1 as string;
    const owner = person(c.w, "trade");
    for (let guard = 0; guard < 6; guard++) {
      const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
      const code = p.tradeActivity.stageCode;
      const holder = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? owner;
      if (code === "ACT.EXEC") break;
      if (code === "ACT.APPROVED") await c.svc.tradeActivities.confirm(id, { byPersonId: owner });
      else if (code === "ACT.ACCEPT") await c.svc.tradeActivities.accept(id, { byPersonId: holder });
      else if (code === "ACT.READY") await c.svc.tradeActivities.confirmReady(id, { byPersonId: owner });
      else throw new Error(`${id} stopped at ${code} on its way to execution`);
    }
    c.v.executing = "1";
    return `now at ${(await codeOf(c, id)) ?? "?"}`;
  } },
  { write: "execution.scheduleVisit", needs: ["executing"], async run(c) {
    const p = await c.svc.promotions.get(c.v.p1 as string);
    const v = await c.svc.execution.scheduleVisit({ promotionId: c.v.p1 as string, storeId: p?.storeIds[0] ?? "", merchandiserId: person(c.w, "field"), scheduledFor: addDays(c.nowIso, 1) }, human(person(c.w, "trade")));
    c.v.visit = v.id;
  } },
  { write: "execution.nudgeVisit", needs: ["visit"], async run(c) { await c.svc.execution.nudgeVisit(c.v.visit as string, { agent: "evidence_chaser", text: "[TEST] nudge" }); } },
  { write: "execution.logUpdate", needs: ["visit"], async run(c) { await c.svc.execution.logUpdate(c.v.visit as string, { byPersonId: person(c.w, "field"), text: "[TEST] update", issue: null }); } },
  { write: "execution.recordVisit", needs: ["visit"], async run(c) { await c.svc.execution.recordVisit(c.v.visit as string, { byPersonId: person(c.w, "field"), checklist: [{ label: "Display built", done: true }], note: "[TEST] visit" }); } },
  { write: "execution.addEvidence", needs: ["visit"], async run(c) {
    const p = await c.svc.promotions.get(c.v.p1 as string);
    const store = c.w.stores.find((s) => s.id === p?.storeIds[0]);
    const e = await c.svc.execution.addEvidence({ visitId: c.v.visit as string, promotionId: c.v.p1 as string, storeId: store?.id ?? "", capturedBy: { kind: "field", personId: person(c.w, "field") }, lat: store?.lat ?? 25.2, lng: store?.lng ?? 55.3, geofence: "inside", photo: { kind: "illustration", seed: "test", display: true, priceTag: "promo", brandHue: 150 }, verdicts: [], source: "pending", aiConfidence: null }, human(person(c.w, "field")));
    c.v.ev = e.id;
  } },
  { write: "execution.overrideVerdict", needs: ["ev"], async run(c) { await c.svc.execution.overrideVerdict(c.v.ev as string, { byPersonId: person(c.w, "trade"), check: "display", state: "pass", note: "[TEST] override" }); } },
  // ── claims, disputes, settlements on a [TEST] claim against P1
  { write: "claims.ingestDocument", needs: ["executing"], async run(c) {
    const p = await c.svc.promotions.get(c.v.p1 as string);
    const line = (await c.svc.promotions.lines(c.v.p1 as string))[0];
    const cl = await c.svc.claims.ingestDocument({ documentNumber: `[TEST]-CLM-${c.stamp}`, partnerId: p?.partnerId ?? "", principalId: p?.principalId ?? "", promotionId: c.v.p1 as string, format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "[TEST] claim.xlsx", documentTotal: 2_000, intakeConfidence: 0.99, intakeSource: "manual", lines: [{ promotionLineIds: line ? [line.id] : [], mechanicId: line?.mechanicId ?? "mech-price-off", skuId: line?.skuId ?? null, storeIds: [], description: "[TEST] line", retailerRef: `[TEST]-${c.stamp}-1`, periodStart: p?.start ?? c.nowIso, periodEnd: p?.end ?? c.nowIso, claimedQty: 200, claimedAmount: 2_000 }] }, human(person(c.w, "claims")));
    c.v.claim = cl.id;
    c.v.line = `${cl.id}-L1`;
    c.items.push({ flow: "claim", key: cl.id });
  } },
  { write: "claims.recordMatch", needs: ["line"], async run(c) { await c.svc.claims.recordMatch({ claimLineId: c.v.line as string, promotionLineIds: [], erpInvoiceIds: [], evidenceIds: [], duplicateOfLineId: null, agentDecision: null, agentRunId: null, explanationId: null }, human(person(c.w, "claims"))); } },
  { write: "claims.decideLine", needs: ["line"], async run(c) {
    await c.svc.claims.decideLine({ lineId: c.v.line as string, action: "accept", amount: 1_000, by: human(person(c.w, "claims")) });
    const d = await c.svc.claims.decideLine({ lineId: c.v.line as string, action: "dispute", amount: 500, by: human(person(c.w, "claims")), note: "[TEST] dispute", dispute: { reason: "over_claim", slaDays: 10 } });
    c.v.dsp = d.dispute?.id ?? "";
  } },
  { write: "settlements.approve", needs: ["line"], async run(c) {
    c.v.stl1 = (await c.svc.settlements.approve({ claimId: c.v.claim as string, allocations: [{ lineId: c.v.line as string, amount: 400 }], by: human(person(c.w, "claims")) })).settlement.id;
    c.v.stl2 = (await c.svc.settlements.approve({ claimId: c.v.claim as string, allocations: [{ lineId: c.v.line as string, amount: 300 }], by: human(person(c.w, "claims")) })).settlement.id;
  } },
  { write: "settlements.markPosted", needs: ["stl2"], async run(c) { await c.svc.settlements.markPosted(c.v.stl2 as string, human(person(c.w, "claims"))); } },
  { write: "settlements.reverse", needs: ["stl1"], async run(c) { await c.svc.settlements.reverse(c.v.stl1 as string, human(person(c.w, "claims"))); } },
  { write: "disputes.move", needs: ["dsp"], async run(c) { await c.svc.disputes.move(c.v.dsp as string, "with_retailer", human(person(c.w, "claims"))); } },
  { write: "disputes.respond", needs: ["dsp"], async run(c) { await c.svc.disputes.respond(c.v.dsp as string, { by: human(person(c.w, "retail")), body: "[TEST] response" }); } },
  { write: "learning.saveAiOutput", needs: ["dsp"], async run(c) {
    const o = await c.svc.learning.saveAiOutput({ kind: "dispute_letter", recordRef: { kind: "dispute", id: c.v.dsp as string }, tag: "AI", state: "ready", model: "[TEST]", basis: "[TEST] kf:contract", generatedAt: c.nowIso, text: "[TEST] letter", textAr: null }, human(person(c.w, "claims")));
    c.v.letter = o.id;
  } },
  { write: "disputes.attachLetter", needs: ["letter"], async run(c) { await c.svc.disputes.attachLetter(c.v.dsp as string, c.v.letter as string, human(person(c.w, "claims"))); } },
  { write: "disputes.resolve", needs: ["dsp"], async run(c) {
    await c.svc.disputes.resolve(c.v.dsp as string, { byPersonId: person(c.w, "claims"), recovered: 500, accepted: 0, writtenOff: 0, note: "[TEST] resolved" });
    // The last undecided amount is written off: the claim closes (Validation → Write-off Approval → Settlement → Closed).
    await c.svc.claims.decideLine({ lineId: c.v.line as string, action: "write_off", amount: 500, by: human(person(c.w, "claims")), note: "[TEST] write-off" });
  } },
  // ── claim pack on P1, disputed by the principal, resolved, confirmed and paid
  { write: "claimPacks.draft", needs: ["executing"], async run(c) {
    const p = await c.svc.promotions.get(c.v.p1 as string);
    const pack = await c.svc.claimPacks.draft({ principalId: p?.principalId ?? "", promotionIds: [c.v.p1 as string], cadence: "per_promotion", periodStart: p?.start ?? c.nowIso, periodEnd: p?.end ?? c.nowIso, narrativeId: null }, { kind: "agent", agent: "principal_reporter" });
    c.v.pack = pack.id;
    c.items.push({ flow: "claimPack", key: pack.id });
  } },
  { write: "claimPacks.submit", needs: ["pack"], async run(c) { await c.svc.claimPacks.submit(c.v.pack as string, { byPersonId: person(c.w, "claims"), amount: 1_000 }); } },
  { write: "claimPacks.dispute", needs: ["pack"], async run(c) {
    const d = await c.svc.claimPacks.dispute(c.v.pack as string, { byPersonId: person(c.w, "principal"), amount: 100, reason: "missing_evidence", body: "[TEST] pack dispute", slaDays: 10 });
    await c.svc.disputes.resolve(d.id, { byPersonId: person(c.w, "claims"), recovered: 0, accepted: 100, writtenOff: 0, note: "[TEST] resolved" });
  } },
  { write: "claimPacks.confirm", needs: ["pack"], async run(c) { await c.svc.claimPacks.confirm(c.v.pack as string, { byPersonId: person(c.w, "principal") }); } },
  { write: "claimPacks.recordPayment", needs: ["pack"], async run(c) { await c.svc.claimPacks.recordPayment(c.v.pack as string, { byPersonId: person(c.w, "principal"), amount: 1_000, reference: `[TEST]-PAY-${c.stamp}`, proofDocumentName: "[TEST].pdf" }); } },
  // ── learning, agents, activity
  { write: "learning.finaliseScorecard", needs: ["sc"], async run(c) { await c.svc.learning.finaliseScorecard(c.v.sc as string, { byPersonId: person(c.w, "trade") }); } },
  { write: "agents.logRun", needs: ["p2"], async run(c) {
    const run = await c.svc.agents.logRun({ agent: "next_cycle_planner", trigger: { kind: "manual", event: "[TEST] kf:contract" }, inputs: {}, actions: ["[TEST] drafted"], recordsTouched: [{ kind: "promotion", id: c.v.p2 as string }], policyApplied: {}, confidence: null, outcome: "done", escalatedTo: null, undo: { kind: "discard_draft", target: { kind: "promotion", id: c.v.p2 as string } }, model: null, tokens: null, idempotencyKey: `[TEST]-${c.stamp}`, at: c.nowIso, note: "[TEST] kf:contract run" });
    c.v.run = run.id;
  } },
  { write: "agents.undo", needs: ["run"], async run(c) { await c.svc.agents.undo(c.v.run as string, { byPersonId: person(c.w, "trade") }); } },
  { write: "agents.updatePolicy", needs: [], async run(c) {
    const pol = c.w.agentPolicies[0];
    if (pol === undefined) throw new Error("no agent policy");
    await c.svc.agents.updatePolicy(pol.id, { byPersonId: person(c.w, "admin") || person(c.w, "trade"), values: {} });
    return `${pol.id}, unchanged`;
  } },
  { write: "activity.append", needs: ["p1"], async run(c) { await c.svc.activity.append({ actor: human(person(c.w, "trade")), action: "note.added", recordRef: { kind: "promotion", id: c.v.p1 as string }, summary: "[TEST] kf:contract note", note: null }); } },
  // ── editable masters (rebase T1.4): a principal's reporting note edited, then put back as it was
  { write: "masters.update", needs: [], async run(c) {
    const pr = c.w.principals[0];
    if (pr === undefined) throw new Error("no principal");
    const by = { byPersonId: person(c.w, "admin") || person(c.w, "trade") };
    await c.svc.masters.update("principals", pr.id, { reportingExpectation: `${pr.reportingExpectation} [TEST] ${c.stamp}` }, { ...by, note: "[TEST] kf:contract" });
    await c.svc.masters.update("principals", pr.id, { reportingExpectation: pr.reportingExpectation }, { ...by, note: "[TEST] kf:contract, put back" });
    return `${pr.id}, put back`;
  } },
  // ── configuration (rebase T1.3): a [TEST] legal entity on an existing tax class, and a [TEST] notice
  { write: "config.save", needs: [], async run(c) {
    const tax = c.w.taxClasses.find((t) => t.status === "active");
    if (tax === undefined) throw new Error("no tax class in Kissflow yet (the configuration seed, plan T1.5, adds them)");
    const by = { byPersonId: person(c.w, "admin") || person(c.w, "trade") };
    const le = await c.svc.config.save("legalEntities", { code: `TST-${c.stamp}`, name: `[TEST] Contract entity ${c.stamp}`, country: tax.country, currency: "AED", defaultTaxClass: tax.classCode, status: "active" }, by);
    await c.svc.config.save("legalEntities", { ...le, name: `[TEST] Contract entity ${c.stamp}, edited` }, by);
    c.v.le = le.id;
    return le.id;
  } },
  { write: "config.retire", needs: ["le"], async run(c) { await c.svc.config.retire("legalEntities", c.v.le as string, { byPersonId: person(c.w, "admin") || person(c.w, "trade"), note: "[TEST] retired by the contract run" }); } },
  { write: "config.restore", needs: ["le"], async run(c) {
    const by = { byPersonId: person(c.w, "admin") || person(c.w, "trade") };
    await c.svc.config.restore("legalEntities", c.v.le as string, { ...by, note: "[TEST] brought back by the contract run" });
    // End retired: the app hides [TEST] rows, but native Kissflow lookups list every Active entity.
    await c.svc.config.retire("legalEntities", c.v.le as string, { ...by, note: "[TEST] retired again at the end of the contract run" });
    return `${c.v.le as string}, retired again`;
  } },
  { write: "config.setPolicy", needs: [], async run(c) {
    const pol = c.w.policySettings.find((p) => !p.locked && p.key !== "routing.preset");
    if (pol === undefined) throw new Error("no configuration policy key in Kissflow yet (the configuration seed, plan T1.5, adds them)");
    await c.svc.config.setPolicy(pol.key, pol.value as never, { byPersonId: person(c.w, "admin") || person(c.w, "trade"), note: "[TEST] kf:contract, unchanged" });
    return `${pol.key}, unchanged`;
  } },
  { write: "config.logNotifications", needs: [], async run(c) {
    const [n] = await c.svc.config.logNotifications([{ ruleId: null, event: "submitted", recipientPersonId: person(c.w, "trade") || null, recipientLabel: "[TEST]", channel: "in_app", subject: `[TEST] Contract notice ${c.stamp}`, body: "[TEST] kf:contract run", record: { flow: "test", id: `[TEST]-${c.stamp}` }, at: c.nowIso, status: "sent" }], { kind: "agent", agent: "deadline_shepherd" });
    c.v.notice = n?.id ?? "";
    return n?.id;
  } },
  // ── Phase 3 (rebase T3.3): A4 walks Phase 2 into execution, then proof, a [TEST] deduction (intake → match → link →
  // close), finance review with parallel arms and re-approval, posting approval (park / post on the dataforms, a write
  // there refused, P10), ERP, the principal's routed dispute and acceptance, and review: it ends Completed.
  { write: "tradeActivities.submitProof", needs: [], async run(c) {
    const owner = person(c.w, "trade");
    const a4 = await c.svc.tradeActivities.create(activityPlanFor(c, "Contract Phase 3 activity"), human(owner));
    c.v.a4 = a4.id;
    c.items.push({ flow: "promotion", key: a4.id });
    await c.svc.tradeActivities.submit(a4.id, { byPersonId: owner });
    await approveThrough(c, a4.id);
    for (let guard = 0; guard < 6; guard++) {
      const p = (await c.svc.tradeActivities.get(a4.id)) as TradeActivity;
      const code = p.tradeActivity.stageCode;
      const holder = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? owner;
      if (code === "ACT.EXEC") break;
      if (code === "ACT.PRINCIPAL") await c.svc.tradeActivities.principalDecide(a4.id, { byPersonId: holder, decision: "approve" });
      else if (code === "ACT.APPROVED") await c.svc.tradeActivities.confirm(a4.id, { byPersonId: owner });
      else if (code === "ACT.ACCEPT") await c.svc.tradeActivities.accept(a4.id, { byPersonId: holder });
      else if (code === "ACT.READY") await c.svc.tradeActivities.confirmReady(a4.id, { byPersonId: owner });
      else throw new Error(`${a4.id} stopped at ${code} on its way to execution`);
    }
    const line = (await c.svc.promotions.lines(a4.id))[0];
    if (line === undefined) throw new Error(`${a4.id} has no line`);
    c.v.a4line = line.id;
    const p = await c.svc.tradeActivities.submitProof(a4.id, { byPersonId: owner, lines: [{ lineId: line.id, claimAmountGross: 105, customerInvoiceNo: `[TEST]-INV-${c.stamp}`, proofRef: "[TEST] proof.pdf" }] });
    c.v.a4exec = "1";
    return `${a4.id} at ${p.tradeActivity.stageCode}: line claim ${p.tradeActivity.finance.claimTotalGross ?? 0} incl. tax saved (the proof gate waits for the start date)`;
  } },
  { write: "tradeActivities.markProofOverdue", needs: ["a4exec"], async run(c) {
    const p = (await c.svc.tradeActivities.get(c.v.a4 as string)) as TradeActivity;
    const due = p.tradeActivity.proofDueAt ?? addDays(p.end, 5);
    if (Date.parse(due) >= Date.parse(c.nowIso)) return `skipped: proof on ${p.id} is due ${due.slice(0, 10)}, not overdue (the Deadline Shepherd moves it after that)`;
    return `now at ${(await c.svc.tradeActivities.markProofOverdue(p.id, { by: { kind: "agent", agent: "deadline_shepherd" } })).tradeActivity.stageCode}`;
  } },
  { write: "claims.intakeDeduction", needs: ["a4exec"], async run(c) {
    const p = (await c.svc.tradeActivities.get(c.v.a4 as string)) as TradeActivity;
    const line = (await c.svc.promotions.lines(p.id)).find((l) => l.id === c.v.a4line);
    const d = await c.svc.claims.intakeDeduction({
      documentNumber: `[TEST]-DED-${c.stamp}`, channel: "manual", partnerId: p.partnerId, principalId: p.principalId, statementAmount: 210, format: "pdf_deduction_note", language: "en", documentName: "[TEST] deduction.pdf",
      uploadedBy: human(person(c.w, "claims")), intakeConfidence: null, intakeSource: "manual",
      lines: [{ promotionLineIds: [], mechanicId: line?.mechanicId ?? "mech-price-off", skuId: line?.skuId ?? null, storeIds: [], description: "[TEST] deduction line", retailerRef: `[TEST]-DED-${c.stamp}-1`, periodStart: p.start, periodEnd: p.end, claimedQty: 21, claimedAmount: 210 }]
    }, human(person(c.w, "claims")));
    c.v.ded = d.id;
    c.items.push({ flow: "claim", key: d.id });
    return `${d.id} at ${d.deduction?.stageCode}`;
  } },
  { write: "claims.matchDeduction", needs: ["ded"], async run(c) {
    const d = await c.svc.claims.matchDeduction(c.v.ded as string, { by: human(person(c.w, "claims")), lines: [{ lineId: `${c.v.ded as string}-L1`, status: "matched", reason: "[TEST] matched by the contract run", promotionLineIds: [c.v.a4line as string] }], proposedActivityId: c.v.a4 as string });
    return `${d.deduction?.classification}; ${d.deduction?.matchedAmount} matched; now at ${d.deduction?.stageCode}`;
  } },
  { write: "claims.linkDeduction", needs: ["ded"], async run(c) {
    // Decision 28: the execution claim saved on A4 blocks the link (refused before anything is sent); the initiator
    // withdraws it (claim 0 clears the line claim), and then the link applies.
    const blocked = await c.svc.claims.linkDeduction(c.v.ded as string, { by: human(person(c.w, "claims")), activityId: c.v.a4 as string }).then(() => null, (e: unknown) => e);
    if (!(blocked instanceof Error) || !/already claimed through execution/i.test(blocked.message)) throw new Error("decision 28: the link should be refused while A4's execution claim stands");
    await c.svc.tradeActivities.submitProof(c.v.a4 as string, { byPersonId: person(c.w, "trade"), lines: [{ lineId: c.v.a4line as string, claimAmountGross: 0 }] });
    const r = await c.svc.claims.linkDeduction(c.v.ded as string, { by: human(person(c.w, "claims")), activityId: c.v.a4 as string });
    if (r.mode === "M2") c.v.m2 = "1";
    else c.v.a4fin = "1";
    return `${r.mode}: ${r.note}`;
  } },
  { write: "claims.applyLink", needs: ["ded"], async run(c) {
    if (c.v.m2 !== "1") return "skipped: the analyst's session holds the activity's step (M1, one-account), so the link applied at once";
    await c.svc.claims.applyLink(c.v.ded as string, { byPersonId: (await c.svc.tradeActivities.get(c.v.a4 as string))?.ownerId ?? "" });
    c.v.a4fin = "1";
  } },
  { write: "claims.closeDeduction", needs: ["ded", "a4fin"], async run(c) {
    // The analyst clears the matched line for posting first (the round settles accepted amounts).
    await c.svc.claims.decideLine({ lineId: `${c.v.ded as string}-L1`, action: "accept", amount: 210, by: human(person(c.w, "claims")), note: "[TEST] cleared by the contract run" });
    const r = await c.svc.claims.closeDeduction(c.v.ded as string, { byPersonId: person(c.w, "claims"), note: "[TEST] closed by the contract run" });
    return `now at ${r.claim.deduction?.stageCode}; ${r.disputes.length} dispute(s)`;
  } },
  { write: "tradeActivities.financeDecide", needs: ["a4fin"], async run(c) {
    const p = await c.svc.tradeActivities.financeDecide(c.v.a4 as string, { by: human(person(c.w, "claims")), decision: ["master_data_correction", "cofunding_change"], comments: "[TEST] co-funding and master data" });
    c.v.a4arms = "1";
    return `open in parallel: ${(p.tradeActivity.finance.openArms ?? []).join(" + ")}`;
  } },
  { write: "tradeActivities.financeReturn", needs: ["a4arms"], async run(c) {
    const p = await c.svc.tradeActivities.financeReturn(c.v.a4 as string, { byPersonId: (await c.svc.tradeActivities.get(c.v.a4 as string))?.ownerId ?? "", cofundingPct: 50, note: "[TEST] co-funding 50%" });
    return `R3 ${p.tradeActivity.finance.reapprovalR3Required ? "yes" : "no"}, R4 ${p.tradeActivity.finance.reapprovalR4Required ? "yes" : "no"}; open: ${(p.tradeActivity.finance.openArms ?? []).join(" + ")}`;
  } },
  { write: "tradeActivities.reapprove", needs: ["a4arms"], async run(c) {
    const done: string[] = [];
    for (let guard = 0; guard < 4; guard++) {
      const p = (await c.svc.tradeActivities.get(c.v.a4 as string)) as TradeActivity;
      const arm = (p.tradeActivity.finance.openArms ?? []).find((a) => /^ACT\.R\d$/.test(a));
      if (arm === undefined) break;
      const level = Number(arm.slice(-1));
      const w = c.svc.debugWorld();
      const who = p.tradeActivity.levels[level - 1]?.approverIds.find((x) => verifyApproval({ ...p, tradeActivity: { ...p.tradeActivity, cofundingPct: p.tradeActivity.cofundingInitial, stageCode: `ACT.L${level}` as ActivityStageCode } }, w, x).allowed);
      if (who === undefined) throw new Error(`nobody may re-approve level ${level}`);
      await c.svc.tradeActivities.reapprove(p.id, { byPersonId: who, note: "[TEST] re-approved by the contract run" });
      done.push(arm);
    }
    return done.length === 0 ? "skipped: no level of record re-approves (the arm closed at Finance return)" : `re-approved ${done.join(", ")}`;
  } },
  { write: "tradeActivities.reworkMasterData", needs: ["a4arms"], async run(c) {
    const p = await c.svc.tradeActivities.reworkMasterData(c.v.a4 as string, { byPersonId: (await c.svc.tradeActivities.get(c.v.a4 as string))?.ownerId ?? "", note: "[TEST] checked" });
    return `now at ${p.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.reworkProof", needs: ["a4arms"], async run(c) {
    const at = await codeOf(c, c.v.a4 as string);
    if (at !== "ACT.FIN") return `skipped: ${c.v.a4 as string} is at ${at ?? "?"}`;
    await c.svc.tradeActivities.financeDecide(c.v.a4 as string, { by: human(person(c.w, "claims")), decision: ["insufficient_proof", "send_to_posting"], comments: "[TEST] one more proof" });
    const p = await c.svc.tradeActivities.reworkProof(c.v.a4 as string, { byPersonId: (await c.svc.tradeActivities.get(c.v.a4 as string))?.ownerId ?? "", note: "[TEST] proof attached" });
    if (p.tradeActivity.stageCode === "ACT.POST_APPR") c.v.a4post = "1";
    return `now at ${p.tradeActivity.stageCode}; posting set ${p.tradeActivity.finance.postingSetId ?? "none"}`;
  } },
  // P10 at posting approval: every section is read-only; the raw assignee route must answer 400 050313 naming the field.
  { write: "tradeActivities.parkPosting (P10 at posting approval)", needs: ["a4post"], async run(c) {
    const ids = c.svc.connection().hydrated.ids;
    const itemId = ids.byBusinessId.promotion.get(c.v.a4 as string) as string;
    const aiid = ids.activityInstance.get(itemId) as string;
    const answer = await c.svc.connection().transport.api("POST", `/process/2/{acc}/${FLOWS.promotion.id}/${itemId}/${aiid}`, { Finance_Comments: "[TEST] P10 write at posting approval" }).then(() => "accepted", (e: unknown) => (e instanceof Error ? e.message : String(e)));
    if (!/050313|PermissionDeniedToUpdate/.test(answer) || !/Finance_Comments/.test(answer)) throw new Error(`Kissflow did not refuse Finance_Comments at posting approval: ${answer}`);
    return `refused at ACT.POST_APPR: ${answer.slice(0, 120)}`;
  } },
  { write: "tradeActivities.parkPosting", needs: ["a4post"], async run(c) {
    const before = (await c.svc.settlements.list()).length;
    await c.svc.tradeActivities.parkPosting(c.v.a4 as string, { by: human(person(c.w, "finance")) });
    if ((await c.svc.settlements.list()).length !== before) throw new Error("a repeated park created another posting set");
    return "repeat: the same key and simulated numbers, nothing parked again";
  } },
  { write: "tradeActivities.approvePosting", needs: ["a4post"], async run(c) {
    const p = await c.svc.tradeActivities.approvePosting(c.v.a4 as string, { by: human(person(c.w, "finance")), note: "[TEST] posted by the contract run" });
    c.v.a4erp = "1";
    return `${p.tradeActivity.finance.erpStatus ?? ""}; now at ${p.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.completeErp", needs: ["a4erp"], async run(c) {
    const p = await c.svc.tradeActivities.completeErp(c.v.a4 as string, { by: human(person(c.w, "finance")) });
    if (p.tradeActivity.stageCode === "ACT.P_ACCEPT") c.v.a4acc = "1";
    return `now at ${p.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.principalDispute", needs: ["a4acc"], async run(c) {
    const p = (await c.svc.tradeActivities.get(c.v.a4 as string)) as TradeActivity;
    const contact = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "";
    c.v.a4contact = contact;
    const d = await c.svc.tradeActivities.principalDispute(p.id, { byPersonId: contact, reason: "duplicate", note: "[TEST] disputed by the contract run" });
    return `routed to ${d.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.disputeRespond", needs: ["a4acc"], async run(c) {
    const done: string[] = [];
    for (let guard = 0; guard < 3; guard++) {
      const p = (await c.svc.tradeActivities.get(c.v.a4 as string)) as TradeActivity;
      if (!p.tradeActivity.stageCode.startsWith("ACT.P_DISPUTE")) break;
      const who = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "";
      done.push(p.tradeActivity.stageCode);
      await c.svc.tradeActivities.disputeRespond(p.id, { byPersonId: who, response: "[TEST] dispute settled" });
    }
    return `settled at ${done.join(", ")}; back at ${(await codeOf(c, c.v.a4 as string)) ?? "?"}`;
  } },
  { write: "tradeActivities.principalAccept", needs: ["a4acc"], async run(c) {
    const p = await c.svc.tradeActivities.principalAccept(c.v.a4 as string, { byPersonId: c.v.a4contact as string });
    return `now at ${p.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.closeReview", needs: ["a4erp"], async run(c) {
    const p = (await c.svc.tradeActivities.get(c.v.a4 as string)) as TradeActivity;
    if (p.tradeActivity.stageCode !== "ACT.REVIEW") return `skipped: ${p.id} is at ${p.tradeActivity.stageCode}`;
    return `now at ${(await c.svc.tradeActivities.closeReview(p.id, { byPersonId: p.ownerId, note: "[TEST] review closed by the contract run" })).tradeActivity.stageCode}`;
  } },
  // ── Phase 4 (rebase T4.2): A5 is approved, revised (a [TEST] change request: dates only, M1, back to the first level of
  // record and re-approved), taken into execution, cancelled by an actor of record who does not hold the step (M2),
  // applied by the holder into the cancellation branch and approved at level 3: Cancelled, rejected there with the
  // reason. A second [TEST] deduction nothing matches goes to the sales unit claim, a claimer claims part of it as a
  // retroactive activity (created straight at finance review), the rest is written off and Commercial Finance approves.
  { write: "tradeActivities.raiseChange", needs: [], async run(c) {
    const owner = person(c.w, "trade");
    const a5 = await c.svc.tradeActivities.create(activityPlanFor(c, "Contract Phase 4 activity"), human(owner));
    c.v.a5 = a5.id;
    c.items.push({ flow: "promotion", key: a5.id });
    await c.svc.tradeActivities.submit(a5.id, { byPersonId: owner });
    await approveThrough(c, a5.id);
    if ((await codeOf(c, a5.id)) === "ACT.PRINCIPAL") {
      const p = (await c.svc.tradeActivities.get(a5.id)) as TradeActivity;
      await c.svc.tradeActivities.principalDecide(a5.id, { byPersonId: stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "", decision: "approve" });
    }
    const p = (await c.svc.tradeActivities.get(a5.id)) as TradeActivity;
    if (p.tradeActivity.stageCode !== "ACT.APPROVED") throw new Error(`${a5.id} stopped at ${p.tradeActivity.stageCode}, not Approved`);
    const r = await c.svc.tradeActivities.raiseChange({ changeType: "revise", activityId: a5.id, byPersonId: owner, reasonToRevise: "[TEST] dates moved by the contract run", newStart: addDays(p.start, 2), newEnd: addDays(p.end, 2), draft: true });
    c.v.chg1 = r.request.id;
    c.items.push({ flow: "changeRequest", key: r.request.id });
    return `${r.request.id} (draft): ${r.request.eligibilityResult}`;
  } },
  { write: "tradeActivities.submitChange", needs: ["chg1"], async run(c) {
    const r = await c.svc.tradeActivities.submitChange(c.v.chg1 as string, { byPersonId: person(c.w, "trade") });
    const at = r.activity.tradeActivity.stageCode;
    const passed = await approveThrough(c, c.v.a5 as string);
    const back = await codeOf(c, c.v.a5 as string);
    if (back !== "ACT.APPROVED") throw new Error(`the revision of ${c.v.a5 as string} ended at ${back ?? "?"}, not Approved`);
    c.v.a5back = "1";
    return `${r.mode}: back to ${at}; re-approved ${passed.join(", ")}; now at ${back}`;
  } },
  { write: "tradeActivities.raiseChange (cancel, M2)", needs: ["a5back"], async run(c) {
    const id = c.v.a5 as string;
    const owner = person(c.w, "trade");
    for (let guard = 0; guard < 6; guard++) {
      const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
      const code = p.tradeActivity.stageCode;
      const holder = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? owner;
      if (code === "ACT.EXEC" || code === "ACT.HOLD") break;
      if (code === "ACT.APPROVED") await c.svc.tradeActivities.confirm(id, { byPersonId: owner });
      else if (code === "ACT.ACCEPT") await c.svc.tradeActivities.accept(id, { byPersonId: holder });
      else if (code === "ACT.READY") await c.svc.tradeActivities.confirmReady(id, { byPersonId: owner });
      else throw new Error(`${id} stopped at ${code} on its way to execution`);
    }
    const p = (await c.svc.tradeActivities.get(id)) as TradeActivity;
    const w = c.svc.debugWorld();
    const holders = stageAssignees(p, w).personIds;
    const requester = actorsOfRecord(p).find((x) => !holders.includes(x)) ?? owner;
    const r = await c.svc.tradeActivities.raiseChange({ changeType: "cancel", activityId: id, byPersonId: requester, reason: "[TEST] cancelled by the contract run" });
    c.items.push({ flow: "changeRequest", key: r.request.id });
    if (r.mode === "M2") c.v.chg2 = r.request.id;
    else c.v.a5cxl = "1";
    return `${r.request.id}: ${r.note}`;
  } },
  { write: "tradeActivities.applyChange", needs: ["a5back"], async run(c) {
    if (c.v.chg2 === undefined) return "skipped: every actor of record holds the step, so the cancel applied at once (M1)";
    const p = (await c.svc.tradeActivities.get(c.v.a5 as string)) as TradeActivity;
    const holder = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "";
    const r = await c.svc.tradeActivities.applyChange(c.v.chg2, { byPersonId: holder });
    c.v.a5cxl = "1";
    return `now at ${r.activity.tradeActivity.stageCode}`;
  } },
  { write: "tradeActivities.cancelDecide", needs: ["a5cxl"], async run(c) {
    const done: string[] = [];
    for (let guard = 0; guard < 3; guard++) {
      const p = (await c.svc.tradeActivities.get(c.v.a5 as string)) as TradeActivity;
      const code = p.tradeActivity.stageCode;
      if (code !== "ACT.CXL_FIN" && code !== "ACT.CXL_L3") break;
      const who = stageAssignees(p, c.svc.debugWorld()).personIds[0] ?? "";
      await c.svc.tradeActivities.cancelDecide(p.id, { byPersonId: who, decision: "approve", note: "[TEST] approved by the contract run" });
      done.push(code);
    }
    return `approved at ${done.join(", ") || "no step (no agreement issued)"}; now at ${(await codeOf(c, c.v.a5 as string)) ?? "?"}`;
  } },
  { write: "claims.routeToClaim", needs: ["a5"], async run(c) {
    const a5 = (await c.svc.tradeActivities.get(c.v.a5 as string)) as TradeActivity;
    const w = c.svc.debugWorld();
    const partner = w.retailPartners.find((r) => r.salesUnitId !== null && r.salesUnitId !== undefined && deductionClaimers({ suspectedSalesUnitIds: [r.salesUnitId] }, a5.principalId, w, c.nowIso).personIds.length > 0);
    if (partner === undefined) throw new Error("no customer account whose sales unit has claimers in the directory");
    const analyst = human(person(c.w, "claims"));
    const d = await c.svc.claims.intakeDeduction({
      documentNumber: `[TEST]-DED4-${c.stamp}`, channel: "manual", partnerId: partner.id, principalId: a5.principalId, statementAmount: 300, format: "pdf_deduction_note", language: "en", documentName: "[TEST] deduction 4.pdf",
      uploadedBy: analyst, intakeConfidence: null, intakeSource: "manual",
      lines: [{ promotionLineIds: [], mechanicId: "mech-display", skuId: null, storeIds: [], description: "[TEST] unplanned display", retailerRef: `[TEST]-DED4-${c.stamp}-1`, periodStart: a5.start, periodEnd: a5.end, claimedQty: 1, claimedAmount: 300 }]
    }, analyst);
    c.v.ded4 = d.id;
    c.items.push({ flow: "claim", key: d.id });
    await c.svc.claims.matchDeduction(d.id, { by: analyst, lines: [{ lineId: `${d.id}-L1`, status: "unmatched", reason: "[TEST] no activity covers it" }] });
    const r = await c.svc.claims.routeToClaim(d.id, { byPersonId: person(c.w, "claims") });
    return `now at ${r.deduction?.stageCode}; claimers ${r.deduction?.claimerIds.join(", ")}`;
  } },
  { write: "claims.claimDeduction", needs: ["ded4"], async run(c) {
    const a5 = (await c.svc.tradeActivities.get(c.v.a5 as string)) as TradeActivity;
    const d = (await c.svc.claims.get(c.v.ded4 as string)) as NonNullable<Awaited<ReturnType<KissflowServices["claims"]["get"]>>>;
    const claimer = d.deduction?.claimerIds[0] ?? "";
    const r = await c.svc.claims.claimDeduction(d.id, { byPersonId: claimer, claim: { kind: "retroactive", amount: 200, description: "[TEST] retroactive claim by the contract run", principalId: a5.principalId, brandId: a5.brandId, activityTypeId: a5.tradeActivity.activityTypeId, cofundingPct: 50 } });
    // The retroactive activity stays at finance review as a [TEST] item the reader leaves out (it points at the [TEST]
    // deduction); Reject is hidden there (P7) and nothing is deleted.
    c.v.retro = r.activity?.id ?? "";
    return `${r.claim.deduction?.classification}; ${r.activity?.id} created at ${r.activity?.tradeActivity.stageCode}; deduction now at ${r.claim.deduction?.stageCode}`;
  } },
  { write: "claims.closeDeduction (Phase 4 write-off)", needs: ["ded4"], async run(c) {
    const r = await c.svc.claims.closeDeduction(c.v.ded4 as string, { byPersonId: person(c.w, "claims"), outcome: "write_off", note: "[TEST] written off by the contract run" });
    return `now at ${r.claim.deduction?.stageCode}; write-off ${r.claim.deduction?.writeOffAmount ?? 0}`;
  } },
  { write: "claims.decideWriteOff", needs: ["ded4"], async run(c) {
    const r = await c.svc.claims.decideWriteOff(c.v.ded4 as string, { byPersonId: person(c.w, "finance"), note: "[TEST] approved by the contract run" });
    return `now at ${r.deduction?.stageCode}`;
  } },
  // ── Phase 5 (rebase T5.2): a [TEST] agreement on a principal × customer with no agreement (so supersede closes nothing
  // real), for September 2025 (the simulated ERP invoices cover it): drafted, submitted, sent back, resubmitted, approved
  // at levels 1 and 2, disputed by the principal, resubmitted, approved through to Active, terminated on the 20th; the
  // Rebate Accruer runs for it alone (real agreements are never accrued by the run), accrues September and expires it
  // (it stays at Expired: Reject is hidden on the agreement graph). Its settlement is reviewed (parked), sent back
  // (reversed), reviewed again, posted by Commercial Finance and completed.
  { write: "agreements.create", needs: [], async run(c) {
    const w = c.svc.debugWorld();
    const taken = new Set(w.agreements.map((a) => `${a.principalId}|${a.customerAccountId}`));
    const pair = w.principals.flatMap((p) => w.retailPartners.filter((r) => r.salesUnitId != null && r.legalEntityId != null).map((r) => [p, r] as const)).find(([p, r]) => !taken.has(`${p.id}|${r.id}`));
    const fixedEl = w.agreementElements.find((e) => e.status === "active" && !e.isSalesBased);
    const slabEl = w.agreementElements.find((e) => e.status === "active" && e.slabAllowed);
    if (pair === undefined || fixedEl === undefined || slabEl === undefined) throw new Error("no free principal × customer pair, or no catalogue elements");
    const [principal, partner] = pair;
    const a = await c.svc.agreements.create({
      byPersonId: person(c.w, "finance"), title: `[TEST] Contract agreement ${c.stamp}`, kind: "new", principalId: principal.id, customerAccountId: partner.id, accountLevel: "chain", settlementAccount: "[TEST]",
      salesUnitIds: [partner.salesUnitId as string], routingSalesUnitId: partner.salesUnitId as string, start: "2025-09-01T00:00:00+04:00", end: "2025-09-30T00:00:00+04:00", rebateBase: "net_excl_excise", vatBasis: "excluding",
      terms: [
        { title: "[TEST] fixed", elementId: fixedEl.id, calcType: "fixed", slabFrom: null, slabTo: null, ratePct: null, fixedAnnualAmount: 1_200, fundedBy: "principal", sharedPrincipalPct: null, frequency: "monthly" },
        { title: "[TEST] slab", elementId: slabEl.id, calcType: "slab", slabFrom: 0, slabTo: null, ratePct: 0.01, fixedAnnualAmount: null, fundedBy: "shared", sharedPrincipalPct: 50, frequency: "monthly" }
      ],
      annexure: [{ termIndex: 0, elementId: fixedEl.id, title: "[TEST] annexure", guidelines: "[TEST] kf:contract run" }]
    });
    c.v.agr = a.id;
    return `${a.id} drafted (${a.terms.length} terms, ${a.annexure.length} annexure row)`;
  } },
  { write: "agreements.submit", needs: ["agr"], async run(c) {
    const a = await c.svc.agreements.submit(c.v.agr as string, { byPersonId: person(c.w, "finance") });
    return `now at ${a.stageCode}; levels ${a.levels.map((l) => l.approverIds.join("/") || "-").join(", ")}; principal ${a.principalApprovalRequired ? "runs" : "does not run"}`;
  } },
  { write: "agreements.sendBack", needs: ["agr"], async run(c) {
    const a0 = await c.svc.agreements.get(c.v.agr as string);
    const a = await c.svc.agreements.sendBack(c.v.agr as string, { byPersonId: a0?.levels[0]?.approverIds[0] ?? "", note: "[TEST] sent back by the contract run" });
    const again = await c.svc.agreements.submit(a.id, { byPersonId: person(c.w, "finance") });
    return `sent back to ${a.stageCode} (${a.sendBackCount}); resubmitted to ${again.stageCode}`;
  } },
  { write: "agreements.approve", needs: ["agr"], async run(c) {
    const done: string[] = [];
    for (let guard = 0; guard < 2; guard++) {
      const a = await c.svc.agreements.get(c.v.agr as string);
      if (a === null || (a.stageCode !== "AGR.L1" && a.stageCode !== "AGR.L2")) break;
      const slot = a.levels[a.stageCode === "AGR.L1" ? 0 : 1];
      await c.svc.agreements.approve(a.id, { byPersonId: slot?.approverIds[0] ?? "", note: "[TEST] approved by the contract run" });
      done.push(a.stageCode);
    }
    return `approved at ${done.join(", ")}; now at ${(await c.svc.agreements.get(c.v.agr as string))?.stageCode}`;
  } },
  { write: "agreements.principalDecide", needs: ["agr"], async run(c) {
    const a = await c.svc.agreements.get(c.v.agr as string);
    if (a?.stageCode !== "AGR.PRINCIPAL") return `skipped: the principal step does not run (${a?.stageCode})`;
    const contact = c.svc.debugWorld().people.find((p) => p.role === "principal" && p.orgId === a.principalId)?.id ?? "";
    const d = await c.svc.agreements.principalDecide(a.id, { byPersonId: contact, decision: "dispute", reason: "[TEST] disputed by the contract run" });
    await c.svc.agreements.submit(a.id, { byPersonId: person(c.w, "finance") });
    for (let guard = 0; guard < 2; guard++) {
      const x = await c.svc.agreements.get(a.id);
      if (x === null || (x.stageCode !== "AGR.L1" && x.stageCode !== "AGR.L2")) break;
      await c.svc.agreements.approve(x.id, { byPersonId: x.levels[x.stageCode === "AGR.L1" ? 0 : 1]?.approverIds[0] ?? "" });
    }
    const on = await c.svc.agreements.principalDecide(a.id, { byPersonId: contact, decision: "approve" });
    return `disputed to ${d.stageCode}; resubmitted, re-approved and approved: now at ${on.stageCode}`;
  } },
  { write: "agreements.terminate", needs: ["agr"], async run(c) {
    const a = await c.svc.agreements.get(c.v.agr as string);
    if (a?.stageCode !== "AGR.ACTIVE") throw new Error(`${c.v.agr as string} is at ${a?.stageCode}, not Active`);
    const t = await c.svc.agreements.terminate(a.id, { byPersonId: person(c.w, "finance"), date: "2025-09-20T00:00:00+04:00", reason: "[TEST] terminated by the contract run" });
    return `terminated from ${t.terminateDate?.slice(0, 10)}`;
  } },
  { write: "agreements.runAccruer", needs: ["agr"], async run(c) {
    const r = await c.svc.agreements.runAccruer({ byPersonId: person(c.w, "finance"), trigger: "run_now", agreementId: c.v.agr as string });
    const st = r.settlements[0];
    if (st === undefined) throw new Error(`the Accruer opened no settlement: ${r.summary}`);
    c.v.reb = st.id;
    return `${r.accruals.length} accruals, ${st.id} at ${st.stageCode}; expired ${r.expired.join(", ") || "none"}`;
  } },
  { write: "agreements.reviewSettlement", needs: ["reb"], async run(c) {
    const x = await c.svc.agreements.reviewSettlement(c.v.reb as string, { byPersonId: person(c.w, "claims"), comments: "[TEST] reviewed by the contract run" });
    return `now at ${x.stageCode}; ${x.postingSets.at(-1)?.lines.length ?? 0} documents ${x.postingSets.at(-1)?.parkStatus}`;
  } },
  { write: "agreements.decideSettlement", needs: ["reb"], async run(c) {
    const back = await c.svc.agreements.decideSettlement(c.v.reb as string, { byPersonId: person(c.w, "finance"), decision: "send_back", note: "[TEST] sent back by the contract run" });
    await c.svc.agreements.reviewSettlement(back.id, { byPersonId: person(c.w, "claims"), comments: "[TEST] reviewed again" });
    const x = await c.svc.agreements.decideSettlement(back.id, { byPersonId: person(c.w, "finance"), decision: "approve" });
    return `sent back to ${back.stageCode}; reviewed again; posted: now at ${x.stageCode}`;
  } },
  { write: "agreements.completeSettlement", needs: ["reb"], async run(c) {
    const x = await c.svc.agreements.completeSettlement(c.v.reb as string, { byPersonId: person(c.w, "finance") });
    return `now at ${x.stageCode}`;
  } }
];

export interface ContractRun {
  results: ContractResult[];
  /** [TEST] process items rejected by the clean-up (still open when the run ended). */
  rejected: string[];
  calls: number;
  /** Rows a fresh read (without the [TEST] rows) found for the run's records: must be 0. */
  leakedIntoWorld: string[];
}

/**
 * Runs every step on `transport`: hydrates (with [TEST] rows), adds a [TEST] scorecard row (no service creates one),
 * runs the writes in order, rejects what is left open, and re-reads Kissflow the way the app does to prove the run left
 * nothing in the world. `onResult` streams each result.
 */
export async function runContract(transport: KfTransport, opts: { offsetMs: number; now: () => number; onResult?: (r: ContractResult) => void }): Promise<ContractRun> {
  const clock = { now: opts.now, worldOffsetMs: opts.offsetMs };
  const stamp = new Date(opts.now()).toISOString().replace(/\D/g, "").slice(2, 12);
  const load = async () => createKissflowServices({ transport, hydrated: await hydrate(transport, { offsetMs: opts.offsetMs, cache: noSeriesCache, includeTest: true }), clock });
  let svc = await load();
  const c: Ctx = { svc, w: svc.debugWorld(), stamp, nowIso: "", v: {}, items: [] };
  c.nowIso = (await svc.summary()).nowIso;
  const results: ContractResult[] = [];
  let calls = 0;
  const record = (r: ContractResult) => {
    results.push(r);
    opts.onResult?.(r);
  };
  for (const step of CONTRACT_STEPS) {
    if (step.write === "learning.finaliseScorecard" && c.v.p1 !== undefined && c.v.sc === undefined) {
      // No service creates a scorecard: the run adds a [TEST] draft row for its promotion, then reads Kissflow again.
      const p1 = svc.connection().hydrated.ids.byBusinessId.promotion.get(c.v.p1);
      if (p1 !== undefined) {
        const id = `SC-[TEST]-${stamp}`;
        await transport.api("POST", `/form/2/{acc}/${FLOWS.scorecard.id}/batch`, [{ Scorecard_Title: `${id} · [TEST] scorecard`, Promotion: { _id: p1 }, Scorecard_Scope: "Overall", _is_created: true }]);
        svc = await load();
        c.svc = svc;
        c.v.sc = id;
      }
    }
    const missing = step.needs.filter((k) => c.v[k] === undefined || c.v[k] === "");
    if (missing.length > 0) {
      record({ write: step.write, outcome: "blocked", detail: `needs ${missing.join(", ")} from an earlier step`, ms: 0 });
      continue;
    }
    const t = Date.now();
    const before = svc.writeLog().length;
    try {
      const detail = await step.run(c);
      record({ write: step.write, outcome: "ok", detail: typeof detail === "string" ? detail : "saved and read back", ms: Date.now() - t });
    } catch (e) {
      record({ write: step.write, outcome: "failed", detail: e instanceof Error ? e.message : String(e), ms: Date.now() - t });
    }
    calls += svc.writeLog().slice(before).reduce((a, l) => a + (l.report?.calls ?? 0), 0);
  }
  // Clean-up: reject every [TEST] process item still open (nothing is ever deleted).
  const rejected: string[] = [];
  const ids = svc.connection().hydrated.ids;
  for (const it of c.items) {
    const itemId = ids.byBusinessId[it.flow].get(it.key);
    if (itemId === undefined) continue;
    try {
      const aiid = ids.activityInstance.get(itemId);
      const path = aiid !== undefined ? `/process/2/{acc}/${FLOWS[it.flow].id}/${itemId}/${aiid}?_response_type=full` : `/process/2/{acc}/admin/${FLOWS[it.flow].id}/${itemId}`;
      const d = (await transport.api("GET", path)) as { _status?: string; _current_context?: Array<{ _context_activity_instance_id?: string }> };
      const status = String(d._status ?? "").toLowerCase();
      // An open step in the context is what counts: read through a finished instance, an open item says "Completed".
      const open = d._current_context?.[0]?._context_activity_instance_id;
      if (status === "rejected" || status === "withdrawn") continue;
      if (open === undefined) {
        // A never-submitted draft cannot be rejected; Kissflow ends it only by deleting it, which the run never does.
        if (status === "draft") rejected.push(`${FLOWS[it.flow].name} ${it.key}: left as a [TEST] draft (Kissflow ends a draft only by deleting it)`);
        continue;
      }
      const how = it.flow === "promotion" ? await endActivity(transport, itemId, open) : null;
      if (how === null) await transport.api("POST", `/process/2/{acc}/${FLOWS[it.flow].id}/${itemId}/${open}/reject`, { Note: "[TEST] kf:contract clean-up" });
      rejected.push(`${FLOWS[it.flow].name} ${it.key}${how === null ? "" : ` (${how})`}`);
    } catch (e) {
      rejected.push(`${FLOWS[it.flow].name} ${it.key}: not rejected (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  // The app's own read must not see the run.
  const fresh = await hydrate(transport, { offsetMs: opts.offsetMs, cache: noSeriesCache });
  const ours = new Set([c.v.p1, c.v.p2, c.v.p3, c.v.a1, c.v.a2, c.v.a3, c.v.a4, c.v.a5, c.v.retro, c.v.claim, c.v.ded, c.v.ded4, c.v.pack, c.v.er, c.v.dsp, c.v.sc].filter((x): x is string => x !== undefined && x !== ""));
  const leaked = [
    ...fresh.world.promotions.filter((p) => ours.has(p.id)).map((p) => p.id),
    ...fresh.world.claims.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.claimPacks.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.envelopeRequests.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.disputes.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.settlements.filter((x) => x.postingSet !== undefined && ours.has(x.postingSet.activityId)).map((x) => x.id),
    ...fresh.world.scorecards.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.changeRequests.filter((x) => ours.has(x.targetActivityId)).map((x) => x.id),
    ...fresh.world.agreements.filter((x) => x.id === c.v.agr && x.title.includes("[TEST]")).map((x) => x.id),
    ...fresh.world.rebateSettlements.filter((x) => x.agreementId === c.v.agr && fresh.world.agreements.every((a) => a.id !== x.agreementId || a.title.includes("[TEST]"))).map((x) => x.id),
    ...fresh.world.activity.filter((a) => a.summary.includes("[TEST]")).map((a) => a.id),
    ...fresh.world.legalEntities.filter((x) => x.id === c.v.le || x.name.includes("[TEST]")).map((x) => x.id),
    ...fresh.world.notificationLog.filter((x) => x.subject.includes("[TEST]")).map((x) => x.id)
  ];
  return { results, rejected, calls, leakedIntoWorld: leaked };
}

/**
 * Ends an open [TEST] trade activity, never deleting it (P7: Reject is shown only at Cancelled). Before approval the
 * initiator withdraws it; after approval the cancellation branch runs: the flag, the approver and the final actor are
 * written where the step allows (the creator stands in for them, as in the one-account demo), the item is submitted
 * through the cancellation approval to Cancelled and rejected there with the note. Returns how it ended, or null when the
 * item is not on the trade-activity graph (a plain reject then).
 */
export async function endActivity(transport: KfTransport, itemId: string, aiid: string): Promise<string | null> {
  const P = FLOWS.promotion.id;
  const read = async (via: string) => (await transport.api("GET", `/process/2/{acc}/${P}/${itemId}/${via}?_response_type=full`)) as Record<string, unknown> & { _current_step?: string; _current_context?: Array<{ _context_activity_instance_id?: string; _context_current_step?: string }> };
  const item = await read(aiid);
  if (item.Stage_Code === undefined && item.Activity_Type === undefined) return null;
  const step = item._current_context?.[0]?._context_current_step ?? item._current_step ?? "";
  try {
    await transport.api("POST", `/process/2/{acc}/${P}/${itemId}/withdraw`, { Note: "[TEST] kf:contract clean-up" });
    return `withdrawn at ${step}`;
  } catch {
    // Withdraw is hidden from Approved on: the cancellation branch.
  }
  const creator = (item._created_by as { _id?: string } | undefined)?._id;
  if (creator === undefined) throw new Error("the item names no creator to stand in for the cancellation approver");
  // The Cancellation section is Hidden at Customer acceptance and Readiness (TRADE-ACTIVITY.md), so the write would be
  // refused there (P10): walk the item on (accept, confirm ready) to a step where it is editable first.
  let at = aiid;
  let where = step;
  for (let guard = 0; guard < 3 && (where === "Customer acceptance" || where === "Readiness"); guard++) {
    await transport.api("POST", `/process/2/{acc}/${P}/${itemId}/${at}/submit`, {});
    const now = await read(at);
    const ctx = now._current_context?.[0];
    if (ctx?._context_activity_instance_id === undefined) throw new Error(`the item did not move on from ${where}`);
    at = ctx._context_activity_instance_id;
    where = ctx._context_current_step ?? "";
  }
  if (where !== step) aiid = at;
  await transport.api("POST", `/process/2/{acc}/${P}/${itemId}/${aiid}`, { Activity_Cancelled: "Yes", Cancellation_Reason: "[TEST] kf:contract clean-up", Agreement_Issued: "Yes", Cancel_Approver: [{ _id: creator }], Cancel_Final_Actor: { _id: creator } });
  let via = aiid;
  for (let guard = 0; guard < 4; guard++) {
    const now = await read(via);
    const ctx = now._current_context?.[0];
    if (ctx?._context_activity_instance_id === undefined) break;
    via = ctx._context_activity_instance_id;
    if (ctx._context_current_step === "Cancelled") {
      await transport.api("POST", `/process/2/{acc}/${P}/${itemId}/${via}/reject`, { Note: "[TEST] kf:contract clean-up" });
      return `cancelled from ${where === step ? step : `${where} (walked on from ${step})`} and rejected at Cancelled`;
    }
    await transport.api("POST", `/process/2/{acc}/${P}/${itemId}/${via}/submit`, {});
  }
  throw new Error(`the cancellation branch did not reach Cancelled from ${step}`);
}

/** Every services write the run covers (a write may appear in several steps, e.g. tradeActivities.submit for P1 and A1). */
export const contractWrites = (): string[] => [...new Set(CONTRACT_STEPS.map((s) => s.write.split(" ")[0] as string))].sort();

