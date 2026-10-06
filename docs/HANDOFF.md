# Handoff — Promotion Governance

Status at branch `phase-2-ui`, HEAD `d0ae679`, updated 6 Oct 2026 after Rebase Phase 3 went live (the project started
on 24 Sep). Sources:
- `product/PHASES.md`;
- `DECISIONS.md` (D1–D118; D20 is the lean-scope ruling, D25–D36 approve the rebase);
- the rebase plans under `docs/superpowers/plans/2026-10-05-rebase-*.md`;
- the phase reports under `.superpowers/sdd/` (for Phase 3: `rebase-phase-3/t35-gate.md`, `fix-1.md` and
  `close-fix*.md`);
- the backend worktree's `runs/promotion-governance/`, read-only from here (for Phase 3: `PHASE3-FLOWS.md`).

## Status by phase (per D20)

| # | Phase | Status |
|---|---|---|
| 0 | Research & planning | **Done.** |
| 1 | Product & experience design | **Done.** Storyline, per-role experience, AI/agent catalogue, design direction — all approved by Thomas 2026-09-24. |
| 2 | Product UI on demo data | **Done.** Every ★ and ◆ screen, the domain rules engines, the seed world, the guided demo + clock + reset, agents' rules logic on demo data, Playwright gate — built across plans 2A–2G. Rebuilt on the trade-activity spine by the rebase (below). |
| 3 | Kissflow capability probes | **Done.** D15 recorded the live findings (line dataforms not child tables, SequenceNumber usable, Geolocation fails, no runtime aggregates, boards and grants work). The rebase added probes P2–P10 (D37). |
| 4 | Solution blueprint | **Done.** D17: 37 flows, 8 roles, 690 fields (after the Phase 5 gap check), 55 lists, 212 grants. Verifier PASS WITH FIXES; coherence gate open with fixes; every storyline act mapped and seedable. The rebase changed it in place (below). |
| 5 | Backend build + seed | **Done.** Roles, flows, fields and grants applied and audited clean; D22 applied live; the full seed is live (5,599 rows, 34 flows verified, 0 field mismatches). The rebase retired and reseeded the promotions (S2) and the claims (S3) on top of it; nothing was deleted. |
| 6 | Connect UI ↔ Kissflow | **Done; the in-Kissflow role walk is Thomas's.** `kf:contract --apply` ran live 45/45 (25 Sep) and 66/66 at the Rebase Phase 2 gate (5 Oct). The Custom UI is deployed (component `CCEFelgSnxqI`); the build deployed today is Phase 2's (`2abfac7`, 5 Oct). The Phase 3 UI is deployed as the last step of the Phase 3 gate. |
| 7 | AI features | **Done.** Merged into `phase-2-ui` at `08d248d`. 9 of 12 catalogued AI features went live on Gemini (`gemini-3.8-flash`) at the merge; the final pass (26–28 Sep) made the last previews live too (forecast narrative, funds-risk "why", Budget Guardian's explanation, the partner photo check and Field Capture's voice update), so no AI card is a preview (`docs/DEMO-GUIDE.md`). A person still decides on the retail partner's counter-photo (D19). The waiting sample documents on Deductions are simulated reads with no model call (D108). |
| 8 | Agents | **Done, merged into Phase 7 per D20.** All 8 agents run in-page against whichever data source is loaded (demo or Kissflow) — the agent console, Run now, Run all and undo are live. Since Rebase Phase 3 the Straight-Through Settler clears lines for posting and never settles or posts (D55, D98). |
| 9 | External integrations | **Done, lite per D20.** Simulated ERP adapter, e-invoice-style credit note, an in-house store map, and integration-ready tiles for calendar/FX/weather/maps (none actually connected). Since Rebase Phase 3 the simulated ERP parks and posts posting sets, labelled "Simulated ERP" (D67). |
| 10 | Copilot & voice | **Done.** The Ask panel (8 typed tools, Gemini function calling, a numeric guard, charts, 2 confirmed actions, a Rules fallback) is live, and Field Capture's voice update (recorded clip or typed, confirmed before it is written) is live. |
| 11 | Partner portal | **Dropped** (D20). |
| 12 | Native Kissflow integrations | **Documented, not built.** Two showcase automations (IDP claim autofill, Gemini evidence vision) are fully specified as inactive, builder-only steps (`integration_notes`, decisions GATE-01) — Thomas hasn't built them in the builder. Folded into the "final pass" with Phase 13 per D20. |
| 13 | Hardening & delivery | **In progress.** This document set (`DEMO-GUIDE.md`, `PRODUCTION.md`, `HANDOFF.md`) is part of the final pass. Per-role fit checks at 1280/390px and the de-brand name check (D13) were done incrementally through plans 2D–2F, not as one closing audit; accessibility and a full de-brand pass have not been run as a single gate. |

## The rebase (D25, approved 5 Oct)

The app was rebuilt on a reference distributor's off-invoice activity lifecycle: one trade-activity record carries
the promotion from request to review, with all our features on top. `Promotion_Management_POC_A00` was changed in
place. Phases 0–3 were approved. Phases 4–7 are decided after the Phase 3 demo (D25), and the demo video is re-cut
once, in Phase 7 (D35).

| Rebase phase | What it did | Status |
|---|---|---|
| 0 · Decisions and probes | D25–D36; platform probes P2–P10 in the `ZZ` probe flows (D37). | **Done** (5 Oct). |
| 1 · Configuration foundation | 13 new configuration dataforms, applied additively (`apply-rebase-t11.mjs`); 234 configuration rows seeded, and blank new fields filled on 30 existing master rows (D38). | **Done** (5 Oct). |
| 2 · Backbone and approvals | PG Promotion becomes **PG Trade Activity**: a 46-step graph with levels, overdue twins, principal approval, hold, acceptance and readiness. Acts 6–8 run on it. | **Live gate closed 5 Oct** (below). |
| 3 · Proof, finance, posting, deductions | Proof per activity line, finance review, posting approval with the posting split, the simulated ERP, principal proof acceptance and routed disputes on the trade activity; PG Claim becomes **PG Deduction** (intake from every channel, matching, close with a dispute, link to finance review). Acts 1–5 and 9 run on it, so all nine acts are on the new spine and the compatibility map is gone (D62, D95, D101). | **Live 6 Oct.** `kf:contract --apply` 82/82; live sweep 77 + 77 pages, 0 findings; UI deployed from `308f567`. |

## The live Kissflow state after Rebase Phase 3

**Flows changed by the rebase** (the flow ids are kept; only the display names change, D72):

| Flow id | Shows in Kissflow as | Change |
|---|---|---|
| `PG_Promotion_A00` | PG Trade Activity | Phase 2: the graph was replaced and published (46 steps); untouched in Phase 3 (no republish). |
| `PG_Promotion_Line_A00` | PG Activity Line | Phase 2: fields appended. |
| `PG_Claim_A00` | PG Deduction | Phase 3: the legacy graph (Intake, Validation, Write-off Approval, Settlement, Closed) was replaced by the deduction graph: Intake → Matching → Sales unit review and claim → Close → Write-off approval → Completed (D53). The 382/382 step permissions were linked. Reject and Withdraw are hidden on every step. |
| `PG_Claim_Line_A00` | PG Claim Line | Phase 3: +4 fields (match status and reason, the original a duplicate repeats, the brand). |
| `PG_Settlement_A00` | PG Posting Set | Phase 3: +17 fields (source, activity, round, attempt, totals and tax, recovery method, fund check, `Park_Status`, parked and reversed times, the simulated ERP document numbers, pre-rebase flag, posted by). The existing `Idempotency_Key`, `Posted_At` and `ERP_Posting_Reference` fields are reused. |
| `PG_Posting_Line_A00` | PG Posting Line | Phase 3: **new**, one row per document of a posting set. Its description text was repaired on the live draft after the engine created it (D111). |
| `PG_Dispute_A00` | PG Dispute (board) | Phase 3: +8 fields (the dispute route and its target, extra approval, the owner, owner role and note, the category). |

Phase 3 also created 9 new lists and appended to 2 (PG Intake Channel 4 → 6 values, PG Settlement Route 3 → 4), and
applied the D66 grants. Phase 2 created 10 new lists and appended to PG Promotion Origin.

**What was retired, and how.** Nothing was deleted. A retired item stays in Kissflow, and the app leaves it out on
read:
- **Phase 2 (5 Oct):** the 17 open legacy promotions were rejected with the note "[RETIRED] rebase phase 2". The 4
  legacy drafts were re-titled "[RETIRED] …" where they stand, because Kissflow can end a draft only by deleting it
  (D43). Seed S2 then created the trade activities with the same business ids, and the old items' children alias to
  them (D50).
- **Phase 3 (6 Oct):** the 3 open legacy claims (DN-PG-2291, SQ-DN-3290, DN-PG-2263) were rejected with the note
  "[RETIRED] rebase phase 3", before the deduction graph was published (D53, ruled Agreed). Completed legacy claims
  can't be rejected; they stay Completed and are left out on read once a deduction with the same id exists.

**Seed slices, both live:**
- **S2 (5 Oct):** 24 trade activities, each created and walked to its stage's step (26 step moves, including
  0168's funds review → cancelled hop), with their existing line rows updated in place.
- **S3 (6 Oct):**
  - 12 deductions created with their business ids and walked: the six decided before the rebase at Completed,
    the six overnight ones at Matching, with the Exception Queue Worker's proposed links.
  - 14 posting sets with their PG Posting Line rows: eight posted pre-rebase rounds, and the six overnight sets
    (STL-2026-0318 to 0323, AED 486,000) reversed before posting, "superseded by the rebase" (D54).
  - 5 dispute routes.
  - The 10 Settler runs re-worded as line clearance ("Cleared N lines for posting", D55).
  - PRM-2026-0145 moved to finance review, linked to SQ-DN-3290.
  - 15 stage-entry rows (D100) and 35 decision rows (D114) on the activity log.
- **After S3:** `kf:check` read integrity 0, with stage ages vs the seed: 0 differ.

**What changed in the app to match:** the reader leaves out every `[RETIRED]` and `[TEST]` row, and a new activity-log
row takes an id above every row Kissflow holds (D118). Finance history on activities already past finance review
stays blank live and is derived from posting sets and deductions, labelled pre-rebase (D64).

## What changed for operators (Rebase Phase 3)

The guided demo now has 23 story beats and 9 side trips (D97). By role:

| Role | What's new or different |
|---|---|
| Executive (Hessa) | The cockpit's overnight strip says "Straight-Through Settler cleared 9 lines for posting (AED 486K)", read from the Settler's line decisions. The money trail shows postings by round, and its last stage is "Posted · Credit note posted (Simulated ERP)": AED 734,650 on the seed (D116). |
| Claims Analyst (Mariam) | **Deductions** replaces Inbox; the route `claims/inbox` and record links are kept (D89). It shows stages, channels and an honest note of who read each one. The deduction record: Record the match, link to an activity (applied now when you hold its step, M1, or a request to its assignee, M2), and close the remainder with a dispute. **Finance review** (`claims/finance-review`, D84): four outcomes, parallel rework arms, re-approvals marked, and the Settler's verdict. Disputes carry their route's owner and SLA (D59). Claim packs read posted rounds (D94). Settlements reads posting sets, and the deduction record no longer has "Approve settlement" (D89, D99). |
| Trade Marketing (Rania) | **Execution & proof** per activity line (`trade/execution/:id`): line claims, proof per store, and the return from the proof rework once the Exception Queue Worker's re-check passes (D85, D105). Principal disputes routed to the initiator are answered here. |
| Commercial Finance (Arjun) | **Posting approval** (`finance/posting`): the parked round with its documents (Summer Chill's Round 2: AED 421,400 in four). Approve to post, or send back, which reverses the set before posting. **ERP monitor** (`finance/erp`): simulated references, with "Run the Settler's watch now". Principal disputes routed to Finance are reviewed on Posting approval (D87). |
| Approver (Tariq) | **Proof disputes**: a principal dispute at level 3 and the extra approval. Re-approvals after finance review show as their own queue inside Decisions (D87). |
| Principal (Daniel) | **Proof acceptance** (`principal/proof`): the Principal Reporter's proof pack per activity. Accept, or dispute with the route shown before sending. Halden sees only the customer credit note and its own recovery document (D87, D110). |
| Retail Partner (Faisal) | Claims show channel and stage. A credit note appears only once a round posts. |
| Admin (Leena) | The Agent console says the Settler "Clears lines for posting, by rules only; never posts". Integrations reads posting sets; the ERP queue is empty on the seed (8 posted, 6 reversed). |

## Branches and worktrees

| Path | Branch | Holds |
|---|---|---|
| `Promotion Management` (main checkout, here) | `phase-2-ui` | The React app, domain engines, seed world, AI, copilot, integrations, the presenter/guided-demo layer, `kf:rebase` and this doc set. |
| `../Promotion Management-backend` | `phase-3-backend` | The Kissflow blueprint (`app-spec.json`), the `tooling/kf/` apply and seeding scripts (including the rebase runners `apply-rebase-t11.mjs`, `-t25.mjs` and `-t35.mjs`), decisions, verification and seeding-plan records. Read-only from the main checkout. The Phase 3 live apply is commit `1aa91aa`. |

A third, temporary worktree (`../Promotion Management-ai`, branch `phase-7-ai`) held the AI feature work in
isolation while Phase 6 was being built in parallel; it was merged into `phase-2-ui` at `08d248d` and removed
afterwards (its `.env` copy went with it).

## Running it locally

From `app/`:

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at `http://127.0.0.1:5192`. |
| `npm test` | Vitest — 1,784 passing in 191 files at `d0ae679`. |
| `npm run e2e` | Playwright — 189 passing at `d0ae679`, plus 2 skipped (the live sweep, which runs only with `KF_LIVE=1`). |
| `npm run typecheck` | `tsc -b`. |
| `npm run build` | Type-check, build, then `check-dist-secrets.mjs` (confirms none of the 4 `.env` secrets reached `dist/`). |
| `npm run check:no-key` | Confirms no Gemini key is in `dist/`, checked against the `.env` key and the key pattern. |
| `npm run zip` | Builds and packages `promotion-governance.zip` for Kissflow's Custom UI upload. 1.74 MB when measured on 26 Sep. |
| `npm run ai:check` | Spends real Gemini tokens (~$0.020 for the 15 calls) exercising the live AI features once each, through a throwaway dev server and `/ai-proxy`. Needs `GEMINI_API_KEY` in `.env`. |
| `npm run copilot:check` | Spends real Gemini tokens (~$0.0073 for 3 questions) against the Ask panel's tools and function-calling loop. |
| `npm run kf:check` | Reads live Kissflow and reports row counts per flow against the plan, integrity errors, "Stage ages vs the seed: N differ" and the load time. Needs the Kissflow keys in `.env`. |
| `npm run kf:check -- --replay` | The same check, offline, against the seeding payloads instead of a live read. |
| `npm run kf:rebase -- plan` | Read-only: what `retire`, `seed-s2`, `retire-claims` and `seed-s3` would do on live Kissflow. |
| `npm run kf:rebase -- seed-s3 --apply --fake` | The S3 rehearsal on the simulated Kissflow, seeded with the live S2 state; no network. It runs twice (the second run must write nothing) and replays an interrupted run and a lost create. `seed-s2 --apply --fake` does the same for S2. |
| `KF_LIVE=1 PG_PORT=5194 npx playwright test e2e/kf-live-sweep.spec.ts` | The read-only live sweep: every nav page of the 9 roles at 1280, the phone role at 390 and the story records, on demo and on Kissflow data, with the story numbers checked; page texts land in `test-results/kf-live-sweep/` for a diff. Needs a dev server on that port started without `KF_PROXY_WRITES`; it aborts any write itself. `KF_LIVE_REALTIME=1` walks at the real time instead of the design instant. |

## The live Kissflow steps

Every script here does a dry run by default and writes only with `--apply`. Requests are paced 2,000 ms apart by
default (`--gap <ms>`, never below 1,500), because the tenant sits behind Cloudflare. Nothing ever deletes. Bulk
writes and permission changes need Thomas's own go-ahead. Paths: `app/` is this checkout's `app`, `backend/` is
`../Promotion Management-backend`.

### The rebase commands

| Command | Where | What it does |
|---|---|---|
| `npm run kf:rebase -- retire --apply` | `app/` | Phase 2: rejects the open legacy promotions with "[RETIRED] rebase phase 2" and re-titles legacy drafts "[RETIRED] …" (D43). |
| `node tooling/kf/apply-rebase-t25.mjs [--apply]` | `backend/` | Phase 2: lists, PG Activity Line fields, the PG Trade Activity graph (replace plan, publish, read back) and the grants. It refuses while a legacy promotion is still in progress. |
| `npm run kf:rebase -- seed-s2 --apply [--only PRM-…]` | `app/` | Phase 2: seed slice S2 through the app's own writer. |
| `npm run kf:rebase -- retire-claims [--apply]` | `app/` | Phase 3: rejects every open legacy PG Claim item with "[RETIRED] rebase phase 3". It must run before the deduction graph is published. |
| `node tooling/kf/apply-rebase-t35.mjs [--offline \| --apply]` | `backend/` | Phase 3: lists, the PG Claim Line / PG Posting Set / PG Dispute appends, the new PG Posting Line (with its text repair), the deduction graph (retire gate, replace plan, explicit publish, read back) and the D66 grants. The dry run is read-only (53 GETs). The live apply on 6 Oct took 119 requests, 42 of them writes, with 0 held 429s. |
| `npm run kf:rebase -- seed-s3 [--apply] [--only DN-PG-2291,…]` | `app/` | Phase 3: seed slice S3 through the writer (deductions, posting sets, dispute routes, the Settler runs re-worded, 0145 to finance review, stage-entry and decision rows). A re-run resumes: a deduction a failed run left short is walked on, never re-created (D111). On a fresh S2 state a first run is 186 write steps; a second run writes nothing (D118). |

The offline checks before any Phase 3 apply, from `backend/`: `node tooling/kf/rebase-t31-ir.mjs --check` (0 changes,
0 problems) and `node --test tooling/kf/*.test.mjs`.

### The gate, in this order

Phase 3 ran this order on 6 Oct, all seven steps. Phase 2 ran the same order with `retire`, `apply-rebase-t25.mjs` and `seed-s2`.

1. `cd app && npm run kf:rebase -- retire-claims --apply`
2. `cd backend && node tooling/kf/apply-rebase-t35.mjs --apply`
3. `cd app && npm run kf:rebase -- seed-s3 --apply`
4. `cd app && npm run kf:check`. Target: integrity 0 and stage ages vs the seed: 0 differ. Activity rows written by
   presenter clicks since the seed are newer and rightly win; `kf:check` lists those items as differing.
5. `cd app && npm run kf:contract -- --apply`. Every services write once, on `[TEST]` records, read back. Open
   `[TEST]` items are rejected, never deleted. Report: `app/test-results/kf-contract-report.json`.
6. The live sweep (the command above). Diff `test-results/kf-live-sweep/demo` against `…/kf`: compare the story
   numbers, not the dates. Walking items live moves "since" dates and some orderings.
7. Redeploy the Custom UI (below). **Never deploy a UI before its backend apply**: the Phase 3 UI reads and writes
   fields that exist only after step 2.

Offline, before the gate: `npm run typecheck`, `npx vitest run`, `npx playwright test` (all, including `guided` and
`storyline`), `npm run build`, `npm run check:no-key`.

### Deploy the Custom UI

```
cd app
npm run deploy:kissflow                                  # dry run: build + zip + checks, read-only look at the component
npm run deploy:kissflow -- --apply                        # uploads and publishes, in place or creates the first component
BUNDLE_AI_KEY=1 npm run deploy:kissflow -- --apply         # only if the Gemini key should ship in this build (D21)
```

**What it does:** builds the app, runs the secrets check, zips `dist/` (well under Kissflow's 5 MB ceiling at the last
measure, 1.74 MB), then either updates the existing Application component in place (upload → trigger → poll →
publish) or, if none exists, turns Custom UI on and creates one named "Promotion Governance." Stops and lists
components if more than one already exists. Never deletes a component.

**Verify:** open `https://<KF_DOMAIN>/view/application/Promotion_Management_POC_A00/ui`. From the presenter
menu, open `/dev/kf` — run the body-encoding probe once, check the transport and the signed-in user's roles,
and check "Last writes" after a first action. Walk the storyline once and record the steps. The presenter
must be a member of every step's role (Commercial Finance, Approver, Principal, Retail Partner, and so on) —
add them to the same roles the seeding API user already holds, since SDK calls act as the signed-in user.

### Before the rebase (done, for reference)

D22 (`node scripts/kf-d22.mjs --apply`, 5 routing-helper fields Mandatory → Editable) and the full seed
(`node tooling/kf/seed/seed-live.mjs --apply --gap 3000` in `backend/`, 5,599 rows) ran in Phases 5–6. `docs/DEPLOY.md`
keeps their full steps. **Never delete `seed/live-ledger.json`**: it doubles as the business-id ↔ Kissflow-item-id map.

## Open items

### Known limits of the Phase 3 demo

- **The portal claim arrives live, not from the seed (D90).** Faisal's portal claim PC-PG-3001 (AED 51,800 against
  Back to School Hair Care) waits as a sample document on Mariam's Deductions page, with a statement, an email, a
  WhatsApp message and a paper claim. Claim Intake reads it into a deduction in the analyst's session, labelled
  "Simulated read" with no model call (D108). Seeding it moved 37 tests (D75). The Retail Partner cannot upload a
  claim himself (see `docs/PRODUCTION.md` §2). The controller still has to rule on this (fix-1 spec-06).
- **The video narration needs re-voicing.** The recorder (`demo-video/record.spec.ts`) follows the new spine. Two
  narration lines were re-worded to match D55: `a1-overnight` (lines "cleared for posting") and `a3-settled` (the
  cleared lines post once Commercial Finance approves). Their voice clips have not been regenerated
  (`narrate.mjs`, Gemini TTS), and the recorder's dry run has not been run, because it wipes `demo-video/out` and
  calls live Gemini. The re-cut belongs to rebase Phase 7 (D35).
- **The Phase 4 claiming steps exist but are never used.** The deduction graph's "Sales unit review and claim"
  (`DED.UNIT_CLAIM`) and "Write-off approval" (`DED.WRITEOFF`) are published, but no Phase 3 service writes
  `Claim_Route`, `Claimers` or `Force_Submitted`, or puts Write-off into `Close_Outcome`. A test asserts this. So a
  remainder always closes with a dispute, and a fully matched deduction goes from Matching straight to Completed.
  The write-off side trip (DSP-2026-028) shows a write-off recorded before the rebase.
- **Live data differs from Rehearsal in known places.** `Level_n_Approved_On` keeps only a day: the seeded level and
  principal decisions read at their instants live only because seed S3 wrote an activity-log row for each (D114). A
  decision with no such row (one made in Kissflow's native form) reads day-precise, and a principal decision without
  one reads as the last level's day. `Settled_Amount` on rows seeded before D116 keeps its old value until a write touches the row; the app never
  reads it back.
- **No timer moves an activity to proof overdue.** The Deadline Shepherd does it when it runs in the app (D93). On
  the demo morning nothing moves: Summer Chill, 0144 and 0147 have proposed deductions, and 0149–0151 are not due.
- **The fund check's margin is thin.** Summer Chill's Act 3 fund draw reads YES with AED 9,880 to spare (D73). Edits
  to other Halden activities on the same envelope can flip it to a debit note.

### Proposed decisions that matter most

Of the Phase 3 decisions D53–D118, D53 is **Agreed** (6 Oct), D88 is Superseded by D103, and every other one is
still **Proposed**. These change what the demo shows or what production must do:
- **D54 · posting rounds:** the six never-posted overnight settlements are reversed before posting, and Summer
  Chill's pack sums posted rounds (22,800 + 421,400 = 444,200).
- **D55 / D98 · the Settler clears lines; it never settles.** Copy says "cleared for posting". Posting approval
  stays a person's step (D29, fixed in code).
- **D67 / D78 · ERP idempotency and reversal before post**, and parking in the write that enters posting approval.
- **D80 · M1 or M2 for the deduction link.** A cross-user hand-off was never probed live.
- **D66 / D68 · the Phase 3 grants.** External roles read posting lines at flow level, and Editable dataform grants
  carry row delete (`docs/PRODUCTION.md` §2, §6c).
- **D90 / D108 · the portal claim and simulated reads** (above).
- **D112 · a dispute resolution that names no store** keeps what each line holds, instead of spreading the
  remainder over every store. This changes D103 and needs a ruling.
- **D113 · average decision time is timed per level**, no longer from funds review. Tariq's average reads
  1.2 days over 7 decisions; the old definition read 2.2 days over 6.
- **D116 · "Settled" counts only money that settled.** The money trail's last stage is "Posted"; seed figures moved
  (for example 1.2M "Settled" → AED 734,650 "Posted"). No story number moved.

### Carried over

- **The ZZ probe flows are kept on purpose.** They're left over from the live-capability probes (the reject
  route, the body-encoding check, the rebase probes) and were never meant to be cleaned up automatically — the apply
  and seeding runners only ever touch the app's own IR ids. They add an 11th role to the tenant, which is why the
  `page_size=200` wrapper fix on role listing is treated as mandatory, not optional. Cleanup is Thomas's call.
- **The PG Dispute native Kanban page failed (599) — not needed.** `applyIR`'s board-page step runs even in
  Custom-UI mode and its POST is blocked by a guard (HTTP 599), which used to fail the whole apply. This is
  now filtered as an expected error: the app has no native pages by design (`pages: []`, ARCH-21 — the
  experience is the custom UI, not Kissflow pages), so no native Kanban view is needed or missing.
- **Rotating keys.** The Gemini key should be rotated after this POC, and restricted in Google Cloud to the
  Generative Language API with the Kissflow domain as an HTTP referrer while it's live (D21). See
  `docs/PRODUCTION.md` §10 for the fuller security picture.
- **The Arabic check.** Trade terms, dispute letters and credit notes generate Arabic text that hasn't had a
  native-speaker review. Flag this before presenting the Arabic side trip as finished copy.
- **The claims in `open-questions.md`** (backend worktree, read-only from here) still open for Thomas:
  - **O2 — where a production Gemini key would live inside Kissflow, if at all.** Current default: nowhere;
    `PG AI Settings` holds no secret, and the key stays with the AI proxy server instead.
  - **The Requested-envelope model diverges from the UI's own model** (GATE-13): Kissflow now holds a
    Requested `PG Support Envelope` row (`env-er-2026-017`) for a pending New Envelope request that the UI's
    own logic doesn't create until the request is approved. The Kissflow services must flip that row at
    Activation instead of creating a new one, and every envelope list/total must filter on status, or it
    reads as an extra AED 2.6M available.
  - **Row-level scoping is a UI convention, not platform-enforced** (SEC-02) — see `docs/PRODUCTION.md` §2.
  - **Four domain-level defaults from the original brief pass** are still open for an explicit yes/no: keeping
    BR15–BR18 as inferred business rules; the claim pack's cadence (per-promotion vs. monthly — currently
    both are supported, not forced to one); whether the Executive should ever be the top-tier approver
    (currently: no, the Approver role covers every tier); and treating Revision/Top-up as variants of the
    existing build/approve flow rather than their own journeys.
  - **Simulated ERP stock stays outside Kissflow** (GATE-25) until a `PG ERP Stock` dataform and its grants
    are approved — see `docs/PRODUCTION.md` §3.

## Test totals

- **Vitest: 1,784 passing in 191 files** (`d0ae679`, 6 Oct).
- **Playwright: 189 passing, 2 skipped** (the live sweep, which runs only with `KF_LIVE=1`). Typecheck, build and
  the no-key check are clean.
- **Rebase Phase 2 live gate (5 Oct):** `kf:check` integrity 0; `kf:contract --apply` 66/66; the live sweep covered
  72 pages on Kissflow data and 72 on demo data, with 0 findings and 0 write attempts.
- **Rebase Phase 3 live (6 Oct):** `kf:check` integrity 0, stage ages vs the seed: 0 differ; `kf:contract --apply`
  82/82 (467 calls, clean-up rejected only); the live sweep covered 77 pages on Kissflow data and 77 on demo data, with
  0 findings and 0 write attempts; the UI was redeployed from `308f567` (2.01 MB zip with the AI key, by request).
- **Zip size: 1.74 MB**, default build (no `BUNDLE_AI_KEY`), measured 26 Sep and not re-measured since — well under
  Kissflow's 5 MB ceiling.
