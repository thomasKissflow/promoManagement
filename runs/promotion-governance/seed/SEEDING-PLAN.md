# Phase 5 seeding plan: dry run (offline)

**Status (2026-09-25):** the pipeline is built and runs end to end without calling Kissflow. It produces 34 payload files with **5,599 rows** in dependency order.

**Validation: PASS, with 0 errors and 0 warnings** (`build-payloads.mjs --strict` exits 0).
- **Before the fix:** the first dry-run (ff45032) failed with 4,877 errors from **5 root causes**, plus 8 `step.scope` warnings and one type mismatch.
- **The fix:** the controller ruled on each one. The IR, its slices and the map were fixed offline (decisions GATE-09 to GATE-15).
- **Info items:** 8 `step.scope.accepted` (listed below) and 3 `flow.empty`.

No Kissflow call was made, `.env` was never read, and nothing in the main checkout was written.

## How to run

From the backend worktree:

```
node tooling/kf/seed/export-seed.mjs          # main checkout app/ → seed/seed-world.json + seed/derived.json
node tooling/kf/seed/build-payloads.mjs       # → seed/payloads/*.json, seed/plan.json, seed/validation.json
node tooling/kf/seed/build-payloads.mjs --strict   # same, exits 1 while validation has errors (CI gate)
```

- **`export-seed.mjs`** bundles `app/src/seed/world.ts` and `app/src/domain/engines` with the app's own esbuild (alias `@` → `app/src`). It writes the bundle to a temp dir outside both checkouts and writes:
  - the **unshifted** world: 38 collections, 4,769 records, design instant `2026-09-24T09:00:00+04:00`, app `SEED_VERSION 25261817`;
  - `derived.json`: the numbers the UI computes but never stores. These are envelope positions, authority routing, claim-line matching, execution coverage, claim-pack figures and uplift. They are computed by the same pure engines the screens use (D15: no runtime aggregates; D18: code computes).
  - Use `--app <path>` if the main checkout moves.
- **`tooling/kf/seed/mapping.mjs`** is the declarative map. It covers:
  - collection → flow;
  - field id → IR field id, with transforms: `text`, `num`/`aed`, `pct`, `date`, `dt`, `bool`, `list`, `ref`, `kfid`, `constant`, `derived`;
  - vocabularies;
  - process step targets;
  - board paths.

  Its header states every convention:
  - DateTime is sent as UTC `YYYY-MM-DDTHH:mm:ssZ` with no milliseconds.
  - Date is the Dubai calendar day.
  - Money is AED as a plain Number. There are no Currency fields in the IR.
  - `_Pct` fields are percentage points; confidences stay on a 0..1 scale.
  - A blank value is omitted.
  - Formula, SequenceNumber, Attachment and Image fields are never written.
- **`build-payloads.mjs`** evaluates the map against the IR (`runs/current/app-spec.json`). It orders the flows, walks every process item through its steps, and validates everything. Negative tests covered: renamed field, wrong reference flow, formula target, missing list item, removed principal, out-of-range latitude. Each was caught.

## What is seeded where

| Collection(s) | Flow | Rows | Notes |
|---|---|---|---|
| principals, categories, retailPartners, mechanics, seasonalWindows, brands, skus, people, stores | 9 master dataforms | 113 | Admin-seeded (decisions.md: the Admin-only flows are seeded as Admin and read back) |
| authorityRules | PG Authority Matrix | 7 | 5 rules. Set-valued mechanic/tier rules are expanded, one row per combination; `routeAuthority` semantics are kept exactly |
| policies + agentPolicies | PG Policy | 23 | key/value rows (`policy.*`, `agent.<agent>.*`); raw values plus a unit text |
| aiSettings | PG AI Settings | 10 | key/value rows; no secret, `key_status` only (I7) |
| tradeBudgets, supportEnvelopes (+ requestedEnvelopes) | PG Trade Budget, PG Support Envelope | 6 + 7 | envelope positions from `envelopePosition()`; Approved + Pending is checked against the engine's `committed`. The 7th envelope, `env-er-2026-017`, is the **Requested** row for the pending New Envelope request ER-2026-017 (GATE-13, ARCH-08), derived from the request |
| envelopeRequests | PG Envelope Request (process) | 8 | step walk |
| promotions + tradeTerms + nextCycleRecommendations | PG Promotion (process) | 24 | terms, acceptance and next-cycle lineage are merged in (ent-trade-terms, ent-next-cycle-recommendation) |
| promotionLines, storeReadiness, storeVisits, evidence, scorecards | 5 dataforms | 456 | |
| claims | PG Claim (process) + PG Claim Document | 12 + 12 | one intake document per claim |
| settlements + creditNotes | PG Settlement | 14 | the credit note is merged in; `Credit_Note_Reference` is the business key |
| claimLines, matchResults | PG Claim Line, PG Match Result | 52 | checks, confidence, expected amount and gate from `matchClaimLine()`; stored decisions are cross-checked |
| claimPacks + paymentConfirmations | PG Claim Pack (process) + PG Claim Pack Line | 4 + 4 | one pack line per promotion |
| disputes | PG Dispute (board) | 5 | card created, then moved along the designed transitions |
| agentRuns, aiOutputs, activity | 3 dataforms | 162 | soft keys: Record_Type, Record_Id (`$kfId`) and Record_Number |
| erpInvoices, sellOut | PG ERP Invoice, PG Sell-Out | 936 + 3,744 | **seeded** (blueprint ARCH-24: simulated facts are dataforms labelled `Is_Simulated`). Both are per retail partner, with Store left blank (GATE-09 / GATE-10) |
| aiConversations | — | 0 | **not seeded**: the seed has 0 records; the copilot writes them at runtime |

**Flows left empty (no seed source):** PG Envelope Allocation, PG Plan Change and PG AI Conversation.

Every seed field that is not written is listed with its reason in `validation.json → seedFieldsNotWritten`. Every writable IR field left unmapped is listed per flow in `irFieldsNotMapped`.

**Order** (IR references plus the soft keys actually used, tie-broken by IR build wave; unchanged by the fix):

Principal → Category → Retail Partner → Mechanic → Seasonal Window → Policy → AI Settings → Brand → SKU → Authority Matrix → Person → Store → Trade Budget → Support Envelope → ERP Invoice → Sell-Out → Envelope Request → Promotion → Promotion Line → Store Readiness → Store Visit → Evidence → Scorecard → Claim → Claim Document → Settlement → Claim Line → Match Result → Claim Pack → Agent Run → AI Output → Claim Pack Line → Dispute → Activity Log.

Agent Run and AI Output move after the records their soft keys point to.

## Validation gaps: resolved (2026-09-25)

The first dry-run's 5 root causes, and how each was fixed. Decisions are in `runs/promotion-governance/decisions.md`.

| # | Errors before | Gap | Fix applied |
|---|---|---|---|
| 1 | 3,744 | PG Sell-Out required `Store`, but the seed sell-out is weekly per SKU × **retail partner**. | **IR (GATE-09):** new required Reference `Retail Partner` (AutoFill off); `Store` optional. The map writes `Retail_Partner` from `partnerId`; Store stays blank. |
| 2 | 936 | PG ERP Invoice required `Store`, but the simulated invoices are distributor → retail partner. | **IR (GATE-10):** `Store` optional; `Retail_Partner` stays required. |
| 3 | 188 | PG Promotion Line required `SKU`, but store-level lines (display, listing, sampling, flyer, loyalty) have no SKU by design. | **IR (GATE-11):** `SKU` optional; `Mechanic` stays required. |
| 4 | 8 (4 mechanics) | PG Claim Calc Rule had 4 items; the seed and the claim-calc engine use 8 formulas. | **IR (GATE-12):** 4 items added, so all 8 `ClaimFormula` codes from `master.ts` map to an item (`V.calcRule`). |
| 5 | 1 | ER-2026-017 is a pending "New Envelope" request with no envelope yet, but `Support_Envelope` is required. | **Seed (GATE-13):** the IR already models a new envelope as a PG Support Envelope row at status **Requested**, created before the request (ARCH-08). The reference stays required. The map derives that row for ER-2026-017 (`requestedEnvelopes`, id `env-er-2026-017`) and the request references it. |
| — | (type) | `Committed_Slots` was a Number, but the seed value is text. | **IR (GATE-14):** `Committed Slots` is Text; the map writes `slotsCommitted` at Terms Acceptance (12 promotions). |

**Negative checks re-run on the fixed pipeline:**
- The pre-fix IR still fails (4,880 errors, including `field.unknown` for `Retail_Partner` and `field.type` for `Committed_Slots`).
- A wrong holder field in `STEP_SCOPE_ACCEPTED` turns that drop back into a `step.scope` warning.

**The 8 former `step.scope` warnings: resolved as ruled (GATE-15).**
- **No step permission changed.** Each value's section is Editable only at a later step than the one where the seeded item stops, so the step walk cannot write it on the process item.
- **The value is already stored on a related record.** `build-payloads.mjs` checks the holder row carries the same value and logs the drop as info `step.scope.accepted` (`validation.json → stepScopeAccepted`).
- **Any other drop, or a failed holder check, is still a warning.**
- **The process item gets the field at its own step** when the UI or services advance it.

| Item (stops at) | Field | Stored on | Resolution |
|---|---|---|---|
| PRM-2026-0142 (Claim and Settlement) | Actual_Volume (43,500) | PG Scorecard SC-PRM-2026-0142 | Blank on the item until Review; the draft scorecard carries it |
| PRM-2026-0142 | Baselined_Uplift_Pct (33.94) | PG Scorecard SC-PRM-2026-0142 | As above |
| PRM-2026-0142 | Trade_ROI (-0.7265) | PG Scorecard SC-PRM-2026-0142 | As above |
| PRM-2026-0142 | Next_Cycle_Draft_Id | PG Promotion PRM-2027-0007 `Source_Promotion_Id` (+ `Source_Promotion_Number`) | Blank on the item until Review; the draft names its source |
| PRM-2026-0156 (Build, sent back) | Funds_Decision_Note | PG Activity Log ACT-0087 `Reason` (`promotion.funds_sent_back`) | The send-back is not replayed (no verified REST route), so the note stays on the activity row |
| DN-PG-2291 (Validation) | Settled_Amount (277,400) | PG Settlement STL-2026-0318 `Settlement_Amount` | Blank on the item until Settlement; the credit note carries it |
| DN-PG-2291 | Recovered_Amount (0) | PG Claim Line DN-PG-2291-L1…L5 | Sum of the lines (0) |
| DN-PG-2291 | Written_Off_Amount (0) | PG Claim Line DN-PG-2291-L1…L5 | Sum of the lines (0) |

**Consistency checks pass:**
- the seed approval history matches `authorityForPromotion()` for all 24 promotions;
- the stored straight-through decisions match the engine checks;
- claim totals equal the sum of their lines;
- envelope Approved + Pending equals the engine's committed amount.

## Process advancement (plan.json → advancement)

**48 process items and 5 board cards.**

A process item is created with its StartEvent-editable fields. Then, at each step on its path, it writes the fields whose section is Editable there (assignee update route) and submits. At the target step the fields are written and the item stops (or is rejected).

Conditional steps are evaluated from the payload:
- `Authority_Required = 1`: comes from `authorityForPromotion()` and is Mandatory at Build.
- `Write_off_Amount > 0`: is Mandatory at Validation; DF-CLM-0590 routes through Write-off Approval.

| Target | Items |
|---|---|
| Promotion | Closed 3 · Review 1 · Claim and Settlement 4 · Execution 3 · Stock Readiness 1 · Terms Acceptance 2 · Publish Terms 1 · Authority Approval 2 · Funds Approval 2 (+1 reject) · Build 1 · Proposal 3 |
| Envelope Request | Closed 6 · Principal Approval 1 · Request 1 |
| Claim | Closed 9 · Settlement 2 · Validation 1 |
| Claim Pack | Closed 1 · Payment Confirmation 1 · Principal Confirmation 1 · Prepare 1 |
| Dispute board | 9 moves: Raised → With Counterparty → Responded → Resolved / Written Off |

**Advancement calls per role.** The API user makes every call, as a member of each role (D15, probe Q6).

| Role | Submits | Rejects | By flow |
|---|---|---|---|
| Trade Marketing | 77 | 0 | Promotion 77 |
| Claims Analyst | 41 | 0 | Claim 32, Claim Pack 5, Promotion 4 |
| Retail Partner | 33 | 0 | Promotion 33 |
| Commercial Finance | 31 | 1 | Promotion 18, Envelope Request 13, Claim 1 |
| Principal | 30 | 0 | Promotion 21, Envelope Request 6, Claim Pack 3 |
| Approver | 12 | 0 | Promotion 12 |
| **Total** | **224** | **1** | |

## Scope estimate for the live step

**About 940 sequential requests** (re-computed after the fix: unchanged). The extra envelope row fits in the same Support Envelope batch, and `Committed_Slots` is written in step updates that already happen. At `--gap 1500` that is about 24 minutes of pacing, excluding retries and Cloudflare cool-downs.

| Kind | Requests | Basis |
|---|---|---|
| Idempotency pre-read | 56 | dataform `allitems/list` pages of 200 per flow; one `myitems` read per process flow |
| Create | 182 | dataform `/batch` chunks of 50 (Sell-Out 75, ERP Invoice 19); 48 process creates; 5 board cards |
| Step GET | 184 | one GET per stage entered, to read `_current_context[]` for the next activity instance |
| Step update | 178 | assignee update route, only where the step has fields to write |
| Step submit / reject | 224 / 1 | as in the table above |
| Board | 1 + 9 | caseflow draft read for status ids; one move per hop |
| Read-back | 105 | every flow read back once (dataform pages; one GET per process item and per card) |

## What's left for the live step (not built here)

`tooling/kf/seed/seed-live.mjs` should:

1. **Default to dry run.** `--apply` writes.
   - Reuse `apply-v1.mjs`'s global pacing and Cloudflare cool-down wrapper.
   - Use `tooling/kf/client.mjs`, which retries GETs on 423/429/5xx and writes on 423/429 **only**.
   - A write that answered 5xx may have committed, so read back and decide; never replay it blindly.
2. **Preconditions:**
   - the live v1 apply has run (pending Thomas's approval);
   - flow ids are taken from `runs/current/apply-state/id-map.json`, not from the expected `slug_A00` names in the payloads;
   - lists are populated;
   - the API user is in all 8 roles (per-role GET verified);
   - gaps 1–5 are fixed and `build-payloads.mjs --strict` passes. **Done on 2026-09-25** (GATE-09 to GATE-15). The live v1 apply must use this fixed IR, so re-run the online dry-run first.
3. **Ledger:** keep a local ledger `(flow, seedId) → Kissflow _id`.
   - Fill it from the create echoes, and on re-run from the pre-read, matched on each flow's `key`.
   - Resolve `{$ref}` to `{_id}` and `{$kfId}` to the id string just before each write.
   - Every write is sequential; creates are never parallel.
4. **Phase A:** create every row in payload order.
5. **Phase B:** walk the process items (update, then submit per step), then move the board cards. The soft keys written in step walks only need their targets to exist.
6. **Read back:** check counts per flow and spot-check field values. Also watch for Selects silently dropped at create (master §3.5).
7. **Unverified route:** the REST Reject for PRM-2026-0168. Probe it on a `[TEST]` item first; if it fails, leave the item at Funds Approval with its note.
8. **Test items are rejected, never deleted.** A bad or test item is titled `[TEST]` and rejected through the workflow (process) or moved to a closed status (board). Nothing is deleted without Thomas's explicit OK.

## Open questions

- **Percent convention.** `_Pct` fields hold percentage points (6, not 0.06) and confidences stay on 0..1. Does the Custom UI's Kissflow service expect the same?
- **Account tier mapping.** strategic / key / standard → "Tier 1 Key Account" / "Tier 2" / "Tier 3". The word "Key" in "Tier 1 Key Account" could suggest that `key` should be Tier 1.
- **Other value mappings:**
  - cash & carry → Store Channel "Wholesale";
  - `price_mismatch` → "Pricing Issue";
  - an approved envelope request → Closed (activation is assumed done; `Activated_On` is left blank);
  - a disputed claim pack stays at Principal Confirmation (the send-back is not replayed).
- **Requested envelope vs the UI** (GATE-13):
  - Kissflow now holds a Requested envelope `env-er-2026-017` (cap AED 2.6M, commitments 0) that the UI world does not have. The UI creates the envelope only on approval (`decideRequest`).
  - The Kissflow services must flip that row at Activation, and every envelope list or total must filter on status. Otherwise it would read as 2.6M available.
- **Small IR additions** would stop data loss (listed in `seedFieldsNotWritten`):
  - Promotion Line has no target quantity or generic unit rate;
  - Claim Line has only single-valued plan-line and store references, and no retailer line reference (which the duplicate rule uses);
  - Envelope Request has no reference field for the ER id;
  - Evidence has nowhere to store the illustration spec.
- **Dispute threads** could go to board card notes (`POST …/{item}/note`), but that shape is unverified.
