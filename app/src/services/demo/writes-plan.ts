// Demo writes for envelopes and promotions. Rules that need maths (authority routing, envelope headroom) are
// decided by the 2C engines and passed in; these writes only enforce state transitions and plain data rules.
import { buildTradeActivity, buildTradeLine, envelopeWithPlan, routeActivity, stageAfter, taxRateFor, withLineTotals, withRouting, type TradeLineHint } from "@/domain/engines";
import type { Actor, ApprovalEntry, Promotion, PromotionLine, PromotionStage, TradeActivity, World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import type { DraftInput, EnvelopesApi, LineInput, PromotionsApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse } from "./support";
import { enterStage, followLegacyWrite } from "../legacyStage";
import type { WriteStore } from "./store";

const AFTER_APPROVAL: PromotionStage[] = ["publish", "readiness", "execute", "claim", "settle", "review", "closed"];

/**
 * Lines are replaced wholesale. Each is built from the LineInput fields only, so an id, promotionId or stale
 * plannedSpend a caller passes (e.g. a line read back from lines()) never survives; ids restart at L1.
 */
export function buildLines(promotionId: string, lines: LineInput[]): PromotionLine[] {
  if (lines.length === 0) invalid("A promotion needs at least one line.");
  return lines.map((l, i) => {
    if (!(l.plannedQty >= 0) || !(l.unitRate >= 0)) invalid("Line quantities and rates must be zero or more.");
    const { mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note } = l;
    return { mechanicId, skuId: skuId ?? null, storeId: storeId ?? null, plannedQty, unitRate, targetQty: targetQty ?? null, note: note ?? null, id: `${promotionId}-L${i + 1}`, promotionId, plannedSpend: plannedQty * unitRate };
  });
}

/** The stated line type and tax class of each input line, checked: a class must be an active class of the entity's country. */
export function lineHints(w: World, entityId: string, inputs: readonly LineInput[]): TradeLineHint[] {
  const country = w.legalEntities.find((e) => e.id === entityId)?.country ?? "";
  return inputs.map((l, i) => {
    if (l.lineType !== undefined && l.lineType !== "lump_sum" && l.lineType !== "quantity") invalid(`Line ${i + 1}: the line type is lump-sum or quantity.`);
    const taxClass = l.taxClass === undefined || l.taxClass === null || l.taxClass.trim() === "" ? null : l.taxClass.trim();
    if (taxClass !== null && taxRateFor(w.taxClasses, taxClass, country) === null) invalid(`Line ${i + 1}: ${taxClass} is not an active tax class for ${country || "the legal entity's country"}.`);
    return { ...(l.lineType === undefined ? {} : { lineType: l.lineType }), ...(taxClass === null ? {} : { taxClass }) };
  });
}

export function applyLines(w: World, p: Promotion, lines: PromotionLine[], inputs?: readonly LineInput[]): void {
  // A trade activity's lines carry the PG Activity Line fields (brand, lump-sum or quantity, tax), and its header the tax totals.
  const entityId = p.tradeActivity?.legalEntityId ?? w.retailPartners.find((r) => r.id === p.partnerId)?.legalEntityId ?? w.legalEntities[0]?.id ?? "";
  const hints = inputs === undefined ? [] : lineHints(w, entityId, inputs);
  const built = p.tradeActivity === undefined ? lines : lines.map((l, i) => ({ ...l, tradeLine: buildTradeLine(l, p, w, entityId, hints[i]) }));
  w.promotionLines = [...w.promotionLines.filter((l) => l.promotionId !== p.id), ...built];
  p.plannedSpend = built.reduce((a, l) => a + l.plannedSpend, 0);
  p.mechanicIds = [...new Set(built.map((l) => l.mechanicId))];
  if (p.tradeActivity !== undefined) p.tradeActivity = withLineTotals(p.tradeActivity, p.plannedSpend, built);
}

/** Envelope use after this plan (%), the routing input the approval rules read (Funds review at 90% under Governed). */
export function utilisationPct(w: World, p: Promotion): number | null {
  try {
    return envelopeWithPlan(p, w.supportEnvelopes, w).utilisationWithPreview * 100;
  } catch {
    return null;
  }
}

/** A new draft: the legacy promotion and, since the rebase, its trade-activity fields at ACT.REQ (shared with tradeActivities.create). */
export function createDraftIn(w: World, input: DraftInput, now: string): TradeActivity {
  const brand = must(w.brands.find((b) => b.id === input.brandId), `Brand ${input.brandId}`);
  must(w.retailPartners.find((r) => r.id === input.partnerId), `Retail partner ${input.partnerId}`);
  mustIso(input.start, "start date");
  mustIso(input.end, "end date");
  if (input.end < input.start) invalid("The window ends before it starts.");
  checkEnvelope(w, input.envelopeId, brand.id, input.start, input.end);
  const o = input.activity ?? {};
  if (o.cofundingPct !== undefined && o.cofundingPct !== null && !(o.cofundingPct >= 0 && o.cofundingPct <= 100)) invalid("Co-funding is a share between 0 and 100.");
  if (o.activityTypeId !== undefined) {
    const t = must(w.activityTypes.find((x) => x.id === o.activityTypeId), `Activity type ${o.activityTypeId}`);
    if (t.status !== "active") invalid(`The activity type ${t.name} is retired.`);
  }
  const id = nextNumber(w.promotions.map((p) => p.id), `PRM-${input.start.slice(0, 4)}-`);
  const p: Promotion = {
    id, name: input.name, principalId: brand.principalId, brandId: brand.id, partnerId: input.partnerId, envelopeId: input.envelopeId, ownerId: input.ownerId,
    seasonalWindowId: input.seasonalWindowId, start: input.start, end: input.end, stage: "proposal", status: "draft", origin: input.origin ?? "manual",
    sourceRecommendationId: input.sourceRecommendationId ?? null, objective: input.objective, successMetric: input.successMetric, partnerCommitment: null,
    proposalAgreedAt: null, storeIds: input.storeIds ?? w.stores.filter((st) => st.partnerId === input.partnerId).map((st) => st.id), mechanicIds: [],
    plannedSpend: 0, requestedSpend: null, submittedAt: null, approvals: [], revision: 0, createdAt: now
  };
  w.promotions.push(p);
  const lines = buildLines(id, input.lines);
  const entityId = o.legalEntityId ?? w.retailPartners.find((r) => r.id === p.partnerId)?.legalEntityId ?? w.legalEntities[0]?.id ?? "";
  const hints = lineHints(w, entityId, input.lines);
  const withLines = lines.map((l, i) => ({ ...l, tradeLine: buildTradeLine(l, p, w, entityId, hints[i]) }));
  try {
    p.tradeActivity = buildTradeActivity(p, withLines, w, o, now);
  } catch (e) {
    invalid(e instanceof Error ? e.message : String(e));
  }
  applyLines(w, p, lines, input.lines);
  return p as TradeActivity;
}

/** BR1: an approved envelope must cover the brand and the whole window. */
export function checkEnvelope(w: World, envelopeId: string, brandId: string, start: string, end: string): void {
  const env = must(w.supportEnvelopes.find((e) => e.id === envelopeId), `Envelope ${envelopeId}`);
  if (env.status !== "approved" || !env.brandIds.includes(brandId) || start < env.periodStart || end > env.periodEnd) invalid(`${env.name} does not cover this brand and window.`);
}

export function envelopeWrites(s: WriteStore): Pick<EnvelopesApi, "createRequest" | "submitRequest" | "decideRequest"> {
  return {
    createRequest: async (input, by) =>
      s.write(["envelopeRequests"], (w) => {
        must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        mustIso(input.periodStart, "period start");
        mustIso(input.periodEnd, "period end");
        if (input.kind === "top_up") must(w.supportEnvelopes.find((e) => e.id === input.envelopeId), `Envelope ${input.envelopeId ?? ""}`);
        if (!(input.amount > 0)) invalid("The amount must be more than zero.");
        const id = nextNumber(w.envelopeRequests.map((r) => r.id), `ER-${s.nowIso().slice(0, 4)}-`, 3);
        const r = { ...input, id, status: "draft" as const, submittedAt: null, decidedById: null, decidedAt: null, note: null };
        w.envelopeRequests.push(r);
        log(w, s.nowIso(), by, "envelopeRequest.created", { kind: "envelopeRequest", id }, `Drafted ${input.name} for ${formatAed(input.amount)}`);
        return copyOf(r);
      }),
    submitRequest: async (id, by) =>
      s.write(["envelopeRequests"], (w) => {
        const r = must(w.envelopeRequests.find((x) => x.id === id), `Envelope request ${id}`);
        if (r.status !== "draft") refuse("Only a draft request can be submitted.");
        r.status = "pending";
        r.submittedAt = s.nowIso();
        log(w, s.nowIso(), by, "envelopeRequest.submitted", { kind: "envelopeRequest", id }, `Sent ${r.name} to the principal`);
        return copyOf(r);
      }),
    decideRequest: async (id, input) =>
      s.write(["envelopeRequests", "supportEnvelopes"], (w) => {
        const r = must(w.envelopeRequests.find((x) => x.id === id), `Envelope request ${id}`);
        if (r.status !== "pending") refuse("Only a pending request can be decided.");
        const now = s.nowIso();
        if (input.decision === "approved" && r.kind === "top_up") {
          must(w.supportEnvelopes.find((e) => e.id === r.envelopeId), `Envelope ${r.envelopeId ?? ""}`).cap += r.amount;
        } else if (input.decision === "approved") {
          const fy = `FY${r.periodStart.slice(2, 4)}`;
          const budget = w.tradeBudgets.find((b) => b.principalId === r.principalId && b.fiscalYear === fy) ?? must(w.tradeBudgets.find((b) => b.principalId === r.principalId), `Trade budget for ${r.principalId}`);
          const envelopeId = `env-${id.toLowerCase()}`;
          const categoryIds = [...new Set(w.brands.filter((b) => r.brandIds.includes(b.id)).map((b) => b.categoryId))];
          w.supportEnvelopes.push({ id: envelopeId, name: r.name, principalId: r.principalId, brandIds: r.brandIds, categoryIds, tradeBudgetId: budget.id, periodStart: r.periodStart, periodEnd: r.periodEnd, supportRatePct: 0.06, cap: r.amount, status: "approved", approvedById: input.byPersonId, approvedAt: now, reportingCadence: "per_promotion" });
          r.envelopeId = envelopeId;
        }
        r.status = input.decision;
        r.decidedById = input.byPersonId;
        r.decidedAt = now;
        r.note = input.note ?? null;
        log(w, now, human(input.byPersonId), `envelopeRequest.${input.decision}`, { kind: "envelopeRequest", id }, `${input.decision === "approved" ? "Approved" : "Rejected"} ${r.name}`, r.note);
        return copyOf(r);
      })
  };
}

export function promotionWrites(s: WriteStore): Omit<PromotionsApi, "list" | "get" | "lines"> {
  const find = (w: World, id: string) => must(w.promotions.find((p) => p.id === id), `Promotion ${id}`);
  const approval = (w: World, id: string, entry: Omit<ApprovalEntry, "at">, next: Partial<Promotion>, action: string, summary: string) => {
    const p = find(w, id);
    p.approvals.push({ ...entry, at: s.nowIso() });
    Object.assign(p, next);
    // A legacy write on a trade activity: the stage code follows (services/legacyStage.ts, D95).
    followLegacyWrite(p, s.nowIso());
    log(w, s.nowIso(), human(entry.byId), action, { kind: "promotion", id }, summary, entry.note);
    return copyOf(p);
  };
  const pendingStep = (p: Promotion): "funds" | "authority" => {
    if (p.status === "pending_funds") return "funds";
    if (p.status === "pending_authority") return "authority";
    return refuse(`${p.name} is not awaiting approval.`);
  };
  return {
    createDraft: async (input: DraftInput, by: Actor) =>
      s.write(["promotions", "promotionLines"], (w) => {
        const now = s.nowIso();
        const p = createDraftIn(w, input, now);
        log(w, now, by, "promotion.created", { kind: "promotion", id: p.id }, `Created ${p.name} at ${formatAed(p.plannedSpend)}`);
        return copyOf(p as Promotion);
      }),
    updateDraft: async (id, patch, by) =>
      s.write(["promotions", "promotionLines"], (w) => {
        const p = find(w, id);
        if (p.status !== "draft" && p.status !== "sent_back") refuse(`${p.name} is locked. A change needs an authorised revision.`);
        const { lines, agreeProposal, agreedAt, ...fields } = patch;
        if (fields.start !== undefined) mustIso(fields.start, "start date");
        if (fields.end !== undefined) mustIso(fields.end, "end date");
        Object.assign(p, fields);
        if (p.end < p.start) invalid("The window ends before it starts.");
        if (fields.envelopeId !== undefined || fields.start !== undefined || fields.end !== undefined) checkEnvelope(w, p.envelopeId, p.brandId, p.start, p.end);
        if (lines !== undefined) applyLines(w, p, buildLines(id, lines), lines);
        if (agreeProposal === true) {
          const when = agreedAt === undefined ? s.nowIso() : mustIso(agreedAt, "agreement date");
          if (when > s.nowIso()) invalid("The agreement date cannot be in the future.");
          p.proposalAgreedAt = when;
          if (p.stage === "proposal") p.stage = "budget";
        }
        log(w, s.nowIso(), by, "promotion.updated", { kind: "promotion", id }, `Updated ${p.name}: ${formatAed(p.plannedSpend)}`);
        return copyOf(p);
      }),
    submit: async (id, by) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "draft" && p.status !== "sent_back") refuse(`${p.name} has already been submitted.`);
        if (p.hold) refuse(`${p.name} is held by the Budget Guardian: ${p.hold.reason} Release the hold before submitting.`);
        if (!(p.plannedSpend > 0)) invalid("Add at least one line with spend before submitting.");
        const now = s.nowIso();
        if (p.tradeActivity !== undefined) {
          // A trade activity routes at submit (the approver fields and Routing_JSON). This legacy path routes it under
          // the Lean preset, which is the legacy process (funds review always, then the amount tier), so the legacy
          // funds and authority steps keep their meaning; the rebuilt screens submit through tradeActivities.submit
          // under the active preset. After a principal return the graph runs the full chain again from level 1.
          const ta = p as TradeActivity;
          const code = ta.tradeActivity.stageCode;
          if (code !== "ACT.REQ" && code !== "ACT.UPLOAD" && code !== "ACT.PRINCIPAL_RET") refuse(`${p.name} has already been submitted.`);
          const trigger = code === "ACT.PRINCIPAL_RET" ? "principal_return" : p.status === "sent_back" ? "resubmit" : "submit";
          // The legacy process always has the funds step (forced inside the routing record, so the hash covers it).
          const outcome = routeActivity(ta, w, now, { trigger, utilisationPct: utilisationPct(w, p), preset: "lean", forceFundsReview: trigger !== "principal_return" });
          if (outcome.blocked) refuse(`${p.name} cannot be routed: ${outcome.blockReasons.join(" ")}`);
          ta.tradeActivity = withRouting(ta.tradeActivity, outcome);
          if (trigger === "principal_return") {
            if (p.status === "sent_back") p.revision += 1;
            p.requestedSpend = p.requestedSpend ?? p.plannedSpend;
            p.submittedAt = now;
            enterStage(ta, stageAfter(ta, "ACT.PRINCIPAL_RET") ?? "ACT.L1", now);
            log(w, now, by, "promotion.submitted", { kind: "promotion", id }, `Resubmitted ${p.name} after the principal's return at ${formatAed(p.plannedSpend)}`);
            return copyOf(p);
          }
          ta.tradeActivity.stageCode = "ACT.FUNDS";
          ta.tradeActivity.stageEnteredAt = now;
        }
        if (p.status === "sent_back") p.revision += 1;
        p.status = "pending_funds";
        p.stage = "approve";
        p.requestedSpend = p.requestedSpend ?? p.plannedSpend;
        p.submittedAt = now;
        log(w, now, by, "promotion.submitted", { kind: "promotion", id }, `Submitted ${p.name} for funds approval at ${formatAed(p.plannedSpend)}`);
        return copyOf(p);
      }),
    setHold: async (id, input) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        const reason = input.reason.trim();
        if (reason === "") invalid("Say why the plan is held or released.");
        if (input.hold) {
          if (p.status !== "draft" && p.status !== "sent_back") refuse(`Only a plan in progress can be held; ${p.name} is not.`);
          if (p.hold) refuse(`${p.name} is already held.`);
          p.hold = { at: s.nowIso(), by: input.by, reason };
        } else {
          if (!p.hold) refuse(`${p.name} is not held.`);
          p.hold = null;
        }
        log(w, s.nowIso(), input.by, input.hold ? "promotion.held" : "promotion.hold_released", { kind: "promotion", id }, input.hold ? `Held ${p.name}` : `Released the hold on ${p.name}`, reason);
        return copyOf(p);
      }),
    approveFunds: async (id, input) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "pending_funds") refuse(`${p.name} is not awaiting the funds step.`);
        const next: Partial<Promotion> = input.next === "authority" ? { status: "pending_authority" } : { status: "approved", stage: "publish" };
        return approval(w, id, { step: "funds", decision: input.note ? "approved_with_note" : "approved", byId: input.byPersonId, note: input.note ?? null }, next, "promotion.funds_approved", input.next === "authority" ? "Funds approved; routed to the authority step" : "Funds approved; promotion approved");
      }),
    approveAuthority: async (id, input) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "pending_authority") refuse(`${p.name} is not awaiting the authority step.`);
        return approval(w, id, { step: "authority", decision: input.note ? "approved_with_note" : "approved", byId: input.byPersonId, note: input.note ?? null }, { status: "approved", stage: "publish" }, "promotion.authority_approved", "Authority approved; plan locked");
      }),
    sendBack: async (id, input) =>
      s.write(["promotions"], (w) => {
        if (input.note.trim() === "") invalid("Say what needs to change.");
        const p = find(w, id);
        const step = pendingStep(p);
        // A trade activity counts its send-backs (Send_Back_Count): a resubmit then reads as a revision.
        if (p.tradeActivity !== undefined) p.tradeActivity.sendBackCount += 1;
        return approval(w, id, { step, decision: "sent_back", byId: input.byPersonId, note: input.note }, { status: "sent_back", stage: "build" }, "promotion.sent_back", `Sent back at the ${step} step`);
      }),
    reject: async (id, input) =>
      s.write(["promotions"], (w) => {
        if (input.note.trim() === "") invalid("Give the reason for rejecting.");
        const step = pendingStep(find(w, id));
        return approval(w, id, { step, decision: "rejected", byId: input.byPersonId, note: input.note }, { status: "rejected" }, "promotion.rejected", `Rejected at the ${step} step`);
      }),
    advance: async (id, to, by) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "approved") refuse(`${p.name} must be approved before it moves on.`);
        if (AFTER_APPROVAL.indexOf(to) <= AFTER_APPROVAL.indexOf(p.stage)) refuse(`${p.name} is already past ${to}.`);
        p.stage = to;
        if (to === "closed") p.status = "closed";
        followLegacyWrite(p, s.nowIso());
        log(w, s.nowIso(), by, "promotion.advanced", { kind: "promotion", id }, `Moved ${p.name} to ${to}`);
        return copyOf(p);
      })
  };
}
