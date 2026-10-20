// Integrity for a World: unique ids, every foreign key resolves, every date is canonical and the money adds up.
// The seed tests assert it and the demo store runs it after every write, so no write can store a broken world.
import {
  CONFIG_COLLECTION_KEYS, CONFIG_POLICY_DEFAULTS, COLLECTION_KEYS, POSITIONS, RECORD_KIND_COLLECTION, type Actor, type CollectionKey, type ConfigCollectionKey, type ConfigWorld,
  type RecordRef, type World
} from "@/domain/types";
import { CANONICAL_ISO } from "@/lib/time";

/**
 * A string that IS a date or timestamp (bare date, space or T separated time, optional seconds, fraction and zone)
 * must be canonical Dubai form, because shiftWorld re-dates only those. Anchored at both ends, so free text that
 * merely starts with a date ("2026-10-01 works for the revisit") is prose, not a malformed date.
 */
const LOOKS_LIKE_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const OPEN_DISPUTE = new Set(["raised", "with_retailer", "responded"]);
/** Money compared in whole fils, so float noise from sums (0.1 + 0.2) never counts as a mismatch. */
const fils = (x: number) => Math.round(x * 100);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function dateErrors<K extends string>(w: Record<K, unknown>, keys: readonly K[], errors: string[]): void {
  const walk = (v: unknown, path: string): void => {
    if (typeof v === "string") {
      if (LOOKS_LIKE_DATE.test(v) && !CANONICAL_ISO.test(v)) errors.push(`${path} is not a canonical Dubai date (${v})`);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v !== null && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  for (const key of keys) (w[key] as Array<{ id: string }>).forEach((r) => walk(r, `${key}/${r.id}`));
}

function moneyErrors(w: World, errors: string[]): void {
  const settled = new Map<string, number>();
  // A posting set reversed before posting (D54, D67) settles nothing, whatever its legacy projection still reads (D74).
  for (const st of w.settlements) if (st.status !== "reversed" && st.postingSet?.parkStatus !== "reversed") for (const a of st.allocations) settled.set(a.lineId, (settled.get(a.lineId) ?? 0) + a.amount);
  const openDisputed = new Map<string, number>();
  for (const d of w.disputes) if (d.claimLineId !== null && OPEN_DISPUTE.has(d.status)) openDisputed.set(d.claimLineId, (openDisputed.get(d.claimLineId) ?? 0) + d.amount);

  for (const l of w.claimLines) {
    const amounts = { claimed: l.claimedAmount, accepted: l.acceptedAmount, disputed: l.disputedAmount, recovered: l.recoveredAmount, "written-off": l.writtenOffAmount };
    for (const [name, x] of Object.entries(amounts)) if (!(fils(x) >= 0)) errors.push(`claim line ${l.id} has a negative or missing ${name} amount`);
    if (fils(l.acceptedAmount + l.disputedAmount + l.recoveredAmount + l.writtenOffAmount) > fils(l.claimedAmount)) errors.push(`claim line ${l.id} decides more than its claimed amount`);
    if (fils(settled.get(l.id) ?? 0) > fils(l.acceptedAmount)) errors.push(`claim line ${l.id} is settled beyond its accepted amount`);
    if (fils(openDisputed.get(l.id) ?? 0) !== fils(l.disputedAmount)) errors.push(`claim line ${l.id} has a disputed amount that does not match its open disputes`);
  }

  const lineClaim = new Map(w.claimLines.map((l) => [l.id, l.claimId]));
  const settlementAmount = new Map(w.settlements.map((st) => [st.id, st.amount]));
  for (const st of w.settlements) {
    if (fils(st.amount) !== fils(sum(st.allocations.map((a) => a.amount)))) errors.push(`settlement ${st.id} does not equal the sum of its allocations`);
    // A posting round (D54, D63) may settle lines of every deduction linked to its activity; a legacy settlement one claim's.
    const ps = st.postingSet;
    const onActivity = (claimId: string | undefined) => {
      const c = claimId === undefined ? undefined : w.claims.find((x) => x.id === claimId);
      return c !== undefined && ps !== undefined && (c.deduction === undefined ? c.promotionId === ps.activityId : c.deduction.linkedActivityIds.includes(ps.activityId));
    };
    for (const a of st.allocations)
      if (lineClaim.has(a.lineId) && lineClaim.get(a.lineId) !== st.claimId && !(ps !== undefined && onActivity(lineClaim.get(a.lineId))))
        errors.push(`settlement ${st.id} allocates to ${a.lineId}, which is not on ${st.claimId}`);
  }
  for (const cn of w.creditNotes) {
    const amount = settlementAmount.get(cn.settlementId);
    if (amount !== undefined && fils(cn.amount) !== fils(amount)) errors.push(`credit note ${cn.id} does not match the amount of ${cn.settlementId}`);
  }

  const linesOf = new Map<string, number[]>();
  for (const l of w.promotionLines) {
    if (fils(l.plannedSpend) !== fils(l.plannedQty * l.unitRate)) errors.push(`promotion line ${l.id} spend is not quantity × rate`);
    linesOf.set(l.promotionId, [...(linesOf.get(l.promotionId) ?? []), l.plannedSpend]);
  }
  for (const p of w.promotions) if (fils(p.plannedSpend) !== fils(sum(linesOf.get(p.id) ?? []))) errors.push(`promotion ${p.id} planned spend is not the sum of its lines`);

  for (const d of w.disputes) {
    if (d.outcome !== null && fils(d.outcome.recovered + d.outcome.accepted + d.outcome.writtenOff) !== fils(d.amount)) errors.push(`dispute ${d.id} outcome does not add up to its amount`);
    if (d.outcome === null && !OPEN_DISPUTE.has(d.status)) errors.push(`dispute ${d.id} is closed without an outcome`);
  }
}

export function integrityErrors(w: World): string[] {
  const errors: string[] = [];
  const index = new Map<CollectionKey, Set<string>>();
  for (const key of COLLECTION_KEYS) {
    const ids = (w[key] as Array<{ id: string }>).map((r) => r.id);
    const set = new Set(ids);
    if (set.size !== ids.length) errors.push(`${key} has duplicate ids`);
    index.set(key, set);
  }
  const has = (key: CollectionKey, id: string) => index.get(key)?.has(id) === true;
  const fk = (label: string, key: CollectionKey, id: string | null | undefined) => {
    if (id !== null && id !== undefined && !has(key, id)) errors.push(`${label} points to ${key}/${id}, which does not exist`);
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
    if (x.hold) actor(l, x.hold.by);
    // Trade-activity fields (rebase Phase 2): references only. Legacy writes do not maintain these fields yet, so their
    // values are not checked against the legacy ones here (the compatibility tests cover the seed).
    const ta = x.tradeActivity;
    if (ta !== undefined) {
      fk(l, "legalEntities", ta.legalEntityId), fk(l, "salesUnits", ta.salesUnitId), fk(l, "activityTypes", ta.activityTypeId);
      if (ta.levels.length !== 4 || ta.levels.some((s, i) => s.level !== i + 1)) errors.push(`${l} needs approver slots for levels 1–4 in order`);
      ta.levels.forEach((s) => (fks(l, "people", [...s.approverIds, ...s.escalationIds]), fk(l, "people", s.approvedById)));
      fks(l, "people", [...ta.financeReviewerIds, ...ta.postingApproverIds, ...ta.cancellation.cancelApproverIds]);
      fk(l, "people", ta.principalDecision?.byId), fk(l, "people", ta.cancellation.cancelRaisedById), fk(l, "people", ta.cancellation.cancelFinalActorId);
      if (ta.routing !== null) {
        fks(l, "approvalRules", ta.routing.snapshot.ruleIds);
        ta.routing.snapshot.levels.forEach((s) => (fks(l, "people", [...s.personIds, ...s.escalationPersonIds]), fks(l, "approverDirectory", s.rowIds)));
      }
    }
  });
  w.promotionLines.forEach((x) => {
    const l = `promotion line ${x.id}`;
    fk(l, "promotions", x.promotionId), fk(l, "mechanics", x.mechanicId), fk(l, "skus", x.skuId), fk(l, "stores", x.storeId);
    if (x.tradeLine !== undefined) fk(l, "brands", x.tradeLine.brandId), fk(l, "categories", x.tradeLine.subCategoryId);
  });
  w.tradeTerms.forEach((x) => (fk(`terms ${x.id}`, "promotions", x.promotionId), fk(`terms ${x.id}`, "retailPartners", x.partnerId), fk(`terms ${x.id}`, "people", x.acceptedById)));
  w.storeReadiness.forEach((x) => (fk(`readiness ${x.id}`, "promotions", x.promotionId), fk(`readiness ${x.id}`, "stores", x.storeId)));
  w.storeVisits.forEach((x) => {
    const l = `visit ${x.id}`;
    fk(l, "promotions", x.promotionId), fk(l, "stores", x.storeId), fk(l, "people", x.merchandiserId);
    x.updates?.forEach((u) => fk(l, "people", u.byId));
  });
  w.evidence.forEach((x) => {
    const l = `evidence ${x.id}`;
    fk(l, "storeVisits", x.visitId), fk(l, "promotions", x.promotionId), fk(l, "stores", x.storeId), fk(l, "people", x.capturedBy.personId), fk(l, "people", x.override?.byId);
  });
  w.sellOut.forEach((x) => (fk(`sell-out ${x.id}`, "skus", x.skuId), fk(`sell-out ${x.id}`, "retailPartners", x.partnerId)));
  w.erpInvoices.forEach((x) => (fk(`invoice ${x.id}`, "retailPartners", x.partnerId), fk(`invoice ${x.id}`, "principals", x.principalId), fks(`invoice ${x.id}`, "skus", x.lines.map((l) => l.skuId))));
  w.claims.forEach((x) => {
    const l = `claim ${x.id}`;
    fk(l, "retailPartners", x.partnerId), fk(l, "principals", x.principalId), fk(l, "promotions", x.promotionId);
    // PG Deduction fields (rebase Phase 3): references only. Legacy claim writes do not maintain the match amounts yet, so
    // the seed tests (seed/deductions.test.ts) tie them to the lines, not this check (the demo store runs it on every write).
    const d = x.deduction;
    if (d !== undefined) {
      fks(l, "promotions", d.linkedActivityIds), fk(l, "promotions", d.proposedActivityId), fks(l, "salesUnits", d.suspectedSalesUnitIds), fks(l, "people", d.claimerIds), actor(l, d.claimDocument.uploadedBy);
    }
  });
  w.claimLines.forEach((x) => {
    const l = `claim line ${x.id}`;
    fk(l, "claims", x.claimId), fk(l, "promotions", x.promotionId), fks(l, "promotionLines", x.promotionLineIds), fk(l, "mechanics", x.mechanicId), fk(l, "skus", x.skuId), fks(l, "stores", x.storeIds);
    if (x.promotionId !== null && w.promotionLines.some((pl) => x.promotionLineIds.includes(pl.id) && pl.promotionId !== x.promotionId)) errors.push(`${l} claims against an activity line of another activity`);
    if (x.match !== undefined) {
      fk(l, "claimLines", x.match.duplicateOfLineId), fk(l, "brands", x.match.brandId);
      if (x.match.decidedBy !== null) actor(l, x.match.decidedBy);
      if ((x.match.decidedBy === null) !== (x.match.decidedAt === null)) errors.push(`${l} has a decision without its actor or time`);
    }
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
    if ((x.claimLineId === null) === (x.claimPackId === null)) errors.push(`${l} needs exactly one of a claim line or a claim pack`);
    if (x.route !== undefined) (fk(l, "disputeRoutes", x.route.routeId), fks(l, "people", x.route.ownerIds));
  });
  w.settlements.forEach((x) => {
    const l = `settlement ${x.id}`;
    // A round claimed through execution only (no deduction, T3.3) settles activity lines; a deduction round its claim lines.
    fk(l, "claims", x.claimId), fks(l, x.claimId === null ? "promotionLines" : "claimLines", x.allocations.map((a) => a.lineId)), actor(l, x.approvedBy), fk(l, "creditNotes", x.creditNoteId);
    if (x.claimId === null && x.postingSet === undefined) errors.push(`${l} has neither a claim nor a posting set`);
    // PG Posting Set (rebase Phase 3): its activity and lines, the credit note equal to the round, conservation of the base.
    // Only its own consistency: legacy settlement writes do not maintain it yet (the seed tests tie it to the allocations).
    const ps = x.postingSet;
    if (ps !== undefined) {
      fk(l, "promotions", ps.activityId), fk(l, "legalEntities", ps.legalEntityId), fk(l, "people", ps.postedById);
      // A set reversed before posting posts nothing (D67), so it may stay on an activity cancelled later (D132).
      if (ps.parkStatus !== "reversed" && w.promotions.find((p) => p.id === ps.activityId)?.tradeActivity?.stageCode === "ACT.CANCELLED") errors.push(`${l} posts for a cancelled activity`);
      if (fils(ps.totalBase + ps.totalTax) !== fils(ps.totalGross)) errors.push(`${l} posting set base and tax do not add up to its gross`);
      ps.lines.forEach((pl) => {
        if (pl.postingSetId !== x.id) errors.push(`${l} carries posting line ${pl.id} of another set`);
        fk(`${l} line ${pl.id}`, "promotionLines", pl.activityLineId);
        if (fils(pl.amountBase + pl.taxAmount) !== fils(pl.amountGross)) errors.push(`${l} line ${pl.id} base and tax do not add up`);
      });
      const cn = ps.lines.filter((pl) => pl.document === "customer_credit_note");
      if (ps.totalGross !== 0 && (cn.length !== 1 || fils(cn[0].amountGross) !== fils(ps.totalGross) || fils(cn[0].amountBase) !== fils(ps.totalBase))) errors.push(`${l} needs one customer credit note equal to the round`);
      if (fils(sum(ps.lines.filter((pl) => pl.document !== "customer_credit_note").map((pl) => pl.amountBase))) !== fils(ps.totalBase)) errors.push(`${l} recovery, distributor share and margin do not conserve the base`);
      if (ps.reversed !== (ps.parkStatus === "reversed")) errors.push(`${l} reversed flag and park status disagree`);
      if (ps.reversed && (ps.reversalReason ?? "").trim() === "") errors.push(`${l} is reversed without a reason`);
    }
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
  moneyErrors(w, errors);
  dateErrors(w, COLLECTION_KEYS, errors);
  // The configuration layer is part of the World (plan T1.3): its references and business keys too. Its duplicate-id
  // and date checks repeat the ones above word for word, so each problem is listed once.
  return [...new Set([...errors, ...configIntegrityErrors(w, w)])];
}

const POSITION_KEYS = new Set<string>(POSITIONS.map((p) => p.key));

/**
 * Integrity for the configuration collections against the World they configure (design v2 §3): unique ids and
 * business keys, every reference resolves (including the Customer Account fields on retail partners), canonical dates.
 * Business validation (shadowed rows, coverage, segregation of duties) is the configChecks engine's job, not this.
 */
export function configIntegrityErrors(c: ConfigWorld, w: World): string[] {
  const errors: string[] = [];
  for (const key of CONFIG_COLLECTION_KEYS) {
    const ids = (c[key] as Array<{ id: string }>).map((r) => r.id);
    if (new Set(ids).size !== ids.length) errors.push(`${key} has duplicate ids`);
  }
  const ids = <K extends ConfigCollectionKey>(key: K) => new Set((c[key] as Array<{ id: string }>).map((r) => r.id));
  const worldIds = (key: CollectionKey) => new Set((w[key] as Array<{ id: string }>).map((r) => r.id));
  const index = {
    legalEntities: ids("legalEntities"), salesUnits: ids("salesUnits"), activityTypes: ids("activityTypes"),
    people: worldIds("people"), principals: worldIds("principals"), retailPartners: worldIds("retailPartners")
  };
  const fk = (label: string, key: keyof typeof index, id: string | null | undefined) => {
    if (id !== null && id !== undefined && !index[key].has(id)) errors.push(`${label} points to ${key}/${id}, which does not exist`);
  };
  const unique = (label: string, keys: string[]) => {
    const seen = new Set<string>();
    for (const k of keys) (seen.has(k) ? errors.push(`${label} ${k} appears twice`) : seen.add(k));
  };
  const position = (label: string, p: string | null) => {
    if (p !== null && !POSITION_KEYS.has(p)) errors.push(`${label} has position ${p}, which is not in the position list`);
  };

  const classesByCountry = new Set(c.taxClasses.map((t) => `${t.country}/${t.classCode}`));
  unique("tax class", c.taxClasses.map((t) => `${t.country}/${t.classCode}`));
  c.legalEntities.forEach((x) => {
    if (!classesByCountry.has(`${x.country}/${x.defaultTaxClass}`)) errors.push(`legal entity ${x.id} default tax class ${x.defaultTaxClass} has no ${x.country} rate`);
  });
  c.salesUnits.forEach((x) => fk(`sales unit ${x.id}`, "legalEntities", x.legalEntityId));
  unique("activity type code", c.activityTypes.map((x) => x.code));
  c.approvalRules.forEach((x) => fk(`approval rule ${x.id}`, "activityTypes", x.activityTypeId));
  unique("directory key", c.approverDirectory.map((x) => x.key));
  c.approverDirectory.forEach((x) => {
    const l = `directory row ${x.id}`;
    fk(l, "people", x.personId), fk(l, "legalEntities", x.legalEntityId), fk(l, "salesUnits", x.salesUnitId), fk(l, "principals", x.principalId), fk(l, "retailPartners", x.customerAccountId);
    position(l, x.position);
  });
  c.delegations.forEach((x) => {
    const l = `delegation ${x.id}`;
    fk(l, "people", x.fromPersonId), fk(l, "people", x.toPersonId), fk(l, "salesUnits", x.salesUnitId), position(l, x.position);
  });
  c.notificationLog.forEach((x) => fk(`notification ${x.id}`, "people", x.recipientPersonId));
  const ruleIds = ids("notificationRules");
  c.notificationLog.forEach((x) => (x.ruleId !== null && !ruleIds.has(x.ruleId) ? errors.push(`notification ${x.id} points to notificationRules/${x.ruleId}, which does not exist`) : undefined));
  unique("notification rule code", c.notificationRules.map((x) => x.code));
  const codes = new Set(c.stageMap.map((x) => x.stageCode));
  unique("stage code", c.stageMap.map((x) => x.stageCode));
  c.stageMap.forEach((x) => {
    position(`stage ${x.stageCode}`, x.position);
    if (x.overdueTwinOf !== null && !codes.has(x.overdueTwinOf)) errors.push(`stage ${x.stageCode} is the overdue twin of ${x.overdueTwinOf}, which does not exist`);
  });
  c.principalMargins.forEach((x) => (fk(`margin ${x.id}`, "principals", x.principalId), fk(`margin ${x.id}`, "activityTypes", x.activityTypeId)));
  unique("dispute reason", c.disputeRoutes.map((x) => x.reason));
  unique("policy key", c.policySettings.map((x) => x.key));
  c.policySettings.forEach((x) => (!(x.key in CONFIG_POLICY_DEFAULTS) ? errors.push(`policy ${x.id} has unknown key ${x.key}`) : undefined));

  w.retailPartners.forEach((x) => {
    const l = `partner ${x.id}`;
    fk(l, "legalEntities", x.legalEntityId), fk(l, "salesUnits", x.salesUnitId);
  });
  dateErrors(c, CONFIG_COLLECTION_KEYS, errors);
  return errors;
}
