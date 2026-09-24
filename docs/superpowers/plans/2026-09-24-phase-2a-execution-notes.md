# Plan 2A — execution notes

Executed 2026-09-24/25 with subagent-driven development on branch `phase-2-ui`. Result: 9/9 tasks plus one final-review fix wave. Verified: vitest 119/119, tsc clean, Playwright 18/18, Custom UI zip 1.22 MB.

## Rulings the controller made (in order, each with its cost if wrong)
- Ruling: work on feature branch `phase-2-ui` in the main checkout instead of a separate git worktree — the plan's Task 1/7 copy assets via relative paths `../../CAFM/app/...` that only resolve from this project location — cost if wrong: none for isolation (main untouched, branch reviewable/revertible).
- Ruling: implementer dispatches from now on quote the exact commit trailer and forbid model-specific Co-Authored-By lines — cheap models default to their own name — cost if wrong: none.
- Ruling: remove `focus-visible:outline-none` from TabsContent (plan text) — global constraint "visible focus ring" + WCAG 2.4.7 bind over the plan's class string; Radix panels are tab stops — cost if wrong: a 2px focus outline appears on tab panels when keyboard-focused (intended).
- Ruling: add `tabular-nums` to EnvelopeBar's header StatusChip — global constraint "tabular-nums on numbers" overrides the plan's verbatim code — cost if wrong: none (visual alignment only).
- Ruling: Task 5 dispatch adds `tabular-nums` to EvidenceTile timestamp span (brief omits it) — global constraint — cost if wrong: none.
- Ruling: restore approved product/EXPERIENCE.md §4 nav order for Principal (Overview · Envelope requests · Promotions · Claim packs · Statements), Retail (Desk · Terms · Readiness · Claims · Disputes · Credit notes) and Admin (Masters · Authority matrix · Policies · Agent console · AI settings · Integrations · Data) — the approved experience binds over the plan's reordering; Admin landing stays "agents" (only ★ page, demo side trip; landing need not be nav[0]) — cost if wrong: rail order differs from what the presenter expects; trivially reorderable.
- Ruling: below 768px the Ask panel opens as a fixed overlay (right-aligned, width min(380px,100vw), scrim, closes via its close button/Escape) instead of being suppressed — "no dead controls" binds over the plan's `askOpen && !narrow` — cost if wrong: overlay styling tweak later.
- Ruling: PhoneShell gets the same "Skip to content" link as Shell — WCAG 2.4.1 bypass blocks; plan omitted it — cost if wrong: none.
- Task 8: controller debug — "Invalid hook call" in implementer run NOT reproducible on fresh cache or shell→gallery navigation (0 errors, 14 h2); cause = stale Vite optimize cache from before Gallery imported @radix-ui/react-tabs (runtime dep re-optimization). Ruling: Task 9 adds vite optimizeDeps.include for all runtime deps and clears node_modules/.vite before e2e — prevents dual-React transients — cost if wrong: none.
- Ruling: Task 9 adds one e2e test for the narrow-screen Ask overlay (390px: open, Escape closes) — covers Task 7's fix with automation — cost if wrong: one extra test.
- Ruling: I7 (route-level error boundary + ErrorState) and I8 (record-page route shape + PAGES-key test) move to plan 2B as its first tasks — they're plan gaps best designed with the data layer — cost if wrong: a 2B task more.
- Ruling: carry into later plans — vitest include .test.tsx (2B step); AiCard `now` from demo clock (2B); logical RTL utilities convention (2D); compact LifecycleStrip/ProofRing/InstrumentRow need text beside them (2D); DataTable row role + aria-selected (2D); evidence "Illustrative" as HTML chip (2D); Phase 6: role from Kissflow identity when presenter off + gate /dev routes on presenter; consider @axe-core/playwright in 2F.
- Ruling: tooling/kf/client.mjs must not retry POST/PUT on 5xx (duplicate-write risk) — fix on backend branch before Phase 5 writes — cost if wrong: duplicate Kissflow records.
- Ruling: architect open questions — write-off approver = Commercial Finance; one retail partner per promotion; keep the Kissflow app shell name "Promotion Management - POC" (UI shows "Promotion Governance") — defaults are sound and reversible — cost if wrong: small IR edits.
- Ruling: defer superpowers finishing-a-development-branch until Phase 2 completes (2G) — plans 2B–2G continue on the same branch phase-2-ui — cost if wrong: none (branch unmerged, main untouched).

## Carried into later plans
- **2B first tasks:** a route-level error boundary with ErrorState (chunk-error reload); a record-page route shape (e.g. `/:role/:page/:id`) plus a unit test that every PAGES key maps to a nav page; widen vitest include to `.test.tsx`; AiCard `now` comes from the demo clock.
- **2D:** compact LifecycleStrip, ProofRing and InstrumentRow always get a visible text label beside them; DataTable rows get a role and aria-selected; the evidence "Illustrative" label becomes an HTML chip; use RulesChip for rules-checked evidence; a logical (RTL-safe) utilities convention; fix the gallery sample store names.
- **2F:** consider @axe-core/playwright in the smoke and gallery tests.
- **Phase 6:** when presenter mode is off, take the role from the Kissflow identity, not the URL; gate /dev routes on presenter mode.
- **Backend (before Phase 5 writes):** tooling/kf/client.mjs must not retry POST/PUT on 5xx.
- **Phase 13:** re-run npm audit (7 dev-only transitive advisories today).
