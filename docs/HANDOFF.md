# Handoff — Promotion Governance

Status at branch `phase-2-ui`, HEAD `13d2a57`, updated 2 Dec 2026. Rebase Phases 0–5 are live. The AI features run on
Kissflow Custom Agents. Rebase Phases 6 and 7 are not started (the demo video v2 is done). The project started on 24 Sep.

## Start here

You are continuing from GitHub: `https://github.com/thomasKissflow/promoManagement.git`.

**What this is.** A trade-promotion governance POC. A Kissflow app, `Promotion_Management_POC_A00`, runs on the R1100 dev
sandbox (`development-r1100.kissflow.com`). It has a React 19 / TypeScript Custom UI in `app/`. All names in the data
are fictional (Crescent Bay Distribution, Halden Beverages, Palmgate Hypermarkets, …).

**Set up.** Clone into a folder named `Promotion Management`, then:

```bash
git worktree add "../Promotion Management-backend" phase-3-backend
cd app && npm install
```

Create `.env` in the repo root with these keys. Ask Thomas for the values:
- `KF_DOMAIN`, `KF_ACCOUNT_ID`, `KF_APP_ID`, `KF_ACCESS_KEY_ID`, `KF_ACCESS_KEY_SECRET` (Kissflow);
- `GEMINI_API_KEY` (only Ask and voice need it; see "AI" below);
- `GOOGLE_MAPS_API_KEY`.

The backend apply runners also need the Kissflow plugin's engine copy (`engine/`, re-created with `/author-setup`).

**Read `CLAUDE.md` first.** It is the standing instruction for whoever maintains this repo:
- Push every change to GitHub: add only the files you changed, commit, push. On a rejected push, `git pull --rebase`
  and push again. Never force-push. Each checkout is its own branch; push each one.
- Never commit `.env*`, any key or token, `reference-app/`, `engine/`, `reference/`, build output, `*.zip`, `*.mp4`,
  video output or voice WAVs. Never name a real customer.
- Never delete anything in Kissflow. Reject and title `[TEST]`, or retire with `[RETIRED]`.

**Where things are.**

| What | Where |
|---|---|
| This status, the commands, the gate | `docs/HANDOFF.md` (this file) |
| Decisions and their status | `DECISIONS.md` (D1–D144) |
| The demo script | `docs/DEMO-GUIDE.md` |
| What production would need | `docs/PRODUCTION.md` |
| Deploy history and the pre-rebase steps | `docs/DEPLOY.md` |
| The AI agents | `docs/KISSFLOW-AGENTS-MIGRATION.md` |
| The rebase plans | `docs/superpowers/plans/2026-10-05-rebase-*.md`, `2026-10-20-rebase-phase-4-5.md` |
| Phase reports (local only: `.superpowers/` is not committed, so a clone from GitHub does not have them) | `.superpowers/sdd/` (Phases 4–5: `rebase-phase-4-5/t45-gate.md`, `t52-app.md`, `fix.md`) |
| The Kissflow blueprint and apply tooling | `../Promotion Management-backend`: `runs/promotion-governance/`, `tooling/kf/` |

## Status by phase (per D20)

| # | Phase | Status |
|---|---|---|
| 0 | Research & planning | **Done.** |
| 1 | Product & experience design | **Done.** Storyline, per-role experience, AI/agent catalogue, design direction — all approved by Thomas 2026-09-24. |
| 2 | Product UI on demo data | **Done.** Every ★ and ◆ screen, the domain rules engines, the seed world, the guided demo + clock + reset, agents' rules logic on demo data, Playwright gate — built across plans 2A–2G. Rebuilt on the trade-activity spine by the rebase (below). |
| 3 | Kissflow capability probes | **Done.** D15 recorded the live findings (line dataforms not child tables, SequenceNumber usable, Geolocation fails, no runtime aggregates, boards and grants work). The rebase added probes P2–P10 (D37); P1 and P5 wait for a second user. |
| 4 | Solution blueprint | **Done.** D17: 37 flows, 8 roles, 55 lists at v1. The rebase changed it in place; after Phases 4 and 5 the generated blueprint holds 58 flows and 127 lists (`cbd2e3e`). |
| 5 | Backend build + seed | **Done.** Roles, flows, fields and grants applied and audited clean; D22 applied live; the full seed is live (5,599 rows). The rebase retired and reseeded on top of it (S2–S5); nothing was deleted. |
| 6 | Connect UI ↔ Kissflow | **Done; the in-Kissflow role walk is Thomas's.** The Custom UI is deployed (component `CCEFelgSnxqI`). The deployed build has no AI key in it. |
| 7 | AI features | **Done; 13 of 15 now on Kissflow Custom Agents (2 Dec).** See "AI: Kissflow Custom Agents". Ask and voice need a Gemini key, and the key in `.env` has expired. A person still decides on the retail partner's counter-photo (D19). |
| 8 | Agents | **Done, merged into Phase 7 per D20.** The 8 in-page agents run against whichever data source is loaded (demo or Kissflow): the agent console, Run now, Run all and undo are live. The Straight-Through Settler clears lines for posting and never settles or posts (D55, D98). Phase 5 added the Rebate Accruer, a rules agent outside the agent runtime (D136). |
| 9 | External integrations | **Done, lite per D20.** Simulated ERP (labelled "Simulated ERP", D67), e-invoice-style credit note, an in-house store map, and integration-ready tiles for calendar/FX/weather/maps (none connected). |
| 10 | Copilot & voice | **Built; waiting for a key.** The Ask panel (8 typed tools, Gemini function calling, a numeric guard, charts, 2 confirmed actions) and Field Capture's voice update. With no key they show "Work in progress: needs a Gemini or other LLM API key". |
| 11 | Partner portal | **Dropped** (D20). |
| 12 | Native Kissflow integrations | **Documented, not built.** Two showcase automations (IDP claim autofill, Gemini evidence vision) are specified as inactive, builder-only steps (GATE-01). |
| 13 | Hardening & delivery | **In progress.** Per-role fit checks at 1280/390px and the de-brand name check (D13) were done along the way; accessibility and a full de-brand pass have not been run as one gate. This becomes rebase Phase 7. |

## The rebase (D25, approved 5 Oct)

The app was rebuilt on a reference distributor's off-invoice activity lifecycle: one trade-activity record carries the
promotion from request to review, with all our features on top. `Promotion_Management_POC_A00` was changed in place.

| Rebase phase | What it did | Status |
|---|---|---|
| 0 · Decisions and probes | D25–D36; platform probes P2–P10 in the `ZZ` probe flows (D37). | **Done** (5 Oct). |
| 1 · Configuration foundation | 13 new configuration dataforms, applied additively (`apply-rebase-t11.mjs`); 234 configuration rows seeded, and blank new fields filled on 30 existing master rows (D38). | **Done** (5 Oct). |
| 2 · Backbone and approvals | PG Promotion becomes **PG Trade Activity**: a 46-step graph with levels, overdue twins, principal approval, hold, acceptance and readiness. Acts 6–8 run on it. | **Live 5 Oct.** `kf:check` integrity 0; `kf:contract --apply` 66/66; live sweep 72 + 72 pages, 0 findings. |
| 3 · Proof, finance, posting, deductions | Proof per activity line, finance review, posting approval with the posting split, the simulated ERP, principal proof acceptance and routed disputes; PG Claim becomes **PG Deduction**. All nine acts run on the new spine (D62, D95, D101). | **Live 6 Oct.** `kf:contract --apply` 82/82; live sweep 77 + 77 pages, 0 findings; UI deployed from `308f567`. |
| 4 · Changes, deduction claiming, retroactive | **PG Change Request** (Revise and Cancel, eligibility shown before submit, M1 or M2; D119–D121, D125, D132, D134). The deduction claim loop: the sales unit claim (`DED.UNIT_CLAIM`) with claimers from the directory, one claim per deduction (link an activity or propose a retroactive one), close outcomes Dispute / Charge-back / Write-off, write-off approval (D122, D131, D133). The retroactive fast lane: Origin Retroactive, straight to finance review (D123). The dates-only revise gate on PG Trade Activity (D127, Agreed). Trimmed: the partial-claim repeat loop, Amend agreement, M3. | **Live** (plan `docs/superpowers/plans/2026-10-20-rebase-phase-4-5.md`; backend apply `84eb416`, 20 Oct). |
| 5 · Agreements and rebates | **PG Trade Agreement** (Draft → level 1 → level 2 → principal when needed → Active → Expired → Closed), PG Agreement Term / Annexure / Element, PG Rebate Accrual, **PG Rebate Settlement** (finance review → posting approval → simulated ERP → done), the Rebate Accruer (D128, D129, D136–D141, D144). Trimmed: progressive slabs, payout conditions, renewal copy, the fiscal-year-end policy (D128, D143). | **Live**, with Phase 4. |
| 6 · Bulk import, delegation, cockpit instruments, copilot tools | — | **Not started.** Delegation needs a second non-admin Kissflow user. |
| 7 · Docs, configuration guide, hardening, final sweep, video | Demo video v2 only (`app/demo-video-v2/`, `65e1b52`, `8a35e4a`). | **Not started**, except the video. |

**The latest live gate (Phases 4–5, as reported by the controller):** `kf:check` integrity 0; `kf:contract --apply`
101/101; the live sweep 81 pages, 0 findings; the UI deployed. No live gate report is committed; the offline gate record
(`.superpowers/sdd/rebase-phase-4-5/t45-gate.md`, 20 Oct) is on this machine only.

**Demo video v2.** "Plan to paid in under 4 minutes": title, today, the journey on demo data, changes and rebates,
agents and configuration, a today-vs-with card, close. Sources in `app/demo-video-v2/` (`STORYBOARD.md`,
`record.spec.ts`, `narrate.mjs`, `render.sh`, `share.swift`). The output goes to `demo/` and is never committed; on this
machine `demo/` holds the 1280x720 share copy. v2 reuses the overlay from the v1 recorder in `app/demo-video/`.

## The live Kissflow state

**Flows changed by the rebase** (flow ids are kept; only the display names change, D72):

| Flow id | Shows in Kissflow as | Change |
|---|---|---|
| `PG_Promotion_A00` | PG Trade Activity | Phase 2: the graph was replaced and published (46 steps). Phase 4: the dates-only revise gate ANDed onto 7 step conditions, republished and read back (D127). No field or permission added (D126). |
| `PG_Promotion_Line_A00` | PG Activity Line | Phase 2: fields appended. |
| `PG_Claim_A00` | PG Deduction | Phase 3: the legacy graph was replaced by the deduction graph: Intake → Matching → Sales unit review and claim → Close → Write-off approval → Completed (D53). Reject and Withdraw are hidden on every step. Phase 4 uses the claim and write-off steps; it added no field (D126). |
| `PG_Claim_Line_A00` | PG Claim Line | Phase 3: +4 fields. |
| `PG_Settlement_A00` | PG Posting Set | Phase 3: +17 fields. Phase 5 rebate settlements reuse posting sets (Source Rebate settlement, Activity blank; D129). |
| `PG_Posting_Line_A00` | PG Posting Line | Phase 3: **new**, one row per document of a posting set (D111). |
| `PG_Dispute_A00` | PG Dispute (board) | Phase 3: +8 fields. |

**Flows created by Phases 4 and 5** (`apply-rebase-t45.mjs --apply`, backend `84eb416`): processes PG Change Request,
PG Trade Agreement and PG Rebate Settlement; dataforms PG Agreement Element, PG Agreement Term, PG Agreement Annexure and
PG Rebate Accrual. All seven were created through the engine and read back (graphs clean, permissions linked), with 11
new lists and 35 grant rows (D130, none above Editable).

**What was retired, and how.** Nothing was deleted. A retired item stays in Kissflow, and the app leaves it out on read:
- **Phase 2 (5 Oct):** the 17 open legacy promotions were rejected with "[RETIRED] rebase phase 2". The 4 legacy drafts
  were re-titled "[RETIRED] …" (a draft can end only by deletion, D43). S2 recreated the trade activities with the same
  business ids (D50).
- **Phase 3 (6 Oct):** the 3 open legacy claims were rejected with "[RETIRED] rebase phase 3" before the deduction graph
  was published (D53). Completed legacy claims stay Completed and are left out on read.
- Phases 4 and 5 retired nothing.

**Seed slices, all live:**
- **S2 (5 Oct):** 24 trade activities, each created and walked to its stage's step.
- **S3 (6 Oct):** 12 deductions; 14 posting sets with their posting lines (eight posted pre-rebase rounds, six overnight
  sets reversed before posting, D54); 5 dispute routes; the 10 Settler runs re-worded as line clearance (D55);
  PRM-2026-0145 moved to finance review; 15 stage-entry rows (D100) and 35 decision rows (D114).
- **S4 (Phase 4, D124):** no existing record changes.
  - Four change requests: CHG-2026-0001 cancel before the start (PRM-2026-0158), CHG-2026-0002 cancel during the
    campaign (PRM-2026-0150), CHG-2026-0003 cancel after the end (PRM-2026-0144). All three are M2 requests,
    submitted (Completed in Kissflow), that wait for the activity's step holder to apply them. CHG-2026-0004, a
    revise of PRM-2026-0161, is left a draft.
  - Two claim-loop deductions: SQ-DN-3296 partially claimed at Close (AED 12,000 claimed to PRM-2026-0151), DF-CLM-0607 unclaimed
    at the sales unit claim.
- **S5 (Phase 5, D140):** only the four Phase 5 collections.
  - The element catalogue (10 elements).
  - AGR-HAL-PAL-001 Active (Halden × Palmgate; 4 terms, 2 annexure rows) and AGR-HAL-DUN-001 at approval level 2
    (Halden × Dunefresh; 4 terms, 1 annexure row), so the principal session approves it.
  - 12 accruals and 3 rebate settlements: one posted, one at posting approval, one at finance review (a Kissflow draft
    item).
- The `--fake` rehearsals of S4 and S5 wrote 16 and 52 steps on the first run and nothing on the second, with
  integrity 0.

**What the app does to match:** the reader leaves out every `[RETIRED]` and `[TEST]` row; a new activity-log row takes
an id above every row Kissflow holds (D118). Rebate periods follow the demo shift by calendar months, not days (D144).

## AI: Kissflow Custom Agents

Source: `docs/KISSFLOW-AGENTS-MIGRATION.md`. "Code computes, AI explains" is unchanged (D12, D18): every parser,
token-grounding check, verdict check and totals check still runs in our code.

**Six agents live on the POC**, created with the Kissflow AI builder (`aibuilder.kissflow.com`) by agent-only
provisioning. No flow, page or UI was touched.

| Agent | agentId | Features |
|---|---|---|
| Claim Document Reader | `AgEdgg48MNOP` | Claim document reader (F7) |
| Shelf Photo Inspector | `AgEdgg4_E7Oa` | Shelf photo check and partner photo check (F6) |
| Approval Brief Writer | `AgEdgg4v1VPg` | Approval brief (F4) |
| Dispute Letter Drafter | `AgEdgg5kJtul` | Bilingual dispute letter (F9) |
| Trade Terms Translator | `AgEdgg6IKOMh` | Trade terms in Arabic (F5) |
| Governance Explainer | `AgEdgg6q7zjE` | Match explainer, pack narrative, review verdict, next-cycle rationale, forecast range, Budget Guardian note, funds risk note |

**What runs where.**
- 13 AI features run on the agents (`app/src/ai/agents.ts`, `agentTransport.ts`, `runtime.ts`). `runAi` sends a prompt
  to its agent when the agents are reachable, otherwise to Gemini.
- Reachable means: inside Kissflow (the SDK), or local dev with `VITE_PG_AI_AGENTS=1`. Plain `npm run dev`, Vitest and
  Playwright never reach the agents.
- Ask (copilot, F11) and voice update (F12) have no agent. They stay on Gemini.

**The key situation.**
- The deployed bundle has **no** AI key. The agents need none.
- The Gemini key in `.env` has expired. So Ask and voice show "Work in progress: needs a Gemini or other LLM API key".
  Ask's panel is closed; voice falls back to typing, read by rules.
- An admin can paste a Gemini key in **Admin · AI settings**. It is kept in that browser's storage only, never written
  to Kissflow, and sent only to Google. Gating is by the presenter's in-app Admin role, not the real Kissflow role.
- To ship a key in the bundle instead: put it in `.env`, then `cd app && BUNDLE_AI_KEY=1 npm run deploy:kissflow -- --apply`.
  Never print a key.

**How to test.**

| Command | What it does |
|---|---|
| `npm run agents:check` | Runs the 13 agent features once each on the seed's facts, through the dev proxy's `/kf-proxy` and the real parsers and checks. No Gemini. Last run 2 Dec: 13/13 ok, 10–25 s each, 218 s in total. Run it after any agent change. |
| `npm run ask:probe -- <plannerId> <reportId> Leave_Desk_A00` | The feasibility probe for Ask and custom reports on agents: an agent plans which copilot tools to call (10/10), or writes a report spec that code computes (4/4). The probe agents live on the throwaway Leave Desk test app (`Leave_Desk_A00`), not on the POC. |
| Launch config `pg-web-agents` | Local dev on port 5193 with `VITE_PG_AI_AGENTS=1`: the screens call the live agents through the dev proxy (`.claude/launch.json`). |

**Not built yet:** Ask on agents (a planner agent, our tools, an answer agent) and a Reports panel. The probe shows both
can work; an Ask answer would take about 15–20 s instead of 3–5 s.

## What changed for operators

The guided demo has the 23 story beats of Phase 3, plus the Phase 4 and 5 side trips. Phase 3 by role:

| Role | What's new or different |
|---|---|
| Executive (Hessa) | The overnight strip says the Straight-Through Settler cleared 9 lines for posting (AED 486K). The money trail ends at "Posted": AED 734,650 on the seed (D116). |
| Claims Analyst (Mariam) | **Deductions** replaces Inbox (route `claims/inbox` kept, D89). The deduction record: record the match, link to an activity (M1 or M2), close the remainder. **Finance review** (`claims/finance-review`, D84). Settlements reads posting sets. |
| Trade Marketing (Rania) | **Execution & proof** per activity line (`trade/execution/:id`). Principal disputes routed to the initiator are answered here. |
| Commercial Finance (Arjun) | **Posting approval** (`finance/posting`): approve to post, or send back, which reverses the set before posting. **ERP monitor** (`finance/erp`). |
| Approver (Tariq) | **Proof disputes**; re-approvals after finance review show as their own queue in Decisions (D87). |
| Principal (Daniel) | **Proof acceptance** (`principal/proof`): accept, or dispute with the route shown before sending. |
| Retail Partner (Faisal) | Claims show channel and stage. A credit note appears only once a round posts. |
| Admin (Leena) | The Agent console says the Settler clears lines for posting and never posts. |

Phases 4 and 5 added:
- **Change requests:** a change request panel on the activity (Revise or Cancel, with eligibility, who may cancel and the
  path shown before submit), an M2 banner when the actor is not the step holder, cancellation approvals in Decisions.
- **Deduction claiming:** the sales unit claim card for claimers, close outcomes, the retroactive draft preview.
- **Agreements:** the list and record (terms with slab bands, annexure, approvals of record), the builder (the Draft
  gate and the routing preview), submit and terminate.
- **Rebates:** the Rebate Accruer, accruals by period, settlements by stage. Only a person posts (Arjun's "Approve and
  post", D29, D139). The principal's rebate statement for Daniel.
- **Side trips walked:** cancel during the campaign, cancel after the end, revise within the window, unclaimed → claim →
  retroactive, and agreement → monthly accrual → rebate settlement.

## Branches and worktrees

| Path | Branch | Holds |
|---|---|---|
| `Promotion Management` (main checkout) | `phase-2-ui` | The React app, domain engines, seed world, AI, copilot, integrations, the guided-demo layer, `kf:rebase`, the videos and this doc set. |
| `../Promotion Management-backend` | `phase-3-backend` | The Kissflow blueprint (`runs/promotion-governance/app-spec.json`) and `tooling/kf/`: apply and seeding scripts, including the rebase runners `apply-rebase-t11.mjs`, `-t25.mjs`, `-t35.mjs` and `-t45.mjs`. App scripts read it at this path (`kf:blueprint`, `kf:plan-counts`). |

GitHub's default branch should be `phase-2-ui` (Thomas to set).

## Running it locally

From `app/`:

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at `http://127.0.0.1:5192` (launch config `pg-web`). |
| `npm test` | Vitest — 1,897 passing (2 Dec). |
| `npm run e2e` | Playwright — 198 passing, 2 skipped (the live sweep, which runs only with `KF_LIVE=1`). Some specs are load-sensitive at full parallelism and pass on re-run. |
| `npm run typecheck` | `tsc -b`. |
| `npm run build` | Type-check, build, then `check-dist-secrets.mjs` (none of the `.env` secrets in `dist/`). |
| `npm run check:no-key` | Confirms no Gemini key is in `dist/`. |
| `npm run zip` | Builds and packages `promotion-governance.zip` for the Custom UI upload. |
| `npm run agents:check` | The 13 agent features against the live agents (above). Needs the Kissflow keys. |
| `npm run ask:probe -- …` | The Ask and reports probe (above). |
| `npm run ai:check` | Spends real Gemini tokens on every AI feature once. Needs a valid `GEMINI_API_KEY`; the current one has expired. |
| `npm run copilot:check` | Spends real Gemini tokens on the Ask panel's tools. Needs a valid key. |
| `npm run kf:check` | Reads live Kissflow: row counts per flow against the plan, integrity errors, stage ages vs the seed, load time. Needs the Kissflow keys. `-- --replay` runs it offline on the seeding payloads. |
| `npm run kf:contract -- --apply` | Every services write once on `[TEST]` records, read back; open `[TEST]` items rejected. Report: `app/test-results/kf-contract-report.json`. |
| `npm run kf:blueprint`, `npm run kf:plan-counts` | Regenerate the app's blueprint and plan counts from the backend IR. |
| `KF_LIVE=1 PG_PORT=5194 npx playwright test e2e/kf-live-sweep.spec.ts` | The read-only live sweep: every nav page of the 9 roles at 1280, the phone role at 390 and the story records, on demo and on Kissflow data, with the story numbers checked; texts land in `test-results/kf-live-sweep/`. Needs a dev server on that port started without `KF_PROXY_WRITES`; it aborts any write itself. |

## The live Kissflow steps

Every script does a dry run by default and writes only with `--apply`. Requests are paced 2,000 ms apart by default
(`--gap <ms>`, never below 1,500), because the tenant sits behind Cloudflare. Nothing ever deletes. Bulk writes and
permission changes need Thomas's own go-ahead. Paths: `app/` is this checkout's `app`, `backend/` is
`../Promotion Management-backend`.

### The rebase commands

| Command | Where | What it does |
|---|---|---|
| `npm run kf:rebase -- plan` | `app/` | Read-only: what `retire`, `seed-s2`, `retire-claims` and `seed-s3` would do. |
| `npm run kf:rebase -- retire --apply` | `app/` | Phase 2: rejects open legacy promotions "[RETIRED] rebase phase 2"; re-titles legacy drafts (D43). |
| `node tooling/kf/apply-rebase-t25.mjs [--apply]` | `backend/` | Phase 2: lists, PG Activity Line fields, the PG Trade Activity graph and grants. |
| `npm run kf:rebase -- seed-s2 --apply [--only PRM-…] [--fake]` | `app/` | Phase 2: seed slice S2 through the app's own writer. |
| `npm run kf:rebase -- retire-claims [--apply]` | `app/` | Phase 3: rejects every open legacy PG Claim item "[RETIRED] rebase phase 3". |
| `node tooling/kf/apply-rebase-t35.mjs [--offline \| --apply]` | `backend/` | Phase 3: lists, appends, PG Posting Line, the deduction graph and the D66 grants. |
| `npm run kf:rebase -- seed-s3 [--apply] [--only …] [--fake]` | `app/` | Phase 3: seed slice S3. A re-run resumes and never re-creates (D111, D118). |
| `node tooling/kf/apply-rebase-t45.mjs [--offline \| --apply]` | `backend/` | Phases 4–5: 11 lists, the 7 new flows through the engine, the dates-only revise gate (D127), the new grants. The dry run is read-only (42 GETs). |
| `npm run kf:rebase -- seed-s4 [--apply] [--fake] [--gap ms]` | `app/` | Phase 4: the two claim-loop deductions walked to their stages, then the four change requests. Idempotent. `--fake` runs twice on the simulated Kissflow; the second run must write nothing. |
| `npm run kf:rebase -- seed-s5 [--apply] [--fake] [--gap ms]` | `app/` | Phase 5: the element catalogue, the two agreements with their terms and annexure walked to their stages, each rebate settlement with its accruals and posting set. Idempotent; `--fake` as for S4. |

Offline checks before a backend apply, from `backend/`: `node --test tooling/kf/*.test.mjs` and the phase's IR check
(for example `node tooling/kf/rebase-t31-ir.mjs --check`).

### The gate, in this order

Phases 2–5 each ran this order. For Phases 4–5 there was no retire step.

1. Retire what the new graph replaces, if anything (`retire`, `retire-claims`).
2. The backend apply (`cd backend && node tooling/kf/apply-rebase-t45.mjs --apply` for Phases 4–5).
3. The seed slices, rehearsed with `--fake` first, then `--apply` (`seed-s4`, `seed-s5`).
4. `cd app && npm run kf:check`. Target: integrity 0, stage ages vs the seed 0 differ. Activity rows written by
   presenter clicks since the seed are newer and rightly win.
5. `cd app && npm run kf:contract -- --apply`.
6. The live sweep. Diff `test-results/kf-live-sweep/demo` against `…/kf` on the story numbers, not the dates.
7. Redeploy the Custom UI. **Never deploy a UI before its backend apply**: since Phase 5 the app reads the Phase 5
   flows, and a missing flow fails the load.

Offline, before the gate: `npm run typecheck`, `npx vitest run`, `npx playwright test`, `npm run build`,
`npm run check:no-key`.

### Deploy the Custom UI

```
cd app
npm run deploy:kissflow                                  # dry run: build + zip + checks, read-only look at the component
npm run deploy:kissflow -- --apply                        # uploads and publishes in place (no AI key: the agents need none)
BUNDLE_AI_KEY=1 npm run deploy:kissflow -- --apply         # only to ship a Gemini key for Ask and voice (D21)
```

**What it does:** builds the app, runs the secrets check, zips `dist/` (Kissflow's ceiling is 5 MB), then updates the
existing Application component in place (upload → trigger → poll → publish), or creates one if none exists. Stops if
more than one exists. Never deletes a component.

**Verify:** open `https://<KF_DOMAIN>/view/application/Promotion_Management_POC_A00/ui`. From the presenter menu, open
`/dev/kf`: check the transport, the signed-in user's roles and "Last writes" after a first action. The presenter must
be a member of every step's role, since SDK calls act as the signed-in user.

### Before the rebase (done, for reference)

D22 and the full seed (`node tooling/kf/seed/seed-live.mjs --apply --gap 3000` in `backend/`, 5,599 rows) ran in
Phases 5–6. `docs/DEPLOY.md` keeps their steps. **Never delete `seed/live-ledger.json`**: it doubles as the business-id ↔
Kissflow-item-id map.

## Open items

### For Thomas

- **Proposed decisions: 108 of D1–D144 are still Proposed** (35 Agreed, D88 Superseded). Phases 4–5 added D119–D144;
  only D127 is Agreed (a controller ruling, 20 Oct). Those that change what the demo shows or what production must do:
  - D54 posting rounds; D55 / D98 the Settler clears and never settles; D67 / D78 ERP idempotency and reversal;
    D80 M1 or M2 for the deduction link (a cross-user hand-off was never probed live); D66 / D68 the Phase 3 grants;
    D90 / D108 the portal claim and simulated reads; D112 a dispute resolution that names no store; D113 decision
    time per level; D116 "Settled" counts only money that settled;
  - D121 cancel rules as built (no reversal at or after posting approval); D122 one claim per deduction; D124 S4 changes
    no existing record; D130 the Phase 4–5 grants; D136 the Rebate Accruer outside the agent runtime; D142 a claim-loop
    deduction shows no line-decision affordances; D143 payout conditions and renewal copy trimmed; D144 rebate periods
    shift by calendar months.
- **Open questions** (backend `open-questions.md`, read-only from here):
  - **O2:** where a production Gemini key would live inside Kissflow, if at all. Default: nowhere; `PG AI Settings`
    holds no secret.
  - **GATE-13:** Kissflow holds a Requested `PG Support Envelope` row (`env-er-2026-017`) for a pending request that the
    UI creates only on approval. The services must flip that row at activation, and every envelope total must filter
    on status, or it reads as an extra AED 2.6M available.
  - **SEC-02:** row-level scoping is a UI convention, not platform-enforced (`docs/PRODUCTION.md` §2).
  - **Four brief defaults** still need a yes or no: keep BR15–BR18; claim pack cadence per promotion or monthly (both
    supported); whether the Executive is ever the top-tier approver (now no); Revision and Top-up as variants of
    build/approve.
  - **GATE-25:** simulated ERP stock stays outside Kissflow until a `PG ERP Stock` dataform and its grants are approved.
  - **Arabic native review:** trade terms, dispute letters and credit notes generate Arabic that has had no
    native-speaker review. Say so before presenting the Arabic side trip as finished copy.
- **Clean-up, by retiring, never deleting:** the `ZZ` probe flows (they add an 11th role to the tenant, which is why the
  `page_size=200` fix on role listing is mandatory) and the Leave Desk test app (`Leave_Desk_A00`) with its probe agents.
- **A second, non-admin Kissflow user** for probes P1 and P5. Phase 6 delegation needs it.
- **Gate the AI key field by the real Kissflow role**, not the presenter's in-app Admin role.
- **Remove decision codes from live UI copy** (the video v2 already took them off its on-screen words).
- **Delete the local `.env.reference` file** (never committed).
- **GitHub:** set the default branch to `phase-2-ui`; add the colleague as a collaborator.
- **Rotate keys** after the POC. While a Gemini key is live, restrict it to the Generative Language API with the
  Kissflow domain as HTTP referrer (D21, `docs/PRODUCTION.md` §10).

### Known limits of the demo

- **The portal claim arrives live, not from the seed (D90).** Faisal's portal claim PC-PG-3001 waits as a sample
  document on Mariam's Deductions page. Claim Intake reads it into a deduction in the analyst's session, labelled
  "Simulated read" with no model call (D108). The Retail Partner cannot upload a claim himself.
- **Not proven live for Phase 5** (`t52-app.md`): an agreement walked from Draft to Active in one write, the goto from
  Returned by principal, supersede (Active → Closed with Expired skipped).
- **The first internal catch-up of a month accrues the month before** for AGR-HAL-PAL-001. That is a real write, by
  design.
- **kf:contract takes ids** such as AGR-HAL-SOU-001 and REB-2026-00xx. A later real record may reuse one; the reader
  keeps the non-`[TEST]` row (D141).
- **In January or February** Run now on Dunefresh also opens a settlement for the yearly listing fee. The talking point
  does not promise exactly two months.
- **Live data differs from Rehearsal in known places.** `Level_n_Approved_On` keeps only a day; seeded decisions read at
  their instants live only because S3 wrote an activity-log row for each (D114). `Settled_Amount` on rows seeded before
  D116 keeps its old value until a write touches the row; the app never reads it back.
- **No timer moves an activity to proof overdue.** The Deadline Shepherd does it when it runs in the app (D93).
- **The fund check's margin is thin.** Summer Chill's Act 3 fund draw reads YES with AED 9,880 to spare (D73).
- **The PG Dispute native Kanban page failed (599); it is not needed.** The app has no native pages by design
  (`pages: []`, ARCH-21), so the error is filtered as expected.

## Test totals

- **Vitest: 1,897 passing** (2 Dec 2026).
- **Playwright: 198 passing, 2 skipped** (the live sweep, which runs only with `KF_LIVE=1`).
- **Agents:** `npm run agents:check` 13/13 ok; `npm run ask:probe` 10/10 plans and 4/4 report specs (2 Dec).
- **Phases 4–5 offline gate (20 Oct):** `seed-s4 --fake` 16 then 0 write steps, `seed-s5 --fake` 52 then 0, integrity 0;
  backend dry run 42 GETs, 0 writes; `node --test tooling/kf/*.test.mjs` 41/41.
- **Phases 4–5 live (late Oct, as reported by the controller):** `kf:check` integrity 0; `kf:contract --apply` 101/101;
  the live sweep 81 pages, 0 findings; UI deployed.
- **Phase 3 live (6 Oct):** `kf:contract --apply` 82/82; the live sweep 77 + 77 pages, 0 findings.
- **Phase 2 live (5 Oct):** `kf:contract --apply` 66/66; the live sweep 72 + 72 pages, 0 findings.
