# Phase 2D — Story Screens: Money Half Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the money-half story screens of Promotion Governance on demo data (the Executive cockpit; the Claims desk, inbox, reconcile, dispute composer and disputes board; the Retail Partner desk and dispute reply; the claim packs; the Principal overview; Promotion 360), so that storyline Acts 1–4 are clickable end to end, with every figure computed by the 2C engines at render time.

**Architecture:** Screens live in `app/src/screens/<area>/`. Each is a thin React component over a pure view model in a `*.logic.ts` file that takes `Pick<World, …>` slices and calls the 2C engines; the view models are unit-tested without a DOM over `buildSeedWorld()` or the demo services. Screens read whole collections through the services contract (`useWorldSlice`, one query per collection under the `summary` query root, which every services write invalidates, so no engine-derived number is stale after a write) and write through `useServices()` inside a TanStack mutation (`useWrite`), with multi-write flows as plain async functions over `Services` that are tested against the demo services. Records are registered in `PAGES` / `RECORD_PAGES`; Playwright covers each screen (renders, keyboard path, no console errors, no horizontal overflow at 1280 and 390) and one spec per storyline act.

**Tech Stack:** Vite 5.4 · React 19.3 · TypeScript 7 (strict) · Tailwind 4.3 · Radix (tabs, dropdown menu) · react-router-dom 6.30 (HashRouter) · @tanstack/react-query 5.103 · Vitest 2.1 (node environment) · Playwright 1.63. No new dependencies (charts are in-house, see Design decision 9).

**Spec:** `docs/superpowers/specs/2026-09-24-promotion-governance-design.md` (binding). Scope: row 2D of `docs/superpowers/plans/2026-09-24-phase-2-roadmap.md`. Storyline Acts 1–4 (binding, word for word where it quotes): `product/STORYLINE.md`. Screens, navigation, instrument rows, the 10-stage strip: `product/EXPERIENCE.md`. AI and agents: `product/AI-CATALOGUE.md`. Look: `PRODUCT.md`, `product/DESIGN-DIRECTION.md`. Decisions D11–D19 (`DECISIONS.md`; D19 records this plan's drafting rulings). Interfaces: plan 2B (`docs/superpowers/plans/2026-09-25-phase-2b-data-foundation.md`, as executed to `1c86411`, its final-review fix pass included) and plan 2C (`docs/superpowers/plans/2026-09-25-phase-2c-domain-engines.md`, committed at `2e592c9`). Carried items: `docs/superpowers/plans/2026-09-24-phase-2a-execution-notes.md` and the 2B ledger (`.superpowers/sdd/2026-09-25-phase-2b-data-foundation/progress.md`).

## Global Constraints

Copied from plan 2B's binding constraints (`.superpowers/sdd/2026-09-25-phase-2b-data-foundation/global-constraints.md`) and the spec; the HEAD line, the test include (already widened by 2B Task 1) and the rules 2B's final-review fix pass added are updated. Every task's requirements include this section.

- Project root: `/Users/thomas/Documents/Kissflow Projects/POC/Promotion Management`. The app lives in `app/`; **run every command from `app/`**. Git branch `phase-2-ui`. HEAD when this plan was last verified: `1c86411` (plan 2B complete: Tasks 1–12, the final-review fix pass `52dd6c8`…`9042a61` and the whole-date integrity fix `1c86411`; plan 2C committed as a plan at `2e592c9`). **2D starts only after plan 2C has been executed and committed** (2D imports `@/domain/engines`); Task 1 Step 1 checks this.
- Dev server: `http://127.0.0.1:5192`, `strictPort: true`. Playwright reuses a running dev server; before `npx playwright test` run `rm -rf node_modules/.vite` (2A ruling: stale optimize cache causes dual-React errors).
- Kissflow build conventions (master.md §6.12) stay as they are: Vite `base: ""`, `resolve.dedupe`, `dist/manifest.json`, zip < 5 MB.
- Colours are OKLCH CSS variables only; no hex in components. Status is never colour alone (chips carry text). `tabular-nums` on numbers. Visible focus ring.
- **AI teal (`--ai`) is only for AI output.** Rules output uses the neutral Rules chip.
- No dead controls: anything not yet functional is disabled or says when it arrives.
- Money is AED as a plain `number`; it is formatted only by `formatAed` (`lib/format.ts`). `formatAed` rounds to whole dirhams, so an amount a person acts on or a rule computes per store or line (dispute and accept amounts, gate holds and per-store shares, resolution parts, settlement totals, reply sums) uses `formatAed(x, { fils: true })` (Task 1), which shows fils only when the amount has them; summary figures (stat strips, charts, list cells, chips) stay whole dirhams: they are read, not acted on, and the exact figure is on the action that moves the money. On demo data every such amount is whole except one per-store share (DN-PG-2263-L1, AED 2,357.14). Day counts use `formatDays` (`lib/format.ts`). Dates are shown in `Asia/Dubai`.
- `localStorage` access is always wrapped in try/catch (`lib/storage.ts`).
- Routing uses `HashRouter`; never read `window.location.pathname` for routing.
- Copy: sentence case, plain and specific; never "successfully", "seamless", "unlock", "please".
- Fictional names only (DECISIONS.md D13). No client or shape-reference names (DECISIONS.md D1) anywhere in `app/`, including tests.
- Every commit uses exactly this form (the trailer is the only attribution line; no other Co-Authored-By):
  `git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
- Unit tests: Vitest, `environment: "node"`, files `src/**/*.test.{ts,tsx}`. No DOM in unit tests. Import alias `@/` → `app/src`.
- **Module rules (spec §3):** `ui/` and `shell/` never import `services/demo`, `seed/` or `demo/`; they read through `services/hooks.ts`, `services/provider.tsx` (`useServices`) or `services/clock-context.tsx`. `domain/` and `seed/` are pure (no `window`, no I/O). The module rule binds production code; test files (`*.test.ts[x]`) may import seed or `services/demo` fixtures.
- **Dates in the data world:** every timestamp is canonical Dubai form `YYYY-MM-DDTHH:mm:ss+04:00` (`at()` in the seed, `toDubaiIso()` at runtime). Window and period ends are the last day, inclusive, stored as `00:00` of that day. Stored AI texts never contain absolute dates (they must stay true after shifting). **A form turns a date input into a stored date only through `dubaiDayStart("YYYY-MM-DD")`** (`lib/time.ts`, throws on a non-date; `isCanonicalIso` checks one), never by string concatenation: every demo write is integrity-checked and a non-canonical date refuses the whole write. Free text may start with a date (the check matches whole date values only, `1c86411`).
- **Stored facts only:** committed/available, confidence, uplift, baseline, ROI, variance and shortfall are computed by the 2C engines and never stored. Stored decisions (agent decisions, AI texts, approvals) are records.
- Every demo services write appends exactly one `ActivityEntry` (BR14). Nothing is ever deleted: records are voided, withdrawn, reversed or rejected.
- **Writes are integrity-checked (2B final review).** A write that would leave a dangling reference, a non-canonical date or broken amounts is refused with `ServiceError("invalid_input", "This change was not saved: …")` and changes nothing; `SavedNote` shows the message as-is. Screens offer only what the services accept: Undo only for `SUPPORTED_UNDO_KINDS` (`services/contracts.ts`) and only while the record's state allows it (seeded Exception Worker runs have `undo: null`; seeded `void_claim` undos are always refused, so 2D shows no Undo for them); one override per photo ("This photo already has an override."); a settlement lists each line once and never settles a void claim; one live claim pack per promotion (draft, submitted or disputed); `resolve` parts must add up to the dispute in fils.
- **Shared types live in `@/domain/types`.** `StageKey`, `PROMOTION_STAGES`, `CheckState`, `AiState`, `EnvelopeTone` and `RoleKey` moved there in 2B's fix pass; `@/ui/signature/geometry` and `@/app/roles` re-export them so old imports compile, but new 2D code imports them from `@/domain/types` (UI-only types such as `EnvelopeFigures` and `StageFlag` stay in `@/ui/signature/geometry`).
- From the spec (§1, §3, §6, §8): every number drills to its records; errors are scoped per widget and a failed secondary read never blanks a page; every write is read back; writes to one record are sequential (no `Promise.all` on writes); AI, Rules and agent outputs are always labelled; simulated systems (ERP, inboxes, the demo clock) are always labelled; AI output is never faked.

**2D rules on top (binding for every task):**
- `src/screens/` follows the same module rule as `ui/` and `shell/` (enforced by `src/screens/module-rules.test.ts`), and uses logical direction utilities only (`ms-`, `pe-`, `start-`, `text-end`, `rounded-s-`…), never physical ones in class lists (same test; 2A carry-over).
- **Code computes, AI explains (D12, D18).** Confidence, envelope position, cockpit metrics, uplift, ROI, the evidence gate and claim-pack figures come from `@/domain/engines` at render time, never from a stored field. A stored agent decision is shown as a record, labelled "at the time of the run" (or "written at the time of drafting") wherever a live value also appears. AI text appears only inside `AiCard` (teal) with its model, basis and age; rules output wears the neutral Rules chip. An AI feature not connected yet shows `AiCard` in its `preview` state with the phase it connects in.
- **ROI** is margin-based and may be negative (D18 F): it is drawn on a diverging axis with a zero line, and the mechanic comparison is headlined in "incremental cases per AED 1,000".
- View models live in `*.logic.ts` files and are tested with Vitest; components stay thin. Engine calls are memoised on the slice's data identity (one computation per world version) and the minute-floored `asOf`.
- External roles see only their organisation's records, from the session scope (`scopeFor` in `src/app/identity.ts`), never from a hard-coded id.
- Tests assert the Acts 1–4 story numbers as literals: AED 468,200 · 277,400 · 36,000 · 22,800 · 58,800 disputed · 46,800 recovered · 12,000 accepted · AED 486K over 9 lines overnight · 6 deductions read · 2 lines to the exception queue · "11 of 14", and every other engine-derived number by calling the engine in the test. Playwright specs pin the browser clock to the design instant (`atDesignInstant`), so "overnight" and every relative time hold whatever time the suite runs.

## Story numbers → screen → test

| Act | STORYLINE says | Where it shows | Computed by | Tested in |
|---|---|---|---|---|
| 1 | The four deck metrics, live from records | Cockpit · Pilot metrics (instrument rows) | `claimCycle`, `evidenceCoverage`, `caughtBeforePayment`, `reviewedBeforeNext` | `cockpit.logic.test.ts` (engine called), `story-act1.spec.ts` |
| 1 | Envelope burn by brand owner, leakage recovered, ROI by mechanic | Cockpit panels | `envelopePosition`, disputes by month, `upliftReview` + `pooledReturns` | `cockpit.logic.test.ts`, `returns.logic.test.ts` |
| 1 | "Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue." | Cockpit · Overnight agent work; Claims desk | stored Agent Run records + settlements | `agentActivity.logic.test.ts` (literal), `cockpit.spec.ts`, `story-act1.spec.ts` |
| 1 | "Which retailer over-claimed most this quarter?" → Palmgate's Summer Chill deduction | Cockpit · Over-claimed by retailer (Rules chart; the copilot connects in Phase 10) | `overClaimsByPartner` (rolling 90 days) | `cockpit.logic.test.ts`, `story-act1.spec.ts` |
| 2 | Deduction note AED 468,200 read into 5 lines, source labelled | Reconcile · Source document (AI card), match rows | stored claim + extraction note; `matchClaimLine` | `claimRecord.logic.test.ts`, `story-act2.spec.ts` |
| 2 | 3 price-off lines settled straight through, AED 277,400, reasoning shown, reversible | Reconcile · settlements (Settler record + undo) | stored settlement; `matchClaimLine` confidence | `claimRecord.logic.test.ts`, `claim-record.spec.ts` |
| 2 | Verified photos for 11 of 14; the gate blocks 3 stores, AED 36,000; a blocked store shows no photo and a missed visit | Reconcile · Evidence gate | `evidenceGate` via `matchClaimLine` | `claimRecord.logic.test.ts`, `story-act2.spec.ts` |
| 2 | Duplicate of an August deduction, AED 22,800, found by rules, explained by AI | Reconcile · line 5 | `findDuplicateOf`, `lineAnomalies`; stored AI explanation | `claimRecord.logic.test.ts` |
| 2 | Draft dispute: letter citing photos, visit log, earlier deduction; she edits and sends; the dispute appears on the board with an SLA clock | Dispute composer; Disputes board | `draftDispute` (engine-picked lines and facts) | `dispute.logic.test.ts`, `dispute-draft.spec.ts`, `story-act2.spec.ts` |
| 3 | Faisal sees the dispute with the evidence attached; accepts the duplicate and 2 stores; sends a photo for the third; it is checked and accepted | Retail desk and dispute reply (390px); analyst dispute record | `disputeView`, `resolveProposal` (gate recomputed) | `retail.logic.test.ts`, `disputeRecord.logic.test.ts`, `story-act3.spec.ts` |
| 3 | Settlement approved, credit note, posting to the simulated ERP | Reconcile · settlements | services `settlements.approve` | `story-act3.spec.ts` |
| 3 | 58,800 disputed, 46,800 recovered, 12,000 accepted; caught before payment; the cockpit number moves | Resolved cards, claim position, cockpit | `caughtBeforePayment` | `cockpit.logic.test.ts`, `story-act3.spec.ts` |
| 4 | Principal Reporter's pack: spend by mechanic, 100% of spend with evidence, photos per store, uplift | Claim pack record | `claimPackFigures`, `upliftReview` | `claimPack.logic.test.ts`, `story-act4.spec.ts` |
| 4 | Mariam submits; Daniel confirms; statement of account; payment proof uploaded | Claim pack actions; Principal overview | services `claimPacks.*` | `packs.spec.ts`, `principal.spec.ts`, `story-act4.spec.ts` |

## What 2D consumes (exact names)

| From | Names |
|---|---|
| 2A `app/src/ui`, `app/src/ui/signature` | `Button`, `DataTable`, `EmptyState`, `ErrorState`, `Panel`, `Skeleton`, `PageSkeleton`, `StatusChip`, `Tabs`/`TabsList`/`TabsTrigger`/`TabsContent`, `AiCard`, `AgentChip`, `RulesChip`, `EnvelopeBar`, `EvidenceTile`, `InstrumentRow`, `LifecycleStrip`, `MatchRow`, `ProofRing`, `ShelfIllustration`, `confidenceTone`, `EnvelopeFigures`, `StageFlag` |
| 2A/2B `app/src/app` | `ROLES`, `ROLE_ORDER`, `pagePath`, `recordPath` (encodes the id), `findPage`, `registryKeyErrors`, `PAGES`, `RECORD_PAGES`, `useSession` |
| 2B `app/src/services` (as committed at `1c86411`) | `Services` and every API in `contracts.ts`, `SummaryScope`, `ServiceError`, `SUPPORTED_UNDO_KINDS`, `useServices`, `useNow`, `usePeople`, `useWorldSummary`, `createDemoServices` (tests), `QueryRoot` and `rootsFor` in `queryKeys.ts`; `reads.policy()` / `masters.policy()` is async |
| 2B `app/src/lib` | `formatAed`, `formatPct`, `formatDays`, `formatDate`, `formatDateTime`, `relativeTime` (`format.ts`); `toDubaiIso`, `dubaiDayStart`, `shiftIso`, `DAY_MS` (`time.ts`); `errorMessage` (`errors.ts`); `memoryStore` (`storage.ts`, tests) |
| 2B `app/src/domain/types`, `app/src/seed` | every domain type, including `StageKey`, `PROMOTION_STAGES`, `CheckState`, `AiState`, `EnvelopeTone`, `RoleKey` (moved here by the fix pass); `AGENTS`; `buildSeedWorld`, `DEMO_DESIGN_NOW` (tests only) |
| 2C `app/src/domain/engines` (barrel) | `matchClaimLine`, `lineAnomalies`, `evidenceGate` results via matching, `effectiveState`, `isVerified`, `capturedInWindow`, `exceptionQueue`, `overClaimsByPartner`, `claimCycle`, `evidenceCoverage`, `caughtBeforePayment`, `reviewedBeforeNext`, `PILOT_TARGETS`, `envelopePosition`, `envelopeWithPlan`, `previewAmount`, `upliftReview`, `pooledReturns`, `reviewablePromotionIds`, `claimPackFigures`, `executionStatus`, `readinessPosition`, and the types `CockpitWorld`, `ExceptionItem`, `LineMatch`, `Anomaly`, `EvidenceGateResult`, `EnvelopePosition`, `ExecutionStatus`, `ReadinessPosition`, `UpliftReview`, `UpliftWorld`, `ClaimPackFigures` |

## Design decisions (read before Task 1)

1. **Screens and view models.** A screen is `src/screens/<area>/<Screen>.tsx` (default export, lazy-registered in `src/app/pages.ts`) over `<screen>.logic.ts`, which exports the collection keys it needs (`…_KEYS`) and a pure `…View(w, …)` function. Components hold only local UI state.
2. **Engine inputs.** `useWorldSlice(KEYS)` reads each collection whole through the services contract (`READ_COLLECTION`), cached under the `summary` root (`sliceQueryKey(key)` = `["summary", "world", key]`). Engine-derived values read several collections at once, so their inputs sit under the one root that every services write invalidates (`rootsFor` always adds `summary`; so does a demo clock change): no engine number can go stale after a write, even if a write were to under-declare the collections it touched (2B final review note). They are computed in `useMemo` from the slice and never stored in a query of their own. A refetch that returns the same content keeps the old reference (TanStack structural sharing), so only the views whose collections really changed recompute. The slice's `data` keeps its identity until a collection's data changes, which is the "world version" 2C's notes ask engine calls to be memoised on. It is keyed on the collections' data references, not on `dataUpdatedAt`: under a pinned clock (Design decision 11) two refetches share a timestamp, and a timestamp key served stale data in the scratch run. `asOf` is `useAsOf()`, the demo clock floored to the minute.
3. **Writes.** `useWrite(write)` wraps a mutation and returns `saved` for the read-back note (`SavedNote`: "Saved to the demo data · read back in 0.2 s"; "Saved to Kissflow" once Phase 6 swaps the services). A flow with several writes (send a dispute, send a reply) is an exported async function over `Services` that runs them one after another; it is unit-tested against `createDemoServices`.
4. **Records and links.** `RECORD_ROUTES` (Task 1) says where each record opens per role: claims under `claims/inbox` and `executive/money-trail`; promotions under `claims/desk`, `executive/promotions`, `principal/promotions`, `trade/promotions` (the Claims nav has no Promotions page, so a promotion opens from the Desk); disputes under `claims/disputes` and `retail/disputes`; claim packs under `claims/claim-packs` and `principal/claim-packs`. `recordHref` returns `null` where a role has no route, and the screen shows plain text. Task 13's `records.test.ts` proves every route is registered.
5. **Session identity and scope.** `src/app/identity.ts` names the acting person per role (`ROLE_PERSON`, the storyline cast) and derives an external role's scope from that person's organisation (`scopeFor`). It replaces 2B's hard-coded `PLACEHOLDER_SCOPE`; an external role with an unknown person sees nothing. Phase 6 takes both from the Kissflow identity.
6. **Honest labels.** A stored agent confidence reads "… confidence 62% at the time of the run" beside the live engine confidence (2B Task 3 ruling). The Principal Reporter's narrative reads "written at the time of drafting". The claim extraction note, match explanations and the review verdict are stored AI outputs in `AiCard` with model, basis and age. The dispute letter is a code template ("Template, facts inserted by code", Rules chip); the bilingual AI drafter and the AI photo check show their `preview` state ("connects in Phase 7"); the copilot stays "connects in Phase 10".
7. **Act 1's copilot beat** is answered, until Phase 10, by a Rules chart ("Over-claimed by retailer, last 90 days", from `overClaimsByPartner`) whose Palmgate bar drills to the Summer Chill deduction. A rolling 90 days replaces "this quarter" so the answer is the same on any demo date.
8. **Act 3's counter-photo.** The partner's upload becomes an `Evidence` record: `capturedBy: retailer`, `capturedAt` = the date the partner says it was taken, at 12:00 Dubai (`middayOn`, built with `dubaiDayStart`, so a malformed date never reaches the write), `geofence: "unknown"` with `lat`/`lng` 0 (an uploaded file carries no location), `source: "rules"` (only the date is checked by rules, via `capturedInWindow`) and one verdict, `display: warn, "Display not yet checked"`. The analyst confirms the display with `overrideVerdict` and a note; the 2C gate then counts the store as verified, and the resolution is proposed from the recomputed gate (24,000 recovered, 12,000 accepted), so the claim pack's "100% of spend with evidence" is computed, not asserted. The picture is the labelled illustrative stand-in (only the file name is kept on demo data). Ruled in D19 (3); location becomes nullable in Phase 6.
9. **Charts are in-house** (`src/ui/charts/`): `BarList` (magnitude, one hue, value at the tip, optional emphasis), `DivergingBars` (ROI either side of one zero line, two opposite hues, legend and signed values), `ColumnChart` (months from one baseline). Geometry is pure and unit-tested; marks are HTML with logical CSS, so they mirror in RTL; every value is also text, so no chart needs a tooltip to be read. The chart tokens (`--chart-1` blue, `--chart-2` berry, `--chart-5` grey) pass the dataviz palette validator in light mode; dark mode sits at the edge of the check and is retuned in 2G (D19 (1), (5)).
10. **External visibility.** A partner never sees a dispute the distributor has not sent (`raised`), nor another partner's records; a brand owner never sees a draft or withdrawn claim pack, nor a promotion it does not fund.
11. **E2E time.** Specs call `atDesignInstant(page)` (`page.clock.setFixedTime` at `2026-09-24T09:00:00+04:00`): the world offset is then 0, the overnight runs are last night and SLA clocks read the same on every run. Timers keep running.
12. **Not in 2D.** The Acts 5–9 screens are 2E. The write-off action is not rendered (its approval by Commercial Finance is a side trip, 2F/2G), so there is no dead control (D19 (5)). Money trail, Performance, Agents, Settlements and the other ◆ pages stay placeholders; their record routes work.
13. **What the services refuse, the screens never offer (2B final review).** Undo appears only on the Straight-Through Settler's settlements, for a supported kind, not yet undone and still queued for the ERP (Task 6). A partner's photo is offered for a person's check only while it has no override (Task 8). "Approve settlement" lists each accepted line once and is absent on a void claim (Task 6). The resolve form compares its parts in fils, as `resolve` does, and the proposal is rounded to fils (Task 8). No 2D screen drafts a claim pack; the one live pack per promotion (draft, submitted or disputed) is pinned by `LIVE_PACK_STATUSES` and shown on Promotion 360 (Tasks 10, 12). The desk takes a line's stored escalation from its latest match, as 2B's summary counts exceptions (Task 4).

## File map (under `app/`)

```
src/services/collections.ts (+test)            T1  whole-collection reads through the contract; sliceQueryKey under the summary root
src/services/hooks.ts                          T1  + useWorldSlice
src/services/clock-context.tsx                 T1  + useAsOf
src/services/summary.ts, demo/reads.test.ts    T1  stage counts skip rejected and withdrawn
src/app/identity.ts (+test)                    T1  ROLE_PERSON, actorFor, scopeFor
src/shell/PagePlaceholder.tsx, placeholderStats.ts (+test)   T1  session scope replaces PLACEHOLDER_SCOPE
src/screens/module-rules.test.ts               T1  module rule and logical utilities
src/screens/shared/                            T1  Loaded, ScreenHeader, StatStrip, ProofMark, people, links (+test), useWrite,
                                                   SavedNote, labels, sla (+test), agentActivity.logic (+test)
                                               T3  returns.logic (+test), MechanicReturns · T6 EvidenceCard · T8 disputeView.logic, Thread
src/ui/charts/                                 T2  geometry (+test), BarList, DivergingBars, ColumnChart
src/ui/ButtonLink.tsx                          T2
src/ui/DataTable.tsx, signature/InstrumentRow.tsx   T2  replaced (grid rows; phone layout)
src/ui/Button.tsx, Panel.tsx, signature/EvidenceTile.tsx, EnvelopeBar.tsx, ShelfIllustration.tsx   T2  edited
src/dev/Gallery.tsx, DataPage.tsx              T2  charts section, story-true samples, logical align
src/screens/executive/                         T3  cockpit.logic (+test), Cockpit
src/screens/claims/                            T4  desk.logic (+test), Desk · T5 inbox.logic (+test), Inbox
                                               T6  claimRecord.logic (+test), ClaimDocument, EvidenceGatePanel, MatchRows, SettlementsPanel, ClaimRecord
                                               T7  dispute.logic (+test), DisputeComposer, ClaimRecord (replaced)
                                               T8  disputes.logic (+test), disputeRecord.logic (+test), DisputesBoard, DisputeRecord
src/screens/retail/                            T9  retail.logic, response.logic (+test), PartnerDisputeList, RetailDesk, RetailDisputes, ReplyForm, RetailDisputeRecord
src/screens/packs/                             T10 claimPack.logic (+test), PackActions, ClaimPackRecord, ClaimPacks
src/screens/principal/                         T11 overview.logic (+test), PhotoMosaic, Overview
src/screens/promotion/                         T12 promotion360.logic (+test), Promotion360
src/app/pages.ts                               T3–T12 registry (full file given at each task)
src/app/records.test.ts                        T13 every linked record route is registered
e2e/helpers.ts                                 T1  DESIGN_NOW, atDesignInstant, expectFits
e2e/gallery.spec.ts                            T2  charts section, grid rows
e2e/data.spec.ts                               T4  placeholder test moves to Commercial Finance
e2e/records.spec.ts                            T6  placeholder test moves to a record 2D does not build
e2e/cockpit, desk, inbox, claim-record, dispute-draft, disputes, retail, packs, principal, promotion360 .spec.ts   T3–T12
e2e/story.ts, story-act1…4.spec.ts             T13
```

**Test counts.** Plan 2B ends at `1c86411` with **295** unit tests and 24 Playwright tests (212 after its Task 12, 82 from its final-review fix pass, 1 from `1c86411`'s whole-date integrity check). Plan 2C adds 139 unit tests, so 2D starts at **434** (plan 2C's header says 433 because it was counted before `1c86411`'s extra test; its own 139 are unchanged). After each 2D task the full `npx vitest run` total is: T1 450 · T2 453 · T3 463 · T4 467 · T5 469 · T6 475 · T7 480 · T8 487 · T9 491 · T10 495 · T11 498 · T12 502 · T13 **503** (69 new). Playwright: T1 24 · T2 25 · T3 29 · T4 33 · T5 37 · T6 44 · T7 48 · T8 53 · T9 58 · T10 63 · T11 67 · T12 72 · T13 **76** (52 new). If plan 2C's execution changes its count, shift every unit total by the difference.

---

### Task 1: Screen foundations: whole-collection reads, the engines' `asOf`, the session identity and scope, the shared screen kit

Every 2D screen hands `Pick<World, …>` slices to the 2C engines (plan 2C, notes G) and must never read a stored metric. This task gives screens one way to get those slices through the services contract, one `asOf`, one way to write with a read-back note, and the shared pieces (loading/error per widget, record links, SLA clock, the overnight agent summary). It also takes the external roles' scope from the acting person's organisation (2B final review: "placeholderStats hard-coded scope ids → 2D (session scope)"), and makes stage counts exclude rejected and withdrawn promotions (2B final review M6). The ⌘K smoke test already waits for the shell (2B's final-review fix pass), so this plan leaves `e2e/smoke.spec.ts` alone.

**Files:**
- Create: `app/src/services/collections.ts`, `app/src/services/collections.test.ts`, `app/src/screens/shared/Loaded.tsx`, `app/src/screens/shared/ScreenHeader.tsx`, `app/src/screens/shared/StatStrip.tsx`, `app/src/screens/shared/ProofMark.tsx`, `app/src/screens/shared/people.ts`, `app/src/screens/shared/links.ts`, `app/src/screens/shared/links.test.ts`, `app/src/screens/shared/useWrite.ts`, `app/src/screens/shared/SavedNote.tsx`, `app/src/app/identity.ts`, `app/src/app/identity.test.ts`, `app/src/screens/shared/labels.ts`, `app/src/screens/shared/sla.ts`, `app/src/screens/shared/sla.test.ts`, `app/src/screens/shared/agentActivity.logic.ts`, `app/src/screens/shared/agentActivity.logic.test.ts`, `app/src/screens/module-rules.test.ts`
- Modify: `app/e2e/helpers.ts`, `app/src/lib/format.ts`, `app/src/lib/format.test.ts`, `app/src/services/clock-context.tsx`, `app/src/services/demo/reads.test.ts`, `app/src/services/hooks.ts`, `app/src/services/summary.ts`, `app/src/shell/PagePlaceholder.tsx`, `app/src/shell/placeholderStats.test.ts`, `app/src/shell/placeholderStats.ts`

**Interfaces:**
- Consumes: `Services`, `SummaryScope` (`@/services/contracts`); `useServices` (`@/services/provider`); `useNow` (`@/services/clock-context`); `QueryRoot`, `rootsFor` (`@/services/queryKeys`); `usePeople`, `useWorldSummary` (`@/services/hooks`); `createDemoServices` (`@/services/demo`, tests only); `buildSeedWorld` (`@/seed/world`, tests only); `ROLES`, `recordPath`, `RoleKey` (`@/app/roles`); `registryKeyErrors` (`@/app/registry`); `toDubaiIso`, `DAY_MS` (`@/lib/time`); `formatAed` (`@/lib/format`); `ErrorState`, `Skeleton` (2A); `ProofRing` (2A).
- Produces:
  - `@/services/collections`: `type ReadableKey`, `READ_COLLECTION`, `readCollection(s: Services, key: K): Promise<World[K]>`, `SLICE_ROOT` (`"summary"`), `sliceQueryKey(key): readonly ["summary", "world", ReadableKey]`
  - `@/services/hooks`: `interface WorldSlice<K> { data: Pick<World, K> | undefined; isPending; error; refetch }`, `useWorldSlice(keys: readonly K[]): WorldSlice<K>` (data keeps its identity until a collection changes)
  - `@/services/clock-context`: `useAsOf(): string` (demo now, canonical Dubai form, floored to the minute)
  - `@/app/identity`: `ROLE_PERSON: Record<RoleKey, string>`, `actorFor(role): Actor`, `scopeFor(role, people): SummaryScope` (external roles → their person's organisation; unknown → matches nothing)
  - `src/screens/shared/`: `Loaded` (`slice`, `label`, `skeleton?`, `children(data)`), `ScreenHeader` (`title`, `meta?`, `chips?`, `actions?`), `StatStrip` (`stats: Stat[]`, `label`; `Stat { label; value; note?; to? }`, a named region), `ProofMark` (`verified`, `total`, `blocked?`, `size?`, `suffix?`), `personName(people, id)`, `actorName(people, actor)`, `RECORD_ROUTES`, `recordHref(role, kind, id): string | null` with `LinkedKind = "claim" | "promotion" | "dispute" | "claimPack"`, `useWrite(write)` → `{ run, pending, error, saved, reset }`, `SavedNote` (`saved`, `error`), `DISPUTE_STATUS_LABEL`, `DISPUTE_REASON_LABEL`, `CLAIM_FORMAT_LABEL`, `slaClock(dueAt, asOf): SlaClock { label; tone; daysLeft }`, `overnightSince(asOf)`, `overnightWork(w, asOf): OvernightWork { since; runs; intakeClaims; settledLines; settledAmount; reversedSettlements; escalated; sentence }`
  - `@/lib/format`: `formatAed(value, { fils: true })` shows fils only when the amount has them
  - `e2e/helpers.ts`: `DESIGN_NOW`, `atDesignInstant(page)`, `expectFits(page)`

- [ ] **Step 1: Confirm plans 2B and 2C are in**

Run: `git log --oneline -15 && ls src/domain/engines/index.ts && npx vitest run 2>&1 | tail -4`
Expected: the log contains 2B's `fix(seed): date check matches whole dates only, so free text starting with a date is allowed` (`1c86411`) and plan 2C's last task commit, `test(domain): engines barrel, purity guard and story reproduction`; `src/domain/engines/index.ts` exists; `Tests  434 passed (434)`. If 2C is missing, stop: every 2D view model imports `@/domain/engines`. If only the total differs, report it and shift this plan's unit totals by the difference.

- [ ] **Step 2: Write the failing tests**

`src/services/collections.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { READ_COLLECTION, readCollection, sliceQueryKey, SLICE_ROOT, type ReadableKey } from "./collections";
import { createDemoServices } from "./demo";
import { rootsFor } from "./queryKeys";

const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
const byId = (xs: ReadonlyArray<{ id: string }>) => [...xs].sort((a, b) => a.id.localeCompare(b.id));

describe("readCollection", () => {
  it("reads every screen collection whole, through the contract only", async () => {
    const world = svc.debugWorld();
    const keys = Object.keys(READ_COLLECTION) as ReadableKey[];
    expect(keys.sort()).toEqual(COLLECTION_KEYS.filter((k) => k !== "aiConversations" && k !== "aiSettings").sort());
    for (const key of keys) expect(byId(await readCollection(svc, key)), key).toEqual(byId(world[key]));
  });
  it("sees a write on the next read, and keeps every slice under a root that every write invalidates", async () => {
    await svc.promotions.submit("PRM-2026-0174", { kind: "human", personId: "ps-rania" });
    expect((await readCollection(svc, "promotions")).find((p) => p.id === "PRM-2026-0174")?.status).toBe("pending_funds");
    expect(sliceQueryKey("claimLines")).toEqual(["summary", "world", "claimLines"]);
    // Engine views read several collections, so a write to any one of them must refetch the whole slice.
    for (const k of COLLECTION_KEYS) expect(rootsFor([k]), k).toContain(SLICE_ROOT);
    expect(rootsFor([])).toContain(SLICE_ROOT);
  });
});
```

`src/screens/shared/links.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { registryKeyErrors } from "@/app/registry";
import { RECORD_ROUTES, recordHref } from "./links";

describe("record links", () => {
  it("only route records under real nav pages", () => {
    const keys = Object.values(RECORD_ROUTES).flatMap((byRole) => Object.entries(byRole).map(([role, slug]) => `${role}/${slug}`));
    expect(registryKeyErrors(keys)).toEqual([]);
  });
  it("builds a role's record path, or null when the role has none", () => {
    expect(recordHref("claims", "claim", "DN-PG-2291")).toBe("/claims/inbox/DN-PG-2291");
    expect(recordHref("executive", "claim", "DN-PG-2291")).toBe("/executive/money-trail/DN-PG-2291");
    expect(recordHref("retail", "promotion", "PRM-2026-0142")).toBeNull();
    // The encode side of the record-id round trip (claim-record.spec.ts checks the decode side through the hash route).
    expect(recordHref("claims", "claim", "DN/NOPE")).toBe("/claims/inbox/DN%2FNOPE");
  });
});
```

`src/app/identity.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { ROLE_ORDER, ROLES } from "./roles";
import { ROLE_PERSON, scopeFor } from "./identity";

describe("identity on demo data", () => {
  const people = buildSeedWorld().people;
  it("names the storyline's person for every role, in that role", () => {
    for (const role of ROLE_ORDER) expect(people.find((p) => p.id === ROLE_PERSON[role]), role).toMatchObject({ role, name: ROLES[role].person });
  });
  it("scopes each external role to its person's organisation and leaves internal roles unscoped", () => {
    expect(scopeFor("principal", people)).toEqual({ principalId: "pr-halden" });
    expect(scopeFor("retail", people)).toEqual({ partnerId: "rp-palmgate" });
    expect(scopeFor("claims", people)).toEqual({});
  });
  it("shows an external role nothing when its person is unknown", () => {
    expect(scopeFor("retail", [])).toEqual({ principalId: "", partnerId: "" });
  });
});
```

`src/screens/shared/sla.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { slaClock } from "./sla";

const NOW = "2026-09-24T09:00:00+04:00";

describe("slaClock", () => {
  it("counts down in whole days, warns inside two days and turns critical once overdue", () => {
    expect(slaClock("2026-10-04T09:00:00+04:00", NOW)).toMatchObject({ label: "Due in 10 days", tone: "neutral" });
    expect(slaClock("2026-09-26T11:00:00+04:00", NOW)).toMatchObject({ label: "Due in 2 days", tone: "neutral" });
    expect(slaClock("2026-09-26T08:00:00+04:00", NOW)).toMatchObject({ label: "Due in 1 day", tone: "attention" });
    expect(slaClock("2026-09-24T18:00:00+04:00", NOW)).toMatchObject({ label: "Due in under a day", tone: "attention" });
    expect(slaClock("2026-09-20T10:30:00+04:00", NOW)).toMatchObject({ label: "Overdue by 4 days", tone: "critical" });
  });
});
```

`src/screens/shared/agentActivity.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { formatAed } from "@/lib/format";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { overnightSince, overnightWork } from "./agentActivity.logic";

describe("overnightWork", () => {
  it("tells Act 1's overnight story from the stored agent runs", () => {
    const o = overnightWork(buildSeedWorld(), DEMO_DESIGN_NOW);
    expect(o.sentence).toBe("Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue");
    expect([o.intakeClaims, o.settledLines, o.settledAmount, o.escalated]).toEqual([6, 9, 486_000, 2]);
    expect(o.runs[0].at >= o.runs[o.runs.length - 1].at).toBe(true);
  });
  it("starts at 18:00 on the previous Dubai day, whatever the time of the demo", () => {
    expect(overnightSince("2026-09-24T09:00:00+04:00")).toBe("2026-09-23T18:00:00+04:00");
    expect(overnightSince("2026-09-24T21:30:00+04:00")).toBe("2026-09-23T18:00:00+04:00");
  });
  it("leaves a reversed settlement out and says so", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const reversed = await svc.settlements.reverse("STL-2026-0320", { kind: "human", personId: "ps-mariam" });
    const o = overnightWork(svc.debugWorld(), DEMO_DESIGN_NOW);
    expect(o.settledAmount).toBe(486_000 - reversed.amount);
    expect(o.sentence).toContain(`settled 8 lines (${formatAed(486_000 - reversed.amount, { compact: true })})`);
    expect(o.sentence.endsWith("1 settlement reversed")).toBe(true);
  });
});
```

`src/screens/module-rules.test.ts`:
```ts
// Spec §3 for screens: like ui/ and shell/, screens read only through the services hooks, the provider and the
// clock context, never the demo implementation, the seed or the presenter layer. Tests may use the seed.
// Also the RTL convention carried from 2A: logical utilities (ms-, pe-, start-, text-end…), never physical ones.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname);
const FORBIDDEN_IMPORT = /from\s+["'](?:@\/services\/demo|@\/seed|@\/demo)(?:\/[^"']*)?["']/;
const PHYSICAL = /(?<![\w-])(?:-?(?:ml|mr|pl|pr|left|right)-[\w[.]|text-(?:left|right)(?![\w-])|rounded-[lr]-|border-[lr](?![\w-])|border-[lr]-)/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("screens module rules", () => {
  const files = sources(ROOT);
  it("finds the screen sources", () => {
    expect(files.length).toBeGreaterThan(5);
  });
  it("never import the demo implementation, the seed or the presenter layer", () => {
    expect(files.filter((f) => FORBIDDEN_IMPORT.test(readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f))).toEqual([]);
  });
  it("tells physical utilities from logical ones", () => {
    expect(['className="ml-2"', 'className="text-right"', 'className="pl-4 rounded-l-md"'].map((l) => PHYSICAL.test(l))).toEqual([true, true, true]);
    expect(['className="ms-2"', 'className="text-end"', 'className="ps-4 rounded-s-md"', 'className="divide-x"'].map((l) => PHYSICAL.test(l))).toEqual([false, false, false, false]);
  });
  it("use logical direction utilities only", () => {
    // Only class lists: ids such as "pr-halden" are data, not utilities.
    const bad = files.flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => [f, i + 1, line] as const)).filter(([, , line]) => /className|cn\(/.test(line) && PHYSICAL.test(line));
    expect(bad.map(([f, n]) => `${path.relative(ROOT, f)}:${n}`)).toEqual([]);
  });
});
```

`src/services/demo/reads.test.ts` — replace:
```ts
    expect(s.promotionsByStage.approve).toBe(5);
```
with:
```ts
    expect(s.promotionsByStage.approve).toBe(4);
```

`src/shell/placeholderStats.test.ts` — replace:
```ts
import { ROLE_ORDER } from "@/app/roles";
```
with:
```ts
import { scopeFor } from "@/app/identity";
import { ROLE_ORDER } from "@/app/roles";
```

`src/shell/placeholderStats.test.ts` — replace:
```ts
import { LIVE_COUNTS_ERROR, PLACEHOLDER_SCOPE, placeholderStats } from "./placeholderStats";
```
with:
```ts
import { LIVE_COUNTS_ERROR, placeholderStats } from "./placeholderStats";
```

`src/shell/placeholderStats.test.ts` — replace:
```ts
      const stats = placeholderStats(role, await svc.summary(PLACEHOLDER_SCOPE[role]));
```
with:
```ts
      const stats = placeholderStats(role, await svc.summary(scopeFor(role, await svc.masters.people())));
```

`src/shell/placeholderStats.test.ts` — replace:
```ts
await svc.summary(PLACEHOLDER_SCOPE.retail)
```
with:
```ts
await svc.summary(scopeFor("retail", await svc.masters.people()))
```

`src/lib/format.test.ts` — append at the end:
```ts
describe("formatAed with fils", () => {
  it("shows fils only when asked and only when the amount has them", () => {
    expect([formatAed(2357.14, { fils: true }), formatAed(2357.14), formatAed(22_800, { fils: true }), formatAed(0.4, { fils: true }), formatAed(-12.5, { fils: true })]).toEqual([
      "AED 2,357.14",
      "AED 2,357",
      "AED 22,800",
      "AED 0.40",
      "−AED 12.50"
    ]);
  });
});
```

`e2e/helpers.ts` — append at the end:
```ts
/** The seed world's design instant. Story specs pin the browser clock here so the world offset is 0 and "overnight" is last night. */
export const DESIGN_NOW = "2026-09-24T09:00:00+04:00";

/**
 * Pins Date.now() in the page to the design instant (timers keep running). Without it a run between 00:00 and
 * 06:00 Dubai time would see the overnight agent runs in the future (plan 2B, notes for the controller).
 */
export async function atDesignInstant(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date(DESIGN_NOW));
}

/** Everything that must hold for a 2D screen at one width: nothing paints past the edge and main never scrolls sideways. */
export async function expectFits(page: Page): Promise<{ overflowing: string[]; mainOverflows: boolean }> {
  return { overflowing: await overflowingElements(page), mainOverflows: await mainOverflows(page) };
}
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/services/collections.test.ts src/screens/shared src/screens/module-rules.test.ts src/app/identity.test.ts src/shell/placeholderStats.test.ts src/services/demo/reads.test.ts src/lib/format.test.ts`
Expected: FAIL: `Failed to resolve import "./collections"`, `"./links"`, `"./identity"`, `"./sla"`, `"./agentActivity.logic"`; `placeholderStats.test.ts` fails on the missing `scopeFor`; `reads.test.ts` expects 4 at the approve stage and gets 5; `format.test.ts` gets `"AED 2,357"` where it expects `"AED 2,357.14"`.

- [ ] **Step 4: Create or replace the implementation files**

`src/services/collections.ts`:
```ts
// Whole collections read through the Services contract, for screens that hand Pick<World, …> slices to the 2C
// engines (plan 2C, notes G). Only the contract is used, so the Kissflow implementation (Phase 6) serves it too.
import type { CollectionKey, World } from "@/domain/types";
import type { Services } from "./contracts";
import type { QueryRoot } from "./queryKeys";

/** Collections a screen can read whole. AI conversations and AI settings are not screen data. */
export type ReadableKey = Exclude<CollectionKey, "aiConversations" | "aiSettings">;

type Reader = { [K in ReadableKey]: (s: Services) => Promise<World[K]> };

export const READ_COLLECTION: Reader = {
  principals: (s) => s.masters.principals(),
  brands: (s) => s.masters.brands(),
  categories: (s) => s.masters.categories(),
  skus: (s) => s.masters.skus(),
  retailPartners: (s) => s.masters.retailPartners(),
  stores: (s) => s.masters.stores(),
  mechanics: (s) => s.masters.mechanics(),
  seasonalWindows: (s) => s.masters.seasonalWindows(),
  authorityRules: (s) => s.masters.authorityRules(),
  policies: async (s) => [await s.masters.policy()],
  agentPolicies: (s) => s.agents.policies(),
  people: (s) => s.masters.people(),
  tradeBudgets: (s) => s.envelopes.budgets(),
  supportEnvelopes: (s) => s.envelopes.list(),
  envelopeRequests: (s) => s.envelopes.requests(),
  promotions: (s) => s.promotions.list(),
  // The contract reads lines per promotion; reads may run in parallel (the sequential rule is for writes).
  promotionLines: async (s) => (await Promise.all((await s.promotions.list()).map((p) => s.promotions.lines(p.id)))).flat(),
  tradeTerms: (s) => s.execution.terms(),
  storeReadiness: (s) => s.execution.readiness(),
  storeVisits: (s) => s.execution.visits(),
  evidence: (s) => s.execution.evidence(),
  sellOut: (s) => s.performance.sellOut({}),
  erpInvoices: (s) => s.performance.erpInvoices(),
  claims: (s) => s.claims.list(),
  claimLines: (s) => s.claims.lines({}),
  matchResults: (s) => s.claims.matchResults({}),
  disputes: (s) => s.disputes.list(),
  settlements: (s) => s.settlements.list(),
  creditNotes: (s) => s.settlements.creditNotes(),
  claimPacks: (s) => s.claimPacks.list(),
  paymentConfirmations: (s) => s.claimPacks.payments(),
  scorecards: (s) => s.learning.scorecards(),
  nextCycleRecommendations: (s) => s.learning.recommendations(),
  agentRuns: (s) => s.agents.runs(),
  aiOutputs: (s) => s.learning.aiOutputs(),
  activity: (s) => s.activity.list()
};

export function readCollection<K extends ReadableKey>(s: Services, key: K): Promise<World[K]> {
  return READ_COLLECTION[key](s) as Promise<World[K]>;
}

/**
 * Screen slices feed engines that read several collections at once, so they live under the root that every services
 * write invalidates (rootsFor always adds "summary"): an engine-derived number is never stale after a write.
 */
export const SLICE_ROOT = "summary" satisfies QueryRoot;

export function sliceQueryKey<K extends ReadableKey>(key: K): readonly [typeof SLICE_ROOT, "world", K] {
  return [SLICE_ROOT, "world", key];
}
```

`src/screens/shared/Loaded.tsx`:
```tsx
import type { ReactNode } from "react";
import { ErrorState } from "@/ui/ErrorState";
import { Skeleton } from "@/ui/Skeleton";

export interface Loadable<T> {
  data: T | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * One widget's loading, error and ready states. A failed read stays inside the widget, so the rest of the page
 * keeps working (spec §6); the route-level ErrorBoundary only catches render errors.
 */
export function Loaded<T>({ slice, label, skeleton, children }: { slice: Loadable<T>; label: string; skeleton?: ReactNode; children: (data: T) => ReactNode }) {
  if (slice.error !== null && slice.error !== undefined) {
    return <ErrorState compact title={`${label} could not load`} body="The rest of this page still works. Try again, or reload the page." actionLabel="Try again" onAction={slice.refetch} />;
  }
  if (slice.isPending || slice.data === undefined) {
    return (
      <div role="status" aria-label={`Loading ${label.toLowerCase()}`}>
        {skeleton ?? <Skeleton className="h-40 w-full" />}
      </div>
    );
  }
  return <>{children(slice.data)}</>;
}
```

`src/screens/shared/ScreenHeader.tsx`:
```tsx
import type { ReactNode } from "react";

/** The screen's own heading under the top bar (whose h1 is the nav page): what this is, its key facts, one primary action. */
export function ScreenHeader({ title, meta, chips, actions }: { title: ReactNode; meta?: ReactNode; chips?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          {chips}
        </div>
        {meta !== undefined && <p className="mt-0.5 text-sm text-muted">{meta}</p>}
      </div>
      {actions !== undefined && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
```

`src/screens/shared/StatStrip.tsx`:
```tsx
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export interface Stat {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** Every number drills to its records (PRODUCT principle 3). */
  to?: string;
}

/** A dense row of labelled figures, as a named region: not the big-number card template (DESIGN-DIRECTION §7, §12). */
export function StatStrip({ stats, label }: { stats: Stat[]; label: string }) {
  return (
    <section aria-label={label}>
      <dl className="grid grid-cols-2 divide-border rounded-panel border border-border sm:grid-cols-3 lg:grid-cols-5 lg:divide-x rtl:divide-x-reverse">
      {stats.map((s) => {
        const body = (
          <>
            <dt className="truncate text-xs text-muted">{s.label}</dt>
            <dd className="mt-0.5 text-md font-semibold tabular-nums">{s.value}</dd>
            {s.note !== undefined && <dd className="truncate text-xs text-muted">{s.note}</dd>}
          </>
        );
        return (
          <div key={s.label} className="min-w-0 border-b border-border px-4 py-3 last:border-b-0 lg:border-b-0">
            {s.to !== undefined ? (
              <Link to={s.to} className="block rounded-control hover:text-primary">
                {body}
              </Link>
            ) : (
              body
            )}
          </div>
        );
      })}
      </dl>
    </section>
  );
}
```

`src/screens/shared/ProofMark.tsx`:
```tsx
import { ProofRing } from "@/ui/signature/ProofRing";

/** The proof ring with its count always written beside it (2A carry-over: a compact signature never stands alone). */
export function ProofMark({ verified, total, blocked = 0, size = 20, suffix = "stores verified" }: { verified: number; total: number; blocked?: number; size?: number; suffix?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <ProofRing verified={verified} total={total} blocked={blocked} size={size} />
      <span className="tabular-nums">
        {verified} of {total}
      </span>
      <span className="text-muted">{suffix}</span>
    </span>
  );
}
```

`src/screens/shared/people.ts`:
```ts
// Names for ids and actors. Agents are visible actors, not people (D6).
import { AGENTS, type Actor, type Person } from "@/domain/types";

export function personName(people: readonly Person[], id: string | null): string {
  if (id === null) return "Unknown";
  return people.find((p) => p.id === id)?.name ?? id;
}

export function actorName(people: readonly Person[], actor: Actor): string {
  return actor.kind === "agent" ? AGENTS[actor.agent].name : personName(people, actor.personId);
}
```

`src/screens/shared/links.ts`:
```ts
// Where a record opens for each role: /:role/:slug/:id (plan 2B Task 2). A role with no route for a kind gets null,
// and the screen shows the reference as plain text instead of a link that goes nowhere.
import { recordPath } from "@/app/roles";
import type { RoleKey } from "@/domain/types";

export type LinkedKind = "claim" | "promotion" | "dispute" | "claimPack";

/** The nav page each record opens under, per role. Every pair is registered in RECORD_PAGES by the 2D screen tasks. */
export const RECORD_ROUTES: Record<LinkedKind, Partial<Record<RoleKey, string>>> = {
  claim: { claims: "inbox", executive: "money-trail" },
  promotion: { claims: "desk", executive: "promotions", principal: "promotions", trade: "promotions" },
  dispute: { claims: "disputes", retail: "disputes" },
  claimPack: { claims: "claim-packs", principal: "claim-packs" }
};

export function recordHref(role: RoleKey, kind: LinkedKind, id: string): string | null {
  const slug = RECORD_ROUTES[kind][role];
  return slug === undefined ? null : recordPath(role, slug, id);
}
```

`src/screens/shared/useWrite.ts`:
```ts
// Writes from screens: useServices() inside a TanStack mutation (plan 2B Task 12). The provider invalidates the
// affected queries when the write lands, so the screen re-reads the record; `saved` drives the read-back note.
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { Services } from "@/services/contracts";
import { useServices } from "@/services/provider";

export interface Saved {
  ms: number;
  target: "demo" | "kissflow";
}

export function useWrite<I, R>(write: (s: Services, input: I) => Promise<R>) {
  const services = useServices();
  const [saved, setSaved] = useState<Saved | null>(null);
  const m = useMutation({
    mutationFn: async (input: I) => {
      const t0 = performance.now();
      const result = await write(services, input);
      return { result, ms: performance.now() - t0 };
    },
    onMutate: () => setSaved(null),
    onSuccess: ({ ms }) => setSaved({ ms, target: services.kind })
  });
  return {
    run: async (input: I): Promise<R> => (await m.mutateAsync(input)).result,
    pending: m.isPending,
    error: m.error,
    saved,
    reset: () => {
      m.reset();
      setSaved(null);
    }
  };
}
```

`src/screens/shared/SavedNote.tsx`:
```tsx
import { Check, TriangleAlert } from "lucide-react";
import { errorMessage } from "@/lib/errors";
import type { Saved } from "./useWrite";

/** Read-back feedback after a write (DESIGN-DIRECTION §10), or the refusal in plain words. Announced politely. */
export function SavedNote({ saved, error }: { saved: Saved | null; error: unknown }) {
  if (error !== null && error !== undefined) {
    return (
      <p role="alert" className="inline-flex items-center gap-1.5 text-sm text-critical-ink">
        <TriangleAlert className="size-4" aria-hidden /> Not saved: {errorMessage(error)}
      </p>
    );
  }
  if (saved === null) return <span aria-live="polite" />;
  return (
    <p aria-live="polite" className="inline-flex items-center gap-1.5 text-sm text-proof">
      <Check className="size-4" aria-hidden /> {saved.target === "demo" ? "Saved to the demo data" : "Saved to Kissflow"} · read back in <span className="tabular-nums">{(saved.ms / 1000).toFixed(1)} s</span>
    </p>
  );
}
```

`src/app/identity.ts`:
```ts
// Who is acting in each role on demo data (the storyline's cast), and whose records an external role may see.
// Phase 6 takes both from the Kissflow identity (2A carry-over); screens and the shell ask this module instead of
// hard-coding ids.
import type { Actor, Person, RoleKey } from "@/domain/types";
import type { SummaryScope } from "@/services/contracts";
import { ROLES } from "./roles";

export const ROLE_PERSON: Record<RoleKey, string> = {
  executive: "ps-hessa",
  claims: "ps-mariam",
  trade: "ps-rania",
  finance: "ps-arjun",
  approver: "ps-tariq",
  field: "ps-joel",
  principal: "ps-daniel",
  retail: "ps-faisal",
  admin: "ps-leena"
};

export const actorFor = (role: RoleKey): Actor => ({ kind: "human", personId: ROLE_PERSON[role] });

/** Matches no record: an external role whose person or organisation is unknown sees nothing, never everything. */
const NOTHING: SummaryScope = { principalId: "", partnerId: "" };

/** The session scope: an external role sees only its person's organisation; internal roles see every record ({}). */
export function scopeFor(role: RoleKey, people: readonly Person[]): SummaryScope {
  if (ROLES[role].side !== "external") return {};
  const person = people.find((p) => p.id === ROLE_PERSON[role]);
  if (person === undefined || person.orgId === null) return NOTHING;
  if (person.orgKind === "principal") return { principalId: person.orgId };
  if (person.orgKind === "retail") return { partnerId: person.orgId };
  return NOTHING;
}
```

`src/screens/shared/labels.ts`:
```ts
// Plain words for stored enums, shared so every screen says the same thing.
import type { ClaimFormat, DisputeReason, DisputeStatus } from "@/domain/types";

export const DISPUTE_STATUS_LABEL: Record<DisputeStatus, string> = {
  raised: "Raised",
  with_retailer: "With retailer",
  responded: "Responded",
  resolved: "Resolved",
  written_off: "Written off"
};

export const DISPUTE_REASON_LABEL: Record<DisputeReason, string> = {
  missing_evidence: "Missing evidence",
  duplicate: "Duplicate",
  over_claim: "Over-claim",
  price_mismatch: "Price mismatch",
  not_in_plan: "Not in plan"
};

export const CLAIM_FORMAT_LABEL: Record<ClaimFormat, string> = {
  pdf_deduction_note: "PDF deduction note",
  excel_claim: "Excel claim",
  scanned_image: "Scanned image"
};
```

`src/screens/shared/sla.ts`:
```ts
// The dispute SLA clock (Rules): how long until the reply is due, as words and a tone. Never colour alone.
import { formatDays } from "@/lib/format";
import { DAY_MS } from "@/lib/time";

export interface SlaClock {
  label: string;
  tone: "neutral" | "attention" | "critical";
  /** Negative once overdue. */
  daysLeft: number;
}

/** Attention from two days before the due time, critical once it has passed. */
export function slaClock(dueAt: string, asOf: string): SlaClock {
  const left = (Date.parse(dueAt) - Date.parse(asOf)) / DAY_MS;
  if (left < 0) {
    const d = Math.ceil(-left);
    return { label: `Overdue by ${formatDays(d)}`, tone: "critical", daysLeft: left };
  }
  if (left < 1) return { label: "Due in under a day", tone: "attention", daysLeft: left };
  const d = Math.floor(left);
  return { label: `Due in ${formatDays(d)}`, tone: left <= 2 ? "attention" : "neutral", daysLeft: left };
}
```

`src/screens/shared/agentActivity.logic.ts`:
```ts
// What the agents did overnight, from the stored Agent Run records (records, not re-derived decisions).
import { AGENTS, type AgentRun, type World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";

/** "Overnight" = since 18:00 on the previous Dubai day, so the sentence holds whatever time the demo runs. */
export function overnightSince(asOf: string): string {
  return toDubaiIso(Date.parse(`${asOf.slice(0, 10)}T18:00:00+04:00`) - DAY_MS);
}

export interface OvernightWork {
  since: string;
  /** Runs in the window, newest first. */
  runs: AgentRun[];
  intakeClaims: number;
  settledLines: number;
  settledAmount: number;
  reversedSettlements: number;
  escalated: number;
  /** e.g. "Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue". */
  sentence: string;
}

const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function overnightWork(w: Pick<World, "agentRuns" | "settlements">, asOf: string): OvernightWork {
  const since = overnightSince(asOf);
  const runs = w.agentRuns.filter((r) => r.at >= since && r.at <= asOf).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const intake = runs.filter((r) => r.agent === "claim_intake" && r.outcome === "done");
  const settlerIds = new Set(runs.filter((r) => r.agent === "straight_through_settler" && r.outcome === "done").flatMap((r) => r.recordsTouched.filter((t) => t.kind === "settlement").map((t) => t.id)));
  const touched = w.settlements.filter((s) => settlerIds.has(s.id));
  const live = touched.filter((s) => s.status !== "reversed");
  const settledLines = live.reduce((a, s) => a + s.allocations.length, 0);
  const settledAmount = live.reduce((a, s) => a + s.amount, 0);
  const escalated = runs.filter((r) => r.agent === "exception_worker" && r.outcome === "escalated").length;
  const reversedSettlements = touched.length - live.length;
  const parts = [
    `${AGENTS.claim_intake.name} read ${plural(intake.length, "deduction", "deductions")}`,
    `${AGENTS.straight_through_settler.name} settled ${plural(settledLines, "line", "lines")} (${formatAed(settledAmount, { compact: true })})`,
    `${escalated} sent to the exception queue`
  ];
  if (reversedSettlements > 0) parts.push(`${plural(reversedSettlements, "settlement", "settlements")} reversed`);
  return { since, runs, intakeClaims: intake.length, settledLines, settledAmount, reversedSettlements, escalated, sentence: parts.join(" · ") };
}
```

- [ ] **Step 5: Edit the existing files**

Each block below occurs exactly once in its file; replace it as shown (an empty "with" block deletes it).

`src/lib/format.ts` — replace:
```ts
const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
```
with:
```ts
const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const withFils = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
```

`src/lib/format.ts` — replace:
```ts
export function formatAed(value: number, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const abs = Math.abs(value);
```
with:
```ts
/**
 * `fils: true` shows fils when the amount has them ("AED 2,357.14") and whole dirhams otherwise: for amounts a person
 * acts on or a rule computes per store or line, where rounding to the dirham would misstate what moves (plan 2D).
 */
export function formatAed(value: number, opts: { compact?: boolean; sign?: boolean; fils?: boolean } = {}): string {
  const abs = Math.abs(value);
  const fils = Math.round(abs * 100);
```

`src/lib/format.ts` — replace:
```ts
  else body = grouped.format(Math.round(abs));
```
with:
```ts
  else if (opts.fils === true && fils % 100 !== 0) body = withFils.format(fils / 100);
  else body = grouped.format(Math.round(abs));
```

`src/services/summary.ts` — replace:
```ts
  for (const p of promotions) {
    byStage[p.stage] += 1;
    byStatus[p.status] += 1;
  }
```
with:
```ts
  for (const p of promotions) {
    // A rejected or withdrawn promotion is no longer at a stage of the lifecycle (2B final review, M6).
    if (p.status !== "rejected" && p.status !== "withdrawn") byStage[p.stage] += 1;
    byStatus[p.status] += 1;
  }
```

`src/shell/placeholderStats.ts` — replace:
```ts
import type { RoleKey } from "@/app/roles";
import type { SummaryScope, WorldSummary } from "@/services/contracts";
```
with:
```ts
import type { RoleKey } from "@/app/roles";
import type { WorldSummary } from "@/services/contracts";
```

`src/shell/placeholderStats.ts` — replace:
```ts
/** External roles see only their own organisation (Phase 6 takes it from the Kissflow identity). */
export const PLACEHOLDER_SCOPE: Partial<Record<RoleKey, SummaryScope>> = {
  principal: { principalId: "pr-halden" },
  retail: { partnerId: "rp-palmgate" }
};


```
with:
```ts

```

`src/shell/PagePlaceholder.tsx` — replace:
```tsx
import { ROLES, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import { useWorldSummary } from "@/services/hooks";
```
with:
```tsx
import { scopeFor } from "@/app/identity";
import { ROLES, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import type { SummaryScope } from "@/services/contracts";
import { usePeople, useWorldSummary } from "@/services/hooks";
```

`src/shell/PagePlaceholder.tsx` — replace:
```tsx
import { LIVE_COUNTS_ERROR, PLACEHOLDER_SCOPE, placeholderStats } from "./placeholderStats";
```
with:
```tsx
import { LIVE_COUNTS_ERROR, placeholderStats } from "./placeholderStats";
```

`src/shell/PagePlaceholder.tsx` — replace:
```tsx
function LiveCounts({ role }: { role: RoleKey }) {
  const summary = useWorldSummary(PLACEHOLDER_SCOPE[role]);
```
with:
```tsx
function LiveCounts({ role, scope }: { role: RoleKey; scope: SummaryScope }) {
  const summary = useWorldSummary(scope);
```

`src/shell/PagePlaceholder.tsx` — replace:
```tsx
/** Honest scaffold: the shell and data are real, the screen arrives in a later Phase 2 plan. */
```
with:
```tsx
/** The counts wait for the session scope, so an external role never sees distributor-wide figures, even briefly. */
function ScopedLiveCounts({ role }: { role: RoleKey }) {
  const people = usePeople();
  if (people.isPending) return <Skeleton className="h-16 w-full" />;
  if (people.isError) return <ErrorState compact title={LIVE_COUNTS_ERROR.title} body={LIVE_COUNTS_ERROR.body} onAction={() => void people.refetch()} actionLabel={LIVE_COUNTS_ERROR.actionLabel} />;
  return <LiveCounts role={role} scope={scopeFor(role, people.data)} />;
}

/** Honest scaffold: the shell and data are real, the screen arrives in a later Phase 2 plan. */
```

`src/shell/PagePlaceholder.tsx` — replace:
```tsx
      <LiveCounts role={role} />
```
with:
```tsx
      <ScopedLiveCounts role={role} />
```

`src/services/hooks.ts` — replace:
```ts
import { useQuery } from "@tanstack/react-query";
import type { RecordRef } from "@/domain/types";
import type { PromotionFilter, Services, SummaryScope } from "./contracts";
import { useServices } from "./provider";
```
with:
```ts
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { RecordRef, World } from "@/domain/types";
import { readCollection, sliceQueryKey, type ReadableKey } from "./collections";
import type { PromotionFilter, Services, SummaryScope } from "./contracts";
import { useServices } from "./provider";
```

`src/services/hooks.ts` — append at the end:
```ts
export interface WorldSlice<K extends ReadableKey> {
  /**
   * The collections, once every one of them has loaded. The object keeps its identity until a collection's data
   * changes, so screens memoise engine calls on it: one computation per world version, not per render.
   */
  data: Pick<World, K> | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * Whole collections for the 2C engines, which take Pick<World, …> slices (plan 2C, notes G). Each collection is
 * cached under the summary root, which every services write invalidates, so an engine-derived number never goes stale
 * after a write. A refetch with unchanged content keeps the old reference (structural sharing), so views memoised on an
 * unchanged collection do not recompute.
 */
export function useWorldSlice<K extends ReadableKey>(keys: readonly K[]): WorldSlice<K> {
  const s = useServices();
  const results = useQueries({ queries: keys.map((k) => ({ queryKey: sliceQueryKey(k), queryFn: () => readCollection(s, k) })) });
  const isPending = results.some((r) => r.isPending);
  const failed = results.find((r) => r.isError);
  const hasError = failed !== undefined;
  const parts = results.map((r) => r.data);
  // One dependency per collection (the keys are fixed at each call site, so the list length never changes).
  // Query data keeps its reference until a refetch returns different content (structural sharing).
  const data = useMemo(
    () => (isPending || hasError ? undefined : (Object.fromEntries(keys.map((k, i) => [k, parts[i]])) as Pick<World, K>)),
    [keys.join(","), isPending, hasError, ...parts]
  );
  return { data, isPending, error: failed?.error ?? null, refetch: () => results.forEach((r) => void r.refetch()) };
}
```

`src/services/clock-context.tsx` — replace:
```tsx
import { createContext, useContext, useSyncExternalStore } from "react";
```
with:
```tsx
import { createContext, useContext, useSyncExternalStore } from "react";
import { toDubaiIso } from "@/lib/time";
```

`src/services/clock-context.tsx` — append at the end:
```tsx
/**
 * The engines' `asOf`: demo "now" in canonical Dubai form, floored to the minute so views memoised on it stay
 * stable between renders within a minute and move when the presenter fast-forwards.
 */
export function useAsOf(): string {
  const now = useNow();
  return toDubaiIso(Math.floor(now / 60_000) * 60_000);
}
```

- [ ] **Step 6: Verify**

Run: `npx vitest run src/services/collections.test.ts src/screens/shared src/screens/module-rules.test.ts src/app/identity.test.ts src/shell/placeholderStats.test.ts src/services/demo/reads.test.ts src/lib/format.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 450 passed (16 new); typecheck clean.

Run: `npx playwright test`
Expected: 24 passed, zero console errors.

- [ ] **Step 7: Commit**

```bash
git add e2e/helpers.ts src/lib/format.test.ts src/lib/format.ts src/app/identity.test.ts src/app/identity.ts src/screens/module-rules.test.ts src/screens/shared/Loaded.tsx src/screens/shared/ProofMark.tsx src/screens/shared/SavedNote.tsx src/screens/shared/ScreenHeader.tsx src/screens/shared/StatStrip.tsx src/screens/shared/agentActivity.logic.test.ts src/screens/shared/agentActivity.logic.ts src/screens/shared/labels.ts src/screens/shared/links.test.ts src/screens/shared/links.ts src/screens/shared/people.ts src/screens/shared/sla.test.ts src/screens/shared/sla.ts src/screens/shared/useWrite.ts src/services/clock-context.tsx src/services/collections.test.ts src/services/collections.ts src/services/demo/reads.test.ts src/services/hooks.ts src/services/summary.ts src/shell/PagePlaceholder.tsx src/shell/placeholderStats.test.ts src/shell/placeholderStats.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): whole-collection reads, asOf, session identity and scope, and the shared screen kit" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: UI carry-overs from 2A and the chart set

Plan 2A carried these into 2D (execution notes): DataTable rows get a role and `aria-selected`; the evidence "Illustrative" label becomes an HTML chip; rules-checked evidence wears the Rules chip; a logical (RTL-safe) utilities convention; the gallery samples stop contradicting the seed story (its blocked stores are Silicon Oasis, Motor City and Al Qusais). The 2D screens also need: an envelope bar that speaks the principal's words, an instrument row and buttons that fit a 390px phone, panels that shrink inside grids, a button-styled link, and three charts built on pure, tested geometry (one axis from zero, one hue, emphasis, a diverging axis with a zero line for ROI).

**Files:**
- Create: `app/src/ui/charts/geometry.ts`, `app/src/ui/charts/geometry.test.ts`, `app/src/ui/charts/BarList.tsx`, `app/src/ui/charts/DivergingBars.tsx`, `app/src/ui/charts/ColumnChart.tsx`, `app/src/ui/ButtonLink.tsx`
- Replace in full: `app/src/ui/DataTable.tsx`, `app/src/ui/signature/InstrumentRow.tsx`
- Modify: `app/e2e/gallery.spec.ts`, `app/src/dev/DataPage.tsx`, `app/src/dev/Gallery.tsx`, `app/src/ui/Button.tsx`, `app/src/ui/Panel.tsx`, `app/src/ui/signature/EnvelopeBar.tsx`, `app/src/ui/signature/EvidenceTile.tsx`, `app/src/ui/signature/ShelfIllustration.tsx`

**Interfaces:**
- Consumes: `cn` (`@/lib/cn`); `bulletGeometry` (`@/ui/signature/geometry`); `RulesChip` (`@/ui/signature/Chips`); `StatusChip` (2A).
- Produces:
  - `@/ui/charts/geometry`: `niceCeil(x)`, `barShares(values, max?)`, `divergingLayout(values): DivergingLayout { min; max; zero; bars: DivergingBar[] }`
  - `@/ui/charts/BarList`: `BarList({ data: BarDatum[]; label; emphasisKey? })`, `BarDatum { key; label; value; display; note?; to? }`
  - `@/ui/charts/DivergingBars`: `DivergingBars({ data: DivergingDatum[]; label; axis(v); positiveLabel; negativeLabel })`
  - `@/ui/charts/ColumnChart`: `ColumnChart({ data: ColumnDatum[]; label; height? })`, `ColumnAxis({ labels })`
  - `@/ui/ButtonLink`: `ButtonLink({ to; variant?: "primary" | "secondary"; icon?; children; className? })`
  - `DataTable`: `Column.align` is `"start" | "end"`, new `Column.hideOnMobile`, new `rowLabel(row)`; clickable tables are grids (arrow keys, `aria-selected`)
  - `EvidenceTile`: new `illustrative?: boolean`; `EnvelopeBar`: new `labels?: Partial<Record<EnvelopeSegmentKey, string>>`
  - `InstrumentRow`, `Button`, `Panel`: same props; they now fit a 390px screen

- [ ] **Step 1: Write the failing tests**

`src/ui/charts/geometry.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { barShares, divergingLayout, niceCeil } from "./geometry";

describe("chart geometry", () => {
  it("rounds an axis maximum up to 1, 2 or 5 × 10^k", () => {
    expect([niceCeil(69_000), niceCeil(19_600), niceCeil(486_000), niceCeil(0.72), niceCeil(0.1), niceCeil(0)]).toEqual([100_000, 20_000, 500_000, 1, 0.1, 1]);
  });
  it("gives each bar its share of one common axis from zero", () => {
    expect(barShares([69_000, 6_000, 3_400])).toEqual([0.69, 0.06, 0.034]);
    expect(barShares([0, -5])).toEqual([0, 0]);
  });
  it("puts negative and positive bars either side of one zero line", () => {
    const l = divergingLayout([-0.72, 0.1]);
    expect([l.min, l.max]).toEqual([-1, 0.1]);
    expect(l.zero).toBeCloseTo(1 / 1.1, 6);
    expect(l.bars[0]).toMatchObject({ negative: true });
    expect(l.bars[0].start + l.bars[0].width).toBeCloseTo(l.zero, 6);
    expect(l.bars[1].start).toBeCloseTo(l.zero, 6);
    expect(divergingLayout([-0.5, -0.2]).zero).toBe(1);
  });
});
```

`e2e/gallery.spec.ts` — replace:
```ts
"AI cards", "Actor chips"];
```
with:
```ts
"AI cards", "Charts", "Actor chips"];
```

`e2e/gallery.spec.ts` — append at the end:
```ts
test("clickable table rows form a grid: labelled, selected state, arrow keys move between rows", async ({ page }) => {
  await page.goto("/#/dev/gallery");
  const grid = page.getByRole("grid", { name: "Promotions" });
  const first = grid.getByRole("row", { name: "Open PRM-2026-0142" });
  await expect(first).toHaveAttribute("aria-selected", "true");
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(grid.getByRole("row", { name: "Open PRM-2027-0007" })).toBeFocused();
  await expect(page.getByText("Illustrative").first()).toBeVisible();
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ui/charts/geometry.test.ts`
Expected: FAIL: `Failed to resolve import "./geometry"` in `src/ui/charts/geometry.test.ts`; the gallery spec fails on the missing "Charts" section and grid role.

- [ ] **Step 3: Create or replace the implementation files**

`src/ui/charts/geometry.ts`:
```ts
// Pure layout for the chart components. One axis per chart, always from zero (dataviz: no dual axes, bars grow
// from one baseline). Components render these shares with logical CSS, so charts mirror correctly in RTL.

/** The smallest 1, 2 or 5 × 10^k at or above x, so an axis maximum reads cleanly (69,000 → 100,000). */
export function niceCeil(x: number): number {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  const step = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  return Number((step * p).toPrecision(12));
}

/** Each value as a share (0–1) of a common axis maximum. */
export function barShares(values: readonly number[], max = niceCeil(Math.max(0, ...values))): number[] {
  return values.map((v) => (max > 0 ? Math.min(1, Math.max(0, v / max)) : 0));
}

export interface DivergingBar {
  value: number;
  negative: boolean;
  /** Where the bar begins, as a share of the track from its start edge. */
  start: number;
  width: number;
}

export interface DivergingLayout {
  min: number;
  max: number;
  /** The zero line, as a share of the track from its start edge. */
  zero: number;
  bars: DivergingBar[];
}

/** Bars either side of one zero line (ROI can be negative, D18 F). The domain always includes zero. */
export function divergingLayout(values: readonly number[]): DivergingLayout {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const min = lo < 0 ? -niceCeil(-lo) : 0;
  const max = hi > 0 ? niceCeil(hi) : 0;
  const span = max - min > 0 ? max - min : 1;
  const zero = -min / span;
  return { min, max, zero, bars: values.map((v) => ({ value: v, negative: v < 0, start: v < 0 ? (v - min) / span : zero, width: Math.abs(v) / span })) };
}
```

`src/ui/charts/BarList.tsx`:
```tsx
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";
import { barShares } from "./geometry";

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  /** The value as text (formatAed, formatPct…): always shown, so the bar is never the only way to read it. */
  display: string;
  note?: string;
  /** Drill-down: every number opens its records. */
  to?: string;
}

/**
 * Horizontal bars for comparing magnitude: one hue, value at the tip, thin marks with a 4px rounded data end.
 * `emphasisKey` highlights the one bar the story is about and greys the rest (dataviz: emphasis form).
 */
export function BarList({ data, label, emphasisKey }: { data: BarDatum[]; label: string; emphasisKey?: string }) {
  const shares = barShares(data.map((d) => d.value));
  return (
    <ul aria-label={label} className="space-y-2.5">
      {data.map((d, i) => {
        const fill = emphasisKey === undefined || emphasisKey === d.key ? "bg-chart-1" : "bg-chart-5/45";
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{d.label}</span>
              <span className="shrink-0 font-medium tabular-nums">{d.display}</span>
            </span>
            <span aria-hidden className="mt-1 block h-2.5">
              <span className={cn("block h-full rounded-e-[4px]", fill)} style={{ width: `${Math.max(shares[i] * 100, d.value > 0 ? 0.6 : 0)}%` }} />
            </span>
            {d.note !== undefined && <span className="mt-0.5 block text-xs text-muted">{d.note}</span>}
          </>
        );
        return (
          <li key={d.key}>
            {d.to !== undefined ? (
              <Link to={d.to} className="-mx-1 block rounded-control px-1 py-0.5 hover:bg-surface">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
```

`src/ui/charts/DivergingBars.tsx`:
```tsx
import { divergingLayout } from "./geometry";

export interface DivergingDatum {
  key: string;
  label: string;
  value: number;
  /** Signed value as text, e.g. "−72.7%". */
  display: string;
}

/**
 * Values either side of one zero line (ROI is margin-based and may be negative, D18 F): two opposite hues,
 * a legend naming both, the signed value in text on every row and the axis ends labelled.
 */
export function DivergingBars({ data, label, axis, positiveLabel, negativeLabel }: { data: DivergingDatum[]; label: string; axis: (v: number) => string; positiveLabel: string; negativeLabel: string }) {
  const l = divergingLayout(data.map((d) => d.value));
  return (
    <figure aria-label={label} className="space-y-2">
      <ul className="space-y-2">
        {data.map((d, i) => {
          const b = l.bars[i];
          return (
            <li key={d.key} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm">
              <span className="truncate">{d.label}</span>
              <span aria-hidden className="relative block h-3">
                <span className="absolute inset-y-[-3px] w-px bg-ink/40" style={{ insetInlineStart: `${l.zero * 100}%` }} />
                <span className={b.negative ? "absolute inset-y-0 rounded-s-[4px] bg-chart-2" : "absolute inset-y-0 rounded-e-[4px] bg-chart-1"} style={{ insetInlineStart: `${b.start * 100}%`, width: `${b.width * 100}%` }} />
              </span>
              <span className="text-end font-medium tabular-nums">{d.display}</span>
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_4.5rem] gap-3 text-xs text-muted">
        <span />
        <span className="relative block h-4 tabular-nums">
          <span className="absolute start-0">{axis(l.min)}</span>
          <span className="absolute -translate-x-1/2 rtl:translate-x-1/2" style={{ insetInlineStart: `${l.zero * 100}%` }}>
            {axis(0)}
          </span>
          {l.max > 0 && <span className="absolute end-0">{axis(l.max)}</span>}
        </span>
        <span />
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-[2px] bg-chart-1" /> {positiveLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-[2px] bg-chart-2" /> {negativeLabel}
        </span>
      </figcaption>
    </figure>
  );
}
```

`src/ui/charts/ColumnChart.tsx`:
```tsx
import { barShares } from "./geometry";

export interface ColumnDatum {
  key: string;
  label: string;
  value: number;
  display: string;
}

/** Columns over time from one baseline: value on the cap (non-zero only), a hairline baseline, one hue. */
export function ColumnChart({ data, label, height = 112 }: { data: ColumnDatum[]; label: string; height?: number }) {
  const shares = barShares(data.map((d) => d.value));
  return (
    <ul aria-label={label} className="flex items-end gap-2 border-b border-border" style={{ height: height + 20 }}>
      {data.map((d, i) => (
        <li key={d.key} className="flex min-w-0 flex-1 flex-col items-center justify-end">
          <span className="sr-only">
            {d.label}: {d.display}
          </span>
          {d.value > 0 && (
            <span aria-hidden className="mb-1 truncate text-xs font-medium tabular-nums">
              {d.display}
            </span>
          )}
          <span aria-hidden className="block w-full max-w-6 rounded-t-[4px] bg-chart-1" style={{ height: Math.round(shares[i] * height) }} />
        </li>
      ))}
    </ul>
  );
}

/** The month labels under a ColumnChart, kept outside the plot so the baseline stays clean. */
export function ColumnAxis({ labels }: { labels: string[] }) {
  return (
    <div aria-hidden className="mt-1 flex gap-2 text-xs text-muted">
      {labels.map((l) => (
        <span key={l} className="min-w-0 flex-1 truncate text-center">
          {l}
        </span>
      ))}
    </div>
  );
}
```

`src/ui/ButtonLink.tsx`:
```tsx
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";

const VARIANT = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "border border-border bg-bg text-ink hover:bg-surface"
} as const;

/** Navigation that looks like a Button (same shape and sizes): the one primary action that opens a record. */
export function ButtonLink({ to, variant = "secondary", icon, children, className }: { to: string; variant?: keyof typeof VARIANT; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={cn("inline-flex min-h-8 max-w-full items-center justify-center gap-2 rounded-control px-3 py-1 text-center text-base font-medium transition-colors duration-150 ease-out-quart [&_svg]:size-4", VARIANT[variant], className)}>
      {icon}
      {children}
    </Link>
  );
}
```

`src/ui/DataTable.tsx`:
```tsx
import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "start" | "end";
  width?: string;
  /** Hide below the md breakpoint (secondary columns on a phone). */
  hideOnMobile?: boolean;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** What a clickable row opens, read out for keyboard and screen-reader users, e.g. "Open DN-PG-2291". */
  rowLabel?: (row: T) => string;
  selectedKey?: string;
  empty?: ReactNode;
  caption?: string;
}

/** Moves focus to the previous or next clickable row (the grid's arrow keys). */
function moveFocus(e: KeyboardEvent<HTMLTableRowElement>, step: 1 | -1): void {
  const rows = Array.from(e.currentTarget.parentElement?.querySelectorAll<HTMLTableRowElement>("tr[tabindex]") ?? []);
  const next = rows[rows.indexOf(e.currentTarget) + step];
  if (next !== undefined) {
    e.preventDefault();
    next.focus();
  }
}

/**
 * Dense bordered rows (not cards). With `onRowClick` the table is a grid: every row is a tab stop with a label,
 * Enter or Space opens it, the arrow keys move between rows, and the selected row carries aria-selected.
 */
export function DataTable<T>({ columns, rows, rowKey, onRowClick, rowLabel, selectedKey, empty, caption }: DataTableProps<T>) {
  if (rows.length === 0) return <>{empty ?? null}</>;
  const click = onRowClick;
  return (
    <div data-scroll-x className="overflow-x-auto">
      <table role={click !== undefined ? "grid" : undefined} className="w-full border-collapse text-base">
        {caption !== undefined && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border">
            {columns.map((c) => (
              <th key={c.key} scope="col" style={c.width !== undefined ? { width: c.width } : undefined} className={cn("h-9 px-3 text-start text-xs font-medium text-muted", c.align === "end" && "text-end", c.hideOnMobile === true && "hidden md:table-cell")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = rowKey(r);
            return (
              <tr
                key={k}
                data-selected={selectedKey === k || undefined}
                aria-selected={click !== undefined ? selectedKey === k : undefined}
                aria-label={click !== undefined ? rowLabel?.(r) : undefined}
                tabIndex={click !== undefined ? 0 : undefined}
                onClick={click !== undefined ? () => click(r) : undefined}
                onKeyDown={
                  click !== undefined
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          click(r);
                        } else if (e.key === "ArrowDown") moveFocus(e, 1);
                        else if (e.key === "ArrowUp") moveFocus(e, -1);
                      }
                    : undefined
                }
                className={cn("h-9 border-b border-border last:border-0", click !== undefined && "cursor-pointer hover:bg-surface focus-visible:bg-surface", selectedKey === k && "bg-primary-soft")}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 tabular-nums", c.align === "end" && "text-end", c.hideOnMobile === true && "hidden md:table-cell")}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
```

`src/ui/signature/InstrumentRow.tsx`:
```tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { bulletGeometry } from "./geometry";

type InstrumentTone = "proof" | "attention" | "critical" | "primary";
const FILL: Record<InstrumentTone, string> = { proof: "bg-proof", attention: "bg-attention", critical: "bg-critical", primary: "bg-primary" };

/**
 * A cockpit metric as a controller's instrument row, not a big-number card (DESIGN-DIRECTION §7).
 * On a phone the bar and its note drop under the label and value.
 */
export function InstrumentRow({ label, value, progress, target, tone = "proof", note, onClick }: { label: string; value: string; progress: number; target?: number; tone?: InstrumentTone; note?: ReactNode; onClick?: () => void }) {
  const g = bulletGeometry(progress, target);
  const body = (
    <>
      <span className="text-sm text-muted">{label}</span>
      <span className="text-end text-md font-semibold tabular-nums sm:text-start">{value}</span>
      <span className="relative col-span-2 h-1.5 rounded-full bg-surface sm:col-span-1" role="img" aria-label={`${Math.round(g.fill)}% ${g.tick !== undefined ? `against a target at ${Math.round(g.tick)}%` : ""}`}>
        <span className={cn("absolute inset-y-0 start-0 rounded-full", FILL[tone])} style={{ width: `${g.fill}%` }} />
        {g.tick !== undefined && <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink" style={{ insetInlineStart: `calc(${g.tick}% - 1px)` }} />}
      </span>
      <span className="col-span-2 text-sm text-muted sm:col-span-1 sm:text-end">{note}</span>
    </>
  );
  const grid = "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-b border-border py-2.5 text-start last:border-0 sm:grid-cols-[minmax(0,10rem)_6rem_minmax(0,1fr)_minmax(0,13rem)]";
  return onClick !== undefined ? (
    <button type="button" onClick={onClick} className={cn(grid, "hover:bg-surface")}>
      {body}
    </button>
  ) : (
    <div className={grid}>{body}</div>
  );
}
```

- [ ] **Step 4: Edit the existing files**

Each block below occurs exactly once in its file; replace it as shown (an empty "with" block deletes it).

`src/ui/signature/EvidenceTile.tsx` — replace:
```tsx
import { StatusChip, type Tone } from "@/ui/StatusChip";
import type { CheckState } from "./geometry";
```
with:
```tsx
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { RulesChip } from "./Chips";
import type { CheckState } from "./geometry";
```

`src/ui/signature/EvidenceTile.tsx` — replace:
```tsx
  source: "ai" | "rules" | "pending";
  overriddenBy?: string;
}
```
with:
```tsx
  source: "ai" | "rules" | "pending";
  overriddenBy?: string;
  /** Seeded evidence is a drawn stand-in, never a real photo: say so in text, over the picture. */
  illustrative?: boolean;
}
```

`src/ui/signature/EvidenceTile.tsx` — replace:
```tsx
export function EvidenceTile({ storeName, capturedAt, geofence, verdicts, photo, source, overriddenBy }: EvidenceTileProps) {
```
with:
```tsx
export function EvidenceTile({ storeName, capturedAt, geofence, verdicts, photo, source, overriddenBy, illustrative = false }: EvidenceTileProps) {
```

`src/ui/signature/EvidenceTile.tsx` — replace:
```tsx
      <div className="aspect-[4/3] bg-surface">{photo}</div>
```
with:
```tsx
      <div className="relative aspect-[4/3] bg-surface">
        {photo}
        {illustrative && <StatusChip className="absolute start-2 top-2 bg-bg">Illustrative</StatusChip>}
      </div>
```

`src/ui/signature/EvidenceTile.tsx` — replace:
```tsx
          {source === "rules" && <span>Checked by rules</span>}
```
with:
```tsx
          {source === "rules" && <RulesChip label="Rules check" />}
```

`src/ui/signature/ShelfIllustration.tsx` — replace:
```tsx
/** Clearly illustrative shelf "photo" for seeded evidence (no real imagery, no brands). */
```
with:
```tsx
/** Clearly illustrative shelf "photo" for seeded evidence (no real imagery, no brands). EvidenceTile labels it "Illustrative". */
```

`src/ui/signature/ShelfIllustration.tsx` — replace:
```tsx
      <text x="8" y="146" fontSize="7" fill="oklch(0.45 0.01 262)">
        Illustrative
      </text>

```
with:
```tsx

```

`src/ui/signature/EnvelopeBar.tsx` — replace:
```tsx
export function EnvelopeBar({ figures, label = "Envelope" }: { figures: EnvelopeFigures; label?: string }) {
  const { segments, usedShare, tone } = envelopeSegments(figures);
```
with:
```tsx
/** `labels` renames segments for a party's own words, e.g. the principal's "Paid" for the settled segment. */
export function EnvelopeBar({ figures, label = "Envelope", labels = {} }: { figures: EnvelopeFigures; label?: string; labels?: Partial<Record<EnvelopeSegmentKey, string>> }) {
  const { segments, usedShare, tone } = envelopeSegments(figures);
  const name = (k: EnvelopeSegmentKey) => labels[k] ?? LABEL[k];
```

`src/ui/signature/EnvelopeBar.tsx` — replace:
```tsx
.map((s) => `${LABEL[s.key]} ${formatAed(s.value, { compact: true })}`)
```
with:
```tsx
.map((s) => `${name(s.key)} ${formatAed(s.value, { compact: true })}`)
```

`src/ui/signature/EnvelopeBar.tsx` — replace:
```tsx
              {LABEL[s.key]} <span className="tabular-nums text-ink">
```
with:
```tsx
              {name(s.key)} <span className="tabular-nums text-ink">
```

`src/ui/Panel.tsx` — replace:
```tsx
className={cn("rounded-panel border border-border bg-bg", className)}
```
with:
```tsx
className={cn("min-w-0 rounded-panel border border-border bg-bg", className)}
```

`src/ui/Button.tsx` — replace:
```tsx
  sm: "h-7 gap-1.5 px-2.5 text-sm [&_svg]:size-3.5",
  md: "h-8 gap-2 px-3 text-base [&_svg]:size-4"
```
with:
```tsx
  sm: "min-h-7 gap-1.5 px-2.5 py-0.5 text-sm [&_svg]:size-3.5",
  md: "min-h-8 gap-2 px-3 py-1 text-base [&_svg]:size-4"
```

`src/ui/Button.tsx` — replace:
```tsx
"inline-flex items-center justify-center whitespace-nowrap rounded-control font-medium transition-colors duration-150 ease-out-quart",
```
with:
```tsx
"inline-flex max-w-full items-center justify-center rounded-control text-center font-medium transition-colors duration-150 ease-out-quart [&_svg]:shrink-0",
```

`src/dev/DataPage.tsx` — replace:
```tsx
header: "Records", align: "right"
```
with:
```tsx
header: "Records", align: "end"
```

`src/dev/Gallery.tsx` — replace:
```tsx
import { ThemeToggle } from "@/ui/ThemeToggle";
```
with:
```tsx
import { ThemeToggle } from "@/ui/ThemeToggle";
import { BarList } from "@/ui/charts/BarList";
import { ColumnAxis, ColumnChart } from "@/ui/charts/ColumnChart";
import { DivergingBars } from "@/ui/charts/DivergingBars";
```

`src/dev/Gallery.tsx` — replace:
```tsx
              onRowClick={() => undefined}

```
with:
```tsx
              onRowClick={() => undefined}
              rowLabel={(r) => `Open ${r.ref}`}

```

`src/dev/Gallery.tsx` — replace:
```tsx
header: "Planned spend", align: "right"
```
with:
```tsx
header: "Planned spend", align: "end"
```

`src/dev/Gallery.tsx` — replace:
```tsx
Al Barsha, Mirdif and Silicon Oasis have no visit on record inside the promotion window, so AED 36,000 of this line is held.
```
with:
```tsx
Silicon Oasis, Motor City and Al Qusais have no photo and their planned visits were missed, so AED 36,000 of this line is held.
```

`src/dev/Gallery.tsx` — replace:
```tsx
<EvidenceTile storeName="Palmgate Al Barsha" capturedAt="2026-08-12T08:40:00Z" geofence="inside" source="ai"
```
with:
```tsx
<EvidenceTile storeName="Palmgate Al Barsha" capturedAt="2026-08-12T08:40:00Z" geofence="inside" source="ai" illustrative
```

`src/dev/Gallery.tsx` — replace:
```tsx
<EvidenceTile storeName="Palmgate Mirdif" capturedAt="2026-08-13T11:05:00Z" geofence="inside" source="ai"
```
with:
```tsx
<EvidenceTile storeName="Palmgate Mirdif" capturedAt="2026-08-13T11:05:00Z" geofence="inside" source="ai" illustrative
```

`src/dev/Gallery.tsx` — replace:
```tsx
<EvidenceTile storeName="Palmgate Silicon Oasis" capturedAt="2026-08-14T15:20:00Z" geofence="outside" source="pending" overriddenBy="Mariam Saleh"
```
with:
```tsx
<EvidenceTile storeName="Palmgate Deira" capturedAt="2026-08-14T15:20:00Z" geofence="outside" source="rules" illustrative overriddenBy="Mariam Saleh"
```

`src/dev/Gallery.tsx` — replace:
```tsx
        <Section title="Actor chips">
```
with:
```tsx
        <Section title="Charts">
          <div className="grid gap-6 md:grid-cols-3">
            <BarList
              label="Over-claimed by retailer, sample"
              emphasisKey="pg"
              data={[
                { key: "pg", label: "Palmgate Hypermarkets", value: 69_000, display: "AED 69,000" },
                { key: "sq", label: "Souqline Cash & Carry", value: 6_000, display: "AED 6,000" },
                { key: "df", label: "Dunefresh Supermarkets", value: 3_400, display: "AED 3,400" }
              ]}
            />
            <DivergingBars
              label="Return on trade spend by mechanic, sample"
              axis={(v) => `${Math.round(v * 100)}%`}
              positiveLabel="Returns more than it costs"
              negativeLabel="Returns less than it costs"
              data={[
                { key: "display", label: "Display", value: -0.55, display: "−55%" },
                { key: "price", label: "Price-off", value: -0.72, display: "−72%" },
                { key: "bundle", label: "Bundle", value: 0.08, display: "+8%" }
              ]}
            />
            <div>
              <ColumnChart
                label="Leakage caught per month, sample"
                data={["Apr", "May", "Jun", "Jul", "Aug", "Sep"].map((m, i) => ({ key: m, label: m, value: [0, 0, 0, 0, 11_400, 8_200][i], display: ["0", "0", "0", "0", "11.4K", "8.2K"][i] }))}
              />
              <ColumnAxis labels={["Apr", "May", "Jun", "Jul", "Aug", "Sep"]} />
            </div>
          </div>
        </Section>

        <Section title="Actor chips">
```

- [ ] **Step 5: Verify**

Run: `npx vitest run src/ui/charts/geometry.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 453 passed (3 new); typecheck clean.

Run: `npx playwright test`
Expected: 25 passed, zero console errors.

- [ ] **Step 6: Commit**

```bash
git add e2e/gallery.spec.ts src/dev/DataPage.tsx src/dev/Gallery.tsx src/ui/Button.tsx src/ui/ButtonLink.tsx src/ui/DataTable.tsx src/ui/Panel.tsx src/ui/charts/BarList.tsx src/ui/charts/ColumnChart.tsx src/ui/charts/DivergingBars.tsx src/ui/charts/geometry.test.ts src/ui/charts/geometry.ts src/ui/signature/EnvelopeBar.tsx src/ui/signature/EvidenceTile.tsx src/ui/signature/InstrumentRow.tsx src/ui/signature/ShelfIllustration.tsx
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(ui): grid tables, labelled illustrative evidence, phone-safe instruments and buttons, and a tested chart set" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Executive cockpit (Act 1)

Act 1: Hessa's cockpit shows the four deck metrics live from records, the trade spend from planned to recovered, envelope burn by brand owner, leakage per month, return by mechanic, the top exceptions and the overnight agent strip, word for word. Every figure is computed by the 2C engines at render; the agent strip reads stored Agent Run records. The copilot beat ("which retailer over-claimed most?") is answered by a Rules chart that drills to Palmgate's Summer Chill deduction; the copilot itself connects in Phase 10. Return by mechanic is margin-based and may be negative: it sits on a diverging axis with a zero line, headlined in incremental cases per AED 1,000 (D18 F).

**Files:**
- Create: `app/src/screens/shared/returns.logic.ts`, `app/src/screens/shared/returns.logic.test.ts`, `app/src/screens/shared/MechanicReturns.tsx`, `app/src/screens/executive/cockpit.logic.ts`, `app/src/screens/executive/cockpit.logic.test.ts`, `app/src/screens/executive/Cockpit.tsx`, `app/e2e/cockpit.spec.ts`
- Replace in full: `app/src/app/pages.ts`

**Interfaces:**
- Consumes: `useWorldSlice`, `useAsOf`, `useNow`, `Loaded`, `ScreenHeader`, `recordHref`, `overnightWork` (Task 1); `BarList`, `ColumnChart`, `ColumnAxis`, `DivergingBars`, `InstrumentRow` (Task 2); 2C: `caughtBeforePayment`, `claimCycle`, `envelopePosition`, `evidenceCoverage`, `exceptionQueue`, `overClaimsByPartner`, `PILOT_TARGETS`, `previewAmount`, `reviewablePromotionIds`, `reviewedBeforeNext`, `pooledReturns`, `upliftReview`, `CockpitWorld`, `ExceptionItem`, `UpliftWorld`.
- Produces:
  - `src/screens/shared/returns.logic.ts`: `MechanicReturnRow { mechanicId; name; spend; roi; casesPerThousand; promotionIds }`, `mechanicReturns(w, promotionIds)`, `returnsHeadline(rows): string | null`
  - `src/screens/shared/MechanicReturns.tsx`: `MechanicReturns({ rows })`
  - `src/screens/executive/cockpit.logic.ts`: `COCKPIT_KEYS`, `CockpitSlice`, `InstrumentView`, `CockpitView`, `lastMonths(asOf, n)`, `cockpitView(w, asOf)`
  - `PAGES["executive/cockpit"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/shared/returns.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { pooledReturns, reviewablePromotionIds, upliftReview } from "@/domain/engines";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { mechanicReturns, returnsHeadline } from "./returns.logic";

describe("mechanicReturns", () => {
  const w = buildSeedWorld();
  it("pools the uplift engine's returns, best incremental cases per AED 1,000 first, ROI margin-based and allowed below zero", () => {
    const ids = reviewablePromotionIds(w, DEMO_DESIGN_NOW);
    const rows = mechanicReturns(w, ids);
    const pooled = pooledReturns(ids.map((id) => upliftReview(w, id)));
    for (const r of rows) expect(r.casesPerThousand).toBe(pooled.get(r.mechanicId)?.casesPerThousand);
    expect(rows.map((r) => r.casesPerThousand)).toEqual([...rows.map((r) => r.casesPerThousand)].sort((a, b) => b - a));
    expect(rows.some((r) => r.roi < 0)).toBe(true);
  });
  it("headlines Summer Chill on its own: display beat price-off per dirham", () => {
    const rows = mechanicReturns(w, ["PRM-2026-0142"]);
    const review = upliftReview(w, "PRM-2026-0142");
    const per = (m: string) => review.byMechanic.find((x) => x.mechanicId === m)?.casesPerThousand ?? 0;
    expect(rows.map((r) => r.mechanicId)).toEqual(["mech-display", "mech-price-off"]);
    expect(returnsHeadline(rows)).toBe(`Display returned ${per("mech-display").toFixed(1)} incremental cases per AED 1,000; price-off ${per("mech-price-off").toFixed(1)}.`);
    expect(returnsHeadline([])).toBeNull();
  });
});
```

`src/screens/executive/cockpit.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { caughtBeforePayment, claimCycle, evidenceCoverage, exceptionQueue, overClaimsByPartner, pooledReturns, reviewablePromotionIds, reviewedBeforeNext, upliftReview } from "@/domain/engines";
import { formatAed, formatPct } from "@/lib/format";
import { memoryStore } from "@/lib/storage";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { cockpitView, lastMonths } from "./cockpit.logic";

const NOW = DEMO_DESIGN_NOW;

describe("cockpitView", () => {
  const w = buildSeedWorld();
  const v = cockpitView(w, NOW);

  it("shows the four pilot metrics exactly as the 2C engines compute them", () => {
    const [cycle, evidence, caught, reviewed] = v.instruments;
    expect(v.instruments.map((i) => i.key)).toEqual(["cycle", "evidence", "caught", "reviewed"]);
    expect(cycle.value).toBe(`${claimCycle(w).averageDays?.toFixed(1)} days`);
    expect(evidence.value).toBe(formatPct(evidenceCoverage(w).share, 1));
    expect(caught.value).toBe(formatAed(caughtBeforePayment(w).caught, { compact: true }));
    const share = reviewedBeforeNext(w, NOW).share;
    expect(reviewed.value).toBe(share === null ? "Nothing due" : formatPct(share));
  });
  it("tells Act 1's overnight agent story word for word", () => {
    expect(v.overnight.sentence).toBe("Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue");
  });
  it("answers 'which retailer over-claimed most' with Palmgate, drilling to the Summer Chill deduction", () => {
    const engine = overClaimsByPartner(w, { from: toDubaiIso(Date.parse(NOW) - 90 * DAY_MS), to: NOW });
    expect(v.overClaims.map((o) => [o.partnerId, o.amount])).toEqual(engine.filter((e) => e.amount > 0).map((e) => [e.partnerId, e.amount]));
    expect(v.overClaims[0]).toMatchObject({ name: "Palmgate Hypermarkets", topClaimId: "DN-PG-2291" });
  });
  it("ranks exceptions by value at risk: the 36,000 gate hold and the 22,800 duplicate, 58,800 in all", () => {
    expect(v.exceptions.map((x) => [x.claimLineId, x.valueAtRisk])).toEqual([["DN-PG-2291-L4", 36_000], ["DN-PG-2291-L5", 22_800]]);
    expect(v.exceptionValue).toBe(58_800);
    expect(v.exceptionCount).toBe(exceptionQueue(w).length);
  });
  it("puts leakage in the month each dispute was raised, and every mechanic's return from the uplift engine", () => {
    expect(v.leakage.map((m) => m.month)).toEqual(lastMonths(NOW, 6));
    expect(v.leakage.reduce((a, m) => a + m.amount, 0)).toBe(caughtBeforePayment(w).caught);
    const pooled = pooledReturns(reviewablePromotionIds(w, NOW).map((id) => upliftReview(w, id)));
    expect(v.mechanics.map((m) => m.mechanicId).sort()).toEqual([...pooled.keys()].sort());
    for (const m of v.mechanics) expect(m.casesPerThousand).toBe(pooled.get(m.mechanicId)?.casesPerThousand);
  });
  it("walks trade spend from planned to recovered and burns every envelope by brand owner", () => {
    expect(v.spend.map((s) => s.key)).toEqual(["planned", "committed", "claimed", "settled", "recovered"]);
    expect(v.spend[0].amount).toBeGreaterThanOrEqual(v.spend[1].amount);
    expect(v.envelopes.map((e) => e.name)).toEqual(["Halden Beverages", "Orchardline Snacks", "Verdalia Personal Care"]);
    expect(v.envelopes.every((e) => e.rows.length === 2)).toBe(true);
  });
  it("moves as soon as Act 2 raises its disputes: caught before payment grows by 58,800 and the queue clears", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const mariam = { kind: "human" as const, personId: "ps-mariam" };
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: mariam });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by: mariam, dispute: { reason: "missing_evidence", slaDays: 10 } });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
    const after = svc.debugWorld();
    const moved = cockpitView(after, NOW);
    expect(caughtBeforePayment(after).caught - caughtBeforePayment(w).caught).toBe(58_800);
    expect(moved.instruments[2].value).toBe(formatAed(caughtBeforePayment(after).caught, { compact: true }));
    expect(moved.exceptions).toEqual([]);
  });
});

describe("lastMonths", () => {
  it("counts back across a year end", () => {
    expect(lastMonths("2027-02-10T09:00:00+04:00", 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
});
```

`e2e/cockpit.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

const OVERNIGHT = "Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the cockpit shows the pilot metrics, overnight agent work and every panel from records", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/executive/cockpit");
  await expect(page.getByRole("heading", { level: 1, name: "Cockpit" })).toBeVisible();
  for (const title of ["Pilot metrics", "Overnight agent work", "Over-claimed by retailer, last 90 days", "Top exceptions by value at risk", "Trade spend, planned to recovered", "Leakage caught per month", "Envelope burn by brand owner", "Return by mechanic"]) {
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  }
  for (const label of ["Claim validation cycle", "Spend with evidence", "Caught before payment", "Reviewed before next cycle"]) await expect(page.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByText(OVERNIGHT)).toBeVisible();
  await expect(page.getByText(/incremental cases per AED 1,000/)).toBeVisible();
  await expect(page.getByText("DN-PG-2291-L4")).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard: the top over-claim opens the Summer Chill deduction", async ({ page }) => {
  await page.goto("/?as=executive#/executive/cockpit");
  const palmgate = page.getByRole("list", { name: "Over-claimed by retailer, last 90 days" }).getByRole("link", { name: /Palmgate Hypermarkets/ });
  await palmgate.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/executive\/money-trail\/DN-PG-2291$/);
});

for (const width of [1280, 390]) {
  test(`the cockpit fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=executive#/executive/cockpit");
    await expect(page.getByText(OVERNIGHT)).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/executive src/screens/shared/returns.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./cockpit.logic"` and `"./returns.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/shared/returns.logic.ts`:
```ts
// Return by mechanic across reviewed promotions (2C uplift engine): margin-based ROI, which may be negative, and
// incremental cases per AED 1,000, the headline measure for comparing mechanics (D18 ruling F).
import { pooledReturns, upliftReview, type UpliftWorld } from "@/domain/engines";
import type { World } from "@/domain/types";

export interface MechanicReturnRow {
  mechanicId: string;
  name: string;
  spend: number;
  /** (incremental margin − spend) ÷ spend. */
  roi: number;
  casesPerThousand: number;
  promotionIds: string[];
}

export function mechanicReturns(w: UpliftWorld & Pick<World, "mechanics">, promotionIds: readonly string[]): MechanicReturnRow[] {
  const reviews = promotionIds.map((id) => upliftReview(w, id));
  const pooled = pooledReturns(reviews);
  return [...pooled.entries()]
    .map(([mechanicId, p]) => {
      const rows = reviews.flatMap((r) => r.byMechanic.filter((m) => m.mechanicId === mechanicId));
      const spend = rows.reduce((a, m) => a + m.spend, 0);
      const margin = rows.reduce((a, m) => a + m.incrementalMargin, 0);
      return { mechanicId, name: w.mechanics.find((m) => m.id === mechanicId)?.shortName ?? mechanicId, spend, roi: spend > 0 ? (margin - spend) / spend : 0, casesPerThousand: p.casesPerThousand, promotionIds: [...new Set(p.promotionIds)] };
    })
    .filter((m) => m.spend > 0)
    .sort((a, b) => b.casesPerThousand - a.casesPerThousand || a.name.localeCompare(b.name));
}

/** e.g. "Display returned 21.4 incremental cases per AED 1,000; price-off 16.0." */
export function returnsHeadline(rows: readonly MechanicReturnRow[]): string | null {
  const [best, next] = rows;
  if (best === undefined) return null;
  return `${best.name} returned ${best.casesPerThousand.toFixed(1)} incremental cases per AED 1,000${next !== undefined ? `; ${next.name.toLowerCase()} ${next.casesPerThousand.toFixed(1)}` : ""}.`;
}
```

`src/screens/shared/MechanicReturns.tsx`:
```tsx
import { formatPct } from "@/lib/format";
import { BarList } from "@/ui/charts/BarList";
import { DivergingBars } from "@/ui/charts/DivergingBars";
import { EmptyState } from "@/ui/EmptyState";
import { returnsHeadline, type MechanicReturnRow } from "./returns.logic";

const signedPct = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}${formatPct(Math.abs(x), 1)}`;

/** Incremental cases per AED 1,000 as the headline comparison, then the margin return on a diverging axis. */
export function MechanicReturns({ rows }: { rows: MechanicReturnRow[] }) {
  if (rows.length === 0) return <EmptyState title="No reviewed promotions yet" body="Returns by mechanic appear once a promotion has ended and its sell-out can be baselined." />;
  const headline = returnsHeadline(rows);
  return (
    <div className="space-y-4">
      {headline !== null && <p className="text-base font-medium">{headline}</p>}
      <BarList label="Incremental cases per AED 1,000 of spend" emphasisKey={rows[0].mechanicId} data={rows.map((m) => ({ key: m.mechanicId, label: m.name, value: m.casesPerThousand, display: `${m.casesPerThousand.toFixed(1)} cases` }))} />
      <h3 className="pt-1 text-sm font-semibold">Margin return on spend</h3>
      <DivergingBars
        label="Return on trade spend by mechanic"
        axis={(x) => formatPct(x)}
        positiveLabel="Margin return above its cost"
        negativeLabel="Margin return below its cost"
        data={rows.map((m) => ({ key: m.mechanicId, label: m.name, value: m.roi, display: signedPct(m.roi) }))}
      />
      <p className="text-xs text-muted">Return = (incremental margin − spend) ÷ spend, from each promotion's baselined uplift. It is margin-based, so a mechanic can lift volume and still return less than it cost.</p>
    </div>
  );
}
```

`src/screens/executive/cockpit.logic.ts`:
```ts
// The Executive cockpit's view model (Act 1). Every figure is computed by the 2C engines from records at render
// time; nothing here reads a stored metric. Stored agent runs are shown as records.
import {
  caughtBeforePayment, claimCycle, envelopePosition, evidenceCoverage, exceptionQueue, overClaimsByPartner, PILOT_TARGETS, previewAmount, reviewablePromotionIds,
  reviewedBeforeNext, type CockpitWorld, type ExceptionItem
} from "@/domain/engines";
import type { EnvelopeTone, Id, World } from "@/domain/types";
import { formatAed, formatPct } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import type { EnvelopeFigures } from "@/ui/signature/geometry";
import { overnightWork, type OvernightWork } from "../shared/agentActivity.logic";
import { mechanicReturns, type MechanicReturnRow } from "../shared/returns.logic";

export const COCKPIT_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "settlements", "disputes", "scorecards",
  "skus", "categories", "supportEnvelopes", "principals", "retailPartners", "agentRuns"
] as const;
export type CockpitSlice = Pick<World, (typeof COCKPIT_KEYS)[number]>;

export type InstrumentKey = "cycle" | "evidence" | "caught" | "reviewed";
export interface InstrumentView {
  key: InstrumentKey;
  label: string;
  value: string;
  progress: number;
  target?: number;
  tone: "proof" | "attention" | "critical" | "primary";
  note: string;
}

export interface CockpitView {
  instruments: InstrumentView[];
  overnight: OvernightWork;
  overClaims: Array<{ partnerId: Id; name: string; amount: number; topClaimId: Id | null }>;
  exceptions: Array<ExceptionItem & { partnerName: string; description: string }>;
  exceptionCount: number;
  exceptionValue: number;
  spend: Array<{ key: "planned" | "committed" | "claimed" | "settled" | "recovered"; label: string; amount: number }>;
  leakage: Array<{ month: string; label: string; amount: number }>;
  envelopes: Array<{ principalId: Id; name: string; rows: Array<{ envelopeId: Id; name: string; figures: EnvelopeFigures; utilisation: number; tone: EnvelopeTone }> }>;
  mechanics: MechanicReturnRow[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** The last `n` Dubai calendar months up to asOf, oldest first, as "YYYY-MM". */
export function lastMonths(asOf: string, n: number): string[] {
  let y = Number(asOf.slice(0, 4));
  let m = Number(asOf.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

function instruments(w: CockpitWorld, asOf: string, queueValue: number): InstrumentView[] {
  const cycle = claimCycle(w);
  const coverage = evidenceCoverage(w);
  const caught = caughtBeforePayment(w);
  const reviewed = reviewedBeforeNext(w, asOf);
  const threshold = w.policies[0]?.evidenceCoverageThreshold ?? 0.9;
  const days = cycle.averageDays;
  const scale = PILOT_TARGETS.claimCycleDays * 2;
  const inTime = reviewed.due.filter((d) => d.inTime).length;
  const caughtBase = caught.caught + queueValue;
  return [
    {
      key: "cycle",
      label: "Claim validation cycle",
      value: days === null ? "No decided claims" : `${days.toFixed(1)} days`,
      progress: days === null ? 0 : Math.min(1, days / scale),
      target: PILOT_TARGETS.claimCycleDays / scale,
      tone: days !== null && days <= PILOT_TARGETS.claimCycleDays ? "proof" : "attention",
      note: `Target ${PILOT_TARGETS.claimCycleDays} days · ${cycle.claims.length} claims decided`
    },
    {
      key: "evidence",
      label: "Spend with evidence",
      value: formatPct(coverage.share, 1),
      progress: coverage.share,
      target: PILOT_TARGETS.evidenceCoverage,
      tone: coverage.share >= PILOT_TARGETS.evidenceCoverage ? "proof" : coverage.share >= threshold ? "attention" : "critical",
      note: `${formatAed(coverage.held, { compact: true })} held by the evidence gate`
    },
    {
      key: "caught",
      label: "Caught before payment",
      value: formatAed(caught.caught, { compact: true }),
      progress: caughtBase > 0 ? caught.caught / caughtBase : 1,
      tone: "primary",
      note: `${formatAed(caught.recovered, { compact: true })} recovered · ${formatAed(queueValue, { compact: true })} still at risk`
    },
    {
      key: "reviewed",
      label: "Reviewed before next cycle",
      value: reviewed.share === null ? "Nothing due" : formatPct(reviewed.share),
      progress: reviewed.share ?? 0,
      target: PILOT_TARGETS.reviewedBeforeNext,
      tone: reviewed.share !== null && reviewed.share >= PILOT_TARGETS.reviewedBeforeNext ? "proof" : "attention",
      note: `${inTime} of ${reviewed.due.length} in time · target ${formatPct(PILOT_TARGETS.reviewedBeforeNext)}`
    }
  ];
}

export function cockpitView(w: CockpitSlice, asOf: string): CockpitView {
  const queue = exceptionQueue(w);
  const queueValue = sum(queue.map((x) => x.valueAtRisk));
  const partnerName = (id: Id) => w.retailPartners.find((p) => p.id === id)?.name ?? id;

  // Over-claims: the 2C engine per partner, over a rolling 90 days so the answer holds on any demo date.
  const from = toDubaiIso(Date.parse(asOf) - 90 * DAY_MS);
  const atRisk = new Map(queue.map((x) => [x.claimLineId, x.valueAtRisk]));
  const claimOver = (claimId: Id) => sum(w.claimLines.filter((l) => l.claimId === claimId).map((l) => l.disputedAmount + l.recoveredAmount + l.writtenOffAmount + (atRisk.get(l.id) ?? 0)));
  const overClaims = overClaimsByPartner(w, { from, to: asOf })
    .filter((x) => x.amount > 0)
    .map((x) => {
      const top = w.claims.filter((c) => c.partnerId === x.partnerId && c.status !== "void" && c.receivedAt >= from && c.receivedAt <= asOf).map((c) => ({ id: c.id, amount: claimOver(c.id) })).sort((a, b) => b.amount - a.amount)[0];
      return { partnerId: x.partnerId, name: partnerName(x.partnerId), amount: x.amount, topClaimId: top !== undefined && top.amount > 0 ? top.id : null };
    });

  const exceptions = queue.slice(0, 5).map((x) => ({ ...x, partnerName: partnerName(x.partnerId), description: w.claimLines.find((l) => l.id === x.claimLineId)?.description ?? x.claimLineId }));

  // Trade spend from planned to recovered: envelope positions over every envelope, plus drafts and recoveries.
  const positions = w.supportEnvelopes.map((env) => envelopePosition(env, w));
  const drafts = sum(w.promotions.map(previewAmount));
  const caught = caughtBeforePayment(w);
  const spend: CockpitView["spend"] = [
    { key: "planned", label: "Planned, drafts included", amount: sum(positions.map((p) => p.committed)) + drafts },
    { key: "committed", label: "Committed", amount: sum(positions.map((p) => p.committed)) },
    { key: "claimed", label: "Claimed by retailers", amount: sum(positions.map((p) => p.claimed)) },
    { key: "settled", label: "Settled", amount: sum(positions.map((p) => p.settled)) },
    { key: "recovered", label: "Recovered before payment", amount: caught.recovered }
  ];

  // Leakage caught per month: value stopped by line disputes, by the month each was raised.
  const leakage = lastMonths(asOf, 6).map((month) => ({
    month,
    label: MONTHS[Number(month.slice(5, 7)) - 1],
    amount: sum(w.disputes.filter((d) => d.claimLineId !== null && d.raisedAt.slice(0, 7) === month).map((d) => d.amount))
  }));

  const envelopes = w.principals.map((pr) => ({
    principalId: pr.id,
    name: pr.name,
    rows: w.supportEnvelopes
      .filter((e) => e.principalId === pr.id)
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
      .map((e) => {
        const pos = positions[w.supportEnvelopes.indexOf(e)];
        return { envelopeId: e.id, name: e.name, figures: { cap: pos.cap, committed: pos.committed, claimed: pos.claimed, settled: pos.settled }, utilisation: pos.utilisation, tone: pos.tone };
      })
  }));

  // Return by mechanic across every reviewed promotion (uplift engine), headlined in incremental cases per AED 1,000.
  const mechanics = mechanicReturns(w, reviewablePromotionIds(w, asOf));

  return { instruments: instruments(w, asOf, queueValue), overnight: overnightWork(w, asOf), overClaims, exceptions, exceptionCount: queue.length, exceptionValue: queueValue, spend, leakage, envelopes, mechanics };
}
```

`src/screens/executive/Cockpit.tsx`:
```tsx
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDateTime, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { BarList } from "@/ui/charts/BarList";
import { ColumnAxis, ColumnChart } from "@/ui/charts/ColumnChart";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { InstrumentRow } from "@/ui/signature/InstrumentRow";
import { Loaded } from "../shared/Loaded";
import { MechanicReturns } from "../shared/MechanicReturns";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { COCKPIT_KEYS, cockpitView, type CockpitView } from "./cockpit.logic";

/** The Executive opens claims from Money trail (read-only reconcile view). */
const claimLink = (id: string): string => recordHref("executive", "claim", id) ?? pagePath("executive", "money-trail");

function Instruments({ v }: { v: CockpitView }) {
  return (
    <div>
      {v.instruments.map((i) => (
        <InstrumentRow key={i.key} label={i.label} value={i.value} progress={i.progress} target={i.target} tone={i.tone} note={i.note} />
      ))}
    </div>
  );
}

function Overnight({ v }: { v: CockpitView }) {
  const now = useNow();
  const o = v.overnight;
  const shown = o.runs.slice(0, 5);
  return (
    <div className="space-y-3">
      <p className="text-base font-medium">{o.sentence}</p>
      <ol className="divide-y divide-border rounded-panel border border-border" aria-label="Agent runs since 18:00 yesterday">
        {shown.map((r) => (
          <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <AgentChip name={AGENTS[r.agent].name} kind={AGENTS[r.agent].tag === "Rules" ? "rules" : "ai+rules"} />
              <span className="shrink-0 text-xs text-muted tabular-nums">{relativeTime(r.at, now)}</span>
            </div>
            <p className="text-ink">
              {r.note}
              {r.confidence !== null && <span className="text-muted"> · confidence {formatPct(r.confidence)} at the time of the run</span>}
            </p>
          </li>
        ))}
      </ol>
      {o.runs.length > shown.length && <p className="text-xs text-muted">{o.runs.length - shown.length} more runs since 18:00 yesterday. Each is an Agent Run record with its reason and policy; the Settler's settlements can be reversed from the claim.</p>}
    </div>
  );
}

function Exceptions({ v }: { v: CockpitView }) {
  if (v.exceptions.length === 0) {
    return <EmptyState icon={<CircleCheck />} title="No exceptions" body={`The agents cleared ${v.overnight.settledLines} lines overnight. Nothing is waiting on a decision.`} />;
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">
        {v.exceptionCount} lines awaiting a decision, <span className="font-medium tabular-nums text-ink">{formatAed(v.exceptionValue)}</span> at risk. Confidence is computed now from the plan, the evidence and the ERP.
      </p>
      <ul className="divide-y divide-border rounded-panel border border-border">
        {v.exceptions.map((x) => (
          <li key={x.claimLineId}>
            <Link to={claimLink(x.claimId)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2 hover:bg-surface">
              <span className="min-w-0">
                <span className="block truncate font-medium">{x.description}</span>
                <span className="block truncate text-xs text-muted">
                  <span className="font-mono">{x.claimLineId}</span> · {x.partnerName} · {x.reasons[0]}
                </span>
              </span>
              <span className="text-end">
                <span className="block font-medium tabular-nums">{formatAed(x.valueAtRisk)}</span>
                <span className="block text-xs text-muted tabular-nums">confidence {formatPct(x.confidence)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Envelopes({ v }: { v: CockpitView }) {
  return (
    <div className="space-y-5">
      {v.envelopes.map((p) => (
        <section key={p.principalId} aria-label={p.name} className="space-y-3">
          <h3 className="text-sm font-semibold">{p.name}</h3>
          {p.rows.map((r) => (
            <EnvelopeBar key={r.envelopeId} label={r.name} figures={r.figures} />
          ))}
        </section>
      ))}
    </div>
  );
}

export default function Cockpit() {
  const slice = useWorldSlice(COCKPIT_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : cockpitView(slice.data, asOf)), [slice.data, asOf]);
  const state = { ...slice, data: view };
  const panelSkeleton = <Skeleton className="h-48 w-full" />;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Is trade spend under control and proven?"
        meta={`Computed from the records as of ${formatDateTime(asOf)}, Dubai time`}
        chips={
          <>
            <StatusChip>Demo data</StatusChip>
            <RulesChip label="Figures computed by rules" />
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Pilot metrics">
            <Loaded slice={state} label="Pilot metrics" skeleton={panelSkeleton}>
              {(v) => <Instruments v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Top exceptions by value at risk">
            <Loaded slice={state} label="Top exceptions" skeleton={panelSkeleton}>
              {(v) => <Exceptions v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Trade spend, planned to recovered">
            <Loaded slice={state} label="Trade spend" skeleton={panelSkeleton}>
              {(v) => <BarList label="Trade spend, planned to recovered" data={v.spend.map((s) => ({ key: s.key, label: s.label, value: s.amount, display: formatAed(s.amount, { compact: true }) }))} />}
            </Loaded>
          </Panel>
          <Panel title="Envelope burn by brand owner">
            <Loaded slice={state} label="Envelope burn" skeleton={panelSkeleton}>
              {(v) => <Envelopes v={v} />}
            </Loaded>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="Overnight agent work">
            <Loaded slice={state} label="Overnight agent work" skeleton={panelSkeleton}>
              {(v) => <Overnight v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Over-claimed by retailer, last 90 days">
            <Loaded slice={state} label="Over-claims by retailer" skeleton={panelSkeleton}>
              {(v) =>
                v.overClaims.length === 0 ? (
                  <EmptyState title="No over-claims in the last 90 days" body="Disputed, recovered and written-off amounts appear here, with value still at risk." />
                ) : (
                  <div className="space-y-3">
                    <BarList
                      label="Over-claimed by retailer, last 90 days"
                      emphasisKey={v.overClaims[0].partnerId}
                      data={v.overClaims.map((o) => ({ key: o.partnerId, label: o.name, value: o.amount, display: formatAed(o.amount), note: o.topClaimId !== null ? `Largest: ${o.topClaimId}` : undefined, to: o.topClaimId !== null ? claimLink(o.topClaimId) : undefined }))}
                    />
                    <p className="text-xs text-muted">Disputed, recovered and written off, plus value at risk on lines awaiting a decision. The copilot answers questions like this from the same records once it connects in Phase 10.</p>
                  </div>
                )
              }
            </Loaded>
          </Panel>
          <Panel title="Leakage caught per month">
            <Loaded slice={state} label="Leakage caught per month" skeleton={panelSkeleton}>
              {(v) => (
                <div>
                  <ColumnChart label="Value stopped by disputes, by month raised" data={v.leakage.map((m) => ({ key: m.month, label: m.label, value: m.amount, display: formatAed(m.amount, { compact: true }) }))} />
                  <ColumnAxis labels={v.leakage.map((m) => m.label)} />
                  <p className="mt-2 text-xs text-muted">Value stopped by line disputes, by the month each was raised.</p>
                </div>
              )}
            </Loaded>
          </Panel>
          <Panel title="Return by mechanic">
            <Loaded slice={state} label="Return by mechanic" skeleton={panelSkeleton}>
              {(v) => <MechanicReturns rows={v.mechanics} />}
            </Loaded>
          </Panel>
        </div>
      </div>
    </div>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit"))
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/executive src/screens/shared/returns.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 463 passed (10 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/cockpit.spec.ts`
Expected: 4 passed.

Run: `npx playwright test`
Expected: 29 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/cockpit.spec.ts src/app/pages.ts src/screens/executive/Cockpit.tsx src/screens/executive/cockpit.logic.test.ts src/screens/executive/cockpit.logic.ts src/screens/shared/MechanicReturns.tsx src/screens/shared/returns.logic.test.ts src/screens/shared/returns.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): executive cockpit with engine-computed pilot metrics, the overnight agent strip and returns by mechanic" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Claims desk

The Claims Analyst lands on one question: what's the highest-value exception? The desk ranks the 2C exception queue by value at risk (computed now), shows the desk's figures from records in a stat strip (not big-number cards), the open disputes by reply due, and the agents' overnight claims work as stored records. The Exception Queue Worker's stored confidence is labelled "at the time of the run" beside the live match confidence, and it is taken from the line's latest match, as 2B's summary counts exceptions. The 2B placeholder e2e moves to a role that is still a placeholder.

**Files:**
- Create: `app/src/screens/claims/desk.logic.ts`, `app/src/screens/claims/desk.logic.test.ts`, `app/src/screens/claims/Desk.tsx`, `app/e2e/desk.spec.ts`
- Replace in full: `app/src/app/pages.ts`
- Modify: `app/e2e/data.spec.ts`

**Interfaces:**
- Consumes: Task 1 kit (`useWorldSlice`, `useAsOf`, `useNow`, `Loaded`, `ScreenHeader`, `StatStrip`, `recordHref`, `slaClock`, `DISPUTE_STATUS_LABEL`, `overnightWork`); `ButtonLink`, `DataTable` (Task 2); 2C `claimCycle`, `exceptionQueue`, `ExceptionItem`; `confidenceTone` (2A geometry); `AgentChip` (2A).
- Produces:
  - `src/screens/claims/desk.logic.ts`: `DESK_KEYS`, `DeskSlice`, `OPEN_DISPUTE`, `SLA_WARNING_MS`, `undecidedAmount(line)`, `DeskException`, `DeskView`, `deskView(w, asOf)`
  - `PAGES["claims/desk"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/claims/desk.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { claimCycle, exceptionQueue } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { deskView } from "./desk.logic";

describe("deskView", () => {
  const w = buildSeedWorld();
  const v = deskView(w, DEMO_DESIGN_NOW);

  it("ranks the exception queue by value at risk, straight from the engine", () => {
    expect(v.exceptions.map((x) => [x.claimLineId, x.valueAtRisk, x.confidence])).toEqual(exceptionQueue(w).map((x) => [x.claimLineId, x.valueAtRisk, x.confidence]));
    expect(v.exceptions.map((x) => x.valueAtRisk)).toEqual([36_000, 22_800]);
    expect(v.valueAtRisk).toBe(58_800);
  });
  it("keeps the Exception Queue Worker's escalation as a stored record on each line", () => {
    expect(v.exceptions.map((x) => x.escalation?.id)).toEqual(["AR-EXC-DN-PG-2291-L4", "AR-EXC-DN-PG-2291-L5"]);
    expect(v.exceptions[1].escalation?.outcome).toBe("escalated");
  });
  it("adds up the desk's figures from records", () => {
    expect(v.openClaimValue).toBe(36_000 + 132_000 + 22_800);
    expect(v.cycleDays).toBe(claimCycle(w).averageDays);
    const settled = w.settlements.filter((s) => s.status !== "reversed");
    expect(v.straightThrough).toBeCloseTo(settled.filter((s) => s.approvedBy.kind === "agent").reduce((a, s) => a + s.amount, 0) / settled.reduce((a, s) => a + s.amount, 0), 10);
    expect([v.openDisputes, v.slaPast]).toEqual([3, 1]);
    expect(v.disputesBySla.map((d) => [d.dispute.id, d.clock.tone])).toEqual([["DSP-2026-027", "critical"], ["DSP-2026-029", "neutral"], ["DSP-2026-030", "neutral"]]);
  });
  it("shows an all-clear once the analyst has decided both exceptions", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const by = { kind: "human" as const, personId: "ps-mariam" };
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by, dispute: { reason: "missing_evidence", slaDays: 10 } });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by, dispute: { reason: "duplicate", slaDays: 10 } });
    const after = deskView(svc.debugWorld(), DEMO_DESIGN_NOW);
    expect([after.exceptions, after.openClaimValue, after.openDisputes]).toEqual([[], 0, 5]);
    expect(after.openDisputedValue - v.openDisputedValue).toBe(58_800);
  });
});
```

`e2e/desk.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the Claims desk ranks the exception queue by value at risk with the desk's figures", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/desk");
  await expect(page.getByRole("heading", { level: 2, name: "What's the highest-value exception?" })).toBeVisible();
  await expect(page.getByText("2 lines awaiting a decision · AED 58,800 at risk")).toBeVisible();
  const queue = page.getByRole("grid", { name: "Exception queue, ranked by value at risk" });
  await expect(queue.getByRole("row", { name: /^Open DN-PG-2291-L4, AED 36,000 at risk/ })).toBeVisible();
  await expect(queue.getByRole("row", { name: /^Open DN-PG-2291-L5, AED 22,800 at risk/ })).toBeVisible();
  for (const label of ["Open claim value", "Average validation cycle", "Straight-through rate", "Open disputed value", "SLAs at risk"]) await expect(page.getByRole("definition").or(page.getByRole("term")).filter({ hasText: label }).first()).toBeVisible();
  await expect(page.getByText(/at the time of the run/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard: the top exception opens with Enter, and Open exception goes to the same claim", async ({ page }) => {
  await page.goto("/?as=claims#/claims/desk");
  await page.getByRole("row", { name: /^Open DN-PG-2291-L4/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("row", { name: /^Open DN-PG-2291-L5/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  await page.goBack();
  await page.getByRole("link", { name: "Open exception" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
});

for (const width of [1280, 390]) {
  test(`the Claims desk fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/desk");
    await expect(page.getByText("2 lines awaiting a decision · AED 58,800 at risk")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

`e2e/data.spec.ts` — replace:
```ts
test("the Claims Analyst's placeholder shows live counts from the services seam", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/");
```
with:
```ts
test("a placeholder landing shows live counts from the services seam", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/");
```

`e2e/data.spec.ts` — replace:
```ts
  await expect(live.locator("div").filter({ hasText: "Exceptions" }).getByRole("definition")).toHaveText("2");
```
with:
```ts
  await expect(live.locator("div").filter({ hasText: "Awaiting the funds step" }).getByRole("definition")).toHaveText("2");
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/claims/desk.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./desk.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/claims/desk.logic.ts`:
```ts
// The Claims desk's view model: the exception queue ranked by value at risk (2C engine, computed now), the desk's
// figures from records, and the stored agent decisions shown as records "at the time of the run".
import { claimCycle, exceptionQueue, type ExceptionItem } from "@/domain/engines";
import { type AgentRun, type ClaimLine, type Dispute, type MatchResult, type World } from "@/domain/types";
import { DAY_MS } from "@/lib/time";
import { overnightWork, type OvernightWork } from "../shared/agentActivity.logic";
import { slaClock, type SlaClock } from "../shared/sla";

export const DESK_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "settlements", "disputes",
  "scorecards", "matchResults", "agentRuns", "retailPartners", "principals"
] as const;
export type DeskSlice = Pick<World, (typeof DESK_KEYS)[number]>;

export const OPEN_DISPUTE: ReadonlySet<string> = new Set(["raised", "with_retailer", "responded"]);
/** A dispute's SLA is "at risk" from this long before it falls due. */
export const SLA_WARNING_MS = 2 * DAY_MS;

export const undecidedAmount = (l: ClaimLine) => l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;

export interface DeskException extends ExceptionItem {
  partnerName: string;
  description: string;
  /** The Exception Queue Worker's stored run on this line, if it escalated it. */
  escalation: AgentRun | null;
}

export interface DeskView {
  exceptions: DeskException[];
  valueAtRisk: number;
  openClaimValue: number;
  openClaims: number;
  cycleDays: number | null;
  /** Share of settled value the Straight-Through Settler settled (stored settlements). */
  straightThrough: number | null;
  openDisputedValue: number;
  openDisputes: number;
  slaAtRisk: number;
  slaPast: number;
  /** Open disputes, the soonest reply due first. */
  disputesBySla: Array<{ dispute: Dispute; party: string; clock: SlaClock }>;
  overnight: OvernightWork;
}

export function deskView(w: DeskSlice, asOf: string): DeskView {
  const queue = exceptionQueue(w);
  const partner = (id: string) => w.retailPartners.find((p) => p.id === id)?.name ?? id;
  const exceptions = queue.map((x) => {
    // The line's latest match decides, as in the 2B summary counts: a later re-match replaces an old escalation.
    const latest = w.matchResults.filter((m) => m.claimLineId === x.claimLineId).reduce<MatchResult | null>((a, m) => (a === null || m.matchedAt >= a.matchedAt ? m : a), null);
    const run = latest?.agentDecision === "escalated" ? latest.agentRunId : null;
    return { ...x, partnerName: partner(x.partnerId), description: w.claimLines.find((l) => l.id === x.claimLineId)?.description ?? x.claimLineId, escalation: w.agentRuns.find((r) => r.id === run) ?? null };
  });
  const live = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const openLines = w.claimLines.filter((l) => live.has(l.claimId) && undecidedAmount(l) > 0);
  const settled = w.settlements.filter((s) => s.status !== "reversed");
  const settledTotal = settled.reduce((a, s) => a + s.amount, 0);
  const byAgent = settled.filter((s) => s.approvedBy.kind === "agent").reduce((a, s) => a + s.amount, 0);
  const open = w.disputes.filter((d) => OPEN_DISPUTE.has(d.status));
  const now = Date.parse(asOf);
  return {
    exceptions,
    valueAtRisk: queue.reduce((a, x) => a + x.valueAtRisk, 0),
    openClaimValue: openLines.reduce((a, l) => a + undecidedAmount(l), 0),
    openClaims: new Set(openLines.map((l) => l.claimId)).size,
    cycleDays: claimCycle(w).averageDays,
    straightThrough: settledTotal > 0 ? byAgent / settledTotal : null,
    openDisputedValue: open.reduce((a, d) => a + d.amount, 0),
    openDisputes: open.length,
    slaAtRisk: open.filter((d) => Date.parse(d.slaDueAt) - now <= SLA_WARNING_MS).length,
    slaPast: open.filter((d) => Date.parse(d.slaDueAt) < now).length,
    disputesBySla: [...open]
      .sort((a, b) => a.slaDueAt.localeCompare(b.slaDueAt))
      .map((d) => ({ dispute: d, party: d.partnerId !== null ? partner(d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner"), clock: slaClock(d.slaDueAt, asOf) })),
    overnight: overnightWork(w, asOf)
  };
}
```

`src/screens/claims/Desk.tsx`:
```tsx
import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CircleCheck } from "lucide-react";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { ButtonLink } from "@/ui/ButtonLink";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { confidenceTone } from "@/ui/signature/geometry";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { DISPUTE_STATUS_LABEL } from "../shared/labels";
import { DESK_KEYS, deskView, type DeskException, type DeskView } from "./desk.logic";

const claimTo = (claimId: string) => recordHref("claims", "claim", claimId) ?? pagePath("claims", "inbox");

function Queue({ v }: { v: DeskView }) {
  const navigate = useNavigate();
  if (v.exceptions.length === 0) {
    return (
      <div className="p-4">
        <EmptyState icon={<CircleCheck />} title="No exceptions" body={`The agents cleared ${v.overnight.settledLines} lines overnight. Every line is decided, disputed or settled.`} />
      </div>
    );
  }
  return (
    <DataTable<DeskException>
      caption="Exception queue, ranked by value at risk"
      rows={v.exceptions}
      rowKey={(x) => x.claimLineId}
      onRowClick={(x) => navigate(claimTo(x.claimId))}
      rowLabel={(x) => `Open ${x.claimLineId}, ${formatAed(x.valueAtRisk)} at risk`}
      columns={[
        { key: "line", header: "Line", width: "10rem", cell: (x) => <span className="font-mono text-xs">{x.claimLineId}</span> },
        {
          key: "why",
          header: "Why it is here",
          cell: (x) => (
            <span className="block py-1.5">
              <span className="block font-medium">{x.description}</span>
              <span className="block text-sm text-muted">{x.reasons[0]}</span>
              {x.escalation !== null && (
                <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <AgentChip name={AGENTS[x.escalation.agent].name} kind={AGENTS[x.escalation.agent].tag === "Rules" ? "rules" : "ai+rules"} />
                  {x.escalation.note}
                  {x.escalation.confidence !== null && ` · agent confidence ${formatPct(x.escalation.confidence)} at the time of the run`}
                </span>
              )}
            </span>
          )
        },
        { key: "partner", header: "Retailer", hideOnMobile: true, cell: (x) => x.partnerName },
        { key: "confidence", header: "Match confidence", align: "end", hideOnMobile: true, cell: (x) => <StatusChip tone={confidenceTone(x.confidence)}>{formatPct(x.confidence)}</StatusChip> },
        { key: "risk", header: "Value at risk", align: "end", cell: (x) => <span className="whitespace-nowrap font-medium">{formatAed(x.valueAtRisk)}</span> }
      ]}
    />
  );
}

function AgentWork({ v }: { v: DeskView }) {
  const now = useNow();
  const runs = v.overnight.runs.filter((r) => r.agent === "straight_through_settler" || r.agent === "exception_worker" || r.agent === "claim_intake");
  return (
    <div className="space-y-3">
      <p className="font-medium">{v.overnight.sentence}</p>
      <ol aria-label="Claims agent runs since 18:00 yesterday" className="divide-y divide-border rounded-panel border border-border">
        {runs.slice(0, 6).map((r) => {
          const touched = r.recordsTouched.find((t) => t.kind === "claim" || t.kind === "claimLine");
          const claimId = touched === undefined ? null : touched.kind === "claim" ? touched.id : touched.id.replace(/-L\d+$/, "");
          return (
            <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <AgentChip name={AGENTS[r.agent].name} kind={AGENTS[r.agent].tag === "Rules" ? "rules" : "ai+rules"} />
                <span className="shrink-0 text-xs text-muted tabular-nums">{relativeTime(r.at, now)}</span>
              </div>
              <p>
                {r.note}
                {claimId !== null && (
                  <>
                    {" · "}
                    <Link to={claimTo(claimId)} className="whitespace-nowrap font-mono text-xs text-primary hover:underline">
                      {claimId}
                    </Link>
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ol>
      {runs.length > 6 && <p className="text-xs text-muted">{runs.length - 6} more claims runs since 18:00 yesterday.</p>}
    </div>
  );
}

function DisputesBySla({ v }: { v: DeskView }) {
  if (v.disputesBySla.length === 0) return <EmptyState title="No open disputes" body="Disputes you raise from a claim appear here with their reply clock." />;
  return (
    <ul className="divide-y divide-border">
      {v.disputesBySla.map(({ dispute: d, party, clock }) => (
        <li key={d.id}>
          <Link to={recordHref("claims", "dispute", d.id) ?? pagePath("claims", "disputes")} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 hover:bg-surface">
            <span className="min-w-0">
              <span className="block truncate font-medium">
                <span className="font-mono text-xs">{d.id}</span> · {party}
              </span>
              <span className="block truncate text-sm text-muted">{DISPUTE_STATUS_LABEL[d.status]}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(d.amount)}</span>
              <StatusChip tone={clock.tone}>{clock.label}</StatusChip>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Desk() {
  const slice = useWorldSlice(DESK_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : deskView(slice.data, asOf)), [slice.data, asOf]);
  const state = { ...slice, data: view };
  const top = view?.exceptions[0];
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="What's the highest-value exception?"
        meta={view === undefined ? "Ranking the exception queue" : view.exceptions.length === 0 ? "Nothing is waiting on a decision" : `${view.exceptions.length} lines awaiting a decision · ${formatAed(view.valueAtRisk)} at risk`}
        actions={top !== undefined ? <ButtonLink to={claimTo(top.claimId)} variant="primary" icon={<ArrowRight />}>Open exception</ButtonLink> : undefined}
      />
      <Loaded slice={state} label="Desk figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Desk figures"
            stats={[
              { label: "Open claim value", value: formatAed(v.openClaimValue), note: `${v.openClaims} ${v.openClaims === 1 ? "claim" : "claims"} awaiting a decision`, to: pagePath("claims", "inbox") },
              { label: "Average validation cycle", value: v.cycleDays === null ? "None decided" : `${v.cycleDays.toFixed(1)} days`, note: "Receipt to last line decision", to: pagePath("claims", "inbox") },
              { label: "Straight-through rate", value: v.straightThrough === null ? "Nothing settled" : formatPct(v.straightThrough), note: "Of settled value, by the Settler", to: pagePath("claims", "settlements") },
              { label: "Open disputed value", value: formatAed(v.openDisputedValue), note: `${v.openDisputes} open disputes`, to: pagePath("claims", "disputes") },
              { label: "SLAs at risk", value: String(v.slaAtRisk), note: `${v.slaPast} past due`, to: pagePath("claims", "disputes") }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <Panel title="Exception queue, ranked by value at risk" className="xl:col-span-8" bodyClassName="p-0">
          <Loaded slice={state} label="Exception queue" skeleton={<Skeleton className="m-4 h-40" />}>
            {(v) => <Queue v={v} />}
          </Loaded>
        </Panel>
        <Panel title="Open disputes by reply due" className="xl:col-span-8 xl:row-start-2" bodyClassName="p-0">
          <Loaded slice={state} label="Open disputes" skeleton={<Skeleton className="m-4 h-32" />}>
            {(v) => <DisputesBySla v={v} />}
          </Loaded>
        </Panel>
        <Panel title="Agent work since 18:00 yesterday" className="xl:col-span-4 xl:row-span-2 xl:row-start-1">
          <Loaded slice={state} label="Agent work" skeleton={<Skeleton className="h-40 w-full" />}>
            {(v) => <AgentWork v={v} />}
          </Loaded>
        </Panel>
      </div>
    </div>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk"))
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/claims/desk.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 467 passed (4 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/desk.spec.ts`
Expected: 4 passed.

Run: `npx playwright test`
Expected: 33 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/data.spec.ts e2e/desk.spec.ts src/app/pages.ts src/screens/claims/Desk.tsx src/screens/claims/desk.logic.test.ts src/screens/claims/desk.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): claims desk ranked by value at risk, with open disputes by reply due and the agents' overnight work" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Claims inbox

Every document the Claim Intake agent read, newest first: retailer, format and language, the simulated inbox it came through (labelled), the reader's confidence at intake (a stored AI figure, in the AI chip), the promotion, the amount and what is still undecided. A row opens the claim record.

**Files:**
- Create: `app/src/screens/claims/inbox.logic.ts`, `app/src/screens/claims/inbox.logic.test.ts`, `app/src/screens/claims/Inbox.tsx`, `app/e2e/inbox.spec.ts`
- Replace in full: `app/src/app/pages.ts`

**Interfaces:**
- Consumes: Task 1 kit; `DataTable` (Task 2); `undecidedAmount` (Task 4).
- Produces:
  - `src/screens/claims/inbox.logic.ts`: `INBOX_KEYS`, `InboxSlice`, `InboxFilter`, `InboxRow`, `inboxRows(w, filter)`
  - `PAGES["claims/inbox"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/claims/inbox.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { inboxRows } from "./inbox.logic";

describe("inboxRows", () => {
  const w = buildSeedWorld();
  it("lists every document newest first, with the Claim Intake run that read it", () => {
    const all = inboxRows(w, "all");
    expect(all).toHaveLength(w.claims.length);
    expect(all[0].claim.id).toBe("DF-CLM-0615");
    expect(all.every((r, i) => i === 0 || all[i - 1].claim.receivedAt >= r.claim.receivedAt)).toBe(true);
    expect(all.find((r) => r.claim.id === "DN-PG-2291")).toMatchObject({ partnerName: "Palmgate Hypermarkets", promotionName: "Summer Chill", lines: 5, undecided: 190_800, intakeRun: { id: "AR-INT-DN-PG-2291" } });
  });
  it("narrows to the documents still open", () => {
    const open = inboxRows(w, "open");
    expect(open.map((r) => r.claim.id)).toEqual(w.claims.filter((c) => c.status === "open").sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).map((c) => c.id));
    expect(open.every((r) => r.claim.status === "open")).toBe(true);
  });
});
```

`e2e/inbox.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the inbox lists what Claim Intake read, with the reader labelled as AI and simulated inboxes labelled", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox");
  await expect(page.getByRole("heading", { level: 2, name: "Documents read by Claim Intake" })).toBeVisible();
  const grid = page.getByRole("grid", { name: "Documents read by Claim Intake" });
  const dn = grid.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" });
  await expect(dn).toContainText("AED 468,200");
  await expect(dn).toContainText("Read by AI · 94% at intake");
  await expect(dn.getByText("Simulated")).toBeVisible();
  await page.getByRole("button", { name: "All documents" }).click();
  await expect(page.getByRole("button", { name: "All documents" })).toHaveAttribute("aria-pressed", "true");
  await expect(grid.getByRole("row", { name: /^Open DF-CLM-0588/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard: Enter on a document opens its claim record", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox");
  await page.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
});

for (const width of [1280, 390]) {
  test(`the inbox fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox");
    await expect(page.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/claims/inbox.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./inbox.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/claims/inbox.logic.ts`:
```ts
// The Claims inbox: every document the Claim Intake agent read, newest first. Read confidence is the reader's
// stored figure at intake (a record); what is still undecided is computed from the lines now.
import type { AgentRun, Claim, World } from "@/domain/types";
import { undecidedAmount } from "./desk.logic";

export const INBOX_KEYS = ["claims", "claimLines", "retailPartners", "promotions", "agentRuns"] as const;
export type InboxSlice = Pick<World, (typeof INBOX_KEYS)[number]>;
export type InboxFilter = "open" | "all";

export interface InboxRow {
  claim: Claim;
  partnerName: string;
  promotionName: string | null;
  lines: number;
  undecided: number;
  intakeRun: AgentRun | null;
}

export function inboxRows(w: InboxSlice, filter: InboxFilter): InboxRow[] {
  return w.claims
    .filter((c) => filter === "all" || c.status === "open")
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id))
    .map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      return {
        claim: c,
        partnerName: w.retailPartners.find((p) => p.id === c.partnerId)?.name ?? c.partnerId,
        promotionName: w.promotions.find((p) => p.id === c.promotionId)?.name ?? null,
        lines: lines.length,
        undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0),
        intakeRun: w.agentRuns.find((r) => r.agent === "claim_intake" && r.recordsTouched.some((t) => t.kind === "claim" && t.id === c.id)) ?? null
      };
    });
}
```

`src/screens/claims/Inbox.tsx`:
```tsx
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Inbox as InboxIcon } from "lucide-react";
import { pagePath } from "@/app/roles";
import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { cn } from "@/lib/cn";
import { CLAIM_FORMAT_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { INBOX_KEYS, inboxRows, type InboxFilter, type InboxRow } from "./inbox.logic";

const CHANNEL: Record<InboxRow["claim"]["channel"], { label: string; simulated: boolean }> = {
  email_inbox: { label: "Email inbox", simulated: true },
  whatsapp_inbox: { label: "WhatsApp inbox", simulated: true },
  partner_upload: { label: "Partner upload", simulated: false }
};
const LANGUAGE = { en: "EN", ar: "AR", "en+ar": "EN + AR" } as const;

export default function Inbox() {
  const slice = useWorldSlice(INBOX_KEYS);
  const navigate = useNavigate();
  const [filter, setFilter] = useState<InboxFilter>("open");
  const rows = useMemo(() => (slice.data === undefined ? undefined : { open: inboxRows(slice.data, "open"), all: inboxRows(slice.data, "all") }), [slice.data]);
  const state = { ...slice, data: rows };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Documents read by Claim Intake"
        meta={rows === undefined ? "Loading the inbox" : `${rows.all.length} documents · ${rows.open.length} still need a decision`}
        chips={<StatusChip>Email and WhatsApp inboxes are simulated</StatusChip>}
      />
      <div role="group" aria-label="Show" className="flex gap-1">
        {(["open", "all"] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("h-8 rounded-control border px-3 text-sm", filter === f ? "border-primary bg-primary-soft font-medium text-primary" : "border-border hover:bg-surface")}>
            {f === "open" ? "Needs a decision" : "All documents"}
          </button>
        ))}
      </div>
      <Panel title={filter === "open" ? "Needs a decision" : "All documents"} bodyClassName="p-0">
        <Loaded slice={state} label="The inbox" skeleton={<Skeleton className="m-4 h-48" />}>
          {(r) => (
            <DataTable<InboxRow>
              caption="Documents read by Claim Intake"
              rows={r[filter]}
              rowKey={(x) => x.claim.id}
              onRowClick={(x) => navigate(recordHref("claims", "claim", x.claim.id) ?? pagePath("claims", "inbox"))}
              rowLabel={(x) => `Open ${x.claim.id} from ${x.partnerName}`}
              empty={
                <div className="p-4">
                  <EmptyState icon={<InboxIcon />} title="Nothing needs a decision" body="Every document the agents read has been decided or settled. Switch to All documents to see them." />
                </div>
              }
              columns={[
                {
                  key: "doc",
                  header: "Document",
                  cell: (x) => (
                    <span className="block py-1.5">
                      <span className="block font-mono text-xs">{x.claim.id}</span>
                      <span className="block text-xs text-muted">
                        {CLAIM_FORMAT_LABEL[x.claim.format]} · {LANGUAGE[x.claim.language]} · {x.lines} lines
                      </span>
                    </span>
                  )
                },
                { key: "partner", header: "Retailer", cell: (x) => x.partnerName },
                { key: "received", header: "Received", hideOnMobile: true, cell: (x) => <span className="whitespace-nowrap">{formatDateTime(x.claim.receivedAt)}</span> },
                {
                  key: "channel",
                  header: "Channel",
                  hideOnMobile: true,
                  cell: (x) => (
                    <span className="inline-flex items-center gap-1.5">
                      {CHANNEL[x.claim.channel].label}
                      {CHANNEL[x.claim.channel].simulated && <StatusChip>Simulated</StatusChip>}
                    </span>
                  )
                },
                {
                  key: "read",
                  header: "Read",
                  hideOnMobile: true,
                  cell: (x) =>
                    x.claim.intakeSource === "manual" ? (
                      <StatusChip>Entered by hand</StatusChip>
                    ) : (
                      <StatusChip tone="ai">{x.claim.intakeConfidence === null ? "Read by AI" : `Read by AI · ${formatPct(x.claim.intakeConfidence)} at intake`}</StatusChip>
                    )
                },
                { key: "promotion", header: "Promotion", hideOnMobile: true, cell: (x) => x.promotionName ?? <span className="text-muted">Not identified</span> },
                {
                  key: "amount",
                  header: "Amount",
                  align: "end",
                  cell: (x) => (
                    <span className="block whitespace-nowrap">
                      <span className="block font-medium">{formatAed(x.claim.documentTotal)}</span>
                      <span className="block text-xs text-muted">{x.claim.status === "open" ? `${formatAed(x.undecided)} undecided` : x.claim.status === "void" ? "Void" : "Closed"}</span>
                    </span>
                  )
                }
              ]}
            />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox"))
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/claims/inbox.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 469 passed (2 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/inbox.spec.ts`
Expected: 4 passed.

Run: `npx playwright test`
Expected: 37 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/inbox.spec.ts src/app/pages.ts src/screens/claims/Inbox.tsx src/screens/claims/inbox.logic.test.ts src/screens/claims/inbox.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): claims inbox of documents read by Claim Intake" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Reconcile: the claim record (Act 2, read side)

Act 2's heart (and the first record screen, so it also carries the encoded-id round trip): the source document (what the reader extracted, labelled AI, and a Rules totals check) beside one match row per line with the triple check and a confidence computed now by the 2C matching engine; the agent's stored decision and explanation on each line; the evidence gate with the 11 verified stores as tiles and the 3 blocked stores showing what the gate saw (no photo, a missed visit); and the settlements, where the Straight-Through Settler's settlement carries its undo while the ERP posting is queued, and accepted-but-unsettled amounts can be approved into a credit note. The Executive reads the same record from Money trail, view only. It also lands 2B's deferred item: a round-trip test of an encoded record id (`DN/NOPE`, sent as `DN%2FNOPE`) through `HashRouter` → `useParams` → the record screen; Task 1's `links.test.ts` pins the encode side. Undo is offered only where `agents.undo` will do it (a supported kind, not undone, the ERP posting still queued), and nothing is offered to settle on a void claim.

**Files:**
- Create: `app/src/screens/claims/claimRecord.logic.ts`, `app/src/screens/claims/claimRecord.logic.test.ts`, `app/src/screens/shared/EvidenceCard.tsx`, `app/src/screens/claims/ClaimDocument.tsx`, `app/src/screens/claims/EvidenceGatePanel.tsx`, `app/src/screens/claims/MatchRows.tsx`, `app/src/screens/claims/SettlementsPanel.tsx`, `app/src/screens/claims/ClaimRecord.tsx`, `app/e2e/claim-record.spec.ts`
- Replace in full: `app/src/app/pages.ts`
- Modify: `app/e2e/records.spec.ts`

**Interfaces:**
- Consumes: Task 1 kit (`useWorldSlice`, `Loaded`, `ScreenHeader`, `StatStrip`, `ProofMark`, `recordHref`, `useWrite`, `SavedNote`, `actorFor`, `ROLE_PERSON`, `personName`, `actorName`, `CLAIM_FORMAT_LABEL`, `formatAed` with `fils`); `undecidedAmount` (Task 4); 2B `SUPPORTED_UNDO_KINDS` (`@/services/contracts`); 2C `lineAnomalies`, `matchClaimLine`, `effectiveState`, `Anomaly`, `LineMatch`; 2A `MatchRow`, `AiCard`, `AgentChip`, `RulesChip`, `EvidenceTile`, `ShelfIllustration`.
- Produces:
  - `src/screens/claims/claimRecord.logic.ts`: `CLAIM_KEYS`, `ClaimSlice`, `Amounts`, `GateStore`, `LineView`, `AgentSettlement`, `ClaimRecordView`, `settledOn(w, lineId)`, `claimRecordView(w, claimId): ClaimRecordView | null`
  - `src/screens/shared/EvidenceCard.tsx`: `EvidenceCard({ evidence, storeName, people })`
  - `src/screens/claims/MatchRows.tsx`: `isClean(line)`, `MatchRows({ v, role, disputeAction? })`
  - `ClaimDocument`, `EvidenceGatePanel`, `SettlementsPanel`, `ClaimRecord` (default export, `{ id }`)
  - `RECORD_PAGES["claims/inbox"]`, `RECORD_PAGES["executive/money-trail"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/claims/claimRecord.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { matchClaimLine } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { claimRecordView } from "./claimRecord.logic";

describe("claimRecordView", () => {
  const w = buildSeedWorld();
  const v = claimRecordView(w, "DN-PG-2291");
  if (v === null) throw new Error("DN-PG-2291 missing");

  it("reads Act 2's deduction: 5 lines, AED 468,200, totals agreeing with the document", () => {
    expect([v.lines.length, v.claim.documentTotal, v.linesTotal, v.totalsAgree]).toEqual([5, 468_200, 468_200, true]);
    expect(v.extraction?.id).toBe("AI-EXN-DN-PG-2291");
    expect(v.intakeRun?.confidence).toBe(v.claim.intakeConfidence);
  });
  it("computes every line's checks and confidence now, with the 2C matching engine", () => {
    for (const l of v.lines) expect([l.match.confidence, l.match.checks]).toEqual([matchClaimLine(w, l.line.id).confidence, matchClaimLine(w, l.line.id).checks]);
  });
  it("shows the three price-off lines settled straight through for AED 277,400, as stored agent records", () => {
    const priceOff = v.lines.slice(0, 3);
    expect(priceOff.map((l) => l.stored.decision)).toEqual(["straight_through", "straight_through", "straight_through"]);
    expect(priceOff.reduce((a, l) => a + l.amounts.settled, 0)).toBe(277_400);
    expect(v.agentSettlements.map((s) => [s.settlement.id, s.settlement.amount, s.undoable])).toEqual([["STL-2026-0318", 277_400, true]]);
  });
  it("shows what the gate saw on the display line: 11 verified, 3 blocked with missed visits and no photo, AED 36,000 held", () => {
    const display = v.lines[3];
    expect(display.match.gate.heldAmount).toBe(36_000);
    const blocked = display.stores?.filter((s) => !s.verified) ?? [];
    expect(display.stores?.filter((s) => s.verified)).toHaveLength(11);
    expect(blocked.map((s) => [s.storeName, s.evidence, s.visit?.status])).toEqual([["Palmgate Silicon Oasis", null, "missed"], ["Palmgate Motor City", null, "missed"], ["Palmgate Al Qusais", null, "missed"]]);
    expect(display.stored.explanation?.id).toBe("AI-MX-DN-PG-2291-L4");
  });
  it("flags line 5 as the 22,800 duplicate of DN-PG-2244-L1", () => {
    const dup = v.lines[4];
    expect([dup.line.claimedAmount, dup.match.duplicateOfLineId, dup.anomalies.map((a) => a.kind)]).toEqual([22_800, "DN-PG-2244-L1", ["duplicate"]]);
  });
  it("returns null for an unknown claim, and lists accepted-but-unsettled amounts once an analyst accepts", async () => {
    expect(claimRecordView(w, "DN/NOPE")).toBeNull();
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: { kind: "human", personId: "ps-mariam" } });
    expect(claimRecordView(svc.debugWorld(), "DN-PG-2291")?.settleable).toEqual([{ lineId: "DN-PG-2291-L4", amount: 132_000 }]);
  });
});
```

`e2e/claim-record.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Reconcile shows the document, five match rows with live confidence and the evidence gate", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /DN-PG-2291 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "AI: What the reader found" })).toBeVisible();
  await expect(page.getByText("Lines add up to the document total")).toBeVisible();
  const rows = page.getByRole("region", { name: "Lines matched against plan, evidence and ERP" }).getByRole("button", { expanded: true }).or(page.getByRole("region", { name: "Lines matched against plan, evidence and ERP" }).getByRole("button", { expanded: false }));
  await expect(rows).toHaveCount(5);
  await expect(page.getByText("AED 36,000 held for 3 stores")).toBeVisible();
  await expect(page.getByText(/confidence 62% at the time of the run/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("a blocked store shows what the gate saw: no photo and a missed visit", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: /Palmgate Silicon Oasis/ }).click();
  await expect(page.getByText("What the gate saw")).toBeVisible();
  await expect(page.getByText("No shelf photo from this store inside the promotion window.")).toBeVisible();
  await expect(page.getByText(/was missed: store not reached on the planned day\./)).toBeVisible();
});

test("keyboard: a match row opens with Enter; the Settler's settlement can be reversed after an inline confirm", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  const first = page.getByRole("button", { name: /DN-PG-2291-L1/ });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Reverse this settlement" }).click();
  await expect(page.getByRole("group", { name: "Confirm the reversal" })).toContainText("Reverse STL-2026-0318 for AED 277,400?");
  await page.getByRole("button", { name: "Reverse", exact: true }).click();
  await expect(page.getByText("Reversed", { exact: true })).toBeVisible();
  await expect(page.getByText(/Approve settlement of AED 277,400/)).toBeVisible();
});

test("the Executive reads the same claim from Money trail, view only", async ({ page }) => {
  await page.goto("/?as=executive#/executive/money-trail/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Money trail" })).toBeVisible();
  await expect(page.getByText("View only")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reverse this settlement" })).toHaveCount(0);
});

test("an encoded record id round-trips through the hash route to the record screen", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN%2FNOPE");
  await expect(page.getByText("Claim DN/NOPE was not found")).toBeVisible();
  await page.getByRole("link", { name: "Back to the inbox" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox$/);
});

for (const width of [1280, 390]) {
  test(`Reconcile fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
    await expect(page.getByText("AED 36,000 held for 3 stores")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

`e2e/records.spec.ts` — replace:
```ts
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  await expect(page.getByText("Record DN-PG-2291 opens here in a later Phase 2 plan")).toBeVisible();
  await page.getByRole("link", { name: "Back to Inbox" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox$/);
```
with:
```ts
  await page.goto("/?as=finance#/finance/approvals/PRM-2027-0007");
  await expect(page.getByRole("heading", { level: 1, name: "Approvals" })).toBeVisible();
  await expect(page.getByText("Record PRM-2027-0007 opens here in a later Phase 2 plan")).toBeVisible();
  await page.getByRole("link", { name: "Back to Approvals" }).click();
  await expect(page).toHaveURL(/#\/finance\/approvals$/);
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/claims/claimRecord.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./claimRecord.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/claims/claimRecord.logic.ts`:
```ts
// The claim record (Reconcile) view model. Match checks, confidence, the evidence gate and anomalies are computed
// by the 2C engines now; the agents' decisions, explanations and settlements are stored records, shown as such.
import { lineAnomalies, matchClaimLine, type Anomaly, type LineMatch } from "@/domain/engines";
import type { AgentRun, AiOutput, Claim, ClaimLine, CreditNote, Dispute, Evidence, MatchResult, Promotion, Settlement, StoreVisit, World } from "@/domain/types";
import { SUPPORTED_UNDO_KINDS } from "@/services/contracts";
import { undecidedAmount } from "./desk.logic";

export const CLAIM_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "settlements", "creditNotes",
  "disputes", "matchResults", "agentRuns", "aiOutputs", "stores", "storeVisits", "retailPartners", "people"
] as const;
export type ClaimSlice = Pick<World, (typeof CLAIM_KEYS)[number]>;

export interface Amounts {
  claimed: number;
  accepted: number;
  disputed: number;
  recovered: number;
  writtenOff: number;
  settled: number;
  undecided: number;
}

/** One store in a photo line's evidence gate: what the gate saw. */
export interface GateStore {
  storeId: string;
  storeName: string;
  verified: boolean;
  /** The most useful photo for the store: a verified one if any, else the latest. */
  evidence: Evidence | null;
  /** The latest planned visit for the store on this promotion. */
  visit: StoreVisit | null;
}

export interface LineView {
  line: ClaimLine;
  mechanicName: string;
  match: LineMatch;
  anomalies: Anomaly[];
  amounts: Amounts;
  /** The agent's stored decision on the line and its run, recorded when it acted. */
  stored: { decision: MatchResult["agentDecision"]; run: AgentRun | null; explanation: AiOutput | null };
  /** Photo-proof lines only. */
  stores: GateStore[] | null;
  disputes: Dispute[];
}

export interface AgentSettlement {
  run: AgentRun;
  settlement: Settlement;
  creditNote: CreditNote | null;
  /** The Settler's undo: a kind agents.undo supports, not yet undone, and only while the simulated ERP posting is still queued. */
  undoable: boolean;
}

export interface ClaimRecordView {
  claim: Claim;
  partnerName: string;
  promotion: Promotion | null;
  intakeRun: AgentRun | null;
  extraction: AiOutput | null;
  linesTotal: number;
  totalsAgree: boolean;
  lines: LineView[];
  totals: Amounts;
  /** Accepted amounts not yet settled: what "Approve settlement" would pay (one entry per line; none on a void claim). */
  settleable: Array<{ lineId: string; amount: number }>;
  settlements: Array<{ settlement: Settlement; creditNote: CreditNote | null; byAgent: boolean }>;
  agentSettlements: AgentSettlement[];
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function settledOn(w: Pick<World, "settlements">, lineId: string): number {
  return sum(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => a.lineId === lineId).map((a) => a.amount));
}

function amountsOf(w: Pick<World, "settlements">, l: ClaimLine): Amounts {
  return { claimed: l.claimedAmount, accepted: l.acceptedAmount, disputed: l.disputedAmount, recovered: l.recoveredAmount, writtenOff: l.writtenOffAmount, settled: settledOn(w, l.id), undecided: undecidedAmount(l) };
}

function gateStores(w: ClaimSlice, promotionId: string | null, m: LineMatch): GateStore[] | null {
  if (m.gate.proof !== "photo") return null;
  const verified = new Set(m.gate.verifiedStoreIds);
  return m.gate.requiredStoreIds.map((storeId) => {
    const photos = w.evidence.filter((e) => e.promotionId === promotionId && e.storeId === storeId).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
    const visits = w.storeVisits.filter((v) => v.promotionId === promotionId && v.storeId === storeId).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor));
    return { storeId, storeName: w.stores.find((s) => s.id === storeId)?.name ?? storeId, verified: verified.has(storeId), evidence: photos[0] ?? null, visit: visits[0] ?? null };
  });
}

export function claimRecordView(w: ClaimSlice, claimId: string): ClaimRecordView | null {
  const claim = w.claims.find((c) => c.id === claimId);
  if (claim === undefined) return null;
  const claimLines = w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo);
  const lines: LineView[] = claimLines.map((line) => {
    const match = matchClaimLine(w, line.id);
    // The most recent match result carries the stored decision (a re-match in 2F adds a newer record).
    const mr = w.matchResults.filter((m) => m.claimLineId === line.id).sort((x, y) => y.matchedAt.localeCompare(x.matchedAt))[0] ?? null;
    return {
      line,
      mechanicName: w.mechanics.find((m) => m.id === line.mechanicId)?.name ?? line.mechanicId,
      match,
      anomalies: lineAnomalies(w, line.id),
      amounts: amountsOf(w, line),
      stored: { decision: mr?.agentDecision ?? null, run: w.agentRuns.find((r) => r.id === mr?.agentRunId) ?? null, explanation: w.aiOutputs.find((o) => o.id === mr?.explanationId) ?? null },
      stores: gateStores(w, line.promotionId, match),
      disputes: w.disputes.filter((d) => d.claimLineId === line.id)
    };
  });
  const settlements = w.settlements.filter((s) => s.claimId === claimId).sort((a, b) => a.approvedAt.localeCompare(b.approvedAt));
  const creditNote = (s: Settlement) => w.creditNotes.find((c) => c.id === s.creditNoteId) ?? null;
  const agentSettlements: AgentSettlement[] = w.agentRuns
    .filter((r) => r.agent === "straight_through_settler" && r.undo?.kind === "reverse_settlement")
    .flatMap((run) => {
      const s = settlements.find((x) => x.id === run.undo?.target.id);
      // Offer Undo only where agents.undo will do it: a supported kind and a settlement still reversible (2B refuses the rest).
      const supported = run.undo !== null && SUPPORTED_UNDO_KINDS.has(run.undo.kind);
      return s === undefined ? [] : [{ run, settlement: s, creditNote: creditNote(s), undoable: supported && run.undoneAt === null && s.status === "approved" && s.erpPosting === "queued" }];
    });
  const linesTotal = sum(claimLines.map((l) => l.claimedAmount));
  const totals = lines.reduce<Amounts>(
    (a, l) => ({ claimed: a.claimed + l.amounts.claimed, accepted: a.accepted + l.amounts.accepted, disputed: a.disputed + l.amounts.disputed, recovered: a.recovered + l.amounts.recovered, writtenOff: a.writtenOff + l.amounts.writtenOff, settled: a.settled + l.amounts.settled, undecided: a.undecided + l.amounts.undecided }),
    { claimed: 0, accepted: 0, disputed: 0, recovered: 0, writtenOff: 0, settled: 0, undecided: 0 }
  );
  return {
    claim,
    partnerName: w.retailPartners.find((p) => p.id === claim.partnerId)?.name ?? claim.partnerId,
    promotion: w.promotions.find((p) => p.id === claim.promotionId) ?? null,
    intakeRun: w.agentRuns.find((r) => r.agent === "claim_intake" && r.recordsTouched.some((t) => t.kind === "claim" && t.id === claimId)) ?? null,
    extraction: w.aiOutputs.find((o) => o.kind === "claim_extraction_note" && o.recordRef.kind === "claim" && o.recordRef.id === claimId) ?? null,
    linesTotal,
    totalsAgree: linesTotal === claim.documentTotal,
    lines,
    totals,
    // The services refuse to settle a void claim, so nothing on one is offered.
    settleable: claim.status === "void" ? [] : lines.map((l) => ({ lineId: l.line.id, amount: l.amounts.accepted - l.amounts.settled })).filter((x) => x.amount > 0),
    settlements: settlements.map((s) => ({ settlement: s, creditNote: creditNote(s), byAgent: s.approvedBy.kind === "agent" })),
    agentSettlements
  };
}
```

`src/screens/shared/EvidenceCard.tsx`:
```tsx
import { effectiveState } from "@/domain/engines";
import type { Evidence, EvidenceCheck, Person } from "@/domain/types";
import { EvidenceTile } from "@/ui/signature/EvidenceTile";
import { ShelfIllustration } from "@/ui/signature/ShelfIllustration";
import { personName } from "./people";

const PASS_LABEL: Record<EvidenceCheck, string> = { display: "Display present", skus: "SKUs confirmed", price: "Promo price" };

/** An Evidence record as a tile: verdict chips after any human override (2C effectiveState), the drawn stand-in labelled. */
export function EvidenceCard({ evidence: e, storeName, people }: { evidence: Evidence; storeName: string; people: readonly Person[] }) {
  const verdicts = e.verdicts.map((v) => {
    const state = effectiveState(e, v.check) ?? v.state;
    return { label: state !== v.state && state === "pass" ? PASS_LABEL[v.check] : v.label, state };
  });
  return (
    <EvidenceTile
      storeName={storeName}
      capturedAt={e.capturedAt}
      geofence={e.geofence}
      source={e.source}
      verdicts={verdicts}
      illustrative={e.photo.kind === "illustration"}
      overriddenBy={e.override !== null ? personName(people, e.override.byId) : undefined}
      photo={<ShelfIllustration seed={e.photo.seed} display={e.photo.display} priceTag={e.photo.priceTag} brandHue={e.photo.brandHue} />}
    />
  );
}
```

`src/screens/claims/ClaimDocument.tsx`:
```tsx
import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { CLAIM_FORMAT_LABEL } from "../shared/labels";
import type { ClaimRecordView } from "./claimRecord.logic";

const CHANNEL = { email_inbox: "Email inbox (simulated)", whatsapp_inbox: "WhatsApp inbox (simulated)", partner_upload: "Partner upload" } as const;
const LANGUAGE = { en: "English", ar: "Arabic", "en+ar": "English and Arabic" } as const;

/** Left side of Reconcile: what the reader extracted from the source document, and the rules check on its totals. */
export function ClaimDocument({ v }: { v: ClaimRecordView }) {
  const c = v.claim;
  return (
    <Panel title="Source document" actions={<span className="font-mono text-xs text-muted">{c.sourceDocumentName}</span>}>
      <div className="space-y-4">
        {v.extraction !== null ? (
          <AiCard title="What the reader found" tag={v.extraction.tag} state={v.extraction.state} model={v.extraction.model} basis={v.extraction.basis} generatedAt={v.extraction.generatedAt}>
            {v.extraction.text}
          </AiCard>
        ) : (
          <p className="text-sm text-muted">No reader note is stored for this document.</p>
        )}
        <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted">Document number</dt>
          <dd className="font-mono text-xs leading-5">{c.id}</dd>
          <dt className="text-muted">Retailer</dt>
          <dd>{v.partnerName}</dd>
          <dt className="text-muted">Received</dt>
          <dd className="tabular-nums">{formatDateTime(c.receivedAt)}</dd>
          <dt className="text-muted">Format</dt>
          <dd>
            {CLAIM_FORMAT_LABEL[c.format]} · {LANGUAGE[c.language]}
          </dd>
          <dt className="text-muted">Channel</dt>
          <dd>{CHANNEL[c.channel]}</dd>
          <dt className="text-muted">Document total</dt>
          <dd className="font-medium tabular-nums">{formatAed(c.documentTotal)}</dd>
        </dl>
        <table className="w-full text-sm">
          <caption className="sr-only">Lines extracted from {c.sourceDocumentName}</caption>
          <thead>
            <tr className="border-b border-border text-xs text-muted">
              <th scope="col" className="py-1.5 text-start font-medium">
                Line
              </th>
              <th scope="col" className="py-1.5 text-start font-medium">
                Retailer reference
              </th>
              <th scope="col" className="py-1.5 text-end font-medium">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {v.lines.map((l) => (
              <tr key={l.line.id} className="border-b border-border last:border-0">
                <td className="py-1.5 tabular-nums">{l.line.lineNo}</td>
                <td className="py-1.5 font-mono text-xs">{l.line.retailerRef}</td>
                <td className="py-1.5 text-end tabular-nums">{formatAed(l.line.claimedAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <RulesChip label="Totals check" />
          {v.totalsAgree ? (
            <StatusChip tone="proof">Lines add up to the document total</StatusChip>
          ) : (
            <StatusChip tone="critical">
              Lines add up to {formatAed(v.linesTotal)}, not {formatAed(c.documentTotal)}
            </StatusChip>
          )}
        </p>
        {v.intakeRun !== null && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <AgentChip name="Claim Intake" kind="ai+rules" />
            {v.intakeRun.note}
            {v.intakeRun.confidence !== null && ` · read confidence ${formatPct(v.intakeRun.confidence)} at the time of the run`}
          </p>
        )}
      </div>
    </Panel>
  );
}
```

`src/screens/claims/EvidenceGatePanel.tsx`:
```tsx
import { useState } from "react";
import { Ban, ChevronDown } from "lucide-react";
import type { Person } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { EvidenceCard } from "../shared/EvidenceCard";
import { ProofMark } from "../shared/ProofMark";
import type { GateStore, LineView } from "./claimRecord.logic";

function BlockedStore({ store }: { store: GateStore }) {
  const [open, setOpen] = useState(false);
  const visit = store.visit;
  return (
    <li className="rounded-panel border border-critical/25">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-critical-soft">
        <Ban className="size-4 shrink-0 text-critical-ink" aria-hidden />
        <span className="min-w-0 flex-1 font-medium">{store.storeName}</span>
        <StatusChip tone="critical">Blocked</StatusChip>
        <ChevronDown className={cn("size-4 text-muted transition-transform duration-150", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-1 border-t border-critical/25 px-3 py-2 text-sm">
          <p className="font-medium">What the gate saw</p>
          <ul className="list-disc space-y-0.5 ps-5 text-muted">
            <li>{store.evidence === null ? "No shelf photo from this store inside the promotion window." : "A photo exists, but it did not pass every check."}</li>
            <li>{visit === null ? "No visit was planned for this store." : visit.status === "missed" ? `The planned visit on ${formatDate(visit.scheduledFor)} was missed${visit.note !== null ? `: ${visit.note.replace(/^Visit missed: /, "").toLowerCase()}` : ""}.` : `Visit ${visit.status} on ${formatDate(visit.scheduledFor)}.`}</li>
          </ul>
        </div>
      )}
    </li>
  );
}

/** The evidence gate on a photo line: verified stores as tiles, blocked stores with what the gate saw (Act 2). */
export function EvidenceGatePanel({ line, people }: { line: LineView; people: readonly Person[] }) {
  const [showAll, setShowAll] = useState(false);
  const stores = line.stores ?? [];
  const verified = stores.filter((s) => s.verified && s.evidence !== null);
  const blocked = stores.filter((s) => !s.verified);
  const g = line.match.gate;
  const shown = showAll ? verified : verified.slice(0, 6);
  return (
    <Panel title={`Evidence gate · line ${line.line.lineNo}`} actions={<RulesChip label="Gate computed by rules" />}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ProofMark verified={g.verifiedStoreIds.length} total={g.requiredStoreIds.length} blocked={g.blockedStoreIds.length} />
          {g.heldAmount > 0 ? <StatusChip tone="critical">{formatAed(g.heldAmount, { fils: true })} held for {g.blockedStoreIds.length} stores</StatusChip> : <StatusChip tone="proof">Nothing held</StatusChip>}
          <span className="text-sm text-muted">{formatAed(g.perStoreAmount, { fils: true })} per store</span>
        </div>
        {blocked.length > 0 && (
          <section aria-label="Blocked stores" className="space-y-2">
            <h3 className="text-sm font-semibold">Blocked stores</h3>
            <ul className="space-y-2">
              {blocked.map((s) => (
                <BlockedStore key={s.storeId} store={s} />
              ))}
            </ul>
          </section>
        )}
        <section aria-label="Verified stores" className="space-y-2">
          <h3 className="text-sm font-semibold">Verified stores</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((s) => (s.evidence !== null ? <EvidenceCard key={s.storeId} evidence={s.evidence} storeName={s.storeName} people={people} /> : null))}
          </div>
          {verified.length > shown.length && (
            <button type="button" onClick={() => setShowAll(true)} className="text-sm text-primary hover:underline">
              Show all {verified.length} verified stores
            </button>
          )}
        </section>
      </div>
    </Panel>
  );
}
```

`src/screens/claims/MatchRows.tsx`:
```tsx
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { actorFor } from "@/app/identity";
import { AGENTS, type RoleKey } from "@/domain/types";
import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { MatchRow } from "@/ui/signature/MatchRow";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import type { ClaimRecordView, LineView } from "./claimRecord.logic";

/** A line the rules found nothing wrong with: every check passes and no anomaly. Only these can be accepted in one click. */
export const isClean = (l: LineView) => Object.values(l.match.checks).every((c) => c === "pass") && l.anomalies.length === 0;

function Amounts({ l, role }: { l: LineView; role: RoleKey }) {
  const a = l.amounts;
  return (
    <div className="flex flex-wrap gap-1.5">
      {a.settled > 0 && <StatusChip tone="proof">Settled {formatAed(a.settled)}</StatusChip>}
      {a.accepted - a.settled > 0 && <StatusChip tone="attention">Accepted, not settled {formatAed(a.accepted - a.settled)}</StatusChip>}
      {a.disputed > 0 && <StatusChip tone="critical">Disputed {formatAed(a.disputed)}</StatusChip>}
      {a.recovered > 0 && <StatusChip tone="proof">Recovered {formatAed(a.recovered)}</StatusChip>}
      {a.writtenOff > 0 && <StatusChip>Written off {formatAed(a.writtenOff)}</StatusChip>}
      {a.undecided > 0 && <StatusChip tone="attention">Undecided {formatAed(a.undecided)}</StatusChip>}
      {l.disputes.map((d) => {
        const href = recordHref(role, "dispute", d.id);
        return href === null ? (
          <span key={d.id} className="font-mono text-xs text-muted">
            {d.id}
          </span>
        ) : (
          <Link key={d.id} to={href} className="font-mono text-xs text-primary hover:underline">
            {d.id}
          </Link>
        );
      })}
    </div>
  );
}

function AcceptLine({ l }: { l: LineView }) {
  const write = useWrite((s, amount: number) => s.claims.decideLine({ lineId: l.line.id, action: "accept", amount, by: actorFor("claims") }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" loading={write.pending} onClick={() => void write.run(l.amounts.undecided).catch(() => undefined)}>
        Accept {formatAed(l.amounts.undecided, { fils: true })}
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function Explanation({ l }: { l: LineView }) {
  const run = l.stored.run;
  return (
    <div className="space-y-2">
      {l.match.reasons.length + l.anomalies.length > 0 ? (
        <div className="space-y-1 text-sm">
          <RulesChip label="Rules · computed now" />
          <ul className="list-disc space-y-0.5 ps-5">
            {l.match.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
            {l.anomalies.map((a) => (
              <li key={a.kind}>{a.message}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <RulesChip label="Rules · computed now" /> Plan, evidence, ERP invoice and amount all pass.
        </p>
      )}
      {l.stored.explanation !== null && (
        <AiCard title="Why this line did not match" tag={l.stored.explanation.tag} state={l.stored.explanation.state} model={l.stored.explanation.model} basis={l.stored.explanation.basis} generatedAt={l.stored.explanation.generatedAt}>
          {l.stored.explanation.text}
        </AiCard>
      )}
      {run !== null && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <AgentChip name={AGENTS[run.agent].name} kind={AGENTS[run.agent].tag === "Rules" ? "rules" : "ai+rules"} />
          {run.note} · {formatDateTime(run.at)}
          {run.confidence !== null && ` · confidence ${formatPct(run.confidence)} at the time of the run`}
          {run.undoneAt !== null && " · undone"}
        </p>
      )}
    </div>
  );
}

/** Right side of Reconcile: one match row per line, confidence computed now by the 2C matching engine (F8). */
export function MatchRows({ v, role, disputeAction }: { v: ClaimRecordView; role: RoleKey; disputeAction?: (l: LineView) => ReactNode }) {
  return (
    <Panel title="Lines matched against plan, evidence and ERP" bodyClassName="p-0">
      <div data-scroll-x className="overflow-x-auto">
        <div className="min-w-[40rem] px-4">
          {v.lines.map((l) => (
            <MatchRow
              key={l.line.id}
              reference={l.line.id}
              description={l.line.description}
              amount={l.line.claimedAmount}
              checks={{ plan: l.match.checks.plan, evidence: l.match.checks.evidence, erp: l.match.checks.erp }}
              confidence={l.match.confidence}
              defaultOpen={!isClean(l) && l.amounts.undecided > 0}
              decision={
                <div className="space-y-2">
                  <Amounts l={l} role={role} />
                  {role === "claims" && l.amounts.undecided > 0 && (isClean(l) ? <AcceptLine l={l} /> : disputeAction?.(l))}
                </div>
              }
              explanation={<Explanation l={l} />}
            />
          ))}
        </div>
      </div>
    </Panel>
  );
}
```

`src/screens/claims/SettlementsPanel.tsx`:
```tsx
import { useState } from "react";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import type { Person, RoleKey } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { actorName } from "../shared/people";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import type { AgentSettlement, ClaimRecordView } from "./claimRecord.logic";

function UndoSettlement({ a }: { a: AgentSettlement }) {
  const [confirming, setConfirming] = useState(false);
  const write = useWrite((s, runId: string) => s.agents.undo(runId, { byPersonId: ROLE_PERSON.claims }));
  if (!a.undoable) return <SavedNote saved={write.saved} error={write.error} />;
  if (!confirming) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
        Reverse this settlement
      </Button>
    );
  }
  return (
    <div role="group" aria-label="Confirm the reversal" className="flex flex-wrap items-center gap-2 rounded-control border border-critical/25 bg-critical-soft px-3 py-2 text-sm">
      <span>
        Reverse {a.settlement.id} for {formatAed(a.settlement.amount, { fils: true })}? Credit note {a.settlement.creditNoteId} is voided and the accepted amount waits for a new settlement.
      </span>
      <Button size="sm" variant="danger" loading={write.pending} onClick={() => void write.run(a.run.id).then(() => setConfirming(false), () => undefined)}>
        Reverse
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Keep it
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function ApproveSettlement({ v, pending, onApprove }: { v: ClaimRecordView; pending: boolean; onApprove: () => void }) {
  const total = v.settleable.reduce((a, x) => a + x.amount, 0);
  return (
    <div className="space-y-2 rounded-panel border border-attention/40 bg-attention-soft p-3">
      <p className="text-sm font-medium">
        {formatAed(total, { fils: true })} accepted and not yet settled on {v.settleable.map((x) => x.lineId).join(", ")}
      </p>
      <p className="text-sm text-muted">Approving issues an e-invoice-style credit note and queues the posting to the simulated ERP.</p>
      <Button variant="primary" loading={pending} onClick={onApprove}>
        Approve settlement of {formatAed(total, { fils: true })}
      </Button>
    </div>
  );
}

/** Settlements and their credit notes; the Settler's settlements carry its undo while the ERP posting is queued. */
export function SettlementsPanel({ v, role, people }: { v: ClaimRecordView; role: RoleKey; people: readonly Person[] }) {
  // Held here, not in ApproveSettlement, so the read-back note stays once the approved amount leaves the list.
  const approve = useWrite((s, allocations: ClaimRecordView["settleable"]) => s.settlements.approve({ claimId: v.claim.id, allocations, by: actorFor("claims") }));
  return (
    <Panel title="Settlements and credit notes">
      <div className="space-y-3">
        {role === "claims" && v.settleable.length > 0 && <ApproveSettlement v={v} pending={approve.pending} onApprove={() => void approve.run(v.settleable).catch(() => undefined)} />}
        <SavedNote saved={approve.saved} error={approve.error} />
        {v.settlements.length === 0 && v.settleable.length === 0 && <p className="text-sm text-muted">Nothing settled on this claim yet.</p>}
        <ul className="space-y-2">
          {v.settlements.map(({ settlement: s, creditNote: cn, byAgent }) => {
            const agent = v.agentSettlements.find((a) => a.settlement.id === s.id);
            return (
              <li key={s.id} className="space-y-1.5 rounded-panel border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{s.id}</span>
                  <span className="font-medium tabular-nums">{formatAed(s.amount)}</span>
                  <StatusChip tone={s.status === "reversed" ? "critical" : "proof"}>{s.status === "reversed" ? "Reversed" : s.status === "posted" ? "Posted" : "Approved"}</StatusChip>
                  <StatusChip>{s.erpPosting === "posted" ? "Posted to ERP (simulated)" : "ERP posting queued (simulated)"}</StatusChip>
                </div>
                <p className="flex flex-wrap items-center gap-2 text-muted">
                  {byAgent && s.approvedBy.kind === "agent" ? <AgentChip name="Straight-Through Settler" kind="rules" /> : <span>{actorName(people, s.approvedBy)}</span>}
                  <span className="tabular-nums">{formatDateTime(s.approvedAt)}</span>
                  <span>
                    · {s.allocations.length} {s.allocations.length === 1 ? "line" : "lines"}
                  </span>
                  {cn !== null && (
                    <span>
                      · credit note <span className="font-mono text-xs">{cn.id}</span>, e-invoice style, {cn.status === "void" ? "void" : "issued"}
                    </span>
                  )}
                </p>
                {role === "claims" && agent !== undefined && <UndoSettlement a={agent} />}
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
```

`src/screens/claims/ClaimRecord.tsx`:
```tsx
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { FileSearch } from "lucide-react";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatDateTime } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { ClaimDocument } from "./ClaimDocument";
import { CLAIM_KEYS, claimRecordView, type ClaimRecordView, type ClaimSlice } from "./claimRecord.logic";
import { EvidenceGatePanel } from "./EvidenceGatePanel";
import { MatchRows } from "./MatchRows";
import { SettlementsPanel } from "./SettlementsPanel";

const STATUS = { open: { label: "Open", tone: "attention" }, closed: { label: "Closed", tone: "proof" }, void: { label: "Void", tone: "neutral" } } as const;

function Body({ v, w }: { v: ClaimRecordView; w: ClaimSlice }) {
  const { role } = useSession();
  const people = w.people;
  const promoHref = v.promotion === null ? null : recordHref(role, "promotion", v.promotion.id);
  const photoLines = v.lines.filter((l) => l.stores !== null);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            <span className="font-mono">{v.claim.id}</span> · {v.partnerName}
          </>
        }
        chips={
          <>
            <StatusChip tone={STATUS[v.claim.status].tone}>{STATUS[v.claim.status].label}</StatusChip>
            {role !== "claims" && <StatusChip>View only</StatusChip>}
          </>
        }
        meta={
          <>
            Received {formatDateTime(v.claim.receivedAt)} · {v.lines.length} lines ·{" "}
            {v.promotion === null ? (
              "promotion not identified"
            ) : promoHref !== null ? (
              <Link to={promoHref} className="text-primary hover:underline">
                {v.promotion.name}
              </Link>
            ) : (
              v.promotion.name
            )}
          </>
        }
      />
      <StatStrip
        label="Claim position"
        stats={[
          { label: "Claimed", value: formatAed(v.totals.claimed) },
          { label: "Accepted", value: formatAed(v.totals.accepted), note: `${formatAed(v.totals.settled)} settled` },
          { label: "Disputed", value: formatAed(v.totals.disputed), note: "Open with the retailer" },
          { label: "Recovered", value: formatAed(v.totals.recovered), note: `${formatAed(v.totals.writtenOff)} written off` },
          { label: "Undecided", value: formatAed(v.totals.undecided), note: v.totals.undecided > 0 ? "Awaiting a decision" : "Every line decided" }
        ]}
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <ClaimDocument v={v} />
          <SettlementsPanel v={v} role={role} people={people} />
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <MatchRows v={v} role={role} />
          {photoLines.map((l) => (
            <EvidenceGatePanel key={l.line.id} line={l} people={people} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Reconcile (the claim record): document left, match rows right, the evidence gate and the settlements (Act 2). */
export default function ClaimRecord({ id }: { id: string }) {
  const slice = useWorldSlice(CLAIM_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: claimRecordView(slice.data, id), w: slice.data }), [slice.data, id]);
  const { role } = useSession();
  return (
    <Loaded slice={{ ...slice, data: view }} label="This claim" skeleton={<PageSkeleton />}>
      {({ v, w }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState
              icon={<FileSearch />}
              title={`Claim ${id} was not found`}
              body="It may have a different document number. The inbox lists every document the agents read."
              action={
                <Link to={pagePath(role, role === "claims" ? "inbox" : "money-trail")} className="text-primary underline">
                  {role === "claims" ? "Back to the inbox" : "Back to Money trail"}
                </Link>
              }
            />
          </div>
        ) : (
          <Body v={v} w={w} />
        )
      }
    </Loaded>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox"))
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord
};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/claims/claimRecord.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 475 passed (6 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/claim-record.spec.ts`
Expected: 7 passed.

Run: `npx playwright test`
Expected: 44 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/claim-record.spec.ts e2e/records.spec.ts src/app/pages.ts src/screens/claims/ClaimDocument.tsx src/screens/claims/ClaimRecord.tsx src/screens/claims/EvidenceGatePanel.tsx src/screens/claims/MatchRows.tsx src/screens/claims/SettlementsPanel.tsx src/screens/claims/claimRecord.logic.test.ts src/screens/claims/claimRecord.logic.ts src/screens/shared/EvidenceCard.tsx
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): reconcile claim record with live match confidence, the evidence gate, stored agent decisions and settlement undo" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Draft dispute (Act 2, write side)

"She clicks Draft dispute." Code picks what to dispute (the gate's 36,000 hold and the 22,800 duplicate, 58,800 in all), accepts the proven 132,000 first, and cites the evidence (11 of 14 verified photos, the missed visits, the earlier deduction). The letter is a template with those facts inserted by code, labelled as such; the bilingual AI drafter (F9) is shown as its honest preview until Phase 7. The stored letter carries no absolute dates, so it stays true when the world is re-dated. Sending runs the writes one after another and moves both disputes to "With retailer".

**Files:**
- Create: `app/src/screens/claims/dispute.logic.ts`, `app/src/screens/claims/dispute.logic.test.ts`, `app/src/screens/claims/DisputeComposer.tsx`, `app/e2e/dispute-draft.spec.ts`
- Replace in full: `app/src/screens/claims/ClaimRecord.tsx`

**Interfaces:**
- Consumes: `ClaimSlice`, `ClaimRecordView`, `MatchRows` (Task 6); `undecidedAmount` (Task 4); `actorFor`, `ROLE_PERSON`, `personName`, `recordHref`, `DISPUTE_REASON_LABEL`, `useWrite`, `SavedNote` (Task 1); `useAsOf`; 2C `matchClaimLine`; `Services` (contract type); 2A `AiCard` (preview state), `RulesChip`.
- Produces:
  - `src/screens/claims/dispute.logic.ts`: `DisputeItem`, `DisputeDraft`, `draftDispute(w, claimId, asOf, analyst: { name; title }): DisputeDraft | null`, `sendDispute(s, draft, items, letter, by): Promise<string[]>`
  - `src/screens/claims/DisputeComposer.tsx`: `DisputeComposer({ draft, onClose })`
  - `ClaimRecord.tsx` replaced: "Draft dispute" in the header and on each disputable line

- [ ] **Step 1: Write the failing tests**

`src/screens/claims/dispute.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { caughtBeforePayment } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { draftDispute, sendDispute } from "./dispute.logic";

const MARIAM = { name: "Mariam Saleh", title: "Trade Finance Analyst" };

describe("draftDispute", () => {
  const draft = draftDispute(buildSeedWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, MARIAM);
  if (draft === null) throw new Error("nothing to dispute");

  it("disputes Act 2's 36,000 gate hold and the 22,800 duplicate, 58,800 in all, accepting the proven 132,000", () => {
    expect(draft.items.map((x) => [x.lineId, x.amount, x.accept, x.reason])).toEqual([
      ["DN-PG-2291-L4", 36_000, 132_000, "missing_evidence"],
      ["DN-PG-2291-L5", 22_800, 0, "duplicate"]
    ]);
    expect(draft.total).toBe(58_800);
    expect(draft.items[0].storeIds).toEqual(["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"]);
    expect(draft.replyBy).toBe("2026-10-04T09:00:00+04:00");
  });
  it("cites the photos, the visit log and the earlier deduction", () => {
    expect(draft.items[0].facts[0]).toBe("11 of 14 stores have a verified shelf photo inside the promotion window.");
    expect(draft.items[0].facts.slice(1).every((f) => /no photo; the planned visit on .+ was missed\.$/.test(f))).toBe(true);
    expect(draft.items[1].facts[0]).toMatch(/^Repeats PG-PO-7731: the same 3,800 cases and AED 22,800 were deducted on DN-PG-2244, received .+, and settled on STL-2026-0306\.$/);
  });
  it("writes a template letter with the facts inserted, addressed to the retailer's contact, with no absolute dates", () => {
    expect(draft.letter.startsWith("Dear Faisal Qureshi,")).toBe(true);
    expect(draft.letter).toContain("We accept AED 409,400 of the AED 468,200 claimed and dispute AED 58,800:");
    expect(draft.letter).toContain("Reply within 10 days");
    // The stored letter must stay true when the world is re-dated: no dates of ours (a retailer's own line description may name a month).
    expect(draft.letter).not.toMatch(/\b20\d\d\b/);
    expect(draft.letter).not.toMatch(/visit on/);
    expect(draft.letter).not.toMatch(/please/i);
  });
  it("finds nothing to dispute on a claim that matched cleanly", () => {
    expect(draftDispute(buildSeedWorld(), "DF-CLM-0612", DEMO_DESIGN_NOW, MARIAM)).toBeNull();
  });
});

describe("sendDispute", () => {
  it("accepts the proven part, raises both disputes with the letter and sends them to the retailer", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const before = svc.debugWorld();
    const draft = draftDispute(before, "DN-PG-2291", DEMO_DESIGN_NOW, MARIAM);
    if (draft === null) throw new Error("nothing to dispute");
    const ids = await sendDispute(svc, draft, draft.items, draft.letter, { kind: "human", personId: "ps-mariam" });
    const after = svc.debugWorld();
    expect(ids).toEqual(["DSP-2026-031", "DSP-2026-032"]);
    expect(after.disputes.filter((d) => ids.includes(d.id)).map((d) => [d.amount, d.status, d.thread[0].body === draft.letter])).toEqual([
      [36_000, "with_retailer", true],
      [22_800, "with_retailer", true]
    ]);
    expect(after.claimLines.find((l) => l.id === "DN-PG-2291-L4")).toMatchObject({ acceptedAmount: 132_000, disputedAmount: 36_000 });
    expect(caughtBeforePayment(after).caught - caughtBeforePayment(before).caught).toBe(58_800);
    expect(draftDispute(after, "DN-PG-2291", DEMO_DESIGN_NOW, MARIAM)).toBeNull();
  });
});
```

`e2e/dispute-draft.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Draft dispute picks the gate hold and the duplicate, cites the evidence and sends a template letter", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  const composer = page.getByRole("region", { name: "Draft dispute" });
  await expect(composer.getByText("11 of 14 stores have a verified shelf photo inside the promotion window.")).toBeVisible();
  await expect(composer.getByText(/^Repeats PG-PO-7731/)).toBeVisible();
  await expect(composer.getByLabel("Letter to Faisal Qureshi")).toHaveValue(/^Dear Faisal Qureshi,/);
  await expect(composer.getByText("AI preview · connects in Phase 7")).toBeVisible();
  await composer.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toContainText("2 disputes are with Palmgate Hypermarkets");
  await expect(page.getByRole("link", { name: "DSP-2026-031" }).first()).toBeVisible();
  await expect(page.getByText("Disputed AED 36,000")).toBeVisible();
  await expect(page.getByText("Disputed AED 22,800")).toBeVisible();
  await expect(page.getByRole("button", { name: /Draft dispute/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("keyboard: Space leaves a line out and the send total follows", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  const box = page.getByRole("checkbox", { name: /Line 5/ });
  await box.focus();
  await page.keyboard.press("Space");
  await expect(box).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 36,000" })).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`the dispute composer fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
    await page.getByRole("button", { name: /Draft dispute/ }).first().click();
    await expect(page.getByRole("region", { name: "Draft dispute" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/claims/dispute.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./dispute.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/claims/dispute.logic.ts`:
```ts
// Draft dispute (Act 2). Code picks what to dispute and the evidence to cite from the 2C engines; the letter is a
// template with those facts inserted by code (Rules). The AI drafter (F9) writes the bilingual letter in Phase 7.
import { matchClaimLine } from "@/domain/engines";
import type { Actor, DisputeReason } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import type { Services } from "@/services/contracts";
import { personName } from "../shared/people";
import type { ClaimSlice } from "./claimRecord.logic";
import { undecidedAmount } from "./desk.logic";

export interface DisputeItem {
  lineId: string;
  lineNo: number;
  description: string;
  /** What is disputed. */
  amount: number;
  /** The proven part of the line, accepted before the rest is disputed. */
  accept: number;
  reason: DisputeReason;
  storeIds: string[];
  /** Evidence picked by code, shown on screen (dates allowed here; the stored letter carries none). */
  facts: string[];
  /** The reason as one sentence for the letter. */
  sentence: string;
}

export interface DisputeDraft {
  claimId: string;
  partnerName: string;
  contactName: string;
  items: DisputeItem[];
  total: number;
  acceptTotal: number;
  /** Already accepted on the claim before this draft (e.g. settled straight through). */
  acceptedBefore: number;
  slaDays: number;
  /** When the reply falls due, canonical Dubai form. */
  replyBy: string;
  letter: string;
}

const join = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
/** Disputed and accepted amounts come from gate shares and calculations, so they keep their fils when they have any. */
const aed = (x: number) => formatAed(x, { fils: true });

function itemFor(w: ClaimSlice, lineId: string): DisputeItem | null {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) return null;
  const open = undecidedAmount(line);
  if (open <= 0) return null;
  const m = matchClaimLine(w, line.id);
  const base = { lineId: line.id, lineNo: line.lineNo, description: line.description };
  if (m.duplicateOfLineId !== null) {
    const dup = w.claimLines.find((l) => l.id === m.duplicateOfLineId);
    const dupClaim = w.claims.find((c) => c.id === dup?.claimId);
    const settlement = w.settlements.find((s) => s.status !== "reversed" && s.allocations.some((a) => a.lineId === dup?.id));
    return {
      ...base,
      amount: open,
      accept: 0,
      reason: "duplicate",
      storeIds: [],
      facts: [`Repeats ${line.retailerRef}: the same ${line.claimedQty.toLocaleString("en-US")} cases and ${aed(line.claimedAmount)} were deducted on ${dupClaim?.id ?? m.duplicateOfLineId}${dupClaim !== undefined ? `, received ${formatDate(dupClaim.receivedAt)}` : ""}${settlement !== undefined ? `, and settled on ${settlement.id}` : ""}.`],
      sentence: `This line repeats your reference ${line.retailerRef}, already deducted in full on ${dupClaim?.id ?? m.duplicateOfLineId}.`
    };
  }
  if (m.gate.proof === "photo" && m.gate.heldAmount > 0) {
    const amount = Math.min(open, m.gate.heldAmount);
    const promotionId = line.promotionId;
    const blocked = m.gate.blockedStoreIds.map((id) => ({ id, name: w.stores.find((s) => s.id === id)?.name ?? id, visit: w.storeVisits.filter((v) => v.promotionId === promotionId && v.storeId === id).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))[0] }));
    return {
      ...base,
      amount,
      accept: Math.min(open - amount, m.gate.provenAmount),
      reason: "missing_evidence",
      storeIds: m.gate.blockedStoreIds,
      facts: [
        `${m.gate.verifiedStoreIds.length} of ${m.gate.requiredStoreIds.length} stores have a verified shelf photo inside the promotion window.`,
        ...blocked.map((b) => `${b.name}: no photo${b.visit !== undefined && b.visit.status === "missed" ? `; the planned visit on ${formatDate(b.visit.scheduledFor)} was missed` : ""}.`)
      ],
      sentence: `No proof of display for ${join(blocked.map((b) => b.name))}: there is no shelf photo from ${blocked.length === 1 ? "this store" : "these stores"} inside the promotion window and the planned ${blocked.length === 1 ? "visit was" : "visits were"} missed. Verified photos exist for the other ${plural(m.gate.verifiedStoreIds.length, "store", "stores")}.`
    };
  }
  if (!m.calc.withinTolerance && m.calc.variance > 0) {
    const amount = Math.min(open, m.calc.variance);
    return {
      ...base,
      amount,
      accept: open - amount,
      reason: "over_claim",
      storeIds: [],
      facts: [`${aed(line.claimedAmount)} claimed; ${aed(m.calc.expectedAmount)} calculated (${m.calc.working}).`],
      sentence: `${aed(line.claimedAmount)} is claimed; the agreed terms support ${aed(m.calc.expectedAmount)}.`
    };
  }
  return null;
}

/** Everything on the claim the rules say should be disputed, and the letter; null when nothing is disputable. */
export function draftDispute(w: ClaimSlice, claimId: string, asOf: string, analyst: { name: string; title: string }): DisputeDraft | null {
  const claim = w.claims.find((c) => c.id === claimId);
  if (claim === undefined || claim.status === "void") return null;
  const lines = w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo);
  const items = lines.map((l) => itemFor(w, l.id)).filter((x): x is DisputeItem => x !== null);
  if (items.length === 0) return null;
  const partner = w.retailPartners.find((p) => p.id === claim.partnerId);
  const promotion = w.promotions.find((p) => p.id === claim.promotionId);
  const contactName = personName(w.people, partner?.contactId ?? null);
  const slaDays = w.policies[0]?.disputeSlaDays ?? 10;
  const total = items.reduce((a, x) => a + x.amount, 0);
  const acceptTotal = items.reduce((a, x) => a + x.accept, 0);
  const acceptedBefore = lines.reduce((a, l) => a + l.acceptedAmount, 0);
  const letter = [
    `Dear ${contactName},`,
    "",
    `We have reviewed deduction note ${claim.id}${promotion !== undefined ? ` for ${promotion.name}` : ""}. We accept ${aed(acceptedBefore + acceptTotal)} of the ${aed(claim.documentTotal)} claimed and dispute ${aed(total)}:`,
    "",
    ...items.map((x, i) => `${i + 1}. Line ${x.lineNo}, ${x.description}: ${aed(x.amount)}. ${x.sentence}`),
    "",
    `Reply within ${slaDays} days with evidence for any line you believe is due, or confirm the deductions to be reversed.`,
    "",
    "Regards,",
    analyst.name,
    `${analyst.title}, Crescent Bay Distribution`
  ].join("\n");
  return { claimId, partnerName: partner?.name ?? claim.partnerId, contactName, items, total, acceptTotal, acceptedBefore, slaDays, replyBy: toDubaiIso(Date.parse(asOf) + slaDays * DAY_MS), letter };
}

/**
 * Sends the dispute: for each line, accept its proven part, raise the dispute with the letter as its first message,
 * then move the card to "With retailer". Writes run one after another (spec §6: never Promise.all on writes).
 */
export async function sendDispute(s: Services, draft: DisputeDraft, items: readonly DisputeItem[], letter: string, by: Actor): Promise<string[]> {
  const ids: string[] = [];
  for (const x of items) {
    if (x.accept > 0) await s.claims.decideLine({ lineId: x.lineId, action: "accept", amount: x.accept, by, note: "Proven part accepted" });
    const { dispute } = await s.claims.decideLine({ lineId: x.lineId, action: "dispute", amount: x.amount, by, note: letter, dispute: { reason: x.reason, storeIds: x.storeIds, slaDays: draft.slaDays } });
    if (dispute !== null) {
      await s.disputes.move(dispute.id, "with_retailer", by);
      ids.push(dispute.id);
    }
  }
  return ids;
}
```

`src/screens/claims/DisputeComposer.tsx`:
```tsx
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Send } from "lucide-react";
import { pagePath } from "@/app/roles";
import { actorFor } from "@/app/identity";
import { formatAed, formatDate } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { RulesChip } from "@/ui/signature/Chips";
import { DISPUTE_REASON_LABEL } from "../shared/labels";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { sendDispute, type DisputeDraft } from "./dispute.logic";

/**
 * Inline composer (not a modal): the lines and evidence code picked, a template letter the analyst edits, and the
 * send. The bilingual AI draft is shown as its honest preview until Phase 7.
 */
export function DisputeComposer({ draft, onClose }: { draft: DisputeDraft; onClose: () => void }) {
  const letterId = useId();
  const [included, setIncluded] = useState<Set<string>>(() => new Set(draft.items.map((x) => x.lineId)));
  const [letter, setLetter] = useState(draft.letter);
  const [sent, setSent] = useState<string[] | null>(null);
  const items = draft.items.filter((x) => included.has(x.lineId));
  const total = items.reduce((a, x) => a + x.amount, 0);
  const write = useWrite((s, _: void) => sendDispute(s, draft, items, letter, actorFor("claims")));
  const toggle = (lineId: string) => setIncluded((prev) => {
    const next = new Set(prev);
    if (next.has(lineId)) next.delete(lineId);
    else next.add(lineId);
    return next;
  });
  if (sent !== null) {
    return (
      <Panel title="Dispute sent">
        <div className="space-y-2 text-sm">
          <SavedNote saved={write.saved} error={null} />
          <p>
            {sent.length} {sent.length === 1 ? "dispute is" : "disputes are"} with {draft.partnerName}, reply due within {draft.slaDays} days:{" "}
            {sent.map((id, i) => (
              <span key={id}>
                {i > 0 && ", "}
                <Link to={recordHref("claims", "dispute", id) ?? pagePath("claims", "disputes")} className="font-mono text-xs text-primary hover:underline">
                  {id}
                </Link>
              </span>
            ))}
            .
          </p>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </Panel>
    );
  }
  return (
    <Panel title="Draft dispute" actions={<RulesChip label="Lines and evidence picked by rules" />}>
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Lines to dispute</legend>
          {draft.items.map((x) => (
            <label key={x.lineId} className="flex gap-3 rounded-panel border border-border p-3 text-sm has-[:checked]:border-primary/40">
              <input type="checkbox" checked={included.has(x.lineId)} onChange={() => toggle(x.lineId)} className="mt-1 size-4 accent-[var(--primary)]" />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    Line {x.lineNo}, {x.description}
                  </span>
                  <StatusChip tone="critical">Dispute {formatAed(x.amount, { fils: true })}</StatusChip>
                  <StatusChip>{DISPUTE_REASON_LABEL[x.reason]}</StatusChip>
                  {x.accept > 0 && <StatusChip tone="proof">Accept the proven {formatAed(x.accept, { fils: true })}</StatusChip>}
                </span>
                <ul className="list-disc space-y-0.5 ps-5 text-muted">
                  {x.facts.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={letterId} className="text-sm font-semibold">
              Letter to {draft.contactName}
            </label>
            <RulesChip label="Template, facts inserted by code" />
          </div>
          <textarea id={letterId} value={letter} onChange={(e) => setLetter(e.target.value)} rows={14} className="w-full rounded-control border border-border bg-bg p-3 text-sm leading-relaxed" />
        </div>
        <AiCard title="Bilingual dispute letter" state="preview" connectsIn="Phase 7" />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={<Send />} disabled={items.length === 0 || letter.trim() === ""} loading={write.pending} onClick={() => void write.run(undefined).then(setSent, () => undefined)}>
            Send to {draft.partnerName} · {formatAed(total, { fils: true })}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <span className="text-sm text-muted">Reply due by {formatDate(draft.replyBy)} ({draft.slaDays} days, from the dispute policy)</span>
          <SavedNote saved={null} error={write.error} />
        </div>
      </div>
    </Panel>
  );
}
```

`src/screens/claims/ClaimRecord.tsx`:
```tsx
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileSearch, Gavel } from "lucide-react";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { ROLE_PERSON } from "@/app/identity";
import { formatAed, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { ClaimDocument } from "./ClaimDocument";
import { CLAIM_KEYS, claimRecordView, type ClaimRecordView, type ClaimSlice } from "./claimRecord.logic";
import { DisputeComposer } from "./DisputeComposer";
import { draftDispute, type DisputeDraft } from "./dispute.logic";
import { EvidenceGatePanel } from "./EvidenceGatePanel";
import { MatchRows } from "./MatchRows";
import { SettlementsPanel } from "./SettlementsPanel";

const STATUS = { open: { label: "Open", tone: "attention" }, closed: { label: "Closed", tone: "proof" }, void: { label: "Void", tone: "neutral" } } as const;

function Body({ v, w }: { v: ClaimRecordView; w: ClaimSlice }) {
  const { role } = useSession();
  const asOf = useAsOf();
  const people = w.people;
  const [open, setOpen] = useState<DisputeDraft | null>(null);
  const draft = useMemo(() => {
    const me = w.people.find((p) => p.id === ROLE_PERSON.claims);
    return role === "claims" && me !== undefined ? draftDispute(w, v.claim.id, asOf, { name: me.name, title: me.title }) : null;
  }, [w, v.claim.id, asOf, role]);
  const openComposer = () => {
    setOpen(draft);
    window.requestAnimationFrame(() => document.getElementById("dispute-composer")?.scrollIntoView({ block: "start" }));
  };
  const promoHref = v.promotion === null ? null : recordHref(role, "promotion", v.promotion.id);
  const photoLines = v.lines.filter((l) => l.stores !== null);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            <span className="font-mono">{v.claim.id}</span> · {v.partnerName}
          </>
        }
        chips={
          <>
            <StatusChip tone={STATUS[v.claim.status].tone}>{STATUS[v.claim.status].label}</StatusChip>
            {role !== "claims" && <StatusChip>View only</StatusChip>}
          </>
        }
        actions={
          draft !== null && open === null ? (
            <Button variant="primary" icon={<Gavel />} onClick={openComposer}>
              Draft dispute · {formatAed(draft.total, { fils: true })}
            </Button>
          ) : undefined
        }
        meta={
          <>
            Received {formatDateTime(v.claim.receivedAt)} · {v.lines.length} lines ·{" "}
            {v.promotion === null ? (
              "promotion not identified"
            ) : promoHref !== null ? (
              <Link to={promoHref} className="text-primary hover:underline">
                {v.promotion.name}
              </Link>
            ) : (
              v.promotion.name
            )}
          </>
        }
      />
      <StatStrip
        label="Claim position"
        stats={[
          { label: "Claimed", value: formatAed(v.totals.claimed) },
          { label: "Accepted", value: formatAed(v.totals.accepted), note: `${formatAed(v.totals.settled)} settled` },
          { label: "Disputed", value: formatAed(v.totals.disputed), note: "Open with the retailer" },
          { label: "Recovered", value: formatAed(v.totals.recovered), note: `${formatAed(v.totals.writtenOff)} written off` },
          { label: "Undecided", value: formatAed(v.totals.undecided), note: v.totals.undecided > 0 ? "Awaiting a decision" : "Every line decided" }
        ]}
      />
      {open !== null && (
        <div id="dispute-composer" className="scroll-mt-4">
          <DisputeComposer draft={open} onClose={() => setOpen(null)} />
        </div>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <ClaimDocument v={v} />
          <SettlementsPanel v={v} role={role} people={people} />
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <MatchRows
            v={v}
            role={role}
            disputeAction={(l) =>
              draft?.items.some((x) => x.lineId === l.line.id) === true ? (
                <Button size="sm" icon={<Gavel />} onClick={openComposer}>
                  Draft dispute
                </Button>
              ) : null
            }
          />
          {photoLines.map((l) => (
            <EvidenceGatePanel key={l.line.id} line={l} people={people} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Reconcile (the claim record): document left, match rows right, the evidence gate and the settlements (Act 2). */
export default function ClaimRecord({ id }: { id: string }) {
  const slice = useWorldSlice(CLAIM_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: claimRecordView(slice.data, id), w: slice.data }), [slice.data, id]);
  const { role } = useSession();
  return (
    <Loaded slice={{ ...slice, data: view }} label="This claim" skeleton={<PageSkeleton />}>
      {({ v, w }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState
              icon={<FileSearch />}
              title={`Claim ${id} was not found`}
              body="It may have a different document number. The inbox lists every document the agents read."
              action={
                <Link to={pagePath(role, role === "claims" ? "inbox" : "money-trail")} className="text-primary underline">
                  {role === "claims" ? "Back to the inbox" : "Back to Money trail"}
                </Link>
              }
            />
          </div>
        ) : (
          <Body v={v} w={w} />
        )
      }
    </Loaded>
  );
}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/claims/dispute.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 480 passed (5 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/dispute-draft.spec.ts`
Expected: 4 passed.

Run: `npx playwright test`
Expected: 48 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/dispute-draft.spec.ts src/screens/claims/ClaimRecord.tsx src/screens/claims/DisputeComposer.tsx src/screens/claims/dispute.logic.test.ts src/screens/claims/dispute.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): draft dispute with rule-picked lines and evidence, a template letter and the AI drafter's preview" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Disputes board and the analyst's dispute record (Act 2 board, Act 3 analyst side)

The board (a Kissflow Board in Phase 6): Raised → With retailer → Responded → Resolved / Written off, an SLA clock on every open card, value per column, and a keyboard-reachable Move menu between open columns. The dispute record shows the thread, our case recomputed now by the evidence gate, the partner's photos that need a person's check (dates checked by rules; the AI photo check connects in Phase 7), and a resolution proposed from the evidence (Motor City proven → 24,000 recovered, 12,000 accepted). Claim-pack disputes point to their pack.

**Files:**
- Create: `app/src/screens/shared/disputeView.logic.ts`, `app/src/screens/shared/Thread.tsx`, `app/src/screens/claims/disputes.logic.ts`, `app/src/screens/claims/disputes.logic.test.ts`, `app/src/screens/claims/disputeRecord.logic.ts`, `app/src/screens/claims/disputeRecord.logic.test.ts`, `app/src/screens/claims/DisputesBoard.tsx`, `app/src/screens/claims/DisputeRecord.tsx`, `app/e2e/disputes.spec.ts`
- Replace in full: `app/src/app/pages.ts`

**Interfaces:**
- Consumes: `OPEN_DISPUTE` (Task 4); `slaClock`, labels, `recordHref`, `useWrite`, `SavedNote`, `actorFor`, `ROLE_PERSON`, `actorName` (Task 1); `EvidenceCard` (Task 6); 2C `capturedInWindow`, `matchClaimLine`, `effectiveState`, `EvidenceGateResult`; Radix DropdownMenu.
- Produces:
  - `src/screens/shared/disputeView.logic.ts`: `DISPUTE_KEYS`, `DisputeSlice`, `ThreadEntry`, `DisputedStore`, `DisputeView`, `disputeView(w, id, asOf): DisputeView | null`
  - `src/screens/shared/Thread.tsx`: `Thread({ entries, people })`
  - `src/screens/claims/disputes.logic.ts`: `BOARD_KEYS`, `BoardCard`, `BoardColumn`, `disputeBoard(w, asOf)`, `moveTargets(dispute)`
  - `src/screens/claims/disputeRecord.logic.ts`: `Proposal`, `photosAwaitingCheck(v)` (photos with no override yet), `resolveProposal(v): Proposal | null` (parts in whole fils)
  - `PAGES["claims/disputes"]`, `RECORD_PAGES["claims/disputes"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/claims/disputes.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { disputeBoard, moveTargets } from "./disputes.logic";

describe("disputeBoard", () => {
  const w = buildSeedWorld();
  const board = disputeBoard(w, DEMO_DESIGN_NOW);
  it("puts every dispute in its column, with the value per column", () => {
    expect(board.map((c) => [c.label, c.cards.map((x) => x.dispute.id)])).toEqual([
      ["Raised", ["DSP-2026-030"]],
      ["With retailer", ["DSP-2026-027"]],
      ["Responded", ["DSP-2026-029"]],
      ["Resolved", ["DSP-2026-024"]],
      ["Written off", ["DSP-2026-028"]]
    ]);
    expect(board.reduce((a, c) => a + c.total, 0)).toBe(w.disputes.reduce((a, d) => a + d.amount, 0));
  });
  it("runs an SLA clock on open cards only, and names the other party", () => {
    const withRetailer = board[1].cards[0];
    expect([withRetailer.party, withRetailer.clock?.tone, withRetailer.subject]).toEqual(["Palmgate Hypermarkets", "critical", "DN-PG-2263-L1"]);
    expect(board[2].cards[0]).toMatchObject({ party: "Verdalia Personal Care", subject: "CP-2026-013" });
    expect(board[3].cards[0].clock).toBeNull();
  });
  it("moves open cards between open columns only", () => {
    const d = (id: string) => w.disputes.find((x) => x.id === id) ?? w.disputes[0];
    expect(moveTargets(d("DSP-2026-030"))).toEqual(["with_retailer", "responded"]);
    expect(moveTargets(d("DSP-2026-024"))).toEqual([]);
  });
});
```

`src/screens/claims/disputeRecord.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { disputeView } from "../shared/disputeView.logic";
import { draftDispute, sendDispute } from "./dispute.logic";
import { photosAwaitingCheck, resolveProposal } from "./disputeRecord.logic";

const mariam = { kind: "human" as const, personId: "ps-mariam" };
const faisal = { kind: "human" as const, personId: "ps-faisal" };

async function afterAct2() {
  const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  const draft = draftDispute(svc.debugWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, { name: "Mariam Saleh", title: "Trade Finance Analyst" });
  if (draft === null) throw new Error("nothing to dispute");
  await sendDispute(svc, draft, draft.items, draft.letter, mariam);
  return svc;
}

describe("the analyst's dispute record", () => {
  it("proposes recovering the whole duplicate and every store still without a photo", async () => {
    const svc = await afterAct2();
    const dup = disputeView(svc.debugWorld(), "DSP-2026-032", DEMO_DESIGN_NOW);
    const gate = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(dup?.duplicateOf).toMatchObject({ lineId: "DN-PG-2244-L1", claimId: "DN-PG-2244", settlementId: "STL-2026-0306" });
    expect(dup && resolveProposal(dup)).toMatchObject({ recovered: 22_800, accepted: 0 });
    expect(gate?.letter?.startsWith("Dear Faisal Qureshi,")).toBe(true);
    expect(gate && resolveProposal(gate)).toMatchObject({ recovered: 36_000, accepted: 0 });
  });
  it("after Act 3's photo for Motor City is confirmed, proposes 24,000 recovered and 12,000 accepted", async () => {
    const svc = await afterAct2();
    const store = svc.debugWorld().stores.find((s) => s.id === "st-pg-motor-city");
    const ev = await svc.execution.addEvidence({ visitId: null, promotionId: "PRM-2026-0142", storeId: "st-pg-motor-city", capturedBy: { kind: "retailer", personId: "ps-faisal" }, capturedAt: "2026-07-06T12:00:00+04:00", lat: 0, lng: 0, geofence: "unknown", photo: { kind: "illustration", seed: "motor-city.jpg", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null }, faisal);
    await svc.disputes.respond("DSP-2026-031", { by: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: ev.id });
    let v = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(v && photosAwaitingCheck(v).map((t) => [t.storeName, t.inWindow])).toEqual([[store?.name, true]]);
    await svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-mariam", check: "display", state: "pass", note: "Display visible on the partner's photo" });
    v = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(v && photosAwaitingCheck(v)).toEqual([]);
    expect(v && resolveProposal(v)).toMatchObject({ recovered: 24_000, accepted: 12_000, writtenOff: 0 });
  });
  it("leaves claim-pack disputes to the claim pack", async () => {
    const svc = await afterAct2();
    const pack = disputeView(svc.debugWorld(), "DSP-2026-029", DEMO_DESIGN_NOW);
    expect(pack?.pack?.id).toBe("CP-2026-013");
    expect(pack && resolveProposal(pack)).toBeNull();
  });
  it("never offers a photo for a second check: the services keep one override per photo", async () => {
    const svc = await afterAct2();
    const ev = await svc.execution.addEvidence({ visitId: null, promotionId: "PRM-2026-0142", storeId: "st-pg-motor-city", capturedBy: { kind: "retailer", personId: "ps-faisal" }, capturedAt: "2026-07-06T12:00:00+04:00", lat: 0, lng: 0, geofence: "unknown", photo: { kind: "illustration", seed: "motor-city.jpg", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null }, faisal);
    await svc.disputes.respond("DSP-2026-031", { by: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: ev.id });
    await svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-mariam", check: "display", state: "warn", note: "Too dark to tell" });
    const v = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
    expect(v && photosAwaitingCheck(v)).toEqual([]);
    await expect(svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-mariam", check: "display", state: "pass", note: "Second look" })).rejects.toThrow("This photo already has an override.");
    expect(v && resolveProposal(v)).toMatchObject({ recovered: 36_000, accepted: 0 });
  });
});
```

`e2e/disputes.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the disputes board shows five columns with SLA clocks, and a card moves by keyboard", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/disputes");
  for (const col of ["Raised", "With retailer", "Responded", "Resolved", "Written off"]) await expect(page.getByRole("region", { name: col, exact: true })).toBeVisible();
  const withRetailer = page.getByRole("region", { name: "With retailer", exact: true });
  await expect(withRetailer.getByText("Overdue by 4 days")).toBeVisible();
  await page.getByRole("button", { name: "Move DSP-2026-030" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Move to With retailer" }).focus();
  await page.keyboard.press("Enter");
  await expect(withRetailer.getByText("DSP-2026-030")).toBeVisible();
  await expect(page.getByRole("region", { name: "Raised", exact: true }).getByText("No disputes here.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a dispute record proposes a resolution from the evidence, and resolving it closes the card", async ({ page }) => {
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-027");
  await expect(page.getByRole("heading", { level: 2, name: /DSP-2026-027 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Dispute thread" })).toContainText("30 sessions claimed; 28 were planned and evidenced.");
  await page.getByRole("button", { name: "Resolve: AED 2,200 recovered, AED 0 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toContainText("Recovered AED 2,200");
  await page.goto("/?as=claims#/claims/disputes");
  await expect(page.getByRole("region", { name: "Resolved", exact: true }).getByText("DSP-2026-027")).toBeVisible();
});

test("a claim-pack dispute points to its claim pack instead of resolving here", async ({ page }) => {
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-029");
  await expect(page.getByRole("link", { name: "Claim pack CP-2026-013" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resolve" })).toHaveCount(0);
});

for (const width of [1280, 390]) {
  test(`the board and a dispute record fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/disputes");
    await expect(page.getByText("DSP-2026-030")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
    await page.goto("/?as=claims#/claims/disputes/DSP-2026-027");
    await expect(page.getByRole("region", { name: "Resolve" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/claims/disputes.logic.test.ts src/screens/claims/disputeRecord.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./disputes.logic"` and `"./disputeRecord.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/shared/disputeView.logic.ts`:
```ts
// One dispute as both sides see it (the analyst's record and the retail partner's response): the thread, any
// photos attached to it, and the evidence gate on the disputed line recomputed now by the 2C engines.
import { capturedInWindow, matchClaimLine, type EvidenceGateResult } from "@/domain/engines";
import type { Claim, ClaimLine, ClaimPack, Dispute, Evidence, Promotion, World } from "@/domain/types";
import { OPEN_DISPUTE } from "../claims/desk.logic";
import { actorName } from "./people";
import { slaClock, type SlaClock } from "./sla";

export const DISPUTE_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "settlements", "disputes",
  "stores", "storeVisits", "retailPartners", "principals", "people", "claimPacks"
] as const;
export type DisputeSlice = Pick<World, (typeof DISPUTE_KEYS)[number]>;

export interface ThreadEntry {
  at: string;
  actorName: string;
  side: "distributor" | "external" | "agent";
  body: string;
  evidence: Evidence | null;
  storeName: string | null;
  /** Rules: whether an attached photo was taken inside the promotion window. */
  inWindow: boolean | null;
}

export interface DisputedStore {
  storeId: string;
  name: string;
  /** Proven now by a verified photo (after any confirmed counter-evidence). */
  verifiedNow: boolean;
  missedOn: string | null;
  /** The partner's own photo for the store, if one is attached. */
  counterPhoto: Evidence | null;
}

export interface DisputeView {
  dispute: Dispute;
  party: string;
  open: boolean;
  clock: SlaClock | null;
  claim: Claim | null;
  line: ClaimLine | null;
  pack: ClaimPack | null;
  promotion: Promotion | null;
  /** The distributor's letter: the first message when the distributor raised it. */
  letter: string | null;
  thread: ThreadEntry[];
  gate: EvidenceGateResult | null;
  stores: DisputedStore[];
  duplicateOf: { lineId: string; claimId: string; retailerRef: string; settlementId: string | null } | null;
}

export function disputeView(w: DisputeSlice, id: string, asOf: string): DisputeView | null {
  const d = w.disputes.find((x) => x.id === id);
  if (d === undefined) return null;
  const line = w.claimLines.find((l) => l.id === d.claimLineId) ?? null;
  const claim = w.claims.find((c) => c.id === (d.claimId ?? line?.claimId)) ?? null;
  const pack = w.claimPacks.find((p) => p.id === d.claimPackId) ?? null;
  const promotion = w.promotions.find((p) => p.id === (line?.promotionId ?? pack?.promotionIds[0])) ?? null;
  const side = (m: Dispute["thread"][number]): ThreadEntry["side"] => (m.actor.kind === "agent" ? "agent" : w.people.find((p) => p.id === (m.actor as { personId: string }).personId)?.orgKind === "distributor" ? "distributor" : "external");
  const thread = d.thread.map((m) => {
    const ev = w.evidence.find((e) => e.id === m.evidenceId) ?? null;
    return { at: m.at, actorName: actorName(w.people, m.actor), side: side(m), body: m.body, evidence: ev, storeName: ev === null ? null : (w.stores.find((s) => s.id === ev.storeId)?.name ?? ev.storeId), inWindow: ev === null || promotion === null ? null : capturedInWindow(ev.capturedAt, promotion) };
  });
  const match = line === null ? null : matchClaimLine(w, line.id);
  const verified = new Set(match?.gate.verifiedStoreIds ?? []);
  const counter = thread.filter((t) => t.side === "external" && t.evidence !== null).map((t) => t.evidence as Evidence);
  const stores = d.storeIds.map((storeId) => {
    const visit = w.storeVisits.filter((v) => v.promotionId === promotion?.id && v.storeId === storeId).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))[0];
    return { storeId, name: w.stores.find((s) => s.id === storeId)?.name ?? storeId, verifiedNow: verified.has(storeId), missedOn: visit?.status === "missed" ? visit.scheduledFor : null, counterPhoto: counter.find((e) => e.storeId === storeId) ?? null };
  });
  const dupLine = match === null || match.duplicateOfLineId === null ? null : (w.claimLines.find((l) => l.id === match.duplicateOfLineId) ?? null);
  const party = d.partnerId !== null ? (w.retailPartners.find((p) => p.id === d.partnerId)?.name ?? d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner");
  return {
    dispute: d,
    party,
    open: OPEN_DISPUTE.has(d.status),
    clock: OPEN_DISPUTE.has(d.status) ? slaClock(d.slaDueAt, asOf) : null,
    claim,
    line,
    pack,
    promotion,
    letter: thread[0]?.side === "distributor" ? thread[0].body : null,
    thread,
    gate: match?.gate ?? null,
    stores,
    duplicateOf:
      dupLine === null
        ? null
        : { lineId: dupLine.id, claimId: dupLine.claimId, retailerRef: dupLine.retailerRef, settlementId: w.settlements.find((s) => s.status !== "reversed" && s.allocations.some((a) => a.lineId === dupLine.id))?.id ?? null }
  };
}
```

`src/screens/shared/Thread.tsx`:
```tsx
import type { Person } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import type { ThreadEntry } from "./disputeView.logic";
import { EvidenceCard } from "./EvidenceCard";

/** A dispute's messages in order, each with its author's side, and any photo with the rules check on its date. */
export function Thread({ entries, people }: { entries: ThreadEntry[]; people: readonly Person[] }) {
  return (
    <ol aria-label="Dispute thread" className="space-y-3">
      {entries.map((t, i) => (
        <li key={`${t.at}-${i}`} className={cn("space-y-2 rounded-panel border p-3 text-sm", t.side === "external" ? "border-primary/25 bg-primary-soft/40" : "border-border")}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{t.actorName}</span>
            <StatusChip>{t.side === "external" ? "Other party" : t.side === "agent" ? "Agent" : "Crescent Bay"}</StatusChip>
            <span className="ms-auto text-xs text-muted tabular-nums">{formatDateTime(t.at)}</span>
          </div>
          <p className="whitespace-pre-line leading-relaxed">{t.body}</p>
          {t.evidence !== null && (
            <div className="grid gap-2 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
              <EvidenceCard evidence={t.evidence} storeName={t.storeName ?? ""} people={people} />
              <div className="space-y-1.5 text-sm">
                <RulesChip label="Rules checks" />
                <p>{t.inWindow === true ? "Taken inside the promotion window." : t.inWindow === false ? "Taken outside the promotion window." : "No promotion window to check against."}</p>
                <p>{t.evidence.geofence === "unknown" ? "No location on an uploaded file, so the geofence cannot be checked." : t.evidence.geofence === "inside" ? "Taken at the store (geofence)." : "Taken away from the store (geofence)."}</p>
              </div>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
```

`src/screens/claims/disputes.logic.ts`:
```ts
// The Disputes board (a Kissflow Board in Phase 6): five columns, SLA clocks computed now, value per column.
import { DISPUTE_STATUSES, type Dispute, type DisputeStatus, type World } from "@/domain/types";
import { DISPUTE_STATUS_LABEL } from "../shared/labels";
import { slaClock, type SlaClock } from "../shared/sla";
import { OPEN_DISPUTE } from "./desk.logic";

export const BOARD_KEYS = ["disputes", "retailPartners", "principals"] as const;
export type BoardSlice = Pick<World, (typeof BOARD_KEYS)[number]>;

export interface BoardCard {
  dispute: Dispute;
  party: string;
  /** What the dispute is about: a claim line or a claim pack. */
  subject: string;
  /** Open disputes only. */
  clock: SlaClock | null;
}

export interface BoardColumn {
  status: DisputeStatus;
  label: string;
  total: number;
  cards: BoardCard[];
}

/** Open columns list the soonest reply first; closed columns the latest resolution first. */
export function disputeBoard(w: BoardSlice, asOf: string): BoardColumn[] {
  const party = (d: Dispute) => (d.partnerId !== null ? (w.retailPartners.find((p) => p.id === d.partnerId)?.name ?? d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner"));
  return DISPUTE_STATUSES.map((status) => {
    const open = OPEN_DISPUTE.has(status);
    const cards = w.disputes
      .filter((d) => d.status === status)
      .sort((a, b) => (open ? a.slaDueAt.localeCompare(b.slaDueAt) : (b.resolvedAt ?? "").localeCompare(a.resolvedAt ?? "")) || a.id.localeCompare(b.id))
      .map((d) => ({ dispute: d, party: party(d), subject: d.claimLineId ?? d.claimPackId ?? "", clock: open ? slaClock(d.slaDueAt, asOf) : null }));
    return { status, label: DISPUTE_STATUS_LABEL[status], total: cards.reduce((a, c) => a + c.dispute.amount, 0), cards };
  });
}

/** The open columns a card can move to by hand; closing a dispute is Resolve, on its record. */
export function moveTargets(d: Dispute): DisputeStatus[] {
  return OPEN_DISPUTE.has(d.status) ? (["raised", "with_retailer", "responded"] as DisputeStatus[]).filter((s) => s !== d.status) : [];
}
```

`src/screens/claims/disputeRecord.logic.ts`:
```ts
// The analyst's side of a dispute: which photos still need a person's check (the AI photo check arrives in Phase 7)
// and the resolution the evidence now supports, computed from the 2C evidence gate.
import { effectiveState } from "@/domain/engines";
import type { ThreadEntry, DisputeView } from "../shared/disputeView.logic";

export interface Proposal {
  recovered: number;
  accepted: number;
  writtenOff: number;
  basis: string;
}

const toFils = (x: number) => Math.round(x * 100) / 100;

/**
 * Photos the other party attached whose display check has not been decided yet. A photo takes one override only
 * (the services refuse a second: "This photo already has an override."), so an overridden photo is never offered again.
 */
export function photosAwaitingCheck(v: DisputeView): ThreadEntry[] {
  return v.thread.filter((t) => t.side === "external" && t.evidence !== null && t.evidence.override === null && effectiveState(t.evidence, "display") !== "pass" && effectiveState(t.evidence, "display") !== "fail");
}

/** What the evidence now supports for an open line dispute; null for claim-pack disputes and closed ones. */
export function resolveProposal(v: DisputeView): Proposal | null {
  const d = v.dispute;
  if (!v.open || d.claimLineId === null) return null;
  if (d.reason === "duplicate" || v.duplicateOf !== null) {
    return { recovered: d.amount, accepted: 0, writtenOff: 0, basis: "The line repeats an earlier deduction, so nothing is due on it." };
  }
  if (d.reason === "missing_evidence" && v.gate !== null && v.stores.length > 0) {
    const proven = v.stores.filter((s) => s.verifiedNow);
    // Whole fils, so the three parts add up to the dispute exactly (the services compare in fils).
    const accepted = toFils(Math.min(d.amount, proven.length * v.gate.perStoreAmount));
    const still = v.stores.filter((s) => !s.verifiedNow).map((s) => s.name);
    return {
      recovered: toFils(d.amount - accepted),
      accepted,
      writtenOff: 0,
      basis:
        proven.length === 0
          ? `No disputed store has a verified photo yet, so the whole amount is recovered.`
          : `${proven.map((s) => s.name).join(", ")} ${proven.length === 1 ? "now has" : "now have"} a verified photo${still.length > 0 ? `; ${still.join(", ")} still ${still.length === 1 ? "has" : "have"} none` : ""}.`
    };
  }
  return { recovered: d.amount, accepted: 0, writtenOff: 0, basis: "No new evidence changes the calculation." };
}
```

`src/screens/claims/DisputesBoard.tsx`:
```tsx
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { MoveRight } from "lucide-react";
import { pagePath } from "@/app/roles";
import { actorFor } from "@/app/identity";
import type { DisputeStatus } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { DISPUTE_REASON_LABEL, DISPUTE_STATUS_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { useWrite } from "../shared/useWrite";
import { BOARD_KEYS, disputeBoard, moveTargets, type BoardCard } from "./disputes.logic";

function MoveMenu({ card }: { card: BoardCard }) {
  const write = useWrite((s, to: DisputeStatus) => s.disputes.move(card.dispute.id, to, actorFor("claims")));
  const targets = moveTargets(card.dispute);
  if (targets.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Menu.Root>
        <Menu.Trigger aria-label={`Move ${card.dispute.id}`} className="inline-flex h-7 items-center gap-1.5 rounded-control border border-border px-2 text-xs hover:bg-surface">
          <MoveRight className="size-3.5" aria-hidden /> Move
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="start" sideOffset={4} className="z-50 min-w-44 rounded-panel border border-border bg-bg p-1 text-sm text-ink shadow-popover">
            {targets.map((t) => (
              <Menu.Item key={t} onSelect={() => void write.run(t).catch(() => undefined)} className="cursor-pointer rounded-control px-2 py-1.5 outline-none data-[highlighted]:bg-surface">
                Move to {DISPUTE_STATUS_LABEL[t]}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function Card({ card }: { card: BoardCard }) {
  const d = card.dispute;
  return (
    <li className="space-y-2 rounded-panel border border-border bg-bg p-3 text-sm">
      <Link to={recordHref("claims", "dispute", d.id) ?? pagePath("claims", "disputes")} className="block space-y-1 rounded-control hover:text-primary">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-xs">{d.id}</span>
          <span className="whitespace-nowrap font-semibold tabular-nums">{formatAed(d.amount)}</span>
        </span>
        <span className="block font-medium">{card.party}</span>
        <span className="block truncate font-mono text-xs text-muted">{card.subject}</span>
      </Link>
      <div className="flex flex-wrap gap-1">
        <StatusChip>{DISPUTE_REASON_LABEL[d.reason]}</StatusChip>
        {card.clock !== null && <StatusChip tone={card.clock.tone}>{card.clock.label}</StatusChip>}
        {d.outcome !== null && d.outcome.recovered > 0 && <StatusChip tone="proof">Recovered {formatAed(d.outcome.recovered)}</StatusChip>}
      </div>
      <MoveMenu card={card} />
    </li>
  );
}

/** Disputes as a board: Raised → With retailer → Responded → Resolved / Written off, with SLA clocks (Act 2, 3). */
export default function DisputesBoard() {
  const slice = useWorldSlice(BOARD_KEYS);
  const asOf = useAsOf();
  const board = useMemo(() => (slice.data === undefined ? undefined : disputeBoard(slice.data, asOf)), [slice.data, asOf]);
  const open = board?.slice(0, 3).reduce((a, c) => a + c.cards.length, 0) ?? 0;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Disputes" meta={board === undefined ? "Loading the board" : `${open} open · reply clocks from the dispute policy`} />
      <Loaded slice={{ ...slice, data: board }} label="The disputes board" skeleton={<Skeleton className="h-64 w-full" />}>
        {(cols) => (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {cols.map((c) => (
              <section key={c.status} aria-label={c.label} className="min-w-0 space-y-2 rounded-panel bg-surface p-2">
                <header className="flex items-baseline justify-between gap-2 px-1">
                  <h2 className="text-sm font-semibold">
                    {c.label} <span className="font-normal text-muted tabular-nums">· {c.cards.length}</span>
                  </h2>
                  <span className="text-xs text-muted tabular-nums">{formatAed(c.total, { compact: true })}</span>
                </header>
                {c.cards.length === 0 ? (
                  <p className="px-1 py-3 text-xs text-muted">No disputes here.</p>
                ) : (
                  <ul className="space-y-2">
                    {c.cards.map((card) => (
                      <Card key={card.dispute.id} card={card} />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </Loaded>
    </div>
  );
}
```

`src/screens/claims/DisputeRecord.tsx`:
```tsx
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileSearch } from "lucide-react";
import { pagePath } from "@/app/roles";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import type { Person } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { RulesChip } from "@/ui/signature/Chips";
import { DISPUTE_KEYS, disputeView, type DisputeView, type ThreadEntry } from "../shared/disputeView.logic";
import { DISPUTE_REASON_LABEL, DISPUTE_STATUS_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { Thread } from "../shared/Thread";
import { useWrite } from "../shared/useWrite";
import { photosAwaitingCheck, resolveProposal, type Proposal } from "./disputeRecord.logic";

function OurCase({ v }: { v: DisputeView }) {
  if (v.duplicateOf !== null) {
    return (
      <p className="text-sm">
        Repeats <span className="font-mono text-xs">{v.duplicateOf.retailerRef}</span>, already deducted on <span className="font-mono text-xs">{v.duplicateOf.claimId}</span>
        {v.duplicateOf.settlementId !== null && (
          <>
            {" "}
            and settled on <span className="font-mono text-xs">{v.duplicateOf.settlementId}</span>
          </>
        )}
        .
      </p>
    );
  }
  if (v.stores.length === 0) return <p className="text-sm text-muted">No stores named on this dispute.</p>;
  return (
    <ul className="divide-y divide-border rounded-panel border border-border text-sm">
      {v.stores.map((s) => (
        <li key={s.storeId} className="flex flex-wrap items-center gap-2 px-3 py-2">
          <span className="min-w-0 flex-1 font-medium">{s.name}</span>
          {s.verifiedNow ? <StatusChip tone="proof">Verified photo</StatusChip> : <StatusChip tone="critical">No verified photo</StatusChip>}
          {s.missedOn !== null && <span className="text-xs text-muted">Visit missed {formatDate(s.missedOn)}</span>}
        </li>
      ))}
    </ul>
  );
}

function CheckPhoto({ entry }: { entry: ThreadEntry }) {
  const noteId = useId();
  const [note, setNote] = useState("");
  const write = useWrite((s, state: "pass" | "fail") => s.execution.overrideVerdict(entry.evidence?.id ?? "", { byPersonId: ROLE_PERSON.claims, check: "display", state, note }));
  return (
    <div className="space-y-3 rounded-panel border border-attention/40 p-3">
      <p className="text-sm font-medium">
        {entry.storeName}: the display on this photo needs a person's check
      </p>
      <AiCard title="AI photo check" state="preview" connectsIn="Phase 7" />
      <label htmlFor={noteId} className="block text-sm font-medium">
        What you checked
      </label>
      <input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: gondola end with the promotion banner and promoted SKUs visible" className="h-8 w-full rounded-control border border-border bg-bg px-2 text-sm" />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" disabled={note.trim() === ""} loading={write.pending} onClick={() => void write.run("pass").catch(() => undefined)}>
          Display is present
        </Button>
        <Button size="sm" variant="danger" disabled={note.trim() === ""} loading={write.pending} onClick={() => void write.run("fail").catch(() => undefined)}>
          No display on this photo
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function Resolve({ v, proposal }: { v: DisputeView; proposal: Proposal }) {
  const [recovered, setRecovered] = useState(String(proposal.recovered));
  const [accepted, setAccepted] = useState(String(proposal.accepted));
  const [writtenOff, setWrittenOff] = useState(String(proposal.writtenOff));
  const r = Number(recovered) || 0;
  const a = Number(accepted) || 0;
  const wo = Number(writtenOff) || 0;
  const fils = (x: number) => Math.round(x * 100);
  // Compared in fils, as the services do, so 0.1 + 0.2 style sums balance.
  const balanced = fils(r) + fils(a) + fils(wo) === fils(v.dispute.amount) && r >= 0 && a >= 0 && wo >= 0;
  const write = useWrite((s, _: void) => s.disputes.resolve(v.dispute.id, { byPersonId: ROLE_PERSON.claims, recovered: r, accepted: a, writtenOff: wo, note: proposal.basis }));
  const field = (label: string, value: string, set: (x: string) => void) => (
    <label className="block space-y-1 text-sm">
      <span className="text-muted">{label}</span>
      <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ""))} className="h-8 w-full rounded-control border border-border bg-bg px-2 tabular-nums" />
    </label>
  );
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <RulesChip label="Proposed by rules" /> {proposal.basis}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {field("Recovered (AED)", recovered, setRecovered)}
        {field("Accepted (AED)", accepted, setAccepted)}
        {field("Written off (AED)", writtenOff, setWrittenOff)}
      </div>
      {!balanced && <p className="text-sm text-critical-ink">The three amounts must add up to {formatAed(v.dispute.amount, { fils: true })}.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!balanced} loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
          Resolve: {formatAed(r, { fils: true })} recovered, {formatAed(a, { fils: true })} accepted
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function SendToRetailer({ v }: { v: DisputeView }) {
  const write = useWrite((s, _: void) => s.disputes.move(v.dispute.id, "with_retailer", actorFor("claims")));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
        Send to {v.party}
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function Body({ v, people }: { v: DisputeView; people: readonly Person[] }) {
  const d = v.dispute;
  const pending = photosAwaitingCheck(v);
  const proposal = resolveProposal(v);
  const claimHref = v.claim === null ? null : recordHref("claims", "claim", v.claim.id);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            <span className="font-mono">{d.id}</span> · {v.party}
          </>
        }
        chips={
          <>
            <StatusChip tone={v.open ? "attention" : "proof"}>{DISPUTE_STATUS_LABEL[d.status]}</StatusChip>
            <StatusChip>{DISPUTE_REASON_LABEL[d.reason]}</StatusChip>
            {v.clock !== null && <StatusChip tone={v.clock.tone}>{v.clock.label}</StatusChip>}
          </>
        }
        meta={
          <>
            {formatAed(d.amount)} disputed ·{" "}
            {claimHref !== null && v.line !== null ? (
              <Link to={claimHref} className="text-primary hover:underline">
                {v.line.id}
              </Link>
            ) : v.pack !== null ? (
              <Link to={recordHref("claims", "claimPack", v.pack.id) ?? pagePath("claims", "claim-packs")} className="text-primary hover:underline">
                Claim pack {v.pack.id}
              </Link>
            ) : null}
            {v.promotion !== null && ` · ${v.promotion.name}`}
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <Panel title="Thread" className="xl:col-span-7">
          <Thread entries={v.thread} people={people} />
        </Panel>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="Our case" actions={<RulesChip label="Evidence gate, computed now" />}>
            <OurCase v={v} />
          </Panel>
          {pending.length > 0 && (
            <Panel title="Check the partner's photo">
              <div className="space-y-3">
                {pending.map((t, i) => (
                  <CheckPhoto key={`${t.at}-${i}`} entry={t} />
                ))}
              </div>
            </Panel>
          )}
          {d.status === "raised" && (
            <Panel title="Not sent yet">
              <SendToRetailer v={v} />
            </Panel>
          )}
          {proposal !== null && (
            <Panel title="Resolve">
              <Resolve key={`${proposal.recovered}-${proposal.accepted}`} v={v} proposal={proposal} />
            </Panel>
          )}
          {v.pack !== null && v.open && <p className="text-sm text-muted">Claim-pack disputes are settled with the brand owner on the claim pack.</p>}
          {d.outcome !== null && (
            <Panel title="Outcome">
              <div className="space-y-2 text-sm">
                <p className="flex flex-wrap gap-1.5">
                  <StatusChip tone="proof">Recovered {formatAed(d.outcome.recovered)}</StatusChip>
                  <StatusChip>Accepted {formatAed(d.outcome.accepted)}</StatusChip>
                  {d.outcome.writtenOff > 0 && <StatusChip>Written off {formatAed(d.outcome.writtenOff)}</StatusChip>}
                </p>
                {d.outcome.accepted > 0 && claimHref !== null && (
                  <Link to={claimHref} className="text-primary hover:underline">
                    Approve the settlement on {v.claim?.id}
                  </Link>
                )}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

/** One dispute for the Claims Analyst: the thread, our case, the partner's photos to check, and the resolution (Act 3). */
export default function DisputeRecord({ id }: { id: string }) {
  const slice = useWorldSlice(DISPUTE_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: disputeView(slice.data, id, asOf), people: slice.data.people }), [slice.data, id, asOf]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This dispute" skeleton={<PageSkeleton />}>
      {({ v, people }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState icon={<FileSearch />} title={`Dispute ${id} was not found`} body="The board lists every dispute, open and closed." action={<Link to={pagePath("claims", "disputes")} className="text-primary underline">Back to the board</Link>} />
          </div>
        ) : (
          <Body v={v} people={people} />
        )
      }
    </Loaded>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard"))
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputeRecord"))
};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/claims/disputes.logic.test.ts src/screens/claims/disputeRecord.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 487 passed (7 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/disputes.spec.ts`
Expected: 5 passed.

Run: `npx playwright test`
Expected: 53 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/disputes.spec.ts src/app/pages.ts src/screens/claims/DisputeRecord.tsx src/screens/claims/DisputesBoard.tsx src/screens/claims/disputeRecord.logic.test.ts src/screens/claims/disputeRecord.logic.ts src/screens/claims/disputes.logic.test.ts src/screens/claims/disputes.logic.ts src/screens/shared/Thread.tsx src/screens/shared/disputeView.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): disputes board with SLA clocks and the analyst's dispute record with evidence-based resolution" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Retail Partner desk and dispute reply (Act 3, partner side)

Faisal works inside the flow, on his phone: the desk lists what needs his response with deadlines (disputes awaiting his reply, store quantities before the Deadline Shepherd locks the window, terms to accept) and where his claims stand, scoped to Palmgate by the session scope. The dispute page puts Crescent Bay's evidence beside his reply: per store, accept the deduction or send a photo with the date it was taken; anything else, accept or answer in words. The reply text is built by code from his choices. Everything works at 390px with 44px targets.

**Files:**
- Create: `app/src/screens/retail/retail.logic.ts`, `app/src/screens/retail/response.logic.ts`, `app/src/screens/retail/retail.logic.test.ts`, `app/src/screens/retail/PartnerDisputeList.tsx`, `app/src/screens/retail/RetailDesk.tsx`, `app/src/screens/retail/RetailDisputes.tsx`, `app/src/screens/retail/ReplyForm.tsx`, `app/src/screens/retail/RetailDisputeRecord.tsx`, `app/e2e/retail.spec.ts`
- Replace in full: `app/src/app/pages.ts`

**Interfaces:**
- Consumes: `DISPUTE_KEYS`, `disputeView`, `Thread` (Task 8); `OPEN_DISPUTE`, `undecidedAmount` (Task 4); `scopeFor`, `ROLE_PERSON`, `slaClock`, labels, `recordHref`, `useWrite`, `SavedNote`, `StatStrip`, `ProofMark`, `formatAed` with `fils` (Task 1); `dubaiDayStart`, `shiftIso` (`@/lib/time`); `Services` (contract type).
- Produces:
  - `src/screens/retail/retail.logic.ts`: `RETAIL_KEYS`, `RetailSlice`, `visibleToPartner(d, partnerId)`, `PartnerDispute`, `RetailDeskView`, `partnerDisputes(w, asOf, partnerId)`, `retailDeskView(w, asOf, partnerId)`
  - `src/screens/retail/response.logic.ts`: `StoreDecision`, `Reply`, `middayOn(date)` (canonical `YYYY-MM-DDT12:00:00+04:00` via `dubaiDayStart`), `replySummary(v, reply)`, `replyReady(v, reply)`, `sendReply(s, v, reply, by)`
  - `PartnerDisputeList`, `ReplyForm`; `PAGES["retail/desk"]`, `PAGES["retail/disputes"]`, `RECORD_PAGES["retail/disputes"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/retail/retail.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { draftDispute, sendDispute } from "../claims/dispute.logic";
import { resolveProposal } from "../claims/disputeRecord.logic";
import { disputeView } from "../shared/disputeView.logic";
import { middayOn, replyReady, replySummary, sendReply, type Reply } from "./response.logic";
import { partnerDisputes, retailDeskView } from "./retail.logic";

const mariam = { kind: "human" as const, personId: "ps-mariam" };
const faisal = { kind: "human" as const, personId: "ps-faisal" };

async function afterAct2() {
  const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  const draft = draftDispute(svc.debugWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, { name: "Mariam Saleh", title: "Trade Finance Analyst" });
  if (draft === null) throw new Error("nothing to dispute");
  await sendDispute(svc, draft, draft.items, draft.letter, mariam);
  return svc;
}
const view = (svc: Awaited<ReturnType<typeof afterAct2>>, id: string) => {
  const v = disputeView(svc.debugWorld(), id, DEMO_DESIGN_NOW);
  if (v === null) throw new Error(id);
  return v;
};

describe("the partner desk", () => {
  it("puts Act 2's two disputes at the top of Faisal's desk, awaiting his reply, and only Palmgate's records", async () => {
    const svc = await afterAct2();
    const desk = retailDeskView(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-palmgate");
    expect(desk.awaiting.map((d) => [d.dispute.id, d.dispute.amount])).toEqual([["DSP-2026-027", 2_200], ["DSP-2026-031", 36_000], ["DSP-2026-032", 22_800]]);
    expect(desk.disputes.every((d) => d.dispute.partnerId === "rp-palmgate")).toBe(true);
    expect(desk.claims.every((c) => c.claim.partnerId === "rp-palmgate")).toBe(true);
    expect(desk.readiness.map((r) => [r.promotionName, r.stores])).toEqual([["Autumn Crisps Display", 5]]);
    expect(desk.termsToAccept.map((t) => t.promotionName)).toEqual(["National Day Hydration"]);
  });
  it("never shows a dispute the distributor has not sent", async () => {
    const svc = await afterAct2();
    expect(partnerDisputes(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-palmgate").some((d) => d.dispute.status === "raised")).toBe(false);
    expect(partnerDisputes(svc.debugWorld(), DEMO_DESIGN_NOW, "rp-souqline").map((d) => d.dispute.id)).toEqual([]);
  });
});

describe("the dispute reply", () => {
  it("concedes two stores, sends a photo for Motor City and the duplicate, as Act 3 tells it", async () => {
    const svc = await afterAct2();
    const gate = view(svc, "DSP-2026-031");
    const reply: Reply = {
      kind: "stores",
      decisions: [
        { storeId: "st-pg-silicon-oasis", action: "concede" },
        { storeId: "st-pg-motor-city", action: "counter", fileName: "motor-city-gondola.jpg", takenOn: "2026-07-06" },
        { storeId: "st-pg-al-qusais", action: "concede" }
      ]
    };
    expect(replyReady(gate, reply)).toBe(true);
    expect(replySummary(gate, reply)).toBe("We accept the deduction for Palmgate Silicon Oasis and Palmgate Al Qusais (AED 24,000). We attached a photo from our staff for Palmgate Motor City.");
    await sendReply(svc, gate, reply, faisal);
    await sendReply(svc, view(svc, "DSP-2026-032"), { kind: "concede" }, faisal);
    const after = view(svc, "DSP-2026-031");
    expect(after.dispute.status).toBe("responded");
    expect(after.stores.find((s) => s.storeId === "st-pg-motor-city")?.counterPhoto).toMatchObject({ capturedBy: { kind: "retailer" }, geofence: "unknown", source: "rules" });
    expect(view(svc, "DSP-2026-032").thread.at(-1)?.body).toBe("We accept: this line repeats PG-PO-7731, already deducted on DN-PG-2244.");
    // Until a person confirms the display on the photo, the evidence still supports recovering all 36,000.
    expect(resolveProposal(after)).toMatchObject({ recovered: 36_000, accepted: 0 });
  });
  it("is not ready until every store has a decision and every photo a file and a date", async () => {
    const svc = await afterAct2();
    const gate = view(svc, "DSP-2026-031");
    expect(replyReady(gate, { kind: "stores", decisions: [{ storeId: "st-pg-silicon-oasis", action: "concede" }] })).toBe(false);
    expect(replyReady(gate, { kind: "stores", decisions: gate.stores.map((s) => ({ storeId: s.storeId, action: "counter" as const, fileName: "", takenOn: "2026-07-06" })) })).toBe(false);
    // Only a real calendar date: the services refuse a non-canonical date on write.
    expect(replyReady(gate, { kind: "stores", decisions: gate.stores.map((s) => ({ storeId: s.storeId, action: "counter" as const, fileName: "a.jpg", takenOn: "2026-02-30" })) })).toBe(false);
    expect(middayOn("2026-07-06")).toBe("2026-07-06T12:00:00+04:00");
    expect(replyReady(gate, { kind: "note", body: "  " })).toBe(false);
  });
});
```

`e2e/retail.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the partner desk shows what needs Faisal's response, with deadlines, and only Palmgate's records", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=retail#/retail/desk");
  await expect(page.getByRole("heading", { level: 2, name: "What needs your response" })).toBeVisible();
  const disputes = page.getByRole("region", { name: "Disputes awaiting your reply" });
  await expect(disputes.getByText("DSP-2026-027")).toBeVisible();
  await expect(page.getByRole("region", { name: "Store quantities to confirm" })).toContainText("Autumn Crisps Display");
  await expect(page.getByRole("region", { name: "Store quantities to confirm" })).toContainText("Closes in 3 days");
  await expect(page.getByRole("region", { name: "Terms to accept" })).toContainText("National Day Hydration");
  await expect(page.getByText("DF-CLM-0612")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("keyboard: open a dispute, accept the deduction and send the reply", async ({ page }) => {
  await page.goto("/?as=retail#/retail/desk");
  await page.getByRole("region", { name: "Disputes awaiting your reply" }).getByRole("link", { name: /DSP-2026-027/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/retail\/disputes\/DSP-2026-027$/);
  await expect(page.getByText("We accept the deduction of AED 2,200.")).toBeVisible();
  await page.getByRole("button", { name: "Send reply to Crescent Bay" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
});

test("a dispute on another retailer's deduction stays hidden from Palmgate", async ({ page }) => {
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-030");
  await expect(page.getByText("Dispute DSP-2026-030 was not found")).toBeVisible();
});

test.describe("on a 390px phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the desk and a dispute reply fit, with 44px touch targets", async ({ page }) => {
    await page.goto("/?as=retail#/retail/desk");
    await expect(page.getByRole("region", { name: "Disputes awaiting your reply" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
    await page.getByRole("link", { name: /DSP-2026-027/ }).first().click();
    await expect(page.getByRole("link", { name: "All disputes" })).toBeVisible();
    for (const target of [page.getByText("Accept the deduction", { exact: true }), page.getByText("Reply with a note", { exact: true }), page.getByRole("button", { name: "Send reply to Crescent Bay" })]) {
      expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
});

test("the desk fits a 1280px screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-027");
  await expect(page.getByRole("list", { name: "Your disputes" })).toBeVisible();
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/retail/retail.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./response.logic"` and `"./retail.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/retail/retail.logic.ts`:
```ts
// The Retail Partner's view (Faisal, Palmgate): only their own records. The partner comes from the session scope
// (scopeFor in app/identity.ts); Phase 6 takes it from the Kissflow identity.
import type { Claim, Dispute, World } from "@/domain/types";
import { OPEN_DISPUTE, undecidedAmount } from "../claims/desk.logic";
import { DISPUTE_KEYS } from "../shared/disputeView.logic";
import { slaClock, type SlaClock } from "../shared/sla";

export const RETAIL_KEYS = [...DISPUTE_KEYS, "tradeTerms", "storeReadiness", "creditNotes"] as const;
export type RetailSlice = Pick<World, (typeof RETAIL_KEYS)[number]>;


/** Raised disputes are still with the distributor; the partner sees a dispute once it is sent. */
export const visibleToPartner = (d: Dispute, partnerId: string) => d.partnerId === partnerId && d.status !== "raised";

export interface PartnerDispute {
  dispute: Dispute;
  subject: string;
  clock: SlaClock | null;
  awaitingReply: boolean;
}

export interface RetailDeskView {
  partnerName: string;
  disputes: PartnerDispute[];
  awaiting: PartnerDispute[];
  termsToAccept: Array<{ id: string; promotionName: string }>;
  readiness: Array<{ promotionId: string; promotionName: string; stores: number; clock: SlaClock }>;
  claims: Array<{ claim: Claim; settled: number; disputed: number; undecided: number }>;
  settledTotal: number;
  creditNotes: number;
}

export function partnerDisputes(w: RetailSlice, asOf: string, partnerId: string): PartnerDispute[] {
  return w.disputes
    .filter((d) => visibleToPartner(d, partnerId))
    .map((d) => ({ dispute: d, subject: w.claimLines.find((l) => l.id === d.claimLineId)?.description ?? d.claimLineId ?? "", clock: OPEN_DISPUTE.has(d.status) ? slaClock(d.slaDueAt, asOf) : null, awaitingReply: d.status === "with_retailer" }))
    .sort((a, b) => Number(b.awaitingReply) - Number(a.awaitingReply) || Number(OPEN_DISPUTE.has(b.dispute.status)) - Number(OPEN_DISPUTE.has(a.dispute.status)) || a.dispute.slaDueAt.localeCompare(b.dispute.slaDueAt));
}

export function retailDeskView(w: RetailSlice, asOf: string, partnerId: string): RetailDeskView {
  const disputes = partnerDisputes(w, asOf, partnerId);
  const promos = w.promotions.filter((p) => p.partnerId === partnerId);
  const name = (id: string) => promos.find((p) => p.id === id)?.name ?? id;
  const readinessBy = new Map<string, { stores: number; confirmBy: string }>();
  for (const r of w.storeReadiness.filter((x) => promos.some((p) => p.id === x.promotionId) && x.confirmedQty === null && x.confirmBy > asOf)) {
    const cur = readinessBy.get(r.promotionId);
    readinessBy.set(r.promotionId, { stores: (cur?.stores ?? 0) + 1, confirmBy: cur === undefined || r.confirmBy < cur.confirmBy ? r.confirmBy : cur.confirmBy });
  }
  const claims = w.claims.filter((c) => c.partnerId === partnerId && c.status !== "void").sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const live = w.settlements.filter((s) => s.status !== "reversed" && claims.some((c) => c.id === s.claimId));
  return {
    partnerName: w.retailPartners.find((p) => p.id === partnerId)?.name ?? partnerId,
    disputes,
    awaiting: disputes.filter((d) => d.awaitingReply),
    termsToAccept: w.tradeTerms.filter((t) => t.partnerId === partnerId && t.status === "sent").map((t) => ({ id: t.id, promotionName: name(t.promotionId) })),
    readiness: [...readinessBy.entries()].map(([promotionId, r]) => ({ promotionId, promotionName: name(promotionId), stores: r.stores, clock: slaClock(r.confirmBy, asOf) })),
    claims: claims.slice(0, 6).map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      return { claim: c, settled: live.filter((s) => s.claimId === c.id).reduce((a, s) => a + s.amount, 0), disputed: lines.reduce((a, l) => a + l.disputedAmount, 0), undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0) };
    }),
    settledTotal: live.reduce((a, s) => a + s.amount, 0),
    creditNotes: w.creditNotes.filter((cn) => cn.partnerId === partnerId && cn.status === "issued").length
  };
}
```

`src/screens/retail/response.logic.ts`:
```ts
// The retail partner's reply to a dispute (Act 3): per store, concede or send a photo; for anything else, concede
// or reply in words. The reply text is built by code from the choices. Photos are checked by rules for their date
// now and by a person for the display; the AI photo check (F6) arrives in Phase 7.
import type { Actor } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { dubaiDayStart, shiftIso } from "@/lib/time";
import type { Services } from "@/services/contracts";
import type { DisputeView } from "../shared/disputeView.logic";

export type StoreDecision = { storeId: string; action: "concede" } | { storeId: string; action: "counter"; fileName: string; takenOn: string };
export type Reply = { kind: "stores"; decisions: StoreDecision[] } | { kind: "concede" } | { kind: "note"; body: string };

const join = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** A real calendar date from the date input ("2026-02-30" is not). Writes accept only canonical Dubai dates. */
function isCalendarDate(date: string): boolean {
  try {
    dubaiDayStart(date);
    return true;
  } catch {
    return false;
  }
}

/** The partner says the day a photo was taken; it is stored at 12:00 Dubai that day, in canonical form. */
export const middayOn = (date: string): string => shiftIso(dubaiDayStart(date), 12 * 3_600_000);

/** The reply's closing message. No dates: stored text must stay true when the world is re-dated. */
export function replySummary(v: DisputeView, reply: Reply): string {
  if (reply.kind === "note") return reply.body.trim();
  if (reply.kind === "concede") return v.duplicateOf !== null ? `We accept: this line repeats ${v.duplicateOf.retailerRef}, already deducted on ${v.duplicateOf.claimId}.` : `We accept the deduction of ${formatAed(v.dispute.amount, { fils: true })}.`;
  const name = (id: string) => v.stores.find((s) => s.storeId === id)?.name ?? id;
  const conceded = reply.decisions.filter((d) => d.action === "concede").map((d) => name(d.storeId));
  const countered = reply.decisions.filter((d) => d.action === "counter").map((d) => name(d.storeId));
  const per = v.gate?.perStoreAmount ?? 0;
  const parts: string[] = [];
  if (conceded.length > 0) parts.push(`We accept the deduction for ${join(conceded)} (${formatAed(per * conceded.length, { fils: true })}).`);
  if (countered.length > 0) parts.push(`We attached a photo from our staff for ${join(countered)}.`);
  return parts.join(" ");
}

/** A reply is complete when every disputed store has a decision and every photo has a file and a date. */
export function replyReady(v: DisputeView, reply: Reply): boolean {
  if (reply.kind === "note") return reply.body.trim() !== "";
  if (reply.kind === "concede") return true;
  return v.stores.every((s) => reply.decisions.some((d) => d.storeId === s.storeId && (d.action === "concede" || (d.fileName !== "" && isCalendarDate(d.takenOn)))));
}

/**
 * Sends the reply, one write after another: each photo becomes an Evidence record (the partner's, no location on an
 * uploaded file, display not yet checked) posted to the thread, then the closing message.
 */
export async function sendReply(s: Services, v: DisputeView, reply: Reply, by: Actor & { kind: "human" }): Promise<void> {
  if (reply.kind === "stores") {
    for (const d of reply.decisions) {
      if (d.action !== "counter" || v.promotion === null) continue;
      const store = v.stores.find((x) => x.storeId === d.storeId);
      const ev = await s.execution.addEvidence(
        {
          visitId: null,
          promotionId: v.promotion.id,
          storeId: d.storeId,
          capturedBy: { kind: "retailer", personId: by.personId },
          capturedAt: middayOn(d.takenOn),
          lat: 0,
          lng: 0,
          geofence: "unknown",
          photo: { kind: "illustration", seed: d.fileName, display: true, priceTag: "promo", brandHue: 40 },
          verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }],
          source: "rules",
          aiConfidence: null
        },
        by
      );
      await s.disputes.respond(v.dispute.id, { by, body: `Photo from our staff for ${store?.name ?? d.storeId}.`, evidenceId: ev.id });
    }
  }
  await s.disputes.respond(v.dispute.id, { by, body: replySummary(v, reply) });
}
```

`src/screens/retail/PartnerDisputeList.tsx`:
```tsx
import { Link } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { cn } from "@/lib/cn";
import { formatAed } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { DISPUTE_STATUS_LABEL } from "../shared/labels";
import { recordHref } from "../shared/links";
import type { PartnerDispute } from "./retail.logic";

/** The partner's disputes, awaiting-reply first; big rows so they work one-handed on a phone. */
export function PartnerDisputeList({ disputes, selectedId }: { disputes: PartnerDispute[]; selectedId?: string }) {
  return (
    <ul aria-label="Your disputes" className="divide-y divide-border rounded-panel border border-border">
      {disputes.map(({ dispute: d, subject, clock, awaitingReply }) => (
        <li key={d.id}>
          <Link
            to={recordHref("retail", "dispute", d.id) ?? pagePath("retail", "disputes")}
            aria-current={selectedId === d.id ? "page" : undefined}
            className={cn("grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface", selectedId === d.id && "bg-primary-soft")}
          >
            <span className="min-w-0">
              <span className="block font-medium sm:truncate">{subject}</span>
              <span className="block truncate font-mono text-xs text-muted">{d.id}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-semibold tabular-nums">{formatAed(d.amount)}</span>
              {awaitingReply ? <StatusChip tone="attention">Awaiting your reply</StatusChip> : <StatusChip tone={d.status === "resolved" || d.status === "written_off" ? "proof" : "neutral"}>{DISPUTE_STATUS_LABEL[d.status]}</StatusChip>}
            </span>
            {clock !== null && awaitingReply && <span className="col-span-2 text-xs text-muted">{clock.label}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
```

`src/screens/retail/RetailDesk.tsx`:
```tsx
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { PartnerDisputeList } from "./PartnerDisputeList";
import { RETAIL_KEYS, retailDeskView, type RetailDeskView } from "./retail.logic";

function NeedsResponse({ v }: { v: RetailDeskView }) {
  const nothing = v.awaiting.length === 0 && v.termsToAccept.length === 0 && v.readiness.length === 0;
  if (nothing) return <EmptyState icon={<CircleCheck />} title="Nothing needs your response" body="Terms, store quantities and disputes that need you appear here with their deadlines." />;
  return (
    <div className="space-y-5">
      {v.awaiting.length > 0 && (
        <section aria-label="Disputes awaiting your reply" className="space-y-2">
          <h3 className="text-sm font-semibold">Disputes awaiting your reply</h3>
          <PartnerDisputeList disputes={v.awaiting} />
        </section>
      )}
      {v.readiness.length > 0 && (
        <section aria-label="Store quantities to confirm" className="space-y-2">
          <h3 className="text-sm font-semibold">Store quantities to confirm</h3>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.readiness.map((r) => (
              <li key={r.promotionId}>
                <Link to={pagePath("retail", "readiness")} className="flex min-h-11 flex-wrap items-center gap-2 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0 flex-1 font-medium">{r.promotionName}</span>
                  <span className="text-sm text-muted">{r.stores} stores</span>
                  <StatusChip tone={r.clock.tone}>{r.clock.label.replace(/^Due in/, "Closes in")}</StatusChip>
                </Link>
              </li>
            ))}
          </ul>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <AgentChip name="Deadline Shepherd" kind="rules" /> reminds you an hour before and locks the window at the deadline.
          </p>
        </section>
      )}
      {v.termsToAccept.length > 0 && (
        <section aria-label="Terms to accept" className="space-y-2">
          <h3 className="text-sm font-semibold">Terms to accept</h3>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.termsToAccept.map((t) => (
              <li key={t.id}>
                <Link to={pagePath("retail", "terms")} className="flex min-h-11 items-center gap-2 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0 flex-1 font-medium">{t.promotionName}</span>
                  <span className="font-mono text-xs text-muted">{t.id}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Claims({ v }: { v: RetailDeskView }) {
  return (
    <ul aria-label="Your recent claims" className="divide-y divide-border">
      {v.claims.map((c) => (
        <li key={c.claim.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-2.5 text-sm">
          <span className="min-w-0">
            <span className="block font-mono text-xs">{c.claim.id}</span>
            <span className="block text-xs text-muted">Received {formatDate(c.claim.receivedAt)}</span>
          </span>
          <span className="text-end">
            <span className="block whitespace-nowrap font-medium tabular-nums">{formatAed(c.claim.documentTotal)}</span>
            <span className="block text-xs text-muted">
              {c.disputed > 0 ? `${formatAed(c.disputed)} in dispute` : c.undecided > 0 ? `${formatAed(c.undecided)} under review` : c.claim.status === "closed" ? `${formatAed(c.settled)} settled` : `${formatAed(c.settled)} settled so far`}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The partner desk (Faisal): what needs his response, with deadlines, and where his claims stand (Act 3). */
export default function RetailDesk() {
  const slice = useWorldSlice(RETAIL_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : retailDeskView(slice.data, asOf, scopeFor(role, slice.data.people).partnerId ?? "")), [slice.data, asOf, role]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="What needs your response" meta={view === undefined ? "Loading your desk" : `${view.partnerName} · ${view.awaiting.length} ${view.awaiting.length === 1 ? "dispute" : "disputes"} awaiting your reply`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Awaiting your reply", value: String(v.awaiting.length), note: formatAed(v.awaiting.reduce((a, d) => a + d.dispute.amount, 0)), to: pagePath("retail", "disputes") },
              { label: "Settled with you", value: formatAed(v.settledTotal, { compact: true }), note: `${v.creditNotes} credit notes issued` },
              { label: "Terms to accept", value: String(v.termsToAccept.length), to: pagePath("retail", "terms") },
              { label: "Store quantities to confirm", value: String(v.readiness.reduce((a, r) => a + r.stores, 0)), to: pagePath("retail", "readiness") },
              { label: "Open claims", value: String(v.claims.filter((c) => c.claim.status === "open").length), to: pagePath("retail", "claims") }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <Panel title="Needs your response" className="lg:col-span-7">
          <Loaded slice={state} label="What needs your response" skeleton={<Skeleton className="h-40 w-full" />}>
            {(v) => <NeedsResponse v={v} />}
          </Loaded>
        </Panel>
        <Panel title="Your claims" className="lg:col-span-5" bodyClassName="p-0">
          <Loaded slice={state} label="Your claims" skeleton={<Skeleton className="m-4 h-40" />}>
            {(v) => <Claims v={v} />}
          </Loaded>
        </Panel>
      </div>
    </div>
  );
}
```

`src/screens/retail/RetailDisputes.tsx`:
```tsx
import { useMemo } from "react";
import { Gavel } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { useSession } from "@/app/session";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { PartnerDisputeList } from "./PartnerDisputeList";
import { partnerDisputes, RETAIL_KEYS } from "./retail.logic";

/** The partner's disputes (the master list of the master-detail page); a dispute opens beside it on a wide screen. */
export default function RetailDisputes() {
  const slice = useWorldSlice(RETAIL_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const list = useMemo(() => (slice.data === undefined ? undefined : partnerDisputes(slice.data, asOf, scopeFor(role, slice.data.people).partnerId ?? "")), [slice.data, asOf, role]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Disputes on your deductions" meta={list === undefined ? "Loading" : `${list.filter((d) => d.awaitingReply).length} awaiting your reply`} />
      <Loaded slice={{ ...slice, data: list }} label="Your disputes" skeleton={<Skeleton className="h-40 w-full" />}>
        {(l) => (l.length === 0 ? <EmptyState icon={<Gavel />} title="No disputes" body="When a deduction is disputed, it appears here with the evidence and a reply deadline." /> : <div className="max-w-3xl"><PartnerDisputeList disputes={l} /></div>)}
      </Loaded>
    </div>
  );
}
```

`src/screens/retail/ReplyForm.tsx`:
```tsx
import { useId, useState } from "react";
import { Send } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { formatAed } from "@/lib/format";
import { Button } from "@/ui/Button";
import { AiCard } from "@/ui/signature/AiCard";
import type { DisputeView } from "../shared/disputeView.logic";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { replyReady, replySummary, sendReply, type Reply, type StoreDecision } from "./response.logic";

const choice = "flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft";

function StoreChoice({ v, storeId, value, onChange }: { v: DisputeView; storeId: string; value: StoreDecision | undefined; onChange: (d: StoreDecision) => void }) {
  const id = useId();
  const store = v.stores.find((s) => s.storeId === storeId);
  const start = v.promotion?.start.slice(0, 10) ?? "";
  const end = v.promotion?.end.slice(0, 10) ?? "";
  const counter = value?.action === "counter" ? value : null;
  return (
    <fieldset className="space-y-2 rounded-panel border border-border p-3">
      <legend className="px-1 text-sm font-semibold">{store?.name}</legend>
      <p className="text-xs text-muted">{formatAed(v.gate?.perStoreAmount ?? 0, { fils: true })} for this store</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={choice}>
          <input type="radio" name={id} checked={value?.action === "concede"} onChange={() => onChange({ storeId, action: "concede" })} className="size-4 accent-[var(--primary)]" />
          Accept the deduction
        </label>
        <label className={choice}>
          <input type="radio" name={id} checked={counter !== null} onChange={() => onChange({ storeId, action: "counter", fileName: "", takenOn: store?.missedOn?.slice(0, 10) ?? start })} className="size-4 accent-[var(--primary)]" />
          Send a photo
        </label>
      </div>
      {counter !== null && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="text-muted">Photo from your staff</span>
            <input type="file" accept="image/*" aria-label={`Photo for ${store?.name ?? storeId}`} onChange={(e) => onChange({ ...counter, fileName: e.target.files?.[0]?.name ?? "" })} className="block w-full text-sm file:me-2 file:h-9 file:rounded-control file:border file:border-border file:bg-bg file:px-3" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-muted">Date taken</span>
            <input type="date" aria-label={`Date the photo for ${store?.name ?? storeId} was taken`} min={start} max={end} value={counter.takenOn} onChange={(e) => onChange({ ...counter, takenOn: e.target.value })} className="h-11 w-full rounded-control border border-border bg-bg px-2" />
          </label>
        </div>
      )}
    </fieldset>
  );
}

/** Faisal's reply: per store for missing evidence, otherwise accept or answer in words. Works one-handed at 390px. */
export function ReplyForm({ v }: { v: DisputeView }) {
  const noteId = useId();
  const storeMode = v.stores.length > 0 && v.duplicateOf === null;
  const [decisions, setDecisions] = useState<StoreDecision[]>([]);
  const [mode, setMode] = useState<"concede" | "note">("concede");
  const [note, setNote] = useState("");
  const reply: Reply = storeMode ? { kind: "stores", decisions } : mode === "concede" ? { kind: "concede" } : { kind: "note", body: note };
  const ready = replyReady(v, reply);
  const write = useWrite((s, r: Reply) => sendReply(s, v, r, { kind: "human", personId: ROLE_PERSON.retail }));
  const set = (d: StoreDecision) => setDecisions((prev) => [...prev.filter((x) => x.storeId !== d.storeId), d]);
  const photos = decisions.some((d) => d.action === "counter");
  return (
    <div className="space-y-4">
      {storeMode ? (
        v.stores.map((s) => <StoreChoice key={s.storeId} v={v} storeId={s.storeId} value={decisions.find((d) => d.storeId === s.storeId)} onChange={set} />)
      ) : (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={choice}>
              <input type="radio" name={noteId} checked={mode === "concede"} onChange={() => setMode("concede")} className="size-4 accent-[var(--primary)]" />
              Accept the deduction
            </label>
            <label className={choice}>
              <input type="radio" name={noteId} checked={mode === "note"} onChange={() => setMode("note")} className="size-4 accent-[var(--primary)]" />
              Reply with a note
            </label>
          </div>
          {mode === "note" && <textarea aria-label="Your reply" value={note} onChange={(e) => setNote(e.target.value)} rows={4} className="w-full rounded-control border border-border bg-bg p-3 text-sm" />}
        </div>
      )}
      {photos && <AiCard title="AI photo check" state="preview" connectsIn="Phase 7" />}
      {ready && (
        <div className="rounded-panel border border-border bg-surface p-3 text-sm">
          <p className="text-xs text-muted">Your reply will read</p>
          <p className="mt-1">{replySummary(v, reply)}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Send />} className="min-h-11 w-full sm:w-auto" disabled={!ready} loading={write.pending} onClick={() => void write.run(reply).catch(() => undefined)}>
          Send reply to Crescent Bay
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}
```

`src/screens/retail/RetailDisputeRecord.tsx`:
```tsx
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, FileSearch } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { Person } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { disputeView, type DisputeView } from "../shared/disputeView.logic";
import { DISPUTE_REASON_LABEL, DISPUTE_STATUS_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { ProofMark } from "../shared/ProofMark";
import { ScreenHeader } from "../shared/ScreenHeader";
import { Thread } from "../shared/Thread";
import { PartnerDisputeList } from "./PartnerDisputeList";
import { ReplyForm } from "./ReplyForm";
import { partnerDisputes, RETAIL_KEYS, visibleToPartner, type PartnerDispute } from "./retail.logic";

function TheirCase({ v }: { v: DisputeView }) {
  return (
    <div className="space-y-3 text-sm">
      {v.duplicateOf !== null ? (
        <p>
          This line repeats your reference <span className="font-mono text-xs">{v.duplicateOf.retailerRef}</span>, already deducted on <span className="font-mono text-xs">{v.duplicateOf.claimId}</span>
          {v.duplicateOf.settlementId !== null && " and settled"}.
        </p>
      ) : v.gate !== null && v.stores.length > 0 ? (
        <>
          <ProofMark verified={v.gate.verifiedStoreIds.length} total={v.gate.requiredStoreIds.length} blocked={v.gate.blockedStoreIds.length} />
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.stores.map((s) => (
              <li key={s.storeId} className="space-y-0.5 px-3 py-2">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 font-medium">{s.name}</span>
                  {s.verifiedNow ? <StatusChip tone="proof">Proven</StatusChip> : s.counterPhoto !== null ? <StatusChip tone="attention">Your photo is being checked</StatusChip> : <StatusChip tone="critical">No photo</StatusChip>}
                </span>
                {s.missedOn !== null && <span className="block text-xs text-muted">Planned visit on {formatDate(s.missedOn)} was missed</span>}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {v.letter !== null && (
        <details className="rounded-panel border border-border p-3">
          <summary className="cursor-pointer font-medium">Read the letter</summary>
          <p className="mt-2 whitespace-pre-line leading-relaxed">{v.letter}</p>
        </details>
      )}
    </div>
  );
}

function Detail({ v, people }: { v: DisputeView; people: readonly Person[] }) {
  const d = v.dispute;
  const awaiting = d.status === "with_retailer";
  return (
    <div className="min-w-0 space-y-6">
      <Link to={pagePath("retail", "disputes")} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-primary lg:hidden">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /> All disputes
      </Link>
      <ScreenHeader
        title={
          <>
            {formatAed(d.amount)} disputed · <span className="font-mono text-base">{d.id}</span>
          </>
        }
        chips={
          <>
            <StatusChip tone={awaiting ? "attention" : "neutral"}>{awaiting ? "Awaiting your reply" : DISPUTE_STATUS_LABEL[d.status]}</StatusChip>
            <StatusChip>{DISPUTE_REASON_LABEL[d.reason]}</StatusChip>
            {v.clock !== null && awaiting && <StatusChip tone={v.clock.tone}>Reply {v.clock.label.toLowerCase()}</StatusChip>}
          </>
        }
        meta={`${v.line?.description ?? ""}${v.claim !== null ? ` · on your deduction ${v.claim.id}` : ""}`}
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel title="Crescent Bay's evidence" actions={<RulesChip label="Evidence gate" />}>
          <TheirCase v={v} />
        </Panel>
        <Panel title={awaiting ? "Your response" : "Where it stands"}>
          {awaiting ? <ReplyForm v={v} /> : <p className="text-sm text-muted">{d.status === "responded" ? "Your reply is with Crescent Bay. You will see their decision here." : d.outcome !== null ? `Closed: ${formatAed(d.outcome.recovered)} kept by Crescent Bay, ${formatAed(d.outcome.accepted)} accepted.` : "Closed."}</p>}
        </Panel>
      </div>
      <Panel title="Thread">
        <Thread entries={v.thread} people={people} />
      </Panel>
    </div>
  );
}

/** One dispute for the Retail Partner: their evidence beside his reply (Act 3). The list stays beside it on a wide screen. */
export default function RetailDisputeRecord({ id }: { id: string }) {
  const slice = useWorldSlice(RETAIL_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const partnerId = scopeFor(role, slice.data.people).partnerId ?? "";
    const v = disputeView(slice.data, id, asOf);
    return { v: v !== null && visibleToPartner(v.dispute, partnerId) ? v : null, list: partnerDisputes(slice.data, asOf, partnerId) as PartnerDispute[], people: slice.data.people };
  }, [slice.data, id, asOf, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This dispute" skeleton={<PageSkeleton />}>
      {({ v, list, people }) => (
        <div className="grid items-start gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className="hidden lg:block">
            <PartnerDisputeList disputes={list} selectedId={id} />
          </div>
          {v === null ? (
            <EmptyState icon={<FileSearch />} title={`Dispute ${id} was not found`} body="Only disputes on your own deductions are shown here." action={<Link to={pagePath("retail", "disputes")} className="text-primary underline">All disputes</Link>} />
          ) : (
            <Detail v={v} people={people} />
          )}
        </div>
      )}
    </Loaded>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard")),
  "retail/desk": lazy(() => import("@/screens/retail/RetailDesk")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputes"))
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputeRecord")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputeRecord"))
};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/retail/retail.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 491 passed (4 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/retail.spec.ts`
Expected: 5 passed.

Run: `npx playwright test`
Expected: 58 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/retail.spec.ts src/app/pages.ts src/screens/retail/PartnerDisputeList.tsx src/screens/retail/ReplyForm.tsx src/screens/retail/RetailDesk.tsx src/screens/retail/RetailDisputeRecord.tsx src/screens/retail/RetailDisputes.tsx src/screens/retail/response.logic.ts src/screens/retail/retail.logic.test.ts src/screens/retail/retail.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): retail partner desk and dispute reply, scoped to the partner and usable on a phone" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Claim packs (Act 4): the shared pack record and the lists

The Principal Reporter's draft pack is one record both sides read: spend by mechanic, evidence coverage and the live amount from the 2C claim-pack engine (fixed at submission), photos per store, sell-out uplift from the uplift engine, and the narrative as a stored AI record "written at the time of drafting". The Claims Analyst submits it; the brand owner confirms it (a statement of account is generated by code) or disputes part of it, then records the payment with its proof. A brand owner never sees a draft. A promotion has at most one live pack (draft, submitted or disputed; 2B services): no 2D screen drafts a pack, a disputed pack stays live and says so, and a unit test pins the rule against the services.

**Files:**
- Create: `app/src/screens/packs/claimPack.logic.ts`, `app/src/screens/packs/claimPack.logic.test.ts`, `app/src/screens/packs/PackActions.tsx`, `app/src/screens/packs/ClaimPackRecord.tsx`, `app/src/screens/packs/ClaimPacks.tsx`, `app/e2e/packs.spec.ts`
- Replace in full: `app/src/app/pages.ts`

**Interfaces:**
- Consumes: `OPEN_DISPUTE` (Task 4); `scopeFor`, `ROLE_PERSON`, `recordHref`, labels, `useWrite`, `SavedNote`, `StatStrip`, `ProofMark`, `ScreenHeader`, `Loaded` (Task 1); `BarList` (Task 2); `EvidenceCard` (Task 6); 2C `claimPackFigures`, `isVerified`, `reviewablePromotionIds`, `upliftReview`, `ClaimPackFigures`; `SummaryScope`.
- Produces:
  - `src/screens/packs/claimPack.logic.ts`: `PACK_KEYS`, `PackSlice`, `PACK_STATUS_LABEL`, `LIVE_PACK_STATUSES` (draft, submitted, disputed), `livePackFor(w, promotionId)`, `PackView`, `packView(w, id, asOf)`, `visibleToPrincipal(pack, principalId)`, `PackRow`, `packRows(w, scope: SummaryScope)`
  - `PackActions({ v, role })`, `ClaimPackRecord` (default, `{ id }`), `ClaimPacks` (default)
  - `PAGES["claims/claim-packs"]`, `PAGES["principal/claim-packs"]`, `RECORD_PAGES["claims/claim-packs"]`, `RECORD_PAGES["principal/claim-packs"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/packs/claimPack.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { claimPackFigures, upliftReview } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { draftDispute, sendDispute } from "../claims/dispute.logic";
import { disputeView } from "../shared/disputeView.logic";
import { sendReply } from "../retail/response.logic";
import { LIVE_PACK_STATUSES, livePackFor, packRows, packView } from "./claimPack.logic";

const mariam = { kind: "human" as const, personId: "ps-mariam" };
const faisal = { kind: "human" as const, personId: "ps-faisal" };

/** Acts 2 and 3 on the demo services, through the same functions the screens call. */
async function afterAct3() {
  const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  const draft = draftDispute(svc.debugWorld(), "DN-PG-2291", DEMO_DESIGN_NOW, { name: "Mariam Saleh", title: "Trade Finance Analyst" });
  if (draft === null) throw new Error("nothing to dispute");
  await sendDispute(svc, draft, draft.items, draft.letter, mariam);
  const gate = disputeView(svc.debugWorld(), "DSP-2026-031", DEMO_DESIGN_NOW);
  const dup = disputeView(svc.debugWorld(), "DSP-2026-032", DEMO_DESIGN_NOW);
  if (gate === null || dup === null) throw new Error("disputes missing");
  await sendReply(svc, gate, { kind: "stores", decisions: [{ storeId: "st-pg-silicon-oasis", action: "concede" }, { storeId: "st-pg-motor-city", action: "counter", fileName: "motor-city.jpg", takenOn: "2026-07-06" }, { storeId: "st-pg-al-qusais", action: "concede" }] }, faisal);
  await sendReply(svc, dup, { kind: "concede" }, faisal);
  const photo = svc.debugWorld().evidence.find((e) => e.capturedBy.kind === "retailer");
  if (photo === undefined) throw new Error("photo missing");
  await svc.execution.overrideVerdict(photo.id, { byPersonId: "ps-mariam", check: "display", state: "pass", note: "Display visible on the partner's photo" });
  await svc.disputes.resolve("DSP-2026-031", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
  await svc.disputes.resolve("DSP-2026-032", { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
  await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 144_000 }], by: mariam });
  return svc;
}

describe("packView", () => {
  it("shows the Summer Chill draft's live figure from the engine, with the Principal Reporter's narrative as a stored record", () => {
    const w = buildSeedWorld();
    const v = packView(w, "CP-2026-014", DEMO_DESIGN_NOW);
    expect(v).not.toBeNull();
    expect([v?.amount, v?.amountIsLive]).toEqual([claimPackFigures(w, "CP-2026-014", 0.9).amount, true]);
    expect(v?.narrative?.id).toBe("AI-CPN-CP-2026-014");
    expect(v?.uplift.map((u) => [u.promotionId, u.upliftPct])).toEqual([["PRM-2026-0142", upliftReview(w, "PRM-2026-0142").upliftPct]]);
    expect(v?.evidence).toMatchObject({ verified: 11, total: 14 });
    expect(v?.slaDays).toBe(w.policies[0].disputeSlaDays);
  });
  it("after Acts 2 and 3: the settled story amounts, 100% of settled spend evidenced, ready to submit", async () => {
    const svc = await afterAct3();
    const w = svc.debugWorld();
    const v = packView(w, "CP-2026-014", DEMO_DESIGN_NOW);
    // Price-off 277,400 (Act 2) + the August deduction 22,800; display 132,000 proven + 12,000 accepted on new evidence (Act 3).
    expect(v?.amount).toBe(claimPackFigures(w, "CP-2026-014", 0.9).amount);
    expect(v?.amount).toBe(277_400 + 22_800 + 132_000 + 12_000);
    expect([v?.live.evidenceCoverage, v?.submit.allowed, v?.openLineDisputes]).toEqual([1, true, []]);
    expect(v?.byMechanic.map((m) => [m.name, m.amount])).toEqual([["Price-off", 277_400 + 22_800], ["Display support", 132_000 + 12_000]]);
    expect(v?.evidence).toMatchObject({ verified: 12, total: 14 });
  });
  it("fixes the amount at submission and lists packs for each side", async () => {
    const svc = await afterAct3();
    const amount = claimPackFigures(svc.debugWorld(), "CP-2026-014", 0.9).amount;
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount });
    const w = svc.debugWorld();
    expect(packView(w, "CP-2026-014", DEMO_DESIGN_NOW)).toMatchObject({ amount, amountIsLive: false, submit: { allowed: false } });
    expect(packRows(w, { principalId: "pr-halden" }).map((r) => [r.pack.id, r.pack.status])).toEqual([["CP-2026-014", "submitted"], ["CP-2026-011", "paid"]]);
    expect(packRows(buildSeedWorld(), { principalId: "pr-halden" }).map((r) => r.pack.id)).toEqual(["CP-2026-011"]);
    expect(packRows(w, {}).map((r) => r.pack.id)).toContain("CP-2026-013");
  });
  it("keeps one live pack per promotion (draft, submitted or disputed), the rule the services enforce", async () => {
    expect([...LIVE_PACK_STATUSES].sort()).toEqual(["disputed", "draft", "submitted"]);
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const seed = svc.debugWorld();
    for (const p of seed.promotions) expect(seed.claimPacks.filter((c) => LIVE_PACK_STATUSES.has(c.status) && c.promotionIds.includes(p.id)).length, p.id).toBeLessThanOrEqual(1);
    const pack = seed.claimPacks.find((c) => c.id === "CP-2026-014");
    if (pack === undefined) throw new Error("CP-2026-014 missing");
    const again = { principalId: pack.principalId, promotionIds: pack.promotionIds, cadence: pack.cadence, periodStart: pack.periodStart, periodEnd: pack.periodEnd, narrativeId: null };
    const reporter = { kind: "agent" as const, agent: "principal_reporter" as const };
    await expect(svc.claimPacks.draft(again, reporter)).rejects.toThrow("already in claim pack CP-2026-014");
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    await svc.claimPacks.dispute("CP-2026-014", { byPersonId: "ps-daniel", amount: 12_000, reason: "missing_evidence", body: "Motor City has no display photo.", slaDays: 10 });
    // Disputed is still live: the promotion's pack is the same one, and a second draft is still refused.
    expect(livePackFor(svc.debugWorld(), "PRM-2026-0142")).toMatchObject({ id: "CP-2026-014", status: "disputed" });
    await expect(svc.claimPacks.draft(again, reporter)).rejects.toThrow("already in claim pack CP-2026-014");
    expect(livePackFor(seed, "PRM-2026-0133")).toBeNull();
  });
});
```

`e2e/packs.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the analyst submits the Principal Reporter's draft; the brand owner confirms it and records the payment", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Draft/ }).click();
  await expect(page.getByRole("region", { name: /What the support bought · written at the time of drafting/ })).toBeVisible();
  await page.getByRole("button", { name: /^Submit to Halden Beverages · AED/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();

  await page.goto("/?as=principal#/principal/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Awaiting confirmation/ }).click();
  await expect(page).toHaveURL(/#\/principal\/claim-packs\/CP-2026-014$/);
  await page.getByRole("button", { name: /^Confirm AED/ }).click();
  await expect(page.getByRole("region", { name: "Statement of account" })).toContainText("SOA-2026-014");
  await page.getByLabel("Payment reference").fill("HB-PAY-90117");
  await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/reference HB-PAY-90117/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("the brand owner never sees a draft pack", async ({ page }) => {
  await page.goto("/?as=principal#/principal/claim-packs/CP-2026-014");
  await expect(page.getByText("Claim pack CP-2026-014 was not found")).toBeVisible();
  await page.goto("/?as=principal#/principal/claim-packs");
  await expect(page.getByRole("row", { name: /CP-2026-014/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /^Open CP-2026-011, Paid/ })).toBeVisible();
});

test("keyboard: the brand owner opens a pack from the list with Enter and can dispute part of it", async ({ page }) => {
  await page.goto("/?as=claims#/claims/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: /^Submit to Halden Beverages/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await page.goto("/?as=principal#/principal/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Dispute part of it" }).click();
  await page.getByLabel("Amount you dispute (AED)").fill("12000");
  await page.getByLabel("What is wrong").fill("Motor City has no display photo in the pack.");
  await page.getByRole("button", { name: "Send the dispute" }).click();
  await expect(page.getByText(/Halden Beverages disputed part of this pack/)).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`claim packs fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ["/?as=claims#/claims/claim-packs", "/?as=claims#/claims/claim-packs/CP-2026-014", "/?as=principal#/principal/claim-packs"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(page.getByRole("status")).toHaveCount(0);
      expect(await expectFits(page), url).toEqual({ overflowing: [], mainOverflows: false });
    }
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/packs/claimPack.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./claimPack.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/packs/claimPack.logic.ts`:
```ts
// The claim pack to a brand owner (Act 4): its live figure, spend by mechanic and evidence from the 2C claim-pack
// engine; sell-out uplift from the uplift engine; the Principal Reporter's narrative as a stored record.
import { claimPackFigures, isVerified, reviewablePromotionIds, upliftReview, type ClaimPackFigures } from "@/domain/engines";
import type { AiOutput, ClaimPack, Dispute, Evidence, PaymentConfirmation, Promotion, World } from "@/domain/types";
import type { SummaryScope } from "@/services/contracts";
import { OPEN_DISPUTE } from "../claims/desk.logic";

export const PACK_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "categories", "settlements",
  "claimPacks", "paymentConfirmations", "principals", "aiOutputs", "stores", "people", "disputes", "agentPolicies", "agentRuns"
] as const;
export type PackSlice = Pick<World, (typeof PACK_KEYS)[number]>;

export const PACK_STATUS_LABEL: Record<ClaimPack["status"], string> = { draft: "Draft", submitted: "Awaiting confirmation", confirmed: "Confirmed", disputed: "Disputed", paid: "Paid", withdrawn: "Withdrawn" };

/**
 * A pack still in play (2B services, "one live claim pack per promotion"): a promotion sits in at most one draft,
 * submitted or disputed pack, and a second draft for it is refused. A disputed pack stays live until its dispute is
 * settled (it then returns to submitted).
 */
export const LIVE_PACK_STATUSES: ReadonlySet<ClaimPack["status"]> = new Set<ClaimPack["status"]>(["draft", "submitted", "disputed"]);

/** The promotion's one live pack, or null. */
export function livePackFor(w: Pick<World, "claimPacks">, promotionId: string): ClaimPack | null {
  return w.claimPacks.find((p) => LIVE_PACK_STATUSES.has(p.status) && p.promotionIds.includes(promotionId)) ?? null;
}

export interface PackView {
  pack: ClaimPack;
  principalName: string;
  promotions: Promotion[];
  /** Computed now by the claim-pack engine; fixed on the pack at submission. */
  live: ClaimPackFigures;
  amount: number;
  amountIsLive: boolean;
  byMechanic: Array<{ mechanicId: string; name: string; amount: number }>;
  /** Stores proven by a verified photo on the pack's promotions, with the photos. */
  evidence: { verified: number; total: number; photos: Array<{ evidence: Evidence; storeName: string }> };
  uplift: Array<{ promotionId: string; name: string; upliftPct: number; netIncrementalUnits: number; baselineUnits: number }>;
  narrative: AiOutput | null;
  payment: PaymentConfirmation | null;
  /** Open disputes on the pack's promotions' claim lines: the pack amount only counts settled lines. */
  openLineDisputes: Dispute[];
  packDisputes: Dispute[];
  submit: { allowed: boolean; reason: string | null };
  minCoverage: number;
  /** The dispute policy's reply window, for a brand owner who disputes part of the pack. */
  slaDays: number;
}

export function packView(w: PackSlice, id: string, asOf: string): PackView | null {
  const pack = w.claimPacks.find((p) => p.id === id);
  if (pack === undefined) return null;
  const minCoverage = w.agentPolicies.find((p) => p.agent === "principal_reporter")?.values.minEvidenceCoverage ?? 0.9;
  const live = claimPackFigures(w, id, minCoverage);
  const promotions = w.promotions.filter((p) => pack.promotionIds.includes(p.id));
  const verified = promotions.flatMap((p) => w.evidence.filter((e) => e.promotionId === p.id && isVerified(e)));
  const provenStores = new Set(verified.map((e) => `${e.promotionId}|${e.storeId}`));
  const photoScope = promotions.flatMap((p) => [...new Set(w.promotionLines.filter((l) => l.promotionId === p.id && l.storeId !== null && ["mech-display", "mech-listing", "mech-sampling"].includes(l.mechanicId)).map((l) => `${p.id}|${l.storeId}`))]);
  const reviewable = new Set(reviewablePromotionIds(w, asOf));
  const lineIds = new Set(w.claimLines.filter((l) => l.promotionId !== null && pack.promotionIds.includes(l.promotionId)).map((l) => l.id));
  const draft = pack.status === "draft";
  const reason = !draft ? null : live.amount <= 0 ? "Nothing is settled on these promotions yet." : !live.meetsCoveragePolicy ? `Evidence covers ${Math.round(live.evidenceCoverage * 100)}% of the settled spend; the policy needs ${Math.round(minCoverage * 100)}%.` : null;
  return {
    pack,
    principalName: w.principals.find((p) => p.id === pack.principalId)?.name ?? pack.principalId,
    promotions,
    live,
    amount: pack.amount ?? live.amount,
    amountIsLive: pack.amount === null,
    byMechanic: live.byMechanic.map((m) => ({ ...m, name: w.mechanics.find((x) => x.id === m.mechanicId)?.name ?? m.mechanicId })),
    evidence: {
      verified: photoScope.filter((k) => provenStores.has(k)).length,
      total: photoScope.length,
      photos: verified.sort((a, b) => a.storeId.localeCompare(b.storeId)).map((e) => ({ evidence: e, storeName: w.stores.find((s) => s.id === e.storeId)?.name ?? e.storeId }))
    },
    uplift: promotions.filter((p) => reviewable.has(p.id)).map((p) => {
      const r = upliftReview(w, p.id);
      return { promotionId: p.id, name: p.name, upliftPct: r.upliftPct, netIncrementalUnits: r.netIncrementalUnits, baselineUnits: r.baselineUnits };
    }),
    narrative: w.aiOutputs.find((o) => o.id === pack.narrativeId) ?? null,
    payment: w.paymentConfirmations.find((p) => p.claimPackId === id) ?? null,
    openLineDisputes: w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId) && OPEN_DISPUTE.has(d.status)),
    packDisputes: w.disputes.filter((d) => d.claimPackId === id),
    submit: { allowed: draft && reason === null, reason },
    minCoverage,
    slaDays: w.policies[0]?.disputeSlaDays ?? 10
  };
}

export interface PackRow {
  pack: ClaimPack;
  principalName: string;
  promotionNames: string[];
  amount: number;
  amountIsLive: boolean;
  evidenceCoverage: number;
}

/** A brand owner sees only their own packs, and never a draft or a withdrawn one. */
export const visibleToPrincipal = (p: ClaimPack, principalId: string) => p.principalId === principalId && p.status !== "draft" && p.status !== "withdrawn";

/** Packs for a list, in the session scope: every pack for the Claims Analyst; a brand owner's own, never drafts. */
export function packRows(w: PackSlice, scope: SummaryScope): PackRow[] {
  const order: Record<ClaimPack["status"], number> = { submitted: 0, disputed: 1, draft: 2, confirmed: 3, paid: 4, withdrawn: 5 };
  return w.claimPacks
    .filter((p) => scope.principalId === undefined || visibleToPrincipal(p, scope.principalId))
    .sort((a, b) => order[a.status] - order[b.status] || b.draftedAt.localeCompare(a.draftedAt))
    .map((p) => {
      const f = claimPackFigures(w, p.id);
      return { pack: p, principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId, promotionNames: w.promotions.filter((x) => p.promotionIds.includes(x.id)).map((x) => x.name), amount: p.amount ?? f.amount, amountIsLive: p.amount === null, evidenceCoverage: f.evidenceCoverage };
    });
}
```

`src/screens/packs/PackActions.tsx`:
```tsx
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCheck, Send } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import type { DisputeReason, RoleKey } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import { Button } from "@/ui/Button";
import { StatusChip } from "@/ui/StatusChip";
import { DISPUTE_REASON_LABEL } from "../shared/labels";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import type { PackView } from "./claimPack.logic";

const input = "h-11 w-full rounded-control border border-border bg-bg px-2 text-sm sm:h-8";

function Submit({ v }: { v: PackView }) {
  const write = useWrite((s, amount: number) => s.claimPacks.submit(v.pack.id, { byPersonId: ROLE_PERSON.claims, amount }));
  return (
    <div className="space-y-2">
      <p className="text-sm">
        Submitting fixes the amount at <span className="font-medium tabular-nums">{formatAed(v.live.amount)}</span>, the settled spend computed now, and sends the pack to {v.principalName}.
      </p>
      {v.openLineDisputes.length > 0 && <p className="text-sm text-attention-ink">{v.openLineDisputes.length} disputes on these promotions are still open; their lines are not in the amount.</p>}
      {v.submit.reason !== null && <p className="text-sm text-critical-ink">{v.submit.reason}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Send />} disabled={!v.submit.allowed} loading={write.pending} onClick={() => void write.run(v.live.amount).catch(() => undefined)}>
          Submit to {v.principalName} · {formatAed(v.live.amount)}
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function ConfirmOrDispute({ v }: { v: PackView }) {
  const ids = { amount: useId(), reason: useId(), body: useId() };
  const [disputing, setDisputing] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState<DisputeReason>("missing_evidence");
  const [body, setBody] = useState("");
  const confirm = useWrite((s, _: void) => s.claimPacks.confirm(v.pack.id, { byPersonId: ROLE_PERSON.principal }));
  const dispute = useWrite((s, a: number) => s.claimPacks.dispute(v.pack.id, { byPersonId: ROLE_PERSON.principal, amount: a, reason, body, slaDays: v.slaDays }));
  const a = Number(amount) || 0;
  const valid = a > 0 && a <= v.amount && body.trim() !== "";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<CheckCheck />} className="min-h-11 sm:min-h-8" loading={confirm.pending} onClick={() => void confirm.run(undefined).catch(() => undefined)}>
          Confirm {formatAed(v.amount)}
        </Button>
        <Button className="min-h-11 sm:min-h-8" onClick={() => setDisputing(!disputing)} aria-expanded={disputing}>
          Dispute part of it
        </Button>
        <SavedNote saved={confirm.saved} error={confirm.error} />
      </div>
      {disputing && (
        <div className="space-y-2 rounded-panel border border-border p-3">
          <label htmlFor={ids.amount} className="block text-sm font-medium">
            Amount you dispute (AED)
          </label>
          <input id={ids.amount} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} className={input} />
          <label htmlFor={ids.reason} className="block text-sm font-medium">
            Reason
          </label>
          <select id={ids.reason} value={reason} onChange={(e) => setReason(e.target.value as DisputeReason)} className={input}>
            {(["missing_evidence", "over_claim", "not_in_plan", "price_mismatch", "duplicate"] as const).map((r) => (
              <option key={r} value={r}>
                {DISPUTE_REASON_LABEL[r]}
              </option>
            ))}
          </select>
          <label htmlFor={ids.body} className="block text-sm font-medium">
            What is wrong
          </label>
          <textarea id={ids.body} value={body} onChange={(e) => setBody(e.target.value)} rows={3} className="w-full rounded-control border border-border bg-bg p-2 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" disabled={!valid} loading={dispute.pending} onClick={() => void dispute.run(a).catch(() => undefined)}>
              Send the dispute
            </Button>
            <SavedNote saved={dispute.saved} error={dispute.error} />
          </div>
        </div>
      )}
    </div>
  );
}

function RecordPayment({ v }: { v: PackView }) {
  const ids = { ref: useId(), file: useId() };
  const [reference, setReference] = useState("");
  const [file, setFile] = useState("");
  const write = useWrite((s, _: void) => s.claimPacks.recordPayment(v.pack.id, { byPersonId: ROLE_PERSON.principal, amount: v.amount, reference, proofDocumentName: file }));
  return (
    <div className="space-y-2">
      <p className="text-sm">Record the payment of {formatAed(v.amount)} against statement {v.pack.statementNo}.</p>
      <label htmlFor={ids.ref} className="block text-sm font-medium">
        Payment reference
      </label>
      <input id={ids.ref} value={reference} onChange={(e) => setReference(e.target.value)} className={input} />
      <label htmlFor={ids.file} className="block text-sm font-medium">
        Payment proof
      </label>
      <input id={ids.file} type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} className="block w-full text-sm file:me-2 file:h-9 file:rounded-control file:border file:border-border file:bg-bg file:px-3" />
      <p className="text-xs text-muted">Demo data: only the file name is kept.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={reference.trim() === "" || file === ""} loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
          Record payment
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

/** What each side can do with the pack now: the analyst submits a draft; the brand owner confirms or disputes, then pays. */
export function PackActions({ v, role }: { v: PackView; role: RoleKey }) {
  const s = v.pack.status;
  if (role === "claims" && s === "draft") return <Submit v={v} />;
  if (role === "principal" && s === "submitted") return <ConfirmOrDispute v={v} />;
  if (role === "principal" && s === "confirmed") return <RecordPayment v={v} />;
  if (s === "paid" && v.payment !== null) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <StatusChip tone="proof">Paid</StatusChip> {formatAed(v.payment.amount)} · reference <span className="font-mono text-xs">{v.payment.reference}</span> · {formatDateTime(v.payment.paidAt)} · proof {v.payment.proofDocumentName}
      </p>
    );
  }
  if (s === "disputed") {
    const d = v.packDisputes.find((x) => x.status !== "resolved" && x.status !== "written_off");
    const href = d === undefined ? null : recordHref(role, "dispute", d.id);
    return (
      <p className="text-sm">
        {v.principalName} disputed part of this pack. It stays the live pack for its promotions until the dispute is settled
        {d !== undefined && href !== null ? (
          <>
            {" "}
            (
            <Link to={href} className="font-mono text-xs text-primary hover:underline">
              {d.id}
            </Link>
            )
          </>
        ) : null}
        .
      </p>
    );
  }
  if (s === "submitted") return <p className="text-sm text-muted">With {v.principalName} for confirmation.</p>;
  if (s === "confirmed") return <p className="text-sm text-muted">Confirmed by {v.principalName}; payment is recorded when it arrives.</p>;
  if (s === "draft") return <p className="text-sm text-muted">A draft: the Claims Analyst submits it.</p>;
  return <p className="text-sm text-muted">Withdrawn.</p>;
}
```

`src/screens/packs/ClaimPackRecord.tsx`:
```tsx
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileSearch } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatDate, formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { BarList } from "@/ui/charts/BarList";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { RulesChip } from "@/ui/signature/Chips";
import { EvidenceCard } from "../shared/EvidenceCard";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ProofMark } from "../shared/ProofMark";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { PACK_KEYS, PACK_STATUS_LABEL, packView, visibleToPrincipal, type PackView } from "./claimPack.logic";
import { PackActions } from "./PackActions";

function Statement({ v }: { v: PackView }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs">{v.pack.statementNo}</span>
        <RulesChip label="Generated by code from the confirmed pack" />
      </p>
      <table className="w-full">
        <caption className="sr-only">Statement of account {v.pack.statementNo}</caption>
        <tbody>
          {v.byMechanic.map((m) => (
            <tr key={m.mechanicId} className="border-b border-border">
              <th scope="row" className="py-1.5 text-start font-normal">
                {m.name}
              </th>
              <td className="py-1.5 text-end tabular-nums">{formatAed(m.amount)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-1.5 text-start font-semibold">
              Total
            </th>
            <td className="py-1.5 text-end font-semibold tabular-nums">{formatAed(v.amount)}</td>
          </tr>
        </tbody>
      </table>
      {v.pack.confirmedAt !== null && <p className="text-xs text-muted">Confirmed {formatDate(v.pack.confirmedAt)}</p>}
    </div>
  );
}

function Body({ v, people }: { v: PackView; people: Parameters<typeof EvidenceCard>[0]["people"] }) {
  const { role } = useSession();
  const [allPhotos, setAllPhotos] = useState(false);
  const photos = allPhotos ? v.evidence.photos : v.evidence.photos.slice(0, 6);
  const firstUplift = v.uplift[0];
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            <span className="font-mono">{v.pack.id}</span> · {v.principalName}
          </>
        }
        chips={
          <>
            <StatusChip tone={v.pack.status === "paid" || v.pack.status === "confirmed" ? "proof" : v.pack.status === "disputed" ? "critical" : "attention"}>{PACK_STATUS_LABEL[v.pack.status]}</StatusChip>
            <StatusChip>{v.amountIsLive ? "Amount computed now, fixed at submission" : "Amount fixed at submission"}</StatusChip>
          </>
        }
        meta={
          <>
            {v.promotions.map((p, i) => {
              const href = recordHref(role, "promotion", p.id);
              return (
                <span key={p.id}>
                  {i > 0 && ", "}
                  {href !== null ? (
                    <Link to={href} className="text-primary hover:underline">
                      {p.name}
                    </Link>
                  ) : (
                    p.name
                  )}
                </span>
              );
            })}{" "}
            · {formatDate(v.pack.periodStart)} to {formatDate(v.pack.periodEnd)}
          </>
        }
      />
      <StatStrip
        label="Pack figures"
        stats={[
          { label: "Claimed from the brand owner", value: formatAed(v.amount), note: v.amountIsLive ? "Settled spend, computed now" : "Fixed at submission" },
          { label: "Settled spend with evidence", value: formatPct(v.live.evidenceCoverage), note: `Policy: at least ${formatPct(v.minCoverage)}` },
          { label: "Stores proven by photo", value: `${v.evidence.verified} of ${v.evidence.total}` },
          { label: "Sell-out uplift", value: firstUplift === undefined ? "Not reviewed yet" : `+${formatPct(firstUplift.upliftPct, 1)}`, note: firstUplift === undefined ? undefined : "Over the seasonal baseline" },
          { label: "Mechanics", value: String(v.byMechanic.length) }
        ]}
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Spend by mechanic" actions={<RulesChip label="Claim-pack engine" />}>
            {v.byMechanic.length === 0 ? <p className="text-sm text-muted">Nothing is settled on these promotions yet.</p> : <BarList label="Settled spend by mechanic" data={v.byMechanic.map((m) => ({ key: m.mechanicId, label: m.name, value: m.amount, display: formatAed(m.amount) }))} />}
          </Panel>
          <Panel title="Evidence by store">
            <div className="space-y-3">
              <ProofMark verified={v.evidence.verified} total={v.evidence.total} />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {photos.map((p) => (
                  <EvidenceCard key={p.evidence.id} evidence={p.evidence} storeName={p.storeName} people={people} />
                ))}
              </div>
              {v.evidence.photos.length > photos.length && (
                <button type="button" onClick={() => setAllPhotos(true)} className="text-sm text-primary hover:underline">
                  Show all {v.evidence.photos.length} photos
                </button>
              )}
            </div>
          </Panel>
          {v.uplift.length > 0 && (
            <Panel title="Sell-out uplift" actions={<RulesChip label="Uplift engine" />}>
              <ul className="space-y-1 text-sm">
                {v.uplift.map((u) => (
                  <li key={u.promotionId}>
                    {u.name}: <span className="font-medium tabular-nums">+{formatPct(u.upliftPct, 1)}</span> over a seasonal baseline of <span className="tabular-nums">{Math.round(u.baselineUnits).toLocaleString("en-US")}</span> cases; <span className="tabular-nums">{Math.round(u.netIncrementalUnits).toLocaleString("en-US")}</span> incremental cases after cannibalisation and the post-promotion dip.
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title={role === "principal" ? "Your decision" : "Next step"}>
            <PackActions v={v} role={role} />
          </Panel>
          {v.narrative !== null && (
            <AiCard title="What the support bought · written at the time of drafting" tag={v.narrative.tag} state={v.narrative.state} model={v.narrative.model} basis={v.narrative.basis} generatedAt={v.narrative.generatedAt}>
              {v.narrative.text}
            </AiCard>
          )}
          {v.pack.statementNo !== null && (
            <Panel title="Statement of account">
              <Statement v={v} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

/** The claim pack both sides read (Act 4): the Claims Analyst submits it, the brand owner confirms and pays. */
export default function ClaimPackRecord({ id }: { id: string }) {
  const slice = useWorldSlice(PACK_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const v = packView(slice.data, id, asOf);
    const principalId = scopeFor(role, slice.data.people).principalId;
    const hidden = v !== null && principalId !== undefined && !visibleToPrincipal(v.pack, principalId);
    return { v: hidden ? null : v, people: slice.data.people };
  }, [slice.data, id, asOf, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This claim pack" skeleton={<PageSkeleton />}>
      {({ v, people }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState icon={<FileSearch />} title={`Claim pack ${id} was not found`} body="The claim packs page lists every pack you can see." action={<Link to={pagePath(role, "claim-packs")} className="text-primary underline">All claim packs</Link>} />
          </div>
        ) : (
          <Body v={v} people={people} />
        )
      }
    </Loaded>
  );
}
```

`src/screens/packs/ClaimPacks.tsx`:
```tsx
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Package } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { RoleKey } from "@/domain/types";
import { formatAed, formatDate, formatPct } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { PACK_KEYS, PACK_STATUS_LABEL, packRows, type PackRow } from "./claimPack.logic";

/** Claim packs to brand owners: every pack for the Claims Analyst, the brand owner's own for the Principal. */
export default function ClaimPacks() {
  const { role } = useSession();
  const side = role === "principal" ? "principal" : "distributor";
  const navigate = useNavigate();
  const slice = useWorldSlice(PACK_KEYS);
  const rows = useMemo(() => (slice.data === undefined ? undefined : packRows(slice.data, scopeFor(role, slice.data.people))), [slice.data, role]);
  const open = (r: PackRow) => navigate(recordHref(role as RoleKey, "claimPack", r.pack.id) ?? pagePath(role, "claim-packs"));
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={side === "principal" ? "Claim packs from Crescent Bay" : "Claim packs to brand owners"}
        meta={rows === undefined ? "Loading" : side === "principal" ? `${rows.filter((r) => r.pack.status === "submitted").length} awaiting your confirmation` : `${rows.filter((r) => r.pack.status === "draft").length} drafted by the Principal Reporter, waiting for you to submit`}
        chips={side === "distributor" ? <AgentChip name="Principal Reporter" kind="ai+rules" /> : undefined}
      />
      <Panel title={side === "principal" ? "Your claim packs" : "All claim packs"} bodyClassName="p-0">
        <Loaded slice={{ ...slice, data: rows }} label="Claim packs" skeleton={<Skeleton className="m-4 h-40" />}>
          {(r) => (
            <DataTable<PackRow>
              caption="Claim packs"
              rows={r}
              rowKey={(x) => x.pack.id}
              onRowClick={open}
              rowLabel={(x) => `Open ${x.pack.id}, ${PACK_STATUS_LABEL[x.pack.status]}`}
              empty={<div className="p-4"><EmptyState icon={<Package />} title="No claim packs yet" body="The Principal Reporter drafts a pack when a promotion's execution completes." /></div>}
              columns={[
                { key: "id", header: "Pack", cell: (x) => <span className="font-mono text-xs">{x.pack.id}</span> },
                { key: "principal", header: "Brand owner", hideOnMobile: side === "principal", cell: (x) => x.principalName },
                { key: "promotions", header: "Promotions", cell: (x) => x.promotionNames.join(", ") },
                { key: "period", header: "Period", hideOnMobile: true, cell: (x) => <span className="whitespace-nowrap">{formatDate(x.pack.periodStart)} to {formatDate(x.pack.periodEnd)}</span> },
                { key: "status", header: "Status", cell: (x) => <StatusChip tone={x.pack.status === "paid" || x.pack.status === "confirmed" ? "proof" : x.pack.status === "disputed" ? "critical" : "attention"}>{PACK_STATUS_LABEL[x.pack.status]}</StatusChip> },
                { key: "evidence", header: "Evidenced", align: "end", hideOnMobile: true, cell: (x) => formatPct(x.evidenceCoverage) },
                { key: "amount", header: "Amount", align: "end", cell: (x) => <span className="whitespace-nowrap">{formatAed(x.amount)}{x.amountIsLive && <span className="block text-xs text-muted">computed now</span>}</span> }
              ]}
            />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
const ClaimPacks = lazy(() => import("@/screens/packs/ClaimPacks"));

export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard")),
  "retail/desk": lazy(() => import("@/screens/retail/RetailDesk")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputes")),
  "claims/claim-packs": ClaimPacks,
  "principal/claim-packs": ClaimPacks
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));
const ClaimPackRecord = lazy(() => import("@/screens/packs/ClaimPackRecord"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputeRecord")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputeRecord")),
  "claims/claim-packs": ClaimPackRecord,
  "principal/claim-packs": ClaimPackRecord
};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/packs/claimPack.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 495 passed (4 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/packs.spec.ts`
Expected: 5 passed.

Run: `npx playwright test`
Expected: 63 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/packs.spec.ts src/app/pages.ts src/screens/packs/ClaimPackRecord.tsx src/screens/packs/ClaimPacks.tsx src/screens/packs/PackActions.tsx src/screens/packs/claimPack.logic.test.ts src/screens/packs/claimPack.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): claim pack record and lists: live engine figure, evidence and uplift, submit, confirm, dispute and pay" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Principal overview (Act 4): what my support bought

Daniel lands on what Halden's support bought, from Halden's side: each envelope as granted / committed / claimed from Halden / paid, spend with evidence over Halden's claims and return by mechanic over Halden's reviewed promotions (both from the 2C engines), a mosaic of verified shelf photos, and the claim packs awaiting his confirmation.

**Files:**
- Create: `app/src/screens/principal/overview.logic.ts`, `app/src/screens/principal/overview.logic.test.ts`, `app/src/screens/principal/PhotoMosaic.tsx`, `app/src/screens/principal/Overview.tsx`, `app/e2e/principal.spec.ts`
- Replace in full: `app/src/app/pages.ts`

**Interfaces:**
- Consumes: `PACK_KEYS`, `packRows` (Task 10); `mechanicReturns`, `MechanicReturns` (Task 3); `scopeFor`, `StatStrip`, `recordHref` (Task 1); `EnvelopeBar` with `labels` (Task 2); 2C `envelopePosition`, `evidenceCoverage`, `isVerified`, `reviewablePromotionIds`.
- Produces:
  - `src/screens/principal/overview.logic.ts`: `OVERVIEW_KEYS`, `OverviewSlice`, `OverviewView`, `overviewView(w, asOf, principalId)`
  - `PhotoMosaic({ items })`, `Overview` (default); `PAGES["principal/overview"]`

- [ ] **Step 1: Write the failing tests**

`src/screens/principal/overview.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evidenceCoverage, reviewablePromotionIds } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { mechanicReturns } from "../shared/returns.logic";
import { overviewView } from "./overview.logic";

describe("overviewView", () => {
  const w = buildSeedWorld();
  const v = overviewView(w, DEMO_DESIGN_NOW, "pr-halden");
  it("shows Halden's two envelopes from its side: granted, committed, claimed from it, paid", () => {
    expect(v.envelopes.map((e) => [e.name, e.figures.cap])).toEqual([["Halden FY26 H2 Support", 1_800_000], ["Halden FY27 H1 Support", 2_400_000]]);
    const paid = w.paymentConfirmations.find((p) => p.claimPackId === "CP-2026-011")?.amount;
    expect(v.envelopes[0].figures).toMatchObject({ claimed: paid, settled: paid });
    expect(v.granted).toBe(4_200_000);
  });
  it("computes evidence coverage and returns only over Halden's own records", () => {
    expect(v.evidenceShare).toBe(evidenceCoverage({ ...w, claims: w.claims.filter((c) => c.principalId === "pr-halden") }).share);
    const ids = reviewablePromotionIds(w, DEMO_DESIGN_NOW).filter((id) => w.promotions.find((p) => p.id === id)?.principalId === "pr-halden");
    expect(v.returns).toEqual(mechanicReturns(w, ids));
    expect(v.mosaic.length).toBeGreaterThan(0);
    expect(v.mosaic.every((m) => w.promotions.find((p) => p.name === m.promotionName)?.principalId === "pr-halden")).toBe(true);
  });
  it("lists a submitted pack as awaiting confirmation, and counts it as claimed", async () => {
    expect(v.awaiting).toEqual([]);
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    const after = overviewView(svc.debugWorld(), DEMO_DESIGN_NOW, "pr-halden");
    expect(after.awaiting.map((r) => r.pack.id)).toEqual(["CP-2026-014"]);
    expect(after.claimedFromYou - v.claimedFromYou).toBe(300_200);
  });
});
```

`e2e/principal.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the principal overview shows what Halden's support bought, from its side", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=principal#/");
  await expect(page).toHaveURL(/#\/principal\/overview$/);
  await expect(page.getByRole("heading", { level: 2, name: "What your support bought" })).toBeVisible();
  const figures = page.getByRole("region", { name: "Your figures" });
  for (const label of ["Support granted", "Committed to promotions", "Claimed from you", "Paid", "Spend with evidence"]) await expect(figures.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your envelopes" })).toContainText("Halden FY27 H1 Support");
  await expect(page.getByRole("region", { name: "Return by mechanic" })).toContainText("incremental cases per AED 1,000");
  await expect(page.getByRole("list", { name: "Verified shelf photos" }).getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Claim packs awaiting your confirmation" })).toContainText("Nothing to confirm");
  expect(errors).toEqual([]);
});

test("keyboard: a submitted pack waits on the overview and opens with Enter", async ({ page }) => {
  await page.goto("/?as=claims#/claims/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: /^Submit to Halden Beverages/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await page.goto("/?as=principal#/principal/overview");
  const link = page.getByRole("region", { name: "Claim packs awaiting your confirmation" }).getByRole("link", { name: /Summer Chill/ });
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/principal\/claim-packs\/CP-2026-014$/);
});

for (const width of [1280, 390]) {
  test(`the principal overview fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=principal#/principal/overview");
    await expect(page.getByRole("region", { name: "Your envelopes" }).getByText("Halden FY27 H1 Support")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/principal/overview.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./overview.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/principal/overview.logic.ts`:
```ts
// The brand owner's overview, "what my support bought" (Act 4): its envelopes from the principal's side (granted,
// committed, claimed from it, paid), evidence coverage and returns by mechanic from the 2C engines, and the packs
// awaiting its confirmation.
import { envelopePosition, evidenceCoverage, isVerified, reviewablePromotionIds } from "@/domain/engines";
import type { Evidence, World } from "@/domain/types";
import type { EnvelopeFigures } from "@/ui/signature/geometry";
import { PACK_KEYS, packRows, type PackRow } from "../packs/claimPack.logic";
import { mechanicReturns, type MechanicReturnRow } from "../shared/returns.logic";

export const OVERVIEW_KEYS = [...PACK_KEYS, "supportEnvelopes"] as const;
export type OverviewSlice = Pick<World, (typeof OVERVIEW_KEYS)[number]>;

const CLAIMED: ReadonlySet<string> = new Set(["submitted", "confirmed", "disputed", "paid"]);

export interface OverviewView {
  principalName: string;
  envelopes: Array<{ id: string; name: string; figures: EnvelopeFigures }>;
  granted: number;
  committed: number;
  claimedFromYou: number;
  paid: number;
  evidenceShare: number;
  evidenceHeld: number;
  returns: MechanicReturnRow[];
  mosaic: Array<{ evidence: Evidence; storeName: string; promotionName: string }>;
  awaiting: PackRow[];
}

export function overviewView(w: OverviewSlice, asOf: string, principalId: string): OverviewView {
  const mine = w.promotions.filter((p) => p.principalId === principalId);
  const packs = w.claimPacks.filter((p) => p.principalId === principalId && CLAIMED.has(p.status));
  // Packs are attributed to the envelope of their first promotion (the principal's packs are per promotion).
  const envelopeOf = (promotionId: string | undefined) => mine.find((p) => p.id === promotionId)?.envelopeId;
  const envelopes = w.supportEnvelopes
    .filter((e) => e.principalId === principalId)
    .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
    .map((e) => {
      const pos = envelopePosition(e, w);
      const onIt = packs.filter((p) => envelopeOf(p.promotionIds[0]) === e.id);
      const claimed = onIt.reduce((a, p) => a + (p.amount ?? 0), 0);
      const paid = w.paymentConfirmations.filter((x) => onIt.some((p) => p.id === x.claimPackId)).reduce((a, x) => a + x.amount, 0);
      return { id: e.id, name: e.name, figures: { cap: pos.cap, committed: pos.committed, claimed, settled: paid } };
    });
  const coverage = evidenceCoverage({ ...w, claims: w.claims.filter((c) => c.principalId === principalId) });
  const names = new Map(mine.map((p) => [p.id, p.name]));
  const reviewable = new Set(reviewablePromotionIds(w, asOf));
  return {
    principalName: w.principals.find((p) => p.id === principalId)?.name ?? principalId,
    envelopes,
    granted: envelopes.reduce((a, e) => a + e.figures.cap, 0),
    committed: envelopes.reduce((a, e) => a + e.figures.committed, 0),
    claimedFromYou: envelopes.reduce((a, e) => a + e.figures.claimed, 0),
    paid: envelopes.reduce((a, e) => a + e.figures.settled, 0),
    evidenceShare: coverage.share,
    evidenceHeld: coverage.held,
    returns: mechanicReturns(w, mine.filter((p) => reviewable.has(p.id)).map((p) => p.id)),
    mosaic: w.evidence
      .filter((e) => names.has(e.promotionId) && isVerified(e))
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))
      .slice(0, 6)
      .map((e) => ({ evidence: e, storeName: w.stores.find((s) => s.id === e.storeId)?.name ?? e.storeId, promotionName: names.get(e.promotionId) ?? e.promotionId })),
    awaiting: packRows(w, { principalId }).filter((r) => r.pack.status === "submitted")
  };
}
```

`src/screens/principal/PhotoMosaic.tsx`:
```tsx
import type { Evidence } from "@/domain/types";
import { formatDate } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { ShelfIllustration } from "@/ui/signature/ShelfIllustration";

/** A dense mosaic of verified shelf photos: the picture, the store and the promotion, each labelled as a drawn stand-in. */
export function PhotoMosaic({ items }: { items: Array<{ evidence: Evidence; storeName: string; promotionName: string }> }) {
  return (
    <ul aria-label="Verified shelf photos" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map(({ evidence: e, storeName, promotionName }) => (
        <li key={e.id} className="min-w-0 space-y-1">
          <div className="relative aspect-[4/3] overflow-hidden rounded-control border border-border bg-surface">
            <ShelfIllustration seed={e.photo.seed} display={e.photo.display} priceTag={e.photo.priceTag} brandHue={e.photo.brandHue} />
            <StatusChip className="absolute start-1 top-1 bg-bg">Illustrative</StatusChip>
          </div>
          <p className="truncate text-sm font-medium">{storeName}</p>
          <p className="truncate text-xs text-muted">
            {promotionName} · {formatDate(e.capturedAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}
```

`src/screens/principal/Overview.tsx`:
```tsx
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { MechanicReturns } from "../shared/MechanicReturns";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { OVERVIEW_KEYS, overviewView, type OverviewView } from "./overview.logic";
import { PhotoMosaic } from "./PhotoMosaic";

function Awaiting({ v }: { v: OverviewView }) {
  if (v.awaiting.length === 0) return <EmptyState icon={<CircleCheck />} title="Nothing to confirm" body="When Crescent Bay submits a claim pack, it waits here with its evidence." />;
  return (
    <ul className="divide-y divide-border rounded-panel border border-border">
      {v.awaiting.map((r) => (
        <li key={r.pack.id}>
          <Link to={recordHref("principal", "claimPack", r.pack.id) ?? pagePath("principal", "claim-packs")} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 hover:bg-surface">
            <span className="min-w-0">
              <span className="block font-medium">{r.promotionNames.join(", ")}</span>
              <span className="block font-mono text-xs text-muted">{r.pack.id}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-semibold tabular-nums">{formatAed(r.amount)}</span>
              <StatusChip tone="proof">{formatPct(r.evidenceCoverage)} evidenced</StatusChip>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The brand owner's landing (Daniel, Halden): what the support bought, and the packs awaiting confirmation (Act 4). */
export default function Overview() {
  const slice = useWorldSlice(OVERVIEW_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : overviewView(slice.data, asOf, scopeFor(role, slice.data.people).principalId ?? "")), [slice.data, asOf, role]);
  const state = { ...slice, data: view };
  const sk = <Skeleton className="h-40 w-full" />;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="What your support bought" meta={view === undefined ? "Loading" : `${view.principalName} · computed from Crescent Bay's records`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Support granted", value: formatAed(v.granted, { compact: true }), note: `${v.envelopes.length} envelopes` },
              { label: "Committed to promotions", value: formatAed(v.committed, { compact: true }) },
              { label: "Claimed from you", value: formatAed(v.claimedFromYou, { compact: true }), to: pagePath("principal", "claim-packs") },
              { label: "Paid", value: formatAed(v.paid, { compact: true }) },
              { label: "Spend with evidence", value: formatPct(v.evidenceShare, 1), note: `${formatAed(v.evidenceHeld, { compact: true })} held for missing proof` }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Your envelopes">
            <Loaded slice={state} label="Your envelopes" skeleton={sk}>
              {(v) => (
                <div className="space-y-5">
                  {v.envelopes.map((e) => (
                    <EnvelopeBar key={e.id} label={e.name} figures={e.figures} labels={{ settled: "Paid", claimed: "Claimed from you" }} />
                  ))}
                </div>
              )}
            </Loaded>
          </Panel>
          <Panel title="Return by mechanic">
            <Loaded slice={state} label="Return by mechanic" skeleton={sk}>
              {(v) => <MechanicReturns rows={v.returns} />}
            </Loaded>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="Claim packs awaiting your confirmation">
            <Loaded slice={state} label="Claim packs awaiting your confirmation" skeleton={sk}>
              {(v) => <Awaiting v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Proof from the shelf">
            <Loaded slice={state} label="Proof from the shelf" skeleton={sk}>
              {(v) =>
                v.mosaic.length === 0 ? (
                  <EmptyState title="No verified photos yet" body="Verified shelf photos from your promotions appear here." />
                ) : (
                  <div className="space-y-2">
                    <PhotoMosaic items={v.mosaic} />
                    <p className="text-xs text-muted">Every photo passed the display, SKU and price checks and was taken at the store inside the promotion window.</p>
                  </div>
                )
              }
            </Loaded>
          </Panel>
        </div>
      </div>
    </div>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
const ClaimPacks = lazy(() => import("@/screens/packs/ClaimPacks"));

export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard")),
  "retail/desk": lazy(() => import("@/screens/retail/RetailDesk")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputes")),
  "claims/claim-packs": ClaimPacks,
  "principal/overview": lazy(() => import("@/screens/principal/Overview")),
  "principal/claim-packs": ClaimPacks
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));
const ClaimPackRecord = lazy(() => import("@/screens/packs/ClaimPackRecord"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputeRecord")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputeRecord")),
  "claims/claim-packs": ClaimPackRecord,
  "principal/claim-packs": ClaimPackRecord
};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/principal/overview.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 498 passed (3 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/principal.spec.ts`
Expected: 4 passed.

Run: `npx playwright test`
Expected: 67 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/principal.spec.ts src/app/pages.ts src/screens/principal/Overview.tsx src/screens/principal/PhotoMosaic.tsx src/screens/principal/overview.logic.test.ts src/screens/principal/overview.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): principal overview of what the support bought, with packs awaiting confirmation" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Promotion 360

One promotion's whole record: the 10-stage lifecycle strip with its gates (budget, terms, readiness shortfalls, evidence 11/14, claims in dispute, review), the key figures, and tabs switched by role: the two-sided ledger (retailer deducted / disputed / recovered / settled against principal claimed / confirmed / paid, reconciling to the same evidence, with the promotion's one live claim pack, never a draft for the brand owner), plan lines, the envelope position, approvals, terms, readiness, execution with the Rules live-status sentence, the uplift review with its stored verdict, and the activity log. A brand owner sees only the promotions it funds.

**Files:**
- Create: `app/src/screens/promotion/promotion360.logic.ts`, `app/src/screens/promotion/promotion360.logic.test.ts`, `app/src/screens/promotion/Promotion360.tsx`, `app/e2e/promotion360.spec.ts`
- Replace in full: `app/src/app/pages.ts`

**Interfaces:**
- Consumes: `OPEN_DISPUTE` (Task 4); `scopeFor`, `personName`, `recordHref`, `StatStrip`, `ProofMark` (Task 1); `BarList`, `DataTable` (Task 2); `EvidenceCard` (Task 6); `livePackFor`, `PACK_STATUS_LABEL` (Task 10); 2C `envelopeWithPlan`, `executionStatus`, `isVerified`, `readinessPosition`, `reviewablePromotionIds`, `upliftReview`; 2A `LifecycleStrip`, `EnvelopeBar`, `Tabs`, `AiCard`.
- Produces:
  - `src/screens/promotion/promotion360.logic.ts`: `PROMOTION_KEYS`, `PromotionSlice`, `TabKey`, `Ledger`, `Promotion360View` (with `livePack`), `tabsFor(role)`, `promotion360View(w, id, asOf)`
  - `Promotion360` (default, `{ id }`); `RECORD_PAGES` for `claims/desk`, `executive/promotions`, `principal/promotions`, `trade/promotions`

- [ ] **Step 1: Write the failing tests**

`src/screens/promotion/promotion360.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { envelopeWithPlan, executionStatus, upliftReview } from "@/domain/engines";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { promotion360View, tabsFor } from "./promotion360.logic";

describe("promotion360View", () => {
  const w = buildSeedWorld();
  const v = promotion360View(w, "PRM-2026-0142", DEMO_DESIGN_NOW);
  if (v === null) throw new Error("Summer Chill missing");

  it("tells Summer Chill's story: Halden × Palmgate, AED 420,000, price-off 252,000 and display 168,000", () => {
    expect([v.promotion.name, v.partnerName, v.principalName, v.promotion.plannedSpend]).toEqual(["Summer Chill", "Palmgate Hypermarkets", "Halden Beverages", 420_000]);
    expect(v.mix.map((m) => [m.mechanicId, m.spend])).toEqual([["mech-price-off", 252_000], ["mech-display", 168_000]]);
    expect(v.lines).toHaveLength(17);
  });
  it("computes the envelope, execution and review with the 2C engines", () => {
    expect(v.budget).toEqual(envelopeWithPlan(v.promotion, w.supportEnvelopes, w));
    expect(v.execution).toEqual(executionStatus(v.promotion, w.evidence, w.storeVisits));
    expect(v.review?.upliftPct).toBe(upliftReview(w, "PRM-2026-0142").upliftPct);
    expect(v.stage.current).toBe("claim");
    expect(v.stage.flags.execute).toMatchObject({ flag: "warn", note: "Evidence 11/14" });
  });
  it("puts both sides of the money in one ledger: 468,200 + 22,800 deducted by Palmgate, nothing claimed from Halden yet", () => {
    expect(v.ledger.retailer.deducted).toBe(468_200 + 22_800);
    expect(v.ledger.retailer.settled).toBe(277_400 + 22_800);
    expect(v.ledger.principal).toEqual({ claimed: 0, confirmed: 0, paid: 0 });
    expect(v.livePack).toMatchObject({ id: "CP-2026-014", status: "draft" });
    expect(v.claims.map((c) => c.claim.id)).toEqual(["DN-PG-2291", "DN-PG-2244"]);
    expect(v.verdict?.id).toBe("AI-RV-SC-PRM-2026-0142");
    expect(v.activity.length).toBeGreaterThan(3);
  });
  it("switches panels by role and returns null for an unknown promotion", () => {
    expect(tabsFor("principal")).not.toContain("approvals");
    expect(tabsFor("claims")[0]).toBe("claims");
    expect(promotion360View(w, "PRM-0000-0000", DEMO_DESIGN_NOW)).toBeNull();
  });
});
```

`e2e/promotion360.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Promotion 360 shows the lifecycle, the two-sided ledger and every section from records", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/desk/PRM-2026-0142");
  await expect(page.getByRole("heading", { level: 2, name: /Summer Chill · PRM-2026-0142/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Promotion lifecycle" })).toContainText("Claim: current stage");
  await expect(page.getByRole("region", { name: "Retailer side: Palmgate Hypermarkets" })).toContainText("AED 491,000");
  await expect(page.getByRole("region", { name: "Brand owner side: Halden Beverages" })).toBeVisible();
  await page.getByRole("tab", { name: "Plan" }).click();
  await expect(page.getByRole("table", { name: "Plan lines" }).getByRole("row")).toHaveCount(18);
  await page.getByRole("tab", { name: "Execution" }).click();
  await expect(page.getByText("11 of 14 stores verified; 3 visits missed")).toBeVisible();
  await page.getByRole("tab", { name: "Review" }).click();
  await expect(page.getByRole("region", { name: /AI \+ rules: Review verdict · draft/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard: arrow keys move between tabs; a claim opens from the ledger", async ({ page }) => {
  await page.goto("/?as=claims#/claims/desk/PRM-2026-0142");
  await page.getByRole("tab", { name: "Claims" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Plan" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Claims" }).click();
  await page.getByRole("link", { name: "DN-PG-2291" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
});

test("the brand owner sees its own promotions, without the internal approval panels", async ({ page }) => {
  await page.goto("/?as=principal#/principal/promotions/PRM-2026-0142");
  await expect(page.getByRole("tab", { name: "Approvals" })).toHaveCount(0);
  await page.goto("/?as=principal#/principal/promotions/PRM-2026-0133");
  await expect(page.getByText("Promotion PRM-2026-0133 was not found")).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`Promotion 360 fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=executive#/executive/promotions/PRM-2026-0142");
    await expect(page.getByRole("region", { name: "Retailer side: Palmgate Hypermarkets" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/screens/promotion/promotion360.logic.test.ts`
Expected: FAIL: `Failed to resolve import "./promotion360.logic"`.

- [ ] **Step 3: Create or replace the implementation files**

`src/screens/promotion/promotion360.logic.ts`:
```ts
// Promotion 360: one promotion's whole record. Envelope position, execution status, evidence, the two-sided
// ledger and the uplift review are computed by the 2C engines now; approvals, terms, the review verdict and the
// activity log are stored records.
import { envelopeWithPlan, executionStatus, isVerified, readinessPosition, reviewablePromotionIds, upliftReview, type EnvelopePosition, type ExecutionStatus, type ReadinessPosition, type UpliftReview } from "@/domain/engines";
import type { ActivityEntry, AiOutput, ApprovalEntry, Claim, ClaimPack, Evidence, Promotion, PromotionLine, Scorecard, StageKey, StoreReadiness, TradeTerms, World } from "@/domain/types";
import type { StageFlag } from "@/ui/signature/geometry";
import { formatAed } from "@/lib/format";
import { OPEN_DISPUTE } from "../claims/desk.logic";
import { livePackFor } from "../packs/claimPack.logic";
import { personName } from "../shared/people";

export const PROMOTION_KEYS = [
  "promotions", "promotionLines", "mechanics", "skus", "categories", "stores", "supportEnvelopes", "claims", "claimLines", "settlements", "evidence", "storeVisits",
  "storeReadiness", "tradeTerms", "people", "retailPartners", "principals", "brands", "claimPacks", "paymentConfirmations", "disputes", "activity", "aiOutputs",
  "scorecards", "sellOut"
] as const;
export type PromotionSlice = Pick<World, (typeof PROMOTION_KEYS)[number]>;

export type TabKey = "plan" | "budget" | "approvals" | "terms" | "readiness" | "execution" | "claims" | "review" | "activity";

export interface Ledger {
  retailer: { deducted: number; disputed: number; recovered: number; writtenOff: number; settled: number };
  principal: { claimed: number; confirmed: number; paid: number };
}

export interface Promotion360View {
  promotion: Promotion;
  partnerName: string;
  principalName: string;
  brandName: string;
  ownerName: string;
  envelopeName: string;
  stage: { current: StageKey; flags: Partial<Record<StageKey, { flag: StageFlag; note?: string }>> };
  lines: Array<{ line: PromotionLine; mechanicName: string; item: string }>;
  mix: Array<{ mechanicId: string; name: string; spend: number }>;
  budget: EnvelopePosition;
  approvals: Array<ApprovalEntry & { byName: string }>;
  terms: TradeTerms | null;
  readiness: Array<{ record: StoreReadiness; storeName: string; position: ReadinessPosition }>;
  execution: ExecutionStatus;
  photos: Array<{ evidence: Evidence; storeName: string }>;
  ledger: Ledger;
  /** The promotion's one live claim pack (draft, submitted or disputed), if any. */
  livePack: ClaimPack | null;
  /** The retailer's claims on this promotion, newest first. */
  claims: Array<{ claim: Claim; settled: number; disputed: number }>;
  review: UpliftReview | null;
  scorecard: Scorecard | null;
  verdict: AiOutput | null;
  activity: ActivityEntry[];
}

/** Tabs each role sees (EXPERIENCE §3: panels switch on and off by role). */
export function tabsFor(role: string): TabKey[] {
  if (role === "principal") return ["claims", "plan", "budget", "execution", "review", "activity"];
  return ["claims", "plan", "budget", "approvals", "terms", "readiness", "execution", "review", "activity"];
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function promotion360View(w: PromotionSlice, id: string, asOf: string): Promotion360View | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) return null;
  const lines = w.promotionLines.filter((l) => l.promotionId === id);
  const storeName = (sid: string | null) => (sid === null ? "" : (w.stores.find((s) => s.id === sid)?.name ?? sid));
  const mechanicName = (mid: string) => w.mechanics.find((m) => m.id === mid)?.name ?? mid;
  const budget = envelopeWithPlan(p, w.supportEnvelopes, w);
  const execution = executionStatus(p, w.evidence, w.storeVisits);
  const terms = w.tradeTerms.find((t) => t.promotionId === id) ?? null;
  const readiness = w.storeReadiness.filter((r) => r.promotionId === id).map((r) => ({ record: r, storeName: storeName(r.storeId), position: readinessPosition(r) }));
  const claims = w.claims.filter((c) => c.promotionId === id && c.status !== "void");
  const claimLines = w.claimLines.filter((l) => claims.some((c) => c.id === l.claimId));
  const lineIds = new Set(claimLines.map((l) => l.id));
  const settled = sum(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => lineIds.has(a.lineId)).map((a) => a.amount));
  const packs = w.claimPacks.filter((c) => c.promotionIds.includes(id) && c.amount !== null && c.status !== "withdrawn");
  const scorecard = w.scorecards.find((s) => s.promotionId === id) ?? null;
  const held = sum(w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId) && OPEN_DISPUTE.has(d.status)).map((d) => d.amount));
  const photoScope = p.storeIds.length;

  const flags: Promotion360View["stage"]["flags"] = {};
  if (p.approvals.length > 0 || p.status === "approved" || p.status === "closed") flags.budget = { flag: budget.tone === "critical" ? "blocked" : budget.tone === "attention" ? "warn" : "ok", note: `${Math.round(budget.utilisationWithPreview * 100)}% of the envelope` };
  if (terms !== null) flags.publish = { flag: terms.status === "accepted" ? "ok" : "warn", note: terms.status === "accepted" ? "Terms accepted" : "Terms not yet accepted" };
  if (readiness.length > 0) {
    const short = readiness.filter((r) => r.position.stockShortfall > 0 || (r.position.receiptVariance ?? 0) < 0).length;
    flags.readiness = { flag: short > 0 ? "warn" : "ok", note: short > 0 ? `${short} stores short` : "Stock confirmed" };
  }
  if (execution.verifiedStoreIds.length > 0 || ["execute", "claim", "settle", "review", "closed"].includes(p.stage)) flags.execute = { flag: execution.verifiedStoreIds.length === photoScope ? "ok" : "warn", note: `Evidence ${execution.verifiedStoreIds.length}/${photoScope}` };
  if (claims.length > 0) flags.claim = { flag: held > 0 ? "warn" : "ok", note: held > 0 ? `${formatAed(held)} in dispute` : "No open disputes" };
  if (scorecard !== null) flags.review = { flag: scorecard.status === "final" ? "ok" : "warn", note: scorecard.status === "final" ? "Review final" : "Review in draft" };

  const mix = [...new Set(lines.map((l) => l.mechanicId))].map((mid) => ({ mechanicId: mid, name: mechanicName(mid), spend: sum(lines.filter((l) => l.mechanicId === mid).map((l) => l.plannedSpend)) })).sort((a, b) => b.spend - a.spend);
  const relatedRefs = new Set([id, ...claims.map((c) => c.id), ...claimLines.map((l) => l.id), ...w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId)).map((d) => d.id), ...w.settlements.filter((s) => claims.some((c) => c.id === s.claimId)).map((s) => s.id), ...packs.map((c) => c.id)]);
  return {
    promotion: p,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    principalName: w.principals.find((r) => r.id === p.principalId)?.name ?? p.principalId,
    brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
    ownerName: personName(w.people, p.ownerId),
    envelopeName: w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.name ?? p.envelopeId,
    stage: { current: p.stage === "closed" ? "review" : p.stage, flags },
    lines: lines.map((l) => ({ line: l, mechanicName: mechanicName(l.mechanicId), item: l.skuId !== null ? (w.skus.find((s) => s.id === l.skuId)?.name ?? l.skuId) : l.storeId !== null ? storeName(l.storeId) : (l.note ?? "Partner-wide") })),
    mix,
    budget,
    approvals: p.approvals.map((a) => ({ ...a, byName: personName(w.people, a.byId) })),
    terms,
    readiness,
    execution,
    photos: w.evidence.filter((e) => e.promotionId === id && isVerified(e)).sort((a, b) => a.storeId.localeCompare(b.storeId)).map((e) => ({ evidence: e, storeName: storeName(e.storeId) })),
    ledger: {
      retailer: { deducted: sum(claimLines.map((l) => l.claimedAmount)), disputed: sum(claimLines.map((l) => l.disputedAmount)), recovered: sum(claimLines.map((l) => l.recoveredAmount)), writtenOff: sum(claimLines.map((l) => l.writtenOffAmount)), settled },
      principal: {
        claimed: sum(packs.filter((c) => c.status !== "draft").map((c) => c.amount ?? 0)),
        confirmed: sum(packs.filter((c) => c.status === "confirmed" || c.status === "paid").map((c) => c.amount ?? 0)),
        paid: sum(w.paymentConfirmations.filter((x) => packs.some((c) => c.id === x.claimPackId)).map((x) => x.amount))
      }
    },
    livePack: livePackFor(w, id),
    claims: [...claims]
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .map((c) => {
        const ids = new Set(claimLines.filter((l) => l.claimId === c.id).map((l) => l.id));
        return { claim: c, settled: sum(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => ids.has(a.lineId)).map((a) => a.amount)), disputed: sum(claimLines.filter((l) => l.claimId === c.id).map((l) => l.disputedAmount)) };
      }),
    review: reviewablePromotionIds(w, asOf).includes(id) ? upliftReview(w, id) : null,
    scorecard,
    verdict: w.aiOutputs.find((o) => o.id === scorecard?.verdictId) ?? null,
    activity: w.activity.filter((a) => relatedRefs.has(a.recordRef.id)).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
  };
}
```

`src/screens/promotion/Promotion360.tsx`:
```tsx
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { FileSearch } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDate, formatDateTime, formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { BarList } from "@/ui/charts/BarList";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { AiCard } from "@/ui/signature/AiCard";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { LifecycleStrip } from "@/ui/signature/LifecycleStrip";
import { PACK_STATUS_LABEL } from "../packs/claimPack.logic";
import { EvidenceCard } from "../shared/EvidenceCard";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ProofMark } from "../shared/ProofMark";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { PROMOTION_KEYS, promotion360View, tabsFor, type Promotion360View, type TabKey } from "./promotion360.logic";

const TAB_LABEL: Record<TabKey, string> = { plan: "Plan", budget: "Budget", approvals: "Approvals", terms: "Terms", readiness: "Readiness", execution: "Execution", claims: "Claims", review: "Review", activity: "Activity" };
const DECISION = { approved: "Approved", approved_with_note: "Approved with note", sent_back: "Sent back", rejected: "Rejected" } as const;

function LivePack({ v }: { v: Promotion360View }) {
  const { role } = useSession();
  const pack = v.livePack;
  // A brand owner never sees a draft (Design decision 10).
  if (pack === null || (role === "principal" && pack.status === "draft")) return null;
  const href = recordHref(role, "claimPack", pack.id);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">Live claim pack</span>
      {href !== null ? (
        <Link to={href} className="font-mono text-xs text-primary hover:underline">
          {pack.id}
        </Link>
      ) : (
        <span className="font-mono text-xs">{pack.id}</span>
      )}
      <StatusChip>{PACK_STATUS_LABEL[pack.status]}</StatusChip>
    </p>
  );
}

function Ledger({ v }: { v: Promotion360View }) {
  const r = v.ledger.retailer;
  const p = v.ledger.principal;
  const row = (label: string, value: number) => (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 last:border-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium tabular-nums">{formatAed(value)}</dd>
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label={`Retailer side: ${v.partnerName}`} className="rounded-panel border border-border p-3">
          <h3 className="mb-1 text-sm font-semibold">Retailer side · {v.partnerName}</h3>
          <dl>
            {row("Deducted", r.deducted)}
            {row("In dispute", r.disputed)}
            {row("Recovered", r.recovered)}
            {row("Written off", r.writtenOff)}
            {row("Settled", r.settled)}
          </dl>
        </section>
        <section aria-label={`Brand owner side: ${v.principalName}`} className="rounded-panel border border-border p-3">
          <h3 className="mb-1 text-sm font-semibold">Brand owner side · {v.principalName}</h3>
          <dl>
            {row("Claimed", p.claimed)}
            {row("Confirmed", p.confirmed)}
            {row("Paid", p.paid)}
          </dl>
          <LivePack v={v} />
        </section>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <ProofMark verified={v.execution.verifiedStoreIds.length} total={v.execution.total} />
        <span className="text-muted">Both sides reconcile to the same store evidence.</span>
      </div>
      <Claims v={v} />
    </div>
  );
}

function Claims({ v }: { v: Promotion360View }) {
  const { role } = useSession();
  if (v.claims.length === 0) return <p className="text-sm text-muted">No claims against this promotion yet.</p>;
  return (
    <section aria-label="Claims on this promotion" className="space-y-2">
      <h3 className="text-sm font-semibold">Claims on this promotion</h3>
      <ul className="divide-y divide-border rounded-panel border border-border text-sm">
        {v.claims.map(({ claim: c, settled, disputed }) => {
          const href = recordHref(role, "claim", c.id);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              {href !== null ? (
                <Link to={href} className="font-mono text-xs text-primary hover:underline">
                  {c.id}
                </Link>
              ) : (
                <span className="font-mono text-xs">{c.id}</span>
              )}
              <span className="text-muted">received {formatDate(c.receivedAt)}</span>
              <span className="ms-auto whitespace-nowrap tabular-nums">
                {formatAed(c.documentTotal)} · {formatAed(settled)} settled{disputed > 0 ? ` · ${formatAed(disputed)} in dispute` : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Body({ v, people }: { v: Promotion360View; people: Parameters<typeof EvidenceCard>[0]["people"] }) {
  const { role } = useSession();
  const tabs = tabsFor(role);
  const p = v.promotion;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            {p.name} · <span className="font-mono text-base">{p.id}</span>
          </>
        }
        chips={<StatusChip tone={p.status === "approved" || p.status === "closed" ? "proof" : "attention"}>{p.status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</StatusChip>}
        meta={`${v.brandName} × ${v.partnerName} · ${formatDate(p.start)} to ${formatDate(p.end)} · owner ${v.ownerName}`}
      />
      <div className="rounded-panel border border-border p-4">
        <LifecycleStrip current={v.stage.current} flags={v.stage.flags} />
      </div>
      <StatStrip
        label="Promotion figures"
        stats={[
          { label: "Planned spend", value: formatAed(p.plannedSpend), note: p.requestedSpend !== null && p.requestedSpend !== p.plannedSpend ? `${formatAed(p.requestedSpend)} requested` : undefined },
          { label: "Mechanics", value: String(v.mix.length), note: v.mix.map((m) => m.name).join(", ") },
          { label: "Stores", value: String(p.storeIds.length) },
          { label: "Evidence", value: `${v.execution.verifiedStoreIds.length} of ${v.execution.total}`, note: "Stores verified" },
          { label: "Envelope with this plan", value: formatPct(v.budget.utilisationWithPreview), note: v.envelopeName }
        ]}
      />
      <Tabs defaultValue={tabs[0]}>
        <div data-scroll-x className="overflow-x-auto">
          <TabsList label="Promotion sections" className="min-w-max">
            {tabs.map((t) => (
              <TabsTrigger key={t} value={t}>
                {TAB_LABEL[t]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="claims">
          <Panel title="Two-sided ledger" actions={<RulesChip label="Computed from records" />}>
            <Ledger v={v} />
          </Panel>
        </TabsContent>
        <TabsContent value="plan">
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <Panel title="Spend by mechanic" className="xl:col-span-4">
              <BarList label="Planned spend by mechanic" data={v.mix.map((m) => ({ key: m.mechanicId, label: m.name, value: m.spend, display: formatAed(m.spend) }))} />
            </Panel>
            <Panel title="Plan lines" className="xl:col-span-8" bodyClassName="p-0">
              <DataTable
                caption="Plan lines"
                rows={v.lines}
                rowKey={(x) => x.line.id}
                columns={[
                  { key: "id", header: "Line", hideOnMobile: true, cell: (x) => <span className="font-mono text-xs">{x.line.id.replace(`${p.id}-`, "")}</span> },
                  { key: "mechanic", header: "Mechanic", cell: (x) => x.mechanicName },
                  { key: "item", header: "SKU or store", cell: (x) => x.item },
                  { key: "qty", header: "Quantity", align: "end", hideOnMobile: true, cell: (x) => x.line.plannedQty.toLocaleString("en-US") },
                  { key: "target", header: "Target", align: "end", hideOnMobile: true, cell: (x) => (x.line.targetQty === null ? <span className="text-muted">None</span> : x.line.targetQty.toLocaleString("en-US")) },
                  { key: "spend", header: "Spend", align: "end", cell: (x) => <span className="whitespace-nowrap">{formatAed(x.line.plannedSpend)}</span> }
                ]}
              />
            </Panel>
          </div>
        </TabsContent>
        <TabsContent value="budget">
          <Panel title={v.envelopeName} actions={<RulesChip label="Envelope engine" />}>
            <EnvelopeBar label="Committed, claimed and settled on the envelope" figures={{ cap: v.budget.cap, committed: v.budget.committed, claimed: v.budget.claimed, settled: v.budget.settled, preview: v.budget.preview }} />
          </Panel>
        </TabsContent>
        <TabsContent value="approvals">
          <Panel title="Approvals">
            {v.approvals.length === 0 ? (
              <p className="text-sm text-muted">Not submitted for approval yet.</p>
            ) : (
              <ol className="space-y-2 text-sm">
                {v.approvals.map((a, i) => (
                  <li key={i} className="rounded-panel border border-border p-3">
                    <span className="font-medium">{a.step === "funds" ? "Funds step" : "Authority step"}</span> · {DECISION[a.decision]} by {a.byName} · <span className="tabular-nums">{formatDateTime(a.at)}</span>
                    {a.note !== null && <p className="mt-1 text-muted">{a.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="terms">
          <Panel title="Trade terms">
            {v.terms === null ? (
              <p className="text-sm text-muted">Terms are generated once the promotion is approved.</p>
            ) : (
              <p className="text-sm">
                <span className="font-mono text-xs">{v.terms.id}</span> · {v.terms.status === "accepted" ? `Accepted ${v.terms.acceptedAt !== null ? formatDate(v.terms.acceptedAt) : ""}` : v.terms.status} · slots: {v.terms.slotsCommitted ?? "not committed yet"}
                {v.terms.erpOrderRef !== null && ` · order ${v.terms.erpOrderRef} recorded to the simulated ERP`}
              </p>
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="readiness">
          <Panel title="Stock readiness" bodyClassName="p-0">
            <DataTable
              caption="Stock readiness by store"
              rows={v.readiness}
              rowKey={(x) => x.record.id}
              empty={<p className="p-4 text-sm text-muted">Readiness is checked once the terms are accepted.</p>}
              columns={[
                { key: "store", header: "Store", cell: (x) => x.storeName },
                { key: "planned", header: "Planned", align: "end", cell: (x) => x.record.plannedQty.toLocaleString("en-US") },
                { key: "short", header: "Stock short", align: "end", cell: (x) => (x.position.stockShortfall > 0 ? <StatusChip tone="attention">{x.position.stockShortfall.toLocaleString("en-US")} cases</StatusChip> : "None") },
                { key: "receipt", header: "Receipt", align: "end", hideOnMobile: true, cell: (x) => (x.position.receiptVariance === null ? <span className="text-muted">Not received</span> : x.position.receiptVariance < 0 ? <StatusChip tone="attention">{Math.abs(x.position.receiptVariance)} short</StatusChip> : "In full") }
              ]}
            />
          </Panel>
        </TabsContent>
        <TabsContent value="execution">
          <Panel title="Execution" actions={<RulesChip label="Live status by rules" />}>
            <div className="space-y-3">
              <p className="font-medium">{v.execution.text}</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {v.photos.slice(0, 8).map((x) => (
                  <EvidenceCard key={x.evidence.id} evidence={x.evidence} storeName={x.storeName} people={people} />
                ))}
              </div>
            </div>
          </Panel>
        </TabsContent>
        <TabsContent value="review">
          <Panel title="Was the lift real?" actions={<RulesChip label="Uplift engine" />}>
            {v.review === null ? (
              <p className="text-sm text-muted">The review opens once the promotion has ended.</p>
            ) : (
              <div className="space-y-3 text-sm">
                <p>
                  <span className="font-medium tabular-nums">+{formatPct(v.review.upliftPct, 1)}</span> over a seasonal baseline of <span className="tabular-nums">{Math.round(v.review.baselineUnits).toLocaleString("en-US")}</span> cases; net of cannibalisation (<span className="tabular-nums">{Math.round(v.review.cannibalisedUnits).toLocaleString("en-US")}</span>) and the post-promotion dip (<span className="tabular-nums">{Math.round(v.review.dipUnits).toLocaleString("en-US")}</span>), <span className="font-medium tabular-nums">{Math.round(v.review.netIncrementalUnits).toLocaleString("en-US")}</span> incremental cases.
                </p>
                {v.verdict !== null && (
                  <AiCard title={`Review verdict · ${v.scorecard?.status === "final" ? "final" : "draft"}`} tag={v.verdict.tag} state={v.verdict.state} model={v.verdict.model} basis={v.verdict.basis} generatedAt={v.verdict.generatedAt}>
                    {v.verdict.text}
                  </AiCard>
                )}
              </div>
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="activity">
          <Panel title="Activity" bodyClassName="p-0">
            <ol aria-label="Activity log" className="divide-y divide-border">
              {v.activity.slice(0, 40).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                  <span className="text-xs text-muted tabular-nums">{formatDateTime(a.at)}</span>
                  {a.actor.kind === "agent" ? <AgentChip name={AGENTS[a.actor.agent].name} kind={AGENTS[a.actor.agent].tag === "Rules" ? "rules" : "ai+rules"} /> : <span className="font-medium">{people.find((x) => x.id === (a.actor as { personId: string }).personId)?.name ?? ""}</span>}
                  <span className="min-w-0 flex-1">{a.summary}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Promotion 360: the whole promotion on one record, both sides of its money and its proof. */
export default function Promotion360({ id }: { id: string }) {
  const slice = useWorldSlice(PROMOTION_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const v = promotion360View(slice.data, id, asOf);
    // The session scope: a brand owner sees only the promotions it funds, a retailer only its own.
    const scope = scopeFor(role, slice.data.people);
    const outside = v !== null && ((scope.principalId !== undefined && v.promotion.principalId !== scope.principalId) || (scope.partnerId !== undefined && v.promotion.partnerId !== scope.partnerId));
    return { v: outside ? null : v, people: slice.data.people };
  }, [slice.data, id, asOf, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This promotion" skeleton={<PageSkeleton />}>
      {({ v, people }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState icon={<FileSearch />} title={`Promotion ${id} was not found`} body="Check the reference, or open it from a claim or claim pack." action={<Link to={pagePath(role, role === "claims" ? "desk" : "promotions")} className="text-primary underline">Back</Link>} />
          </div>
        ) : (
          <Body v={v} people={people} />
        )
      }
    </Loaded>
  );
}
```

Replace `src/app/pages.ts` with (the full registry as it stands after this task):

`src/app/pages.ts`:
```ts
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
const ClaimPacks = lazy(() => import("@/screens/packs/ClaimPacks"));

export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard")),
  "retail/desk": lazy(() => import("@/screens/retail/RetailDesk")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputes")),
  "claims/claim-packs": ClaimPacks,
  "principal/overview": lazy(() => import("@/screens/principal/Overview")),
  "principal/claim-packs": ClaimPacks
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));
const ClaimPackRecord = lazy(() => import("@/screens/packs/ClaimPackRecord"));
const Promotion360 = lazy(() => import("@/screens/promotion/Promotion360"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputeRecord")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputeRecord")),
  "claims/claim-packs": ClaimPackRecord,
  "principal/claim-packs": ClaimPackRecord,
  "claims/desk": Promotion360,
  "executive/promotions": Promotion360,
  "principal/promotions": Promotion360,
  "trade/promotions": Promotion360
};
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/screens/promotion/promotion360.logic.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 502 passed (4 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/promotion360.spec.ts`
Expected: 5 passed.

Run: `npx playwright test`
Expected: 72 passed, zero console errors.

- [ ] **Step 5: Commit**

```bash
git add e2e/promotion360.spec.ts src/app/pages.ts src/screens/promotion/Promotion360.tsx src/screens/promotion/promotion360.logic.test.ts src/screens/promotion/promotion360.logic.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(screens): Promotion 360 with the lifecycle strip, the two-sided ledger and role-switched tabs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: The storyline end to end: Acts 1–4 on demo data, and the record-route guard

The roadmap's outcome for 2D: Acts 1–4 are clickable on demo data. One spec per act clicks through the storyline's beats with the story's numbers as literals (468,200 · 277,400 · 36,000 · 22,800 · 58,800 disputed · 46,800 recovered · 12,000 accepted · AED 486K over 9 lines · 6 deductions read · 2 to the exception queue). Later acts replay earlier beats through the UI first (each spec starts from a fresh browser). A unit test proves every place a screen links a record to has a registered record screen.

**Files:**
- Create: `app/src/app/records.test.ts`, `app/e2e/story.ts`, `app/e2e/story-act1.spec.ts`, `app/e2e/story-act2.spec.ts`, `app/e2e/story-act3.spec.ts`, `app/e2e/story-act4.spec.ts`

**Interfaces:**
- Consumes: Every earlier task; `RECORD_ROUTES` (Task 1); `RECORD_PAGES` (`@/app/pages`); `formatAed` (`src/lib/format.ts`, pure, imported by the Act 4 spec); `atDesignInstant`, `trackErrors` (`e2e/helpers.ts`).
- Produces:
  - `e2e/story.ts`: `raiseAct2Disputes(page)`, `replyAsRetailer(page)`, `settleAsAnalyst(page)`
  - `e2e/story-act1.spec.ts` … `story-act4.spec.ts`; `src/app/records.test.ts`

- [ ] **Step 1: Write the failing tests**

`src/app/records.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { RECORD_ROUTES } from "@/screens/shared/links";
import { RECORD_PAGES } from "./pages";

describe("record links and record pages", () => {
  it("register a record screen for every place a 2D screen links a record to", () => {
    const linked = Object.values(RECORD_ROUTES).flatMap((byRole) => Object.entries(byRole).map(([role, slug]) => `${role}/${slug}`));
    expect(linked.filter((key) => RECORD_PAGES[key] === undefined)).toEqual([]);
  });
});
```

`e2e/story.ts`:
```ts
// Storyline beats shared by the act specs (product/STORYLINE.md, Acts 1–4). Each act spec starts from a fresh
// browser context, so later acts replay the earlier beats through the UI first.
import { expect, type Page } from "@playwright/test";

/** Act 2: Mariam drafts and sends the dispute on DN-PG-2291 (36,000 gate hold + 22,800 duplicate). */
export async function raiseAct2Disputes(page: Page): Promise<void> {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  await page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toBeVisible();
}

/** Act 3, Faisal's side: concede two stores, send a photo for Motor City, accept the duplicate. */
export async function replyAsRetailer(page: Page): Promise<void> {
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-031");
  await page.getByRole("group", { name: "Palmgate Silicon Oasis" }).getByText("Accept the deduction").click();
  await page.getByRole("group", { name: "Palmgate Al Qusais" }).getByText("Accept the deduction").click();
  await page.getByRole("group", { name: "Palmgate Motor City" }).getByText("Send a photo").click();
  await page.getByLabel("Photo for Palmgate Motor City", { exact: true }).setInputFiles({ name: "motor-city-gondola.jpg", mimeType: "image/jpeg", buffer: Buffer.from("demo") });
  await expect(page.getByText("We accept the deduction for Palmgate Silicon Oasis and Palmgate Al Qusais (AED 24,000). We attached a photo from our staff for Palmgate Motor City.")).toBeVisible();
  await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-032");
  await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
}

/** Act 3, Mariam's side: confirm the display on Faisal's photo, resolve both disputes, approve the settlement. */
export async function settleAsAnalyst(page: Page): Promise<void> {
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await page.getByLabel("What you checked").fill("Gondola end with the promotion banner and the 1.5L range visible");
  await page.getByRole("button", { name: "Display is present" }).click();
  await page.getByRole("button", { name: "Resolve: AED 24,000 recovered, AED 12,000 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-032");
  await page.getByRole("button", { name: "Resolve: AED 22,800 recovered, AED 0 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Approve settlement of AED 144,000" }).click();
  await expect(page.getByText(/Saved to the demo data/)).toBeVisible();
}
```

`e2e/story-act1.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 1 · Where's the money? Hessa's cockpit, the overnight agents and the drill to Palmgate's deduction", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/");
  await expect(page).toHaveURL(/#\/executive\/cockpit$/);
  // The four deck metrics, live from records.
  const metrics = page.getByRole("region", { name: "Pilot metrics" });
  for (const label of ["Claim validation cycle", "Spend with evidence", "Caught before payment", "Reviewed before next cycle"]) await expect(metrics.getByText(label, { exact: true })).toBeVisible();
  // Below them: envelope burn by brand owner, leakage, ROI by mechanic.
  await expect(page.getByRole("region", { name: "Envelope burn by brand owner" }).getByRole("region", { name: "Halden Beverages" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Leakage caught per month" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Return by mechanic" }).getByText(/incremental cases per AED 1,000/)).toBeVisible();
  // The overnight agent strip, word for word.
  await expect(page.getByText("Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue")).toBeVisible();
  // "Which retailer over-claimed most?" Palmgate, drilling to its Summer Chill deduction.
  const overClaims = page.getByRole("list", { name: "Over-claimed by retailer, last 90 days" });
  await expect(overClaims.getByRole("listitem").first()).toContainText("Palmgate Hypermarkets");
  await overClaims.getByRole("link", { name: /Palmgate Hypermarkets/ }).click();
  await expect(page).toHaveURL(/#\/executive\/money-trail\/DN-PG-2291$/);
  await expect(page.getByRole("heading", { level: 2, name: /DN-PG-2291 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 468,200");
  await expect(page.getByRole("link", { name: "Summer Chill" })).toBeVisible();
  expect(errors).toEqual([]);
});
```

`e2e/story-act2.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 2 · Prove this deduction is wrong: 468,200 read into 5 lines, 277,400 settled, 36,000 gated, 22,800 duplicate, dispute sent", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/");
  await expect(page).toHaveURL(/#\/claims\/desk$/);
  await page.getByRole("link", { name: "Open exception" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  // The Claim Intake agent read the PDF into 5 lines, labelled as AI.
  await expect(page.getByRole("region", { name: "AI: What the reader found" })).toContainText("AED 468,200");
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 468,200");
  // 3 price-off lines settled straight through by the agent, AED 277,400, with its reasoning.
  const settlements = page.getByRole("region", { name: "Settlements and credit notes" });
  await expect(settlements).toContainText("STL-2026-0318");
  await expect(settlements).toContainText("AED 277,400");
  await expect(settlements.getByText("Straight-Through Settler")).toBeVisible();
  // Line 4: verified photos for 11 of 14 stores; the gate blocks 3 stores, AED 36,000.
  const gate = page.getByRole("region", { name: "Evidence gate · line 4" });
  await expect(gate.getByText("11 of 14")).toBeVisible();
  await expect(gate.getByText("AED 36,000 held for 3 stores")).toBeVisible();
  // Line 5: a duplicate of an August deduction, AED 22,800, found by rules and explained by AI.
  await expect(page.getByText(/This line repeats Palmgate reference PG-PO-7731/)).toBeVisible();
  await expect(page.getByRole("button", { name: /DN-PG-2291-L5 .*AED 22,800/ })).toBeVisible();
  // Mariam opens a blocked store: no photo and a missed visit.
  await gate.getByRole("button", { name: /Palmgate Motor City/ }).click();
  await expect(gate.getByText("No shelf photo from this store inside the promotion window.")).toBeVisible();
  await expect(gate.getByText(/was missed/)).toBeVisible();
  // Draft dispute: the letter cites the photos, the visit log and the earlier deduction; she edits and sends.
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  const composer = page.getByRole("region", { name: "Draft dispute" });
  await expect(composer.getByText(/^Repeats PG-PO-7731/)).toBeVisible();
  const letter = composer.getByLabel("Letter to Faisal Qureshi");
  await letter.fill(`${await letter.inputValue()}\n\nThe store photos and the visit log are attached.`);
  await composer.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toContainText("2 disputes are with Palmgate Hypermarkets");
  // The disputes appear on the board with an SLA clock.
  await page.goto("/?as=claims#/claims/disputes");
  const withRetailer = page.getByRole("region", { name: "With retailer", exact: true });
  await expect(withRetailer.getByText("DSP-2026-031")).toBeVisible();
  await expect(withRetailer.getByText("DSP-2026-032")).toBeVisible();
  await expect(withRetailer.getByText("Due in 10 days").first()).toBeVisible();
  expect(errors).toEqual([]);
});
```

`e2e/story-act3.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";
import { raiseAct2Disputes, replyAsRetailer, settleAsAnalyst } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 3 · Settle it without a fight: Faisal replies on his phone; 58,800 disputed, 46,800 recovered, 12,000 accepted; the cockpit moves", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/executive/cockpit");
  const caught = page.getByRole("region", { name: "Pilot metrics" }).getByText("Caught before payment", { exact: true }).locator("xpath=..");
  const before = await caught.innerText();
  await raiseAct2Disputes(page);
  // 58,800 disputed: the gate's 36,000 and the 22,800 duplicate.
  await expect(page.getByRole("region", { name: "Claim position" }).getByText("AED 58,800", { exact: true })).toBeVisible();

  // Faisal, in the partner view on a phone, sees the dispute with the evidence already attached.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=retail#/retail/desk");
  const awaiting = page.getByRole("region", { name: "Disputes awaiting your reply" });
  await expect(awaiting.getByText("DSP-2026-031")).toBeVisible();
  await expect(awaiting.getByText("DSP-2026-032")).toBeVisible();
  await awaiting.getByRole("link", { name: /DSP-2026-031/ }).click();
  await expect(page.getByRole("region", { name: "Crescent Bay's evidence" })).toContainText("Planned visit on");
  await replyAsRetailer(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Mariam checks Faisal's photo (the AI check connects in Phase 7), accepts it, resolves and settles.
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await expect(page.getByRole("region", { name: "Check the partner's photo" })).toContainText("AI preview · connects in Phase 7");
  await expect(page.getByText("Taken inside the promotion window.")).toBeVisible();
  await settleAsAnalyst(page);

  // The result: 58,800 disputed, 46,800 recovered, 12,000 accepted on the retailer's new evidence.
  const position = page.getByRole("region", { name: "Claim position" });
  await expect(position).toContainText("AED 46,800");
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await expect(page.getByRole("region", { name: "Outcome" })).toContainText("Accepted AED 12,000");
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  const settlements = page.getByRole("region", { name: "Settlements and credit notes" });
  await expect(settlements).toContainText("AED 144,000");
  await expect(settlements).toContainText("e-invoice style, issued");
  await expect(settlements).toContainText("ERP posting queued (simulated)");
  await page.goto("/?as=claims#/claims/disputes");
  const resolved = page.getByRole("region", { name: "Resolved", exact: true });
  await expect(resolved.getByText("DSP-2026-031")).toBeVisible();
  await expect(resolved.getByText("DSP-2026-032")).toBeVisible();
  await expect(resolved.getByText("Recovered AED 24,000")).toBeVisible();
  await expect(resolved.getByText("Recovered AED 22,800")).toBeVisible();

  // Caught before payment, and the cockpit number moves.
  await page.goto("/?as=executive#/executive/cockpit");
  await expect(caught).not.toHaveText(before);
  expect(errors).toEqual([]);
});
```

`e2e/story-act4.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { formatAed } from "../src/lib/format";
import { atDesignInstant, trackErrors } from "./helpers";
import { raiseAct2Disputes, replyAsRetailer, settleAsAnalyst } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

// The pack is what Summer Chill settled: 277,400 price-off (Act 2) + the August deduction 22,800 + display 132,000 proven + 12,000 accepted (Act 3).
const PACK = formatAed(277_400 + 22_800 + 132_000 + 12_000);

test("Act 4 · Show me what my support bought: the Principal Reporter's pack, submitted, confirmed, statement issued, payment recorded", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await raiseAct2Disputes(page);
  await replyAsRetailer(page);
  await settleAsAnalyst(page);

  // The Principal Reporter built the pack: spend by mechanic, 100% of spend with evidence, photos per store, uplift.
  await page.goto("/?as=claims#/claims/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Draft/ }).click();
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText(PACK);
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText("100%");
  await expect(page.getByRole("region", { name: "Spend by mechanic" })).toContainText("Display support");
  const gallery = page.getByRole("region", { name: "Evidence by store" });
  await gallery.getByRole("button", { name: /^Show all \d+ photos$/ }).click();
  await expect(gallery.getByText("Palmgate Motor City")).toBeVisible();
  await expect(page.getByRole("region", { name: "Sell-out uplift" })).toContainText("Summer Chill");
  await expect(page.getByRole("region", { name: /What the support bought · written at the time of drafting/ })).toBeVisible();
  // Mariam submits it.
  await page.getByRole("button", { name: `Submit to Halden Beverages · ${PACK}` }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();

  // Daniel reviews it in his view and confirms; a statement of account is generated; a payment proof is uploaded.
  await page.goto("/?as=principal#/");
  await expect(page).toHaveURL(/#\/principal\/overview$/);
  await page.getByRole("region", { name: "Claim packs awaiting your confirmation" }).getByRole("link", { name: /Summer Chill/ }).click();
  await page.getByRole("button", { name: `Confirm ${PACK}` }).click();
  await expect(page.getByRole("region", { name: "Statement of account" })).toContainText("SOA-2026-014");
  await page.getByLabel("Payment reference").fill("HB-PAY-90117");
  await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await page.goto("/?as=principal#/principal/overview");
  await expect(page.getByRole("region", { name: "Claim packs awaiting your confirmation" })).toContainText("Nothing to confirm");
  expect(errors).toEqual([]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/app/records.test.ts`
Expected: The act specs pass once Tasks 1–12 are in (they are the acceptance gate, written last); the records test is the red step: comment out one `RECORD_PAGES` entry in `src/app/pages.ts` and it fails naming the missing key, then restore it.

- [ ] **Step 3: Verify**

Run: `npx vitest run src/app/records.test.ts`
Expected: PASS.

Run: `npx vitest run && npm run typecheck`
Expected: 503 passed (1 new); typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test e2e/story-act1.spec.ts e2e/story-act2.spec.ts e2e/story-act3.spec.ts e2e/story-act4.spec.ts`
Expected: 4 passed.

Run: `npx playwright test`
Expected: 76 passed, zero console errors.

- [ ] **Step 4: Commit**

```bash
git add e2e/story-act1.spec.ts e2e/story-act2.spec.ts e2e/story-act3.spec.ts e2e/story-act4.spec.ts e2e/story.ts src/app/records.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "test(e2e): storyline Acts 1–4 end to end on demo data, and the record-route guard" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Plan self-review

**Compiled and run (re-verified against the final 2B, `1c86411`).** Every code block was run from this document's text, in a scratch copy outside the repo (session scratchpad `p2d-v2/`): a `git worktree` of `1c86411` (2B complete, 295 unit tests; `app/node_modules` linked entry by entry to the main checkout's, with its own `.vite` cache), every file of plan 2C extracted from its committed text (`2e592c9`): `tsc -b` clean, 434/434. Then this plan's tasks were applied one at a time by a parser that reads only this document (each "`path`:", "— replace:" and "— append at the end:" block, in order, failing on any replace that does not match exactly once), into separate copies holding the base plus Tasks 1…N only. For every N: `npx tsc -b` clean and `npx vitest run` green at the header's totals (434 → 503), and the full Playwright suite green at the header's totals (24 → 76), each copy on its own side port (5391–5403) with its own Vite cache dir, started cold. The Playwright runs used a scratch-only Vite config (own port, `cacheDir`, `server.fs.strict: false` because `node_modules` entries are links) and a copy of the Playwright config pointing at it; the app's own configs are unchanged. The main checkout's dev server on 5192 and its `node_modules/.vite` were not touched, and the worktree was removed afterwards.

**What the re-verification changed** (against the draft verified at `61a2212`):
- Global Constraints, header and test counts moved to `1c86411` + plan 2C (`2e592c9`); D19 cited; Task 1 gained a prerequisite check (Step 1).
- Task 1: the ⌘K smoke-test step is dropped (2B already waits for navigation "Main"); `placeholderStats` and `PagePlaceholder` edits match the committed imports (`LIVE_COUNTS_ERROR`), and the scoped counts reuse its copy; world slices live under the `summary` root (`sliceQueryKey`), which every write invalidates, instead of per-collection roots; `formatAed` gains `{ fils: true }` (+1 test); the SLA clock uses `formatDays`; `links.test.ts` pins the encode side of the record-id round trip; `RoleKey` comes from `@/domain/types`.
- Task 3: `EnvelopeTone` from `@/domain/types`; the overnight strip no longer promises an undo on every run (seeded Exception Worker runs have none).
- Task 4: the desk takes a line's escalation from its latest match.
- Task 6: Undo also requires `SUPPORTED_UNDO_KINDS`; nothing is offered to settle on a void claim; gate holds, per-store shares, accept and settlement amounts show fils when they have any.
- Task 7: dispute facts, letter and composer amounts show fils when they have any.
- Task 8: a photo with an override is never offered for a second check (+1 test pinning the services' refusal); the proposal is rounded to fils; the resolve form accepts decimals and balances in fils.
- Task 9: the counter-photo date is built with `dubaiDayStart` (`middayOn`), and `replyReady` rejects a non-date such as "2026-02-30".
- Task 10: `LIVE_PACK_STATUSES` and `livePackFor` pin the one-live-pack rule (+1 test against the services); a disputed pack says it stays live.
- Task 12: Promotion 360 shows the promotion's live claim pack (never a draft to the brand owner); `StageKey` from `@/domain/types`.
- Task 13: Act 3 asserts 58,800 disputed and 12,000 accepted as literals.

Not run: anything against Kissflow, and the browser visual pass at 1440 and 390 (done on the `61a2212` draft; the re-verification changed logic, labels and one line on Promotion 360, and the fit checks at 1280 and 390 in every screen spec still pass).

**Spec coverage (roadmap row 2D, the brief and the carried items):**
- Executive cockpit: four pilot metrics as instrument rows, trade spend planned → recovered, envelope burn by brand owner, leakage per month, ROI by mechanic (diverging, cases per AED 1,000), top exceptions, agent strip → T3
- Claims desk (exception queue by value at risk, stat strip, today's agent work) → T4; inbox → T5; reconcile (document, match rows, evidence drawer, agent undo, settlement) → T6; Draft dispute → T7; disputes board and dispute record → T8
- Retail Partner desk and dispute response at 390px → T9
- Claim packs (Principal Reporter draft, submit, confirm, dispute, statement, payment) → T10; Principal overview → T11
- Promotion 360 (lifecycle strip with gates, two-sided ledger, live claim pack, role-switched tabs, activity) → T12
- Acts 1–4 clickable on demo data (one e2e per act; AED 468,200 · 277,400 · 36,000 · 22,800 · 58,800 · 46,800 · 12,000 · 486K over 9 lines · 6 deductions · 2 to the exception queue as literals) → T13
- Honesty (D12/D18): engine values at render (every `*.logic.ts`), stored decisions labelled, AI only in `AiCard`, Rules chip, ROI diverging with a zero line → T3, T6–T12; module and RTL guards → T1
- Loading, empty and error states per widget (`Loaded`, `EmptyState`, not-found states on every record page) → T1, T3–T12; the route `ErrorBoundary` is unchanged
- Performance: engine calls memoised on the slice's data identity and the minute `asOf` → T1, every screen
- D19 rulings: in-house charts (DD 9), the Act 1 Rules chart and the English template letter (DD 6, 7), the counter-photo shape (DD 8), Promotion 360 under the desk (DD 4), wrapping buttons (T2), no write-off button (DD 12)
- 2A carry-overs: compact signatures get visible text (`ProofMark`, instrument rows, the full lifecycle strip on Promotion 360) → T1, T2, T12; DataTable role and `aria-selected` → T2; "Illustrative" as an HTML chip → T2; Rules chip on rules-checked evidence → T2; logical utilities → T1 guard, T2; gallery sample store names → T2
- 2B carry-overs: session scope replaces the hard-coded `PLACEHOLDER_SCOPE` → T1 (`scopeFor`); rejected and withdrawn promotions leave the stage counts → T1; engine-derived values under a root every write invalidates → T1 (`sliceQueryKey`, Design decision 2); stored confidence labelled "at the time of the run" wherever a live one appears → T3, T4, T6; encoded record id round trip on the first record screen → T1 (encode), T6 (`claim-record.spec.ts`, decode); the live claim pack rule → T10, T12; `formatAed` whole dirhams → `fils` option, T1, T6–T9; forms produce canonical dates → T9 (`middayOn`); undo, override, settlement and resolve refusals → Design decision 13

**Placeholder scan:** no TBD, TODO, "similar to Task N" or undefined references; every step has its complete code or command; every expected number was produced by running the code.

**Type consistency:** names match across tasks and their Interfaces blocks (`useWorldSlice`/`WorldSlice`, `readCollection`/`ReadableKey`/`sliceQueryKey`/`SLICE_ROOT`, `scopeFor`/`ROLE_PERSON`/`actorFor`, `recordHref`/`RECORD_ROUTES`/`LinkedKind`, `overnightWork`/`OvernightWork`, `mechanicReturns`/`MechanicReturnRow`, `claimRecordView`/`ClaimSlice`/`LineView`, `draftDispute`/`sendDispute`/`DisputeDraft`, `disputeView`/`DisputeView`/`DISPUTE_KEYS`, `resolveProposal`/`photosAwaitingCheck`, `partnerDisputes`/`retailDeskView`/`visibleToPartner`, `sendReply`/`Reply`/`StoreDecision`/`middayOn`, `packView`/`packRows`/`visibleToPrincipal`/`LIVE_PACK_STATUSES`/`livePackFor`, `overviewView`, `promotion360View`/`tabsFor`). 2B and 2C names are used as committed (`contracts.ts`, `reads.ts`, `@/domain/engines`).

## Notes for the controller

**Ruled in D19** (reflected in this plan; no action): charts in-house instead of Recharts; the Act 1 copilot beat as a Rules chart until Phase 10; the dispute letter as an English code template until Phase 7; the counter-photo stored without a location and confirmed by a person (location nullable in Phase 6); Promotion 360 under the Claims desk; buttons may wrap on phones; dark-mode chart colours retuned in 2G; no write-off button until its side trip; an all-lines read added in Phase 6 (today `promotionLines` is 25 reads on demo data).

**Open decisions:**
1. **Principal envelope attribution:** a claim pack counts against the envelope of its first promotion (Halden's packs are per promotion). *Recommendation:* accept; monthly multi-envelope packs are not in the story.
2. **Every write refetches every mounted world slice** (the price of the "root every write invalidates" ruling; structural sharing keeps unchanged collections' references, so only affected views recompute). Cheap on in-memory demo data. *Recommendation:* accept for Phase 2; in Phase 6, once Kissflow writes report exactly what they touched, consider per-collection roots again or a batched read.
3. **`formatAed(x, { fils: true })`** is an option on the one formatter (keeps "money is formatted only by `formatAed`"), used on amounts that move money or come from per-store and per-line rules; summary figures stay whole dirhams. *Recommendation:* accept.
4. **A claim-pack dispute has no resolution screen in 2D:** the analyst's dispute record points to the pack, and the pack record shows the dispute but no resolve action (Act 4 does not use this branch; `packs.spec.ts` raises one). *Recommendation:* add "Settle with the brand owner" on the pack record in 2E or 2F, reusing `resolve` (which returns the pack to submitted).
5. **Plan 2C's header total** reads 433 (counted before `1c86411` added one 2B test); executed on today's HEAD it ends at 434. *Recommendation:* no change to 2C; this plan starts from 434 and Task 1 Step 1 checks it.
