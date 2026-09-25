// Phase 5 seeding, step 2: the declarative map from every World collection (app/src/domain/types/world.ts)
// to its Kissflow blueprint flow (runs/current/app-spec.json, blueprint v1), field by field, with value transforms.
// Pure data + pure getters: no I/O, no network. build-payloads.mjs evaluates it and validates it against the IR.
//
// ── Conventions (each one is checked by build-payloads.mjs, or listed as an open question) ─────────────────────
// • Flows and fields are addressed by the IR's own identifiers: flow NAME ("PG Promotion") and field `id`
//   ("Promotion_Title"). The expected Kissflow flow id is the engine's `${slug(name)}_A00` (apply-v1.mjs), to be
//   confirmed from runs/current/apply-state/id-map.json once the live apply has run.
// • Instants: the seed stores canonical Dubai ISO "YYYY-MM-DDTHH:mm:ss+04:00".
//     DateTime → UTC "YYYY-MM-DDTHH:mm:ssZ", no milliseconds (Kissflow rejects them; CAFM kf-engine-gaps, seed.mjs `dt`).
//     Date     → "YYYY-MM-DD" = the Dubai calendar day (first 10 chars; period ends are inclusive days, master §3.5).
// • Money: AED as a plain Number. The IR has no Currency fields (CAFM: Currency arrives as text, formulas null);
//   should one appear, the same plain number is sent (master §3.5), never an object or "AED 123" string.
// • Percentages: seed fractions (0.06) → percentage points (6) in every IR field whose id ends in `_Pct`.
//   Confidences stay 0..1 (no `_Pct` in their ids). PG Policy / PG AI Settings keep raw values + a unit text.
// • Select values: exact strings from the IR list (`referredList`); a value outside the list is a validation error.
// • References: `{ $ref: { flow, seedId } }` placeholders here; the live step swaps them for `{ _id }` from its
//   ledger (master §3.5: a bare string is silently dropped). Soft keys to a Kissflow item id (`Record_Id`,
//   `Source_Promotion_Id`, `Next_Cycle_Draft_Id`) are `{ $kfId: { flow, seedId } }` → the id as Text.
// • Business keys: every flow names the IR field(s) that identify a record at live time (`key`). Where the IR has
//   no reference field, the Title carries the seed id first ("PRM-2026-0131-L1 · …") so it is unique and q=-searchable.
// • Blank = omitted (Kissflow rejects "" for typed columns). Formula, SequenceNumber, Attachment and Image fields
//   are never written.
// • Derived numbers (D15: no runtime aggregates) come from seed/derived.json, computed by the app's own engines
//   (export-seed.mjs) or by plain sums over the seed, and are marked `derived` so they are never mistaken for stored data.

// ── value transforms (the builder applies them; the validator checks them against the IR field type) ─────────
const at = (get) => (typeof get === "string" ? (r) => r[get] : get);
export const text = (get) => ({ t: "text", get: at(get) });
export const num = (get, opt = {}) => ({ t: "num", get: at(get), ...opt });
export const aed = (get, opt = {}) => ({ t: "num", aed: true, get: at(get), ...opt });
export const pct = (get, opt = {}) => ({ t: "pct", get: at(get), ...opt }); // fraction → percentage points
export const date = (get) => ({ t: "date", get: at(get) });
export const dt = (get) => ({ t: "dt", get: at(get) });
export const bool = (get) => ({ t: "bool", get: at(get) });
export const list = (listName, get, map, opt = {}) => ({ t: "list", list: listName, get: at(get), map, ...opt });
export const ref = (flow, get) => ({ t: "ref", flow, get: at(get) }); // get → the target's seed id
export const kfid = (flow, get) => ({ t: "kfid", flow, get: at(get) }); // get → the target's seed id
export const constant = (spec, value, why) => ({ ...spec, get: () => value, constant: why });
export const derived = (spec, why) => ({ ...spec, derived: why });

const CANONICAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+04:00$/;
export const TRANSFORMS = {
  text: (v) => (v === null || v === undefined ? undefined : String(v).trim() || undefined),
  num: (v, s) => (v === null || v === undefined || v === "" ? undefined : s.aed ? Math.round(Number(v) * 100) / 100 : Number(v)),
  pct: (v) => (v === null || v === undefined ? undefined : Math.round(Number(v) * 100 * 100) / 100),
  bool: (v) => (v === null || v === undefined ? undefined : Boolean(v)),
  date: (v) => {
    if (v === null || v === undefined) return undefined;
    if (!CANONICAL.test(v)) throw new Error(`not canonical Dubai ISO: ${v}`);
    return v.slice(0, 10);
  },
  dt: (v) => {
    if (v === null || v === undefined) return undefined;
    if (!CANONICAL.test(v)) throw new Error(`not canonical Dubai ISO: ${v}`);
    return new Date(v).toISOString().replace(/\.\d{3}Z$/, "Z");
  }
};

// ── vocabularies: seed enum → IR list item (exact strings; the validator checks membership) ─────────────────
export const V = {
  persona: { executive: "Executive", claims: "Claims Analyst", trade: "Trade Marketing", finance: "Commercial Finance", approver: "Approver", field: "Field Merchandiser", principal: "Principal", retail: "Retail Partner", admin: "Admin" },
  orgType: { distributor: "Distributor", principal: "Principal", retail: "Retail Partner" },
  authorityLevel: { 0: "None", 1: "Head of Sales", 2: "General Manager" },
  // ASSUMPTION (open question): ordinal mapping strategic > key > standard → Tier 1 Key Account > Tier 2 > Tier 3.
  accountTier: { strategic: "Tier 1 Key Account", key: "Tier 2", standard: "Tier 3" },
  // ASSUMPTION: cash & carry is a wholesale format (PG Store Channel has no "Cash and Carry").
  channel: { hypermarket: "Hypermarket", supermarket: "Supermarket", cash_and_carry: "Wholesale" },
  claimFormat: { pdf_deduction_note: "PDF Deduction Note", excel_claim: "Excel Claim", scanned_image: "Image" },
  language: { en: "English", ar: "Arabic", "en+ar": "English and Arabic" },
  cadence: { per_promotion: "Per Promotion", monthly: "Monthly" },
  uom: { case: "Case" },
  // One PG Claim Calc Rule item per ClaimFormula (app/src/domain/types/master.ts), GATE-12.
  calcRule: { units_x_unit_rate: "Units x Discount per Unit", free_units_x_unit_cost: "Free Units x Unit Cost", units_above_threshold_x_rate: "Units above Threshold x Rate", fee_x_store_weeks: "Fee x Stores x Weeks", fee_x_sku_stores: "Fixed Fee per SKU per Store", fixed_fee: "Fixed Fee", sessions_x_cost: "Sessions x Cost", spend_x_coop_rate: "Spend x Co-op Rate" },
  agent: { claim_intake: "Claim Intake", exception_worker: "Exception Queue Worker", straight_through_settler: "Straight-Through Settler", principal_reporter: "Principal Reporter", next_cycle_planner: "Next-Cycle Planner", budget_guardian: "Budget Guardian", evidence_chaser: "Evidence Chaser", deadline_shepherd: "Deadline Shepherd" },
  // app/src/domain/types/agents.ts AGENTS[].tag, folded onto PG AI Tag: "Rules + AI explanation" = code decides,
  // the model explains = "AI + rules" (AI-CATALOGUE §0 AiCard convention).
  agentTag: { claim_intake: "AI + rules", exception_worker: "AI + rules", straight_through_settler: "Rules", principal_reporter: "AI + rules", next_cycle_planner: "AI + rules", budget_guardian: "AI + rules", evidence_chaser: "Rules", deadline_shepherd: "Rules" },
  envelopeStatus: { requested: "Requested", approved: "Approved", closed: "Closed" },
  requestType: { new: "New Envelope", top_up: "Top-up" },
  origin: { manual: "Manual", agent: "Next-Cycle Planner" },
  visitStatus: { scheduled: "Scheduled", completed: "Complete", missed: "Missed" },
  check: { pass: "Pass", warn: "Partial", fail: "Fail" },
  geofence: { inside: "Pass", outside: "Fail", unknown: "Not Checked" },
  evidenceSource: { field: "Merchandiser", retailer: "Retail Partner" },
  intakeChannel: { partner_upload: "Partner Upload", email_inbox: "Email (simulated)", whatsapp_inbox: "WhatsApp (simulated)" },
  extractionSource: { ai: "Gemini", kissflow_native: "Kissflow Document Extraction", manual: "Manual" },
  intakeBy: { ai: "Agent", kissflow_native: "System", manual: "Human" },
  actorType: { human: "Human", agent: "Agent" },
  // ASSUMPTION: price_mismatch → "Pricing Issue"; not_in_plan has no item → "Other" (unused by the seed today).
  disputeReason: { missing_evidence: "Missing Evidence", duplicate: "Duplicate Deduction", over_claim: "Over-claim vs Plan", price_mismatch: "Pricing Issue", not_in_plan: "Other" },
  disputeStatus: { raised: "Raised", with_retailer: "With Counterparty", responded: "Responded", resolved: "Resolved", written_off: "Written Off" },
  erpPosting: { queued: "Requested", posted: "Posted" },
  runOutcome: { done: "Done", escalated: "Escalated", skipped: "Skipped" },
  trigger: { event: "Event", clock: "Clock", manual: "Run Now" },
  aiFeature: { claim_extraction_note: "F7 Claim Document Reader", match_explanation: "F8 Match Explanation", dispute_letter: "F9 Dispute Letter", approval_brief: "F4 Approval Brief", funds_risk_note: "F2 Funds Risk", forecast_narrative: "F1 Forecast", review_verdict: "F10 Review Verdict", next_cycle_rationale: "Agent Narrative", claim_pack_narrative: "Agent Narrative", photo_check_note: "F6 Shelf Photo Check", terms_text: "F5 Trade Terms", reallocation_note: "Agent Narrative" },
  packLineStatus: { draft: "Included", submitted: "Included", confirmed: "Confirmed", paid: "Confirmed", disputed: "Disputed", withdrawn: "Excluded" }
};

// RecordRef kinds → the IR flow that holds them (PG Record Type item, host flow for the soft key, host seed id).
// Merged kinds live on another flow: trade terms and next-cycle recommendations on PG Promotion, credit notes on
// PG Settlement. RecordRef kinds with no IR home (agentRun, aiOutput) have `type: null` and are reported.
export const RECORD_KIND = {
  promotion: { type: "Promotion", flow: "PG Promotion", host: (id) => id },
  promotionLine: { type: "Promotion Line", flow: "PG Promotion Line", host: (id) => id },
  envelope: { type: "Support Envelope", flow: "PG Support Envelope", host: (id) => id },
  envelopeRequest: { type: "Envelope Request", flow: "PG Envelope Request", host: (id) => id },
  tradeTerms: { type: "Promotion", flow: "PG Promotion", host: (id, ctx) => ctx.get("tradeTerms", id)?.promotionId },
  storeReadiness: { type: "Store Readiness", flow: "PG Store Readiness", host: (id) => id },
  storeVisit: { type: "Store Visit", flow: "PG Store Visit", host: (id) => id },
  evidence: { type: "Evidence", flow: "PG Evidence", host: (id) => id },
  claim: { type: "Claim", flow: "PG Claim", host: (id) => id },
  claimLine: { type: "Claim Line", flow: "PG Claim Line", host: (id) => id },
  dispute: { type: "Dispute", flow: "PG Dispute", host: (id) => id },
  settlement: { type: "Settlement", flow: "PG Settlement", host: (id) => id },
  creditNote: { type: "Settlement", flow: "PG Settlement", host: (id, ctx) => ctx.get("creditNotes", id)?.settlementId },
  claimPack: { type: "Claim Pack", flow: "PG Claim Pack", host: (id) => id },
  scorecard: { type: "Scorecard", flow: "PG Scorecard", host: (id) => id },
  recommendation: { type: "Promotion", flow: "PG Promotion", host: (id, ctx) => { const r = ctx.get("nextCycleRecommendations", id); return r?.createdPromotionId ?? r?.sourcePromotionId; } },
  agentPolicy: { type: "Policy", flow: "PG Policy", host: () => undefined },
  agentRun: { type: null, flow: "PG Agent Run", host: (id) => id },
  aiOutput: { type: null, flow: "PG AI Output", host: (id) => id }
};

// The distributor is not a seed record: it is the UI constant app/src/app/roles.ts DISTRIBUTOR (D13).
export const DISTRIBUTOR_NAME = "Crescent Bay Distribution";

// soft-key triple (Record_Type / Record_Id / Record_Number) for a RecordRef
const recType = (getRef) => list("PG Record Type", (r, c) => RECORD_KIND[getRef(r, c)?.kind]?.type ?? `(no item for kind ${getRef(r, c)?.kind})`);
const recId = (getRef) => ({ t: "kfid", flowOf: (r, c) => RECORD_KIND[getRef(r, c)?.kind]?.flow, get: (r, c) => { const x = getRef(r, c); return x ? RECORD_KIND[x.kind]?.host(x.id, c) : undefined; } });
const recNo = (getRef) => text((r, c) => getRef(r, c)?.id);
const actorName = (a, c) => (a?.kind === "human" ? c.get("people", a.personId)?.name : a?.kind === "agent" ? V.agent[a.agent] : undefined);
const sum = (xs) => xs.reduce((a, b) => a + (Number(b) || 0), 0);
// PROMOTION_STAGES order (app/src/domain/types/promotion.ts) + "closed": a header figure is only written once the
// promotion has reached the stage that produces it (no "0 of 14 verified" on a draft).
const STAGE_ORDER = ["proposal", "budget", "build", "approve", "publish", "readiness", "execute", "claim", "settle", "review", "closed"];
const reached = (p, stage) => STAGE_ORDER.indexOf(p.stage) >= STAGE_ORDER.indexOf(stage);
const ymd = (iso) => (iso ? iso.slice(0, 10) : undefined);
// GATE-13: a New Envelope request with no envelope yet gets a Requested PG Support Envelope row (requestedEnvelopes)
function isRequestedNewEnvelope(r) { return r.kind === "new" && !r.envelopeId && (r.status === "pending" || r.status === "draft"); }
function requestedEnvelopeId(r) { return `env-${r.id.toLowerCase()}`; } // decideRequest's id for the approved envelope
function requestedBudget(r, c) { const fy = `FY${r.periodStart.slice(2, 4)}`; return c.all("tradeBudgets").find((b) => b.principalId === r.principalId && b.fiscalYear === fy) ?? c.all("tradeBudgets").find((b) => b.principalId === r.principalId); }

// ── claim-line and pack status derivations (the seed stores amounts, BR8; statuses are derived) ──────────────
export function claimLineStatus(l, c) {
  const settled = sum(c.all("settlements").filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => a.lineId === l.id).map((a) => a.amount));
  const decided = l.acceptedAmount + l.disputedAmount + l.recoveredAmount + l.writtenOffAmount;
  const m = c.all("matchResults").find((x) => x.claimLineId === l.id);
  if (l.disputedAmount > 0) return "Disputed";
  if (settled > 0 && settled >= l.acceptedAmount && decided >= l.claimedAmount) return "Settled";
  if (decided >= l.claimedAmount && l.recoveredAmount > 0) return "Recovered";
  if (decided >= l.claimedAmount && l.writtenOffAmount > 0 && l.acceptedAmount === 0) return "Written Off";
  if (decided >= l.claimedAmount) return "Accepted";
  if (m?.agentDecision === "escalated") return "Exception";
  if (m) return "Matched";
  return "Submitted";
}
export function matchOutcome(lineId, c) {
  const m = c.d.matches[lineId];
  if (!m) return undefined;
  if (m.duplicateOfLineId) return "Duplicate";
  const states = Object.values(m.checks);
  if (states.includes("fail")) return "Mismatch";
  if (states.every((s) => s === "pass")) return m.calc.variance === 0 ? "Matched" : "Within Tolerance";
  return "Needs Review";
}
export function readinessStatus(r) {
  if (r.redispatchRequested) return "Re-dispatched";
  if (r.receivedQty !== null && r.confirmedQty !== null && r.receivedQty !== r.confirmedQty) return "Adjusted";
  if (r.receivedQty !== null) return "Ready";
  if (r.confirmedQty !== null) return "Confirmed";
  if (r.erpStockQty < r.plannedQty) return "Shortfall Flagged";
  return "Checked";
}
function evidenceVerdict(e) {
  if (e.source === "pending") return "Pending";
  const s = e.verdicts.map((v) => v.state);
  return s.includes("fail") ? "Rejected" : s.includes("warn") ? "Needs Review" : "Verified";
}

// ── process step targets (from each record's status / stage; plan.json reports them) ────────────────────────
// A target is { step, action }: action "stop" = leave the item at that step (its fields written, not submitted);
// "reject" = reach that step, then reject (the Kissflow native Reject; REST route unverified, see SEEDING-PLAN).
export const TARGETS = {
  promotions: (p, c) => {
    const tt = c.all("tradeTerms").find((t) => t.promotionId === p.id);
    if (p.status === "rejected") return { step: "Funds Approval", action: "reject", why: "funds step rejected" };
    if (p.status === "withdrawn") return { step: "Proposal", action: "reject", why: "withdrawn" };
    switch (p.stage) {
      case "proposal": return { step: "Proposal", action: "stop", why: "draft proposal" };
      case "budget": return { step: "Proposal", action: "stop", why: "draft, envelope check before agreement (no proposalAgreedAt): Kissflow has no separate budget step" };
      case "build": return { step: "Build", action: "stop", why: p.status === "sent_back" ? "sent back by the funds step; send-back history not replayed" : "building" };
      case "approve": return p.status === "pending_authority" ? { step: "Authority Approval", action: "stop", why: "pending authority" } : { step: "Funds Approval", action: "stop", why: "pending funds" };
      case "publish": return tt?.status === "sent" ? { step: "Terms Acceptance", action: "stop", why: "terms sent, awaiting the retail partner" } : { step: "Publish Terms", action: "stop", why: `terms ${tt?.status ?? "not generated"}` };
      case "readiness": return { step: "Stock Readiness", action: "stop", why: "stock readiness" };
      case "execute": return { step: "Execution", action: "stop", why: "in execution" };
      case "claim": case "settle": return { step: "Claim and Settlement", action: "stop", why: `stage ${p.stage}` };
      case "review": return { step: "Review", action: "stop", why: "in review" };
      case "closed": return { step: "Closed", action: "stop", why: "closed" };
    }
    return { step: null, why: `unmapped stage ${p.stage}/${p.status}` };
  },
  envelopeRequests: (r) => ({ draft: { step: "Request", action: "stop", why: "draft" }, pending: { step: "Principal Approval", action: "stop", why: "awaiting the principal" }, approved: { step: "Closed", action: "stop", why: "approved and in use (its envelope exists): activation assumed done" }, rejected: { step: "Principal Approval", action: "reject", why: "principal rejected" } })[r.status],
  claims: (cl, c) => {
    if (cl.status === "closed") return { step: "Closed", action: "stop", why: "closed" };
    if (cl.status === "void") return { step: "Intake", action: "reject", why: "void" };
    const lines = c.all("claimLines").filter((l) => l.claimId === cl.id);
    const undecided = sum(lines.map((l) => l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount));
    return undecided > 0 ? { step: "Validation", action: "stop", why: `AED ${undecided} still undecided` } : { step: "Settlement", action: "stop", why: "every line decided; disputes or settlements open" };
  },
  claimPacks: (p) => ({
    draft: { step: "Prepare", action: "stop", why: "draft by the Principal Reporter" },
    submitted: { step: "Principal Confirmation", action: "stop", why: "submitted" },
    confirmed: p.statementNo ? { step: "Payment Confirmation", action: "stop", why: "confirmed, statement issued, awaiting payment" } : { step: "Statement of Account", action: "stop", why: "confirmed" },
    disputed: { step: "Principal Confirmation", action: "stop", why: "the principal disputed it (PG Dispute card); send-back not replayed" },
    paid: { step: "Closed", action: "stop", why: "paid" },
    withdrawn: { step: "Prepare", action: "reject", why: "withdrawn" }
  })[p.status]
};

// ── the map ───────────────────────────────────────────────────────────────────────────────────────────────────
// Per collection: { flow, key, fields } for a 1:1 map; `rows` expands one seed record into several flow rows;
// `mergeInto` means the collection is carried as fields of another flow's rows (listed there); `notSeeded`
// gives the reason a collection has no Kissflow rows. `unmapped` annotates seed fields deliberately left out.
// A derived entry (`fromCollection`) may take only some records (`filter`) and name its rows (`seedIdOf`).
export const COLLECTIONS = {
  // ── masters (Admin-seeded; decisions.md: "the 13 Admin-only flows are seeded as Admin and read back") ──
  principals: {
    flow: "PG Principal", key: ["Principal_Code"],
    fields: {
      Principal_Name: text("name"),
      Principal_Code: text("id"),
      Market: text("market"),
      Trade_Contact_Name: text((r, c) => c.get("people", r.contactId)?.name),
      Claim_Pack_Cadence: derived(list("PG Pack Cadence", (r, c) => c.all("supportEnvelopes").find((e) => e.principalId === r.id)?.reportingCadence, V.cadence), "the principal's envelopes' reportingCadence (all envelopes of a principal agree)"),
      Reporting_Expectations: text("reportingExpectation"),
      Is_Active: constant(bool(), true, "the seed has no inactive masters")
    }
  },
  categories: {
    flow: "PG Category", key: ["Category_Code"],
    fields: {
      Category_Name: text("name"),
      Category_Code: text("id"),
      Parent_Category: text((r, c) => (r.parentId ? c.get("categories", r.parentId)?.name : undefined)), // soft key (architecture.soft_keys)
      Sort_Order: num((r, c) => c.all("categories").findIndex((x) => x.id === r.id) + 1),
      Is_Active: constant(bool(), true, "the seed has no inactive masters")
    }
  },
  brands: {
    flow: "PG Brand", key: ["Brand_Code"],
    fields: {
      Brand_Name: text("name"),
      Brand_Code: text("id"),
      Principal: ref("PG Principal", "principalId"),
      Category: ref("PG Category", "categoryId"),
      Is_Active: constant(bool(), true, "the seed has no inactive masters")
    }
  },
  skus: {
    flow: "PG SKU", key: ["SKU_Code"],
    fields: {
      SKU_Name: text("name"),
      SKU_Code: text("code"),
      Barcode: text("barcode"),
      Brand: ref("PG Brand", "brandId"),
      Category: ref("PG Category", "categoryId"),
      UOM: list("PG UOM", "uom", V.uom),
      Units_Per_Case: num("unitsPerCase"),
      Unit_Cost: aed("unitCost"),
      List_Price: aed("listPrice"),
      Is_Active: constant(bool(), true, "the seed has no inactive masters")
    },
    unmapped: { id: "business key is SKU_Code (the seed code); the seed id is internal only" }
  },
  retailPartners: {
    flow: "PG Retail Partner", key: ["Partner_Code"],
    fields: {
      Retail_Partner_Name: text("name"),
      Partner_Code: text("id"),
      Banner_Format: list("PG Store Channel", "format", V.channel),
      Account_Tier: list("PG Account Tier", "tier", V.accountTier),
      Claim_Format: list("PG Claim Format", "claimFormat", V.claimFormat),
      Claims_Contact_Name: text((r, c) => c.get("people", r.contactId)?.name),
      Store_Count: derived(num((r, c) => c.all("stores").filter((s) => s.partnerId === r.id).length), "count of the partner's seed stores"),
      Is_Active: constant(bool(), true, "the seed has no inactive masters")
    },
    unmapped: { group: "no IR field for the parent retail group (e.g. 'Palmgate Retail Group'); propose Text 'Retail Group' on PG Retail Partner" }
  },
  people: {
    flow: "PG Person", key: ["Person_Name"],
    fields: {
      Person_Name: text("name"),
      Persona: list("PG Persona", "role", V.persona),
      Job_Title: text("title"),
      Org_Type: list("PG Org Type", "orgKind", V.orgType),
      Organisation_Name: text((r, c) => (r.orgKind === "distributor" ? DISTRIBUTOR_NAME : r.orgKind === "principal" ? c.get("principals", r.orgId)?.name : c.get("retailPartners", r.orgId)?.name)),
      Principal: ref("PG Principal", (r) => (r.orgKind === "principal" ? r.orgId : undefined)),
      Retail_Partner: ref("PG Retail Partner", (r) => (r.orgKind === "retail" ? r.orgId : undefined)),
      Authority_Level: list("PG Authority Level", (r) => (r.role === "approver" ? r.approverLevel : undefined), V.authorityLevel),
      Authority_Level_Code: num((r) => (r.role === "approver" ? r.approverLevel : undefined)),
      Is_Active: constant(bool(), true, "the seed has no inactive people")
    },
    unmapped: { id: "PG Person has no code field; the business key is Person_Name (unique, fictional); Kissflow_User_Id / Person_Email are filled when real test users exist" }
  },
  stores: {
    flow: "PG Store", key: ["Store_Code"],
    fields: {
      Store_Name: text("name"),
      Store_Code: text("id"),
      Retail_Partner: ref("PG Retail Partner", "partnerId"),
      City: text("city"),
      Channel: list("PG Store Channel", "channel", V.channel),
      Store_Tier: list("PG Store Tier", "tier"),
      Latitude: num("lat"),
      Longitude: num("lng"),
      Is_Active: constant(bool(), true, "the seed has no inactive masters")
    }
  },
  mechanics: {
    flow: "PG Mechanic", key: ["Mechanic_Code"],
    fields: {
      Mechanic_Name: text("name"),
      Mechanic_Code: text("id"),
      Claim_Calc_Rule: list("PG Claim Calc Rule", (r) => r.claimRule.formula, V.calcRule),
      Claim_Calc_Description: text((r) => `${r.claimRule.description} (qty unit: ${r.claimRule.qtyUnit}; proof: ${r.claimRule.evidence})`),
      Tolerance_Pct: pct((r) => r.claimRule.tolerancePct),
      Requires_Photo_Evidence: bool((r) => r.claimRule.evidence === "photo"),
      Is_Active: constant(bool(), true, "the seed has no inactive masters")
    },
    unmapped: { shortName: "no IR field (UI label only); propose Text 'Short Name' or derive in the UI" }
  },
  seasonalWindows: {
    flow: "PG Seasonal Window", key: ["Window_Code"],
    fields: {
      Window_Name: text("name"),
      Window_Code: text("id"),
      Window_Start: date("start"),
      Window_End: date("end"),
      Window_Year: num((r) => Number(r.start.slice(0, 4))),
      Date_Source: constant(list("PG Date Source"), "Manual", "seed dates are authored by hand; the calendar integration confirms estimates later"),
      Dates_Estimated: bool("approximate")
    },
    unmapped: { kind: "no IR field for the window kind (religious/national/retail/school/season); propose Select 'Window Kind' + list PG Window Kind" }
  },
  authorityRules: {
    flow: "PG Authority Matrix", key: ["Rule_Name"],
    // The IR row has ONE Mechanic and ONE Account Tier; the seed rule has sets ("empty = any"). A rule is expanded
    // into one row per (mechanic × tier) combination, which preserves routeAuthority's semantics exactly: a set
    // rule matches when any element matches, and the strictest matching row still wins.
    rows: (r) => {
      const mechs = r.mechanicIds.length ? r.mechanicIds : [null];
      const tiers = r.partnerTiers.length ? r.partnerTiers : [null];
      const out = [];
      for (const m of mechs) for (const t of tiers) out.push({ rule: r, mechanicId: m, tier: t, suffix: mechs.length * tiers.length > 1 ? ` [${[m, t].filter(Boolean).join(", ")}]` : "" });
      return out;
    },
    fields: {
      Rule_Name: text((x) => `${x.rule.id} · ${x.rule.label}${x.suffix}`),
      Min_Amount: aed((x) => x.rule.minAmount),
      Max_Amount: aed((x) => x.rule.maxAmount),
      Mechanic: ref("PG Mechanic", (x) => x.mechanicId),
      Account_Tier: list("PG Account Tier", (x) => x.tier, V.accountTier),
      Required_Authority_Level: list("PG Authority Level", (x) => x.rule.approverLevel, V.authorityLevel),
      Required_Authority_Level_Code: num((x) => x.rule.approverLevel),
      Authority_Step_Required: num((x) => (x.rule.steps.includes("authority") ? 1 : 0)),
      Rule_Order: num((x, c) => c.all("authorityRules").findIndex((y) => y.id === x.rule.id) + 1),
      Rule_Notes: text((x) => `Seed rule ${x.rule.id}: steps ${x.rule.steps.join(" + ")}; mechanics ${x.rule.mechanicIds.join(", ") || "any"}; tiers ${x.rule.partnerTiers.join(", ") || "any"}.`),
      Is_Active: constant(bool(), true, "every seed rule is live")
    }
  },
  policies: {
    flow: "PG Policy", key: ["Policy_Key"],
    // One seed record of tolerances → one key/value row per tolerance (PG Policy is a key/value store).
    rows: (r) => Object.entries(POLICY_KEYS).map(([k, meta]) => ({ policy: r, k, meta, value: r[k] })),
    fields: {
      Policy_Name: text((x) => x.meta.name),
      Policy_Key: text((x) => `policy.${x.k}`),
      Policy_Scope: list("PG Policy Scope", (x) => x.meta.scope),
      Numeric_Value: num((x) => x.value),
      Value_Unit: text((x) => x.meta.unit),
      Is_Enabled: constant(bool(), true, "tolerances are always in force"),
      Policy_Description: text((x) => `${x.meta.name}. Seed record ${x.policy.id}.`)
    },
    unmapped: { id: "kept in Policy_Description; every row of the record carries it" }
  },
  agentPolicies: {
    flow: "PG Policy", key: ["Policy_Key"],
    rows: (r) => Object.entries(r.values).map(([k, value]) => ({ ap: r, k, value })),
    fields: {
      Policy_Name: text((x) => `${V.agent[x.ap.agent]}: ${x.k}`),
      Policy_Key: text((x) => `agent.${x.ap.agent}.${x.k}`),
      Policy_Scope: constant(list("PG Policy Scope"), "Agents", "agent policies"),
      Agent: list("PG Agent", (x) => x.ap.agent, V.agent),
      Numeric_Value: num((x) => x.value),
      Value_Unit: text((x) => (/Pct$|Share$|Confidence$|Coverage$/.test(x.k) ? "share (0-1)" : /Limit$/.test(x.k) ? "AED" : /Days/.test(x.k) ? "days" : /Hours$/.test(x.k) ? "hours" : "number")),
      Is_Enabled: bool((x) => x.ap.enabled),
      Honesty_Tag: list("PG AI Tag", (x) => x.ap.agent, V.agentTag),
      Policy_Description: text((x) => `Agent console threshold. Seed record ${x.ap.id}.`)
    },
    unmapped: { id: "kept in Policy_Description" }
  },
  aiSettings: {
    flow: "PG AI Settings", key: ["Setting_Key"],
    // One settings record → key/value rows. keyStatus says whether a key exists; no secret is ever stored (I7).
    rows: (r) => [
      { k: "model", name: "Model", text: r.model },
      { k: "live_model", name: "Live (voice) model", text: r.liveModel },
      { k: "key_status", name: "Gemini key status", text: r.keyStatus },
      { k: "daily_call_cap", name: "Daily call cap", num: r.dailyCallCap },
      ...Object.entries(r.features).map(([f, on]) => ({ k: `feature.${f}`, name: `Feature: ${f}`, enabled: on }))
    ].map((x) => ({ ...x, s: r })),
    fields: {
      Setting_Name: text((x) => x.name),
      Setting_Key: text((x) => x.k),
      Setting_Value: text((x) => x.text),
      Numeric_Value: num((x) => x.num),
      Is_Enabled: bool((x) => x.enabled),
      Setting_Notes: text((x) => `Seed record ${x.s.id}.`)
    },
    unmapped: { id: "kept in Setting_Notes" }
  },

  // ── money ──
  tradeBudgets: {
    flow: "PG Trade Budget", key: ["Budget_Title"],
    fields: {
      Budget_Title: text((r, c) => `${c.get("principals", r.principalId)?.name} ${r.fiscalYear} trade budget`),
      Principal: ref("PG Principal", "principalId"),
      Fiscal_Year: text("fiscalYear"),
      Budget_Amount: aed("amount"),
      Enveloped_Amount: derived(aed((r, c) => sum(c.all("supportEnvelopes").filter((e) => e.tradeBudgetId === r.id).map((e) => e.cap))), "sum of the caps of the envelopes drawn on this budget"),
      Budget_Notes: text((r) => `Seed record ${r.id}.`)
    }
  },
  supportEnvelopes: {
    flow: "PG Support Envelope", key: ["Envelope_Reference"],
    fields: {
      Envelope_Title: text("name"),
      Envelope_Reference: text("id"),
      Principal: ref("PG Principal", "principalId"),
      Trade_Budget: ref("PG Trade Budget", "tradeBudgetId"),
      Period_Start: date("periodStart"),
      Period_End: date("periodEnd"),
      Envelope_Status: list("PG Envelope Status", "status", V.envelopeStatus),
      Support_Rate_Pct: pct("supportRatePct"),
      Envelope_Cap: aed("cap"),
      Approved_Commitments: derived(aed((r, c) => sum(c.all("promotions").filter((p) => p.envelopeId === r.id && (p.status === "approved" || p.status === "closed")).map((p) => p.plannedSpend))), "BR2 approved share of envelopePosition().committed (approved + closed promotions)"),
      Pending_Commitments: derived(aed((r, c) => sum(c.all("promotions").filter((p) => p.envelopeId === r.id && (p.status === "pending_funds" || p.status === "pending_authority")).map((p) => p.plannedSpend))), "BR2 pending share of envelopePosition().committed"),
      Claimed_Amount: derived(aed((r, c) => c.d.envelopes[r.id]?.claimed), "envelopePosition().claimed"),
      Settled_Amount: derived(aed((r, c) => c.d.envelopes[r.id]?.settled), "envelopePosition().settled"),
      Budget_Guard_State: derived(list("PG Budget Guard", (r, c) => c.d.envelopes[r.id]?.tone, { normal: "OK", attention: "Warning", critical: "Hold" }), "envelopeTone() at the policy thresholds"),
      Categories_Covered: text((r, c) => r.categoryIds.map((id) => c.get("categories", id)?.name).join(", ")),
      Expected_Reporting: text((r) => V.cadence[r.reportingCadence]),
      Principal_Approved_On: date("approvedAt"),
      Approval_Request_Number: derived(text((r, c) => c.all("envelopeRequests").find((q) => q.kind === "new" && q.envelopeId === r.id)?.id), "the approved 'new' envelope request that created it"),
      Positions_Updated_At: constant(dt(), "2026-09-24T09:00:00+04:00", "positions computed at the design instant DEMO_DESIGN_NOW")
    },
    unmapped: { brandIds: "no IR field for covered brands (categories are carried in Categories_Covered); propose Text 'Brands Covered'", approvedById: "no IR field; Principal_Approved_On carries the date (the approver is the principal contact)" }
  },
  requestedEnvelopes: {
    // GATE-13 (controller ruling 5). Not a World collection: the Requested PG Support Envelope row of a New Envelope
    // request that has no envelope yet. The IR keeps Support_Envelope required on PG Envelope Request because it
    // already has this concept (ARCH-08, ent-support-envelope lifecycle "Requested -> Approved"): Commercial Finance
    // creates the envelope row at status Requested, then raises the request against it; Activation flips it.
    // The UI creates the envelope only on approval (writes-plan.ts decideRequest, id `env-<request id>`), so the row
    // is derived from the request under that same id. Only ER-2026-017 (pending) qualifies in the seed.
    fromCollection: "envelopeRequests",
    filter: (r) => isRequestedNewEnvelope(r),
    seedIdOf: (r) => requestedEnvelopeId(r),
    flow: "PG Support Envelope", key: ["Envelope_Reference"],
    fields: {
      Envelope_Title: text("name"),
      Envelope_Reference: derived(text((r) => requestedEnvelopeId(r)), "the id the UI gives the envelope on approval: env-<request id> (decideRequest)"),
      Principal: ref("PG Principal", "principalId"),
      Trade_Budget: derived(ref("PG Trade Budget", (r, c) => requestedBudget(r, c)?.id), "the budget decideRequest would draw on: the principal's budget for the request's fiscal year"),
      Period_Start: date("periodStart"),
      Period_End: date("periodEnd"),
      Envelope_Status: constant(list("PG Envelope Status"), "Requested", "ARCH-08: the row stays Requested until the principal approves and Activation flips it"),
      Envelope_Cap: derived(aed("amount"), "the requested amount (the proposed cap of the new envelope)"),
      Approved_Commitments: constant(aed(), 0, "nothing commits against a Requested envelope (BR1: promotions draft only against an approved envelope)"),
      Pending_Commitments: constant(aed(), 0, "nothing commits against a Requested envelope (BR1)"),
      Categories_Covered: derived(text((r, c) => [...new Set(r.brandIds.map((id) => c.get("brands", id)?.categoryId))].map((id) => c.get("categories", id)?.name).join(", ")), "the requested brands' categories (as decideRequest derives categoryIds)"),
      Approval_Request_Number: text("id"),
      Positions_Updated_At: constant(dt(), "2026-09-24T09:00:00+04:00", "positions computed at the design instant DEMO_DESIGN_NOW")
    }
  },
  envelopeRequests: {
    flow: "PG Envelope Request", key: ["Request_Title"], target: TARGETS.envelopeRequests,
    fields: {
      Request_Title: text("name"),
      Request_Type: list("PG Request Type", "kind", V.requestType),
      // a pending New Envelope request references its Requested envelope row (requestedEnvelopes below, GATE-13)
      Support_Envelope: ref("PG Support Envelope", (r) => r.envelopeId ?? (isRequestedNewEnvelope(r) ? requestedEnvelopeId(r) : undefined)),
      Principal_Name: text((r, c) => c.get("principals", r.principalId)?.name),
      Requested_Amount: aed("amount"),
      Current_Cap: aed((r, c) => (r.kind === "top_up" ? c.get("supportEnvelopes", r.envelopeId)?.cap : undefined)),
      Proposed_Cap: derived(aed((r, c) => (r.kind === "top_up" ? (c.get("supportEnvelopes", r.envelopeId)?.cap ?? 0) + r.amount : r.amount)), "cap after the request (current cap + top-up; the amount for a new envelope)"),
      Requested_Period_Start: date("periodStart"),
      Requested_Period_End: date("periodEnd"),
      Justification: text("objective"),
      Principal_Decision_Note: text("note"),
      Principal_Decided_On: date("decidedAt"),
      Approved_Amount: derived(aed((r) => (r.status === "approved" ? r.amount : undefined)), "an approved request is approved in full (the seed has no partial approvals)")
    },
    unmapped: {
      id: "PG Envelope Request has no Text reference field (Request_Number is a server SequenceNumber); the ER id survives on PG Support Envelope.Approval_Request_Number. Propose Text 'Request Reference'",
      brandIds: "no IR field; propose Text 'Brands Covered'", requestedById: "the creator is the API user; no IR field", submittedAt: "system submit time", decidedById: "no IR field (the principal contact decides)", status: "drives the step target (plan.json)"
    }
  },
  promotions: {
    flow: "PG Promotion", key: ["Promotion_Reference"], target: TARGETS.promotions,
    fields: {
      // Proposal (+ Plan) — written at create
      Promotion_Title: text("name"),
      Promotion_Reference: text("id"),
      Principal: ref("PG Principal", "principalId"),
      Retail_Partner: ref("PG Retail Partner", "partnerId"),
      Support_Envelope: ref("PG Support Envelope", "envelopeId"),
      Primary_Category: derived(ref("PG Category", (r, c) => c.get("brands", r.brandId)?.categoryId), "the promoted brand's category"),
      Primary_Brand: ref("PG Brand", "brandId"),
      Seasonal_Window: ref("PG Seasonal Window", "seasonalWindowId"),
      Promotion_Owner: ref("PG Person", "ownerId"),
      Objective: text("objective"),
      Success_Metric: text("successMetric"),
      Start_Date: date("start"),
      End_Date: date("end"),
      Origin: list("PG Promotion Origin", "origin", V.origin),
      Source_Promotion_Number: text((r, c) => (r.sourceRecommendationId ? c.get("nextCycleRecommendations", r.sourceRecommendationId)?.sourcePromotionId : undefined)),
      Source_Promotion_Id: kfid("PG Promotion", (r, c) => (r.sourceRecommendationId ? c.get("nextCycleRecommendations", r.sourceRecommendationId)?.sourcePromotionId : undefined)),
      Planned_Spend: aed("plannedSpend"),
      Store_Count: num((r) => r.storeIds.length),
      Line_Count: derived(num((r, c) => c.all("promotionLines").filter((l) => l.promotionId === r.id).length), "count of the promotion's lines"),
      // Principal / Retail Partner Agreement (parallel arms)
      Principal_Agreed_On: date("proposalAgreedAt"),
      Retail_Partner_Agreed_On: date("proposalAgreedAt"),
      Agreed_Slots: text("partnerCommitment"),
      // Routing (Mandatory at Build) — authorityForPromotion(), the function the UI calls before Build submit
      Authority_Required: derived(num((r, c) => (reached(r, "build") ? c.d.authority[r.id]?.authorityRequired : undefined)), "authorityForPromotion().authorityRequired (from Build on)"),
      Required_Authority_Level: derived(num((r, c) => (reached(r, "build") ? c.d.authority[r.id]?.requiredLevel : undefined)), "authorityForPromotion().requiredLevel (from Build on)"),
      Required_Authority_Label: derived(list("PG Authority Level", (r, c) => (reached(r, "build") ? c.d.authority[r.id]?.requiredLevel : undefined), V.authorityLevel), "authorityForPromotion().requiredLevel (from Build on)"),
      // Funds / Authority Decision — from the approvals history
      Funds_Decision_Note: text((r) => r.approvals.find((a) => a.step === "funds")?.note),
      Funds_Approved_On: date((r) => r.approvals.find((a) => a.step === "funds" && a.decision.startsWith("approved"))?.at),
      Authority_Decision_Note: text((r) => r.approvals.find((a) => a.step === "authority")?.note),
      Authority_Approved_On: date((r) => r.approvals.find((a) => a.step === "authority" && a.decision.startsWith("approved"))?.at),
      // Terms / Acceptance — merged from tradeTerms (ent-trade-terms lives on PG Promotion)
      Terms_Language: list("PG Language", (r, c) => c.all("tradeTerms").find((t) => t.promotionId === r.id)?.language, V.language),
      Terms_Published_On: date((r, c) => c.all("tradeTerms").find((t) => t.promotionId === r.id)?.sentAt),
      Terms_Accepted_On: date((r, c) => c.all("tradeTerms").find((t) => t.promotionId === r.id)?.acceptedAt),
      Accepted_By_Name: text((r, c) => { const t = c.all("tradeTerms").find((x) => x.promotionId === r.id); return t?.acceptedById ? c.get("people", t.acceptedById)?.name : undefined; }),
      Committed_Slots: text((r, c) => c.all("tradeTerms").find((t) => t.promotionId === r.id)?.slotsCommitted), // Text since GATE-14
      ERP_Order_Reference: text((r, c) => c.all("tradeTerms").find((t) => t.promotionId === r.id)?.erpOrderRef),
      // Execution — readiness rows + executionStatus()
      Readiness_Window_Closes_At: derived(dt((r, c) => c.all("storeReadiness").filter((x) => x.promotionId === r.id).map((x) => x.confirmBy).sort().at(-1)), "latest readiness confirm-by"),
      Stores_Confirmed: derived(num((r, c) => { const rows = c.all("storeReadiness").filter((x) => x.promotionId === r.id); return rows.length ? rows.filter((x) => x.confirmedQty !== null).length : undefined; }), "readiness rows confirmed"),
      Stores_Short: derived(num((r, c) => { const rows = c.all("storeReadiness").filter((x) => x.promotionId === r.id); return rows.length ? rows.filter((x) => x.erpStockQty < x.plannedQty).length : undefined; }), "readiness rows where ERP stock < planned"),
      Stores_Verified: derived(num((r, c) => (reached(r, "readiness") ? c.d.execution[r.id]?.verified : undefined)), "executionStatus().verifiedStoreIds.length (from Stock Readiness on)"),
      Evidence_Coverage_Pct: derived(pct((r, c) => { const x = c.d.execution[r.id]; return reached(r, "readiness") && x && x.total ? x.verified / x.total : undefined; }), "verified ÷ stores in scope, executionStatus() (from Stock Readiness on)"),
      Open_Issues: derived(num((r, c) => (reached(r, "readiness") ? c.d.execution[r.id]?.issues : undefined)), "executionStatus().issues.length (from Stock Readiness on)"),
      // Settlement — sums over the promotion's claim lines (non-void claims) and settlements
      Claimed_Amount: derived(aed((r, c) => promoLineSums(r.id, c).claimed), "sum of claimed on the promotion's claim lines"),
      Settled_Amount: derived(aed((r, c) => promoLineSums(r.id, c).settled), "sum of settlement allocations on those lines"),
      Recovered_Amount: derived(aed((r, c) => promoLineSums(r.id, c).recovered), "sum of recovered on those lines"),
      Written_Off_Amount: derived(aed((r, c) => promoLineSums(r.id, c).writtenOff), "sum of written off on those lines"),
      // Review — the final scorecard + upliftReview()
      Actual_Volume: derived(num((r, c) => c.d.uplift[r.id]?.actualUnits), "upliftReview().actualUnits"),
      Baselined_Uplift_Pct: derived(pct((r, c) => c.d.uplift[r.id]?.upliftPct), "upliftReview().upliftPct"),
      Trade_ROI: derived(num((r, c) => c.d.uplift[r.id]?.roi), "upliftReview().roi (margin-based ratio, D18 F)"),
      Reviewed_On: date((r, c) => c.all("scorecards").find((s) => s.promotionId === r.id && s.status === "final")?.finalisedAt),
      Next_Cycle_Draft_Id: kfid("PG Promotion", (r, c) => c.all("nextCycleRecommendations").find((n) => n.sourcePromotionId === r.id)?.createdPromotionId)
    },
    unmapped: {
      stage: "drives the step target (plan.json)", status: "drives the step target (plan.json)",
      storeIds: "scope lives on PG Promotion Line / Store Readiness rows; Store_Count carries the size. Propose Textarea 'Store Scope' if the builder must round-trip it",
      mechanicIds: "derivable from PG Promotion Line.Mechanic (kept equal by the seed)",
      requestedSpend: "no IR field for the amount first submitted to funds; propose Number 'Requested Spend' (Routing)",
      submittedAt: "system submit time", revision: "no IR field (revisions go through PG Plan Change)", createdAt: "system create time",
      approvals: "partially: notes + dates of approved decisions; decision codes (approved_with_note / sent_back) and approver ids have no IR field",
      sourceRecommendationId: "resolved to Source_Promotion_Number / Source_Promotion_Id"
    }
  },
  tradeTerms: { mergeInto: "PG Promotion", why: "ent-trade-terms lives on PG Promotion (Terms + Acceptance sections)", unmapped: { id: "the TT id has no IR field (one terms set per promotion)", partnerId: "same as the promotion's partner", status: "drives the promotion's publish-stage step", generatedAt: "no IR field", slotsCommitted: "PG Promotion.Committed_Slots (Text since GATE-14)", acceptedById: "Accepted_By_Name" } },
  nextCycleRecommendations: { mergeInto: "PG Promotion", why: "ent-next-cycle-recommendation lives on PG Promotion (Origin / Source Promotion / Next-Cycle Draft Id); the rationale is a PG AI Output row", unmapped: { id: "no IR field; kept as Record_Number on the rationale's AI Output", scorecardId: "no IR field", createdAt: "no IR field", agentRunId: "the run is a PG Agent Run row", proposedMix: "no IR field; the created draft's PG Promotion Line rows carry the mix", rationaleId: "PG AI Output row" } },
  promotionLines: {
    flow: "PG Promotion Line", key: ["Line_Title"],
    fields: {
      Line_Title: text((r, c) => `${r.id} · ${c.get("mechanics", r.mechanicId)?.shortName} · ${r.skuId ? c.get("skus", r.skuId)?.name : r.storeId ? c.get("stores", r.storeId)?.name : "partner-wide"}`),
      Line_Order: num((r) => Number(/-L(\d+)$/.exec(r.id)?.[1])),
      Promotion: ref("PG Promotion", "promotionId"),
      SKU: ref("PG SKU", "skuId"),
      Store: ref("PG Store", "storeId"),
      Mechanic: ref("PG Mechanic", "mechanicId"),
      Line_Status: derived(list("PG Line Status", (r, c) => ({ draft: "Draft", sent_back: "Draft", pending_funds: "Draft", pending_authority: "Draft", approved: "Active", closed: "Active", rejected: "Cancelled", withdrawn: "Cancelled" })[c.get("promotions", r.promotionId)?.status]), "from the promotion's status (lines carry no status in the seed)"),
      // unitRate means "AED per qty unit" for every mechanic; it lands on the mechanic's own rate field.
      Discount_Per_Unit: aed((r) => (r.mechanicId === "mech-price-off" || r.mechanicId === "mech-qps" ? r.unitRate : undefined)),
      Unit_Cost: aed((r) => (r.mechanicId === "mech-foc" ? r.unitRate : undefined)),
      Free_Units: num((r) => (r.mechanicId === "mech-foc" ? r.plannedQty : undefined)),
      Display_Fee: aed((r) => (["mech-display", "mech-flyer", "mech-sampling"].includes(r.mechanicId) ? r.unitRate : undefined)),
      Listing_Fee: aed((r) => (r.mechanicId === "mech-listing" ? r.unitRate : undefined)),
      Planned_Quantity: num("plannedQty"),
      Planned_Spend: aed("plannedSpend"),
      Line_Reason: text("note")
    },
    unmapped: { unitRate: "lands on the mechanic's rate field (Discount_Per_Unit / Unit_Cost / Display_Fee / Listing_Fee); loyalty co-op (spend × rate) has no rate field — propose Number 'Unit Rate' on PG Promotion Line", targetQty: "no IR field for the sell-out target (the bounce predictor reads it); propose Number 'Target Quantity' (Forecast_Quantity is a forecast, not a target)" }
  },
  storeReadiness: {
    flow: "PG Store Readiness", key: ["Readiness_Title"],
    fields: {
      Readiness_Title: text((r, c) => `${r.id} · ${c.get("stores", r.storeId)?.name}`),
      Promotion: ref("PG Promotion", "promotionId"),
      Promotion_Line: derived(ref("PG Promotion Line", (r, c) => { const ls = c.all("promotionLines").filter((l) => l.promotionId === r.promotionId && l.storeId === r.storeId); return ls.length === 1 ? ls[0].id : undefined; }), "the promotion's only line at that store (readiness is per promotion × store in the seed)"),
      Store: ref("PG Store", "storeId"),
      Readiness_Status: derived(list("PG Readiness Status", (r) => readinessStatus(r)), "from confirmed / received / redispatch (mapping.readinessStatus)"),
      Planned_Quantity: num("plannedQty"),
      ERP_Stock_Quantity: num("erpStockQty"),
      Shortfall_Quantity: derived(num((r) => Math.max(0, r.plannedQty - r.erpStockQty)), "max(0, planned − ERP stock); BR12 shortfall is derived, not stored"),
      Confirmed_Quantity: num("confirmedQty"),
      Received_Quantity: num("receivedQty"),
      Variance_Resolution: list("PG Variance Resolution", (r) => (r.redispatchRequested ? "Re-dispatch" : r.receivedQty !== null ? "None" : undefined)),
      Confirmation_Deadline: dt("confirmBy"),
      Confirmed_At: dt("confirmedAt")
    },
    unmapped: { id: "kept in Readiness_Title", checkedAt: "no IR field for the ERP stock check time; propose DateTime 'Checked At'", receivedAt: "no IR field; propose DateTime 'Received At'", redispatchRequested: "Readiness_Status / Variance_Resolution" }
  },
  storeVisits: {
    flow: "PG Store Visit", key: ["Visit_Title"],
    fields: {
      Visit_Title: text((r, c) => `${r.id} · ${c.get("stores", r.storeId)?.name}`),
      Promotion: ref("PG Promotion", "promotionId"),
      Store: ref("PG Store", "storeId"),
      Merchandiser: ref("PG Person", "merchandiserId"),
      Visit_Status: list("PG Visit Status", "status", V.visitStatus),
      Planned_Date: date("scheduledFor"),
      Visited_At: dt("visitedAt"),
      Checklist_Total: num((r) => r.checklist.length),
      Checklist_Done: num((r) => r.checklist.filter((x) => x.done).length),
      Completion_Pct: derived(pct((r) => (r.checklist.length ? r.checklist.filter((x) => x.done).length / r.checklist.length : undefined)), "done ÷ total checklist items"),
      Issue_Note: text("note")
    },
    unmapped: { id: "kept in Visit_Title", checklist: "counts only (Checklist_Total/Done); item labels have no IR field — propose Textarea 'Checklist JSON'", scheduledFor: "Planned_Date keeps the day; the scheduled time of day is lost (IR Planned Date is a Date)" }
  },
  evidence: {
    flow: "PG Evidence", key: ["Evidence_Title"],
    fields: {
      Evidence_Title: text((r, c) => `${r.id} · ${c.get("stores", r.storeId)?.name}`),
      Store_Visit: ref("PG Store Visit", "visitId"),
      Promotion: ref("PG Promotion", "promotionId"),
      Store: ref("PG Store", "storeId"),
      Evidence_Source: list("PG Evidence Source", (r) => r.capturedBy.kind, V.evidenceSource),
      Captured_By_Name: text((r, c) => c.get("people", r.capturedBy.personId)?.name),
      Captured_At: dt("capturedAt"),
      Latitude: num("lat"),
      Longitude: num("lng"),
      Geofence_Check: list("PG Check Result", "geofence", V.geofence),
      Display_Check: list("PG Check Result", (r) => r.verdicts.find((v) => v.check === "display")?.state, V.check),
      Price_Check: list("PG Check Result", (r) => r.verdicts.find((v) => v.check === "price")?.state, V.check),
      SKUs_Visible: num((r) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(r.verdicts.find((v) => v.check === "skus")?.label ?? ""); return m ? Number(m[1]) : undefined; }),
      SKUs_Expected: num((r) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(r.verdicts.find((v) => v.check === "skus")?.label ?? ""); return m ? Number(m[2]) : undefined; }),
      AI_Confidence: num("aiConfidence"),
      AI_Note: text((r) => r.verdicts.map((v) => `${v.check}: ${v.label}`).join("; ")),
      Evidence_Verdict: derived(list("PG Evidence Verdict", (r) => evidenceVerdict(r)), "all checks pass → Verified; any warn → Needs Review; any fail → Rejected (mapping.evidenceVerdict)"),
      Override_Verdict: list("PG Evidence Verdict", (r) => r.override?.state, { pass: "Verified", warn: "Needs Review", fail: "Rejected" }),
      Override_Reason: text((r) => r.override?.note),
      Override_By_Name: text((r, c) => (r.override ? c.get("people", r.override.byId)?.name : undefined))
    },
    unmapped: { id: "kept in Evidence_Title", photo: "seeded evidence is an illustrative ShelfIllustration spec {seed, display, priceTag, brandHue}, never a real photo: no IR field holds it (Photo is an Image, Photo_Url a Text). Propose Textarea 'Illustration JSON' or a documented Photo_Url 'illustration:' URI", source: "ai/rules/pending: Evidence_Verdict carries pending; the AI-vs-rules origin has no IR field" }
  },
  sellOut: {
    flow: "PG Sell-Out", key: ["Sell_Out_Title"],
    fields: {
      Sell_Out_Title: text("id"),
      Retail_Partner: ref("PG Retail Partner", "partnerId"), // GATE-09: required; the seed series is per SKU × retail partner
      // Store is optional since GATE-09 and stays blank: the seed has no store-level sell-out (irFieldsNotMapped lists it)
      SKU: ref("PG SKU", "skuId"),
      Week_Start: date("weekStart"),
      Units_Sold: num("units"),
      Data_Source: constant(list("PG Data Source"), "Retailer EPOS (simulated)", "the seed sell-out is simulated EPOS, labelled as such (spec §2)"),
      Is_Simulated: constant(bool(), true, "simulated system (spec §2, BR15)")
    }
  },
  erpInvoices: {
    flow: "PG ERP Invoice", key: ["Invoice_Number", "SKU"],
    // One seed invoice with N lines → N rows (the IR row is one SKU line).
    rows: (inv) => inv.lines.map((l, i) => ({ inv, l, i })),
    fields: {
      Invoice_Number: text((x) => x.inv.id),
      Invoice_Date: date((x) => x.inv.invoiceDate),
      Invoice_Type: constant(list("PG Invoice Type"), "Sell-in Invoice", "the simulated ERP issues sell-in invoices (ErpInvoice type)"),
      Retail_Partner: ref("PG Retail Partner", (x) => x.inv.partnerId),
      // Store is optional since GATE-10 and stays blank: the simulated invoices are distributor → retail partner
      SKU: ref("PG SKU", (x) => x.l.skuId),
      Quantity: num((x) => x.l.qty),
      Unit_Price: aed((x) => x.l.unitPrice),
      Data_Source: constant(list("PG Data Source"), "Distributor ERP (simulated)", "simulated ERP (spec §2, BR15)"),
      Is_Simulated: constant(bool(), true, "simulated system (spec §2, BR15)")
    },
    unmapped: { principalId: "derivable (SKU → Brand → Principal); no IR field" }
  },

  // ── claims ──
  claims: {
    flow: "PG Claim", key: ["Claim_Reference"], target: TARGETS.claims,
    fields: {
      Claim_Title: text((r, c) => `${c.get("retailPartners", r.partnerId)?.name} ${r.id}`),
      Claim_Reference: text("id"),
      Promotion: ref("PG Promotion", "promotionId"),
      Retail_Partner: ref("PG Retail Partner", "partnerId"),
      Retailer_Document_Number: text("id"),
      Claim_Format: list("PG Claim Format", "format", V.claimFormat),
      Claim_Language: list("PG Language", "language", V.language),
      Claim_Date: date("receivedAt"),
      Claim_Period_From: derived(date((r, c) => c.all("claimLines").filter((l) => l.claimId === r.id).map((l) => l.periodStart).sort()[0]), "earliest line period start"),
      Claim_Period_To: derived(date((r, c) => c.all("claimLines").filter((l) => l.claimId === r.id).map((l) => l.periodEnd).sort().at(-1)), "latest line period end"),
      Claimed_Total: aed("documentTotal"),
      Planned_Spend: aed((r, c) => (r.promotionId ? c.get("promotions", r.promotionId)?.plannedSpend : undefined)),
      Line_Count: derived(num((r, c) => c.all("claimLines").filter((l) => l.claimId === r.id).length), "count of lines"),
      Intake_Confidence: num("intakeConfidence"),
      Intake_By: list("PG Actor Type", "intakeSource", V.intakeBy),
      // Validation
      Accepted_Amount: derived(aed((r, c) => claimSums(r.id, c).accepted), "sum over lines"),
      Disputed_Amount: derived(aed((r, c) => claimSums(r.id, c).disputed), "sum over lines"),
      Evidence_Blocked_Amount: derived(aed((r, c) => sum(c.all("claimLines").filter((l) => l.claimId === r.id).map((l) => c.d.matches[l.id]?.gate.heldAmount))), "sum of matchClaimLine().gate.heldAmount"),
      Duplicate_Amount: derived(aed((r, c) => sum(c.all("claimLines").filter((l) => l.claimId === r.id && c.d.matches[l.id]?.duplicateOfLineId).map((l) => l.claimedAmount))), "claimed on lines the duplicate rule flags"),
      Write_off_Amount: derived(aed((r, c) => claimSums(r.id, c).writtenOff), "routing helper, written before Validation submit (0 when none)"),
      // Settlement
      Settled_Amount: derived(aed((r, c) => sum(c.all("settlements").filter((s) => s.claimId === r.id && s.status !== "reversed").map((s) => s.amount))), "sum of the claim's settlements"),
      Recovered_Amount: derived(aed((r, c) => claimSums(r.id, c).recovered), "sum over lines"),
      Written_Off_Amount: derived(aed((r, c) => claimSums(r.id, c).writtenOff), "sum over lines"),
      Settlement_Completed_On: derived(date((r, c) => (r.status === "closed" ? c.all("settlements").filter((s) => s.claimId === r.id).map((s) => s.approvedAt).sort().at(-1) : undefined)), "last settlement of a closed claim")
    },
    unmapped: { principalId: "derivable via the promotion", channel: "PG Claim Document.Intake_Channel", sourceDocumentName: "PG Claim Document.Document_Title", receivedAt: "Claim_Date (day) + PG Claim Document.Received_At (instant)", status: "drives the step target (plan.json)" }
  },
  claimDocuments: {
    // Not a World collection: one PG Claim Document row per claim, from the claim's intake fields (ent-deduction-claim).
    fromCollection: "claims",
    flow: "PG Claim Document", key: ["Retailer_Document_Number"],
    fields: {
      Document_Title: text("sourceDocumentName"),
      Retailer_Document_Number: text("id"),
      Retail_Partner: ref("PG Retail Partner", "partnerId"),
      Claim: ref("PG Claim", "id"),
      Document_Format: list("PG Claim Format", "format", V.claimFormat),
      Document_Language: list("PG Language", "language", V.language),
      Intake_Channel: list("PG Intake Channel", "channel", V.intakeChannel),
      Received_At: dt("receivedAt"),
      Document_Status: derived(list("PG Document Status", (r) => (r.status === "void" ? "Void" : "Linked")), "linked to its claim unless the claim is void"),
      Extraction_Source: list("PG Extraction Source", "intakeSource", V.extractionSource),
      Extraction_Confidence: num("intakeConfidence"),
      Extracted_Total: aed("documentTotal"),
      Extracted_Line_Count: derived(num((r, c) => c.all("claimLines").filter((l) => l.claimId === r.id).length), "count of lines read"),
      Extracted_Promotion_Reference: text("promotionId")
    }
  },
  claimLines: {
    flow: "PG Claim Line", key: ["Claim_Line_Title"],
    fields: {
      Claim_Line_Title: text((r) => `${r.id} · ${r.description}`),
      Line_Order: num("lineNo"),
      Claim: ref("PG Claim", "claimId"),
      Promotion_Line: ref("PG Promotion Line", (r) => (r.promotionLineIds.length === 1 ? r.promotionLineIds[0] : undefined)),
      SKU: ref("PG SKU", "skuId"),
      Store: ref("PG Store", (r) => (r.storeIds.length === 1 ? r.storeIds[0] : undefined)),
      Claimed_Description: text("description"),
      Claimed_Mechanic: text((r, c) => c.get("mechanics", r.mechanicId)?.name),
      Claimed_Quantity: num("claimedQty"),
      Claimed_Amount: aed("claimedAmount"),
      Expected_Amount: derived(aed((r, c) => c.d.matches[r.id]?.calc.expectedAmount), "matchClaimLine().calc.expectedAmount"),
      Match_Confidence: derived(num((r, c) => c.d.matches[r.id]?.confidence), "matchClaimLine().confidence (0..1)"),
      Plan_Check: derived(list("PG Check Result", (r, c) => c.d.matches[r.id]?.checks.plan, V.check), "matchClaimLine().checks.plan"),
      Evidence_Check: derived(list("PG Check Result", (r, c) => c.d.matches[r.id]?.checks.evidence, V.check), "matchClaimLine().checks.evidence"),
      ERP_Check: derived(list("PG Check Result", (r, c) => c.d.matches[r.id]?.checks.erp, V.check), "matchClaimLine().checks.erp"),
      Evidence_Stores_Verified: derived(num((r, c) => c.d.matches[r.id]?.gate.verified), "evidenceGate verified stores"),
      Evidence_Stores_Required: derived(num((r, c) => c.d.matches[r.id]?.gate.required), "evidenceGate required stores"),
      Evidence_Blocked_Amount: derived(aed((r, c) => c.d.matches[r.id]?.gate.heldAmount), "evidenceGate held amount"),
      Duplicate_Flag: derived(bool((r, c) => Boolean(c.d.matches[r.id]?.duplicateOfLineId)), "anomalies.findDuplicateOf via matchClaimLine"),
      Duplicate_Of_Reference: text((r, c) => c.d.matches[r.id]?.duplicateOfLineId),
      Claim_Line_Status: derived(list("PG Claim Line Status", (r, c) => claimLineStatus(r, c)), "from the decision amounts + settlements + match (mapping.claimLineStatus)"),
      Accepted_Amount: aed("acceptedAmount"),
      Disputed_Amount: aed("disputedAmount"),
      Recovered_Amount: aed("recoveredAmount"),
      Written_Off_Amount: aed("writtenOffAmount"),
      Decided_By: list("PG Actor Type", (r, c) => (c.all("matchResults").find((m) => m.claimLineId === r.id)?.agentDecision === "straight_through" ? "agent" : undefined), V.actorType),
      Settlement: ref("PG Settlement", (r, c) => c.all("settlements").find((s) => s.allocations.some((a) => a.lineId === r.id))?.id)
    },
    unmapped: {
      id: "kept in Claim_Line_Title", promotionId: "via Claim → Promotion", mechanicId: "Claimed_Mechanic (name); no Mechanic reference on PG Claim Line",
      promotionLineIds: "single Reference only: filled when the line claims exactly one plan line (21 of 26); display lines claim 5–14 plan lines. Propose Textarea 'Promotion Line Refs' (soft keys)",
      storeIds: "single Reference only: filled for one store; multi-store lines carry the count in Evidence_Stores_Required. Propose Textarea 'Store Codes'",
      retailerRef: "no IR field for the retailer's own line reference, which the duplicate rule uses; propose Text 'Retailer Line Reference'",
      periodStart: "rolled up to PG Claim.Claim_Period_From; propose Date 'Period From' on the line", periodEnd: "rolled up to PG Claim.Claim_Period_To; propose Date 'Period To'"
    }
  },
  matchResults: {
    flow: "PG Match Result", key: ["Match_Title"],
    fields: {
      Match_Title: text("id"),
      Claim_Line: ref("PG Claim Line", "claimLineId"),
      Match_Attempt: constant(num(), 1, "one stored match per claim line in the seed"),
      Matched_At: dt("matchedAt"),
      Matched_By: list("PG Actor Type", (r) => (r.agentRunId ? "agent" : "human"), V.actorType),
      Matching_Agent: list("PG Agent", (r, c) => (r.agentRunId ? c.get("agentRuns", r.agentRunId)?.agent : undefined), V.agent),
      Plan_Check: derived(list("PG Check Result", (r, c) => c.d.matches[r.claimLineId]?.checks.plan, V.check), "matchClaimLine().checks.plan"),
      Evidence_Check: derived(list("PG Check Result", (r, c) => c.d.matches[r.claimLineId]?.checks.evidence, V.check), "matchClaimLine().checks.evidence"),
      ERP_Check: derived(list("PG Check Result", (r, c) => c.d.matches[r.claimLineId]?.checks.erp, V.check), "matchClaimLine().checks.erp"),
      Claimed_Amount: aed((r, c) => c.get("claimLines", r.claimLineId)?.claimedAmount),
      Expected_Amount: derived(aed((r, c) => c.d.matches[r.claimLineId]?.calc.expectedAmount), "matchClaimLine().calc.expectedAmount"),
      Tolerance_Pct_Applied: pct((r, c) => c.get("mechanics", c.get("claimLines", r.claimLineId)?.mechanicId)?.claimRule.tolerancePct),
      Confidence_Score: derived(num((r, c) => c.d.matches[r.claimLineId]?.confidence), "matchClaimLine().confidence"),
      Match_Outcome: derived(list("PG Match Outcome", (r, c) => matchOutcome(r.claimLineId, c)), "from the engine checks (mapping.matchOutcome); cross-checked against the stored agentDecision"),
      Rules_Trace: derived(text((r, c) => { const m = c.d.matches[r.claimLineId]; return m ? [m.calc.working, ...m.reasons].filter(Boolean).join("\n") : undefined; }), "matchClaimLine() working + reasons"),
      Explanation: text((r, c) => (r.explanationId ? c.get("aiOutputs", r.explanationId)?.text : undefined)),
      Is_Current: constant(bool(), true, "one stored match per line"),
      AI_Model: text((r, c) => (r.explanationId ? c.get("aiOutputs", r.explanationId)?.model : undefined)),
      AI_Generated_At: dt((r, c) => (r.explanationId ? c.get("aiOutputs", r.explanationId)?.generatedAt : undefined))
    },
    unmapped: { promotionLineIds: "the line's plan lines (see PG Claim Line)", erpInvoiceIds: "no IR field; propose Textarea 'ERP Invoice Refs'", evidenceIds: "no IR field; propose Textarea 'Evidence Refs'", duplicateOfLineId: "PG Claim Line.Duplicate_Of_Reference", agentDecision: "Match_Outcome + PG Claim Line.Decided_By", agentRunId: "Matching_Agent (the run itself is a PG Agent Run row)" }
  },
  settlements: {
    flow: "PG Settlement", key: ["Credit_Note_Reference"],
    fields: {
      Settlement_Title: text((r, c) => `${r.id} · ${r.claimId}`),
      Credit_Note_Reference: text("creditNoteId"),
      Claim: ref("PG Claim", "claimId"),
      Settlement_Amount: aed("amount"),
      Settled_Line_Count: num((r) => r.allocations.length),
      Settlement_Route: list("PG Settlement Route", (r) => (r.approvedBy.kind === "agent" ? "Straight-Through" : "Analyst Approved")),
      Settled_By: list("PG Actor Type", (r) => r.approvedBy.kind, V.actorType),
      Settled_By_Name: text((r, c) => actorName(r.approvedBy, c)),
      Approved_At: dt("approvedAt"),
      ERP_Posting_Status: list("PG ERP Posting Status", (r) => (r.status === "reversed" ? "Reversed" : V.erpPosting[r.erpPosting])),
      Reversed: bool((r) => r.status === "reversed")
    },
    unmapped: { id: "kept in Settlement_Title (Settlement_Number is the server CN- SequenceNumber)", allocations: "the reverse link PG Claim Line.Settlement; per-line allocated amounts have no IR field", status: "ERP_Posting_Status / Reversed" }
  },
  creditNotes: { mergeInto: "PG Settlement", why: "ent-settlement: the credit note is PG Settlement (Credit_Note_Reference, texts, E-Invoice JSON)", unmapped: { id: "= PG Settlement.Credit_Note_Reference (written from settlement.creditNoteId)", settlementId: "the host row", partnerId: "via Claim", amount: "equals Settlement_Amount (1:1)", issuedAt: "no IR field; propose DateTime 'Issued At' (Posted_At is the ERP posting time)", language: "always en+ar; the texts are generated by code (not in the seed)", format: "always e_invoice_style", status: "no IR field for void credit notes (none in the seed)" } },
  claimPacks: {
    flow: "PG Claim Pack", key: ["Pack_Reference"], target: TARGETS.claimPacks,
    fields: {
      Pack_Title: text((r, c) => `${c.get("principals", r.principalId)?.name} claim pack ${r.id}`),
      Pack_Reference: text("id"),
      Principal: ref("PG Principal", "principalId"),
      Promotion: ref("PG Promotion", (r) => (r.promotionIds.length === 1 ? r.promotionIds[0] : undefined)),
      Pack_Cadence: list("PG Pack Cadence", "cadence", V.cadence),
      Pack_Period_From: date("periodStart"),
      Pack_Period_To: date("periodEnd"),
      Pack_Amount: aed("amount"),
      Promotion_Count: num((r) => r.promotionIds.length),
      Evidence_Coverage_Pct: derived(pct((r, c) => c.d.claimPacks[r.id]?.evidenceCoverage), "claimPackFigures().evidenceCoverage"),
      Pack_Summary: text((r, c) => (r.narrativeId ? c.get("aiOutputs", r.narrativeId)?.text : undefined)),
      Principal_Confirmed_On: date("confirmedAt"),
      Confirmed_Amount: derived(aed((r) => (r.status === "confirmed" || r.status === "paid" ? r.amount : undefined)), "a confirmed pack is confirmed in full"),
      Statement_Number: text("statementNo"),
      Statement_Amount: derived(aed((r) => (r.statementNo ? r.amount : undefined)), "the statement is for the pack amount"),
      Payment_Amount: aed((r, c) => c.all("paymentConfirmations").find((p) => p.claimPackId === r.id)?.amount),
      Payment_Date: date((r, c) => c.all("paymentConfirmations").find((p) => p.claimPackId === r.id)?.paidAt),
      Payment_Reference: text((r, c) => c.all("paymentConfirmations").find((p) => p.claimPackId === r.id)?.reference)
    },
    unmapped: { promotionIds: "PG Claim Pack Line rows (one per promotion); Promotion is filled for single-promotion packs", status: "drives the step target (plan.json)", draftedBy: "the Principal Reporter run is a PG Agent Run row", draftedAt: "no IR field", submittedAt: "system submit time", confirmedById: "no IR field (the principal contact)", narrativeId: "Pack_Summary + PG AI Output row" }
  },
  claimPackLines: {
    // Not a World collection: one PG Claim Pack Line per (pack × promotion), expanding ClaimPack.promotionIds.
    fromCollection: "claimPacks",
    flow: "PG Claim Pack Line", key: ["Pack_Line_Title"],
    rows: (p) => p.promotionIds.map((promotionId) => ({ p, promotionId })),
    fields: {
      Pack_Line_Title: text((x) => `${x.p.id} · ${x.promotionId}`),
      Claim_Pack: ref("PG Claim Pack", (x) => x.p.id),
      Promotion: ref("PG Promotion", (x) => x.promotionId),
      Planned_Spend: aed((x, c) => c.get("promotions", x.promotionId)?.plannedSpend),
      Stores_Verified: derived(num((x, c) => c.d.execution[x.promotionId]?.verified), "executionStatus()"),
      Stores_Total: derived(num((x, c) => c.d.execution[x.promotionId]?.total), "executionStatus()"),
      Evidence_Coverage_Pct: derived(pct((x, c) => { const e = c.d.execution[x.promotionId]; return e && e.total ? e.verified / e.total : undefined; }), "verified ÷ stores in scope"),
      Uplift_Pct: derived(pct((x, c) => c.d.uplift[x.promotionId]?.upliftPct), "upliftReview().upliftPct (final scorecards only)"),
      Pack_Line_Status: derived(list("PG Pack Line Status", (x) => x.p.status, V.packLineStatus), "from the pack status")
    }
  },
  paymentConfirmations: { mergeInto: "PG Claim Pack", why: "ent-payment-confirmation lives on PG Claim Pack (Payment section)", unmapped: { id: "no IR field (one payment per pack)", proofDocumentName: "Payment_Proof is an Attachment; files are not seeded (a document name is not a file)", recordedById: "no IR field" } },
  disputes: {
    flow: "PG Dispute", key: ["Dispute_Title"], board: true,
    fields: {
      Dispute_Title: text((r) => `${r.id} · ${V.disputeReason[r.reason]} · AED ${r.amount}`),
      Promotion: ref("PG Promotion", (r, c) => (r.claimId ? c.get("claims", r.claimId)?.promotionId : r.claimPackId ? c.get("claimPacks", r.claimPackId)?.promotionIds[0] : undefined)),
      Claim: ref("PG Claim", "claimId"),
      Claim_Line: ref("PG Claim Line", "claimLineId"),
      Claim_Pack: ref("PG Claim Pack", "claimPackId"),
      Counterparty: list("PG Counterparty", (r) => (r.claimPackId ? "Principal" : "Retail Partner")),
      Raised_By: list("PG Dispute Party", (r, c) => (r.raisedBy.kind === "agent" ? "Distributor" : ({ principal: "Principal", retail: "Retail Partner" })[c.get("people", r.raisedBy.personId)?.orgKind] ?? "Distributor")),
      Dispute_Reason: list("PG Dispute Reason", "reason", V.disputeReason),
      Disputed_Amount: aed("amount"),
      Recovered_Amount: aed((r) => r.outcome?.recovered),
      Accepted_Amount: aed((r) => r.outcome?.accepted),
      Written_Off_Amount: aed((r) => r.outcome?.writtenOff),
      Raised_At: dt("raisedAt"),
      SLA_Days: derived(num((r) => Math.round((new Date(r.slaDueAt) - new Date(r.raisedAt)) / 864e5)), "slaDueAt − raisedAt in days"),
      SLA_Due_Date: date("slaDueAt"),
      Escalated: constant(num(), 0, "no seed dispute is escalated"),
      Dispute_Owner_Name: text((r, c) => { const own = r.thread.find((m) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind === "distributor"); return own ? c.get("people", own.actor.personId)?.name : undefined; }),
      Counterparty_Response: text((r, c) => r.thread.filter((m) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind !== "distributor" && !(r.raisedBy.kind === "human" && m.actor.personId === r.raisedBy.personId)).map((m) => m.body).at(-1)),
      Responded_At: dt((r, c) => r.thread.filter((m) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind !== "distributor" && !(r.raisedBy.kind === "human" && m.actor.personId === r.raisedBy.personId)).map((m) => m.at).at(-1)),
      Resolution_Outcome: derived(list("PG Resolution Outcome", (r) => { const o = r.outcome; if (!o) return undefined; if (o.recovered >= r.amount) return "Recovered"; if (o.recovered > 0) return "Partially Recovered"; if (o.writtenOff > 0) return "Written Off"; if (o.accepted > 0) return "Accepted Counter-Evidence"; return "Withdrawn"; }), "from the outcome amounts"),
      Resolved_At: dt("resolvedAt"),
      Resolution_Note: text((r, c) => (r.outcome ? r.thread.slice(1).filter((m) => m.actor.kind === "human" && c.get("people", m.actor.personId)?.orgKind === "distributor").map((m) => m.body).at(-1) : undefined))
    },
    unmapped: { id: "kept in Dispute_Title (the card number is the board's PGD- prefix)", partnerId: "via Claim", principalId: "via Claim Pack", storeIds: "no IR field; propose Textarea 'Store Codes'", status: "drives the board moves (plan.json)", letterId: "PG AI Output row (none seeded)", thread: "partially (Counterparty_Response / Resolution_Note / Dispute_Owner_Name); the full thread could go to board card notes (POST …/{item}/note, shape unverified)" }
  },

  // ── learning ──
  scorecards: {
    flow: "PG Scorecard", key: ["Scorecard_Title"],
    fields: {
      Scorecard_Title: text((r, c) => `${r.id} · ${c.get("promotions", r.promotionId)?.name}`),
      Promotion: ref("PG Promotion", "promotionId"),
      Scorecard_Scope: constant(list("PG Scorecard Scope"), "Overall", "one overall scorecard per promotion in the seed"),
      Planned_Spend: aed((r, c) => c.get("promotions", r.promotionId)?.plannedSpend),
      Actual_Volume: derived(num((r, c) => c.d.uplift[r.promotionId]?.actualUnits), "upliftReview().actualUnits"),
      Baseline_Volume: derived(num((r, c) => c.d.uplift[r.promotionId]?.baselineUnits), "upliftReview().baselineUnits"),
      Incremental_Volume: derived(num((r, c) => c.d.uplift[r.promotionId]?.grossIncrementalUnits), "upliftReview().grossIncrementalUnits"),
      Cannibalisation_Volume: derived(num((r, c) => c.d.uplift[r.promotionId]?.cannibalisedUnits), "upliftReview().cannibalisedUnits"),
      Post_Promo_Dip_Volume: derived(num((r, c) => c.d.uplift[r.promotionId]?.dipUnits), "upliftReview().dipUnits"),
      Baselined_Uplift_Pct: derived(pct((r, c) => c.d.uplift[r.promotionId]?.upliftPct), "upliftReview().upliftPct"),
      Trade_ROI: derived(num((r, c) => c.d.uplift[r.promotionId]?.roi), "upliftReview().roi"),
      Evidence_Coverage_Pct: derived(pct((r, c) => { const e = c.d.execution[r.promotionId]; return e && e.total ? e.verified / e.total : undefined; }), "executionStatus()"),
      Reviewed_On: date("finalisedAt"),
      AI_Verdict_Narrative: text((r, c) => (r.verdictId ? c.get("aiOutputs", r.verdictId)?.text : c.all("aiOutputs").find((o) => o.recordRef.kind === "scorecard" && o.recordRef.id === r.id)?.text)),
      AI_Model: text((r, c) => (r.verdictId ? c.get("aiOutputs", r.verdictId)?.model : c.all("aiOutputs").find((o) => o.recordRef.kind === "scorecard" && o.recordRef.id === r.id)?.model))
    },
    unmapped: { status: "draft/final: Reviewed_On is blank for drafts; no IR status field (propose Select 'Scorecard Status')", createdAt: "no IR field", finalisedById: "no IR field" }
  },

  // ── agents & AI (dataforms) ──
  agentRuns: {
    flow: "PG Agent Run", key: ["Idempotency_Key"],
    fields: {
      Run_Title: text((r) => `${r.id} · ${V.agent[r.agent]}`),
      Agent: list("PG Agent", "agent", V.agent),
      Trigger_Type: list("PG Trigger Type", (r) => r.trigger.kind, V.trigger),
      Trigger_Detail: text((r) => r.trigger.event),
      Started_At: dt("at"),
      Run_Outcome: list("PG Run Outcome", (r) => (r.undoneAt ? "Undone" : V.runOutcome[r.outcome])),
      Actions_Summary: text((r) => [r.note, ...r.actions].join("\n")),
      Inputs_JSON: text((r) => JSON.stringify(r.inputs)),
      Actions_JSON: text((r) => JSON.stringify(r.actions)),
      Records_Touched: num((r) => r.recordsTouched.length),
      Record_Type: recType((r) => r.recordsTouched[0]),
      Record_Id: recId((r) => r.recordsTouched[0]),
      Record_Number: recNo((r) => r.recordsTouched[0]),
      Policy_Values_Applied: text((r) => JSON.stringify(r.policyApplied)),
      Confidence: num("confidence"),
      Escalated_To_Role: text((r) => (r.escalatedTo ? V.persona[r.escalatedTo] : undefined)),
      Undo_Reference: text((r) => (r.undo ? JSON.stringify(r.undo) : undefined)),
      Undone: bool((r) => r.undoneAt !== null),
      Undone_At: dt("undoneAt"),
      Idempotency_Key: text("idempotencyKey"),
      AI_Tag: list("PG AI Tag", "agent", V.agentTag),
      AI_Model: text("model")
    },
    unmapped: { id: "kept in Run_Title", recordsTouched: "the first record is the soft key; all of them are counted in Records_Touched (the full list stays in the UI's Agent Run log)", tokens: "a single total; the IR splits Tokens_In / Tokens_Out. Propose Number 'Tokens Total' or accept an unsplit Tokens_In" }
  },
  aiOutputs: {
    flow: "PG AI Output", key: ["Output_Title"],
    fields: {
      Output_Title: text((r) => `${r.id} · ${V.aiFeature[r.kind]}`),
      AI_Feature: list("PG AI Feature", "kind", V.aiFeature),
      Record_Type: recType((r) => r.recordRef),
      Record_Id: recId((r) => r.recordRef),
      Record_Number: recNo((r) => r.recordRef),
      AI_Tag: list("PG AI Tag", "tag"),
      Output_Text: text("text"),
      Output_Text_Arabic: text("textAr"),
      Sources: text("basis"),
      AI_Model: text("model"),
      Generated_At: dt("generatedAt"),
      Is_Current: bool((r) => r.state !== "stale")
    },
    unmapped: { id: "kept in Output_Title", state: "ready/preview/stale/unavailable: only 'stale' is carried (Is_Current); propose Select 'AI State'" }
  },
  activity: {
    flow: "PG Activity Log", key: ["Log_Title"],
    fields: {
      Log_Title: text((r) => `${r.id} · ${r.summary}`),
      Occurred_At: dt("at"),
      Actor_Type: list("PG Actor Type", (r) => r.actor.kind, V.actorType),
      Actor_Name: text((r, c) => actorName(r.actor, c)),
      Actor_Role: text((r, c) => (r.actor.kind === "human" ? V.persona[c.get("people", r.actor.personId)?.role] : "Agent")),
      Agent: list("PG Agent", (r) => (r.actor.kind === "agent" ? r.actor.agent : undefined), V.agent),
      Action: text("action"),
      Record_Type: recType((r) => r.recordRef),
      Record_Id: recId((r) => r.recordRef),
      Record_Number: recNo((r) => r.recordRef),
      Detail: text("summary"),
      Reason: text("note")
    },
    unmapped: { id: "kept in Log_Title" }
  },
  aiConversations: { notSeeded: "empty in the seed (0 records): copilot sessions are written at runtime by the Custom UI (PG AI Conversation stays empty until then)" }
};

// Tolerance record fields → PG Policy rows (scope, unit and a readable name for each key).
export const POLICY_KEYS = {
  claimTolerancePct: { name: "Claim tolerance", scope: "Claims", unit: "share (0-1)" },
  evidenceCoverageThreshold: { name: "Evidence coverage threshold", scope: "Evidence", unit: "share (0-1)" },
  straightThroughConfidence: { name: "Straight-through minimum confidence", scope: "Claims", unit: "share (0-1)" },
  straightThroughValueLimit: { name: "Straight-through value limit", scope: "Claims", unit: "AED" },
  intakeConfidenceMin: { name: "Claim intake minimum confidence", scope: "Claims", unit: "share (0-1)" },
  disputeSlaDays: { name: "Dispute SLA", scope: "Disputes", unit: "days" },
  envelopeWarnPct: { name: "Envelope warning share", scope: "Budget", unit: "share (0-1)" },
  envelopeHoldPct: { name: "Envelope hold share", scope: "Budget", unit: "share (0-1)" },
  geofenceRadiusM: { name: "Geofence radius", scope: "Evidence", unit: "m" },
  readinessReminderHours: { name: "Readiness reminder", scope: "Readiness", unit: "hours" },
  evidenceChaseDaysBefore: { name: "Evidence chase lead time", scope: "Evidence", unit: "days" }
};

function promoLineSums(promotionId, c) {
  const live = new Set(c.all("claims").filter((x) => x.status !== "void").map((x) => x.id));
  const lines = c.all("claimLines").filter((l) => l.promotionId === promotionId && live.has(l.claimId));
  if (!lines.length) return {};
  const ids = new Set(lines.map((l) => l.id));
  return {
    claimed: sum(lines.map((l) => l.claimedAmount)),
    settled: sum(c.all("settlements").filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => ids.has(a.lineId)).map((a) => a.amount)),
    recovered: sum(lines.map((l) => l.recoveredAmount)),
    writtenOff: sum(lines.map((l) => l.writtenOffAmount))
  };
}
function claimSums(claimId, c) {
  const lines = c.all("claimLines").filter((l) => l.claimId === claimId);
  return { accepted: sum(lines.map((l) => l.acceptedAmount)), disputed: sum(lines.map((l) => l.disputedAmount)), recovered: sum(lines.map((l) => l.recoveredAmount)), writtenOff: sum(lines.map((l) => l.writtenOffAmount)) };
}

// ── accepted step-scope drops (GATE-15, controller ruling 7) ─────────────────────────────────────────────────
// A process field whose section is Editable only at a later step than the item's target step cannot be written on
// the item, and step permissions are NOT widened for the seed. Where the value is stored on a related record, the
// blank is accepted: build-payloads.mjs finds the holder row(s) in the payload set (linked to the item by `via`),
// checks they carry the same value, and logs the drop as info `step.scope.accepted`. A drop not listed here, or
// whose holder check fails, stays a `step.scope` warning. The item gets the field at its own step once it gets
// there (UI / services), per architecture.derived_values.step_scope_rule.
//   check "equal": a linked holder row carries the value · "sum": the linked rows' field sums to it ·
//   "reverse": the dropped value is a soft key to the holder row, and that row's `via` points back at the item
export const STEP_SCOPE_ACCEPTED = {
  "PG Promotion": {
    Actual_Volume: { holder: "PG Scorecard", via: "Promotion", field: "Actual_Volume", check: "equal", why: "the draft scorecard carries the review figures until the promotion reaches Review" },
    Baselined_Uplift_Pct: { holder: "PG Scorecard", via: "Promotion", field: "Baselined_Uplift_Pct", check: "equal", why: "the draft scorecard carries the review figures until the promotion reaches Review" },
    Trade_ROI: { holder: "PG Scorecard", via: "Promotion", field: "Trade_ROI", check: "equal", why: "the draft scorecard carries the review figures until the promotion reaches Review" },
    Next_Cycle_Draft_Id: { holder: "PG Promotion", via: "Source_Promotion_Id", check: "reverse", why: "the next-cycle draft names its source promotion (Source_Promotion_Id / Source_Promotion_Number)" },
    Funds_Decision_Note: { holder: "PG Activity Log", via: "Record_Id", field: "Reason", check: "equal", why: "the send-back is not replayed (no verified REST send-back); the funds note is on the promotion.funds_sent_back activity row" }
  },
  "PG Claim": {
    Settled_Amount: { holder: "PG Settlement", via: "Claim", field: "Settlement_Amount", check: "sum", where: (f) => f.Reversed !== true, why: "the claim's settlements (credit notes) carry the settled amount while lines are still in Validation" },
    Recovered_Amount: { holder: "PG Claim Line", via: "Claim", field: "Recovered_Amount", check: "sum", why: "the claim lines carry the recovered amounts" },
    Written_Off_Amount: { holder: "PG Claim Line", via: "Claim", field: "Written_Off_Amount", check: "sum", why: "the claim lines carry the written-off amounts" }
  }
};

// Board status path per seed dispute status (along the designed transitions in the IR caseflow).
export const BOARD_PATH = {
  disputes: (r) => ({
    raised: [],
    with_retailer: ["With Counterparty"],
    responded: ["With Counterparty", "Responded"],
    resolved: ["With Counterparty", "Responded", "Resolved"],
    written_off: ["With Counterparty", "Responded", "Written Off"]
  })[r.status]
};
