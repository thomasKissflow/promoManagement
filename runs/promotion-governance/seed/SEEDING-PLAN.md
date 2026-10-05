# Phase 5 seeding plan

**Status (2026-09-25, after the gap check):**
- **IR v1.1 is live.** 34 additive fields and the PG AI State list were added (decisions GATE-16 to GATE-25; `tooling/kf/apply-delta.mjs`). The audit is clean.
- **The seed is re-exported and rebuilt.** 34 payload files hold **5,599 rows**. Validation is **PASS with 0 errors and 0 warnings** against the live IR.
- **The live runner `tooling/kf/seed/seed-live.mjs` is built and trialled** on 130 rows (the "Live run" section below).
- **The full run is not done.** The Blocker is ruled (D22: make the fields Editable), but the change and the full run both wait for Thomas, because the session's permission system refused them ("Status after the controller's rulings").

The rest of this section records the offline dry run that came before (ff45032 → 9f42546).

**Offline validation: PASS, with 0 errors and 0 warnings** (`build-payloads.mjs --strict` exits 0).
- **Before the fix:** the first dry-run (ff45032) failed with 4,877 errors from **5 root causes**, plus 8 `step.scope` warnings and one type mismatch.
- **The fix:** the controller ruled on each one. The IR, its slices and the map were fixed offline (decisions GATE-09 to GATE-15).
- **Info items:** 8 `step.scope.accepted` (listed below) and 3 `flow.empty`.

No Kissflow call was made, `.env` was never read, and nothing in the main checkout was written.

## Seed slice S2 (rebase Phase 2): open, not yet buildable (review finding 9, 2026-10-05)

`build-payloads.mjs` cannot build S2 yet: re-exported from the Phase 2 app it FAILs on PG Promotion (139 errors: the
walker targets the legacy step names and "Closed", its condition check reads only `Field = number`, so the T2.1
conditions with AND/OR/NOT/ISBLANK/HAS cannot be evaluated; field-assignee steps have no `actor`; the T2.1 references
form a flow-level cycle; and mapping.mjs maps none of the ~110 T2.1 header or 17 line fields). The committed
`seed-world.json` / `derived.json` stay the T1.5 export (the GATE run's overwrite was restored, not committed).

What S2 needs, in the T2.5 order (retire → publish → S2 → kf:check):
- **One mapping, not two.** The app's `forwardWorld` (`app/src/services/kissflow/forward.ts`) already maps every T2.1
  header and line field, users (`$users`), Routing_JSON / hash and the stage-code target (`activityTarget`), and the
  reader inverts exactly that. Export S2 from it (export-seed bundles the app already) instead of re-mapping the fields
  in mapping.mjs.
- **Create first, link after.** Create each activity at Start with the Start-editable fields, submit with the approver
  fields set to the API user (D30; `Level_n_Approver` / `_Escalation` are MultiUser), then walk by reading
  `_current_step` after every submit until the target step (Kissflow evaluates the conditions; the offline evaluator is
  only for validation). Fields on later sections are written at the step whose section is Editable.
- **Children.** The retired legacy items keep their lines, readiness rows, visits, evidence and claims. The reader now
  aliases a retired legacy item to the activity with the same business id (D50), so those children resolve once S2 has
  created the activity; S2 then updates the line rows in place (dataform batch: the T2.1 line fields and the Promotion
  reference to the new item) rather than creating second lines with the same keys.
- **Smoke test first:** `NOT(Activity_Cancelled = "Yes")` with the field blank (TRADE-ACTIVITY.md, cancel switch).

## Date frame: Kissflow holds the design-date world

- **The seed is the unshifted world.** `export-seed.mjs` calls `buildSeedWorld()` and never shifts it. Every instant sits around the design instant `DEMO_DESIGN_NOW = 2026-09-24T09:00:00+04:00`. The UI's `SEED_VERSION` is unchanged (25261817), and the re-export on 2026-09-25 is byte-identical to the committed `seed-world.json` and `derived.json`.
- **The demo UI re-dates at runtime.** `app/src/demo/clock.ts` `worldOffsetMs()` takes the whole Dubai days between the design day and today, and `app/src/seed/shift.ts` `shiftWorld()` moves every canonical Dubai ISO string by that offset. Gaps and times of day survive.
- **Phase 6 must apply the same whole-day offset on read, and un-shift on write,** so Kissflow stays in one time frame. To prepare a hydrated `World` for `shiftWorld`:
  - a Kissflow **Date** (`YYYY-MM-DD`, a Dubai calendar day) becomes `YYYY-MM-DDT00:00:00+04:00`;
  - a **DateTime** (stored UTC, no milliseconds) becomes canonical Dubai `+04:00`;
  - the **`… JSON` fields** (`Checklist JSON`, `Updates JSON`, `Nudges JSON`, `Thread JSON`, `Allocations JSON`, `Records Touched JSON`, `Output JSON`, `Inputs JSON`) already hold canonical Dubai ISO strings, so `shiftWorld` moves them once they are parsed.
- **Whole days keep Date fields exact.** A shifted Date is still a calendar day, never a half day.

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

**Fields added by the gap check (GATE-16 to GATE-23), and what the map writes into them:**
- **PG Promotion** (24 rows):
  - `Store Codes` (the scope; 24 rows) and the hold fields `On Hold`, `Held By`, `Held At`, `Hold Reason` (none held in the seed), all in Plan;
  - `Requested Spend` (Routing, 21 rows);
  - `Terms Generated At` (Terms, 15 rows).
- **PG Envelope Request:** `Request Reference` (now its business key) and `Brand Codes`. **PG Support Envelope:** `Brand Codes`.
- **PG Promotion Line:** `Unit Rate` (244 rows) and `Target Quantity` (176).
- **PG Store Readiness:** `Stock Checked At` (42) and `Received At` (28).
- **PG Store Visit:** `Scheduled For`, `Checklist JSON` (86 each). `Updates JSON` / `Nudges JSON` and the latest `Issue …` / `Nudge …` values are mapped; the seed has none.
- **PG Evidence:** `Check Source` (AI or Rules) and `Illustration JSON` (79 each).
- **PG Claim Line:** `Retailer Line Reference`, `Promotion Line Refs`, `Period From`, `Period To` (26 each), `Store Codes` (5).
- **PG Settlement:** `Allocations JSON` (14).
- **PG Dispute:** `Thread JSON` (5) and `Store Codes` (1).
- **PG Agent Run:** `Tokens Total` (24) and `Records Touched JSON` (37).
- **PG AI Output:** `AI State` (7). The next-cycle recommendation rides in its rationale row's `Output JSON` (1).
- **PG Retail Partner:** `Retail Group`. **PG Mechanic:** `Short Name`.

`validation.json → seedFieldsNotWritten` now lists only what the map deliberately leaves out: ids kept in titles or references, and the fields GATE-24 rules UI-only. The one exception is `erpInvoices.principalId`, which is derivable.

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

*Offline estimate from the dry run at `--gap 1500`. The live figure at `--gap 3000` is in "Full run" below.*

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

## Live run: `tooling/kf/seed/seed-live.mjs`

### What the runner does
- **Dry run by default.** With no flag it only checks the preconditions and reads live counts. `--offline` uses no network at all. `--apply` writes.
- **Preconditions:**
  - `validation.json` must be PASS;
  - every payload flow must have a server id in `runs/current/apply-state/id-map.json`;
  - the API user must be a member of every role that acts on a selected process step (per-role GET).
- **Phase A, create,** in payload order: masters, then parents, then children.
  - **Dataform:** the runner reads the flow (`allitems/list`, pages of 200) and adopts rows that already exist by business key. It then batch-creates the rest with `POST /form/2/{acc}/{flow}/batch` (rows `_is_created: true`, 50 per call, sequential) and takes the ids from the echo.
  - **Process item:** created with its StartEvent fields, then the StartEvent is submitted.
  - **Board card:** the list is read by key first, then the card is created.
  - **Dependencies:** a row whose reference target is not seeded yet waits and is reported.
- **Phase B, walk.** Each process item goes to its target step as the API user, who is a member of every role. At each step:
  - `GET …/{item}/{aiid}?_response_type=full` gives `_current_context[]`;
  - the step's Editable fields are written with `POST …/{item}/{aiid}`;
  - the step is submitted with `POST …/{aiid}/submit`.
  At the target the fields are written and the item stops. Board cards move along `BOARD_PATH`.
- **Reject targets:** the step's fields are written, then the item is rejected with `POST …/{item}/{aiid}/reject {"Comment": <the step's decision note>}`. This was verified on a [TEST] item (GATE-26, probe q11). PRM-2026-0168 is the only reject target in the seed.
- **When a walk fails:** an item that cannot reach its target (a refused write, submit or reject, or an unexpected step) is **left where it is and reported**. Nothing is deleted.
- **Phase C, read-back:**
  - **Every flow:** the live count against the ledger, and every ledger id found live.
  - **Field values:** a sample per dataform (`--sample`, default 5) and every process item and card. References are compared by `_id`, numbers to ±0.01, instants by time value, Selects by exact string. That last check catches Selects silently dropped at create (master §3.5).
  - **Hidden sections:** a process item's sections Hidden at its current step are not compared (`hiddenAtStep`).
- **Ledger `seed/live-ledger.json`.** It maps business id → Kissflow item id, plus each process item's activity instance, the steps it has submitted and its walk state.
  - It is saved after every write, so a crash or stop loses nothing.
  - **It is also Phase 6's id map. Never delete it.**
  - A process create or card create is marked `pending` before the call. A re-run looks for a pending item in myitems or on the board list before creating anything. `--retry-pending` is the manual override.
- **Rate limit.** Requests start at least `--gap` ms apart (default 3000). A Cloudflare challenge pauses all traffic for 30 s × the streak. After 4 challenges in a row the run stops with exit 3 and the ledger saved. Writes retry only on 423/429. A 5xx write is never replayed: the flow is re-read and matched by key first.
- **Report** `seed/live-report.json`: per flow (selected, adopted, created, waiting, failed, verify), per process item (target, reached, walk, error) and per card.

### Trial, 2026-09-25 (`--apply` on a small subset; logs in `runs/promotion-governance/logs/seed-trial*.log`)
**Rows created:** 130 created, all read back. 0 Cloudflare challenges.

| Flow | Created | Read back |
|---|---|---|
| PG Principal | 3 | 3/3 live, sample 0 mismatches |
| PG Category | 9 | 9/9, 0 |
| PG Retail Partner | 3 | 3/3, 0 |
| PG Mechanic | 8 | 8/8, 0 |
| PG Seasonal Window | 14 | 14/14, 0 |
| PG Brand | 6 | 6/6, 0 |
| PG SKU | 24 | 24/24, 0 |
| PG Person | 18 | 18/18, 0 |
| PG Store | 28 | 28/28, 0 |
| PG Trade Budget | 6 | 6/6, 0 |
| PG Support Envelope | 7 | 7/7, 0 (includes the Requested row `env-er-2026-017`) |
| PG Promotion | 1 (PRM-2026-0153) | fields 0 mismatches; **not at target** (see Blocker) |
| PG Promotion Line | 1 (PRM-2026-0153-L1, a dataform child of the process item) | 1/1, 0 |
| PG Envelope Request | 1 (ER-2026-004) | **walked to Closed**: Request → Principal Approval (2 fields written) → Activation → Completed; 0 mismatches |

**PRM-2026-0153** (target: Stock Readiness):
- It was created with its Proposal and Plan fields and submitted.
- Both parallel arms, Principal Agreement and Retail Partner Agreement, were written and submitted.
- At Build the update was refused (next section). **The item is left at Build.**

**Re-run check:** an offline run on the same selection finds every row in the ledger (0 writes).

### Blocker: step-level "Mandatory" fields cannot be written over REST
- **The error:** at PG Promotion Build, `POST …/{item}/{aiid}` answered `400 PermissionDeniedToUpdate` for `Authority_Required` and `Required_Authority_Level`. These are the only two fields whose Build Permission is `Mandatory` (GATE-02). In the same call, the Editable `Required_Authority_Label` and `Requested_Spend` were fine, and the whole update was rejected.
- **Other fields in the same state:** `Write_off_Amount` is Mandatory at PG Claim Validation. PG Plan Change's two routing helpers are Mandatory at its request step.
- **Impact on the full run:** 21 of 24 promotions stop at Build (every target past Proposal). All 12 claims stop at Validation. Their dataform children are still created. The Custom UI's Build and Validation writes in Phase 6 would hit the same refusal.
- **Not done:** step permissions were not changed. That is outside this session's authorisation, so no workaround was used (no admin route).
- **Proposed fix, needing the controller's approval:**
  - set those 5 Permission entities to `Editable` (PG Promotion Build ×2, PG Plan Change ×2, PG Claim Validation ×1), with the same edit in the IR;
  - the UI keeps enforcing the value, and always writes 0 when none.
  - After the fix, re-run the same command: blocked walks resume from the item's current step.

### Status after the controller's rulings (2026-09-25)
- **D22 approved (step-Mandatory → Editable) but not applied.** The session's permission system refused the step-permission change, both in the IR and live. The app and the IR still carry Mandatory at Promotion Build, Plan Change Change Request and Claim Validation.
- **The full run has not started.** The permission system refused it too.
- **The re-trial of PRM-2026-0153 waits for D22.** The item is still at Build and resumes from there on the next run.
- **Order once Thomas allows it:** apply D22 (IR + live + C3 + audit) → the full run below. No separate re-trial is needed: the full run resumes PRM-2026-0153 from Build.

### Full run
From the backend worktree, in the background:

```
node tooling/kf/seed/seed-live.mjs --apply --gap 3000 > runs/promotion-governance/logs/seed-full.log 2>&1; echo "exit $?" >> runs/promotion-governance/logs/seed-full.log
```

- **Scope:** the command seeds every payload flow. The 130 trial rows are already in the ledger and are skipped.
- **Expected duration:** about 934 requests (571 writes) in total. That covers every remaining create and walk, plus the read-back (one list read per dataform page, one GET per process item and card). At `--gap 3000` that is about **47–50 minutes**, plus 30 s per Cloudflare pause. Today's runs hit 0 challenges in about 340 requests at that gap.
- **Before the Blocker is fixed:** fewer requests, because walks stop at Build and Validation.
- **Dry run first (read-only, a few minutes):** `node tooling/kf/seed/seed-live.mjs`
- **Resume:** re-run the same command.
  - The ledger skips done rows.
  - Adopts rows that exist live but are not in the ledger.
  - Resumes each walk from the item's current step.
  - Exit 3 means Cloudflare stopped the run: wait about 15 minutes and re-run.
  - Exit 1 means a flow failed or a walk blocked: read `seed/live-report.json`, fix the cause, and re-run.
- **Partial runs:**
  - `--only "PG Claim,PG Claim Line"` or `--only 24,27` selects flows;
  - `--ids "PG Promotion:PRM-2026-0142"` restricts one flow to named rows;
  - `--phase walk` or `--phase verify` runs one phase alone.
- **Never delete** `seed/live-ledger.json`. A bad seeded record is corrected in place or rejected through its workflow, never deleted.

### Rebase T1.5: configuration rows (2026-10-05)
- **Map:** `mapping.mjs` carries the 15 configuration collections onto the 13 T1.1 flows plus PG Authority Matrix (approval rules, rows with a Preset) and PG Policy (policy keys), and the T1.1 fields on PG Principal, PG Brand, PG SKU, PG Retail Partner (Customer Account fields) and PG Person. It is the app writer's map (`app/src/services/kissflow/forward.ts`) field for field; `V.config` is the app's `CONFIG_LABELS` (checked by `tooling/kf/seed/seed-config.test.mjs`). `npm run kf:check -- --replay` reads the payloads back through the app's inverse map: every configuration collection and the four rebased masters come back identical.
- **Run:** `seed-live.mjs --apply --only <the 13 new flows + PG Principal, PG Brand, PG SKU, PG Retail Partner, PG Person, PG Authority Matrix, PG Policy> --update --overwrite "PG Principal.Claim_Pack_Cadence" --sample 100`. `--update` fills the payload fields that are blank on rows that already exist; a differing live value is left and reported unless `--overwrite` names it. Log: `runs/promotion-governance/logs/rebase-t15-seed-run1.log`; report: `seed/live-report-rebase-t15.json`.
- **Result:** 234 rows created (31 policy keys, 27 approval rules, 7 people, 1 legal entity, 3 sales units, 15 activity types, 21 directory rows, 1 delegation, 22 notification rules, 63 stage codes, 4 tax classes, 3 GL accounts, 26 posting rules, 2 margins, 8 dispute routes), 30 existing rows filled (3 principals, 6 brands, 3 customer accounts, 18 people), every row read back (76 requests at 3 s, no 429). One value left on purpose: the Claim Intake agent's `agent.claim_intake.minExtractionConfidence` row reads 0.9 live (changed in the app) against 0.85 in the seed.
- **Scope note (wider than plan T1.5's "only the new flows"; intended, D38):** the run also wrote to existing live rows. 30 existing master rows had their blank T1.1 fields filled (3 principals, 6 brands, 3 customer accounts, 18 people; no populated value changed), and one populated value was overwritten on purpose: `pr-halden`'s `Claim_Pack_Cadence` went from Per Promotion to Both, matching the seed world. Nothing was deleted and no process item was touched.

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
- **Resolved by the gap check (GATE-16 to GATE-23):** the small IR additions listed here before, which covered Promotion Line target and rate, Claim Line references, the ER reference and the evidence illustration. Dispute threads now go to `Thread JSON`, not to card notes.
- **Open:**
  - the Mandatory blocker above;
  - simulated ERP stock (GATE-25, open question 11);
  - whether a board card needs the starter `Summary` (the runner retries once with `Summary` on a 4xx that names it; the card create shape is untested on PG Dispute).
