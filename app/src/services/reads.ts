// The read half of the services, over any in-memory World: the demo store and the Kissflow services (hydrated from
// Kissflow) both serve their reads from here. Every result is a deep copy, so callers (and the query cache) can never
// mutate the world by accident.
import { myActivityTasks, stageAssignees } from "@/domain/engines/activityFlow";
import type { ConfigCollectionKey, ConfigRow, ConfigWorld, RecordRef, TradeActivity, World } from "@/domain/types";
import type { AgreementsApi, ActivityApi, AgentsApi, ConfigApi, ClaimPacksApi, ClaimsApi, DisputesApi, EnvelopesApi, ExecutionApi, LearningApi, MastersApi, PerformanceApi, PromotionsApi, SettlementsApi, TradeActivitiesApi } from "./contracts";
import { ServiceError } from "./contracts";

/** The one thing the reads need: the live world (never mutated here). */
export interface WorldReader {
  world(): World;
}

const copy = <T>(x: T): Promise<T> => Promise.resolve(structuredClone(x));
const eq = <T>(value: T, wanted: T | undefined) => wanted === undefined || value === wanted;
const oneOf = <T>(value: T, wanted: readonly T[] | undefined) => wanted === undefined || wanted.includes(value);
const sameRef = (a: RecordRef, b: RecordRef | undefined) => b === undefined || (a.kind === b.kind && a.id === b.id);
/**
 * Date filters take canonical Dubai timestamps ("YYYY-MM-DDTHH:mm:ss+04:00", lib/time `dubaiDayStart` for a date input):
 * they compare as strings, so any other form (a bare date, a "Z" time) silently filters wrongly. Both ends inclusive.
 */
const inRange = (iso: string, from?: string, to?: string) => (from === undefined || iso >= from) && (to === undefined || iso <= to);
/** Newest first; entries written in the same second keep their write order (ids ascend). */
const newestFirst = <T extends { at: string; id: string }>(xs: T[]) => [...xs].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));

export function mastersReads(s: WorldReader): Omit<MastersApi, "update"> {
  const w = () => s.world();
  return {
    principals: () => copy(w().principals),
    brands: () => copy(w().brands),
    categories: () => copy(w().categories),
    skus: (f = {}) => {
      const brandIds = f.principalId === undefined ? null : new Set(w().brands.filter((b) => b.principalId === f.principalId).map((b) => b.id));
      return copy(w().skus.filter((x) => eq(x.brandId, f.brandId) && (brandIds === null || brandIds.has(x.brandId))));
    },
    retailPartners: () => copy(w().retailPartners),
    stores: (f = {}) => copy(w().stores.filter((x) => eq(x.partnerId, f.partnerId))),
    mechanics: () => copy(w().mechanics),
    seasonalWindows: () => copy(w().seasonalWindows),
    authorityRules: () => copy(w().authorityRules),
    policy: async () => {
      const p = w().policies[0];
      if (p === undefined) throw new ServiceError("not_found", "No policy is configured.");
      return structuredClone(p);
    },
    people: (f = {}) => copy(w().people.filter((x) => eq(x.role, f.role) && eq(x.orgId, f.orgId))),
    person: (id) => copy(w().people.find((x) => x.id === id) ?? null)
  };
}

export function envelopeReads(s: WorldReader): Pick<EnvelopesApi, "list" | "get" | "budgets" | "requests"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().supportEnvelopes.filter((x) => eq(x.principalId, f.principalId))),
    get: (id) => copy(w().supportEnvelopes.find((x) => x.id === id) ?? null),
    budgets: (f = {}) => copy(w().tradeBudgets.filter((x) => eq(x.principalId, f.principalId))),
    requests: (f = {}) => copy(w().envelopeRequests.filter((x) => eq(x.principalId, f.principalId) && oneOf(x.status, f.status)))
  };
}

export function promotionReads(s: WorldReader): Pick<PromotionsApi, "list" | "get" | "lines"> {
  const w = () => s.world();
  return {
    list: (f = {}) =>
      copy(w().promotions.filter((p) => oneOf(p.id, f.ids) && oneOf(p.stage, f.stage) && oneOf(p.status, f.status) && eq(p.principalId, f.principalId) && eq(p.partnerId, f.partnerId) && eq(p.envelopeId, f.envelopeId) && eq(p.ownerId, f.ownerId))),
    get: (id) => copy(w().promotions.find((p) => p.id === id) ?? null),
    lines: (promotionId) => copy(w().promotionLines.filter((l) => l.promotionId === promotionId))
  };
}

/** Trade activities (rebase Phase 2): the promotions that carry trade-activity fields, and "my tasks" by the assignee fields. */
export function tradeActivityReads(s: WorldReader): Pick<TradeActivitiesApi, "list" | "get" | "myTasks" | "changeRequests"> {
  const w = () => s.world();
  const all = () => w().promotions.filter((p): p is TradeActivity => p.tradeActivity !== undefined);
  return {
    list: (f = {}) =>
      copy(
        all().filter(
          (p) =>
            oneOf(p.id, f.ids) && oneOf(p.tradeActivity.stageCode, f.stageCodes) && eq(p.principalId, f.principalId) && eq(p.partnerId, f.partnerId) && eq(p.ownerId, f.ownerId) &&
            (f.assigneeId === undefined || stageAssignees(p, w()).personIds.includes(f.assigneeId))
        )
      ),
    get: (id) => copy(all().find((p) => p.id === id) ?? null),
    myTasks: (personId) => copy(myActivityTasks(w(), personId)),
    changeRequests: (f = {}) => copy(w().changeRequests.filter((r) => eq(r.targetActivityId, f.activityId)))
  };
}

export function executionReads(s: WorldReader): Pick<ExecutionApi, "terms" | "readiness" | "visits" | "evidence"> {
  const w = () => s.world();
  return {
    terms: (f = {}) => copy(w().tradeTerms.filter((t) => eq(t.promotionId, f.promotionId) && eq(t.partnerId, f.partnerId) && oneOf(t.status, f.status))),
    readiness: (f = {}) => copy(w().storeReadiness.filter((r) => eq(r.promotionId, f.promotionId) && eq(r.storeId, f.storeId))),
    /** `on` is a Dubai calendar date "YYYY-MM-DD", matched against the start of scheduledFor. */
    visits: (f = {}) =>
      copy(w().storeVisits.filter((v) => eq(v.promotionId, f.promotionId) && eq(v.storeId, f.storeId) && eq(v.merchandiserId, f.merchandiserId) && oneOf(v.status, f.status) && (f.on === undefined || v.scheduledFor.startsWith(f.on)))),
    evidence: (f = {}) => copy(w().evidence.filter((e) => eq(e.promotionId, f.promotionId) && eq(e.storeId, f.storeId)))
  };
}

export function performanceReads(s: WorldReader): PerformanceApi {
  const w = () => s.world();
  return {
    sellOut: (f) => copy(w().sellOut.filter((r) => (f.skuIds === undefined || f.skuIds.includes(r.skuId)) && eq(r.partnerId, f.partnerId) && inRange(r.weekStart, f.from, f.to))),
    erpInvoices: (f = {}) => copy(w().erpInvoices.filter((i) => eq(i.partnerId, f.partnerId) && eq(i.principalId, f.principalId) && inRange(i.invoiceDate, f.from, f.to)))
  };
}

export function claimReads(s: WorldReader): Pick<ClaimsApi, "list" | "get" | "lines" | "matchResults"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().claims.filter((c) => eq(c.partnerId, f.partnerId) && eq(c.principalId, f.principalId) && eq(c.promotionId, f.promotionId) && oneOf(c.status, f.status))),
    get: (id) => copy(w().claims.find((c) => c.id === id) ?? null),
    lines: (f) => copy(w().claimLines.filter((l) => eq(l.claimId, f.claimId) && eq(l.promotionId, f.promotionId)).sort((a, b) => a.lineNo - b.lineNo)),
    matchResults: (f) => {
      const lineIds = f.claimId === undefined ? null : new Set(w().claimLines.filter((l) => l.claimId === f.claimId).map((l) => l.id));
      return copy(w().matchResults.filter((m) => eq(m.claimLineId, f.claimLineId) && (lineIds === null || lineIds.has(m.claimLineId))));
    }
  };
}

export function disputeReads(s: WorldReader): Pick<DisputesApi, "list" | "get"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().disputes.filter((d) => oneOf(d.status, f.status) && eq(d.partnerId, f.partnerId) && eq(d.principalId, f.principalId) && eq(d.claimId, f.claimId))),
    get: (id) => copy(w().disputes.find((d) => d.id === id) ?? null)
  };
}

export function settlementReads(s: WorldReader): Pick<SettlementsApi, "list" | "creditNotes"> {
  const w = () => s.world();
  return {
    list: (f = {}) => {
      const claimIds = f.partnerId === undefined ? null : new Set(w().claims.filter((c) => c.partnerId === f.partnerId).map((c) => c.id));
      return copy(w().settlements.filter((x) => eq(x.claimId, f.claimId) && (claimIds === null || (x.claimId !== null && claimIds.has(x.claimId)))));
    },
    creditNotes: (f = {}) => copy(w().creditNotes.filter((c) => eq(c.partnerId, f.partnerId) && eq(c.settlementId, f.settlementId)))
  };
}

export function claimPackReads(s: WorldReader): Pick<ClaimPacksApi, "list" | "get" | "payments"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().claimPacks.filter((p) => eq(p.principalId, f.principalId) && oneOf(p.status, f.status))),
    get: (id) => copy(w().claimPacks.find((p) => p.id === id) ?? null),
    payments: (f = {}) => copy(w().paymentConfirmations.filter((p) => eq(p.claimPackId, f.claimPackId)))
  };
}

export function learningReads(s: WorldReader): Pick<LearningApi, "scorecards" | "recommendations" | "aiOutputs"> {
  const w = () => s.world();
  return {
    scorecards: (f = {}) => copy(w().scorecards.filter((x) => eq(x.promotionId, f.promotionId))),
    recommendations: (f = {}) => copy(w().nextCycleRecommendations.filter((x) => eq(x.sourcePromotionId, f.sourcePromotionId))),
    aiOutputs: (f = {}) => copy(w().aiOutputs.filter((o) => sameRef(o.recordRef, f.recordRef) && eq(o.kind, f.kind)))
  };
}

export function agentReads(s: WorldReader): Pick<AgentsApi, "runs" | "policies"> {
  const w = () => s.world();
  return {
    /** `since` is a canonical Dubai timestamp; runs at or after it are returned. */
    runs: (f = {}) => copy(newestFirst(w().agentRuns.filter((r) => eq(r.agent, f.agent) && (f.since === undefined || r.at >= f.since) && (f.recordRef === undefined || r.recordsTouched.some((t) => sameRef(t, f.recordRef)))))),
    policies: () => copy(w().agentPolicies)
  };
}

export function activityReads(s: WorldReader): Pick<ActivityApi, "list"> {
  return {
    list: (f = {}) => copy(newestFirst(s.world().activity.filter((a) => sameRef(a.recordRef, f.recordRef))).slice(0, f.limit ?? Number.POSITIVE_INFINITY))
  };
}

/**
 * Whether a configuration row is in force (not retired): status Active for most rows, Active on for notification rules
 * and dispute routes, planned or active for delegations. Outbox entries and policy keys are always in force.
 */
export function configRowActive<K extends ConfigCollectionKey>(collection: K, row: ConfigRow<K>): boolean {
  const r = row as { status?: unknown; active?: unknown };
  if (collection === "notificationRules" || collection === "disputeRoutes") return r.active === true;
  if (collection === "delegations") return r.status === "planned" || r.status === "active";
  if (collection === "notificationLog" || collection === "policySettings") return true;
  return r.status === "active";
}

export function configReads(s: WorldReader): Pick<ConfigApi, "list" | "get"> {
  return {
    list: <K extends ConfigCollectionKey>(collection: K, f: { activeOnly?: boolean } = {}) =>
      copy((s.world()[collection] as Array<ConfigRow<K>>).filter((r) => f.activeOnly !== true || configRowActive(collection, r)) as ConfigWorld[K]),
    get: <K extends ConfigCollectionKey>(collection: K, id: string) => copy((s.world()[collection] as Array<ConfigRow<K>>).find((r) => r.id === id) ?? null)
  };
}

/** Agreements and rebates (rebase Phase 5). */
export function agreementReads(s: WorldReader): Pick<AgreementsApi, "list" | "get" | "elements" | "accruals" | "settlements"> {
  const w = () => s.world();
  return {
    list: () => copy(w().agreements),
    get: (id) => copy(w().agreements.find((a) => a.id === id) ?? null),
    elements: () => copy(w().agreementElements),
    accruals: (f = {}) => copy(w().rebateAccruals.filter((r) => eq(r.agreementId, f.agreementId) && eq(r.settlementId ?? undefined, f.settlementId))),
    settlements: (f = {}) => copy(w().rebateSettlements.filter((r) => eq(r.agreementId, f.agreementId)))
  };
}
