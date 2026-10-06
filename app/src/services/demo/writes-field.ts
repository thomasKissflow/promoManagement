// Demo writes for terms, stock readiness, store visits and evidence.
import type { Evidence, EvidenceCheck, Promotion, StoreReadiness, World } from "@/domain/types";
import { simulatedOrderRef } from "@/integrations/erp/simulated";
import { addDays, dubaiDayStart, shiftIso } from "@/lib/time";
import { READINESS_TIER_QTY, simulatedErpStock } from "@/seed/execution";
import { READINESS_WINDOW_DAYS, type ExecutionApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse } from "./support";
import { capturedInWindow, isVerified, planStanding, stageAfter, stageAssignees } from "@/domain/engines";
import { settingValue } from "@/domain/engines/settings";
import type { ActivityStageCode, TradeActivity } from "@/domain/types";
import { enterStage } from "../legacyStage";

/**
 * Where trade terms are generated and sent: at Approved only (regress-01, D115). Kissflow's Terms section (Terms_Language,
 * Terms_Generated_At, Terms_Published_On) is editable at that step alone, and the Acceptance section (Terms_Accepted_On,
 * Accepted_By_Name, Committed_Slots, ERP_Order_Reference) at Customer acceptance alone; both stores follow those rights.
 */
const TERMS_STAGES: readonly ActivityStageCode[] = ["ACT.APPROVED"];
import type { WriteStore } from "./store";

/**
 * Act 9 (checklist T3.4-01): a shelf photo captured while the activity is in market lands on the store's activity line as
 * its proof (Proof_Ref = the evidence id, Proof_Status Attached, Verified once every check passes), through the line's
 * claim fields. A verified proof already on the line is not replaced by an unverified one. Mutates; returns the lines written.
 */
function proofToLines(w: World, e: Evidence): number {
  const p = w.promotions.find((x) => x.id === e.promotionId);
  const code = p?.tradeActivity?.stageCode;
  if (p === undefined || (code !== "ACT.EXEC" && code !== "ACT.EXEC_LATE") || !capturedInWindow(e.capturedAt, p)) return 0;
  const verified = isVerified(e);
  let n = 0;
  for (const l of w.promotionLines.filter((x) => x.promotionId === p.id && x.storeId === e.storeId && x.tradeLine !== undefined)) {
    const tl = l.tradeLine as NonNullable<typeof l.tradeLine>;
    const c = tl.claim;
    if (c.proofStatus === "verified" && c.proofRef !== e.id && !verified) continue;
    const next = { ...c, proofRef: e.id, proofStatus: verified ? ("verified" as const) : ("submitted" as const), proofAt: e.capturedAt };
    if (next.proofRef === c.proofRef && next.proofStatus === c.proofStatus && next.proofAt === c.proofAt) continue;
    l.tradeLine = { ...tl, claim: next };
    n += 1;
  }
  return n;
}

const wholeQty = (q: number) => {
  if (!Number.isInteger(q) || q < 0) invalid("Quantity must be a whole number of zero or more.");
};

const READINESS_CLOSES_AT_MS = 18 * 3_600_000;

const ISSUE_NOUN: Record<EvidenceCheck, string> = { display: "display issue", skus: "SKU issue", price: "price issue" };

export function readinessDeadline(acceptedAtIso: string): string {
  return shiftIso(addDays(dubaiDayStart(acceptedAtIso.slice(0, 10)), READINESS_WINDOW_DAYS), READINESS_CLOSES_AT_MS);
}

/**
 * Stock readiness for every store in scope (BR12): planned cases are the store's sell-out targets on the plan (the
 * tier quantity when it has none), checked against the simulated ERP's stock of the brand's range at that moment.
 */
function openReadiness(w: World, p: Promotion, nowIso: string): number {
  if (w.storeReadiness.some((r) => r.promotionId === p.id)) return 0;
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const confirmBy = readinessDeadline(nowIso);
  const rows: StoreReadiness[] = p.storeIds.map((storeId) => {
    const st = must(w.stores.find((x) => x.id === storeId), `Store ${storeId}`);
    const targets = lines.filter((l) => l.storeId === storeId && l.targetQty !== null).map((l) => l.targetQty as number);
    return {
      id: `RD-${p.id.slice(4)}-${storeId.split("-").slice(2).join("-")}`,
      promotionId: p.id,
      storeId,
      plannedQty: targets.length > 0 ? targets.reduce((a, b) => a + b, 0) : READINESS_TIER_QTY[st.tier],
      erpStockQty: simulatedErpStock(storeId, p.brandId),
      checkedAt: nowIso,
      confirmBy,
      confirmedQty: null,
      confirmedAt: null,
      receivedQty: null,
      receivedAt: null,
      redispatchRequested: false
    };
  });
  w.storeReadiness.push(...rows);
  return rows.length;
}

export function executionWrites(s: WriteStore): Omit<ExecutionApi, "terms" | "readiness" | "visits" | "evidence"> {
  return {
    generateTerms: async (promotionId, by) =>
      s.write(["tradeTerms"], (w) => {
        const p = must(w.promotions.find((x) => x.id === promotionId), `Promotion ${promotionId}`);
        if (!(p.tradeActivity !== undefined && TERMS_STAGES.includes(p.tradeActivity.stageCode))) refuse(`${p.name} must be at Approved when its trade terms are generated (Kissflow takes the terms at that step only).`);
        if (w.tradeTerms.some((t) => t.promotionId === p.id)) refuse(`${p.name} already has trade terms.`);
        const partner = must(w.retailPartners.find((r) => r.id === p.partnerId), `Retail partner ${p.partnerId}`);
        const t = { id: `TT-${p.id.slice(4)}`, promotionId: p.id, partnerId: p.partnerId, language: "en+ar" as const, status: "draft" as const, generatedAt: s.nowIso(), sentAt: null, acceptedAt: null, acceptedById: null, slotsCommitted: null, erpOrderRef: null };
        w.tradeTerms.push(t);
        log(w, s.nowIso(), by, "terms.generated", { kind: "tradeTerms", id: t.id }, `Generated trade terms for ${p.name} in ${partner.name}'s format, English and Arabic`);
        return copyOf(t);
      }),
    sendTerms: async (id, by) =>
      s.write(["tradeTerms"], (w) => {
        const t = must(w.tradeTerms.find((x) => x.id === id), `Trade terms ${id}`);
        if (t.status !== "draft") refuse("Only draft terms can be sent.");
        const p = must(w.promotions.find((x) => x.id === t.promotionId), `Promotion ${t.promotionId}`);
        if (p.tradeActivity !== undefined && !TERMS_STAGES.includes(p.tradeActivity.stageCode))
          refuse(`${p.name} is at ${w.stageMap.find((r) => r.stageCode === p.tradeActivity?.stageCode)?.label ?? p.tradeActivity.stageCode}: its terms are sent at Approved only (Kissflow takes the terms at that step).`);
        const partner = must(w.retailPartners.find((r) => r.id === t.partnerId), `Retail partner ${t.partnerId}`);
        Object.assign(t, { status: "sent", sentAt: s.nowIso() });
        log(w, s.nowIso(), by, "terms.sent", { kind: "tradeTerms", id }, `Sent trade terms for ${p.name} to ${partner.name}`);
        return copyOf(t);
      }),
    acceptTerms: async (id, input) =>
      s.write(["tradeTerms", "promotions", "storeReadiness"], (w) => {
        const t = must(w.tradeTerms.find((x) => x.id === id), `Trade terms ${id}`);
        if (t.status !== "sent") refuse("Only terms that were sent can be accepted.");
        if (input.slotsCommitted.trim() === "") invalid("Say which slots are committed.");
        const p = must(w.promotions.find((x) => x.id === t.promotionId), `Promotion ${t.promotionId}`);
        // regress-01 (D115, correcting D101): the acceptance is recorded only at Customer acceptance, by the person who
        // holds that step (Kissflow takes the Acceptance section there alone). Accepting the terms IS that step: the
        // activity moves as tradeActivities.accept moves it. A notify-only customer never reaches that step, so no
        // acceptance is recorded for one: its terms are sent and the activity moves on its own steps.
        const ta = p.tradeActivity;
        const stageName = (code: string) => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;
        if (ta !== undefined) {
          if (ta.customerEngagement !== "portal") refuse(`${p.name} is for a notify-only customer: the customer is notified of the terms, and no acceptance is recorded (Kissflow takes it at Customer acceptance, a step a notify-only activity does not run).`);
          if (ta.stageCode !== "ACT.ACCEPT") refuse(`${p.name} is at ${stageName(ta.stageCode)}: the terms are accepted at Customer acceptance only.`);
          if (!stageAssignees(p as TradeActivity, w).personIds.includes(input.byPersonId)) refuse(`${p.name} waits on the customer account that holds Customer acceptance; this person does not hold it.`);
        }
        const slots = input.slotsCommitted.trim();
        Object.assign(t, { status: "accepted", acceptedAt: s.nowIso(), acceptedById: input.byPersonId, slotsCommitted: slots, erpOrderRef: simulatedOrderRef(p.id) });
        p.partnerCommitment = slots;
        let moved = "";
        if (ta !== undefined) {
          const next = stageAfter(p as TradeActivity, "ACT.ACCEPT") ?? "ACT.EXEC";
          enterStage(p as TradeActivity, next, s.nowIso(), settingValue(w.policySettings, "proof.graceDays"));
          moved = `; the customer's acceptance: now at ${stageName(next)}`;
        }
        const opened = openReadiness(w, p, s.nowIso());
        const readiness = opened > 0 ? `; store quantities for ${opened} stores open for confirmation` : "";
        log(w, s.nowIso(), human(input.byPersonId), "terms.accepted", { kind: "tradeTerms", id }, `Accepted terms for ${p.name}; order ${t.erpOrderRef} recorded to the simulated ERP${readiness}${moved}`);
        return copyOf(t);
      }),
    confirmReadiness: async (id, input) =>
      s.write(["storeReadiness"], (w) => {
        wholeQty(input.confirmedQty);
        const r = must(w.storeReadiness.find((x) => x.id === id), `Readiness ${id}`);
        // Closed at the deadline itself, the instant the Deadline Shepherd (2C) locks the window.
        if (s.nowIso() >= r.confirmBy) refuse("The confirmation window has closed.");
        r.confirmedQty = input.confirmedQty;
        r.confirmedAt = s.nowIso();
        log(w, s.nowIso(), human(input.byPersonId), "readiness.confirmed", { kind: "storeReadiness", id }, `Confirmed ${input.confirmedQty} cases`);
        return copyOf(r);
      }),
    recordReceipt: async (id, input) =>
      s.write(["storeReadiness"], (w) => {
        wholeQty(input.receivedQty);
        const r = must(w.storeReadiness.find((x) => x.id === id), `Readiness ${id}`);
        if (r.confirmedQty === null) refuse("Confirm the quantity before recording receipt.");
        r.receivedQty = input.receivedQty;
        r.receivedAt = s.nowIso();
        r.redispatchRequested = input.receivedQty < r.plannedQty;
        log(w, s.nowIso(), human(input.byPersonId), "readiness.received", { kind: "storeReadiness", id }, r.redispatchRequested ? `Received ${input.receivedQty} of ${r.plannedQty} cases; re-dispatch requested` : `Received ${input.receivedQty} cases`);
        return copyOf(r);
      }),
    scheduleVisit: async (input, by) =>
      s.write(["storeVisits"], (w) => {
        const p = must(w.promotions.find((x) => x.id === input.promotionId), `Promotion ${input.promotionId}`);
        const st = must(w.stores.find((x) => x.id === input.storeId), `Store ${input.storeId}`);
        const rep = must(w.people.find((x) => x.id === input.merchandiserId), `Person ${input.merchandiserId}`);
        if (planStanding(p) !== "approved") refuse(`Visits are planned only for approved activities not yet completed; ${p.name} is not.`);
        if (!p.storeIds.includes(st.id)) invalid(`${st.name} is not in the scope of ${p.name}.`);
        if (rep.role !== "field") invalid(`${rep.name} is not a field merchandiser.`);
        mustIso(input.scheduledFor, "visit time");
        if (w.storeVisits.some((v) => v.promotionId === p.id && v.storeId === st.id && v.status === "scheduled")) refuse(`${st.name} already has a planned visit for ${p.name}.`);
        const base = `VS-${p.id.slice(4)}-${st.id.split("-").slice(2).join("-")}`;
        const taken = new Set(w.storeVisits.map((v) => v.id));
        let id = base;
        for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
        const checklist = input.checklist ?? [{ label: "Display built", done: false }, { label: "Price tags checked", done: false }, { label: "Photo captured", done: false }];
        const v = { id, promotionId: p.id, storeId: st.id, merchandiserId: rep.id, scheduledFor: input.scheduledFor, status: "scheduled" as const, visitedAt: null, checklist: checklist.map((c) => ({ label: c.label, done: c.done })), note: input.note ?? null };
        w.storeVisits.push(v);
        log(w, s.nowIso(), by, "visit.scheduled", { kind: "storeVisit", id }, `Planned a visit to ${st.name} for ${p.name}`, v.note);
        return copyOf(v);
      }),
    recordVisit: async (id, input) =>
      s.write(["storeVisits"], (w) => {
        const v = must(w.storeVisits.find((x) => x.id === id), `Visit ${id}`);
        if (v.status === "completed") refuse("This visit is already complete.");
        const visitedAt = input.visitedAt === undefined ? s.nowIso() : mustIso(input.visitedAt, "visit time");
        if (visitedAt > s.nowIso()) invalid("The visit time cannot be in the future.");
        Object.assign(v, { status: "completed", visitedAt, checklist: input.checklist, note: input.note ?? v.note });
        log(w, s.nowIso(), human(input.byPersonId), "visit.completed", { kind: "storeVisit", id }, "Visit completed", input.note ?? null);
        return copyOf(v);
      }),
    logUpdate: async (visitId, input) =>
      s.write(["storeVisits"], (w) => {
        const v = must(w.storeVisits.find((x) => x.id === visitId), `Visit ${visitId}`);
        const st = must(w.stores.find((x) => x.id === v.storeId), `Store ${v.storeId}`);
        const text = input.text.trim();
        if (text === "") invalid("Say what the update is.");
        const issue = input.issue === null ? null : { check: input.issue.check, owner: input.issue.owner?.trim() || null, dueAt: input.issue.dueAt === null ? null : mustIso(input.issue.dueAt, "fix-by time") };
        const update = { at: s.nowIso(), byId: input.byPersonId, text, channel: input.channel ?? "typed", issue };
        v.updates = [...(v.updates ?? []), update];
        const raised = issue === null ? "" : `; exception raised: ${ISSUE_NOUN[issue.check]}`;
        log(w, s.nowIso(), human(input.byPersonId), issue === null ? "visit.update" : "visit.exception", { kind: "storeVisit", id: visitId }, `Execution update at ${st.name}${raised}`, text);
        return copyOf(v);
      }),
    nudgeVisit: async (visitId, input) =>
      s.write(["storeVisits"], (w) => {
        const v = must(w.storeVisits.find((x) => x.id === visitId), `Visit ${visitId}`);
        if (v.status !== "scheduled") refuse("Only a planned visit can be nudged.");
        const text = input.text.trim();
        if (text === "") invalid("Say what the nudge is about.");
        const st = must(w.stores.find((x) => x.id === v.storeId), `Store ${v.storeId}`);
        const rep = must(w.people.find((x) => x.id === v.merchandiserId), `Person ${v.merchandiserId}`);
        v.nudges = [...(v.nudges ?? []), { at: s.nowIso(), agent: input.agent, text }];
        log(w, s.nowIso(), { kind: "agent", agent: input.agent }, "visit.nudged", { kind: "storeVisit", id: visitId }, `Nudged ${rep.name} about ${st.name} (simulated message)`, text);
        return copyOf(v);
      }),
    addEvidence: async (input, by) =>
      s.write(["evidence", "promotionLines"], (w) => {
        must(w.promotions.find((p) => p.id === input.promotionId), `Promotion ${input.promotionId}`);
        must(w.stores.find((st) => st.id === input.storeId), `Store ${input.storeId}`);
        if (input.visitId !== null) must(w.storeVisits.find((v) => v.id === input.visitId), `Visit ${input.visitId}`);
        const { capturedAt, ...rest } = input;
        if (capturedAt !== undefined) mustIso(capturedAt, "capture time");
        const e: Evidence = { ...rest, id: nextNumber(w.evidence.map((x) => x.id), "EV-N-"), capturedAt: capturedAt ?? s.nowIso(), override: null };
        w.evidence.push(e);
        const onLine = proofToLines(w, e);
        log(w, s.nowIso(), by, "evidence.captured", { kind: "evidence", id: e.id }, `Shelf photo captured${onLine > 0 ? `; on ${onLine === 1 ? "its line" : `${onLine} lines`} as proof (${isVerified(e) ? "verified" : "attached"})` : ""}`);
        return copyOf(e);
      }),
    overrideVerdict: async (evidenceId, input) =>
      s.write(["evidence", "promotionLines"], (w) => {
        if (input.note.trim() === "") invalid("Say why the verdict is overridden.");
        const e = must(w.evidence.find((x) => x.id === evidenceId), `Evidence ${evidenceId}`);
        // One override per photo: the evidence gate (2C) reads this single slot, so a second one would silently erase the first.
        if (e.override !== null) refuse("This photo already has an override.");
        e.override = { byId: input.byPersonId, check: input.check, state: input.state, note: input.note, at: s.nowIso() };
        // The line's proof follows the check: Verified once every check passes (T3.4-01).
        const onLine = proofToLines(w, e);
        log(w, s.nowIso(), human(input.byPersonId), "evidence.overridden", { kind: "evidence", id: evidenceId }, `Overrode the ${input.check} check: ${input.state}${onLine > 0 ? `; the line's proof is now ${isVerified(e) ? "verified" : "attached"}` : ""}`, input.note);
        return copyOf(e);
      })
  };
}
