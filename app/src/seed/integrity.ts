// Referential integrity for a World: every id is unique and every foreign key resolves. Used by seed and service tests.
import { COLLECTION_KEYS, RECORD_KIND_COLLECTION, type Actor, type CollectionKey, type RecordRef, type World } from "@/domain/types";

export function integrityErrors(w: World): string[] {
  const errors: string[] = [];
  const index = new Map<CollectionKey, Set<string>>();
  for (const key of COLLECTION_KEYS) {
    const ids = (w[key] as Array<{ id: string }>).map((r) => r.id);
    const set = new Set(ids);
    if (set.size !== ids.length) errors.push(`${key}: duplicate ids`);
    index.set(key, set);
  }
  const has = (key: CollectionKey, id: string) => index.get(key)?.has(id) === true;
  const fk = (label: string, key: CollectionKey, id: string | null | undefined) => {
    if (id !== null && id !== undefined && !has(key, id)) errors.push(`${label} → ${key}/${id}`);
  };
  const fks = (label: string, key: CollectionKey, ids: string[]) => ids.forEach((id) => fk(label, key, id));
  const actor = (label: string, a: Actor) => (a.kind === "human" ? fk(label, "people", a.personId) : undefined);
  const recordRef = (label: string, r: RecordRef) => fk(label, RECORD_KIND_COLLECTION[r.kind], r.id);

  w.brands.forEach((x) => (fk(`brand ${x.id}`, "principals", x.principalId), fk(`brand ${x.id}`, "categories", x.categoryId)));
  w.categories.forEach((x) => fk(`category ${x.id}`, "categories", x.parentId));
  w.principals.forEach((x) => fk(`principal ${x.id}`, "people", x.contactId));
  w.skus.forEach((x) => (fk(`sku ${x.id}`, "brands", x.brandId), fk(`sku ${x.id}`, "categories", x.categoryId)));
  w.retailPartners.forEach((x) => fk(`partner ${x.id}`, "people", x.contactId));
  w.stores.forEach((x) => fk(`store ${x.id}`, "retailPartners", x.partnerId));
  w.authorityRules.forEach((x) => fks(`authority ${x.id}`, "mechanics", x.mechanicIds));
  w.people.forEach((x) => fk(`person ${x.id}`, x.orgKind === "principal" ? "principals" : "retailPartners", x.orgKind === "distributor" ? null : x.orgId));
  w.tradeBudgets.forEach((x) => fk(`budget ${x.id}`, "principals", x.principalId));
  w.supportEnvelopes.forEach((x) => {
    const l = `envelope ${x.id}`;
    fk(l, "principals", x.principalId), fks(l, "brands", x.brandIds), fks(l, "categories", x.categoryIds), fk(l, "tradeBudgets", x.tradeBudgetId), fk(l, "people", x.approvedById);
  });
  w.envelopeRequests.forEach((x) => {
    const l = `envelope request ${x.id}`;
    fk(l, "principals", x.principalId), fk(l, "supportEnvelopes", x.envelopeId), fks(l, "brands", x.brandIds), fk(l, "people", x.requestedById), fk(l, "people", x.decidedById);
  });
  w.promotions.forEach((x) => {
    const l = `promotion ${x.id}`;
    fk(l, "principals", x.principalId), fk(l, "brands", x.brandId), fk(l, "retailPartners", x.partnerId), fk(l, "supportEnvelopes", x.envelopeId), fk(l, "people", x.ownerId);
    fk(l, "seasonalWindows", x.seasonalWindowId), fk(l, "nextCycleRecommendations", x.sourceRecommendationId), fks(l, "stores", x.storeIds), fks(l, "mechanics", x.mechanicIds);
    x.approvals.forEach((a) => fk(l, "people", a.byId));
  });
  w.promotionLines.forEach((x) => {
    const l = `line ${x.id}`;
    fk(l, "promotions", x.promotionId), fk(l, "mechanics", x.mechanicId), fk(l, "skus", x.skuId), fk(l, "stores", x.storeId);
  });
  w.tradeTerms.forEach((x) => (fk(`terms ${x.id}`, "promotions", x.promotionId), fk(`terms ${x.id}`, "retailPartners", x.partnerId), fk(`terms ${x.id}`, "people", x.acceptedById)));
  w.storeReadiness.forEach((x) => (fk(`readiness ${x.id}`, "promotions", x.promotionId), fk(`readiness ${x.id}`, "stores", x.storeId)));
  w.storeVisits.forEach((x) => (fk(`visit ${x.id}`, "promotions", x.promotionId), fk(`visit ${x.id}`, "stores", x.storeId), fk(`visit ${x.id}`, "people", x.merchandiserId)));
  w.evidence.forEach((x) => {
    const l = `evidence ${x.id}`;
    fk(l, "storeVisits", x.visitId), fk(l, "promotions", x.promotionId), fk(l, "stores", x.storeId), fk(l, "people", x.capturedBy.personId), fk(l, "people", x.override?.byId);
  });
  w.sellOut.forEach((x) => (fk(`sell-out ${x.id}`, "skus", x.skuId), fk(`sell-out ${x.id}`, "retailPartners", x.partnerId)));
  w.erpInvoices.forEach((x) => (fk(`invoice ${x.id}`, "retailPartners", x.partnerId), fk(`invoice ${x.id}`, "principals", x.principalId), fks(`invoice ${x.id}`, "skus", x.lines.map((l) => l.skuId))));
  w.claims.forEach((x) => (fk(`claim ${x.id}`, "retailPartners", x.partnerId), fk(`claim ${x.id}`, "principals", x.principalId), fk(`claim ${x.id}`, "promotions", x.promotionId)));
  w.claimLines.forEach((x) => {
    const l = `claim line ${x.id}`;
    fk(l, "claims", x.claimId), fk(l, "promotions", x.promotionId), fks(l, "promotionLines", x.promotionLineIds), fk(l, "mechanics", x.mechanicId), fk(l, "skus", x.skuId), fks(l, "stores", x.storeIds);
  });
  w.matchResults.forEach((x) => {
    const l = `match ${x.id}`;
    fk(l, "claimLines", x.claimLineId), fks(l, "promotionLines", x.promotionLineIds), fks(l, "erpInvoices", x.erpInvoiceIds), fks(l, "evidence", x.evidenceIds);
    fk(l, "claimLines", x.duplicateOfLineId), fk(l, "agentRuns", x.agentRunId), fk(l, "aiOutputs", x.explanationId);
  });
  w.disputes.forEach((x) => {
    const l = `dispute ${x.id}`;
    fk(l, "claims", x.claimId), fk(l, "claimLines", x.claimLineId), fk(l, "claimPacks", x.claimPackId), fk(l, "retailPartners", x.partnerId), fk(l, "principals", x.principalId);
    fks(l, "stores", x.storeIds), actor(l, x.raisedBy), fk(l, "aiOutputs", x.letterId);
    x.thread.forEach((m) => (actor(l, m.actor), fk(l, "evidence", m.evidenceId)));
    if ((x.claimLineId === null) === (x.claimPackId === null)) errors.push(`${l}: needs exactly one of claimLineId / claimPackId`);
  });
  w.settlements.forEach((x) => {
    const l = `settlement ${x.id}`;
    fk(l, "claims", x.claimId), fks(l, "claimLines", x.allocations.map((a) => a.lineId)), actor(l, x.approvedBy), fk(l, "creditNotes", x.creditNoteId);
  });
  w.creditNotes.forEach((x) => (fk(`credit note ${x.id}`, "settlements", x.settlementId), fk(`credit note ${x.id}`, "retailPartners", x.partnerId)));
  w.claimPacks.forEach((x) => {
    const l = `claim pack ${x.id}`;
    fk(l, "principals", x.principalId), fks(l, "promotions", x.promotionIds), actor(l, x.draftedBy), fk(l, "people", x.confirmedById), fk(l, "aiOutputs", x.narrativeId);
  });
  w.paymentConfirmations.forEach((x) => (fk(`payment ${x.id}`, "claimPacks", x.claimPackId), fk(`payment ${x.id}`, "people", x.recordedById)));
  w.scorecards.forEach((x) => (fk(`scorecard ${x.id}`, "promotions", x.promotionId), fk(`scorecard ${x.id}`, "people", x.finalisedById), fk(`scorecard ${x.id}`, "aiOutputs", x.verdictId)));
  w.nextCycleRecommendations.forEach((x) => {
    const l = `recommendation ${x.id}`;
    fk(l, "scorecards", x.scorecardId), fk(l, "promotions", x.sourcePromotionId), fk(l, "promotions", x.createdPromotionId), fk(l, "agentRuns", x.agentRunId);
    fks(l, "mechanics", x.proposedMix.map((m) => m.mechanicId)), fk(l, "aiOutputs", x.rationaleId);
  });
  w.agentRuns.forEach((x) => {
    x.recordsTouched.forEach((r) => recordRef(`agent run ${x.id}`, r));
    if (x.undo !== null) recordRef(`agent run ${x.id} undo`, x.undo.target);
  });
  w.aiOutputs.forEach((x) => recordRef(`ai output ${x.id}`, x.recordRef));
  w.activity.forEach((x) => (actor(`activity ${x.id}`, x.actor), recordRef(`activity ${x.id}`, x.recordRef)));
  w.aiConversations.forEach((x) => fk(`conversation ${x.id}`, "people", x.personId));
  return errors;
}
