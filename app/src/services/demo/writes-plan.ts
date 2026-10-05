// Demo writes for envelopes and promotions. Rules that need maths (authority routing, envelope headroom) are
// decided by the 2C engines and passed in; these writes only enforce state transitions and plain data rules.
import { buildTradeActivity, buildTradeLine, envelopeWithPlan, isInPlanning, taxRateFor, withLineTotals, type TradeLineHint } from "@/domain/engines";
import type { Actor, Promotion, PromotionLine, TradeActivity, World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import type { DraftInput, EnvelopesApi, LineInput, PromotionsApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse } from "./support";
import type { WriteStore } from "./store";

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

/**
 * The plan writes left on the promotions API: create, edit while in planning, and the Budget Guardian's hold. The legacy
 * submit / funds / authority / send-back / reject / advance writes are gone (D62, fix-1): every trade activity moves on
 * its own steps through tradeActivities.*, and the gates here read the stage code (isInPlanning), never the legacy pair.
 */
export function promotionWrites(s: WriteStore): Omit<PromotionsApi, "list" | "get" | "lines"> {
  const find = (w: World, id: string) => must(w.promotions.find((p) => p.id === id), `Promotion ${id}`);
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
        if (!isInPlanning(p)) refuse(`${p.name} is locked. A change needs an authorised revision.`);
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
        }
        log(w, s.nowIso(), by, "promotion.updated", { kind: "promotion", id }, `Updated ${p.name}: ${formatAed(p.plannedSpend)}`);
        return copyOf(p);
      }),
    setHold: async (id, input) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        const reason = input.reason.trim();
        if (reason === "") invalid("Say why the plan is held or released.");
        if (input.hold) {
          if (!isInPlanning(p)) refuse(`Only a plan in progress can be held; ${p.name} is not.`);
          if (p.hold) refuse(`${p.name} is already held.`);
          p.hold = { at: s.nowIso(), by: input.by, reason };
        } else {
          if (!p.hold) refuse(`${p.name} is not held.`);
          p.hold = null;
        }
        log(w, s.nowIso(), input.by, input.hold ? "promotion.held" : "promotion.hold_released", { kind: "promotion", id }, input.hold ? `Held ${p.name}` : `Released the hold on ${p.name}`, reason);
        return copyOf(p);
      })
  };
}
