# Phase 2C — Domain Engines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Promotion Governance its pure rules layer: every number on screen and every agent decision (envelope position, authority route, claim calculation, match confidence, evidence gate, anomalies, forecast, uplift review, funds risk, bounce check, rules verdict, geofence, cockpit metrics, claim pack figures and the agent policies) is computed by tested TypeScript in `app/src/domain/engines/`, and a story test proves the engines reproduce the storyline numbers from the 2B seed world.

**Architecture:** Small focused modules under `src/domain/engines/` export pure functions over plain inputs or `Pick<World, …>` slices of the 2B domain types, with an explicit `asOf` wherever time matters (never a clock). World-level engines build on the input-level ones (claim calc and evidence gate → matching → cockpit, claim pack, agents; uplift → forecast → Budget Guardian candidates). Agent policies return decisions with reasons, `policyApplied` and `escalatedTo` shaped for the Agent Run record; the 2F runtime executes them. `index.ts` is the one import point for 2D, 2E and 2F; a purity test enforces spec §3.

**Tech Stack:** TypeScript 7 (strict) · Vitest 2.1 (node environment) · no new dependencies.

**Spec:** `docs/superpowers/specs/2026-09-24-promotion-governance-design.md` (binding; §3 module rules: `domain/` is pure, no I/O, every number on screen and every agent decision comes from here). Scope: row 2C of `docs/superpowers/plans/2026-09-24-phase-2-roadmap.md`. What code computes vs what AI explains: `product/AI-CATALOGUE.md` (F1–F4, F6, F8, F10; agents G1–G3, G6–G8). Rules: `product/BRD.md` §6 (BR1–BR14) and BR15–BR18 in `runs/promotion-governance/app-spec.json#domain.business_rules`. Story numbers: `product/STORYLINE.md`. **Data contract:** plan 2B, `docs/superpowers/plans/2026-09-25-phase-2b-data-foundation.md` (Task 3 types, Tasks 4–8 seed, Task 10–11 services) — this plan uses its module paths and field names exactly.

## Global Constraints

- Project root: `/Users/thomas/Documents/Kissflow Projects/POC/Promotion Management`. The app lives in `app/`; **run every command from `app/`**. Git branch `phase-2-ui`. HEAD when this plan was written: `80d6543` (plan 2B being executed: Tasks 1–7 committed, including the controller's `COLLECTION_KEYS` fix `7136e69`). Reconciled with the 2B seed at `5a99472` (2B Task 8b, DECISIONS D18: sell-out behind every fully accepted price-off line, two scorecard dates, the Settler's stored confidence, the Budget Guardian's `maxLineCutShare`) and its fix round `cee6cc2` (Dunefresh never sells more per store than Palmgate). Re-verified against 2B's final-review fix pass at `9042a61`. **2C starts only after plan 2B's Task 12 is committed** (Task 1 Step 1 checks this).
- Dev server: `http://127.0.0.1:5192`, `strictPort: true` (not needed by this plan: no UI work).
- Kissflow build conventions (master.md §6.12) stay as they are: Vite `base: ""`, `resolve.dedupe`, `dist/manifest.json`, zip < 5 MB.
- Money is AED as a plain `number`; it is formatted only by `formatAed` (`lib/format.ts`) in the UI. Engine reason strings format numbers with `n()` from `src/domain/engines/common.ts` (thousands separators, no currency symbol logic).
- Copy (reason strings): sentence case, plain and specific; never "successfully", "seamless", "unlock", "please". Reason strings never contain absolute dates (the world is re-dated by `shiftWorld`).
- Fictional names only (DECISIONS.md D13). No client or shape-reference names (DECISIONS.md D1) anywhere in `app/`, including tests.
- Every commit uses exactly this form (the trailer is the only attribution line; no other Co-Authored-By):
  `git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
- Unit tests: Vitest, `environment: "node"`, files `src/**/*.test.{ts,tsx}` (2B Task 1 widened the include). No DOM in unit tests. Import alias `@/` → `app/src`.
- **Module rules (spec §3):** `src/domain/engines/` is pure: no `window`, `localStorage`, `fetch`, `Date.now()`, `new Date()` without an argument, or `Math.random()`; it never imports `services/`, `seed/`, `demo/`, `shell/`, `app/`, `ui/` or React. Engines import only `@/domain/types`, `@/lib/time` (pure) and each other; 2B's `src/domain/imports.test.ts` fails on any other import from `src/domain/`. **Tests** may import `@/seed/world` (`buildSeedWorld()`, a fresh deep copy each call; mutate the copy freely). Task 11's `purity.test.ts` enforces this.
- **Time:** every "now" is an `asOf` argument in canonical Dubai form `YYYY-MM-DDTHH:mm:ss+04:00` (the demo clock's `nowIso()`); canonical strings compare chronologically, so engines compare them as strings. Window and period ends are the last day, inclusive, stored as 00:00 of that day.
- **Conventions shared with the 2B seed (binding):** committed = `COMMITTING_STATUSES` (approved + pending + closed); a sell-out week counts toward a window when its `weekStart` falls inside it (inclusive days); the authority matrix applies the most demanding matching row.
- **Stored facts only:** engines derive and never write. Envelope %, confidence, uplift, baseline, ROI, variance and shortfall are computed here and never stored (2B rule). Stored agent decisions (AgentRun records) are not re-derived.
- Every weight, threshold and model constant is a named export with its value visible in code (`CONFIDENCE_WEIGHTS`, `FUNDS_RISK_WEIGHTS`, `PRICE_OFF_ELASTICITY`, `FORECAST_RANGE`, …). Money results round to 2 decimals, shares to 4 (`round()` in `common.ts`).
- Do not modify any file created by plan 2A or 2B. This plan only creates files under `src/domain/engines/`.

## What 2C consumes from 2B (exact paths and names)

| From | Names used |
|---|---|
| `@/domain/types` (2B Task 3) | `World`, `Id`, `Promotion` (`status`, `stage`, `plannedSpend`, `requestedSpend`, `mechanicIds`, `storeIds`, `partnerId`, `principalId`, `envelopeId`, `start`, `end`, `approvals`, `createdAt`, `partnerCommitment`, `proposalAgreedAt`, `objective`, `successMetric`, `brandId`), `PromotionLine` (`mechanicId`, `skuId`, `storeId`, `plannedQty`, `unitRate`, `plannedSpend`, `targetQty`), `SupportEnvelope` (`cap`), `COMMITTING_STATUSES`, `ClaimLine` (`claimedQty`, `claimedAmount`, `acceptedAmount`, `disputedAmount`, `recoveredAmount`, `writtenOffAmount`, `promotionLineIds`, `retailerRef`, `periodStart`, `periodEnd`, `storeIds`), `Claim` (`receivedAt`, `status`, `intakeConfidence`, `documentTotal`, `sourceDocumentName`), `Evidence` (`verdicts`, `override`, `geofence`, `source`, `capturedAt`, `lat`, `lng`), `EvidenceCheck`, `StoreVisit`, `StoreReadiness`, `Settlement` (`allocations`, `status`), `Dispute` (`claimLineId`, `amount`, `raisedAt`), `Scorecard` (`status`, `finalisedAt`), `ClaimPack`, `Mechanic.claimRule` (`formula`, `tolerancePct`, `evidence`, `qtyUnit`), `ClaimFormula`, `ClaimCalcRule`, `AuthorityRule`, `ApprovalStep`, `PartnerTier`, `Policy` (`evidenceCoverageThreshold`, `envelopeWarnPct`, `envelopeHoldPct`, `geofenceRadiusM`), `AgentPolicy` (`enabled`, `values`) |
| `@/lib/time` (2B Task 4) | `DAY_MS`, `addDays(iso, days)`, `dubaiDayIndex(ms)` |
| `@/domain/types` (moved there by 2B's final-review fix pass; `@/ui/signature/geometry` re-exports them for the UI) | `CheckState` (`"pass" \| "warn" \| "fail"`), `EnvelopeTone` (`"normal" \| "attention" \| "critical"`) |
| `@/seed/world` (2B Task 8, tests only) | `buildSeedWorld(): World` — the unshifted seed around `DEMO_DESIGN_NOW = "2026-09-24T09:00:00+04:00"` |

**The approval seam.** 2B's `promotions.approveFunds(id, { byPersonId, note, next: "authority" | "none" })` takes `next` "from the 2C authority engine". 2C produces it as `authorityForPromotion(promotion, world).next`. The same decision carries the Kissflow routing helpers of blueprint v1 (branch `phase-3-backend`, WF-02): `authorityRequired` (the Number 0/1 that `Authority_Required = 1` reads; never blank) and `requiredLevel` (`Required_Authority_Level`). Likewise `claimPacks.submit(id, { amount })` takes `claimPackFigures(world, id).amount`.

## Story numbers → engine → test

Every value below was computed by running this plan's code over 2B's seed code (see "Plan self-review"). "Story" is what STORYLINE.md says; "Engines compute" is what the tests assert.

| Act / thread | Story | Engines compute (asserted) | Engine | Test |
|---|---|---|---|---|
| Act 2 | Claim Intake read DN-PG-2291 into 5 lines, AED 468,200 | intake policy: create alone (0.94 ≥ 0.85, promotion identified, totals agree) | `claimIntakeDecision` | story, claimIntake |
| Act 2 | 3 price-off lines settle straight through, AED 277,400 (confidence ≥ threshold) | confidence 1.00 each; Settler settles 99,400 + 78,000 + 100,000 = 277,400 | `matchClaim`, `settleOrEscalate` | story, matching, settler |
| Act 2 | Display: 11 of 14 verified; gate blocks 3 stores, AED 36,000 | verified 11; blocked Silicon Oasis, Motor City, Al Qusais; held 36,000; calculated 132,000; confidence 0.65 | `evidenceGate`, `calculateClaim` | story, evidenceGate, matching |
| Act 2 | Duplicate of an August deduction, AED 22,800 | L5 duplicates DN-PG-2244-L1; anomaly 22,800; Exception Worker escalates | `findDuplicateOf`, `exceptionRecheck` | story, anomalies |
| Act 2 | exception queue | L4 36,000 and L5 22,800 at risk = 58,800 | `exceptionQueue` | story, cockpit |
| Act 1 | Settler settled 9 lines, AED 486K overnight | the policy settles all 9 overnight lines, confidence 1.00 each: 277,400 + 48,300 + 30,600 + 28,000 + 26,400 + 34,500 + 40,800 = 486,000; every seeded Settler run stores the lowest confidence it settled on (1.00) | `settleOrEscalate`, `matchClaim` | story |
| Act 1 | four pilot metrics (gallery samples 6.2 d · 94% · — · 81%) | claim cycle **4.2 d** · spend with evidence **96.93%** · caught before payment **AED 19,600** · reviewed before next **75%** (3 of 4; Summer Bars Sampling's review is still a draft) | `pilotMetrics` | story, cockpit |
| Act 1 | copilot: Palmgate over-claimed most | Palmgate AED 69,000 · Souqline 6,000 · Dunefresh 3,400 | `overClaimsByPartner` | story, cockpit |
| Act 3 | 58,800 disputed, 46,800 recovered, 12,000 accepted; cockpit moves | caught 19,600 → 78,400; recovered 8,000 → 54,800; DN-PG-2291 leaves the open-claims list | `caughtBeforePayment`, `claimCycle` | story |
| Act 4 | claim pack, 100% of spend with evidence | CP-2026-014 live AED 300,200 now; 444,200 after Act 3 (the figure 2B's services test submits), coverage 1.0 | `claimPackFigures` | story, claimPack |
| Act 5 | baselined uplift net of 1L cannibalisation and a dip; display beat price-off | +33.94% gross over 32,477.47 cases; cannibalised 2,551.27 (Orange 1L, Mango 1L); dip 860.30; net 7,610.96; display 21.35 vs price-off 15.97 incremental cases per AED 1,000 | `upliftReview` | story, uplift |
| Act 6 | plan takes Halden FY27 H1 to 97% | 1,720,000 → 2,330,000 of 2,400,000 = 97.08%, tone attention | `envelopeWithPlan` | story, envelope |
| Act 6 | Budget Guardian warns, proposes moving 40K from a Dunefresh line | warns (escalates to Commercial Finance); top candidate PRM-2026-0158-L12 (the New Year flyer, 64,000); proposes AED 40,000 (60% of the line, 38,400, is less than the 170,000 back to the warn share; nearest AED 10,000) → 2,290,000 = 95.42% (below 96%) | `budgetGuardian`, `reallocationCandidates`, `reallocationEffect` | story, budgetGuardian |
| Act 6 | bounce predictor flags 2 stores without targets | Al Ain and Ras Al Khaimah (plus the unrecorded agreement and, advisory, Palmgate's slots) | `predictBounce` | story, bounce |
| Act 6 | forecast range with drivers and pre-event P&L | baseline 22,191 cases (same weeks last year); season +14.69%; incremental 8,059–12,526 (point 10,293); ROI −72.41% (Notes F) | `forecastPromotion` | story, forecast |
| Act 7 | 610K above threshold → GM | level 2, General Manager, `authorityRequired` 1, `next` "authority" | `authorityForPromotion` | story, authority |
| Act 7 | "Palmgate requests ran 18% above approved" | 2,513,400 ÷ 2,130,000 = 1.18 → 18%; risk 51/100 medium | `fundsRiskForPromotion` | story, fundsRisk |
| Act 7 | brief recommends "Approve with note" | rules verdict "Approve with note" (97% of the envelope; Palmgate's 18%) once the bounce flags are fixed | `rulesVerdict` | story, rulesVerdict |
| Act 8 | Deadline Shepherd reminds then locks; 2 stores short | list (5 non-responders) → remind at T−1h → lock at 27 Sep 18:00 escalating Dubai Marina (tier A); Al Nahda and Al Ain 180 cases short of ERP stock | `deadlineShepherd`, `readinessPosition` | story, deadlineShepherd |
| Act 9 | "12 of 14 stores verified; 1 price issue; 1 store not yet visited"; geofence confirms the store; Evidence Chaser nudged the missing store | exact sentence for Back to School Hair Care (the seed's in-market promotion); Al Barsha photo inside 150 m; Mirdif nudged 5 days before the window closes | `executionStatus`, `geofenceCheck`, `evidenceChaser` | story, evidenceGate, geofence, evidenceChaser |

## Design decisions (definitions the tests pin down)

1. **Envelope (BR1, BR2).** committed = Σ `plannedSpend` of the envelope's promotions in `COMMITTING_STATUSES`; claimed = Σ (`claimedAmount` − `recoveredAmount`) over lines of live (non-void) claims on those promotions; settled = Σ allocations of non-reversed settlements on those lines; available = cap − committed. A draft or sent-back plan is a *preview* (`previewAmount`). Tone: attention at ≥ `envelopeWarnPct` (0.9), critical above `envelopeHoldPct` (1) — the same rule as 2A's `envelopeSegments` and the Budget Guardian.
2. **Authority (BR3).** Every row whose amount band, mechanics (empty = any) and tiers (empty = any) match; the highest `approverLevel` wins; steps are the union. No matching row fails safe to the General Manager (`fallback: true`). Amount = `plannedSpend`. The engine agrees with every authority approval in the seed's history (tested).
3. **Claim calculation (BR13).** eligible quantity per formula: price-off = min(claimed, cases sold − cases already accepted on earlier overlapping lines); volume rebate = min(claimed, cases invoiced − already claimed − threshold); display = min(claimed, verified stores × planned weeks per store); free goods, listing, flyer, sampling, loyalty = min(claimed, planned quantity). expected = eligible × plan rate (spend-weighted over the matched plan lines). Within tolerance ⇔ claimed − expected ≤ expected × `tolerancePct` (inclusive; under-claims pass).
4. **Evidence gate (BR6).** Photo mechanics: a store is proven by a photo that is checked (not pending), inside the geofence, captured inside the window, with every check passing after overrides. Blocked stores' share (claimed ÷ stores in scope) is held; the line may settle straight through only when nothing is held (`passed`). `meetsThreshold` (coverage ≥ `evidenceCoverageThreshold` 0.9) is the promotion-level test for claim packs. Non-photo mechanics pass when their proof exists (sell-out, ERP invoice, the claim document). State: all proven pass · partly warn · none fail.
5. **Match confidence (F8).** Four checks — plan (approved plan line, inside the window, not a duplicate), evidence (the gate state), ERP (sell-in covers the claimed cases; ≥ 90% warn; non-SKU lines: the partner traded with this brand owner in the period), amount (the calculation within tolerance) — scored pass 1 · warn 0.5 · fail 0 and weighted **plan 0.3 · evidence 0.3 · ERP 0.2 · amount 0.2**, rounded to 2 decimals.
6. **Anomalies (Rules).** duplicate (same partner, retailer reference, SKU, quantity, amount and period as a line on an earlier live claim), off-period, over the plan cap (plan-capped formulas; value = excess × rate), unknown SKU, not in plan.
7. **Uplift review (F10).** Baseline = the SKU's mean over the 8 weeks before the window × a seasonal index from control SKUs (same parent category, other brands, not promoted at the partner around the window); cannibalisation = shortfall of the promoted brand's other SKUs vs their seasonal baseline; dip = shortfall in the 2 weeks after vs the control-adjusted baseline; net = gross − cannibalisation − dip. Attribution: price-off is credited with baseline × `PRICE_OFF_ELASTICITY` (1.2) × discount ÷ list price per SKU (capped by that SKU's lift); other mechanics share the rest by spend; with no other mechanic price-off takes all. ROI = (net incremental cases × weighted margin per case (list price − unit cost) − planned spend) ÷ planned spend. Negative ROI is expected and is shown on a diverging axis; the mechanic comparison headline is "incremental cases per AED 1,000" (`casesPerThousand`).
8. **Forecast (F1).** Baseline = the promoted SKUs' mean weekly sell-out in the same window 364 days earlier (≥ 2 weeks of history), else the clean run-rate (weeks with no promotion on those SKUs at that partner) × window weeks × weather factor (default 1; the caller labels a fallback as a demo value). Incremental per mechanic = spend ÷ 1,000 × learned incremental cases per AED 1,000, learned from reviews of ended promotions: comparable (same brand owner × partner) → principal → portfolio. Range half-widths 20% / 30% / 40%. P&L and ROI on the plan's spend.
9. **Funds risk (F2).** score = 100 × (0.4 · inflation + 0.4 · headroom + 0.2 · disputes) with inflation = (requested ÷ approved − 1) ÷ 0.5, headroom = (utilisation after plan − 0.8) ÷ 0.2, disputes = line-dispute value ÷ claimed ÷ 0.1, each clamped to 0–1; bands low < 34 ≤ medium < 67 ≤ high.
10. **Bounce predictor (F3, Rules).** Blocking: objective, success metric, three-party agreement, lines, stores, display stores without a target, mechanic mismatches. Advisory: the retail partner's commitment, spend outside ¼–2× the median of ≥ 3 decided peers (same brand owner × partner, else partner).
11. **Rules verdict (F4).** Hold: envelope above the hold share, any blocking bounce flag, high funds risk. Note: envelope at or above the warn share, medium funds risk, advisory flags, authority fallback. Otherwise Approve.
12. **Cockpit (BRD §11).** Claim cycle = mean days from receipt to the last line decision (settlement allocation or dispute raised) over claims with nothing undecided and every accepted amount settled. Spend with evidence = claimed value not held by the gate ÷ claimed value. Caught before payment = Σ line-dispute amounts. Reviewed before next (BR11) = of ended promotions whose next cycle (a later proposal for the same partner sharing a mechanic, created after it ended and since approved) exists, the share whose scorecard was final by that approval.
13. **Agents.** Each decision carries `outcome` (done · escalated · skipped), `reasons`, `policyApplied` and `escalatedTo` for the Agent Run record; `enabled: false` always skips (kill switch). Settler: confidence ≥ `minConfidence` AND gate passed AND undecided ≤ `valueLimit` AND plan and amount pass AND no anomaly. Exception Worker: duplicates escalate; alternate keys re-match; widened tolerance (`widenedTolerancePct` 0.03) resolves small over-claims. Budget Guardian: warn at ≥ `warnPct`, hold above `holdPct`; candidates = unspent lines on the envelope's other committing promotions that have not started, at other partners, unproven mechanics first, then lowest measured return, then largest; amount = min(line × `maxLineCutShare` (0.6: never cut more than 60% of a line, so the activity stays executable), what brings the envelope back to the warn share), rounded to the nearest AED 10,000 and never above the line (no proposal when it rounds to 0). Evidence Chaser: stores with no photo — escalate at ≤ `escalateDaysBefore`, re-plan a missed or missing visit, nudge a visit due today or when ≤ `chaseDaysBefore` days remain. Deadline Shepherd: list non-responders while open, remind from T − `reminderHours`, lock at the deadline and escalate a missing tier A store.

## File map (all new, under `app/src/domain/engines/`)

```
common.ts (+test)            T1  sum, round, clamp, pct, inWindow, weekInWindow, daysBetween, periodsOverlap, CHECK_SCORE, n
envelope.ts (+test)          T1  envelopePosition, envelopeWithPlan, envelopeTone, previewAmount, isCommitting, thresholdsFromPolicy
authority.ts (+test)         T1  routeAuthority, authorityForPromotion, ruleMatches
claimCalc.ts (+test)         T2  calculateClaim, planTotals, PLAN_CAPPED_FORMULAS
anomalies.ts (+test)         T2  findDuplicateOf, lineAnomalies, claimAnomalies
geofence.ts (+test)          T3  haversineMetres, geofenceCheck, capturedInWindow
evidenceGate.ts (+test)      T3  effectiveState, isVerified, verifiedStoreIds, evidenceGate, executionStatus
matching.ts (+test)          T4  matchClaimLine, matchClaim, confidenceFrom, CONFIDENCE_WEIGHTS, unitsSold, unitsInvoiced, alreadyClaimedQty
uplift.ts (+test)            T5  upliftReview, PRICE_OFF_ELASTICITY
forecast.ts (+test)          T6  forecastPromotion, learnReturns, pooledReturns, reviewablePromotionIds, FORECAST_RANGE
fundsRisk.ts (+test)         T7  fundsRiskScore, fundsRiskForPromotion, requestHistory, disputeRate, riskBand
bounce.ts (+test)            T7  predictBounce
rulesVerdict.ts (+test)      T7  rulesVerdict
cockpit.ts (+test)           T8  claimCycle, evidenceCoverage, caughtBeforePayment, reviewedBeforeNext, pilotMetrics, exceptionQueue, overClaimsByPartner, valueAtRisk
claimPack.ts (+test)         T8  claimPackFigures
agents/policy.ts             T9  policyValue, SWITCHED_OFF, DecisionBase, AgentOutcome
agents/claimIntake.ts (+test)      T9  claimIntakeDecision (G1)
agents/settler.ts (+test)          T9  settleOrEscalate (G3)
agents/exceptionRecheck.ts (+test) T9  exceptionRecheck, alternatePlanLines (G2)
agents/budgetGuardian.ts (+test)   T10 budgetGuardian, reallocationCandidates, reallocationEffect (G6)
agents/evidenceChaser.ts (+test)   T10 evidenceChaser (G7)
agents/deadlineShepherd.ts (+test) T10 deadlineShepherd, readinessPosition (G8)
index.ts                     T11 the barrel 2D/2E/2F import from
purity.test.ts, story.test.ts T11 spec §3 guard; story reproduction over the 2B seed
```

**Test counts.** Plan 2B ends at **294** unit tests (212 after its Task 12, plus 82 from its final-review fix pass, `9042a61`). After each 2C task the full `npx vitest run` total is: T1 311 · T2 326 · T3 338 · T4 346 · T5 353 · T6 362 · T7 376 · T8 387 · T9 401 · T10 417 · T11 **433** (139 new, all in `src/domain/engines`). Playwright is unchanged (24).

---

### Task 1: Shared helpers, envelope maths and authority routing

**Files:**
- Create: `src/domain/engines/common.ts`, `src/domain/engines/envelope.ts`, `src/domain/engines/authority.ts`
- Test: `src/domain/engines/common.test.ts`, `src/domain/engines/envelope.test.ts`, `src/domain/engines/authority.test.ts`

**Interfaces:**
- Consumes (2B): `World`, `Id`, `Policy`, `Promotion`, `SupportEnvelope`, `AuthorityRule`, `ApprovalStep`, `PartnerTier`, `COMMITTING_STATUSES` (`@/domain/types`); `DAY_MS` (`@/lib/time`); types `CheckState`, `EnvelopeTone` (`@/domain/types`); tests use `buildSeedWorld()` (`@/seed/world`).
- Produces:
  - `common.ts`: `sum(xs: readonly number[]): number`, `round(x: number, dp = 0): number` (half away from zero), `clamp(x, lo, hi)`, `pct(share): number` (whole percent), `inWindow(iso, start, end): boolean` (end day inclusive), `weekInWindow(weekStart, start, end): boolean`, `daysBetween(a, b): number`, `periodsOverlap(aStart, aEnd, bStart, bEnd): boolean`, `CHECK_SCORE: Record<CheckState, number>` (pass 1, warn 0.5, fail 0), `n(x: number): string` ("14,200").
  - `envelope.ts`: `type EnvelopeWorld = Pick<World, "promotions" | "claims" | "claimLines" | "settlements">`; `interface EnvelopePosition { envelopeId; cap; committed; claimed; settled; available; utilisation; preview; committedWithPreview; availableWithPreview; utilisationWithPreview; tone: EnvelopeTone; committingPromotionIds: Id[] }`; `interface EnvelopeThresholds { warnPct; holdPct }`; `DEFAULT_ENVELOPE_THRESHOLDS` (0.9 / 1); `thresholdsFromPolicy(p)`; `envelopeTone(usedShare, t?)`; `isCommitting(p)`; `previewAmount(p)`; `envelopePosition(env, w, opts?: { preview?; thresholds? }): EnvelopePosition`; `envelopeWithPlan(p, envelopes, w, thresholds?): EnvelopePosition`.
  - `authority.ts`: `interface AuthorityInput { amount; mechanicIds; partnerTier }`; `interface AuthorityDecision { requiredLevel: 0 | 1 | 2; steps: ApprovalStep[]; authorityRequired: 0 | 1; next: "authority" | "none"; matchedRuleIds: Id[]; label: string; approverTitle: "Head of Sales" | "General Manager" | null; fallback: boolean }`; `ruleMatches(r, input)`; `routeAuthority(input, rules)`; `authorityForPromotion(p: Pick<Promotion, "plannedSpend" | "mechanicIds" | "partnerId">, w: Pick<World, "retailPartners" | "authorityRules">): AuthorityDecision`.

- [ ] **Step 1: Confirm plan 2B is complete**

Run: `git log --oneline -8 && npx vitest run 2>&1 | tail -4`
Expected: the log contains 2B's last task commit, `feat(app): services provider and query hooks; placeholders and /dev/data show live seed data` (later docs or fix commits are fine, including the final-review fix pass `chore: final-review minors`), and `Tests  294 passed (294)`. If the total differs, stop and report it: this plan's totals and seed values assume plan 2B as written, including its Task 8b (seed reconciliation, `5a99472`, and its fix round `cee6cc2`) and its final-review fix pass (`52dd6c8`…`9042a61`).

- [ ] **Step 2: Write the failing tests**

`src/domain/engines/common.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { CHECK_SCORE, daysBetween, inWindow, n, pct, periodsOverlap, round, sum, weekInWindow } from "./common";

describe("engine helpers", () => {
  it("sums and rounds half away from zero", () => {
    expect(sum([99_400, 78_000, 100_000])).toBe(277_400);
    expect(round(2.345, 2)).toBe(2.35);
    expect(round(-2.345, 2)).toBe(-2.35);
    expect(round(0.97083, 4)).toBe(0.9708);
    expect(pct(0.9708)).toBe(97);
  });
  it("treats a window end as the whole last day", () => {
    const start = "2026-07-01T00:00:00+04:00";
    const end = "2026-08-31T00:00:00+04:00";
    expect(inWindow("2026-08-31T23:59:59+04:00", start, end)).toBe(true);
    expect(inWindow("2026-09-01T00:00:00+04:00", start, end)).toBe(false);
    expect(inWindow("2026-06-30T23:59:59+04:00", start, end)).toBe(false);
  });
  it("counts a sell-out week when its Monday falls inside the window", () => {
    expect(weekInWindow("2026-08-31T00:00:00+04:00", "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(true);
    expect(weekInWindow("2026-06-29T00:00:00+04:00", "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(false);
  });
  it("measures days and overlaps with inclusive ends", () => {
    expect(daysBetween("2026-09-23T22:14:00+04:00", "2026-09-24T02:05:00+04:00")).toBeCloseTo(0.1604, 4);
    expect(periodsOverlap("2026-07-01T00:00:00+04:00", "2026-07-14T00:00:00+04:00", "2026-07-14T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(true);
    expect(periodsOverlap("2026-07-01T00:00:00+04:00", "2026-07-14T00:00:00+04:00", "2026-07-15T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(false);
  });
  it("scores checks and formats plain numbers", () => {
    expect([CHECK_SCORE.pass, CHECK_SCORE.warn, CHECK_SCORE.fail]).toEqual([1, 0.5, 0]);
    expect(n(14_200)).toBe("14,200");
    expect(n(0.125)).toBe("0.13");
  });
});
```

`src/domain/engines/envelope.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { SupportEnvelope, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { envelopePosition, envelopeTone, envelopeWithPlan, isCommitting, previewAmount, thresholdsFromPolicy } from "./envelope";

const envelope = (w: World, id: string): SupportEnvelope => {
  const e = w.supportEnvelopes.find((x) => x.id === id);
  if (e === undefined) throw new Error(id);
  return e;
};

describe("envelopeTone", () => {
  it("is attention from the warn share (inclusive) and critical only above the hold share", () => {
    expect(envelopeTone(0.8999)).toBe("normal");
    expect(envelopeTone(0.9)).toBe("attention");
    expect(envelopeTone(1)).toBe("attention");
    expect(envelopeTone(1.0001)).toBe("critical");
    expect(envelopeTone(0.85, { warnPct: 0.8, holdPct: 0.95 })).toBe("attention");
  });
});

describe("envelopePosition", () => {
  it("commits approved, pending and closed promotions, never drafts, sent-back or rejected ones (BR2)", () => {
    expect(["approved", "pending_funds", "pending_authority", "closed"].map((status) => isCommitting({ status: status as never }))).toEqual([true, true, true, true]);
    expect(["draft", "sent_back", "rejected", "withdrawn"].map((status) => isCommitting({ status: status as never }))).toEqual([false, false, false, false]);
    expect(previewAmount({ status: "draft", plannedSpend: 610_000 })).toBe(610_000);
    expect(previewAmount({ status: "approved", plannedSpend: 420_000 })).toBe(0);
  });
  it("derives Halden FY26 H2 from the seed: committed 1,220,000, claimed 907,100, settled 710,300", () => {
    const w = buildSeedWorld();
    const pos = envelopePosition(envelope(w, "env-hal-fy26h2"), w);
    expect(pos).toMatchObject({ cap: 1_800_000, committed: 1_220_000, claimed: 907_100, settled: 710_300, available: 580_000, preview: 0, tone: "normal" });
    expect(pos.committingPromotionIds).toEqual(["PRM-2026-0131", "PRM-2026-0142", "PRM-2026-0145", "PRM-2026-0147", "PRM-2026-0152"]);
  });
  it("nets conceded amounts out of claimed and ignores void claims and reversed settlements", () => {
    const w = buildSeedWorld();
    const line = w.claimLines.find((l) => l.id === "DN-PG-2291-L5");
    const claim = w.claims.find((c) => c.id === "DF-CLM-0612");
    const stl = w.settlements.find((s) => s.id === "STL-2026-0321");
    if (line === undefined || claim === undefined || stl === undefined) throw new Error("seed");
    line.recoveredAmount = 22_800;
    claim.status = "void";
    stl.status = "reversed";
    const pos = envelopePosition(envelope(w, "env-hal-fy26h2"), w);
    expect(pos.claimed).toBe(907_100 - 22_800 - 48_300);
    expect(pos.settled).toBe(710_300 - 48_300 - 54_400);
  });
  it("previews Ramadan Hydration: Halden FY27 H1 goes from 1,720,000 (72%) to 2,330,000 of 2,400,000 (97%)", () => {
    const w = buildSeedWorld();
    const rh = w.promotions.find((p) => p.id === "PRM-2027-0007");
    if (rh === undefined) throw new Error("seed");
    const pos = envelopeWithPlan(rh, w.supportEnvelopes, w, thresholdsFromPolicy(w.policies[0]));
    expect(pos).toMatchObject({ committed: 1_720_000, preview: 610_000, committedWithPreview: 2_330_000, availableWithPreview: 70_000, tone: "attention" });
    expect(Math.round(pos.utilisation * 100)).toBe(72);
    expect(Math.round(pos.utilisationWithPreview * 100)).toBe(97);
  });
  it("turns critical when a preview takes the envelope over its cap", () => {
    const w = buildSeedWorld();
    const pos = envelopePosition(envelope(w, "env-hal-fy27h1"), w, { preview: 680_001 });
    expect(pos.tone).toBe("critical");
    expect(envelopePosition(envelope(w, "env-hal-fy27h1"), w, { preview: 680_000 }).tone).toBe("attention");
  });
});
```

`src/domain/engines/authority.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { AuthorityRule } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { authorityForPromotion, routeAuthority, ruleMatches } from "./authority";

const w = buildSeedWorld();
const rules: AuthorityRule[] = w.authorityRules;

describe("routeAuthority", () => {
  it("keeps small plans at the funds step only (Number 0 for the Kissflow condition)", () => {
    const d = routeAuthority({ amount: 149_999, mechanicIds: ["mech-price-off"], partnerTier: "key" }, rules);
    expect(d).toMatchObject({ requiredLevel: 0, steps: ["funds"], authorityRequired: 0, next: "none", approverTitle: null, matchedRuleIds: ["auth-1"], fallback: false });
  });
  it("routes AED 150,000–500,000 to the Head of Sales, or the General Manager at a strategic account", () => {
    expect(routeAuthority({ amount: 150_000, mechanicIds: [], partnerTier: "key" }, rules)).toMatchObject({ requiredLevel: 1, next: "authority", authorityRequired: 1, approverTitle: "Head of Sales" });
    expect(routeAuthority({ amount: 500_000, mechanicIds: [], partnerTier: "standard" }, rules).requiredLevel).toBe(1);
    expect(routeAuthority({ amount: 500_000, mechanicIds: [], partnerTier: "strategic" }, rules)).toMatchObject({ requiredLevel: 2, approverTitle: "General Manager", matchedRuleIds: ["auth-3"] });
  });
  it("routes above AED 500,000 to the General Manager at any tier", () => {
    expect(routeAuthority({ amount: 500_001, mechanicIds: [], partnerTier: "standard" }, rules)).toMatchObject({ requiredLevel: 2, matchedRuleIds: ["auth-4"] });
  });
  it("applies the most demanding matching row: a small listing fee still needs the Head of Sales", () => {
    const d = routeAuthority({ amount: 60_000, mechanicIds: ["mech-listing"], partnerTier: "standard" }, rules);
    expect(d).toMatchObject({ requiredLevel: 1, steps: ["funds", "authority"], matchedRuleIds: ["auth-1", "auth-5"], label: "Listing fees and loyalty co-op: at least Head of Sales" });
    expect(ruleMatches(rules[4], { amount: 1, mechanicIds: ["mech-loyalty"], partnerTier: "key" })).toBe(true);
  });
  it("fails safe to the General Manager when no row matches (a gap between bands)", () => {
    expect(routeAuthority({ amount: 149_999.5, mechanicIds: [], partnerTier: "key" }, rules)).toMatchObject({ requiredLevel: 2, next: "authority", fallback: true, matchedRuleIds: [] });
  });
  it("agrees with every authority approval in the seed's history", () => {
    for (const p of w.promotions.filter((x) => x.status === "approved" || x.status === "closed")) {
      const step = p.approvals.find((a) => a.step === "authority");
      const level = step === undefined ? 0 : (w.people.find((x) => x.id === step.byId)?.approverLevel ?? -1);
      expect(authorityForPromotion(p, w).requiredLevel, p.id).toBe(level);
    }
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/domain/engines`
Expected: FAIL — `Failed to resolve import "./common"` (and `"./envelope"`, `"./authority"`).

- [ ] **Step 4: Implement `common.ts`, `envelope.ts` and `authority.ts`**

`src/domain/engines/common.ts`:
```ts
// Small pure helpers shared by the 2C engines. No I/O and no clock: every "now" is passed in.
import type { CheckState } from "@/domain/types";
import { DAY_MS } from "@/lib/time";

export const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** Rounds half away from zero to `dp` decimals (money to 2, shares to 4). */
export function round(x: number, dp = 0): number {
  const f = 10 ** dp;
  return (Math.sign(x) * Math.round(Math.abs(x) * f)) / f;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** A share as a whole percent for copy, e.g. 0.9708 → 97. */
export const pct = (share: number): number => Math.round(share * 100);

/**
 * Window ends are the last day, inclusive, stored as 00:00 of that day (2B convention).
 * An instant is inside when start ≤ t < end + 1 day.
 */
export function inWindow(iso: string, start: string, end: string): boolean {
  const t = Date.parse(iso);
  return t >= Date.parse(start) && t < Date.parse(end) + DAY_MS;
}

/** Sell-out convention (2B): a week counts toward a window when its weekStart falls inside it (inclusive days). */
export const weekInWindow = (weekStart: string, start: string, end: string): boolean => weekStart >= start && weekStart <= end;

/** Fractional days from a to b. */
export const daysBetween = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / DAY_MS;

/** True when [aStart, aEnd] and [bStart, bEnd] share at least one day (inclusive ends). */
export const periodsOverlap = (aStart: string, aEnd: string, bStart: string, bEnd: string): boolean => aStart <= bEnd && bStart <= aEnd;

/** Score of a check in the confidence formula: pass 1, warn 0.5, fail 0. */
export const CHECK_SCORE: Record<CheckState, number> = { pass: 1, warn: 0.5, fail: 0 };

/** "14,200" — thousands separators, no currency (formatAed stays in lib/format for the UI). */
export const n = (x: number): string => x.toLocaleString("en-US", { maximumFractionDigits: 2 });
```

`src/domain/engines/envelope.ts`:
```ts
// Envelope maths (BR1, BR2). Committed, claimed, settled and available are never stored; they are derived here.
import { COMMITTING_STATUSES, type EnvelopeTone, type Id, type Policy, type Promotion, type SupportEnvelope, type World } from "@/domain/types";
import { sum } from "./common";

export type EnvelopeWorld = Pick<World, "promotions" | "claims" | "claimLines" | "settlements">;

export interface EnvelopePosition {
  envelopeId: Id;
  cap: number;
  /** BR2: plannedSpend of approved + pending promotions (COMMITTING_STATUSES, closed ones keep consuming). */
  committed: number;
  /** Claimed by retail partners on those promotions, net of amounts the partner conceded (recovered). Void claims excluded. */
  claimed: number;
  /** Settlement allocations that are not reversed. */
  settled: number;
  /** cap − committed (negative when over-committed). */
  available: number;
  utilisation: number;
  /** A plan being built, not yet committing (0 when none). */
  preview: number;
  committedWithPreview: number;
  availableWithPreview: number;
  utilisationWithPreview: number;
  tone: EnvelopeTone;
  committingPromotionIds: Id[];
}

export interface EnvelopeThresholds {
  /** Policy.envelopeWarnPct: attention from this share (inclusive). */
  warnPct: number;
  /** Policy.envelopeHoldPct: critical above this share (exclusive). */
  holdPct: number;
}

export const DEFAULT_ENVELOPE_THRESHOLDS: EnvelopeThresholds = { warnPct: 0.9, holdPct: 1 };

export const thresholdsFromPolicy = (p: Pick<Policy, "envelopeWarnPct" | "envelopeHoldPct">): EnvelopeThresholds => ({ warnPct: p.envelopeWarnPct, holdPct: p.envelopeHoldPct });

/** Same rule as the EnvelopeBar geometry and the Budget Guardian: attention at ≥ warn, critical above hold. */
export function envelopeTone(usedShare: number, t: EnvelopeThresholds = DEFAULT_ENVELOPE_THRESHOLDS): EnvelopeTone {
  if (usedShare > t.holdPct) return "critical";
  if (usedShare >= t.warnPct) return "attention";
  return "normal";
}

export const isCommitting = (p: Pick<Promotion, "status">): boolean => COMMITTING_STATUSES.includes(p.status);

/** What a promotion would add to its envelope if it were submitted now: 0 when it already commits or can no longer commit. */
export function previewAmount(p: Pick<Promotion, "status" | "plannedSpend">): number {
  return p.status === "draft" || p.status === "sent_back" ? p.plannedSpend : 0;
}

export function envelopePosition(env: SupportEnvelope, w: EnvelopeWorld, opts: { preview?: number; thresholds?: EnvelopeThresholds } = {}): EnvelopePosition {
  const onEnvelope = w.promotions.filter((p) => p.envelopeId === env.id);
  const committing = onEnvelope.filter(isCommitting);
  const promoIds = new Set(onEnvelope.map((p) => p.id));
  const liveClaims = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const lines = w.claimLines.filter((l) => l.promotionId !== null && promoIds.has(l.promotionId) && liveClaims.has(l.claimId));
  const lineIds = new Set(lines.map((l) => l.id));
  const committed = sum(committing.map((p) => p.plannedSpend));
  const claimed = sum(lines.map((l) => l.claimedAmount - l.recoveredAmount));
  const settled = sum(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => lineIds.has(a.lineId)).map((a) => a.amount));
  const preview = Math.max(0, opts.preview ?? 0);
  const withPreview = committed + preview;
  const utilisationWithPreview = env.cap > 0 ? withPreview / env.cap : 0;
  return {
    envelopeId: env.id,
    cap: env.cap,
    committed,
    claimed,
    settled,
    available: env.cap - committed,
    utilisation: env.cap > 0 ? committed / env.cap : 0,
    preview,
    committedWithPreview: withPreview,
    availableWithPreview: env.cap - withPreview,
    utilisationWithPreview,
    tone: envelopeTone(utilisationWithPreview, opts.thresholds),
    committingPromotionIds: committing.map((p) => p.id)
  };
}

/** The position of a promotion's envelope "with this plan" (the builder's live budget bar). */
export function envelopeWithPlan(p: Promotion, envelopes: readonly SupportEnvelope[], w: EnvelopeWorld, thresholds?: EnvelopeThresholds): EnvelopePosition {
  const env = envelopes.find((e) => e.id === p.envelopeId);
  if (env === undefined) throw new Error(`envelope ${p.envelopeId} not found`);
  return envelopePosition(env, w, { preview: previewAmount(p), thresholds });
}
```

`src/domain/engines/authority.ts`:
```ts
// Authority routing (BR3): amount × mechanic × account tier → steps and approver level.
// The most demanding matching row wins (2B seed convention). No matching row fails safe to the General Manager.
import type { ApprovalStep, AuthorityRule, Id, PartnerTier, Promotion, World } from "@/domain/types";

export interface AuthorityInput {
  amount: number;
  mechanicIds: readonly Id[];
  partnerTier: PartnerTier;
}

export interface AuthorityDecision {
  requiredLevel: 0 | 1 | 2;
  steps: ApprovalStep[];
  /** The Number 0/1 the Kissflow condition `Authority_Required = 1` reads (never blank). */
  authorityRequired: 0 | 1;
  /** What `promotions.approveFunds` takes as `next`. */
  next: "authority" | "none";
  matchedRuleIds: Id[];
  label: string;
  approverTitle: "Head of Sales" | "General Manager" | null;
  /** True when no row matched and the safe default applied. */
  fallback: boolean;
}

const TITLE = { 1: "Head of Sales", 2: "General Manager" } as const;

export function ruleMatches(r: AuthorityRule, input: AuthorityInput): boolean {
  const inBand = input.amount >= r.minAmount && (r.maxAmount === null || input.amount <= r.maxAmount);
  const mechanicOk = r.mechanicIds.length === 0 || r.mechanicIds.some((m) => input.mechanicIds.includes(m));
  const tierOk = r.partnerTiers.length === 0 || r.partnerTiers.includes(input.partnerTier);
  return inBand && mechanicOk && tierOk;
}

export function routeAuthority(input: AuthorityInput, rules: readonly AuthorityRule[]): AuthorityDecision {
  const matched = rules.filter((r) => ruleMatches(r, input));
  if (matched.length === 0) {
    return { requiredLevel: 2, steps: ["funds", "authority"], authorityRequired: 1, next: "authority", matchedRuleIds: [], label: "No authority rule matched: General Manager", approverTitle: TITLE[2], fallback: true };
  }
  const strictest = matched.reduce((a, b) => (b.approverLevel > a.approverLevel ? b : a));
  const steps: ApprovalStep[] = matched.some((r) => r.steps.includes("authority")) || strictest.approverLevel > 0 ? ["funds", "authority"] : ["funds"];
  const level = strictest.approverLevel;
  const required = steps.includes("authority");
  return {
    requiredLevel: level,
    steps,
    authorityRequired: required ? 1 : 0,
    next: required ? "authority" : "none",
    matchedRuleIds: matched.map((r) => r.id),
    label: strictest.label,
    approverTitle: level === 0 ? null : TITLE[level],
    fallback: false
  };
}

export function authorityForPromotion(p: Pick<Promotion, "plannedSpend" | "mechanicIds" | "partnerId">, w: Pick<World, "retailPartners" | "authorityRules">): AuthorityDecision {
  const partner = w.retailPartners.find((r) => r.id === p.partnerId);
  if (partner === undefined) throw new Error(`retail partner ${p.partnerId} not found`);
  return routeAuthority({ amount: p.plannedSpend, mechanicIds: p.mechanicIds, partnerTier: partner.tier }, w.authorityRules);
}
```

- [ ] **Step 5: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 17 passed in `src/domain/engines` (common 5, envelope 6, authority 6); 311 in total; typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/domain/engines/common.ts src/domain/engines/common.test.ts src/domain/engines/envelope.ts src/domain/engines/envelope.test.ts src/domain/engines/authority.ts src/domain/engines/authority.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): envelope maths and authority routing engines" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Claim calculation per mechanic and deduction anomaly rules

**Files:**
- Create: `src/domain/engines/claimCalc.ts`, `src/domain/engines/anomalies.ts`
- Test: `src/domain/engines/claimCalc.test.ts`, `src/domain/engines/anomalies.test.ts`

**Interfaces:**
- Consumes: `n`, `round`, `sum` (Task 1 `./common`); `ClaimFormula`, `PromotionLine`, `ClaimLine`, `Id`, `World` (`@/domain/types`); type `CheckState`.
- Produces:
  - `claimCalc.ts`: `interface ClaimCalcInput { formula: ClaimFormula; tolerancePct; claimedQty; claimedAmount; unitRate; plannedQty; provenQty: number | null; planStores?; threshold?; alreadyClaimedQty? }`; `interface ClaimCalcResult { formula; eligibleQty; expectedAmount; variance; variancePct: number | null; toleranceAmount; withinTolerance; state: CheckState; working: string }`; `PLAN_CAPPED_FORMULAS: ReadonlySet<ClaimFormula>`; `planTotals(lines): { plannedQty; plannedSpend; unitRate; planStores }`; `calculateClaim(i): ClaimCalcResult`.
  - `anomalies.ts`: `type AnomalyKind = "duplicate" | "off_period" | "over_cap" | "unknown_sku" | "not_in_plan"`; `interface Anomaly { kind; claimLineId; relatedLineId: Id | null; amount; message }`; `type AnomalyWorld = Pick<World, "claims" | "claimLines" | "promotions" | "promotionLines" | "mechanics" | "skus">`; `findDuplicateOf(w: Pick<World, "claims" | "claimLines">, line): ClaimLine | null`; `lineAnomalies(w, lineId): Anomaly[]`; `claimAnomalies(w, claimId): Anomaly[]` (lines in `lineNo` order).

- [ ] **Step 1: Write the failing tests**

`src/domain/engines/claimCalc.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { calculateClaim, planTotals, type ClaimCalcInput } from "./claimCalc";

const base: Omit<ClaimCalcInput, "formula"> = { tolerancePct: 0.02, claimedQty: 0, claimedAmount: 0, unitRate: 0, plannedQty: 0, provenQty: null };

describe("calculateClaim", () => {
  it("price-off: cases sold × discount, above plan when sell-out supports it (DN-PG-2291-L1)", () => {
    const r = calculateClaim({ ...base, formula: "units_x_unit_rate", claimedQty: 14_200, claimedAmount: 99_400, unitRate: 7, plannedQty: 12_000, provenQty: 14_200 });
    expect(r).toMatchObject({ eligibleQty: 14_200, expectedAmount: 99_400, variance: 0, withinTolerance: true, state: "pass", working: "14,200 cases sold × AED 7" });
  });
  it("price-off: nets out cases already claimed, so a repeat earns nothing (DN-PG-2291-L5)", () => {
    const r = calculateClaim({ ...base, formula: "units_x_unit_rate", claimedQty: 3_800, claimedAmount: 22_800, unitRate: 6, plannedQty: 14_000, provenQty: 3_800, alreadyClaimedQty: 3_800 });
    expect(r).toMatchObject({ eligibleQty: 0, expectedAmount: 0, variance: 22_800, variancePct: null, state: "fail", working: "0 cases (3,800 sold − 3,800 already claimed) × AED 6" });
  });
  it("applies the tolerance as a boundary: 2% over passes, a dirham more fails", () => {
    const at = (claimedAmount: number) => calculateClaim({ ...base, formula: "units_x_unit_rate", claimedQty: 10_000, claimedAmount, unitRate: 10, plannedQty: 10_000, provenQty: 10_000 });
    expect(at(102_000)).toMatchObject({ toleranceAmount: 2_000, variance: 2_000, withinTolerance: true });
    expect(at(102_001).withinTolerance).toBe(false);
    expect(at(90_000)).toMatchObject({ variance: -10_000, state: "pass" });
  });
  it("free goods: free cases × unit cost, capped at the plan (SQ-DN-3290-L1)", () => {
    const r = calculateClaim({ ...base, formula: "free_units_x_unit_cost", claimedQty: 2_400, claimedAmount: 96_000, unitRate: 40, plannedQty: 2_250 });
    expect(r).toMatchObject({ eligibleQty: 2_250, expectedAmount: 90_000, variance: 6_000, variancePct: 0.0667, state: "fail", working: "2,250 free cases × AED 40 unit cost" });
  });
  it("volume rebate: invoiced cases above the threshold × rate", () => {
    const r = calculateClaim({ ...base, formula: "units_above_threshold_x_rate", claimedQty: 7_000, claimedAmount: 28_000, unitRate: 4, plannedQty: 7_500, provenQty: 9_650 });
    expect(r).toMatchObject({ eligibleQty: 7_000, expectedAmount: 28_000, state: "pass" });
    const t = calculateClaim({ ...base, formula: "units_above_threshold_x_rate", claimedQty: 7_000, claimedAmount: 28_000, unitRate: 4, plannedQty: 7_500, provenQty: 9_650, threshold: 5_000 });
    expect(t).toMatchObject({ eligibleQty: 4_650, expectedAmount: 18_600, state: "fail", working: "4,650 cases invoiced above the threshold × AED 4" });
  });
  it("display: fee × verified stores × weeks, zero tolerance (DN-PG-2291-L4)", () => {
    const r = calculateClaim({ ...base, formula: "fee_x_store_weeks", tolerancePct: 0, claimedQty: 112, claimedAmount: 168_000, unitRate: 1_500, plannedQty: 112, provenQty: 11, planStores: 14 });
    expect(r).toMatchObject({ eligibleQty: 88, expectedAmount: 132_000, variance: 36_000, state: "fail", working: "11 verified stores × 8 weeks × AED 1,500" });
  });
  it("listing, flyer and sampling are capped at the planned quantity", () => {
    expect(calculateClaim({ ...base, formula: "fee_x_sku_stores", tolerancePct: 0, claimedQty: 6, claimedAmount: 36_000, unitRate: 6_000, plannedQty: 5 })).toMatchObject({ expectedAmount: 30_000, state: "fail", working: "5 SKU-stores × AED 6,000" });
    expect(calculateClaim({ ...base, formula: "fixed_fee", tolerancePct: 0, claimedQty: 1, claimedAmount: 8_000, unitRate: 8_000, plannedQty: 1 })).toMatchObject({ expectedAmount: 8_000, state: "pass", working: "1 insertion × AED 8,000" });
    expect(calculateClaim({ ...base, formula: "sessions_x_cost", tolerancePct: 0.05, claimedQty: 30, claimedAmount: 33_000, unitRate: 1_100, plannedQty: 28 })).toMatchObject({ expectedAmount: 30_800, variance: 2_200, state: "fail", working: "28 sessions × AED 1,100" });
  });
  it("loyalty co-op: member spend × co-op rate, capped at the planned spend (DF-CLM-0590-L2)", () => {
    const r = calculateClaim({ ...base, formula: "spend_x_coop_rate", tolerancePct: 0.03, claimedQty: 267_200, claimedAmount: 33_400, unitRate: 0.125, plannedQty: 240_000 });
    expect(r).toMatchObject({ eligibleQty: 240_000, expectedAmount: 30_000, variance: 3_400, state: "fail", working: "AED 240,000 member spend × 12.5% co-op" });
  });
});

describe("planTotals", () => {
  it("gives the spend-weighted rate and the stores the lines cover", () => {
    const lines = Array.from({ length: 14 }, (_, i) => ({ plannedQty: 8, plannedSpend: 12_000, storeId: `s${i}` }));
    expect(planTotals(lines)).toEqual({ plannedQty: 112, plannedSpend: 168_000, unitRate: 1_500, planStores: 14 });
    expect(planTotals([])).toEqual({ plannedQty: 0, plannedSpend: 0, unitRate: 0, planStores: 0 });
  });
});
```

`src/domain/engines/anomalies.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { claimAnomalies, findDuplicateOf, lineAnomalies } from "./anomalies";

describe("anomaly rules on the seed", () => {
  const w = buildSeedWorld();
  const line = (id: string) => {
    const l = w.claimLines.find((x) => x.id === id);
    if (l === undefined) throw new Error(id);
    return l;
  };

  it("finds the duplicate on DN-PG-2291: line 5 repeats DN-PG-2244-L1 (AED 22,800)", () => {
    expect(findDuplicateOf(w, line("DN-PG-2291-L5"))?.id).toBe("DN-PG-2244-L1");
    expect(findDuplicateOf(w, line("DN-PG-2244-L1"))).toBeNull();
    expect(claimAnomalies(w, "DN-PG-2291")).toEqual([
      { kind: "duplicate", claimLineId: "DN-PG-2291-L5", relatedLineId: "DN-PG-2244-L1", amount: 22_800, message: "Repeats DN-PG-2244-L1 (PG-PO-7731): the same SKU, quantity 3,800 and AED 22,800 were already claimed on DN-PG-2244." }
    ]);
  });
  it("flags claims above a plan-capped quantity, with the excess as the value at risk", () => {
    expect(lineAnomalies(w, "DN-PG-2263-L1")).toEqual([{ kind: "over_cap", claimLineId: "DN-PG-2263-L1", relatedLineId: null, amount: 2_200, message: "30 sessions claimed; the plan covers 28." }]);
    expect(lineAnomalies(w, "SQ-DN-3290-L1").map((a) => [a.kind, a.amount])).toEqual([["over_cap", 6_000]]);
    expect(lineAnomalies(w, "DF-CLM-0590-L2").map((a) => [a.kind, a.amount])).toEqual([["over_cap", 3_400]]);
  });
  it("finds nothing else across the 26 seed lines", () => {
    const all = w.claimLines.flatMap((l) => lineAnomalies(w, l.id)).map((a) => a.claimLineId);
    expect(all).toEqual(["DF-CLM-0590-L2", "DN-PG-2263-L1", "SQ-DN-3290-L1", "DN-PG-2291-L5"]);
  });
});

describe("anomaly rules on edited lines", () => {
  it("flags a claim period outside the promotion window", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DF-CLM-0612-L1");
    if (l === undefined) throw new Error("seed");
    l.periodEnd = "2026-09-20T00:00:00+04:00";
    expect(lineAnomalies(w, l.id).map((a) => a.kind)).toEqual(["off_period"]);
  });
  it("flags an unknown SKU and a line with no plan line", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DF-CLM-0613-L1");
    if (l === undefined) throw new Error("seed");
    l.skuId = "sku-missing";
    expect(lineAnomalies(w, l.id).map((a) => [a.kind, a.message])).toEqual([["unknown_sku", "SKU sku-missing is not in the catalogue."]]);
    l.skuId = "sku-hc-mg1";
    l.promotionLineIds = [];
    expect(lineAnomalies(w, l.id).map((a) => a.kind)).toEqual(["not_in_plan", "unknown_sku"]);
  });
  it("ignores a repeat whose earlier claim was voided", () => {
    const w = buildSeedWorld();
    const c = w.claims.find((x) => x.id === "DN-PG-2244");
    if (c === undefined) throw new Error("seed");
    c.status = "void";
    expect(claimAnomalies(w, "DN-PG-2291")).toEqual([]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/engines/claimCalc.test.ts src/domain/engines/anomalies.test.ts`
Expected: FAIL — `Failed to resolve import "./claimCalc"` (and `"./anomalies"`).

- [ ] **Step 3: Implement `claimCalc.ts` and `anomalies.ts`**

Arithmetic to check while typing: display 11 stores × (112 ÷ 14 = 8 weeks) × 1,500 = 132,000; free goods min(2,400, 2,250) × 40 = 90,000; sessions min(30, 28) × 1,100 = 30,800; loyalty min(267,200, 240,000) × 0.125 = 30,000; over-cap values 2 × 1,100 = 2,200, 150 × 40 = 6,000, 27,200 × 0.125 = 3,400.

`src/domain/engines/claimCalc.ts`:
```ts
// Claim calculation per mechanic with tolerance (BR13). One formula per ClaimFormula; the proof decides the quantity.
import type { CheckState, ClaimFormula, PromotionLine } from "@/domain/types";
import { n, round, sum } from "./common";

export interface ClaimCalcInput {
  formula: ClaimFormula;
  /** The mechanic's claimRule.tolerancePct, e.g. 0.02. */
  tolerancePct: number;
  claimedQty: number;
  claimedAmount: number;
  /** AED per qty unit agreed on the matched plan lines (spend-weighted, see planTotals). */
  unitRate: number;
  /** Σ plannedQty of the matched plan lines, in the mechanic's qtyUnit. */
  plannedQty: number;
  /**
   * What the proof supports: cases sold (price-off), cases invoiced (volume rebate), verified stores (display).
   * null = no proof. The plan-capped formulas ignore it.
   */
  provenQty: number | null;
  /** Display: stores the matched plan lines cover; store-weeks per store = plannedQty / planStores. */
  planStores?: number;
  /** Volume rebate: cases below this threshold earn nothing. The seed's plan quantities are already the eligible cases, so 0. */
  threshold?: number;
  /** Price-off and volume rebate: cases of the same SKU already accepted on earlier, overlapping lines. */
  alreadyClaimedQty?: number;
}

export interface ClaimCalcResult {
  formula: ClaimFormula;
  /** The quantity that earns money under the formula, never more than claimed. */
  eligibleQty: number;
  expectedAmount: number;
  /** claimedAmount − expectedAmount (positive = over-claimed). */
  variance: number;
  /** variance / expectedAmount; null when nothing is expected. */
  variancePct: number | null;
  toleranceAmount: number;
  withinTolerance: boolean;
  state: CheckState;
  /** Plain working for the match row, e.g. "11 verified stores × 8 weeks × AED 1,500". */
  working: string;
}

/** Formulas whose eligible quantity is capped by the plan rather than by sell-out, invoices or photos. */
export const PLAN_CAPPED_FORMULAS: ReadonlySet<ClaimFormula> = new Set<ClaimFormula>(["free_units_x_unit_cost", "fee_x_sku_stores", "fixed_fee", "sessions_x_cost", "spend_x_coop_rate"]);

export function planTotals(lines: readonly Pick<PromotionLine, "plannedQty" | "plannedSpend" | "storeId">[]): { plannedQty: number; plannedSpend: number; unitRate: number; planStores: number } {
  const plannedQty = sum(lines.map((l) => l.plannedQty));
  const plannedSpend = sum(lines.map((l) => l.plannedSpend));
  const planStores = new Set(lines.filter((l) => l.storeId !== null).map((l) => l.storeId)).size;
  return { plannedQty, plannedSpend, unitRate: plannedQty > 0 ? plannedSpend / plannedQty : 0, planStores };
}

/** "1 session" / "28 sessions". */
const count = (q: number, one: string, many: string) => `${n(q)} ${q === 1 ? one : many}`;

function eligible(i: ClaimCalcInput): { qty: number; working: (q: number) => string } {
  const proven = i.provenQty ?? 0;
  const prior = i.alreadyClaimedQty ?? 0;
  const rate = `AED ${n(i.unitRate)}`;
  const net = (what: string) => (prior > 0 ? ` (${n(proven)} ${what} − ${n(prior)} already claimed)` : ` ${what}`);
  switch (i.formula) {
    case "units_x_unit_rate":
      return { qty: Math.min(i.claimedQty, Math.max(0, proven - prior)), working: (q) => `${count(q, "case", "cases")}${net("sold")} × ${rate}` };
    case "units_above_threshold_x_rate":
      return { qty: Math.min(i.claimedQty, Math.max(0, proven - prior - (i.threshold ?? 0))), working: (q) => `${count(q, "case", "cases")}${net("invoiced")} above the threshold × ${rate}` };
    case "fee_x_store_weeks": {
      const weeks = i.planStores !== undefined && i.planStores > 0 ? i.plannedQty / i.planStores : 0;
      return { qty: Math.min(i.claimedQty, proven * weeks), working: () => `${count(proven, "verified store", "verified stores")} × ${count(weeks, "week", "weeks")} × ${rate}` };
    }
    case "free_units_x_unit_cost":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "free case", "free cases")} × ${rate} unit cost` };
    case "fee_x_sku_stores":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "SKU-store", "SKU-stores")} × ${rate}` };
    case "fixed_fee":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "insertion", "insertions")} × ${rate}` };
    case "sessions_x_cost":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "session", "sessions")} × ${rate}` };
    case "spend_x_coop_rate":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `AED ${n(q)} member spend × ${n(i.unitRate * 100)}% co-op` };
  }
}

export function calculateClaim(i: ClaimCalcInput): ClaimCalcResult {
  const e = eligible(i);
  const qty = Math.max(0, e.qty);
  const expectedAmount = round(qty * i.unitRate, 2);
  const variance = round(i.claimedAmount - expectedAmount, 2);
  const toleranceAmount = round(expectedAmount * i.tolerancePct, 2);
  const withinTolerance = variance <= toleranceAmount;
  return {
    formula: i.formula,
    eligibleQty: qty,
    expectedAmount,
    variance,
    variancePct: expectedAmount > 0 ? round(variance / expectedAmount, 4) : null,
    toleranceAmount,
    withinTolerance,
    state: withinTolerance ? "pass" : "fail",
    working: e.working(qty)
  };
}
```

`src/domain/engines/anomalies.ts`:
```ts
// Deduction anomaly rules (Rules, not AI): duplicates, off-period, over the plan cap, unknown SKU, not in plan.
import type { ClaimLine, Id, World } from "@/domain/types";
import { PLAN_CAPPED_FORMULAS, planTotals } from "./claimCalc";
import { n, round } from "./common";

export type AnomalyKind = "duplicate" | "off_period" | "over_cap" | "unknown_sku" | "not_in_plan";

export interface Anomaly {
  kind: AnomalyKind;
  claimLineId: Id;
  /** The earlier line for a duplicate; null otherwise. */
  relatedLineId: Id | null;
  /** Value at risk: the whole line for a duplicate / off-period / unknown SKU / not in plan, the excess for over-cap. */
  amount: number;
  message: string;
}

export type AnomalyWorld = Pick<World, "claims" | "claimLines" | "promotions" | "promotionLines" | "mechanics" | "skus">;

/**
 * An exact repeat of an earlier line from the same retail partner on another live claim:
 * same retailer reference, SKU, quantity, amount and period. "Earlier" = its claim was received first.
 */
export function findDuplicateOf(w: Pick<World, "claims" | "claimLines">, line: ClaimLine): ClaimLine | null {
  const claim = w.claims.find((c) => c.id === line.claimId);
  if (claim === undefined) return null;
  const earlier = w.claimLines.filter((o) => {
    if (o.claimId === line.claimId) return false;
    const oc = w.claims.find((c) => c.id === o.claimId);
    if (oc === undefined || oc.status === "void" || oc.partnerId !== claim.partnerId) return false;
    const before = oc.receivedAt < claim.receivedAt || (oc.receivedAt === claim.receivedAt && o.id < line.id);
    return before && o.retailerRef === line.retailerRef && o.skuId === line.skuId && o.claimedQty === line.claimedQty && o.claimedAmount === line.claimedAmount && o.periodStart === line.periodStart && o.periodEnd === line.periodEnd;
  });
  return earlier.sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
}

export function lineAnomalies(w: AnomalyWorld, lineId: Id): Anomaly[] {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(`claim line ${lineId} not found`);
  const out: Anomaly[] = [];
  const at = (kind: AnomalyKind, amount: number, message: string, relatedLineId: Id | null = null) => out.push({ kind, claimLineId: line.id, relatedLineId, amount, message });

  const dup = findDuplicateOf(w, line);
  if (dup !== null) at("duplicate", line.claimedAmount, `Repeats ${dup.id} (${dup.retailerRef}): the same SKU, quantity ${n(dup.claimedQty)} and AED ${n(dup.claimedAmount)} were already claimed on ${dup.claimId}.`, dup.id);

  const promo = line.promotionId === null ? undefined : w.promotions.find((p) => p.id === line.promotionId);
  const planLines = w.promotionLines.filter((l) => line.promotionLineIds.includes(l.id));
  if (promo === undefined || planLines.length === 0) {
    at("not_in_plan", line.claimedAmount, promo === undefined ? "No promotion is linked to this line." : `No plan line on ${promo.id} matches this line.`);
  } else if (line.periodStart < promo.start || line.periodEnd > promo.end) {
    at("off_period", line.claimedAmount, `The claim period falls outside the ${promo.name} window.`);
  }

  if (line.skuId !== null) {
    const known = w.skus.some((s) => s.id === line.skuId);
    const onPlan = promo !== undefined && w.promotionLines.some((l) => l.promotionId === promo.id && l.skuId === line.skuId);
    if (!known || !onPlan) at("unknown_sku", line.claimedAmount, known ? `SKU ${line.skuId} is not on the promotion's plan.` : `SKU ${line.skuId} is not in the catalogue.`);
  }

  const mechanic = w.mechanics.find((m) => m.id === line.mechanicId);
  if (mechanic !== undefined && planLines.length > 0 && PLAN_CAPPED_FORMULAS.has(mechanic.claimRule.formula)) {
    const t = planTotals(planLines);
    if (line.claimedQty > t.plannedQty) {
      at("over_cap", round((line.claimedQty - t.plannedQty) * t.unitRate, 2), `${n(line.claimedQty)} ${mechanic.claimRule.qtyUnit} claimed; the plan covers ${n(t.plannedQty)}.`);
    }
  }
  return out;
}

export function claimAnomalies(w: AnomalyWorld, claimId: Id): Anomaly[] {
  return w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo).flatMap((l) => lineAnomalies(w, l.id));
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 32 passed in `src/domain/engines` (claimCalc 9, anomalies 6 added); 326 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/claimCalc.ts src/domain/engines/claimCalc.test.ts src/domain/engines/anomalies.ts src/domain/engines/anomalies.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): claim calculation per mechanic and deduction anomaly rules" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Evidence gate, geofence and the execution live status

**Files:**
- Create: `src/domain/engines/geofence.ts`, `src/domain/engines/evidenceGate.ts`
- Test: `src/domain/engines/geofence.test.ts`, `src/domain/engines/evidenceGate.test.ts`

**Interfaces:**
- Consumes: `inWindow`, `round` (Task 1); `ClaimCalcRule`, `Evidence`, `EvidenceCheck`, `Id`, `Promotion`, `StoreVisit` (`@/domain/types`); type `CheckState`.
- Produces:
  - `geofence.ts`: `EARTH_RADIUS_M = 6_371_000`; `interface LatLng { lat; lng }`; `haversineMetres(a, b): number`; `interface GeofenceResult { distanceM; radiusM; verdict: "inside" | "outside" }`; `geofenceCheck(photo, store, radiusM): GeofenceResult` (inside when distance ≤ radius); `capturedInWindow(capturedAt, p: Pick<Promotion, "start" | "end">): boolean`.
  - `evidenceGate.ts`: `effectiveState(e, check): CheckState | null`; `isVerified(e): boolean`; `verifiedStoreIds(evidence, p: Pick<Promotion, "id" | "start" | "end">): Set<Id>`; `interface EvidenceGateInput { proof: ClaimCalcRule["evidence"]; claimedAmount; storeIds; verified: ReadonlySet<Id>; threshold; hasProof }`; `interface EvidenceGateResult { proof; requiredStoreIds; verifiedStoreIds; blockedStoreIds; coverage; threshold; meetsThreshold; perStoreAmount; heldAmount; provenAmount; passed; state: CheckState }`; `evidenceGate(i): EvidenceGateResult`; `interface ExecutionStatus { total; verifiedStoreIds; issues: Array<{ storeId; checks: EvidenceCheck[] }>; notVisitedStoreIds; missedStoreIds; text }`; `executionStatus(p: Pick<Promotion, "id" | "storeIds" | "start" | "end">, evidence, visits): ExecutionStatus`.

- [ ] **Step 1: Write the failing tests**

`src/domain/engines/geofence.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { capturedInWindow, geofenceCheck, haversineMetres } from "./geofence";

const AL_BARSHA = { lat: 25.1136, lng: 55.2003 };

describe("geofence", () => {
  it("measures great-circle distance in metres", () => {
    expect(haversineMetres(AL_BARSHA, AL_BARSHA)).toBe(0);
    // 0.001° of latitude is about 111 m anywhere.
    expect(haversineMetres(AL_BARSHA, { lat: 25.1146, lng: 55.2003 })).toBeCloseTo(111.19, 1);
  });
  it("puts a photo at the store inside and one 300 m away outside a 150 m radius", () => {
    expect(geofenceCheck({ lat: 25.1137, lng: 55.2004 }, AL_BARSHA, 150).verdict).toBe("inside");
    const far = geofenceCheck({ lat: 25.1163, lng: 55.2003 }, AL_BARSHA, 150);
    expect(far.verdict).toBe("outside");
    expect(Math.round(far.distanceM)).toBe(300);
  });
  it("counts a photo exactly on the radius as inside", () => {
    const d = haversineMetres(AL_BARSHA, { lat: 25.1146, lng: 55.2003 });
    expect(geofenceCheck({ lat: 25.1146, lng: 55.2003 }, AL_BARSHA, d).verdict).toBe("inside");
  });
  it("agrees with every geofence verdict and capture time stored in the seed", () => {
    const w = buildSeedWorld();
    const radius = w.policies[0].geofenceRadiusM;
    for (const e of w.evidence) {
      const store = w.stores.find((s) => s.id === e.storeId);
      const promo = w.promotions.find((p) => p.id === e.promotionId);
      if (store === undefined || promo === undefined) throw new Error(e.id);
      expect(geofenceCheck(e, store, radius).verdict, e.id).toBe(e.geofence);
      expect(capturedInWindow(e.capturedAt, promo), e.id).toBe(true);
    }
    expect(capturedInWindow("2026-09-01T00:00:00+04:00", { start: "2026-07-01T00:00:00+04:00", end: "2026-08-31T00:00:00+04:00" })).toBe(false);
  });
});
```

`src/domain/engines/evidenceGate.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { Evidence, Promotion } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { effectiveState, evidenceGate, executionStatus, isVerified, verifiedStoreIds } from "./evidenceGate";

const w = buildSeedWorld();
const promo = (id: string): Promotion => {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p;
};
const photo = (id: string): Evidence => {
  const e = w.evidence.find((x) => x.id === id);
  if (e === undefined) throw new Error(id);
  return structuredClone(e);
};

describe("verified evidence", () => {
  it("needs every check to pass, a checked photo and no geofence miss", () => {
    const e = photo("EV-2026-0142-al-barsha");
    expect(isVerified(e)).toBe(true);
    expect(isVerified({ ...e, geofence: "outside" })).toBe(false);
    expect(isVerified({ ...e, source: "pending" })).toBe(false);
    expect(isVerified(photo("EV-2026-0149-deira"))).toBe(false);
  });
  it("lets a human override decide the check it names", () => {
    const deira = photo("EV-2026-0149-deira");
    deira.override = { byId: "ps-rania", check: "price", state: "pass", note: "Tag fixed by 4 pm", at: "2026-09-24T16:00:00+04:00" };
    expect(effectiveState(deira, "price")).toBe("pass");
    expect(isVerified(deira)).toBe(true);
  });
  it("proves Summer Chill in 11 of 14 stores", () => {
    const v = verifiedStoreIds(w.evidence, promo("PRM-2026-0142"));
    expect(v.size).toBe(11);
    expect(["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"].some((s) => v.has(s))).toBe(false);
  });
});

describe("evidenceGate", () => {
  const sc = promo("PRM-2026-0142");
  const verified = verifiedStoreIds(w.evidence, sc);
  it("holds AED 36,000 for the 3 unproven Summer Chill stores and does not pass", () => {
    const g = evidenceGate({ proof: "photo", claimedAmount: 168_000, storeIds: sc.storeIds, verified, threshold: 0.9, hasProof: false });
    expect(g).toMatchObject({ perStoreAmount: 12_000, heldAmount: 36_000, provenAmount: 132_000, meetsThreshold: false, passed: false, state: "warn" });
    expect(g.blockedStoreIds).toEqual(["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"]);
    expect(g.coverage).toBeCloseTo(11 / 14, 10);
  });
  it("meets the 90% threshold at 13 of 14 stores yet still holds the missing store's share", () => {
    const g = evidenceGate({ proof: "photo", claimedAmount: 140_000, storeIds: sc.storeIds, verified: new Set(sc.storeIds.slice(0, 13)), threshold: 0.9, hasProof: false });
    expect(g).toMatchObject({ meetsThreshold: true, heldAmount: 10_000, passed: false, state: "warn" });
  });
  it("passes non-photo proof when it exists and holds the whole line when it does not", () => {
    expect(evidenceGate({ proof: "sell_out", claimedAmount: 99_400, storeIds: [], verified: new Set(), threshold: 0.9, hasProof: true })).toMatchObject({ passed: true, heldAmount: 0, state: "pass", coverage: 1 });
    expect(evidenceGate({ proof: "erp_invoice", claimedAmount: 28_000, storeIds: [], verified: new Set(), threshold: 0.9, hasProof: false })).toMatchObject({ passed: false, heldAmount: 28_000, state: "fail" });
    expect(evidenceGate({ proof: "photo", claimedAmount: 5_000, storeIds: [], verified: new Set(), threshold: 0.9, hasProof: false })).toMatchObject({ passed: false, heldAmount: 5_000, state: "fail" });
  });
});

describe("executionStatus", () => {
  it("writes the live status for Back to School Hair Care: 12 of 14 verified, 1 price issue, 1 not yet visited", () => {
    const s = executionStatus(promo("PRM-2026-0149"), w.evidence, w.storeVisits);
    expect(s.text).toBe("12 of 14 stores verified; 1 price issue; 1 store not yet visited");
    expect(s.issues).toEqual([{ storeId: "st-pg-deira", checks: ["price"] }]);
    expect(s.notVisitedStoreIds).toEqual(["st-pg-mirdif"]);
  });
  it("names missed visits for Summer Chill", () => {
    expect(executionStatus(promo("PRM-2026-0142"), w.evidence, w.storeVisits).text).toBe("11 of 14 stores verified; 3 visits missed");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/engines/geofence.test.ts src/domain/engines/evidenceGate.test.ts`
Expected: FAIL — `Failed to resolve import "./geofence"` (and `"./evidenceGate"`).

- [ ] **Step 3: Implement `geofence.ts` and `evidenceGate.ts`**

`src/domain/engines/geofence.ts`:
```ts
// Geofence (F6 rules half): photo location vs store coordinates, and capture time inside the promotion window.
import type { Promotion } from "@/domain/types";
import { inWindow } from "./common";

export const EARTH_RADIUS_M = 6_371_000;

export interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in metres (haversine). */
export function haversineMetres(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export interface GeofenceResult {
  distanceM: number;
  radiusM: number;
  /** Inside when the distance is at most the radius (Policy.geofenceRadiusM). */
  verdict: "inside" | "outside";
}

export function geofenceCheck(photo: LatLng, store: LatLng, radiusM: number): GeofenceResult {
  const distanceM = haversineMetres(photo, store);
  return { distanceM, radiusM, verdict: distanceM <= radiusM ? "inside" : "outside" };
}

/** F6: the photo's timestamp must fall inside the promotion window (inclusive end day). */
export function capturedInWindow(capturedAt: string, p: Pick<Promotion, "start" | "end">): boolean {
  return inWindow(capturedAt, p.start, p.end);
}
```

`src/domain/engines/evidenceGate.ts`:
```ts
// Evidence gate (BR6 "no payout without evidence") and the execution live status (a Rules sentence, not AI).
import type { CheckState, ClaimCalcRule, Evidence, EvidenceCheck, Id, Promotion, StoreVisit } from "@/domain/types";
import { round } from "./common";
import { capturedInWindow } from "./geofence";

/** A verdict after any human override of that check. */
export function effectiveState(e: Evidence, check: EvidenceCheck): CheckState | null {
  if (e.override !== null && e.override.check === check) return e.override.state;
  return e.verdicts.find((v) => v.check === check)?.state ?? null;
}

/** Verified = checked (not pending), inside the geofence, and every check passes (after overrides). */
export function isVerified(e: Evidence): boolean {
  if (e.source === "pending" || e.verdicts.length === 0 || e.geofence === "outside") return false;
  return e.verdicts.every((v) => effectiveState(e, v.check) === "pass");
}

/** Stores of a promotion with at least one verified photo captured inside its window. */
export function verifiedStoreIds(evidence: readonly Evidence[], p: Pick<Promotion, "id" | "start" | "end">): Set<Id> {
  return new Set(evidence.filter((e) => e.promotionId === p.id && capturedInWindow(e.capturedAt, p) && isVerified(e)).map((e) => e.storeId));
}

export interface EvidenceGateInput {
  /** The mechanic's claimRule.evidence. */
  proof: ClaimCalcRule["evidence"];
  claimedAmount: number;
  /** Photo proof: the stores in scope (the line's stores, or the promotion's when the line names none). */
  storeIds: readonly Id[];
  verified: ReadonlySet<Id>;
  /** Policy.evidenceCoverageThreshold, e.g. 0.9. */
  threshold: number;
  /** Non-photo proof: whether the sell-out, invoice or document exists. */
  hasProof: boolean;
}

export interface EvidenceGateResult {
  proof: ClaimCalcRule["evidence"];
  requiredStoreIds: Id[];
  verifiedStoreIds: Id[];
  blockedStoreIds: Id[];
  /** Verified share of the stores in scope (1 for non-photo proof that exists, 0 when it does not). */
  coverage: number;
  threshold: number;
  /** Promotion-level test used by claim packs and the Principal Reporter. */
  meetsThreshold: boolean;
  perStoreAmount: number;
  /** Money the gate holds: every blocked store's share, or the whole line when non-photo proof is missing. */
  heldAmount: number;
  provenAmount: number;
  /** The line may settle straight through only when nothing is held. */
  passed: boolean;
  /** pass = all proven · warn = partly proven · fail = no proof. */
  state: CheckState;
}

export function evidenceGate(i: EvidenceGateInput): EvidenceGateResult {
  if (i.proof !== "photo") {
    const held = i.hasProof ? 0 : i.claimedAmount;
    return { proof: i.proof, requiredStoreIds: [], verifiedStoreIds: [], blockedStoreIds: [], coverage: i.hasProof ? 1 : 0, threshold: i.threshold, meetsThreshold: i.hasProof, perStoreAmount: 0, heldAmount: held, provenAmount: i.claimedAmount - held, passed: i.hasProof, state: i.hasProof ? "pass" : "fail" };
  }
  const required = [...new Set(i.storeIds)];
  const verified = required.filter((s) => i.verified.has(s));
  const blocked = required.filter((s) => !i.verified.has(s));
  const coverage = required.length === 0 ? 0 : verified.length / required.length;
  const perStoreAmount = required.length === 0 ? 0 : round(i.claimedAmount / required.length, 2);
  const heldAmount = required.length === 0 ? i.claimedAmount : round(perStoreAmount * blocked.length, 2);
  return {
    proof: i.proof,
    requiredStoreIds: required,
    verifiedStoreIds: verified,
    blockedStoreIds: blocked,
    coverage,
    threshold: i.threshold,
    meetsThreshold: coverage >= i.threshold,
    perStoreAmount,
    heldAmount,
    provenAmount: round(i.claimedAmount - heldAmount, 2),
    passed: required.length > 0 && blocked.length === 0,
    state: coverage === 1 ? "pass" : coverage > 0 ? "warn" : "fail"
  };
}

export interface ExecutionStatus {
  total: number;
  verifiedStoreIds: Id[];
  issues: Array<{ storeId: Id; checks: EvidenceCheck[] }>;
  notVisitedStoreIds: Id[];
  missedStoreIds: Id[];
  /** e.g. "12 of 14 stores verified; 1 price issue; 1 store not yet visited". */
  text: string;
}

const ISSUE_NOUN: Record<EvidenceCheck, string> = { display: "display issue", skus: "SKU issue", price: "price issue" };
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function executionStatus(p: Pick<Promotion, "id" | "storeIds" | "start" | "end">, evidence: readonly Evidence[], visits: readonly StoreVisit[]): ExecutionStatus {
  const own = evidence.filter((e) => e.promotionId === p.id);
  const verified = verifiedStoreIds(own, p);
  const issues: ExecutionStatus["issues"] = [];
  const notVisited: Id[] = [];
  const missed: Id[] = [];
  for (const storeId of p.storeIds) {
    if (verified.has(storeId)) continue;
    const photos = own.filter((e) => e.storeId === storeId);
    if (photos.length > 0) {
      const checks = [...new Set(photos.flatMap((e) => e.verdicts.map((v) => v.check).filter((c) => effectiveState(e, c) !== "pass")))];
      issues.push({ storeId, checks });
    } else if (visits.some((v) => v.promotionId === p.id && v.storeId === storeId && v.status === "missed")) missed.push(storeId);
    else notVisited.push(storeId);
  }
  const parts = [`${verified.size} of ${p.storeIds.length} stores verified`];
  for (const check of ["display", "skus", "price"] as const) {
    const k = issues.filter((x) => x.checks.includes(check)).length;
    if (k > 0) parts.push(plural(k, ISSUE_NOUN[check], `${ISSUE_NOUN[check]}s`));
  }
  if (notVisited.length > 0) parts.push(plural(notVisited.length, "store not yet visited", "stores not yet visited"));
  if (missed.length > 0) parts.push(plural(missed.length, "visit missed", "visits missed"));
  return { total: p.storeIds.length, verifiedStoreIds: p.storeIds.filter((s) => verified.has(s)), issues, notVisitedStoreIds: notVisited, missedStoreIds: missed, text: parts.join("; ") };
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 44 passed in `src/domain/engines` (geofence 4, evidenceGate 8 added); 338 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/geofence.ts src/domain/engines/geofence.test.ts src/domain/engines/evidenceGate.ts src/domain/engines/evidenceGate.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): evidence gate, geofence and execution live status" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Claim line matching with a code-computed confidence

**Files:**
- Create: `src/domain/engines/matching.ts`
- Test: `src/domain/engines/matching.test.ts`

**Interfaces:**
- Consumes: `findDuplicateOf` (Task 2 `./anomalies`); `calculateClaim`, `planTotals`, type `ClaimCalcResult` (Task 2 `./claimCalc`); `CHECK_SCORE`, `n`, `periodsOverlap`, `round`, `sum`, `weekInWindow` (Task 1); `evidenceGate`, `verifiedStoreIds`, type `EvidenceGateResult` (Task 3 `./evidenceGate`); `ClaimLine`, `Id`, `Policy`, `World` (`@/domain/types`).
- Produces: `type MatchWorld = Pick<World, "promotions" | "promotionLines" | "mechanics" | "evidence" | "sellOut" | "erpInvoices" | "claims" | "claimLines" | "policies">`; `CONFIDENCE_WEIGHTS = { plan: 0.3, evidence: 0.3, erp: 0.2, amount: 0.2 }`; `interface MatchChecks { plan; evidence; erp; amount }` (each `CheckState`); `interface LineMatch { claimLineId; checks: MatchChecks; confidence; calc: ClaimCalcResult; gate: EvidenceGateResult; soldQty: number | null; invoicedQty: number | null; alreadyClaimedQty; duplicateOfLineId: Id | null; reasons: string[] }`; `confidenceFrom(c): number`; `unitsSold(w, skuId, partnerId, from, to)`; `unitsInvoiced(w, skuId, partnerId, from, to)`; `alreadyClaimedQty(w, line)`; `matchClaimLine(w, lineId, policy?): LineMatch`; `matchClaim(w, claimId, policy?): LineMatch[]` (lines in `lineNo` order).

- [ ] **Step 1: Write the failing test**

`src/domain/engines/matching.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { alreadyClaimedQty, CONFIDENCE_WEIGHTS, confidenceFrom, matchClaim, matchClaimLine, unitsInvoiced, unitsSold } from "./matching";

const w = buildSeedWorld();
const JUL = "2026-07-01T00:00:00+04:00";
const AUG_END = "2026-08-31T00:00:00+04:00";

describe("confidence", () => {
  it("weights plan 0.3, evidence 0.3, ERP 0.2, amount 0.2 with pass 1, warn 0.5, fail 0", () => {
    expect(CONFIDENCE_WEIGHTS.plan + CONFIDENCE_WEIGHTS.evidence + CONFIDENCE_WEIGHTS.erp + CONFIDENCE_WEIGHTS.amount).toBeCloseTo(1, 10);
    expect(confidenceFrom({ plan: "pass", evidence: "pass", erp: "pass", amount: "pass" })).toBe(1);
    expect(confidenceFrom({ plan: "pass", evidence: "warn", erp: "pass", amount: "fail" })).toBe(0.65);
    expect(confidenceFrom({ plan: "fail", evidence: "fail", erp: "fail", amount: "fail" })).toBe(0);
  });
});

describe("proof lookups", () => {
  it("reads sell-out by week start and ERP sell-in by invoice month", () => {
    expect(unitsSold(w, "sku-hc-or15", "rp-palmgate", JUL, AUG_END)).toBe(14_200);
    expect(unitsSold(w, "sku-hc-lm15", "rp-palmgate", JUL, "2026-07-14T00:00:00+04:00")).toBe(3_800);
    expect(unitsInvoiced(w, "sku-hc-or15", "rp-palmgate", JUL, AUG_END)).toBe(14_630);
  });
  it("counts cases already accepted on an earlier, overlapping line of the same partner", () => {
    const l5 = w.claimLines.find((l) => l.id === "DN-PG-2291-L5");
    const l2 = w.claimLines.find((l) => l.id === "DN-PG-2291-L2");
    if (l5 === undefined || l2 === undefined) throw new Error("seed");
    expect(alreadyClaimedQty(w, l5)).toBe(3_800);
    expect(alreadyClaimedQty(w, l2)).toBe(0);
  });
});

describe("matchClaimLine on DN-PG-2291", () => {
  const m = matchClaim(w, "DN-PG-2291");
  it("matches the three price-off lines on every check with confidence 1", () => {
    for (const x of m.slice(0, 3)) {
      expect(x.checks).toEqual({ plan: "pass", evidence: "pass", erp: "pass", amount: "pass" });
      expect(x.confidence).toBe(1);
      expect(x.reasons).toEqual([]);
    }
    expect(m.slice(0, 3).map((x) => x.calc.expectedAmount)).toEqual([99_400, 78_000, 100_000]);
  });
  it("blocks 3 display stores: evidence warn, AED 132,000 calculated, confidence 0.65", () => {
    const d = m[3];
    expect(d).toMatchObject({ checks: { plan: "pass", evidence: "warn", erp: "pass", amount: "fail" }, confidence: 0.65 });
    expect([d.gate.heldAmount, d.calc.expectedAmount, d.calc.variance]).toEqual([36_000, 132_000, 36_000]);
    expect(d.reasons).toEqual(["Evidence: 11 of 14 stores verified; 3 blocked (AED 36,000 held).", "Amount: AED 168,000 claimed; AED 132,000 calculated (11 verified stores × 8 weeks × AED 1,500)."]);
  });
  it("fails the duplicate on plan and amount: confidence 0.5", () => {
    expect(m[4]).toMatchObject({ checks: { plan: "fail", evidence: "pass", erp: "pass", amount: "fail" }, confidence: 0.5, duplicateOfLineId: "DN-PG-2244-L1", alreadyClaimedQty: 3_800 });
  });
});

describe("matchClaimLine on other seed lines", () => {
  it("passes a volume rebate on ERP sell-in and a display line whose stores are all proven", () => {
    expect(matchClaimLine(w, "SQ-DN-3307-L1")).toMatchObject({ confidence: 1, invoicedQty: 9_650 });
    expect(matchClaimLine(w, "DF-CLM-0614-L1")).toMatchObject({ confidence: 1, soldQty: null });
  });
  it("marks a period outside the promotion window as a plan warning", () => {
    const w2 = buildSeedWorld();
    const l = w2.claimLines.find((x) => x.id === "DF-CLM-0614-L1");
    if (l === undefined) throw new Error("seed");
    l.periodEnd = "2026-09-15T00:00:00+04:00";
    expect(matchClaimLine(w2, l.id)).toMatchObject({ checks: { plan: "warn" }, confidence: 0.85 });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/domain/engines/matching.test.ts`
Expected: FAIL — `Failed to resolve import "./matching"`.

- [ ] **Step 3: Implement `matching.ts`**

Confidence check while typing: display 0.3 × 1 + 0.3 × 0.5 + 0.2 × 1 + 0.2 × 0 = 0.65; duplicate 0 + 0.3 + 0.2 + 0 = 0.5; plan warning 0.15 + 0.3 + 0.2 + 0.2 = 0.85.

`src/domain/engines/matching.ts`:
```ts
// Match with confidence (F8 rules half): the triple check per claim line (plan · evidence · ERP invoice) plus the
// mechanic's claim calculation, and a confidence computed by code from which checks pass.
import type { CheckState, ClaimLine, Id, Policy, World } from "@/domain/types";
import { findDuplicateOf } from "./anomalies";
import { calculateClaim, planTotals, type ClaimCalcResult } from "./claimCalc";
import { CHECK_SCORE, n, periodsOverlap, round, sum, weekInWindow } from "./common";
import { evidenceGate, verifiedStoreIds, type EvidenceGateResult } from "./evidenceGate";

export type MatchWorld = Pick<World, "promotions" | "promotionLines" | "mechanics" | "evidence" | "sellOut" | "erpInvoices" | "claims" | "claimLines" | "policies">;

const PROOF_NOUN = { photo: "photo", sell_out: "sell-out", erp_invoice: "ERP invoice", document: "document" } as const;

/** Stated weights of the confidence formula (sum to 1). A check scores pass 1, warn 0.5, fail 0. */
export const CONFIDENCE_WEIGHTS = { plan: 0.3, evidence: 0.3, erp: 0.2, amount: 0.2 } as const;

export interface MatchChecks {
  plan: CheckState;
  evidence: CheckState;
  erp: CheckState;
  amount: CheckState;
}

export interface LineMatch {
  claimLineId: Id;
  checks: MatchChecks;
  /** 0..1, two decimals. */
  confidence: number;
  calc: ClaimCalcResult;
  gate: EvidenceGateResult;
  /** Sell-out cases in the claim period (SKU lines), else null. */
  soldQty: number | null;
  /** ERP sell-in cases in the claim period's months (SKU lines), else null. */
  invoicedQty: number | null;
  /** Cases of the same SKU already accepted on earlier, overlapping lines of this partner. */
  alreadyClaimedQty: number;
  duplicateOfLineId: Id | null;
  /** One plain sentence per check that is not a pass (facts for the match row and the AI explanation). */
  reasons: string[];
}

export function confidenceFrom(c: MatchChecks): number {
  return round(CONFIDENCE_WEIGHTS.plan * CHECK_SCORE[c.plan] + CONFIDENCE_WEIGHTS.evidence * CHECK_SCORE[c.evidence] + CONFIDENCE_WEIGHTS.erp * CHECK_SCORE[c.erp] + CONFIDENCE_WEIGHTS.amount * CHECK_SCORE[c.amount], 2);
}

/** Sell-out cases for a SKU at a partner, weeks whose weekStart falls in [from, to]. */
export function unitsSold(w: Pick<World, "sellOut">, skuId: Id, partnerId: Id, from: string, to: string): number {
  return sum(w.sellOut.filter((r) => r.skuId === skuId && r.partnerId === partnerId && weekInWindow(r.weekStart, from, to)).map((r) => r.units));
}

/** ERP sell-in cases for a SKU at a partner on invoices dated in the months the period touches. */
export function unitsInvoiced(w: Pick<World, "erpInvoices">, skuId: Id, partnerId: Id, from: string, to: string): number {
  const a = from.slice(0, 7);
  const b = to.slice(0, 7);
  return sum(w.erpInvoices.filter((i) => i.partnerId === partnerId && i.invoiceDate.slice(0, 7) >= a && i.invoiceDate.slice(0, 7) <= b).flatMap((i) => i.lines).filter((l) => l.skuId === skuId).map((l) => l.qty));
}

/** Accepted cases of the same SKU and mechanic on earlier, period-overlapping lines from the same partner (live claims). */
export function alreadyClaimedQty(w: Pick<World, "claims" | "claimLines">, line: ClaimLine): number {
  const claim = w.claims.find((c) => c.id === line.claimId);
  if (claim === undefined || line.skuId === null) return 0;
  return sum(
    w.claimLines
      .filter((o) => {
        if (o.id === line.id || o.claimId === line.claimId || o.skuId !== line.skuId || o.mechanicId !== line.mechanicId || o.acceptedAmount <= 0) return false;
        const oc = w.claims.find((c) => c.id === o.claimId);
        return oc !== undefined && oc.status !== "void" && oc.partnerId === claim.partnerId && oc.receivedAt < claim.receivedAt && periodsOverlap(o.periodStart, o.periodEnd, line.periodStart, line.periodEnd);
      })
      .map((o) => (o.claimedQty * o.acceptedAmount) / o.claimedAmount)
  );
}

export function matchClaimLine(w: MatchWorld, lineId: Id, policy?: Policy): LineMatch {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(`claim line ${lineId} not found`);
  const claim = w.claims.find((c) => c.id === line.claimId);
  const mechanic = w.mechanics.find((m) => m.id === line.mechanicId);
  if (claim === undefined || mechanic === undefined) throw new Error(`claim or mechanic missing for ${lineId}`);
  const pol = policy ?? w.policies[0];
  const promo = line.promotionId === null ? undefined : w.promotions.find((p) => p.id === line.promotionId);
  const planLines = w.promotionLines.filter((l) => line.promotionLineIds.includes(l.id));
  const totals = planTotals(planLines);
  const reasons: string[] = [];

  // Plan check: an approved plan line covers it, inside the window, not already claimed.
  const dup = findDuplicateOf(w, line);
  const planned = promo !== undefined && (promo.status === "approved" || promo.status === "closed") && planLines.length > 0 && planLines.every((l) => l.promotionId === promo.id && l.mechanicId === line.mechanicId);
  const inPeriod = promo !== undefined && line.periodStart >= promo.start && line.periodEnd <= promo.end;
  const plan: CheckState = planned && dup === null ? (inPeriod ? "pass" : "warn") : "fail";
  if (dup !== null) reasons.push(`Plan: duplicate of ${dup.id}, already claimed on ${dup.claimId}.`);
  else if (!planned) reasons.push("Plan: no approved plan line covers this line.");
  else if (!inPeriod) reasons.push("Plan: the claim period runs outside the promotion window.");

  // Proof and ERP.
  const sold = line.skuId !== null ? unitsSold(w, line.skuId, claim.partnerId, line.periodStart, line.periodEnd) : null;
  const invoiced = line.skuId !== null ? unitsInvoiced(w, line.skuId, claim.partnerId, line.periodStart, line.periodEnd) : null;
  const priorQty = alreadyClaimedQty(w, line);
  const proof = mechanic.claimRule.evidence;
  const verified = promo === undefined ? new Set<Id>() : verifiedStoreIds(w.evidence, promo);
  const scope = line.storeIds.length > 0 ? line.storeIds : (promo?.storeIds ?? []);
  const hasProof = proof === "sell_out" ? (sold ?? 0) > 0 : proof === "erp_invoice" ? (invoiced ?? 0) > 0 : proof === "document" ? claim.sourceDocumentName !== "" : false;
  const gate = evidenceGate({ proof, claimedAmount: line.claimedAmount, storeIds: scope, verified, threshold: pol?.evidenceCoverageThreshold ?? 0.9, hasProof });
  if (gate.state !== "pass") {
    reasons.push(proof === "photo" ? `Evidence: ${gate.verifiedStoreIds.length} of ${gate.requiredStoreIds.length} stores verified; ${gate.blockedStoreIds.length} blocked (AED ${n(gate.heldAmount)} held).` : `Evidence: no ${PROOF_NOUN[proof]} for the claim period.`);
  }

  let erp: CheckState;
  if (invoiced !== null) {
    erp = invoiced >= line.claimedQty ? "pass" : invoiced >= 0.9 * line.claimedQty ? "warn" : "fail";
    if (erp !== "pass") reasons.push(`ERP: ${n(invoiced)} cases invoiced for ${n(line.claimedQty)} claimed.`);
  } else {
    const traded = promo !== undefined && w.erpInvoices.some((i) => i.partnerId === claim.partnerId && i.principalId === promo.principalId && i.invoiceDate.slice(0, 7) >= line.periodStart.slice(0, 7) && i.invoiceDate.slice(0, 7) <= line.periodEnd.slice(0, 7));
    erp = traded ? "pass" : "warn";
    if (!traded) reasons.push("ERP: no sell-in invoice from this brand owner in the claim period.");
  }

  // Amount: the mechanic's formula over what the proof supports, net of cases already claimed.
  const formula = mechanic.claimRule.formula;
  const provenQty = proof === "photo" ? gate.verifiedStoreIds.length : formula === "units_x_unit_rate" ? (sold ?? 0) : formula === "units_above_threshold_x_rate" ? (invoiced ?? 0) : null;
  const calc = calculateClaim({ formula, tolerancePct: mechanic.claimRule.tolerancePct, claimedQty: line.claimedQty, claimedAmount: line.claimedAmount, unitRate: totals.unitRate, plannedQty: totals.plannedQty, provenQty, planStores: totals.planStores, alreadyClaimedQty: priorQty });
  if (calc.state !== "pass") reasons.push(`Amount: AED ${n(line.claimedAmount)} claimed; AED ${n(calc.expectedAmount)} calculated (${calc.working}).`);

  const checks: MatchChecks = { plan, evidence: gate.state, erp, amount: calc.state };
  return { claimLineId: line.id, checks, confidence: confidenceFrom(checks), calc, gate, soldQty: sold, invoicedQty: invoiced, alreadyClaimedQty: priorQty, duplicateOfLineId: dup?.id ?? null, reasons };
}

export function matchClaim(w: MatchWorld, claimId: Id, policy?: Policy): LineMatch[] {
  return w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo).map((l) => matchClaimLine(w, l.id, policy));
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 52 passed in `src/domain/engines` (matching 8 added); 346 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/matching.ts src/domain/engines/matching.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): claim line matching with a code-computed confidence" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Post-event uplift review (baseline, cannibalisation, dip, ROI by mechanic)

**Files:**
- Create: `src/domain/engines/uplift.ts`
- Test: `src/domain/engines/uplift.test.ts`

**Interfaces:**
- Consumes: `round`, `sum`, `weekInWindow` (Task 1); `addDays` (`@/lib/time`); `Id`, `SellOutWeek`, `World` (`@/domain/types`).
- Produces: `type UpliftWorld = Pick<World, "sellOut" | "skus" | "categories" | "promotions" | "promotionLines">`; `interface UpliftOptions { preWeeks?; postWeeks?; priceElasticity? }`; `PRICE_OFF_ELASTICITY = 1.2`; `SKU_PRICE_MECHANICS` (`mech-price-off`); `interface SkuUplift { skuId; baselinePerWeek; baselineUnits; actualUnits; incrementalUnits; upliftPct; dipUnits }`; `interface MechanicReturn { mechanicId; spend; incrementalUnits; incrementalMargin; roi; casesPerThousand }`; `interface UpliftReview { promotionId; partnerId; windowWeeks; preWeeks; postWeeks; controlSkuIds; seasonalIndex; postSeasonalIndex; skus; baselineUnits; actualUnits; grossIncrementalUnits; cannibalisedSkuIds; cannibalisedUnits; dipUnits; netIncrementalUnits; upliftPct; netUpliftPct; spend; incrementalRevenue; incrementalMargin; roi; byMechanic: MechanicReturn[] }`; `upliftReview(w, promotionId, opts?): UpliftReview`.

- [ ] **Step 1: Write the failing test**

`src/domain/engines/uplift.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { PRICE_OFF_ELASTICITY, upliftReview } from "./uplift";

describe("upliftReview on Summer Chill (PRM-2026-0142)", () => {
  const r = upliftReview(buildSeedWorld(), "PRM-2026-0142");
  it("uses 9 window weeks, 8 weeks before and 2 after, with Halden Spring at Palmgate as the seasonal control", () => {
    expect([r.windowWeeks.length, r.preWeeks.length, r.postWeeks.length]).toEqual([9, 8, 2]);
    expect(r.windowWeeks[0]).toBe("2026-07-06T00:00:00+04:00");
    expect(r.postWeeks).toEqual(["2026-09-07T00:00:00+04:00", "2026-09-14T00:00:00+04:00"]);
    expect(r.controlSkuIds).toEqual(["sku-hs-500", "sku-hs-15", "sku-hs-sp330"]);
    expect([r.seasonalIndex, r.postSeasonalIndex]).toEqual([1.0951, 0.8975]);
  });
  it("finds 11,022.53 incremental cases over a 32,477.47 baseline (+33.9%)", () => {
    expect([r.baselineUnits, r.actualUnits, r.grossIncrementalUnits, r.upliftPct]).toEqual([32_477.47, 43_500, 11_022.53, 0.3394]);
    expect(r.skus.map((s) => [s.skuId, s.actualUnits, s.upliftPct])).toEqual([["sku-hc-or15", 14_200, 0.3021], ["sku-hc-lm15", 16_800, 0.4402], ["sku-hc-ap15", 12_500, 0.2617]]);
  });
  it("nets out cannibalisation of the 1L range (2,551.27) and a post-promo dip (860.30): 7,610.96 net", () => {
    expect(r.cannibalisedSkuIds).toEqual(["sku-hc-or1", "sku-hc-mg1"]);
    expect([r.cannibalisedUnits, r.dipUnits, r.netIncrementalUnits, r.netUpliftPct]).toEqual([2_551.27, 860.3, 7_610.96, 0.2343]);
  });
  it("finds display returned more incremental cases per AED 1,000 than price-off at Palmgate", () => {
    const by = Object.fromEntries(r.byMechanic.map((m) => [m.mechanicId, m]));
    expect(by["mech-price-off"]).toMatchObject({ spend: 252_000, incrementalUnits: 4_023.96, casesPerThousand: 15.97, roi: -0.759 });
    expect(by["mech-display"]).toMatchObject({ spend: 168_000, incrementalUnits: 3_587, casesPerThousand: 21.35, roi: -0.6778 });
    expect(by["mech-display"].casesPerThousand).toBeGreaterThan(by["mech-price-off"].casesPerThousand);
    expect([r.spend, r.incrementalMargin, r.roi]).toEqual([420_000, 114_869.43, -0.7265]);
  });
});

describe("upliftReview attribution rules", () => {
  it("credits price-off with elasticity × depth and gives it everything when it is the only mechanic", () => {
    expect(PRICE_OFF_ELASTICITY).toBe(1.2);
    const w = buildSeedWorld();
    w.promotionLines = w.promotionLines.filter((l) => !(l.promotionId === "PRM-2026-0137" && l.mechanicId === "mech-sampling"));
    const r = upliftReview(w, "PRM-2026-0137");
    expect(r.byMechanic.map((m) => m.mechanicId)).toEqual(["mech-price-off"]);
    expect(r.byMechanic[0].incrementalUnits).toBe(r.netIncrementalUnits);
  });
  it("shares the lift by spend when there is no price-off (volume rebate and free goods at Souqline)", () => {
    const r = upliftReview(buildSeedWorld(), "PRM-2026-0145");
    expect(r.byMechanic.map((m) => [m.mechanicId, m.casesPerThousand])).toEqual([["mech-qps", 10.94], ["mech-foc", 10.94]]);
    expect(r.controlSkuIds).toEqual(["sku-hs-500", "sku-hs-15", "sku-hs-sp330"]);
  });
  it("returns an empty review for a promotion with no sell-out yet", () => {
    const r = upliftReview(buildSeedWorld(), "PRM-2027-0007");
    expect([r.windowWeeks.length, r.baselineUnits, r.netIncrementalUnits, r.upliftPct]).toEqual([0, 0, 0, 0]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/domain/engines/uplift.test.ts`
Expected: FAIL — `Failed to resolve import "./uplift"`.

- [ ] **Step 3: Implement `uplift.ts`**

The seed makes these checkable by hand: Summer Chill's three SKUs sold 14,200 + 16,800 + 12,500 = 43,500 cases in the 9 window weeks; 43,500 − 32,477.47 = 11,022.53; 11,022.53 − 2,551.27 − 860.30 = 7,610.96.

`src/domain/engines/uplift.ts`:
```ts
// Review: "was the lift real?" (F10 rules half). Seasonal baseline, incremental volume, cannibalisation of sister
// SKUs, post-promo dip and trade ROI by mechanic, all from weekly sell-out at the promotion's retail partner.
import type { Id, SellOutWeek, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { round, sum, weekInWindow } from "./common";

export type UpliftWorld = Pick<World, "sellOut" | "skus" | "categories" | "promotions" | "promotionLines">;

export interface UpliftOptions {
  /** Weeks before the window used for the baseline (default 8). */
  preWeeks?: number;
  /** Weeks after the window checked for a dip (default 2). */
  postWeeks?: number;
  /** Volume response to price depth for price-off attribution (default PRICE_OFF_ELASTICITY). */
  priceElasticity?: number;
}

/** Stated model constant: each 1% of price reduction is expected to lift volume by 1.2%. */
export const PRICE_OFF_ELASTICITY = 1.2;
/** Mechanics credited through the SKUs they discount; every other mechanic shares the rest of the lift by spend. */
export const SKU_PRICE_MECHANICS: ReadonlySet<Id> = new Set(["mech-price-off"]);

export interface SkuUplift {
  skuId: Id;
  baselinePerWeek: number;
  baselineUnits: number;
  actualUnits: number;
  incrementalUnits: number;
  upliftPct: number;
  dipUnits: number;
}

export interface MechanicReturn {
  mechanicId: Id;
  spend: number;
  incrementalUnits: number;
  incrementalMargin: number;
  /** (incremental margin − spend) / spend. */
  roi: number;
  /** Incremental cases per AED 1,000 of spend: the "per dirham" measure the planner ranks on. */
  casesPerThousand: number;
}

export interface UpliftReview {
  promotionId: Id;
  partnerId: Id;
  windowWeeks: string[];
  preWeeks: string[];
  postWeeks: string[];
  /** Control SKUs (same parent category, other brands, not promoted at the partner around the window). */
  controlSkuIds: Id[];
  /** Control window mean ÷ control pre-period mean; 1 when there is no control. */
  seasonalIndex: number;
  postSeasonalIndex: number;
  skus: SkuUplift[];
  baselineUnits: number;
  actualUnits: number;
  grossIncrementalUnits: number;
  cannibalisedSkuIds: Id[];
  cannibalisedUnits: number;
  dipUnits: number;
  netIncrementalUnits: number;
  /** gross incremental ÷ baseline. */
  upliftPct: number;
  netUpliftPct: number;
  spend: number;
  incrementalRevenue: number;
  incrementalMargin: number;
  roi: number;
  byMechanic: MechanicReturn[];
}

const mean = (xs: number[]) => (xs.length === 0 ? 0 : sum(xs) / xs.length);

/** Mondays of the partner's sell-out series, ascending. */
function weeksOf(rows: readonly SellOutWeek[]): string[] {
  return [...new Set(rows.map((r) => r.weekStart))].sort();
}

function unitsBy(rows: readonly SellOutWeek[], skuId: Id, weeks: readonly string[]): number[] {
  const set = new Set(weeks);
  return rows.filter((r) => r.skuId === skuId && set.has(r.weekStart)).sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map((r) => r.units);
}

/** SKUs promoted by any promotion of this partner whose window overlaps [from, to]. */
function promotedAt(w: UpliftWorld, partnerId: Id, from: string, to: string): Set<Id> {
  const promos = w.promotions.filter((p) => p.partnerId === partnerId && p.start <= to && from <= p.end && p.status !== "draft" && p.status !== "rejected" && p.status !== "withdrawn");
  const ids = new Set(promos.map((p) => p.id));
  return new Set(w.promotionLines.filter((l) => ids.has(l.promotionId) && l.skuId !== null).map((l) => l.skuId as Id));
}

export function upliftReview(w: UpliftWorld, promotionId: Id, opts: UpliftOptions = {}): UpliftReview {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const preN = opts.preWeeks ?? 8;
  const postN = opts.postWeeks ?? 2;
  const elasticity = opts.priceElasticity ?? PRICE_OFF_ELASTICITY;
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const rows = w.sellOut.filter((r) => r.partnerId === p.partnerId);
  const all = weeksOf(rows);
  const windowWeeks = all.filter((wk) => weekInWindow(wk, p.start, p.end));
  const firstIdx = all.indexOf(windowWeeks[0] ?? "");
  const lastIdx = all.indexOf(windowWeeks[windowWeeks.length - 1] ?? "");
  const preWeeks = firstIdx < 0 ? [] : all.slice(Math.max(0, firstIdx - preN), firstIdx);
  const postWeeks = lastIdx < 0 ? [] : all.slice(lastIdx + 1, lastIdx + 1 + postN);

  const skuById = new Map(w.skus.map((s) => [s.id, s]));
  const promotedSkuIds = [...new Set(lines.filter((l) => l.skuId !== null).map((l) => l.skuId as Id))];
  const brandIds = new Set(promotedSkuIds.map((id) => skuById.get(id)?.brandId));
  const parentOf = (skuId: Id) => w.categories.find((c) => c.id === skuById.get(skuId)?.categoryId)?.parentId ?? null;
  const parents = new Set(promotedSkuIds.map(parentOf));
  const spanFrom = preWeeks[0] ?? p.start;
  const spanTo = postWeeks[postWeeks.length - 1] ?? p.end;
  const busy = promotedAt(w, p.partnerId, spanFrom, addDays(spanTo, 6));
  const controlSkuIds = w.skus.filter((s) => parents.has(parentOf(s.id)) && !brandIds.has(s.brandId) && !busy.has(s.id)).map((s) => s.id);
  const controlMean = (weeks: string[]) => mean(controlSkuIds.map((id) => mean(unitsBy(rows, id, weeks))));
  const cPre = controlMean(preWeeks);
  const seasonalIndex = controlSkuIds.length > 0 && cPre > 0 ? controlMean(windowWeeks) / cPre : 1;
  const postSeasonalIndex = controlSkuIds.length > 0 && cPre > 0 && postWeeks.length > 0 ? controlMean(postWeeks) / cPre : 1;

  const skus: SkuUplift[] = promotedSkuIds.map((skuId) => {
    const pre = mean(unitsBy(rows, skuId, preWeeks));
    const baselinePerWeek = pre * seasonalIndex;
    const baselineUnits = baselinePerWeek * windowWeeks.length;
    const actualUnits = sum(unitsBy(rows, skuId, windowWeeks));
    const postBase = pre * postSeasonalIndex * postWeeks.length;
    const dipUnits = Math.max(0, postBase - sum(unitsBy(rows, skuId, postWeeks)));
    return { skuId, baselinePerWeek: round(baselinePerWeek, 2), baselineUnits: round(baselineUnits, 2), actualUnits, incrementalUnits: round(actualUnits - baselineUnits, 2), upliftPct: baselineUnits > 0 ? round(actualUnits / baselineUnits - 1, 4) : 0, dipUnits: round(dipUnits, 2) };
  });

  const sisters = w.skus.filter((s) => brandIds.has(s.brandId) && !promotedSkuIds.includes(s.id)).map((s) => s.id);
  const lossBy = sisters.map((skuId) => {
    const base = mean(unitsBy(rows, skuId, preWeeks)) * seasonalIndex * windowWeeks.length;
    return { skuId, loss: Math.max(0, base - sum(unitsBy(rows, skuId, windowWeeks))) };
  });
  const cannibalisedUnits = round(sum(lossBy.map((x) => x.loss)), 2);
  const baselineUnits = round(sum(skus.map((s) => s.baselineUnits)), 2);
  const actualUnits = sum(skus.map((s) => s.actualUnits));
  const grossIncrementalUnits = round(actualUnits - baselineUnits, 2);
  const dipUnits = round(sum(skus.map((s) => s.dipUnits)), 2);
  const netIncrementalUnits = round(grossIncrementalUnits - cannibalisedUnits - dipUnits, 2);

  const marginOf = (skuId: Id) => {
    const s = skuById.get(skuId);
    return s === undefined ? 0 : s.listPrice - s.unitCost;
  };
  const priceOf = (skuId: Id) => skuById.get(skuId)?.listPrice ?? 0;
  // Unit economics of the net incremental: weighted by each promoted SKU's gross incremental (or baseline when none).
  const weights = skus.map((s) => Math.max(0, s.incrementalUnits));
  const wsum = sum(weights) > 0 ? sum(weights) : sum(skus.map((s) => s.baselineUnits));
  const share = (i: number) => (wsum > 0 ? (sum(weights) > 0 ? weights[i] : skus[i].baselineUnits) / wsum : 0);
  const avgMargin = sum(skus.map((s, i) => share(i) * marginOf(s.skuId)));
  const avgPrice = sum(skus.map((s, i) => share(i) * priceOf(s.skuId)));
  const spend = sum(lines.map((l) => l.plannedSpend));
  const incrementalMargin = round(netIncrementalUnits * avgMargin, 2);

  // Attribution: price-off is credited with the lift its depth explains (elasticity × discount ÷ list price, per SKU,
  // never more than that SKU's own lift); every other mechanic shares the rest of the lift in proportion to spend.
  // With no other mechanic, price-off takes all of it. Net effects (cannibalisation, dip) scale every share alike.
  const spendBy = new Map<Id, number>();
  for (const l of lines) spendBy.set(l.mechanicId, (spendBy.get(l.mechanicId) ?? 0) + l.plannedSpend);
  const priceMechs = [...spendBy.keys()].filter((m) => SKU_PRICE_MECHANICS.has(m));
  const otherSpend = sum([...spendBy.entries()].filter(([m]) => !SKU_PRICE_MECHANICS.has(m)).map(([, v]) => v));
  const priceCredit = sum(lines.filter((l) => SKU_PRICE_MECHANICS.has(l.mechanicId) && l.skuId !== null).map((l) => {
    const s = skus.find((x) => x.skuId === l.skuId);
    const sku = skuById.get(l.skuId as Id);
    return s === undefined || sku === undefined ? 0 : Math.min(Math.max(0, s.incrementalUnits), s.baselineUnits * elasticity * (l.unitRate / sku.listPrice));
  }));
  const grossPos = Math.max(0, grossIncrementalUnits);
  const priceShare = priceMechs.length === 0 ? 0 : otherSpend > 0 ? Math.min(grossPos, priceCredit) : grossPos;
  const netShare = grossPos > 0 ? netIncrementalUnits / grossPos : 0;
  const byMechanic: MechanicReturn[] = [...spendBy.entries()].map(([mechanicId, spendM]) => {
    const grossM = SKU_PRICE_MECHANICS.has(mechanicId) ? priceShare / priceMechs.length : otherSpend > 0 ? ((grossPos - priceShare) * spendM) / otherSpend : 0;
    const inc = round(grossM * netShare, 2);
    const margin = round(inc * avgMargin, 2);
    return { mechanicId, spend: spendM, incrementalUnits: inc, incrementalMargin: margin, roi: spendM > 0 ? round((margin - spendM) / spendM, 4) : 0, casesPerThousand: spendM > 0 ? round((inc / spendM) * 1000, 2) : 0 };
  });

  return {
    promotionId: p.id,
    partnerId: p.partnerId,
    windowWeeks,
    preWeeks,
    postWeeks,
    controlSkuIds,
    seasonalIndex: round(seasonalIndex, 4),
    postSeasonalIndex: round(postSeasonalIndex, 4),
    skus,
    baselineUnits,
    actualUnits,
    grossIncrementalUnits,
    cannibalisedSkuIds: lossBy.filter((x) => x.loss > 0).map((x) => x.skuId),
    cannibalisedUnits,
    dipUnits,
    netIncrementalUnits,
    upliftPct: baselineUnits > 0 ? round(grossIncrementalUnits / baselineUnits, 4) : 0,
    netUpliftPct: baselineUnits > 0 ? round(netIncrementalUnits / baselineUnits, 4) : 0,
    spend,
    incrementalRevenue: round(netIncrementalUnits * avgPrice, 2),
    incrementalMargin,
    roi: spend > 0 ? round((incrementalMargin - spend) / spend, 4) : 0,
    byMechanic
  };
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 59 passed in `src/domain/engines` (uplift 7 added); 353 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/uplift.ts src/domain/engines/uplift.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): post-event uplift review with baseline, cannibalisation, dip and ROI by mechanic" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Pre-event forecast and P&L from learned mechanic returns

**Files:**
- Create: `src/domain/engines/forecast.ts`
- Test: `src/domain/engines/forecast.test.ts`

**Interfaces:**
- Consumes: `upliftReview`, types `UpliftReview`, `UpliftWorld` (Task 5 `./uplift`); `round`, `sum`, `weekInWindow` (Task 1); `addDays` (`@/lib/time`); `Id` (`@/domain/types`).
- Produces: `type ForecastWorld = UpliftWorld`; `type ReturnSource = "comparable" | "principal" | "portfolio" | "none"`; `FORECAST_RANGE: Record<ReturnSource, number>` (0.2 / 0.3 / 0.4 / 0); `interface LearnedReturn { mechanicId; casesPerThousand; source: ReturnSource; promotionIds: Id[] }`; `interface Range { low; point; high }`; `interface Forecast { promotionId; windowWeeks; baselineSource: "last_year" | "recent"; baselineUnits; drivers: { season; weather; lastCycle }; byMechanic: Array<{ mechanicId; spend; casesPerThousand; source; incremental: Range }>; incrementalUnits: Range; volume: Range; upliftPct: Range; spend; incrementalRevenue: Range; incrementalMargin: Range; roi: Range }`; `reviewablePromotionIds(w, asOf): Id[]`; `pooledReturns(reviews: readonly Pick<UpliftReview, "promotionId" | "byMechanic">[]): Map<Id, { casesPerThousand; promotionIds }>`; `learnReturns(w, promotionId, asOf): LearnedReturn[]`; `forecastPromotion(w, promotionId, opts: { asOf; weatherFactor?; returns? }): Forecast`.

- [ ] **Step 1: Write the failing test**

`src/domain/engines/forecast.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { FORECAST_RANGE, forecastPromotion, learnReturns, pooledReturns, reviewablePromotionIds } from "./forecast";

const NOW = "2026-09-24T09:00:00+04:00";

describe("learned returns", () => {
  it("pools incremental cases per AED 1,000 over reviews (Σ incremental ÷ Σ spend)", () => {
    const m = (mechanicId: string, spend: number, incrementalUnits: number) => ({ mechanicId, spend, incrementalUnits, incrementalMargin: 0, roi: 0, casesPerThousand: 0 });
    const pooled = pooledReturns([
      { promotionId: "A", byMechanic: [m("mech-display", 100_000, 2_000), m("mech-flyer", 10_000, 100)] },
      { promotionId: "B", byMechanic: [m("mech-display", 50_000, 400)] }
    ]);
    expect(pooled.get("mech-display")).toEqual({ casesPerThousand: 16, promotionIds: ["A", "B"] });
    expect(pooled.get("mech-flyer")).toEqual({ casesPerThousand: 10, promotionIds: ["A"] });
  });
  it("reviews only promotions that ran and ended before the forecast date", () => {
    expect(reviewablePromotionIds(buildSeedWorld(), NOW)).toEqual(["PRM-2026-0131", "PRM-2026-0133", "PRM-2026-0135", "PRM-2026-0137", "PRM-2026-0142", "PRM-2026-0144", "PRM-2026-0145", "PRM-2026-0147"]);
  });
  it("learns Ramadan Hydration's returns from Summer Chill, and free goods from the brand owner's Souqline bulk deal", () => {
    expect(learnReturns(buildSeedWorld(), "PRM-2027-0007", NOW)).toEqual([
      { mechanicId: "mech-display", casesPerThousand: 21.35, source: "comparable", promotionIds: ["PRM-2026-0142"] },
      { mechanicId: "mech-price-off", casesPerThousand: 15.97, source: "comparable", promotionIds: ["PRM-2026-0142"] },
      { mechanicId: "mech-foc", casesPerThousand: 10.94, source: "principal", promotionIds: ["PRM-2026-0145"] }
    ]);
  });
  it("falls back from comparable to the brand owner, then to the whole portfolio", () => {
    const r = learnReturns(buildSeedWorld(), "PRM-2026-0174", NOW);
    expect(r.map((x) => [x.mechanicId, x.source, x.promotionIds])).toEqual([
      ["mech-price-off", "principal", ["PRM-2026-0135"]],
      ["mech-sampling", "portfolio", ["PRM-2026-0137", "PRM-2026-0147"]],
      ["mech-loyalty", "principal", ["PRM-2026-0135"]]
    ]);
    expect(FORECAST_RANGE).toEqual({ comparable: 0.2, principal: 0.3, portfolio: 0.4, none: 0 });
  });
});

describe("forecastPromotion for Ramadan Hydration 2027", () => {
  const f = forecastPromotion(buildSeedWorld(), "PRM-2027-0007", { asOf: NOW });
  it("builds the baseline from the same 5 weeks last year (22,191 cases); the season adds 14.7% over the clean run-rate", () => {
    expect([f.windowWeeks, f.baselineSource, f.baselineUnits]).toEqual([5, "last_year", 22_191]);
    expect(f.drivers).toEqual({ season: 0.1469, weather: 1, lastCycle: 0.4638 });
  });
  it("forecasts 8,059–12,526 incremental cases (point 10,293): display 5,380, price-off 3,162, free goods 1,750", () => {
    expect(f.byMechanic.map((m) => [m.mechanicId, m.spend, m.incremental.point])).toEqual([["mech-display", 252_000, 5_380.2], ["mech-price-off", 198_000, 3_162.06], ["mech-foc", 160_000, 1_750.4]]);
    expect(f.incrementalUnits).toEqual({ low: 8_059.09, point: 10_292.66, high: 12_526.23 });
    expect(f.volume.point).toBe(32_483.66);
    expect(f.upliftPct).toEqual({ low: 0.3632, point: 0.4638, high: 0.5645 });
  });
  it("gives the pre-event P&L on AED 610,000 of spend", () => {
    expect(f.spend).toBe(610_000);
    expect(f.incrementalRevenue.point).toBe(504_949.52);
    expect(f.incrementalMargin).toEqual({ low: 131_790.8, point: 168_316.51, high: 204_842.22 });
    expect(f.roi).toEqual({ low: -0.7839, point: -0.7241, high: -0.6642 });
  });
  it("scales the baseline by the weather factor", () => {
    const hot = forecastPromotion(buildSeedWorld(), "PRM-2027-0007", { asOf: NOW, weatherFactor: 1.1 });
    expect([hot.baselineUnits, hot.drivers.weather, hot.upliftPct.point]).toEqual([24_410.1, 1.1, 0.4217]);
  });
  it("uses the clean run-rate when last year's window is not in the sell-out history", () => {
    const w = buildSeedWorld();
    const p = w.promotions.find((x) => x.id === "PRM-2026-0172");
    if (p === undefined) throw new Error("seed");
    p.start = "2026-09-01T00:00:00+04:00";
    p.end = "2026-09-14T00:00:00+04:00";
    const r = forecastPromotion(w, p.id, { asOf: NOW });
    expect([r.baselineSource, r.windowWeeks, r.baselineUnits, r.drivers.season]).toEqual(["recent", 2, 2_799.45, 0]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/domain/engines/forecast.test.ts`
Expected: FAIL — `Failed to resolve import "./forecast"`.

- [ ] **Step 3: Implement `forecast.ts`**

Check while typing: 252 × 21.35 = 5,380.2; 198 × 15.97 = 3,162.06; 160 × 10.94 = 1,750.4; point 10,292.66; low 5,380.2 × 0.8 + 3,162.06 × 0.8 + 1,750.4 × 0.7 = 8,059.09.

`src/domain/engines/forecast.ts`:
```ts
// Pre-event forecast and P&L (F1 rules half): seasonal baseline from last year's sell-out × a weather factor,
// plus the incremental cases each mechanic returned per AED 1,000 in past reviews → a volume and uplift range and ROI.
import type { Id } from "@/domain/types";
import { addDays } from "@/lib/time";
import { round, sum, weekInWindow } from "./common";
import { upliftReview, type UpliftReview, type UpliftWorld } from "./uplift";

export type ForecastWorld = UpliftWorld;

/** How far the learned return comes from: the same brand owner × partner, the same brand owner, or anywhere. */
export type ReturnSource = "comparable" | "principal" | "portfolio" | "none";

/** Half-width of the range around the point forecast, by how close the evidence is. */
export const FORECAST_RANGE: Record<ReturnSource, number> = { comparable: 0.2, principal: 0.3, portfolio: 0.4, none: 0 };

export interface LearnedReturn {
  mechanicId: Id;
  casesPerThousand: number;
  source: ReturnSource;
  /** Reviews the figure comes from. */
  promotionIds: Id[];
}

export interface Range {
  low: number;
  point: number;
  high: number;
}

export interface Forecast {
  promotionId: Id;
  windowWeeks: number;
  /** "last_year": same window 52 weeks earlier; "recent": the clean run-rate (no history for the window). */
  baselineSource: "last_year" | "recent";
  baselineUnits: number;
  drivers: {
    /** Last year's window ÷ the clean run-rate − 1 (e.g. 0.12 = the season adds 12%). */
    season: number;
    /** Multiplier from the weather integration; 1 = no adjustment (the caller labels a fallback as a demo value). */
    weather: number;
    /** Point incremental ÷ baseline, from the learned returns (the "last cycle" driver). */
    lastCycle: number;
  };
  byMechanic: Array<{ mechanicId: Id; spend: number; casesPerThousand: number; source: ReturnSource; incremental: Range }>;
  incrementalUnits: Range;
  volume: Range;
  upliftPct: Range;
  spend: number;
  incrementalRevenue: Range;
  incrementalMargin: Range;
  roi: Range;
}

/** Promotions that have run and ended by asOf, with a partner sell-out series to review. */
export function reviewablePromotionIds(w: ForecastWorld, asOf: string): Id[] {
  return w.promotions.filter((p) => (p.status === "approved" || p.status === "closed") && addDays(p.end, 1) <= asOf && w.promotionLines.some((l) => l.promotionId === p.id && l.skuId !== null)).map((p) => p.id);
}

/** Incremental cases per AED 1,000 by mechanic, pooled over reviews (Σ incremental ÷ Σ spend). */
export function pooledReturns(reviews: readonly Pick<UpliftReview, "promotionId" | "byMechanic">[]): Map<Id, { casesPerThousand: number; promotionIds: Id[] }> {
  const acc = new Map<Id, { inc: number; spend: number; ids: Id[] }>();
  for (const r of reviews)
    for (const m of r.byMechanic) {
      const a = acc.get(m.mechanicId) ?? { inc: 0, spend: 0, ids: [] };
      a.inc += m.incrementalUnits;
      a.spend += m.spend;
      a.ids.push(r.promotionId);
      acc.set(m.mechanicId, a);
    }
  return new Map([...acc.entries()].map(([k, a]) => [k, { casesPerThousand: a.spend > 0 ? round((a.inc / a.spend) * 1000, 2) : 0, promotionIds: a.ids }]));
}

/** Learns each mechanic's return from the closest reviews available before asOf. */
export function learnReturns(w: ForecastWorld, promotionId: Id, asOf: string): LearnedReturn[] {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const ids = reviewablePromotionIds(w, asOf).filter((id) => id !== p.id);
  const reviews = ids.map((id) => upliftReview(w, id));
  const promo = (id: Id) => w.promotions.find((x) => x.id === id);
  const tiers: Array<[ReturnSource, UpliftReview[]]> = [
    ["comparable", reviews.filter((r) => promo(r.promotionId)?.principalId === p.principalId && r.partnerId === p.partnerId)],
    ["principal", reviews.filter((r) => promo(r.promotionId)?.principalId === p.principalId)],
    ["portfolio", reviews]
  ];
  const pooled = tiers.map(([source, rs]) => [source, pooledReturns(rs)] as const);
  const mechanics = [...new Set(w.promotionLines.filter((l) => l.promotionId === p.id).map((l) => l.mechanicId))];
  return mechanics.map((mechanicId) => {
    for (const [source, map] of pooled) {
      const hit = map.get(mechanicId);
      if (hit !== undefined) return { mechanicId, casesPerThousand: hit.casesPerThousand, source, promotionIds: hit.promotionIds };
    }
    return { mechanicId, casesPerThousand: 0, source: "none" as const, promotionIds: [] };
  });
}

const range = (point: number, r: number): Range => ({ low: round(point * (1 - r), 2), point: round(point, 2), high: round(point * (1 + r), 2) });
const addRanges = (xs: Range[]): Range => ({ low: round(sum(xs.map((x) => x.low)), 2), point: round(sum(xs.map((x) => x.point)), 2), high: round(sum(xs.map((x) => x.high)), 2) });
const scale = (x: Range, k: number): Range => ({ low: round(x.low * k, 2), point: round(x.point * k, 2), high: round(x.high * k, 2) });

export function forecastPromotion(w: ForecastWorld, promotionId: Id, opts: { asOf: string; weatherFactor?: number; returns?: LearnedReturn[] }): Forecast {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const skuIds = [...new Set(lines.filter((l) => l.skuId !== null).map((l) => l.skuId as Id))];
  const rows = w.sellOut.filter((r) => r.partnerId === p.partnerId && skuIds.includes(r.skuId) && r.weekStart < opts.asOf);
  const weeks = [...new Set(w.sellOut.filter((r) => r.partnerId === p.partnerId).map((r) => r.weekStart))].sort();
  // Window length in Mondays; last year's window is the same dates 364 days earlier (same weekdays).
  let windowWeeks = 0;
  for (let d = p.start; d <= p.end; d = addDays(d, 1)) if (new Date(Date.parse(d)).getUTCDay() === 0) windowWeeks += 1;
  const lyStart = addDays(p.start, -364);
  const lyEnd = addDays(p.end, -364);
  const lyWeeks = weeks.filter((wk) => weekInWindow(wk, lyStart, lyEnd) && wk < opts.asOf);
  // Clean run-rate: every week before asOf in which none of these SKUs was on promotion at this partner.
  const promoted = w.promotions.filter((x) => x.id !== p.id && x.partnerId === p.partnerId && (x.status === "approved" || x.status === "closed") && w.promotionLines.some((l) => l.promotionId === x.id && l.skuId !== null && skuIds.includes(l.skuId)));
  const recentWeeks = weeks.filter((wk) => wk < opts.asOf && !promoted.some((x) => weekInWindow(wk, x.start, x.end)));
  const perWeek = (ws: string[]) => (ws.length === 0 ? 0 : sum(rows.filter((r) => ws.includes(r.weekStart)).map((r) => r.units)) / ws.length);
  const baselineSource: Forecast["baselineSource"] = lyWeeks.length >= 2 ? "last_year" : "recent";
  const recent = perWeek(recentWeeks);
  const seasonal = baselineSource === "last_year" ? perWeek(lyWeeks) : recent;
  const weather = opts.weatherFactor ?? 1;
  const baselineUnits = round(seasonal * windowWeeks * weather, 2);

  const learned = opts.returns ?? learnReturns(w, p.id, opts.asOf);
  const spendBy = new Map<Id, number>();
  for (const l of lines) spendBy.set(l.mechanicId, (spendBy.get(l.mechanicId) ?? 0) + l.plannedSpend);
  const byMechanic = [...spendBy.entries()].map(([mechanicId, spend]) => {
    const r = learned.find((x) => x.mechanicId === mechanicId) ?? { casesPerThousand: 0, source: "none" as const };
    return { mechanicId, spend, casesPerThousand: r.casesPerThousand, source: r.source, incremental: range((spend / 1000) * r.casesPerThousand, FORECAST_RANGE[r.source]) };
  });
  const incrementalUnits = addRanges(byMechanic.map((m) => m.incremental));

  const skuById = new Map(w.skus.map((s) => [s.id, s]));
  const baseBySku = skuIds.map((id) => sum(rows.filter((r) => r.skuId === id && (baselineSource === "last_year" ? lyWeeks : recentWeeks).includes(r.weekStart)).map((r) => r.units)));
  const totalBase = sum(baseBySku);
  const avg = (f: (id: Id) => number) => (totalBase > 0 ? sum(skuIds.map((id, i) => (baseBySku[i] / totalBase) * f(id))) : 0);
  const avgPrice = avg((id) => skuById.get(id)?.listPrice ?? 0);
  const avgMargin = avg((id) => {
    const s = skuById.get(id);
    return s === undefined ? 0 : s.listPrice - s.unitCost;
  });
  const spend = sum(lines.map((l) => l.plannedSpend));
  const incrementalMargin = scale(incrementalUnits, avgMargin);
  const roiOf = (m: number) => (spend > 0 ? round((m - spend) / spend, 4) : 0);
  return {
    promotionId: p.id,
    windowWeeks,
    baselineSource,
    baselineUnits,
    drivers: { season: recent > 0 ? round(seasonal / recent - 1, 4) : 0, weather, lastCycle: baselineUnits > 0 ? round(incrementalUnits.point / baselineUnits, 4) : 0 },
    byMechanic,
    incrementalUnits,
    volume: { low: round(baselineUnits + incrementalUnits.low, 2), point: round(baselineUnits + incrementalUnits.point, 2), high: round(baselineUnits + incrementalUnits.high, 2) },
    upliftPct: baselineUnits > 0 ? { low: round(incrementalUnits.low / baselineUnits, 4), point: round(incrementalUnits.point / baselineUnits, 4), high: round(incrementalUnits.high / baselineUnits, 4) } : { low: 0, point: 0, high: 0 },
    spend,
    incrementalRevenue: scale(incrementalUnits, avgPrice),
    incrementalMargin,
    roi: { low: roiOf(incrementalMargin.low), point: roiOf(incrementalMargin.point), high: roiOf(incrementalMargin.high) }
  };
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 68 passed in `src/domain/engines` (forecast 9 added); 362 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/forecast.ts src/domain/engines/forecast.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): pre-event forecast and P&L from learned mechanic returns" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Funds risk score, bounce predictor and the rules verdict

**Files:**
- Create: `src/domain/engines/fundsRisk.ts`, `src/domain/engines/bounce.ts`, `src/domain/engines/rulesVerdict.ts`
- Test: `src/domain/engines/fundsRisk.test.ts`, `src/domain/engines/bounce.test.ts`, `src/domain/engines/rulesVerdict.test.ts`

**Interfaces:**
- Consumes: `clamp`, `pct`, `round`, `sum` (Task 1); `envelopeWithPlan`, `DEFAULT_ENVELOPE_THRESHOLDS`, types `EnvelopePosition`, `EnvelopeThresholds`, `EnvelopeWorld` (Task 1 `./envelope`); type `AuthorityDecision` (Task 1 `./authority`); `Id`, `World` (`@/domain/types`).
- Produces:
  - `fundsRisk.ts`: `type FundsRiskWorld = EnvelopeWorld & Pick<World, "supportEnvelopes" | "disputes">`; `FUNDS_RISK_WEIGHTS = { inflation: 0.4, headroom: 0.4, disputes: 0.2 }`; `FUNDS_RISK_SCALE = { inflationMax: 0.5, headroomFrom: 0.8, headroomTo: 1, disputeRateMax: 0.1 }`; `type RiskBand = "low" | "medium" | "high"`; `interface FundsRiskInput { requestInflation; utilisationAfter; disputeRate }`; `interface FundsRisk { score; band; components: { inflation; headroom; disputes }; facts: { requestInflationPct; utilisationAfterPct; disputeRatePct } }`; `riskBand(score)`; `fundsRiskScore(i)`; `requestHistory(w, partnerId, excludeId?)`; `disputeRate(w, partnerId)`; `fundsRiskForPromotion(w, promotionId, thresholds?)`.
  - `bounce.ts`: `type BounceWorld = Pick<World, "promotions" | "promotionLines" | "skus">`; `type BounceCode = "missing_field" | "store_without_target" | "spend_outlier" | "mechanic_mismatch"`; `interface BounceFlag { code; severity: "blocking" | "advisory"; message; refs: Id[] }`; `interface BounceReport { flags; storesWithoutTargets: Id[]; willBounce }`; `SKU_MECHANICS`, `TARGETED_STORE_MECHANICS`, `OUTLIER_HIGH = 2`, `OUTLIER_LOW = 0.25`; `predictBounce(w, promotionId): BounceReport`.
  - `rulesVerdict.ts`: `type RulesVerdict = "approve" | "approve_with_note" | "hold"`; `interface RulesVerdictInput { envelope: EnvelopePosition; risk: FundsRisk; bounce: BounceReport; authority: AuthorityDecision; partnerName: string; thresholds? }`; `interface RulesVerdictResult { verdict; holds: string[]; notes: string[]; label: "Approve" | "Approve with note" | "Hold" }`; `rulesVerdict(i)`.

- [ ] **Step 1: Write the failing tests**

`src/domain/engines/fundsRisk.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { disputeRate, FUNDS_RISK_WEIGHTS, fundsRiskForPromotion, fundsRiskScore, requestHistory, riskBand } from "./fundsRisk";

describe("fundsRiskScore", () => {
  it("weights inflation 0.4, headroom 0.4, disputes 0.2 and saturates each component", () => {
    expect(FUNDS_RISK_WEIGHTS.inflation + FUNDS_RISK_WEIGHTS.headroom + FUNDS_RISK_WEIGHTS.disputes).toBeCloseTo(1, 10);
    expect(fundsRiskScore({ requestInflation: 0, utilisationAfter: 0.8, disputeRate: 0 }).score).toBe(0);
    expect(fundsRiskScore({ requestInflation: 0.6, utilisationAfter: 1.2, disputeRate: 0.3 })).toMatchObject({ score: 100, band: "high", components: { inflation: 1, headroom: 1, disputes: 1 } });
    expect(fundsRiskScore({ requestInflation: 0.25, utilisationAfter: 0.9, disputeRate: 0.05 })).toMatchObject({ score: 50, components: { inflation: 0.5, headroom: 0.5, disputes: 0.5 } });
  });
  it("bands at 34 and 67", () => {
    expect([riskBand(33), riskBand(34), riskBand(66), riskBand(67)]).toEqual(["low", "medium", "medium", "high"]);
  });
});

describe("funds risk on the seed", () => {
  const w = buildSeedWorld();
  it("finds Palmgate requests ran 18% above approved (2,513,400 ÷ 2,130,000)", () => {
    const h = requestHistory(w, "rp-palmgate", "PRM-2027-0007");
    expect([h.requested, h.approved]).toEqual([2_513_400, 2_130_000]);
    expect(h.ratio).toBeCloseTo(1.18, 10);
  });
  it("finds Palmgate's line disputes are 1.2% of what it claimed (10,200 of 842,450)", () => {
    const d = disputeRate(w, "rp-palmgate");
    expect([d.disputed, d.claimed]).toEqual([10_200, 842_450]);
    expect(d.rate).toBeCloseTo(0.0121, 4);
  });
  it("scores Ramadan Hydration 51 of 100 (medium) with the facts the AI line quotes", () => {
    expect(fundsRiskForPromotion(w, "PRM-2027-0007")).toEqual({ score: 51, band: "medium", components: { inflation: 0.36, headroom: 0.8542, disputes: 0.1211 }, facts: { requestInflationPct: 18, utilisationAfterPct: 97, disputeRatePct: 1 } });
  });
});
```

`src/domain/engines/bounce.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { predictBounce } from "./bounce";

describe("predictBounce", () => {
  it("flags Ramadan Hydration's two stores without targets, the missing agreement and (advisory) the partner's commitment", () => {
    const r = predictBounce(buildSeedWorld(), "PRM-2027-0007");
    expect(r.storesWithoutTargets).toEqual(["st-pg-al-ain", "st-pg-rak"]);
    expect(r.flags.map((f) => [f.code, f.severity, f.refs[0]])).toEqual([
      ["missing_field", "blocking", "proposalAgreedAt"],
      ["missing_field", "advisory", "partnerCommitment"],
      ["store_without_target", "blocking", "st-pg-al-ain"],
      ["store_without_target", "blocking", "st-pg-rak"]
    ]);
    expect(r.willBounce).toBe(true);
  });
  it("clears once Rania records the agreement, Palmgate's slots and the two targets", () => {
    const w = buildSeedWorld();
    const p = w.promotions.find((x) => x.id === "PRM-2027-0007");
    if (p === undefined) throw new Error("seed");
    p.partnerCommitment = "14 gondola ends";
    p.proposalAgreedAt = "2026-09-24T11:00:00+04:00";
    for (const l of w.promotionLines) if (l.promotionId === p.id && l.mechanicId === "mech-display" && l.targetQty === null) l.targetQty = 600;
    expect(predictBounce(w, p.id)).toEqual({ flags: [], storesWithoutTargets: [], willBounce: false });
  });
  it("marks a spend far from similar promotions as advisory", () => {
    const r = predictBounce(buildSeedWorld(), "PRM-2026-0158");
    const outlier = r.flags.find((f) => f.code === "spend_outlier");
    expect(outlier).toMatchObject({ severity: "advisory", message: "Planned spend is far from the AED 170,000 median of similar promotions.", refs: ["PRM-2026-0131", "PRM-2026-0135", "PRM-2026-0144", "PRM-2026-0147"] });
  });
  it("catches mechanic mismatches: a SKU of another brand, free goods off unit cost, display with no store", () => {
    const w = buildSeedWorld();
    const lines = w.promotionLines.filter((l) => l.promotionId === "PRM-2027-0007");
    lines[14].skuId = "sku-oc-ss150";
    lines[17].unitRate = 39;
    lines[0].storeId = null;
    const codes = predictBounce(w, "PRM-2027-0007").flags.filter((f) => f.code === "mechanic_mismatch").map((f) => [f.message, f.refs[0]]);
    expect(codes).toEqual([
      ["Display support is planned per store.", "PRM-2027-0007-L1"],
      ["The SKU belongs to another brand.", "PRM-2027-0007-L15"],
      ["Free goods must be valued at the SKU's unit cost.", "PRM-2027-0007-L18"]
    ]);
  });
  it("requires lines and stores", () => {
    const w = buildSeedWorld();
    w.promotionLines = w.promotionLines.filter((l) => l.promotionId !== "PRM-2026-0174");
    const p = w.promotions.find((x) => x.id === "PRM-2026-0174");
    if (p === undefined) throw new Error("seed");
    p.storeIds = [];
    expect(predictBounce(w, p.id).flags.map((f) => f.refs[0])).toEqual(["proposalAgreedAt", "partnerCommitment", "lines", "storeIds"]);
  });
});
```

`src/domain/engines/rulesVerdict.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { authorityForPromotion } from "./authority";
import { predictBounce, type BounceReport } from "./bounce";
import { envelopeWithPlan, type EnvelopePosition } from "./envelope";
import { fundsRiskForPromotion, fundsRiskScore } from "./fundsRisk";
import { rulesVerdict } from "./rulesVerdict";

const w = buildSeedWorld();
const rh = w.promotions.find((p) => p.id === "PRM-2027-0007");
if (rh === undefined) throw new Error("seed");
const env = envelopeWithPlan(rh, w.supportEnvelopes, w);
const risk = fundsRiskForPromotion(w, rh.id);
const authority = authorityForPromotion(rh, w);
const clean: BounceReport = { flags: [], storesWithoutTargets: [], willBounce: false };
const at = (utilisationWithPreview: number): EnvelopePosition => ({ ...env, utilisationWithPreview });

describe("rulesVerdict", () => {
  it("says Approve with note for Ramadan Hydration once it is clean: 97% of the envelope and Palmgate's 18%", () => {
    expect(rulesVerdict({ envelope: env, risk, bounce: clean, authority, partnerName: "Palmgate" })).toEqual({
      verdict: "approve_with_note",
      label: "Approve with note",
      holds: [],
      notes: ["This plan takes the envelope to 97% of its cap.", "Palmgate requests have historically run 18% above what was approved."]
    });
  });
  it("holds while blocking bounce flags remain", () => {
    const r = rulesVerdict({ envelope: env, risk, bounce: predictBounce(w, rh.id), authority, partnerName: "Palmgate" });
    expect(r.verdict).toBe("hold");
    expect(r.holds).toEqual(["3 issues would get it sent back."]);
    expect(r.notes).toContain("1 advisory flag from the bounce check.");
  });
  it("holds above the cap and notes from the warn share, both boundaries inclusive of the warn line", () => {
    const low = fundsRiskScore({ requestInflation: 0, utilisationAfter: 0.5, disputeRate: 0 });
    expect(rulesVerdict({ envelope: at(1.0001), risk: low, bounce: clean, authority, partnerName: "Palmgate" }).holds).toEqual(["The envelope would be at 100% of its cap."]);
    expect(rulesVerdict({ envelope: at(1), risk: low, bounce: clean, authority, partnerName: "Palmgate" }).verdict).toBe("approve_with_note");
    expect(rulesVerdict({ envelope: at(0.9), risk: low, bounce: clean, authority, partnerName: "Palmgate" }).verdict).toBe("approve_with_note");
    expect(rulesVerdict({ envelope: at(0.8999), risk: low, bounce: clean, authority, partnerName: "Palmgate" })).toMatchObject({ verdict: "approve", label: "Approve", notes: [] });
  });
  it("holds on high funds risk", () => {
    const high = fundsRiskScore({ requestInflation: 0.5, utilisationAfter: 1, disputeRate: 0 });
    expect(rulesVerdict({ envelope: at(0.5), risk: high, bounce: clean, authority, partnerName: "Palmgate" }).holds).toEqual(["Funds risk is high (80/100)."]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/engines/fundsRisk.test.ts src/domain/engines/bounce.test.ts src/domain/engines/rulesVerdict.test.ts`
Expected: FAIL — `Failed to resolve import "./fundsRisk"` (and `"./bounce"`, `"./rulesVerdict"`).

- [ ] **Step 3: Implement `fundsRisk.ts`, `bounce.ts` and `rulesVerdict.ts`**

Check while typing: Ramadan risk = 100 × (0.4 × 0.18 ÷ 0.5 + 0.4 × (0.97083 − 0.8) ÷ 0.2 + 0.2 × 0.01211 ÷ 0.1) = 100 × (0.144 + 0.34167 + 0.02422) = 51.

`src/domain/engines/fundsRisk.ts`:
```ts
// Funds risk score (F2 rules half): the partner's request inflation, envelope headroom after the plan, dispute rate.
import type { Id, World } from "@/domain/types";
import { clamp, pct, round, sum } from "./common";
import { envelopeWithPlan, type EnvelopeThresholds, type EnvelopeWorld } from "./envelope";

export type FundsRiskWorld = EnvelopeWorld & Pick<World, "supportEnvelopes" | "disputes">;

/** Stated weights (sum to 1) and the level at which each component saturates. */
export const FUNDS_RISK_WEIGHTS = { inflation: 0.4, headroom: 0.4, disputes: 0.2 } as const;
export const FUNDS_RISK_SCALE = { inflationMax: 0.5, headroomFrom: 0.8, headroomTo: 1, disputeRateMax: 0.1 } as const;

export type RiskBand = "low" | "medium" | "high";

export interface FundsRiskInput {
  /** Σ requested ÷ Σ approved − 1 over the partner's decided promotions, e.g. 0.18. */
  requestInflation: number;
  /** Envelope utilisation with this plan, e.g. 0.9708. */
  utilisationAfter: number;
  /** Disputed value ÷ claimed value over the partner's claims. */
  disputeRate: number;
}

export interface FundsRisk {
  /** 0–100. */
  score: number;
  band: RiskBand;
  components: { inflation: number; headroom: number; disputes: number };
  /** Whole percents for the one-line explanation, inserted by code. */
  facts: { requestInflationPct: number; utilisationAfterPct: number; disputeRatePct: number };
}

export function riskBand(score: number): RiskBand {
  return score >= 67 ? "high" : score >= 34 ? "medium" : "low";
}

export function fundsRiskScore(i: FundsRiskInput): FundsRisk {
  const s = FUNDS_RISK_SCALE;
  const components = {
    inflation: round(clamp(i.requestInflation / s.inflationMax, 0, 1), 4),
    headroom: round(clamp((i.utilisationAfter - s.headroomFrom) / (s.headroomTo - s.headroomFrom), 0, 1), 4),
    disputes: round(clamp(i.disputeRate / s.disputeRateMax, 0, 1), 4)
  };
  const score = Math.round(100 * (FUNDS_RISK_WEIGHTS.inflation * components.inflation + FUNDS_RISK_WEIGHTS.headroom * components.headroom + FUNDS_RISK_WEIGHTS.disputes * components.disputes));
  return { score, band: riskBand(score), components, facts: { requestInflationPct: pct(i.requestInflation), utilisationAfterPct: pct(i.utilisationAfter), disputeRatePct: pct(i.disputeRate) } };
}

/** Σ requested vs Σ approved over a partner's approved and closed promotions (the Act 7 "18% above approved"). */
export function requestHistory(w: Pick<World, "promotions">, partnerId: Id, excludeId?: Id): { requested: number; approved: number; ratio: number; promotionIds: Id[] } {
  const decided = w.promotions.filter((p) => p.partnerId === partnerId && p.id !== excludeId && (p.status === "approved" || p.status === "closed") && p.requestedSpend !== null);
  const requested = sum(decided.map((p) => p.requestedSpend ?? 0));
  const approved = sum(decided.map((p) => p.plannedSpend));
  return { requested, approved, ratio: approved > 0 ? requested / approved : 1, promotionIds: decided.map((p) => p.id) };
}

/** Line-level disputed value ÷ claimed value on the partner's live claims. */
export function disputeRate(w: Pick<World, "claims" | "claimLines" | "disputes">, partnerId: Id): { disputed: number; claimed: number; rate: number } {
  const claimIds = new Set(w.claims.filter((c) => c.partnerId === partnerId && c.status !== "void").map((c) => c.id));
  const claimed = sum(w.claimLines.filter((l) => claimIds.has(l.claimId)).map((l) => l.claimedAmount));
  const disputed = sum(w.disputes.filter((d) => d.claimId !== null && claimIds.has(d.claimId) && d.claimLineId !== null).map((d) => d.amount));
  return { disputed, claimed, rate: claimed > 0 ? disputed / claimed : 0 };
}

export function fundsRiskForPromotion(w: FundsRiskWorld, promotionId: Id, thresholds?: EnvelopeThresholds): FundsRisk {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const env = envelopeWithPlan(p, w.supportEnvelopes, w, thresholds);
  return fundsRiskScore({ requestInflation: requestHistory(w, p.partnerId, p.id).ratio - 1, utilisationAfter: env.utilisationWithPreview, disputeRate: disputeRate(w, p.partnerId).rate });
}
```

`src/domain/engines/bounce.ts`:
```ts
// Bounce predictor (F3, Rules): what would get a submission sent back, checked before submit.
import type { Id, World } from "@/domain/types";

export type BounceWorld = Pick<World, "promotions" | "promotionLines" | "skus">;

export type BounceCode = "missing_field" | "store_without_target" | "spend_outlier" | "mechanic_mismatch";

export interface BounceFlag {
  code: BounceCode;
  /** Blocking flags would get the plan sent back; advisory flags are worth a note. */
  severity: "blocking" | "advisory";
  message: string;
  /** The field, store, line or peer promotions the flag is about. */
  refs: Id[];
}

export interface BounceReport {
  flags: BounceFlag[];
  storesWithoutTargets: Id[];
  /** True when any flag is blocking. */
  willBounce: boolean;
}

/** Mechanics that need a SKU on every line, and store-level mechanics that need a store and a sell-out target. */
export const SKU_MECHANICS: ReadonlySet<Id> = new Set(["mech-price-off", "mech-foc", "mech-qps", "mech-listing"]);
export const TARGETED_STORE_MECHANICS: ReadonlySet<Id> = new Set(["mech-display"]);
/** A plan above 2× (or below a quarter of) the peer median is an outlier. */
export const OUTLIER_HIGH = 2;
export const OUTLIER_LOW = 0.25;

const REQUIRED: Array<{ field: "objective" | "successMetric" | "partnerCommitment" | "proposalAgreedAt"; label: string; severity: BounceFlag["severity"] }> = [
  { field: "objective", label: "objective", severity: "blocking" },
  { field: "successMetric", label: "success metric", severity: "blocking" },
  { field: "proposalAgreedAt", label: "three-party agreement", severity: "blocking" },
  { field: "partnerCommitment", label: "retail partner's commitment (slots or quantities)", severity: "advisory" }
];

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length === 0 ? 0 : s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function predictBounce(w: BounceWorld, promotionId: Id): BounceReport {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const flags: BounceFlag[] = [];

  for (const r of REQUIRED) {
    const v = p[r.field];
    if (v === null || (typeof v === "string" && v.trim() === "")) flags.push({ code: "missing_field", severity: r.severity, message: `Add the ${r.label}.`, refs: [r.field] });
  }
  if (lines.length === 0) flags.push({ code: "missing_field", severity: "blocking", message: "Add at least one line.", refs: ["lines"] });
  if (p.storeIds.length === 0) flags.push({ code: "missing_field", severity: "blocking", message: "Choose the stores in scope.", refs: ["storeIds"] });

  const storesWithoutTargets = [...new Set(lines.filter((l) => TARGETED_STORE_MECHANICS.has(l.mechanicId) && l.storeId !== null && l.targetQty === null).map((l) => l.storeId as Id))];
  for (const s of storesWithoutTargets) flags.push({ code: "store_without_target", severity: "blocking", message: "This store has no sell-out target.", refs: [s] });

  const peersOf = (sameOwner: boolean) => w.promotions.filter((x) => x.id !== p.id && x.partnerId === p.partnerId && (!sameOwner || x.principalId === p.principalId) && (x.status === "approved" || x.status === "closed"));
  const peers = peersOf(true).length >= 3 ? peersOf(true) : peersOf(false);
  if (peers.length >= 3) {
    const med = median(peers.map((x) => x.plannedSpend));
    if (p.plannedSpend > OUTLIER_HIGH * med || p.plannedSpend < OUTLIER_LOW * med) flags.push({ code: "spend_outlier", severity: "advisory", message: `Planned spend is far from the AED ${med.toLocaleString("en-US")} median of similar promotions.`, refs: peers.map((x) => x.id) });
  }

  for (const l of lines) {
    const sku = l.skuId === null ? undefined : w.skus.find((s) => s.id === l.skuId);
    if (SKU_MECHANICS.has(l.mechanicId) && sku === undefined) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "This mechanic needs a SKU on the line.", refs: [l.id] });
    if (sku !== undefined && sku.brandId !== p.brandId) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "The SKU belongs to another brand.", refs: [l.id] });
    if (l.mechanicId === "mech-foc" && sku !== undefined && l.unitRate !== sku.unitCost) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "Free goods must be valued at the SKU's unit cost.", refs: [l.id] });
    if (TARGETED_STORE_MECHANICS.has(l.mechanicId) && l.storeId === null) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "Display support is planned per store.", refs: [l.id] });
    if (l.storeId !== null && !p.storeIds.includes(l.storeId)) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "The line's store is outside the promotion's scope.", refs: [l.id] });
  }
  return { flags, storesWithoutTargets, willBounce: flags.some((f) => f.severity === "blocking") };
}
```

`src/domain/engines/rulesVerdict.ts`:
```ts
// Rules verdict for the approval brief (F4): Approve / Approve with note / Hold, with the reasons that decided it.
// The AI brief may only recommend a verdict consistent with this one, and both are shown.
import type { AuthorityDecision } from "./authority";
import type { BounceReport } from "./bounce";
import { pct } from "./common";
import { DEFAULT_ENVELOPE_THRESHOLDS, type EnvelopePosition, type EnvelopeThresholds } from "./envelope";
import type { FundsRisk } from "./fundsRisk";

export type RulesVerdict = "approve" | "approve_with_note" | "hold";

export interface RulesVerdictInput {
  envelope: EnvelopePosition;
  risk: FundsRisk;
  bounce: BounceReport;
  authority: AuthorityDecision;
  partnerName: string;
  thresholds?: EnvelopeThresholds;
}

export interface RulesVerdictResult {
  verdict: RulesVerdict;
  holds: string[];
  notes: string[];
  label: "Approve" | "Approve with note" | "Hold";
}

export function rulesVerdict(i: RulesVerdictInput): RulesVerdictResult {
  const t = i.thresholds ?? DEFAULT_ENVELOPE_THRESHOLDS;
  const used = i.envelope.utilisationWithPreview;
  const holds: string[] = [];
  const notes: string[] = [];
  if (used > t.holdPct) holds.push(`The envelope would be at ${pct(used)}% of its cap.`);
  const blocking = i.bounce.flags.filter((f) => f.severity === "blocking").length;
  const advisory = i.bounce.flags.length - blocking;
  if (blocking > 0) holds.push(`${blocking} ${blocking === 1 ? "issue" : "issues"} would get it sent back.`);
  if (i.risk.band === "high") holds.push(`Funds risk is high (${i.risk.score}/100).`);
  if (used >= t.warnPct && used <= t.holdPct) notes.push(`This plan takes the envelope to ${pct(used)}% of its cap.`);
  if (i.risk.band === "medium") notes.push(`${i.partnerName} requests have historically run ${i.risk.facts.requestInflationPct}% above what was approved.`);
  if (advisory > 0) notes.push(`${advisory} advisory ${advisory === 1 ? "flag" : "flags"} from the bounce check.`);
  if (i.authority.fallback) notes.push("No authority rule matched; routed to the General Manager.");
  const verdict: RulesVerdict = holds.length > 0 ? "hold" : notes.length > 0 ? "approve_with_note" : "approve";
  return { verdict, holds, notes, label: verdict === "hold" ? "Hold" : verdict === "approve_with_note" ? "Approve with note" : "Approve" };
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 82 passed in `src/domain/engines` (fundsRisk 5, bounce 5, rulesVerdict 4 added); 376 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/fundsRisk.ts src/domain/engines/fundsRisk.test.ts src/domain/engines/bounce.ts src/domain/engines/bounce.test.ts src/domain/engines/rulesVerdict.ts src/domain/engines/rulesVerdict.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): funds risk score, bounce predictor and rules verdict" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Cockpit pilot metrics, exception queue and claim pack figures

**Files:**
- Create: `src/domain/engines/cockpit.ts`, `src/domain/engines/claimPack.ts`
- Test: `src/domain/engines/cockpit.test.ts`, `src/domain/engines/claimPack.test.ts`

**Interfaces:**
- Consumes: `lineAnomalies` (Task 2); `daysBetween`, `round`, `sum` (Task 1); `matchClaimLine`, types `LineMatch`, `MatchWorld` (Task 4); `ClaimLine`, `Id`, `Promotion`, `World` (`@/domain/types`).
- Produces:
  - `cockpit.ts`: `type CockpitWorld = MatchWorld & Pick<World, "settlements" | "disputes" | "scorecards" | "skus">`; `PILOT_TARGETS = { claimCycleDays: 5, evidenceCoverage: 1, reviewedBeforeNext: 0.8 }`; `valueAtRisk(match, anomalyAmounts, undecidedAmount): number`; `interface ExceptionItem { claimLineId; claimId; partnerId; valueAtRisk; confidence; reasons }`; `exceptionQueue(w): ExceptionItem[]`; `overClaimsByPartner(w, range?: { from?; to? }): Array<{ partnerId; amount }>`; `interface ClaimCycle { averageDays: number | null; claims: Array<{ claimId; days }>; openClaimIds }`; `claimCycle(w)`; `interface EvidenceCoverage { share; claimed; proven; held }`; `evidenceCoverage(w)`; `interface CaughtBeforePayment { caught; recovered; writtenOff; disputeIds }`; `caughtBeforePayment(w)`; `interface ReviewedBeforeNext { share: number | null; due: Array<{ promotionId; nextId; nextApprovedAt; reviewedAt: string | null; inTime }> }`; `reviewedBeforeNext(w, asOf)`; `interface PilotMetrics { claimCycleDays; evidenceCoverage; caughtBeforePayment; reviewedBeforeNext; recovered }`; `pilotMetrics(w, asOf)`.
  - `claimPack.ts`: `type ClaimPackWorld = MatchWorld & Pick<World, "claimPacks" | "settlements">`; `interface ClaimPackFigures { claimPackId; amount; byMechanic: Array<{ mechanicId; amount }>; evidenceCoverage; meetsCoveragePolicy; settlementIds }`; `claimPackFigures(w, claimPackId, minEvidenceCoverage = 0.9)`.

- [ ] **Step 1: Write the failing tests**

`src/domain/engines/cockpit.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { caughtBeforePayment, claimCycle, evidenceCoverage, exceptionQueue, overClaimsByPartner, pilotMetrics, PILOT_TARGETS, reviewedBeforeNext, valueAtRisk } from "./cockpit";
import { matchClaimLine } from "./matching";

const NOW = "2026-09-24T09:00:00+04:00";

describe("pilot metrics on the design-instant seed", () => {
  const w = buildSeedWorld();
  it("claim cycle: 4.2 days on average over the 11 fully decided claims; DN-PG-2291 is still open", () => {
    const c = claimCycle(w);
    expect(c.averageDays).toBe(4.2);
    expect(c.openClaimIds).toEqual(["DN-PG-2291"]);
    expect(c.claims.find((x) => x.claimId === "DN-PG-2187")?.days).toBe(14.04);
    expect(c.claims.find((x) => x.claimId === "DF-CLM-0615")?.days).toBe(0.08);
  });
  it("spend with evidence: 96.93% of AED 1,431,050 claimed, AED 44,000 held by the gate", () => {
    expect(evidenceCoverage(w)).toEqual({ share: 0.9693, claimed: 1_431_050, proven: 1_387_050, held: 44_000 });
  });
  it("disputed value caught before payment: AED 19,600 across four line disputes; AED 8,000 recovered", () => {
    expect(caughtBeforePayment(w)).toEqual({ caught: 19_600, recovered: 8_000, writtenOff: 3_400, disputeIds: ["DSP-2026-024", "DSP-2026-027", "DSP-2026-028", "DSP-2026-030"] });
  });
  it("reviewed before the next cycle: 3 of 4 due (75%); only Summer Bars Sampling's review was not final in time", () => {
    const r = reviewedBeforeNext(w, NOW);
    expect(r.share).toBe(0.75);
    expect(r.due.map((d) => [d.promotionId, d.nextId, d.inTime])).toEqual([
      ["PRM-2026-0131", "PRM-2026-0158", true],
      ["PRM-2026-0133", "PRM-2026-0152", true],
      ["PRM-2026-0135", "PRM-2026-0158", true],
      ["PRM-2026-0137", "PRM-2026-0161", false]
    ]);
  });
  it("puts the four numbers together with their targets", () => {
    expect(pilotMetrics(w, NOW)).toEqual({ claimCycleDays: 4.2, evidenceCoverage: 0.9693, caughtBeforePayment: 19_600, reviewedBeforeNext: 0.75, recovered: 8_000 });
    expect(PILOT_TARGETS).toEqual({ claimCycleDays: 5, evidenceCoverage: 1, reviewedBeforeNext: 0.8 });
  });
});

describe("exceptions and over-claims", () => {
  const w = buildSeedWorld();
  it("ranks the exception queue by value at risk: display AED 36,000, duplicate AED 22,800", () => {
    expect(exceptionQueue(w).map((x) => [x.claimLineId, x.valueAtRisk, x.confidence])).toEqual([["DN-PG-2291-L4", 36_000, 0.65], ["DN-PG-2291-L5", 22_800, 0.5]]);
  });
  it("caps value at risk at what is still undecided", () => {
    const m = matchClaimLine(w, "DN-PG-2291-L4");
    expect(valueAtRisk(m, [], 168_000)).toBe(36_000);
    expect(valueAtRisk(m, [50_000], 40_000)).toBe(40_000);
  });
  it("shows Palmgate over-claimed most: AED 69,000 caught or at risk", () => {
    expect(overClaimsByPartner(w)).toEqual([{ partnerId: "rp-palmgate", amount: 69_000 }, { partnerId: "rp-souqline", amount: 6_000 }, { partnerId: "rp-dunefresh", amount: 3_400 }]);
    expect(overClaimsByPartner(w, { from: "2026-09-01T00:00:00+04:00" })).toEqual([{ partnerId: "rp-palmgate", amount: 58_800 }, { partnerId: "rp-souqline", amount: 6_000 }, { partnerId: "rp-dunefresh", amount: 0 }]);
  });
});
```

`src/domain/engines/claimPack.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { claimPackFigures } from "./claimPack";

const NOW_ISO = "2026-09-24T09:00:00+04:00";

describe("claimPackFigures", () => {
  const w = buildSeedWorld();
  it("reproduces the amounts fixed on the submitted packs", () => {
    for (const id of ["CP-2026-011", "CP-2026-012", "CP-2026-013"]) {
      const pack = w.claimPacks.find((p) => p.id === id);
      expect(claimPackFigures(w, id).amount, id).toBe(pack?.amount);
    }
    expect(claimPackFigures(w, "CP-2026-012").byMechanic).toEqual([{ mechanicId: "mech-price-off", amount: 119_700 }, { mechanicId: "mech-display", amount: 104_000 }, { mechanicId: "mech-flyer", amount: 8_000 }]);
  });
  it("gives the Summer Chill draft a live AED 300,200 (price-off settled so far), fully evidenced", () => {
    expect(claimPackFigures(w, "CP-2026-014")).toEqual({ claimPackId: "CP-2026-014", amount: 300_200, byMechanic: [{ mechanicId: "mech-price-off", amount: 300_200 }], evidenceCoverage: 1, meetsCoveragePolicy: true, settlementIds: ["STL-2026-0306", "STL-2026-0318"] });
  });
  it("counts only the evidenced part of a settled line", () => {
    const w2 = buildSeedWorld();
    w2.settlements.push({ id: "STL-T", claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 168_000 }], amount: 168_000, approvedBy: { kind: "human", personId: "ps-mariam" }, approvedAt: NOW_ISO, status: "approved", erpPosting: "queued", creditNoteId: "CN-T" });
    const f = claimPackFigures(w2, "CP-2026-014");
    expect(f.amount).toBe(468_200);
    expect(f.evidenceCoverage).toBe(0.9231);
    expect(f.meetsCoveragePolicy).toBe(true);
    expect(claimPackFigures(w2, "CP-2026-014", 0.95).meetsCoveragePolicy).toBe(false);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/engines/cockpit.test.ts src/domain/engines/claimPack.test.ts`
Expected: FAIL — `Failed to resolve import "./cockpit"` (and `"./claimPack"`).

- [ ] **Step 3: Implement `cockpit.ts` and `claimPack.ts`**

Check while typing: claim cycle (0.62 + 14.04 + 0.69 + 10.83 + 12.77 + 6.98 + 0.13 + 0.13 + 0.10 + 0.08 + 0.08) ÷ 11 = 4.2; evidence (1,431,050 − 36,000 − 8,000) ÷ 1,431,050 = 0.9693; caught 8,000 + 2,200 + 3,400 + 6,000 = 19,600; Palmgate over-claims 8,000 + 2,200 + 36,000 + 22,800 = 69,000.

`src/domain/engines/cockpit.ts`:
```ts
// The four pilot metrics on the Executive cockpit (BRD §11), computed from records only.
import type { ClaimLine, Id, Promotion, World } from "@/domain/types";
import { lineAnomalies } from "./anomalies";
import { daysBetween, round, sum } from "./common";
import { matchClaimLine, type LineMatch, type MatchWorld } from "./matching";

export type CockpitWorld = MatchWorld & Pick<World, "settlements" | "disputes" | "scorecards" | "skus">;

export const PILOT_TARGETS = { claimCycleDays: 5, evidenceCoverage: 1, reviewedBeforeNext: 0.8 } as const;

const undecided = (l: ClaimLine) => l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;

/** Money at risk on a line awaiting a decision: the largest of what the gate holds, the over-tolerance variance and the anomalies, never more than is undecided. */
export function valueAtRisk(match: LineMatch, anomalyAmounts: readonly number[], undecidedAmount: number): number {
  const variance = match.calc.withinTolerance ? 0 : Math.max(0, match.calc.variance);
  return round(Math.min(undecidedAmount, Math.max(match.gate.heldAmount, variance, ...anomalyAmounts, 0)), 2);
}

export interface ExceptionItem {
  claimLineId: Id;
  claimId: Id;
  partnerId: Id;
  valueAtRisk: number;
  confidence: number;
  reasons: string[];
}

/** Lines awaiting a decision that did not match cleanly, ranked by value at risk (the Claims desk and the cockpit list). */
export function exceptionQueue(w: CockpitWorld): ExceptionItem[] {
  const out: ExceptionItem[] = [];
  for (const l of w.claimLines) {
    const claim = w.claims.find((c) => c.id === l.claimId);
    const open = undecided(l);
    if (claim === undefined || claim.status === "void" || open <= 0) continue;
    const m = matchClaimLine(w, l.id);
    const anomalies = lineAnomalies(w, l.id);
    const clean = m.checks.plan === "pass" && m.checks.evidence === "pass" && m.checks.erp === "pass" && m.checks.amount === "pass" && anomalies.length === 0;
    if (clean) continue;
    out.push({ claimLineId: l.id, claimId: l.claimId, partnerId: claim.partnerId, valueAtRisk: valueAtRisk(m, anomalies.map((a) => a.amount), open), confidence: m.confidence, reasons: [...m.reasons, ...anomalies.map((a) => a.message)] });
  }
  return out.sort((a, b) => b.valueAtRisk - a.valueAtRisk || a.claimLineId.localeCompare(b.claimLineId));
}

/**
 * Over-claims caught per retail partner: value challenged on decided lines (disputed, recovered, written off) plus the
 * value at risk on lines still awaiting a decision. Optional window on the claim's receivedAt (inclusive ISO bounds).
 */
export function overClaimsByPartner(w: CockpitWorld, range: { from?: string; to?: string } = {}): Array<{ partnerId: Id; amount: number }> {
  const acc = new Map<Id, number>();
  const queue = new Map(exceptionQueue(w).map((x) => [x.claimLineId, x.valueAtRisk]));
  for (const c of w.claims.filter((x) => x.status !== "void" && (range.from === undefined || x.receivedAt >= range.from) && (range.to === undefined || x.receivedAt <= range.to))) {
    const lines = w.claimLines.filter((l) => l.claimId === c.id);
    const amount = sum(lines.map((l) => l.disputedAmount + l.recoveredAmount + l.writtenOffAmount + (queue.get(l.id) ?? 0)));
    acc.set(c.partnerId, (acc.get(c.partnerId) ?? 0) + amount);
  }
  return [...acc.entries()].map(([partnerId, amount]) => ({ partnerId, amount: round(amount, 2) })).sort((a, b) => b.amount - a.amount || a.partnerId.localeCompare(b.partnerId));
}

export interface ClaimCycle {
  /** Mean days from receipt to the last line decision, over fully decided claims; null when none. */
  averageDays: number | null;
  claims: Array<{ claimId: Id; days: number }>;
  /** Claims still waiting for a decision on at least one line. */
  openClaimIds: Id[];
}

/**
 * A line is decided when nothing on it is undecided and its accepted amount is settled. Its decision time is the
 * latest of its settlement allocations and the disputes raised on it (acceptance is recorded by settling).
 */
export function claimCycle(w: Pick<World, "claims" | "claimLines" | "settlements" | "disputes">): ClaimCycle {
  const live = w.settlements.filter((s) => s.status !== "reversed");
  const out: ClaimCycle = { averageDays: null, claims: [], openClaimIds: [] };
  for (const c of w.claims.filter((x) => x.status !== "void")) {
    const lines = w.claimLines.filter((l) => l.claimId === c.id);
    const times: string[] = [];
    let open = lines.length === 0;
    for (const l of lines) {
      const allocs = live.flatMap((s) => s.allocations.filter((a) => a.lineId === l.id).map((a) => ({ at: s.approvedAt, amount: a.amount })));
      if (undecided(l) > 0 || sum(allocs.map((a) => a.amount)) < l.acceptedAmount) open = true;
      times.push(...allocs.map((a) => a.at), ...w.disputes.filter((d) => d.claimLineId === l.id).map((d) => d.raisedAt));
    }
    const last = [...times].sort().at(-1);
    if (open || last === undefined) out.openClaimIds.push(c.id);
    else out.claims.push({ claimId: c.id, days: round(daysBetween(c.receivedAt, last), 2) });
  }
  out.averageDays = out.claims.length === 0 ? null : round(sum(out.claims.map((x) => x.days)) / out.claims.length, 1);
  return out;
}

export interface EvidenceCoverage {
  /** Claimed value backed by proof ÷ claimed value, over live claims. */
  share: number;
  claimed: number;
  proven: number;
  held: number;
}

/** "% of spend with evidence": how much of what retail partners claimed is backed by the proof its mechanic needs. */
export function evidenceCoverage(w: MatchWorld): EvidenceCoverage {
  const live = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const matches = w.claimLines.filter((l) => live.has(l.claimId)).map((l) => matchClaimLine(w, l.id));
  const claimed = sum(w.claimLines.filter((l) => live.has(l.claimId)).map((l) => l.claimedAmount));
  const held = round(sum(matches.map((m) => m.gate.heldAmount)), 2);
  return { share: claimed > 0 ? round((claimed - held) / claimed, 4) : 1, claimed, proven: round(claimed - held, 2), held };
}

export interface CaughtBeforePayment {
  /** Value stopped by a line dispute before it was paid (all dispute states). */
  caught: number;
  /** Of which the retail partner conceded: money kept. */
  recovered: number;
  writtenOff: number;
  disputeIds: Id[];
}

export function caughtBeforePayment(w: Pick<World, "claimLines" | "disputes">): CaughtBeforePayment {
  const lineDisputes = w.disputes.filter((d) => d.claimLineId !== null);
  return {
    caught: sum(lineDisputes.map((d) => d.amount)),
    recovered: sum(w.claimLines.map((l) => l.recoveredAmount)),
    writtenOff: sum(w.claimLines.map((l) => l.writtenOffAmount)),
    disputeIds: lineDisputes.map((d) => d.id)
  };
}

export interface ReviewedBeforeNext {
  /** Reviewed in time ÷ due; null when nothing is due yet. */
  share: number | null;
  due: Array<{ promotionId: Id; nextId: Id; nextApprovedAt: string; reviewedAt: string | null; inTime: boolean }>;
}

const finalApprovalAt = (p: Promotion): string | null => (p.status === "approved" || p.status === "closed" ? ([...p.approvals].map((a) => a.at).sort().at(-1) ?? null) : null);

/**
 * BR11 as a metric: for each promotion that has ended, its next cycle is the first later proposal for the same retail
 * partner sharing a mechanic, created after it ended and since approved. It counts as reviewed in time when its
 * scorecard was finalised no later than that approval.
 */
export function reviewedBeforeNext(w: Pick<World, "promotions" | "scorecards">, asOf: string): ReviewedBeforeNext {
  const ended = w.promotions.filter((p) => (p.status === "approved" || p.status === "closed") && daysBetween(p.end, asOf) >= 1);
  const due: ReviewedBeforeNext["due"] = [];
  for (const p of ended) {
    const next = w.promotions
      .filter((q) => q.id !== p.id && q.partnerId === p.partnerId && q.createdAt > p.end && q.mechanicIds.some((m) => p.mechanicIds.includes(m)))
      .map((q) => ({ q, at: finalApprovalAt(q) }))
      .filter((x): x is { q: Promotion; at: string } => x.at !== null && x.at <= asOf)
      .sort((a, b) => a.at.localeCompare(b.at))[0];
    if (next === undefined) continue;
    const sc = w.scorecards.find((s) => s.promotionId === p.id && s.status === "final");
    const reviewedAt = sc?.finalisedAt ?? null;
    due.push({ promotionId: p.id, nextId: next.q.id, nextApprovedAt: next.at, reviewedAt, inTime: reviewedAt !== null && reviewedAt <= next.at });
  }
  return { share: due.length === 0 ? null : round(due.filter((d) => d.inTime).length / due.length, 4), due };
}

export interface PilotMetrics {
  claimCycleDays: number | null;
  evidenceCoverage: number;
  caughtBeforePayment: number;
  reviewedBeforeNext: number | null;
  recovered: number;
}

export function pilotMetrics(w: CockpitWorld, asOf: string): PilotMetrics {
  const caught = caughtBeforePayment(w);
  return { claimCycleDays: claimCycle(w).averageDays, evidenceCoverage: evidenceCoverage(w).share, caughtBeforePayment: caught.caught, reviewedBeforeNext: reviewedBeforeNext(w, asOf).share, recovered: caught.recovered };
}
```

`src/domain/engines/claimPack.ts`:
```ts
// Claim pack figures (upstream claim to the principal, G4 rules half): the live amount of a draft pack, spend by
// mechanic and the evidence behind the settled spend. The amount is fixed on the pack at submission.
import type { Id, World } from "@/domain/types";
import { round, sum } from "./common";
import { matchClaimLine, type MatchWorld } from "./matching";

export type ClaimPackWorld = MatchWorld & Pick<World, "claimPacks" | "settlements">;

export interface ClaimPackFigures {
  claimPackId: Id;
  /** Settled (not reversed) on the pack's promotions' claim lines whose period overlaps the pack period. */
  amount: number;
  byMechanic: Array<{ mechanicId: Id; amount: number }>;
  /** Settled amount backed by proof ÷ settled amount (1 when nothing is settled yet). */
  evidenceCoverage: number;
  /** The Principal Reporter's policy: coverage at or above minEvidenceCoverage. */
  meetsCoveragePolicy: boolean;
  settlementIds: Id[];
}

export function claimPackFigures(w: ClaimPackWorld, claimPackId: Id, minEvidenceCoverage = 0.9): ClaimPackFigures {
  const pack = w.claimPacks.find((p) => p.id === claimPackId);
  if (pack === undefined) throw new Error(`claim pack ${claimPackId} not found`);
  const lines = w.claimLines.filter((l) => l.promotionId !== null && pack.promotionIds.includes(l.promotionId) && l.periodStart <= pack.periodEnd && l.periodEnd >= pack.periodStart);
  const live = w.settlements.filter((s) => s.status !== "reversed");
  const settledOn = (lineId: Id) => sum(live.flatMap((s) => s.allocations).filter((a) => a.lineId === lineId).map((a) => a.amount));
  const settled = lines.map((l) => ({ line: l, amount: settledOn(l.id) })).filter((x) => x.amount > 0);
  const amount = sum(settled.map((x) => x.amount));
  const covered = sum(settled.map((x) => Math.min(x.amount, matchClaimLine(w, x.line.id).gate.provenAmount)));
  const byMech = new Map<Id, number>();
  for (const x of settled) byMech.set(x.line.mechanicId, (byMech.get(x.line.mechanicId) ?? 0) + x.amount);
  const lineIds = new Set(settled.map((x) => x.line.id));
  const evidenceCoverage = amount > 0 ? round(covered / amount, 4) : 1;
  return {
    claimPackId,
    amount,
    byMechanic: [...byMech.entries()].map(([mechanicId, v]) => ({ mechanicId, amount: v })),
    evidenceCoverage,
    meetsCoveragePolicy: evidenceCoverage >= minEvidenceCoverage,
    settlementIds: live.filter((s) => s.allocations.some((a) => lineIds.has(a.lineId))).map((s) => s.id)
  };
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 93 passed in `src/domain/engines` (cockpit 8, claimPack 3 added); 387 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/cockpit.ts src/domain/engines/cockpit.test.ts src/domain/engines/claimPack.ts src/domain/engines/claimPack.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): cockpit pilot metrics, exception queue and claim pack figures" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Agent policies — Claim Intake, Straight-Through Settler, Exception Worker

**Files:**
- Create: `src/domain/engines/agents/policy.ts`, `src/domain/engines/agents/claimIntake.ts`, `src/domain/engines/agents/settler.ts`, `src/domain/engines/agents/exceptionRecheck.ts`
- Test: `src/domain/engines/agents/claimIntake.test.ts`, `src/domain/engines/agents/settler.test.ts`, `src/domain/engines/agents/exceptionRecheck.test.ts`

**Interfaces:**
- Consumes: `n`, `round`, `sum` (Task 1 `../common`); `lineAnomalies`, types `Anomaly`, `AnomalyWorld` (Task 2 `../anomalies`); `confidenceFrom`, `matchClaimLine`, types `LineMatch`, `MatchWorld` (Task 4 `../matching`); `AgentPolicy`, `ClaimLine`, `Id`, `RoleKey`, `World` (`@/domain/types`).
- Produces:
  - `agents/policy.ts`: `type AgentOutcome = "done" | "escalated" | "skipped"`; `policyValue(p: AgentPolicy, key: string, fallback: number): number`; `SWITCHED_OFF = "Switched off in the Agent console."`; `interface DecisionBase { outcome: AgentOutcome; reasons: string[]; policyApplied: Record<string, number | boolean>; escalatedTo: RoleKey | null }` (the Agent Run fields 2F writes).
  - `agents/claimIntake.ts`: `interface IntakeInput { intakeConfidence: number | null; promotionId: Id | null; documentTotal; lineAmounts; policy }`; `interface IntakeDecision extends DecisionBase { action: "create" | "escalate" | "skip"; totalsDifference }`; `claimIntakeDecision(i)`.
  - `agents/settler.ts`: `interface SettlerInput { match: LineMatch; anomalies: readonly Anomaly[]; undecidedAmount; policy }`; `interface SettlerDecision extends DecisionBase { claimLineId; action: "settle" | "escalate" | "skip"; amount; confidence }`; `settleOrEscalate(i)`.
  - `agents/exceptionRecheck.ts`: `type ExceptionWorld = MatchWorld & AnomalyWorld`; `interface ExceptionDecision extends DecisionBase { claimLineId; resolution: "widened_tolerance" | "alternate_key" | null; duplicateOfLineId; promotionLineIds; confidence }`; `alternatePlanLines(w, line): Id[]`; `exceptionRecheck(w, lineId, policy): ExceptionDecision`.

- [ ] **Step 1: Write the failing tests**

`src/domain/engines/agents/claimIntake.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { AgentPolicy } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { claimIntakeDecision } from "./claimIntake";

const w = buildSeedWorld();
const policy = (patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "claim_intake");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};

describe("claimIntakeDecision", () => {
  it("creates every seeded claim alone: confidence at or above 0.85, promotion identified, totals agree", () => {
    for (const c of w.claims) {
      const d = claimIntakeDecision({ intakeConfidence: c.intakeConfidence, promotionId: c.promotionId, documentTotal: c.documentTotal, lineAmounts: w.claimLines.filter((l) => l.claimId === c.id).map((l) => l.claimedAmount), policy: policy() });
      expect(d.action, c.id).toBe("create");
    }
  });
  it("escalates at 0.84 (the boundary is inclusive at 0.85), without a promotion, or when the totals disagree", () => {
    const base = { promotionId: "PRM-2026-0142", documentTotal: 468_200, lineAmounts: [99_400, 78_000, 100_000, 168_000, 22_800], policy: policy() };
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.85 }).action).toBe("create");
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.84 })).toMatchObject({ action: "escalate", escalatedTo: "claims", reasons: ["Extraction confidence 0.84 is below 0.85."] });
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.94, promotionId: null }).reasons).toEqual(["No promotion could be identified from the reference and period."]);
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.94, documentTotal: 468_000 })).toMatchObject({ action: "escalate", totalsDifference: 200, reasons: ["The lines add up to AED 468,200; the document says AED 468,000."] });
  });
  it("skips when switched off and trusts manual entry (no confidence)", () => {
    const base = { intakeConfidence: null, promotionId: "PRM-2026-0142", documentTotal: 100, lineAmounts: [100] };
    expect(claimIntakeDecision({ ...base, policy: policy() }).action).toBe("create");
    expect(claimIntakeDecision({ ...base, policy: policy({ enabled: false }) }).outcome).toBe("skipped");
  });
});
```

`src/domain/engines/agents/settler.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { lineAnomalies } from "../anomalies";
import { matchClaimLine } from "../matching";
import { settleOrEscalate } from "./settler";

/** The world as the Settler saw it overnight: DN-PG-2291 read, nothing decided or settled yet. */
function beforeOvernight(): World {
  const w = buildSeedWorld();
  for (const l of w.claimLines.filter((x) => x.claimId === "DN-PG-2291")) Object.assign(l, { acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 });
  w.settlements = w.settlements.filter((s) => s.claimId !== "DN-PG-2291");
  return w;
}
const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "straight_through_settler");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const decide = (w: World, lineId: string, pol = policy(w)) => {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(lineId);
  const undecided = line.claimedAmount - line.acceptedAmount - line.disputedAmount - line.recoveredAmount - line.writtenOffAmount;
  return settleOrEscalate({ match: matchClaimLine(w, lineId), anomalies: lineAnomalies(w, lineId), undecidedAmount: undecided, policy: pol });
};

describe("settleOrEscalate on DN-PG-2291", () => {
  const w = beforeOvernight();
  it("settles the three price-off lines straight through: AED 277,400", () => {
    const d = ["DN-PG-2291-L1", "DN-PG-2291-L2", "DN-PG-2291-L3"].map((id) => decide(w, id));
    expect(d.map((x) => [x.action, x.amount, x.outcome])).toEqual([["settle", 99_400, "done"], ["settle", 78_000, "done"], ["settle", 100_000, "done"]]);
    expect(d.reduce((a, x) => a + x.amount, 0)).toBe(277_400);
    expect(d[0].policyApplied).toEqual({ minConfidence: 0.9, valueLimit: 150_000, evidenceGate: true });
  });
  it("escalates the display line to the Claims Analyst with every failed condition", () => {
    expect(decide(w, "DN-PG-2291-L4")).toMatchObject({
      action: "escalate",
      outcome: "escalated",
      escalatedTo: "claims",
      reasons: ["Confidence 0.65 is below 0.90.", "The evidence gate holds AED 36,000.", "AED 168,000 is above the AED 150,000 limit.", "The claimed amount is outside tolerance."]
    });
  });
  it("escalates the duplicate, naming the earlier deduction", () => {
    const d = decide(w, "DN-PG-2291-L5");
    expect(d.action).toBe("escalate");
    expect(d.reasons.at(-1)).toBe("Repeats DN-PG-2244-L1 (PG-PO-7731): the same SKU, quantity 3,800 and AED 22,800 were already claimed on DN-PG-2244.");
  });
});

describe("settleOrEscalate policy boundaries", () => {
  it("settles at exactly the value limit and escalates a dirham above it", () => {
    const w = beforeOvernight();
    expect(decide(w, "DN-PG-2291-L3", policy(w, { values: { minConfidence: 0.9, valueLimit: 100_000 } })).action).toBe("settle");
    expect(decide(w, "DN-PG-2291-L3", policy(w, { values: { minConfidence: 0.9, valueLimit: 99_999 } })).reasons).toEqual(["AED 100,000 is above the AED 99,999 limit."]);
  });
  it("skips when switched off or when nothing is left to decide", () => {
    const w = beforeOvernight();
    expect(decide(w, "DN-PG-2291-L1", policy(w, { enabled: false }))).toMatchObject({ action: "skip", outcome: "skipped", reasons: ["Switched off in the Agent console."] });
    expect(decide(buildSeedWorld(), "DN-PG-2291-L1")).toMatchObject({ action: "skip", reasons: ["Nothing on this line is left to decide."] });
  });
  it("uses the default policy values when the console has none", () => {
    const w = beforeOvernight();
    expect(decide(w, "DN-PG-2291-L1", policy(w, { values: {} })).policyApplied).toEqual({ minConfidence: 0.9, valueLimit: 150_000, evidenceGate: true });
  });
});
```

`src/domain/engines/agents/exceptionRecheck.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { alternatePlanLines, exceptionRecheck } from "./exceptionRecheck";

const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "exception_worker");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const recheck = (w: World, lineId: string, pol = policy(w)) => exceptionRecheck(w, lineId, pol);

describe("exceptionRecheck on DN-PG-2291", () => {
  const w = buildSeedWorld();
  it("escalates the duplicate with the earlier line flagged", () => {
    expect(recheck(w, "DN-PG-2291-L5")).toMatchObject({ outcome: "escalated", duplicateOfLineId: "DN-PG-2244-L1", resolution: null, escalatedTo: "claims" });
  });
  it("cannot resolve the display line: 3 stores lack proof and 27% over is far beyond the widened 3%", () => {
    const d = recheck(w, "DN-PG-2291-L4");
    expect(d).toMatchObject({ outcome: "escalated", resolution: null, confidence: 0.65, policyApplied: { widenedTolerancePct: 0.03 } });
    expect(d.reasons[0]).toBe("Evidence: 11 of 14 stores verified; 3 blocked (AED 36,000 held).");
  });
});

describe("exceptionRecheck resolutions", () => {
  it("resolves a price-off line 2.5% over by the widened tolerance", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DN-PG-2291-L3");
    if (l === undefined) throw new Error("seed");
    l.claimedAmount = 102_500;
    expect(recheck(w, l.id)).toMatchObject({ outcome: "done", resolution: "widened_tolerance", confidence: 1, reasons: ["AED 2,500 over is within the widened 3% tolerance."] });
  });
  it("resolves a line with no plan link by alternate key (same SKU on the promotion)", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DN-PG-2291-L1");
    if (l === undefined) throw new Error("seed");
    l.promotionLineIds = [];
    expect(alternatePlanLines(w, l)).toEqual(["PRM-2026-0142-L1"]);
    expect(recheck(w, l.id)).toMatchObject({ outcome: "done", resolution: "alternate_key", promotionLineIds: ["PRM-2026-0142-L1"], reasons: ["Matched to PRM-2026-0142-L1 by SKU or store."] });
  });
  it("does nothing when switched off", () => {
    const w = buildSeedWorld();
    expect(recheck(w, "DN-PG-2291-L4", policy(w, { enabled: false }))).toMatchObject({ outcome: "skipped", reasons: ["Switched off in the Agent console."] });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/engines/agents`
Expected: FAIL — `Failed to resolve import "./claimIntake"` (and `"./settler"`, `"./exceptionRecheck"`).

- [ ] **Step 3: Implement the four agent modules**

`src/domain/engines/agents/policy.ts`:
```ts
// Shared shape of an agent decision. Decisions only: the 2F agent runtime acts on them and writes the Agent Run.
import type { AgentPolicy, RoleKey } from "@/domain/types";

export type AgentOutcome = "done" | "escalated" | "skipped";

/** A policy value with its default (AgentPolicy.values is editable in the Agent console). */
export function policyValue(p: AgentPolicy, key: string, fallback: number): number {
  const v = p.values[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

export const SWITCHED_OFF = "Switched off in the Agent console.";

export interface DecisionBase {
  outcome: AgentOutcome;
  reasons: string[];
  policyApplied: Record<string, number | boolean>;
  escalatedTo: RoleKey | null;
}
```

`src/domain/engines/agents/claimIntake.ts`:
```ts
// Claim Intake (G1, rules half): the model reads the document; this rule decides whether the agent may create the
// claim alone. Acts alone when extraction confidence ≥ policy, the promotion is identified and the totals agree.
import type { AgentPolicy, Id } from "@/domain/types";
import { n, round, sum } from "../common";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface IntakeInput {
  /** Extraction confidence reported by the reader; null for manual entry. */
  intakeConfidence: number | null;
  promotionId: Id | null;
  /** The total printed on the document. */
  documentTotal: number;
  lineAmounts: readonly number[];
  policy: AgentPolicy;
}

export interface IntakeDecision extends DecisionBase {
  action: "create" | "escalate" | "skip";
  /** Σ line amounts − document total (0 when they agree). */
  totalsDifference: number;
}

export function claimIntakeDecision(i: IntakeInput): IntakeDecision {
  const min = policyValue(i.policy, "minExtractionConfidence", 0.85);
  const totalsDifference = round(sum(i.lineAmounts) - i.documentTotal, 2);
  const base = { totalsDifference, policyApplied: { minExtractionConfidence: min } };
  if (!i.policy.enabled) return { ...base, outcome: "skipped", action: "skip", reasons: [SWITCHED_OFF], escalatedTo: null };
  const reasons: string[] = [];
  if (i.intakeConfidence !== null && i.intakeConfidence < min) reasons.push(`Extraction confidence ${i.intakeConfidence.toFixed(2)} is below ${min.toFixed(2)}.`);
  if (i.promotionId === null) reasons.push("No promotion could be identified from the reference and period.");
  if (totalsDifference !== 0) reasons.push(`The lines add up to AED ${n(sum(i.lineAmounts))}; the document says AED ${n(i.documentTotal)}.`);
  if (reasons.length > 0) return { ...base, outcome: "escalated", action: "escalate", reasons, escalatedTo: "claims" };
  return { ...base, outcome: "done", action: "create", reasons: [`Read ${i.lineAmounts.length} ${i.lineAmounts.length === 1 ? "line" : "lines"}; the totals agree.`], escalatedTo: null };
}
```

`src/domain/engines/agents/settler.ts`:
```ts
// Straight-Through Settler (G3, Rules): settles a matched line only when every policy condition holds.
import type { AgentPolicy, Id } from "@/domain/types";
import type { Anomaly } from "../anomalies";
import { n } from "../common";
import type { LineMatch } from "../matching";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface SettlerInput {
  match: LineMatch;
  anomalies: readonly Anomaly[];
  /** claimed − accepted − disputed − recovered − written off. */
  undecidedAmount: number;
  policy: AgentPolicy;
}

export interface SettlerDecision extends DecisionBase {
  claimLineId: Id;
  action: "settle" | "escalate" | "skip";
  /** What to settle (the undecided amount) when action is "settle", else 0. */
  amount: number;
  confidence: number;
}

/** Acts alone when confidence ≥ threshold AND the evidence gate passed AND amount ≤ value limit AND the plan authorises it AND no anomaly. */
export function settleOrEscalate(i: SettlerInput): SettlerDecision {
  const minConfidence = policyValue(i.policy, "minConfidence", 0.9);
  const valueLimit = policyValue(i.policy, "valueLimit", 150_000);
  const policyApplied = { minConfidence, valueLimit, evidenceGate: true };
  const base = { claimLineId: i.match.claimLineId, confidence: i.match.confidence, policyApplied };
  if (!i.policy.enabled) return { ...base, outcome: "skipped", action: "skip", amount: 0, reasons: [SWITCHED_OFF], escalatedTo: null };
  if (i.undecidedAmount <= 0) return { ...base, outcome: "skipped", action: "skip", amount: 0, reasons: ["Nothing on this line is left to decide."], escalatedTo: null };
  const reasons: string[] = [];
  if (i.match.confidence < minConfidence) reasons.push(`Confidence ${i.match.confidence.toFixed(2)} is below ${minConfidence.toFixed(2)}.`);
  if (!i.match.gate.passed) reasons.push(i.match.gate.heldAmount > 0 ? `The evidence gate holds AED ${n(i.match.gate.heldAmount)}.` : "The evidence gate has not passed.");
  if (i.undecidedAmount > valueLimit) reasons.push(`AED ${n(i.undecidedAmount)} is above the AED ${n(valueLimit)} limit.`);
  if (i.match.checks.plan !== "pass") reasons.push("The plan check did not pass.");
  if (i.match.checks.amount !== "pass") reasons.push("The claimed amount is outside tolerance.");
  for (const a of i.anomalies) reasons.push(a.message);
  if (reasons.length > 0) return { ...base, outcome: "escalated", action: "escalate", amount: 0, reasons, escalatedTo: "claims" };
  return { ...base, outcome: "done", action: "settle", amount: i.undecidedAmount, reasons: [`Confidence ${i.match.confidence.toFixed(2)}, evidence complete, AED ${n(i.undecidedAmount)} within the AED ${n(valueLimit)} limit.`], escalatedTo: null };
}
```

`src/domain/engines/agents/exceptionRecheck.ts`:
```ts
// Exception Queue Worker (G2, rules half): re-checks a failed line with alternate keys and widened tolerance,
// flags duplicates, and escalates what it cannot resolve. The reasoned note is AI; the decision is here.
import type { AgentPolicy, ClaimLine, Id, World } from "@/domain/types";
import { lineAnomalies, type AnomalyWorld } from "../anomalies";
import { n, round } from "../common";
import { confidenceFrom, matchClaimLine, type MatchWorld } from "../matching";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export type ExceptionWorld = MatchWorld & AnomalyWorld;

export interface ExceptionDecision extends DecisionBase {
  claimLineId: Id;
  resolution: "widened_tolerance" | "alternate_key" | null;
  duplicateOfLineId: Id | null;
  /** Plan lines to record on the match when resolved by alternate key. */
  promotionLineIds: Id[];
  /** Confidence after the re-check. */
  confidence: number;
}

/** Alternate keys: plan lines of the line's promotion with the same mechanic and the same SKU, or a shared store. */
export function alternatePlanLines(w: Pick<World, "promotionLines">, line: ClaimLine): Id[] {
  if (line.promotionId === null) return [];
  return w.promotionLines
    .filter((l) => l.promotionId === line.promotionId && l.mechanicId === line.mechanicId && ((line.skuId !== null && l.skuId === line.skuId) || (l.storeId !== null && line.storeIds.includes(l.storeId))))
    .map((l) => l.id);
}

export function exceptionRecheck(w: ExceptionWorld, lineId: Id, policy: AgentPolicy): ExceptionDecision {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(`claim line ${lineId} not found`);
  const widened = policyValue(policy, "widenedTolerancePct", 0.03);
  const first = matchClaimLine(w, lineId);
  const base = { claimLineId: lineId, policyApplied: { widenedTolerancePct: widened }, duplicateOfLineId: first.duplicateOfLineId };
  if (!policy.enabled) return { ...base, outcome: "skipped", resolution: null, promotionLineIds: [], confidence: first.confidence, reasons: [SWITCHED_OFF], escalatedTo: null };

  const firstAnomalies = lineAnomalies(w, lineId);
  const dup = firstAnomalies.find((a) => a.kind === "duplicate");
  if (dup !== undefined) return { ...base, duplicateOfLineId: dup.relatedLineId, outcome: "escalated", resolution: null, promotionLineIds: [], confidence: first.confidence, reasons: [dup.message], escalatedTo: "claims" };

  // Alternate keys: when no plan line is linked, re-match against the plan lines found by SKU or store.
  const reasons: string[] = [];
  let resolution: ExceptionDecision["resolution"] = null;
  let world: ExceptionWorld = w;
  const alternates = line.promotionLineIds.length === 0 ? alternatePlanLines(w, line) : [];
  if (alternates.length > 0) {
    world = { ...w, claimLines: w.claimLines.map((l) => (l.id === lineId ? { ...l, promotionLineIds: alternates } : l)) };
    resolution = "alternate_key";
    reasons.push(`Matched to ${alternates.join(", ")} by SKU or store.`);
  }
  const m = world === w ? first : matchClaimLine(world, lineId);
  const anomalies = world === w ? firstAnomalies : lineAnomalies(world, lineId);

  // Widened tolerance: an amount only slightly over is accepted within policy.
  const checks = { ...m.checks };
  if (checks.amount === "fail" && m.calc.expectedAmount > 0 && m.calc.variance <= round(m.calc.expectedAmount * widened, 2)) {
    checks.amount = "pass";
    resolution = resolution ?? "widened_tolerance";
    reasons.push(`AED ${n(m.calc.variance)} over is within the widened ${n(widened * 100)}% tolerance.`);
  }
  const confidence = confidenceFrom(checks);
  // An over-cap anomaly no longer blocks once the amount is within the widened tolerance.
  const blocking = anomalies.filter((a) => !(a.kind === "over_cap" && checks.amount === "pass"));
  const resolved = checks.plan === "pass" && checks.evidence === "pass" && checks.erp === "pass" && checks.amount === "pass" && blocking.length === 0;
  if (resolved) return { ...base, outcome: "done", resolution, promotionLineIds: alternates, confidence, reasons, escalatedTo: null };
  return { ...base, outcome: "escalated", resolution: null, promotionLineIds: [], confidence, reasons: [...m.reasons, ...anomalies.map((a) => a.message)], escalatedTo: "claims" };
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 107 passed in `src/domain/engines` (claimIntake 3, settler 6, exceptionRecheck 5 added); 401 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/agents
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): Claim Intake, Straight-Through Settler and Exception Worker policies" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Agent policies — Budget Guardian, Evidence Chaser, Deadline Shepherd

**Files:**
- Create: `src/domain/engines/agents/budgetGuardian.ts`, `src/domain/engines/agents/evidenceChaser.ts`, `src/domain/engines/agents/deadlineShepherd.ts`
- Test: `src/domain/engines/agents/budgetGuardian.test.ts`, `src/domain/engines/agents/evidenceChaser.test.ts`, `src/domain/engines/agents/deadlineShepherd.test.ts`

**Interfaces:**
- Consumes: `round` (Task 1); `isCommitting`, `envelopePosition`, `envelopeWithPlan`, type `EnvelopePosition` (Task 1); `learnReturns`, type `ForecastWorld` (Task 6); `policyValue`, `SWITCHED_OFF`, type `DecisionBase` (Task 9 `./policy`); `dubaiDayIndex` (`@/lib/time`); `AgentPolicy`, `Id`, `Promotion`, `StoreReadiness`, `StoreVisit`, `World` (`@/domain/types`).
- Produces:
  - `agents/budgetGuardian.ts`: `interface ReallocationCandidate { lineId; promotionId; partnerId; mechanicId; spend; casesPerThousand: number | null }`; `interface GuardianDecision extends DecisionBase { envelopeId; action: "none" | "warn" | "hold"; utilisationWithPlan; proposal: { lineId; promotionId; amount; utilisationAfter } | null }`; `reallocationEffect(position, amount): { committedAfter; utilisationAfter }`; `reallocationCandidates(w: ForecastWorld & Pick<World, "claimLines">, draftId, asOf): ReallocationCandidate[]`; `budgetGuardian(i: { position; candidates; policy; step? }): GuardianDecision` (policy values `warnPct` 0.9, `holdPct` 1, `maxLineCutShare` 0.6).
  - `agents/evidenceChaser.ts`: `type ChaseAction = "nudge" | "replan" | "escalate" | "none"`; `interface ChaserDecision extends DecisionBase { promotionId; daysLeft; stores: Array<{ storeId; action; visitId: Id | null; reason }> }`; `PHOTO_MECHANICS`; `evidenceChaser(p, w: Pick<World, "promotionLines" | "evidence" | "storeVisits">, asOf, policy): ChaserDecision`.
  - `agents/deadlineShepherd.ts`: `interface ReadinessPosition { readinessId; storeId; stockShortfall; confirmed; receiptVariance: number | null }`; `readinessPosition(r: StoreReadiness)`; `interface ShepherdDecision extends DecisionBase { promotionId; action: "list" | "remind" | "lock" | "none"; deadline: string | null; nonResponderStoreIds; criticalMissingStoreIds }`; `deadlineShepherd(promotionId, w: Pick<World, "storeReadiness" | "stores">, asOf, policy): ShepherdDecision`.

- [ ] **Step 1: Write the failing tests**

`src/domain/engines/agents/budgetGuardian.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { envelopePosition, envelopeWithPlan } from "../envelope";
import { budgetGuardian, reallocationCandidates, reallocationEffect } from "./budgetGuardian";

const NOW = "2026-09-24T09:00:00+04:00";
const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "budget_guardian");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const ramadan = (w: World) => {
  const p = w.promotions.find((x) => x.id === "PRM-2027-0007");
  if (p === undefined) throw new Error("seed");
  return envelopeWithPlan(p, w.supportEnvelopes, w);
};

describe("reallocation candidates for Ramadan Hydration", () => {
  const w = buildSeedWorld();
  it("ranks the New Year flyer at Dunefresh first: unspent, not started, never measured for Halden there, and the largest", () => {
    const c = reallocationCandidates(w, "PRM-2027-0007", NOW);
    expect(c.slice(0, 3).map((x) => [x.lineId, x.mechanicId, x.spend, x.casesPerThousand])).toEqual([
      ["PRM-2026-0158-L12", "mech-flyer", 64_000, null],
      ["PRM-2026-0170-L12", "mech-flyer", 12_000, null],
      ["PRM-2026-0166-L5", "mech-display", 11_200, null]
    ]);
    expect(c.some((x) => x.partnerId === "rp-palmgate")).toBe(false);
  });
  it("puts measured mechanics after unproven ones, lowest return first", () => {
    const c = reallocationCandidates(w, "PRM-2027-0007", NOW);
    const measured = c.filter((x) => x.casesPerThousand !== null).map((x) => x.casesPerThousand as number);
    expect(measured.length).toBeGreaterThan(0);
    expect([...measured].sort((a, b) => a - b)).toEqual(measured);
  });
});

describe("budgetGuardian", () => {
  it("warns at 97% and proposes AED 40,000 from the flyer (at most 60% of the line, nearest AED 10,000), escalating to Commercial Finance", () => {
    const w = buildSeedWorld();
    const d = budgetGuardian({ position: ramadan(w), candidates: reallocationCandidates(w, "PRM-2027-0007", NOW), policy: policy(w) });
    expect(d).toMatchObject({ action: "warn", outcome: "escalated", escalatedTo: "finance", utilisationWithPlan: 0.9708, policyApplied: { warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 } });
    expect(d.proposal).toEqual({ lineId: "PRM-2026-0158-L12", promotionId: "PRM-2026-0158", amount: 40_000, utilisationAfter: 0.9542 });
    expect(d.reasons).toEqual(["This plan takes the envelope to 97% of its cap.", "Moving AED 40,000 from PRM-2026-0158-L12 brings it to 95.4%."]);
  });
  it("matches the stored proposal: moving AED 40,000 leaves 2,290,000 (95.4%, below 96%)", () => {
    expect(reallocationEffect(ramadan(buildSeedWorld()), 40_000)).toEqual({ committedAfter: 2_290_000, utilisationAfter: 0.9542 });
  });
  it("caps the amount at what reaches the warn share, never above the line, and proposes nothing that rounds to 0", () => {
    const w = buildSeedWorld();
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    if (env === undefined) throw new Error("seed");
    const line = (lineId: string, spend: number) => ({ lineId, promotionId: "PRM-T", partnerId: "rp-dunefresh", mechanicId: "mech-flyer", spend, casesPerThousand: null });
    // 1,720,000 + 470,000 = 2,190,000: the 30,000 back to the 90% warn share is less than 60% of 64,000.
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 470_000 }), candidates: [line("L-A", 64_000)], policy: policy(w) }).proposal).toEqual({ lineId: "L-A", promotionId: "PRM-T", amount: 30_000, utilisationAfter: 0.9 });
    // 60% of 9,000 = 5,400 rounds to 10,000, more than the line: capped at 9,000. 60% of 8,000 = 4,800 rounds to 0: no proposal.
    expect(budgetGuardian({ position: ramadan(w), candidates: [line("L-B", 9_000)], policy: policy(w) }).proposal?.amount).toBe(9_000);
    expect(budgetGuardian({ position: ramadan(w), candidates: [line("L-C", 8_000)], policy: policy(w) }).proposal).toBeNull();
    expect(budgetGuardian({ position: ramadan(w), candidates: [line("L-D", 64_000)], policy: policy(w, { values: {} }) }).policyApplied).toEqual({ warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 });
  });
  it("holds above the cap, stays quiet below the warn share and is silent when switched off", () => {
    const w = buildSeedWorld();
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    if (env === undefined) throw new Error("seed");
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 700_000 }), candidates: [], policy: policy(w) })).toMatchObject({ action: "hold", proposal: null, reasons: ["Held: this plan takes the envelope to 101% of its cap."] });
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 439_999 }), candidates: [], policy: policy(w) })).toMatchObject({ action: "none", outcome: "skipped" });
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 440_000 }), candidates: [], policy: policy(w) }).action).toBe("warn");
    expect(budgetGuardian({ position: ramadan(w), candidates: [], policy: policy(w, { enabled: false }) })).toMatchObject({ outcome: "skipped", reasons: ["Switched off in the Agent console."] });
  });
});
```

`src/domain/engines/agents/evidenceChaser.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { AgentPolicy, Promotion, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { evidenceChaser } from "./evidenceChaser";

const DAWN = "2026-09-24T06:00:00+04:00";
const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "evidence_chaser");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const promo = (w: World, id: string): Promotion => {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p;
};

describe("evidenceChaser at 06:00 on the design day", () => {
  const w = buildSeedWorld();
  it("nudges Joel for Palmgate Mirdif, five days before Back to School Hair Care closes", () => {
    const d = evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w));
    expect(d).toMatchObject({ daysLeft: 5, outcome: "done", escalatedTo: null, policyApplied: { chaseDaysBefore: 5, escalateDaysBefore: 2 } });
    expect(d.stores).toEqual([{ storeId: "st-pg-mirdif", action: "nudge", visitId: "VS-2026-0149-mirdif", reason: "Visit due today and no photo yet." }]);
  });
  it("nudges the two Souqline pallet displays visited today", () => {
    expect(evidenceChaser(promo(w, "PRM-2026-0151"), w, DAWN, policy(w)).stores.map((s) => [s.storeId, s.action])).toEqual([["st-sq-al-quoz", "nudge"], ["st-sq-ras-al-khor", "nudge"]]);
  });
  it("skips promotions that are not in market or need no photos", () => {
    expect(evidenceChaser(promo(w, "PRM-2026-0142"), w, DAWN, policy(w)).reasons).toEqual(["The promotion is not in market."]);
    expect(evidenceChaser(promo(w, "PRM-2026-0150"), w, DAWN, policy(w)).reasons).toEqual(["No mechanic needs store photos."]);
  });
});

describe("evidenceChaser boundaries", () => {
  it("escalates to Trade Marketing at T−2 days, and re-plans a missed visit before that", () => {
    const w = buildSeedWorld();
    const p = promo(w, "PRM-2026-0149");
    expect(evidenceChaser(p, w, "2026-09-27T06:00:00+04:00", policy(w))).toMatchObject({ daysLeft: 2, outcome: "escalated", escalatedTo: "trade", stores: [{ storeId: "st-pg-mirdif", action: "escalate" }] });
    const visit = w.storeVisits.find((v) => v.id === "VS-2026-0149-mirdif");
    if (visit === undefined) throw new Error("seed");
    visit.status = "missed";
    expect(evidenceChaser(p, w, DAWN, policy(w)).stores[0]).toMatchObject({ action: "replan", reason: "The planned visit was missed." });
  });
  it("leaves a store alone while its visit is planned in time, and nudges once the window is near", () => {
    const w = buildSeedWorld();
    const visit = w.storeVisits.find((v) => v.id === "VS-2026-0149-mirdif");
    if (visit === undefined) throw new Error("seed");
    visit.scheduledFor = "2026-09-26T10:30:00+04:00";
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, "2026-09-20T06:00:00+04:00", policy(w))).toMatchObject({ daysLeft: 9, outcome: "skipped", stores: [] });
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w)).stores[0]).toMatchObject({ action: "nudge", reason: "The window closes in 5 days." });
    expect(evidenceChaser(promo(w, "PRM-2026-0149"), w, DAWN, policy(w, { enabled: false })).reasons).toEqual(["Switched off in the Agent console."]);
  });
});
```

`src/domain/engines/agents/deadlineShepherd.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { deadlineShepherd, readinessPosition } from "./deadlineShepherd";

const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "deadline_shepherd");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const NON_RESPONDERS = ["st-pg-jvc", "st-pg-marina", "st-pg-al-nahda", "st-pg-al-ain", "st-pg-rak"];

describe("deadlineShepherd on Autumn Crisps Display (window closes 27 Sep 18:00)", () => {
  const w = buildSeedWorld();
  it("lists the 5 non-responders on the morning tick", () => {
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-24T06:02:00+04:00", policy(w))).toMatchObject({ action: "list", outcome: "done", deadline: "2026-09-27T18:00:00+04:00", nonResponderStoreIds: NON_RESPONDERS, reasons: ["5 stores have not confirmed quantities."] });
  });
  it("reminds from T−1h (inclusive) and not a minute earlier", () => {
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T16:59:00+04:00", policy(w)).action).toBe("list");
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T17:00:00+04:00", policy(w))).toMatchObject({ action: "remind", reasons: ["The window closes within 1 hour. 5 stores have not confirmed quantities."] });
  });
  it("locks at the deadline and escalates the missing tier A store (Dubai Marina)", () => {
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T18:00:00+04:00", policy(w))).toMatchObject({ action: "lock", outcome: "escalated", escalatedTo: "trade", criticalMissingStoreIds: ["st-pg-marina"] });
  });
  it("does nothing when everyone confirmed or when switched off", () => {
    expect(deadlineShepherd("PRM-2026-0149", w, "2026-09-24T06:02:00+04:00", policy(w))).toMatchObject({ action: "none", outcome: "skipped" });
    expect(deadlineShepherd("PRM-2026-0153", w, "2026-09-27T18:00:00+04:00", policy(w, { enabled: false })).outcome).toBe("skipped");
  });
});

describe("readinessPosition", () => {
  it("derives the 2 stores short of ERP stock and the Deira receipt 40 cases short", () => {
    const w = buildSeedWorld();
    const short = w.storeReadiness.filter((r) => r.promotionId === "PRM-2026-0153").map(readinessPosition).filter((r) => r.stockShortfall > 0);
    expect(short.map((r) => [r.storeId, r.stockShortfall])).toEqual([["st-pg-al-nahda", 180], ["st-pg-al-ain", 180]]);
    const deira = w.storeReadiness.find((r) => r.id === "RD-2026-0142-deira");
    if (deira === undefined) throw new Error("seed");
    expect(readinessPosition(deira)).toMatchObject({ confirmed: true, receiptVariance: -40, stockShortfall: 0 });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/engines/agents/budgetGuardian.test.ts src/domain/engines/agents/evidenceChaser.test.ts src/domain/engines/agents/deadlineShepherd.test.ts`
Expected: FAIL — `Failed to resolve import "./budgetGuardian"` (and `"./evidenceChaser"`, `"./deadlineShepherd"`).

- [ ] **Step 3: Implement the three agent modules**

Check while typing: warn line 0.9 × 2,400,000 = 2,160,000; 2,330,000 − 2,160,000 = 170,000 back to the warn share; 60% of the 64,000 flyer is 38,400, the smaller, which rounds to 40,000; 2,290,000 ÷ 2,400,000 = 0.9542.

`src/domain/engines/agents/budgetGuardian.ts`:
```ts
// Budget Guardian (G6, rules half): warns at ≥ warn share, holds new drafts above the hold share, and proposes a
// reallocation from an unspent, low-evidence line. The explanation is AI; the decision and the numbers are here.
import type { AgentPolicy, Id, World } from "@/domain/types";
import { round } from "../common";
import { isCommitting, type EnvelopePosition } from "../envelope";
import { learnReturns, type ForecastWorld } from "../forecast";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface ReallocationCandidate {
  lineId: Id;
  promotionId: Id;
  partnerId: Id;
  mechanicId: Id;
  spend: number;
  /** The mechanic's return for that brand owner × partner; null = never measured there (unproven). */
  casesPerThousand: number | null;
}

export interface GuardianDecision extends DecisionBase {
  envelopeId: Id;
  action: "none" | "warn" | "hold";
  utilisationWithPlan: number;
  proposal: { lineId: Id; promotionId: Id; amount: number; utilisationAfter: number } | null;
}

/** Utilisation after moving `amount` out of committed lines on the same envelope. */
export function reallocationEffect(position: EnvelopePosition, amount: number): { committedAfter: number; utilisationAfter: number } {
  const committedAfter = position.committedWithPreview - amount;
  return { committedAfter, utilisationAfter: position.cap > 0 ? round(committedAfter / position.cap, 4) : 0 };
}

/**
 * Unspent lines on the envelope's other committing promotions that have not started, at other retail partners than the
 * draft's (support is not taken from the same retailer). Ranked: unproven mechanics first, then the lowest measured
 * return, then the largest spend.
 */
export function reallocationCandidates(w: ForecastWorld & Pick<World, "claimLines">, draftId: Id, asOf: string): ReallocationCandidate[] {
  const draft = w.promotions.find((p) => p.id === draftId);
  if (draft === undefined) throw new Error(`promotion ${draftId} not found`);
  const claimed = new Set(w.claimLines.flatMap((l) => l.promotionLineIds));
  const out: ReallocationCandidate[] = [];
  for (const p of w.promotions.filter((x) => x.id !== draft.id && x.envelopeId === draft.envelopeId && isCommitting(x) && x.start > asOf && x.partnerId !== draft.partnerId)) {
    const returns = learnReturns(w, p.id, asOf);
    for (const l of w.promotionLines.filter((x) => x.promotionId === p.id && !claimed.has(x.id))) {
      const r = returns.find((x) => x.mechanicId === l.mechanicId);
      out.push({ lineId: l.id, promotionId: p.id, partnerId: p.partnerId, mechanicId: l.mechanicId, spend: l.plannedSpend, casesPerThousand: r !== undefined && r.source === "comparable" ? r.casesPerThousand : null });
    }
  }
  const rank = (c: ReallocationCandidate) => (c.casesPerThousand === null ? -1 : c.casesPerThousand);
  return out.sort((a, b) => rank(a) - rank(b) || b.spend - a.spend || a.lineId.localeCompare(b.lineId));
}

export function budgetGuardian(i: { position: EnvelopePosition; candidates: readonly ReallocationCandidate[]; policy: AgentPolicy; step?: number }): GuardianDecision {
  const warnPct = policyValue(i.policy, "warnPct", 0.9);
  const holdPct = policyValue(i.policy, "holdPct", 1);
  const maxLineCutShare = policyValue(i.policy, "maxLineCutShare", 0.6);
  const step = i.step ?? 10_000;
  const used = i.position.utilisationWithPreview;
  const base = { envelopeId: i.position.envelopeId, utilisationWithPlan: round(used, 4), policyApplied: { warnPct, holdPct, maxLineCutShare } };
  if (!i.policy.enabled) return { ...base, outcome: "skipped", action: "none", proposal: null, reasons: [SWITCHED_OFF], escalatedTo: null };
  if (used < warnPct) return { ...base, outcome: "skipped", action: "none", proposal: null, reasons: [`The envelope stays at ${Math.round(used * 100)}% of its cap.`], escalatedTo: null };
  const action = used > holdPct ? "hold" : "warn";
  const top = i.candidates[0];
  // Never more than maxLineCutShare of the line (the activity must stay executable) nor more than brings the envelope back
  // to the warn share; rounded to the nearest step and never above the line.
  const needed = i.position.committedWithPreview - warnPct * i.position.cap;
  const amount = top === undefined ? 0 : Math.min(top.spend, round(Math.min(top.spend * maxLineCutShare, needed) / step) * step);
  const proposal = top === undefined || amount <= 0 ? null : { lineId: top.lineId, promotionId: top.promotionId, amount, utilisationAfter: reallocationEffect(i.position, amount).utilisationAfter };
  const reasons = [action === "hold" ? `Held: this plan takes the envelope to ${Math.round(used * 100)}% of its cap.` : `This plan takes the envelope to ${Math.round(used * 100)}% of its cap.`];
  if (proposal !== null) reasons.push(`Moving AED ${proposal.amount.toLocaleString("en-US")} from ${proposal.lineId} brings it to ${Math.round(proposal.utilisationAfter * 1000) / 10}%.`);
  return { ...base, outcome: "escalated", action, proposal, reasons, escalatedTo: "finance" };
}
```

`src/domain/engines/agents/evidenceChaser.ts`:
```ts
// Evidence Chaser (G7, Rules): for promotions in market, chases stores with no photo before the window closes.
import type { AgentPolicy, Id, Promotion, StoreVisit, World } from "@/domain/types";
import { dubaiDayIndex } from "@/lib/time";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export type ChaseAction = "nudge" | "replan" | "escalate" | "none";

export interface ChaserDecision extends DecisionBase {
  promotionId: Id;
  /** Whole Dubai days from asOf to the window's last day (0 = closes today). */
  daysLeft: number;
  stores: Array<{ storeId: Id; action: ChaseAction; visitId: Id | null; reason: string }>;
}

/** Mechanics whose claim needs a store photo. */
export const PHOTO_MECHANICS: ReadonlySet<Id> = new Set(["mech-display", "mech-listing", "mech-sampling"]);

export function evidenceChaser(p: Promotion, w: Pick<World, "promotionLines" | "evidence" | "storeVisits">, asOf: string, policy: AgentPolicy): ChaserDecision {
  const chaseDays = policyValue(policy, "chaseDaysBefore", 5);
  const escalateDays = policyValue(policy, "escalateDaysBefore", 2);
  const daysLeft = dubaiDayIndex(Date.parse(p.end)) - dubaiDayIndex(Date.parse(asOf));
  const base = { promotionId: p.id, daysLeft, policyApplied: { chaseDaysBefore: chaseDays, escalateDaysBefore: escalateDays } };
  if (!policy.enabled) return { ...base, outcome: "skipped", stores: [], reasons: [SWITCHED_OFF], escalatedTo: null };
  const inMarket = p.status === "approved" && p.start <= asOf && daysLeft >= 0;
  const needsPhotos = w.promotionLines.some((l) => l.promotionId === p.id && PHOTO_MECHANICS.has(l.mechanicId));
  if (!inMarket || !needsPhotos) return { ...base, outcome: "skipped", stores: [], reasons: [inMarket ? "No mechanic needs store photos." : "The promotion is not in market."], escalatedTo: null };
  const today = asOf.slice(0, 10);
  const stores: ChaserDecision["stores"] = [];
  for (const storeId of p.storeIds) {
    if (w.evidence.some((e) => e.promotionId === p.id && e.storeId === storeId)) continue;
    const visit: StoreVisit | undefined = w.storeVisits.find((v) => v.promotionId === p.id && v.storeId === storeId);
    const visitId = visit?.id ?? null;
    if (daysLeft <= escalateDays) stores.push({ storeId, action: "escalate", visitId, reason: `No proof ${daysLeft} ${daysLeft === 1 ? "day" : "days"} before the window closes.` });
    else if (visit?.status === "missed") stores.push({ storeId, action: "replan", visitId, reason: "The planned visit was missed." });
    else if (visit?.status === "scheduled" && visit.scheduledFor.slice(0, 10) <= today) stores.push({ storeId, action: "nudge", visitId, reason: "Visit due today and no photo yet." });
    else if (visit === undefined || visit.scheduledFor > p.end) stores.push({ storeId, action: "replan", visitId, reason: "No visit is planned inside the window." });
    else if (daysLeft <= chaseDays) stores.push({ storeId, action: "nudge", visitId, reason: `The window closes in ${daysLeft} days.` });
  }
  const escalate = stores.some((s) => s.action === "escalate");
  const acted = stores.filter((s) => s.action !== "none");
  return { ...base, outcome: acted.length === 0 ? "skipped" : escalate ? "escalated" : "done", stores, reasons: acted.length === 0 ? ["Every store has a photo or a visit in time."] : acted.map((s) => `${s.storeId}: ${s.reason}`), escalatedTo: escalate ? "trade" : null };
}
```

`src/domain/engines/agents/deadlineShepherd.ts`:
```ts
// Deadline Shepherd (G8, Rules): lists non-responders while a readiness window is open, reminds at T−reminderHours,
// locks at the deadline and escalates a missing critical (tier A) store. Also derives readiness shortfall and variance.
import type { AgentPolicy, Id, StoreReadiness, World } from "@/domain/types";
import { policyValue, SWITCHED_OFF, type DecisionBase } from "./policy";

export interface ReadinessPosition {
  readinessId: Id;
  storeId: Id;
  /** Planned cases the ERP stock cannot cover (0 when covered). */
  stockShortfall: number;
  confirmed: boolean;
  /** received − confirmed; null until receipt is recorded. Negative = short. */
  receiptVariance: number | null;
}

export function readinessPosition(r: StoreReadiness): ReadinessPosition {
  return {
    readinessId: r.id,
    storeId: r.storeId,
    stockShortfall: Math.max(0, r.plannedQty - r.erpStockQty),
    confirmed: r.confirmedQty !== null,
    receiptVariance: r.receivedQty === null || r.confirmedQty === null ? null : r.receivedQty - r.confirmedQty
  };
}

export interface ShepherdDecision extends DecisionBase {
  promotionId: Id;
  action: "list" | "remind" | "lock" | "none";
  /** The window's deadline (earliest confirmBy among the rows). */
  deadline: string | null;
  nonResponderStoreIds: Id[];
  criticalMissingStoreIds: Id[];
}

export function deadlineShepherd(promotionId: Id, w: Pick<World, "storeReadiness" | "stores">, asOf: string, policy: AgentPolicy): ShepherdDecision {
  const reminderHours = policyValue(policy, "reminderHours", 1);
  const rows = w.storeReadiness.filter((r) => r.promotionId === promotionId);
  const deadline = rows.map((r) => r.confirmBy).sort()[0] ?? null;
  const nonResponders = rows.filter((r) => r.confirmedQty === null).map((r) => r.storeId);
  const critical = nonResponders.filter((s) => w.stores.find((x) => x.id === s)?.tier === "A");
  const base = { promotionId, deadline, nonResponderStoreIds: nonResponders, criticalMissingStoreIds: [] as Id[], policyApplied: { reminderHours } };
  if (!policy.enabled) return { ...base, outcome: "skipped", action: "none", reasons: [SWITCHED_OFF], escalatedTo: null };
  if (deadline === null || nonResponders.length === 0) return { ...base, outcome: "skipped", action: "none", reasons: ["Every store has confirmed."], escalatedTo: null };
  const now = Date.parse(asOf);
  const due = Date.parse(deadline);
  const count = `${nonResponders.length} ${nonResponders.length === 1 ? "store has" : "stores have"} not confirmed quantities.`;
  if (now >= due) {
    return { ...base, criticalMissingStoreIds: critical, outcome: critical.length > 0 ? "escalated" : "done", action: "lock", reasons: [`Window locked. ${count}`, ...critical.map((s) => `${s} is a tier A store.`)], escalatedTo: critical.length > 0 ? "trade" : null };
  }
  if (now >= due - reminderHours * 3_600_000) return { ...base, outcome: "done", action: "remind", reasons: [`The window closes within ${reminderHours} ${reminderHours === 1 ? "hour" : "hours"}. ${count}`], escalatedTo: null };
  return { ...base, outcome: "done", action: "list", reasons: [count], escalatedTo: null };
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck`
Expected: 123 passed in `src/domain/engines` (budgetGuardian 6, evidenceChaser 5, deadlineShepherd 5 added); 417 in total; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/agents/budgetGuardian.ts src/domain/engines/agents/budgetGuardian.test.ts src/domain/engines/agents/evidenceChaser.ts src/domain/engines/agents/evidenceChaser.test.ts src/domain/engines/agents/deadlineShepherd.ts src/domain/engines/agents/deadlineShepherd.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): Budget Guardian, Evidence Chaser and Deadline Shepherd policies" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: The engines barrel, the purity guard and story reproduction

**Files:**
- Create: `src/domain/engines/index.ts`
- Test: `src/domain/engines/purity.test.ts`, `src/domain/engines/story.test.ts`

**Interfaces:**
- Consumes: every engine module from Tasks 1–10 (not `common.ts`, which stays internal); `buildSeedWorld()` (`@/seed/world`, test only); `ClaimLine`, `Dispute`, `World` (`@/domain/types`).
- Produces: `src/domain/engines/index.ts` re-exporting every engine module — the single import point for 2D screens, 2E screens and the 2F agent runtime (`import { matchClaim, envelopeWithPlan, … } from "@/domain/engines"`).

- [ ] **Step 1: Write the failing tests**

The story test replays two moments on copies of the seed: `beforeOvernight()` (the six overnight claims read, nothing decided) and `afterAct3()` (the dispute outcome 2B's services test drives: 36,000 + 22,800 disputed; 24,000 + 22,800 recovered; 12,000 accepted on Faisal's Motor City photo; 144,000 settled).

`src/domain/engines/purity.test.ts`:
```ts
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = fileURLToPath(new URL(".", import.meta.url));
const sources = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(d, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(d, e.name)] : []));

const FORBIDDEN: Array<[RegExp, string]> = [
  [/\bwindow\.[a-z]/i, "window"],
  [/\blocalStorage\b/, "localStorage"],
  [/\bfetch\(/, "fetch"],
  [/Date\.now\(/, "Date.now"],
  [/Math\.random\(/, "Math.random"],
  [/new Date\(\)/, "new Date()"],
  [/from "@\/(services|seed|demo|shell|app)[/"]/, "a data, demo or UI implementation"],
  [/from "react/, "React"],
  [/^import (?!type )[^;]*from "@\/ui\//m, "a runtime import from ui/"]
];

describe("domain engines", () => {
  it("stay pure: no I/O, no clock, no randomness, no data or UI implementation (spec §3)", () => {
    const bad = sources(dir).flatMap((f) => FORBIDDEN.filter(([re]) => re.test(readFileSync(f, "utf8"))).map(([, what]) => `${relative(dir, f)} uses ${what}`));
    expect(bad).toEqual([]);
  });
  it("export every engine module from the index", () => {
    const index = readFileSync(join(dir, "index.ts"), "utf8");
    const modules = sources(dir).map((f) => `./${relative(dir, f).replace(/\.ts$/, "")}`).filter((m) => m !== "./index" && m !== "./common");
    expect(modules.filter((m) => !index.includes(`from "${m}"`))).toEqual([]);
  });
});
```

`src/domain/engines/story.test.ts`:
```ts
// Story reproduction: the 2C engines, run over the 2B seed world, give the numbers STORYLINE.md promises.
// Every value is what the engines compute; 2B Task 8b reconciled the seed with them (DECISIONS D18).
import { describe, expect, it } from "vitest";
import type { ClaimLine, Dispute, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import {
  authorityForPromotion, budgetGuardian, caughtBeforePayment, claimCycle, claimIntakeDecision, claimPackFigures, deadlineShepherd, envelopeWithPlan, evidenceChaser,
  evidenceCoverage, exceptionQueue, exceptionRecheck, executionStatus, forecastPromotion, fundsRiskForPromotion, geofenceCheck, learnReturns,
  lineAnomalies, matchClaim, matchClaimLine, overClaimsByPartner, predictBounce, readinessPosition, reallocationCandidates, reallocationEffect, reviewedBeforeNext,
  rulesVerdict, settleOrEscalate, upliftReview
} from "./index";

const NOW = "2026-09-24T09:00:00+04:00";
const OVERNIGHT = ["DN-PG-2291", "DF-CLM-0612", "DF-CLM-0613", "SQ-DN-3307", "DF-CLM-0614", "DF-CLM-0615"];

function find<T extends { id: string }>(xs: T[], id: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`missing ${id}`);
  return x;
}
const agentPolicy = (w: World, agent: string) => {
  const p = w.agentPolicies.find((x) => x.agent === agent);
  if (p === undefined) throw new Error(agent);
  return p;
};
const undecided = (l: ClaimLine) => l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;

/** The world as the agents saw it at 22:00 the night before: the overnight claims read, nothing decided or settled. */
function beforeOvernight(): World {
  const w = buildSeedWorld();
  for (const l of w.claimLines.filter((x) => OVERNIGHT.includes(x.claimId))) Object.assign(l, { acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 });
  w.settlements = w.settlements.filter((s) => !OVERNIGHT.includes(s.claimId));
  return w;
}

/** Acts 2–3 applied to the seed: 58,800 disputed; Palmgate concedes the duplicate and 2 stores; Motor City proven by Faisal's photo; 144,000 settled. */
function afterAct3(): World {
  const w = buildSeedWorld();
  Object.assign(find(w.claimLines, "DN-PG-2291-L4"), { acceptedAmount: 144_000, recoveredAmount: 24_000 });
  Object.assign(find(w.claimLines, "DN-PG-2291-L5"), { recoveredAmount: 22_800 });
  const mariam = { kind: "human" as const, personId: "ps-mariam" };
  const dispute = (id: string, claimLineId: string, amount: number, reason: Dispute["reason"], recovered: number, accepted: number): Dispute => ({
    id, claimId: "DN-PG-2291", claimLineId, claimPackId: null, partnerId: "rp-palmgate", principalId: null, amount, storeIds: [], reason, status: "resolved",
    raisedBy: mariam, raisedAt: "2026-09-24T10:00:00+04:00", slaDueAt: "2026-10-04T10:00:00+04:00", letterId: null, thread: [], outcome: { recovered, accepted, writtenOff: 0 }, resolvedAt: "2026-09-24T14:00:00+04:00"
  });
  w.disputes.push(dispute("DSP-2026-031", "DN-PG-2291-L4", 36_000, "missing_evidence", 24_000, 12_000), dispute("DSP-2026-032", "DN-PG-2291-L5", 22_800, "duplicate", 22_800, 0));
  const motorCity = find(w.stores, "st-pg-motor-city");
  const template = find(w.evidence, "EV-2026-0142-al-barsha");
  w.evidence.push({ ...structuredClone(template), id: "EV-N-0001", visitId: null, storeId: motorCity.id, capturedAt: "2026-08-12T10:00:00+04:00", capturedBy: { kind: "retailer", personId: "ps-faisal" }, lat: motorCity.lat, lng: motorCity.lng, geofence: "inside" });
  w.settlements.push({ id: "STL-2026-0324", claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 144_000 }], amount: 144_000, approvedBy: mariam, approvedAt: "2026-09-24T15:00:00+04:00", status: "approved", erpPosting: "queued", creditNoteId: "CN-2026-0424" });
  return w;
}

describe("Thread 1 · Summer Chill in the money half", () => {
  it("Act 2: Claim Intake creates DN-PG-2291 alone; its 3 price-off lines settle straight through for AED 277,400", () => {
    const w = beforeOvernight();
    const dn = find(w.claims, "DN-PG-2291");
    const read = w.claimLines.filter((l) => l.claimId === dn.id).map((l) => l.claimedAmount);
    expect(claimIntakeDecision({ intakeConfidence: dn.intakeConfidence, promotionId: dn.promotionId, documentTotal: dn.documentTotal, lineAmounts: read, policy: agentPolicy(w, "claim_intake") })).toMatchObject({ action: "create", totalsDifference: 0 });
    expect([read.length, dn.documentTotal]).toEqual([5, 468_200]);
    const matches = matchClaim(w, "DN-PG-2291");
    const decisions = matches.map((m) => settleOrEscalate({ match: m, anomalies: lineAnomalies(w, m.claimLineId), undecidedAmount: undecided(find(w.claimLines, m.claimLineId)), policy: agentPolicy(w, "straight_through_settler") }));
    expect(decisions.map((d) => d.action)).toEqual(["settle", "settle", "settle", "escalate", "escalate"]);
    for (const m of matches.slice(0, 3)) expect(m.confidence).toBeGreaterThanOrEqual(0.9);
    expect(decisions.reduce((a, d) => a + d.amount, 0)).toBe(277_400);
  });
  it("Act 2: the evidence gate holds AED 36,000 for 3 stores and the duplicate of DN-PG-2244 is caught: AED 58,800 at risk", () => {
    const w = buildSeedWorld();
    const [, , , display, dup] = matchClaim(w, "DN-PG-2291");
    expect(display.gate.verifiedStoreIds).toHaveLength(11);
    expect(display.gate.blockedStoreIds.map((s) => find(w.stores, s).name)).toEqual(["Palmgate Silicon Oasis", "Palmgate Motor City", "Palmgate Al Qusais"]);
    expect([display.gate.heldAmount, display.calc.expectedAmount]).toEqual([36_000, 132_000]);
    expect(dup.duplicateOfLineId).toBe("DN-PG-2244-L1");
    expect(exceptionRecheck(w, "DN-PG-2291-L5", agentPolicy(w, "exception_worker"))).toMatchObject({ outcome: "escalated", duplicateOfLineId: "DN-PG-2244-L1" });
    const queue = exceptionQueue(w);
    expect(queue.map((x) => x.claimLineId)).toEqual(["DN-PG-2291-L4", "DN-PG-2291-L5"]);
    expect(queue.reduce((a, x) => a + x.valueAtRisk, 0)).toBe(58_800);
  });
  it("Act 1: the cockpit's four pilot metrics, computed from records (not the gallery's sample values)", () => {
    const w = buildSeedWorld();
    expect(claimCycle(w).averageDays).toBe(4.2);
    expect(evidenceCoverage(w).share).toBe(0.9693);
    expect(caughtBeforePayment(w).caught).toBe(19_600);
    expect(reviewedBeforeNext(w, NOW).share).toBe(0.75);
    expect(overClaimsByPartner(w)[0]).toEqual({ partnerId: "rp-palmgate", amount: 69_000 });
  });
  it("Act 1: overnight the Settler policy settles 9 lines for AED 486,000", () => {
    const w = beforeOvernight();
    const lines = w.claimLines.filter((l) => OVERNIGHT.includes(l.claimId) && !["DN-PG-2291-L4", "DN-PG-2291-L5"].includes(l.id));
    const decide = (l: ClaimLine) => settleOrEscalate({ match: matchClaimLine(w, l.id), anomalies: lineAnomalies(w, l.id), undecidedAmount: undecided(l), policy: agentPolicy(w, "straight_through_settler") });
    const settled = lines.filter((l) => decide(l).action === "settle");
    expect(lines).toHaveLength(9);
    expect(settled.map((l) => l.id)).toEqual(lines.map((l) => l.id));
    expect(settled.reduce((a, l) => a + l.claimedAmount, 0)).toBe(486_000);
  });
  it("Act 1: every seeded Settler run stores the confidence code computes: the lowest match confidence over the lines it settled", () => {
    const w = buildSeedWorld();
    const runs = w.agentRuns.filter((r) => r.agent === "straight_through_settler");
    expect(runs).toHaveLength(10);
    for (const r of runs) {
      const settled = new Set(r.recordsTouched.filter((t) => t.kind === "claimLine").map((t) => t.id));
      const claimIds = [...new Set(w.claimLines.filter((l) => settled.has(l.id)).map((l) => l.claimId))];
      expect(claimIds, r.id).toHaveLength(1);
      const confidences = matchClaim(w, claimIds[0]).filter((m) => settled.has(m.claimLineId)).map((m) => m.confidence);
      expect(confidences, r.id).toHaveLength(settled.size);
      expect(r.confidence, r.id).toBe(Math.min(...confidences));
    }
  });
  it("Act 3: once Palmgate concedes, caught before payment moves from 19,600 to 78,400 and recovered to 54,800", () => {
    const w = afterAct3();
    expect(caughtBeforePayment(w)).toMatchObject({ caught: 78_400, recovered: 54_800 });
    expect(claimCycle(w).openClaimIds).toEqual([]);
  });
  it("Act 4: the Summer Chill claim pack is AED 444,200 with 100% of settled spend evidenced", () => {
    const f = claimPackFigures(afterAct3(), "CP-2026-014");
    expect([f.amount, f.evidenceCoverage, f.meetsCoveragePolicy]).toEqual([444_200, 1, true]);
    expect(f.byMechanic).toEqual([{ mechanicId: "mech-price-off", amount: 300_200 }, { mechanicId: "mech-display", amount: 144_000 }]);
  });
  it("Act 5: the lift was real but uneven: +33.9% over a seasonal baseline, net of the 1L range and a dip; display beat price-off per dirham", () => {
    const r = upliftReview(buildSeedWorld(), "PRM-2026-0142");
    expect([r.upliftPct, r.cannibalisedSkuIds, r.cannibalisedUnits > 0, r.dipUnits > 0, r.netIncrementalUnits]).toEqual([0.3394, ["sku-hc-or1", "sku-hc-mg1"], true, true, 7_610.96]);
    const per = Object.fromEntries(r.byMechanic.map((m) => [m.mechanicId, m.casesPerThousand]));
    expect(per).toEqual({ "mech-price-off": 15.97, "mech-display": 21.35 });
  });
});

describe("Thread 2 · Ramadan Hydration 2027 in the front half", () => {
  const w = buildSeedWorld();
  const rh = find(w.promotions, "PRM-2027-0007");
  const env = envelopeWithPlan(rh, w.supportEnvelopes, w);

  it("Act 6: the plan takes Halden FY27 H1 from 1,720,000 to 2,330,000 of 2,400,000: 97%", () => {
    expect([env.committed, env.committedWithPreview, env.cap, Math.round(env.utilisationWithPreview * 100), env.tone]).toEqual([1_720_000, 2_330_000, 2_400_000, 97, "attention"]);
  });
  it("Act 6: the Budget Guardian warns and proposes moving 40K from the New Year flyer at Dunefresh, which keeps the envelope below 96%", () => {
    const d = budgetGuardian({ position: env, candidates: reallocationCandidates(w, rh.id, NOW), policy: agentPolicy(w, "budget_guardian") });
    expect([d.action, d.escalatedTo, d.proposal?.lineId, d.proposal?.amount]).toEqual(["warn", "finance", "PRM-2026-0158-L12", 40_000]);
    const moved = reallocationEffect(env, d.proposal?.amount ?? 0);
    expect(moved.committedAfter).toBe(2_290_000);
    expect(moved.utilisationAfter).toBeLessThan(0.96);
  });
  it("Act 6: the bounce predictor flags the 2 stores without targets; the forecast gives a range, its drivers and a pre-event P&L", () => {
    expect(predictBounce(w, rh.id).storesWithoutTargets).toEqual(["st-pg-al-ain", "st-pg-rak"]);
    const f = forecastPromotion(w, rh.id, { asOf: NOW });
    expect([f.baselineSource, f.drivers.season, f.drivers.lastCycle, f.incrementalUnits.low, f.incrementalUnits.high, f.roi.point]).toEqual(["last_year", 0.1469, 0.4638, 8_059.09, 12_526.23, -0.7241]);
    expect(learnReturns(w, rh.id, NOW).map((r) => [r.mechanicId, r.source])).toEqual([["mech-display", "comparable"], ["mech-price-off", "comparable"], ["mech-foc", "principal"]]);
  });
  it("Act 7: 610K at a strategic account needs the General Manager; Palmgate ran 18% above approved; the rules verdict is Approve with note", () => {
    const authority = authorityForPromotion(rh, w);
    expect([authority.requiredLevel, authority.approverTitle, authority.authorityRequired, authority.next]).toEqual([2, "General Manager", 1, "authority"]);
    const risk = fundsRiskForPromotion(w, rh.id);
    expect([risk.facts.requestInflationPct, risk.band]).toEqual([18, "medium"]);
    const fixed = structuredClone(w);
    const p = find(fixed.promotions, rh.id);
    Object.assign(p, { partnerCommitment: "14 gondola ends", proposalAgreedAt: "2026-09-24T11:00:00+04:00" });
    for (const l of fixed.promotionLines) if (l.promotionId === rh.id && l.mechanicId === "mech-display" && l.targetQty === null) l.targetQty = 600;
    expect(rulesVerdict({ envelope: env, risk, bounce: predictBounce(fixed, rh.id), authority, partnerName: "Palmgate" }).label).toBe("Approve with note");
  });
  it("Act 8: the Deadline Shepherd lists, reminds at T−1h and locks the window; 2 stores are short of ERP stock", () => {
    const pol = agentPolicy(w, "deadline_shepherd");
    expect(["2026-09-24T06:02:00+04:00", "2026-09-27T17:00:00+04:00", "2026-09-27T18:00:00+04:00"].map((t) => deadlineShepherd("PRM-2026-0153", w, t, pol).action)).toEqual(["list", "remind", "lock"]);
    expect(w.storeReadiness.filter((r) => r.promotionId === "PRM-2026-0153").map(readinessPosition).filter((r) => r.stockShortfall > 0)).toHaveLength(2);
  });
  it("Act 9: 12 of 14 stores verified, 1 price issue, 1 not yet visited; the Al Barsha photo is inside the geofence; Mirdif was nudged", () => {
    const hair = find(w.promotions, "PRM-2026-0149");
    expect(executionStatus(hair, w.evidence, w.storeVisits).text).toBe("12 of 14 stores verified; 1 price issue; 1 store not yet visited");
    expect(geofenceCheck(find(w.evidence, "EV-2026-0142-al-barsha"), find(w.stores, "st-pg-al-barsha"), w.policies[0].geofenceRadiusM).verdict).toBe("inside");
    expect(evidenceChaser(hair, w, "2026-09-24T06:00:00+04:00", agentPolicy(w, "evidence_chaser")).stores.map((s) => [s.storeId, s.action])).toEqual([["st-pg-mirdif", "nudge"]]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/engines/purity.test.ts src/domain/engines/story.test.ts`
Expected: FAIL — `Failed to resolve import "./index"` in the story test and `ENOENT … index.ts` in the purity test.

- [ ] **Step 3: Create `index.ts`**

`src/domain/engines/index.ts`:
```ts
// The 2C domain engines: pure rules behind every number on screen and every agent decision (spec §3).
// Screens (2D/2E) and the agent runtime (2F) import from here; nothing here does I/O or reads a clock.
export * from "./envelope";
export * from "./authority";
export * from "./claimCalc";
export * from "./anomalies";
export * from "./geofence";
export * from "./evidenceGate";
export * from "./matching";
export * from "./uplift";
export * from "./forecast";
export * from "./fundsRisk";
export * from "./bounce";
export * from "./rulesVerdict";
export * from "./cockpit";
export * from "./claimPack";
export * from "./agents/policy";
export * from "./agents/claimIntake";
export * from "./agents/settler";
export * from "./agents/exceptionRecheck";
export * from "./agents/budgetGuardian";
export * from "./agents/evidenceChaser";
export * from "./agents/deadlineShepherd";
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/domain/engines && npx vitest run && npm run typecheck && npm run build`
Expected: 139 passed in `src/domain/engines` (purity 2, story 14 added); 433 in total; typecheck clean; the build succeeds (nothing imports the engines yet, so the bundle size is unchanged).

- [ ] **Step 5: Commit**

```bash
git add src/domain/engines/index.ts src/domain/engines/purity.test.ts src/domain/engines/story.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "test(domain): engines barrel, purity guard and story reproduction" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


## Plan self-review (done while writing)

**Compiled and run.** Every code block in this plan was run before it was written down, twice: (1) a copy of `app/` at `da4531c` with 2B's code applied from its plan text (Tasks 1 and 3–9: types, time helpers, the whole seed, `shiftWorld`; Tasks 2 and 10–12 touch nothing the engines read) plus these files; (2) the committed 2B code at `80d6543` (Tasks 1–7 as executed) plus 2B plan Tasks 8–9 plus these files, extracted back out of this document: `npx vitest run` 316/316 (179 from 2A/2B + 137 new), `tsc -b` clean, and the extracted engine files are byte-identical to the tested ones. The tasks were also replayed one at a time in a second copy (only Tasks 1…N present): after each task the engines suite reads 17 · 32 · 44 · 52 · 59 · 68 · 82 · 93 · 107 · 122 · 137 and typecheck is clean, so no task depends on a later one (those runs predate the reconciliation below).

**Reconciled with the 2B seed (2B Task 8b, DECISIONS D18).** After 2B committed `5a99472` (Tasks 1–8 and 8b: 180 unit tests), every file this plan creates was extracted from this document into a copy of `app/` at that commit: `npx vitest run` 319/319 (180 + 139 new), `tsc -b` clean. Replayed one task at a time (only Tasks 1…N present), the engines suite reads 17 · 32 · 44 · 52 · 59 · 68 · 82 · 93 · 107 · 123 · 139 with typecheck clean after each, so no task depends on a later one. After 2B's Tasks 9–10 and the Task 8b fix round (`cee6cc2`: Dunefresh claimed cases set at a supermarket level, never above Palmgate per store; claimed amounts unchanged) the same extraction at `cee6cc2` (197 unit tests) gives 336/336 (197 + 139) with `tsc -b` clean, and the replay again reads 17 · 32 · 44 · 52 · 59 · 68 · 82 · 93 · 107 · 123 · 139; no asserted value changed. **Re-verified against 2B's final-review fix pass** (`9042a61`, 294 unit tests: integrity-checked writes, a content-fingerprint `SEED_VERSION`, the seeded Exception Worker runs' `undo` set to null, and `CheckState` / `EnvelopeTone` moved into `@/domain/types`): the same extraction gives 433/433 (294 + 139) with `tsc -b` clean, after the one plan change it needed (the five engine files that imported those two types from `@/ui/signature/geometry` now import them from `@/domain/types`, which 2B's `src/domain/imports.test.ts` requires). No asserted value changed; Summer Chill's Act 5 and Ramadan's Act 6 values are identical. With 2B complete (294 tests) the totals are 311 … 433.

**Spec coverage (roadmap row 2C and the brief):**
- envelope maths, committed / claimed / settled / available, "with this plan" preview, tone thresholds → T1 `envelope.ts`
- authority routing (amount × mechanic × tier → steps, level, `authorityRequired` 0/1, `next` for `approveFunds`) → T1 `authority.ts`
- claim calculation per mechanic with tolerance (price-off, free goods, volume rebate, display, listing, flyer, sampling, loyalty) → T2 `claimCalc.ts`
- anomaly detection (duplicate, off-period, over-cap, unknown SKU, not in plan) → T2 `anomalies.ts`
- geofence (haversine vs store radius, capture inside the window) and evidence gate (coverage threshold, blocked stores, amount held) and the live-status sentence → T3
- matching + confidence (plan · evidence · ERP triple check + calculation; weights 0.3 / 0.3 / 0.2 / 0.2) → T4
- uplift review (baseline, incremental, cannibalisation, dip, trade ROI by mechanic) → T5; forecast (seasonal baseline × learned mechanic returns × weather → range, P&L, ROI) → T6
- funds risk score, bounce predictor, rules verdict for the approval brief → T7
- cockpit pilot metrics (claim cycle, spend with evidence, caught before payment, reviewed before next) plus exception queue, over-claims, claim pack live figure → T8
- agent policies returning decisions + reasons, no side effects: Claim Intake (G1), Exception Worker re-check (G2), Straight-Through Settler (G3) → T9; Budget Guardian 90% / 100% (G6), Evidence Chaser windows (G7), Deadline Shepherd T−1h / lock (G8) → T10. The Principal Reporter (G4) policy is `claimPackFigures(...).meetsCoveragePolicy`; the Next-Cycle Planner's (G5) ranking input is `upliftReview(...).byMechanic` / `learnReturns`.
- spec §3 purity enforced, barrel for 2D/2E/2F, story reproduction over the 2B seed → T11
- Not in 2C by design: AI texts (F4 brief wording, F8 explanations, F10 verdict) are 2F/AI phase; Copilot tools (F11) will call these engines.

**Placeholder scan:** no TBD, TODO, "similar to Task N" or undefined references; every code step is complete; every expected value was produced by running the code.

**Type consistency with 2B:** field names used exactly as 2B Task 3 defines them (e.g. `ClaimLine.recoveredAmount`, `Evidence.override.check`, `AgentPolicy.values`, `Policy.evidenceCoverageThreshold`, `StoreReadiness.confirmBy`, `Scorecard.finalisedAt`, `SellOutWeek.weekStart`, `ErpInvoice.lines[].qty`); `buildSeedWorld` from `@/seed/world`; `addDays`, `dubaiDayIndex`, `DAY_MS` from `@/lib/time`; `CheckState` and `EnvelopeTone` from `@/domain/types` (2B's final-review fix pass moved them out of `ui/`). Names across 2C tasks match their Interfaces blocks (`MatchWorld`, `LineMatch`, `EnvelopePosition`, `DecisionBase`, `ForecastWorld`, `learnReturns`, `claimPackFigures`, …).

**Arithmetic verified (from the seed code in plan 2B):** 99,400 + 78,000 + 100,000 = 277,400 · 11 × 8 × 1,500 = 132,000 and 3 × 12,000 = 36,000 · 36,000 + 22,800 = 58,800 · 1,720,000 + 610,000 = 2,330,000 = 97.08% of 2,400,000 · 2,290,000 = 95.42% · 2,513,400 ÷ 2,130,000 = 1.18 · 22,800 + 277,400 + 144,000 = 444,200 · 19,600 + 58,800 = 78,400 · 8,000 + 24,000 + 22,800 = 54,800 · claim cycle 46.45 ÷ 11 = 4.22 → 4.2 · (1,431,050 − 44,000) ÷ 1,431,050 = 96.93% · Summer Chill 43,500 − 32,477.47 = 11,022.53; − 2,551.27 − 860.30 = 7,610.96 · Ramadan forecast 5,380.2 + 3,162.06 + 1,750.4 = 10,292.66 · risk 14.4 + 34.17 + 2.42 = 51 · overnight Settler 277,400 + 48,300 + 30,600 + 28,000 + 26,400 + 34,500 + 40,800 = 486,000 · Budget Guardian min(64,000 × 0.6 = 38,400, 2,330,000 − 2,160,000 = 170,000) → nearest 10,000 = 40,000 · reviewed before next 3 ÷ 4 = 0.75.

## Notes for the controller (seed findings, rulings and wiring)

**A. Resolved by 2B Task 8b (DECISIONS D18).** `STORY_SELL_OUT` pins sell-out for all 14 fully accepted price-off lines, per partner (the 10 newly pinned SKU × partner series rescaled so each window runs 1.26–1.46× its 8 weeks before, and Dunefresh never sells more per store than Palmgate over the 52 weeks, for any SKU): the Settler policy settles all 9 overnight lines for AED 486,000 and every accepted seed line matches at confidence 1.00.

**B. Resolved by 2B Task 8b (DECISIONS D18).** Reviewed before the next cycle is 0.75 (3 of 4): `SC-PRM-2026-0133` final 22 Aug 15:00 and `SC-PRM-2026-0135` final 6 Sep 15:00; Summer Bars Sampling (`SC-PRM-2026-0137`) is still a draft.

**C. Cockpit values are computed, not the gallery's samples (D18 ruling C):** claim cycle **4.2 d** (the overnight agent settlements pull the mean down; DN-PG-2187 at 14 d is the slowest), spend with evidence **96.93%**, caught before payment **AED 19,600** (78,400 after Act 3), reviewed before next **75%** (3 of 4, against the 80% pilot target).

**D. Resolved by 2B Task 8b (DECISIONS D18).** The Budget Guardian never cuts more than `maxLineCutShare` (0.6) of a line and rounds to the nearest AED 10,000: it proposes AED 40,000 from `PRM-2026-0158-L12` → 2,290,000 = 95.42%, the figure the stored run `AR-BG-PRM-2027-0007` and note `AI-RLN-PRM-2027-0007` give.

**E. Resolved by 2B Task 8b (DECISIONS D18).** Each seeded Settler run stores the lowest engine match confidence over the lines it settled: 1.00 for all 10 runs (asserted by the story test).

**F. ROI (D18 ruling F).** ROI stays margin-based ((net incremental cases × margin − spend) ÷ spend) and negative values are shown honestly on a diverging axis: Summer Chill −72.65%, Ramadan forecast −72.41% (range −78.39% to −66.42%), which is honest for ~33% product margins and 20–46% uplifts. 2D pairs it with "incremental cases per AED 1,000" as the mechanic comparison headline (display still beats price-off per dirham). If Thomas switches to a sales ratio (e.g. incremental revenue per AED of spend, already returned as `incrementalRevenue`), only the definition in `uplift.ts` and `forecast.ts` changes, before 2D.

**G. Wiring notes for 2D/2E/2F.**
- `promotions.approveFunds(id, { …, next: authorityForPromotion(p, world).next })`; Kissflow `Authority_Required` ← `authorityRequired`, `Required_Authority_Level` ← `requiredLevel`, `Funds_Risk_Score` ← `fundsRiskForPromotion(...).score`, `Envelope_Utilisation_After_Plan_Pct` ← `envelopeWithPlan(...).utilisationWithPreview`, `Forecast_*` ← `forecastPromotion(...)`.
- Match Result fields: `Expected_Amount` ← `calc.expectedAmount`, `Amount_Variance` ← `calc.variance`, `Match_Confidence` ← `confidence`, `Plan_Check` / `Evidence_Check` / `ERP_Check` ← `checks`, `Evidence_Stores_Verified` / `Required` ← `gate.verifiedStoreIds.length` / `gate.requiredStoreIds.length`, `Evidence_Blocked_Amount` ← `gate.heldAmount`, `Duplicate_Flag` ← `duplicateOfLineId !== null`.
- `claimPacks.submit(id, { amount: claimPackFigures(world, id).amount })`.
- Engines take `Pick<World, …>` slices: screens pass the collections they already hold from the services hooks. `learnReturns` re-reviews the ended promotions on each call (tens of milliseconds on the seed); memoise per world version if a screen calls it on every render.
- Agent decisions map onto `AgentRun`: `outcome`, `escalatedTo`, `policyApplied`, `reasons` → `actions`/`note`, the engine's `confidence` → `confidence`.
