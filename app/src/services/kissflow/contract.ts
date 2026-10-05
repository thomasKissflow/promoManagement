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
import { authorityForPromotion } from "@/domain/engines";
import type { Actor, Promotion, World } from "@/domain/types";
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
  return {
    name: `[TEST] ${name} ${c.stamp}`, brandId, partnerId: partner.id, envelopeId: env.id, ownerId: person(w, "trade"), start, end, seasonalWindowId: null, objective: "[TEST] kf:contract run",
    successMetric: "[TEST]", lines: lines(qty)
  };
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
  // ── promotions: P1 walks the whole storyline; P2 is discarded by an agent undo; P3 is rejected at the funds step
  { write: "promotions.createDraft", needs: [], async run(c) {
    const p1 = await c.svc.promotions.createDraft(planFor(c, "Contract promotion", true), human(person(c.w, "trade")));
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
  { write: "promotions.submit", needs: ["p1"], async run(c) {
    await c.svc.promotions.submit(c.v.p1 as string, human(person(c.w, "trade")));
    c.v.submitted = "1";
  } },
  { write: "promotions.sendBack", needs: ["submitted"], async run(c) {
    await c.svc.promotions.sendBack(c.v.p1 as string, { byPersonId: person(c.w, "finance"), note: "[TEST] sent back" });
    await c.svc.promotions.submit(c.v.p1 as string, human(person(c.w, "trade")));
  } },
  { write: "promotions.approveFunds", needs: ["submitted"], async run(c) {
    const p = await c.svc.promotions.get(c.v.p1 as string);
    const next = authorityForPromotion(p as Promotion, c.svc.debugWorld()).next === "authority" ? "authority" : "none";
    await c.svc.promotions.approveFunds(c.v.p1 as string, { byPersonId: person(c.w, "finance"), note: "[TEST] funds", next });
    c.v.funded = next;
  } },
  { write: "promotions.approveAuthority", needs: ["funded"], async run(c) {
    if (c.v.funded !== "authority") return "the matrix needed no authority step for the plan";
    await c.svc.promotions.approveAuthority(c.v.p1 as string, { byPersonId: person(c.w, "approver"), note: "[TEST] authority" });
    c.v.approved = "1";
  } },
  { write: "promotions.reject", needs: ["p3"], async run(c) {
    await c.svc.promotions.submit(c.v.p3 as string, human(person(c.w, "trade")));
    await c.svc.promotions.reject(c.v.p3 as string, { byPersonId: person(c.w, "finance"), note: "[TEST] rejected by the contract run" });
  } },
  // ── execution on P1
  { write: "execution.generateTerms", needs: ["approved"], async run(c) { c.v.tt = (await c.svc.execution.generateTerms(c.v.p1 as string, human(person(c.w, "trade")))).id; } },
  { write: "execution.sendTerms", needs: ["tt"], async run(c) { await c.svc.execution.sendTerms(c.v.tt as string, human(person(c.w, "trade"))); } },
  { write: "execution.acceptTerms", needs: ["tt"], async run(c) {
    await c.svc.execution.acceptTerms(c.v.tt as string, { byPersonId: person(c.w, "retail"), slotsCommitted: "[TEST] gondola ends" });
    const rows = await c.svc.execution.readiness({ promotionId: c.v.p1 as string });
    c.v.rd = rows[0]?.id ?? "";
  } },
  { write: "execution.confirmReadiness", needs: ["rd"], async run(c) { await c.svc.execution.confirmReadiness(c.v.rd as string, { byPersonId: person(c.w, "retail"), confirmedQty: 10 }); } },
  { write: "execution.recordReceipt", needs: ["rd"], async run(c) { await c.svc.execution.recordReceipt(c.v.rd as string, { byPersonId: person(c.w, "retail"), receivedQty: 10 }); } },
  { write: "promotions.advance", needs: ["rd"], async run(c) {
    await c.svc.promotions.advance(c.v.p1 as string, "execute", human(person(c.w, "trade")));
    c.v.executing = "1";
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
    await c.svc.promotions.advance(c.v.p1 as string, "claim", human(person(c.w, "trade")));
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
  { write: "promotions.advance (to closed)", needs: ["executing"], async run(c) {
    await c.svc.promotions.advance(c.v.p1 as string, "review", human(person(c.w, "trade")));
    await c.svc.promotions.advance(c.v.p1 as string, "closed", human(person(c.w, "trade")));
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
      await transport.api("POST", `/process/2/{acc}/${FLOWS[it.flow].id}/${itemId}/${open}/reject`, { Note: "[TEST] kf:contract clean-up" });
      rejected.push(`${FLOWS[it.flow].name} ${it.key}`);
    } catch (e) {
      rejected.push(`${FLOWS[it.flow].name} ${it.key}: not rejected (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  // The app's own read must not see the run.
  const fresh = await hydrate(transport, { offsetMs: opts.offsetMs, cache: noSeriesCache });
  const ours = new Set([c.v.p1, c.v.p2, c.v.p3, c.v.claim, c.v.pack, c.v.er, c.v.dsp, c.v.sc].filter((x): x is string => x !== undefined));
  const leaked = [
    ...fresh.world.promotions.filter((p) => ours.has(p.id)).map((p) => p.id),
    ...fresh.world.claims.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.claimPacks.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.envelopeRequests.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.disputes.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.scorecards.filter((x) => ours.has(x.id)).map((x) => x.id),
    ...fresh.world.activity.filter((a) => a.summary.includes("[TEST]")).map((a) => a.id),
    ...fresh.world.legalEntities.filter((x) => x.id === c.v.le || x.name.includes("[TEST]")).map((x) => x.id),
    ...fresh.world.notificationLog.filter((x) => x.subject.includes("[TEST]")).map((x) => x.id)
  ];
  return { results, rejected, calls, leakedIntoWorld: leaked };
}

/** Every services write the run covers (the promotions.advance step appears twice: into execution, and to closed). */
export const contractWrites = (): string[] => [...new Set(CONTRACT_STEPS.map((s) => s.write.split(" ")[0] as string))].sort();

