# Rebase · Phase 3 report (proof, finance and posting, plus deduction intake and matching)

**Plan:** `docs/superpowers/plans/2026-10-05-rebase-phase-3.md`. **Design:** `reference-app/analysis/design-v2.md` §10.1 Phase 3.
**Branches:** app `phase-2-ui` (Phase 3 is `2abfac7..d0ae679`, 53 commits), backend `phase-3-backend`.
**Status (6 Oct):** built, reviewed twice, fixed and applied live. The live contract run and the live sweep are running; their
results go in [Live contract and sweep](#live-contract-and-sweep). Thomas approves before Phase 4 starts (design §10.3).

## In one paragraph

All nine acts now run on the new trade-activity spine and the compatibility map is gone. Phase 3 added the money half of the
activity: proof per activity line, finance review with four outcomes and parallel rework arms, posting approval with the four
posting documents, a simulated ERP, the principal's proof acceptance with routed disputes, and the review. PG Claim became PG
Deduction: deductions arrive from every channel, are matched line by line to activity lines, are classified, closed with a dispute
for the remainder and linked to finance review. The Straight-Through Settler now **clears lines for posting**. It never settles
money and never acts at posting approval (D29, D55, D98). The story numbers did not move: AED 468,200 claimed, 277,400 cleared
straight through, 36,000 held by the evidence gate, 22,800 duplicate, 46,800 recovered, 12,000 accepted, claim pack 444,200.

## Where Phase 2 left it

The Phase 2 live gate closed on 5 Oct:
- the PG Trade Activity graph was published with 46 steps;
- 17 legacy items were retired by a reject with "[RETIRED] rebase phase 2", and 4 drafts were re-titled;
- seed slice S2 went live with 24 activities;
- `kf:check` integrity 0, `kf:contract --apply` 66/66, and the live sweep checked 72 pages with 0 findings;
- the Phase 2 UI was deployed.

Acts 1–5 and 9 still ran through the compatibility map. The project started on 24 Sep 2026.

## What Phase 3 built

### Backend (T3.1, backend repo)
Built offline first, then applied live by the controller (see [Live gate](#live-gate-done)).
- **PG Claim → PG Deduction** (display name only; flow id `PG_Claim_A00` kept). It gains 25 fields in 4 new sections. The legacy
  graph is replaced through the retire procedure (D53) by the deduction graph: Intake → Matching → Sales unit review and claim →
  Close → Write-off approval → Completed (6 steps, 4 user tasks). Sales unit review and Write-off approval exist for Phase 4 and
  stay unused.
- **PG Settlement → PG Posting Set** (display name), +17 fields. **PG Posting Line** is a new dataform with 15 fields, one line per
  posting document.
- **PG Claim Line** +4 fields. **PG Dispute** (board) +8 routing fields, wired to PG Dispute Route.
- **Lists:** 9 new lists and 2 appends (PG Intake Channel, PG Settlement Route).
- **Grants (D66):** Claims Analyst and Commercial Finance can edit what finance review and posting approval write. The external
  roles get read-only access to posting lines.
- **PG Trade Activity untouched.** An audit of the 20 finance and proof steps found every Phase 3 write already permitted, so the
  published graph was not republished.
- Contract note for the app: `runs/promotion-governance/PHASE3-FLOWS.md`.

### App core (T3.2)
- **Types** for deductions (stage codes DED.*, channels, classification, line match), posting sets and lines, dispute routing, the
  finance decision (five Kissflow values behind four outcomes, D57) and principal acceptance.
- **Seed slice S3:**
  - the 12 claims as PG Deductions: six pre-rebase at Completed, six from the overnight window at Matching;
  - 14 posting sets: the pre-rebase posted rounds, plus the six overnight settlements that never posted, now reversed before
    posting (D54);
  - 5 dispute routes;
  - PRM-2026-0145 at finance review.
- **Engines (pure):**
  - per-line claims and the proof gate, with the claim cap per line, lifted on sell-out-paid lines (D56);
  - deduction-to-activity-line matching (account, stage, period, brand, invoice no.) with confidence;
  - classification (D58, D107);
  - the finance review decision and its re-approval scope;
  - posting rounds and the split into documents;
  - the fund check (D73);
  - the new anomalies: claim above the amount incl. tax, proof before start, duplicate proof, already claimed through execution,
    over the statement.

### Services (T3.3, both stores)
The same write modules run on the demo store and on Kissflow, and the contract suites run on both.
- **Execution and proof:** line claims at Execution (EXEC) and Proof overdue (EXEC_LATE).
- **Finance review (FIN):** four outcomes chosen together. They are Send to posting, Insufficient proof, Master data correction
  and Claim or co-funding change. Each rework arm opens in parallel, and re-approval runs R1–R4 for the levels of record.
- **Posting approval (POST_APPR):** parks the round as a posting set with one posting line per document. The idempotency key is
  activity × round × attempt.
- **ERP:** post on approval; a send-back from posting approval reverses the parked set before anything posts (D67). Every ERP call
  is labelled **Simulated ERP**.
- **Principal and review:** principal acceptance (P_ACCEPT) with routed disputes (to Finance, the initiator, level 3, plus extra
  approval), then review.
- **Deductions:** intake from every channel, match, classify, close with a dispute, and link to finance review.
- **The link hand-off:** M1 when the analyst also holds the activity's step. That is the one-account demo, labelled "applied now
  because you are also the current assignee". Otherwise M2: the request waits on the deduction and the activity's assignee
  applies it (D80).
- **Tooling:** `kf:rebase retire-claims` and `kf:rebase seed-s3`. Both are idempotent; seed-s3 also resumes a run that stopped
  half way (D111). Each has a `--fake` rehearsal.

### UI (T3.4)
- **Claims Analyst:**
  - **Deductions** (was Inbox) and the deduction record, with the match evidence per line, the rule that matched, the
    confidence and the M1/M2 note;
  - **Finance review** (`claims/finance-review`), with the four outcomes, the rework arms and re-approvals marked;
  - the Desk, claim packs and disputes on the new spine.
- **Commercial Finance:** **Posting approval** (the four-document preview) and the **ERP monitor**.
- **Principal:** **Proof acceptance**. The principal sees only its own recovery document and the customer credit note (D87).
- **Approver:** **Proof disputes** (level 3 and the extra approval). Re-approvals are a queue inside Decisions.
- **Trade Marketing:** Execution & proof per activity line at `/trade/execution/:id`.
- **Money trail:** postings by round. Its last stage is "Posted · Credit note posted (Simulated ERP)" (D116).
- **Stage codes everywhere:** every screen reads where an activity stands from its stage code (`engines/stagePredicates.ts`). A
  gate test fails on any read of the legacy stage words (D62, D95).

### Agents
- **Straight-Through Settler.** Overnight it clears lines for posting: it records the line decision of record and nothing else.
  It completes finance review with Send to posting only within its limits:
  - confidence ≥ 0.90;
  - at most AED 150,000 per line;
  - nothing held, disputed or anomalous (D86, D104).

  Its ERP watch completes ERP posting when the simulated references return. Undo reopens a cleared line, and the reopen sticks.
- **Exception Queue Worker.** Proposes links and never applies them. It re-checks a proof or master data rework arm before the arm
  returns, and the services refuse the return without that re-check (D105).
- **Claim Intake.** Reads deductions from every channel. The sample documents on the Deductions page are labelled
  **Simulated read**, with no model call and no confidence (D108).
- **Evidence Chaser.** Nudges the initiator on and after the proof due date.
- **Deadline Shepherd.** Moves EXEC → EXEC_LATE in the presenter's session (D93).
- **Principal Reporter.** Builds the proof pack and the claim packs from posted rounds (D94).

### Guided demo and story
23 story beats, up from 17 (D97); `app/src/shell/guidedSteps.ts`.

| Act | What it shows now |
|---|---|
| 1 | Hessa's cockpit: overnight, 6 deductions read, 9 lines cleared for posting for AED 486K, 2 sent to the exception queue. Drill to Summer Chill's deduction and the postings by round |
| 2 | Mariam's deduction DN-PG-2291: record the match, send the dispute, link (M1) and close the remainder. Finance review: the rules suggest Insufficient proof + Send to posting, because 36,000 of the 58,800 disputed is for missing proof (D117) |
| 3 | Faisal replies with a photo, and Mariam resolves: 58,800 disputed, 46,800 recovered, 12,000 accepted. The proof rework closes after the Worker's re-check. Arjun approves Round 2: AED 421,400 in four documents. ERP posts on the next catch-up (Simulated ERP) |
| ★4 | Daniel accepts the proof on Proof acceptance; claim pack CP-2026-014 at AED 444,200 from posted rounds; Daniel confirms |
| 5 | Summer Chill's review (+33.94%), closed on the spine. If Act 4 was skipped, "Accept as Halden (fast-forward, recorded)" records a real acceptance first (D61) |
| 9 | Ramadan moves into execution through its own steps. Joel's Al Barsha photo lands on its activity line, and 12 of 14 display lines carry verified proof |

Act 3's four documents for Round 2 (fund check YES):

| Document | Amount (AED) |
|---|---|
| Customer credit note | 401,333.34 + tax 20,066.66 = 421,400 |
| Fund draw from Halden | 216,720 |
| Distributor share | 160,533.34 |
| Margin adjustment | 24,080 |

The side trip **side-kam** now lands on Halden's pricing dispute, routed to the initiator (Omar Haddad) on Chill Back to School's
Execution & proof. A labelled fast-forward walks the activity there on its own steps (D110).

## Review and what it fixed

### Gate walk (T3.5, offline)
The 59-item checklist was walked offline, and every in-scope failure was fixed:
- **D98:** the Settler still created settlements and credit notes. It now only clears lines.
- **D99:** the presenter's ERP path could post sets that were reversed before posting.
- **D100:** stage ages differed live. The seed now writes a moving activity row at each stage entry (15 rows).
- Smaller fixes: a missing §4 test, and the Settler copy in the cockpit and copilot.

### Review: four lenses + verify (fix-1)
The review looked through four lenses: spec, logic, UI and safety. Each finding was verified before it was fixed. The majors fixed:
- **Legacy writes still moved trade activities.** They are removed from the services (83 → 77 writes), and `followLegacyWrite`
  is gone (D101).
- **A link silently replaced an execution claim.** Decision 28 is now strict: no link while the activity carries any execution
  claim (D102).
- **Line claims did not follow a concession.** They are spread again after a dispute resolves (D103; D88 is superseded).
- **The cockpit's claim cycle read the legacy settlements.** It now reads the line decisions of record; still 4.2 days (D109).
- **Proposals and M2 requests were lost on a fresh read** (D106).
- **The Settler could complete finance review over an open dispute, and its sweep ignored the spine anomalies** (D104).
- **Undo did not stick** (D104).
- **The principal's Activity 360 showed internal documents** (D110).
- **Sample reads were labelled as AI** (D108).
- **A failed seed-s3 run could not resume** (D111).

The minor findings were fixed too:
- Act 9 proof now lands on the activity line (D110);
- the five claims-area specs gained their new-spine cases;
- the rework re-check is enforced in the services (D105);
- side-kam lands on a principal dispute;
- agent outcome tones;
- the M1/M2 note is shown before the link;
- the PG Posting Line text is repaired after the engine.

Two findings were left open:
- **spec-06:** the seeded portal claim. This needs a ruling on D90.
- **spec-10:** the video dry run. It needs live Gemini and new voice clips (Phase 7).

### Close-out review (story, regression and live lenses)
- **Close fix-A (D112):** a dispute's re-spread now writes only what the concession changed. A re-approved claim change, re-attached
  proof and the invoice no. are kept.
- **Close fix-B (D113):** decision history and decision time read the decisions of record on the spine. This covers the approval
  trail, the Approver's History, Activity 360's notes and the cockpit's "reviewed before next".
- **Close fix (`228232a`):** 16 verified findings fixed (1 major, 15 minor).
  - **The major:** "Settled" counted sets reversed before posting. It now counts only what settles money, and the money trail
    ends at Posted (D116).
  - **Decisions:** decisions of record are read from their activity rows, and the seed gets 35 decision rows (D114).
  - **Terms:** terms follow Kissflow's step rights on both stores, and a notify-only customer records no acceptance (D115).
  - **Finance review:** a missing-evidence dispute suggests Insufficient proof (D117).
  - **Seed and tooling parity for the live gate (D118):**
    - the rehearsal re-words all 10 Settler runs;
    - new activity rows take ids above every live row;
    - a lost create never adopts another item;
    - the past-finance activities carry Send to posting.
  - **Copy and layout:** copy fixes, and the 390 px header no longer overlaps.
- **Last fix (`d0ae679`):** a principal row from the first ERP completion on is read as the proof acceptance, not the plan
  decision.

## Tests

| Check | Phase 2 end (`2abfac7`) | Phase 3 end (`d0ae679`) |
|---|---|---|
| Typecheck | clean | clean |
| Vitest | 160 files, 1,455 tests | **191 files, 1,784 tests passed** |
| Playwright | 169 passed, 2 skipped | **189 passed, 2 skipped** (the two live-only sweep tests run with `KF_LIVE=1`) |
| e2e spec files (`app/e2e`) | 39 | 42 (new: `posting`, `finance-review`, `deduction-match`) |
| Build, no-key, secrets | clean | clean |

**Specs rewritten for the new spine:**
- `story-act1` to `story-act4`, `act5`, `act9`, `guided` and `storyline` (Acts 1–9 and the Close);
- `inbox`, `desk`, `claim-record`, `packs`, `principal`, `retail`, `disputes`, `dispute-draft`, `promotion360`, `cockpit`,
  `agents`, `integrations` and `mobile`;
- adjusted: `act8` and `kf-live-sweep` (the live sweep expects "Cleared 3 lines for posting · AED 277,400" on DN-PG-2291).

`records.spec` covers envelopes, not claims, so it did not change.

**Backend:** `node --test` 31/31 at the gate. The IR check reports 0 changes, PG Trade Activity additive 0 problems, the
permission audit (20 steps) 0 and the deduction graph checks 0.

## Live gate (done)

Done by the controller on 6 Oct, in this order:
1. **Retire.** The 3 open legacy claims (DN-PG-2291, SQ-DN-3290, DN-PG-2263) were rejected with "[RETIRED] rebase phase 3"
   (D53, now Agreed). Nothing was deleted.
2. **Backend applied:**
   - 9 new lists and 2 appends;
   - PG Claim Line +4 fields, PG Settlement (shown as PG Posting Set) +17, PG Dispute +8;
   - the new PG Posting Line;
   - PG Claim replaced by the deduction graph, shown as PG Deduction, with 382/382 permissions linked;
   - the D66 grants.
3. **Seed S3 live:**
   - 12 deductions walked;
   - 14 posting sets;
   - 5 dispute routes;
   - 10 Settler runs re-worded to "cleared for posting";
   - PRM-2026-0145 to finance review;
   - 15 stage-entry rows and 35 decision rows.
4. **`kf:check`:** integrity 0; stage ages vs the seed: 0 differ.
5. **Offline at `d0ae679`:** typecheck clean, Vitest 1,784 passed (191 files), Playwright 189 passed + 2 live-only skipped,
   build and no-key clean.

## Live contract and sweep

Run by the controller on 6 Oct, from a worktree pinned at the commit that was deployed (`308f567`).

| Step | Result |
|---|---|
| `npm run kf:contract -- --apply` (Phase 3 cases, step permissions included) | **82 / 82 ok**, 0 failed, 0 blocked (467 Kissflow calls). Clean-up rejected or withdrew its [TEST] items and deleted nothing; a fresh read shows none of the run's rows |
| `kf-live-sweep` (live vs Rehearsal, every role × page) | **77 pages on Kissflow data and 77 on demo data: 0 findings, 0 write attempts.** The first pass flagged one false miss (the sweep matched raw text, and "Cleared 3 lines for posting · AED 277,400" renders across two elements); the sweep now matches on collapsed whitespace (`308f567`) |
| Phase 3 UI redeployed | **Yes**, 6 Oct, from `308f567` (2.01 MB zip; upload 200, ingest Completed, published 200). The local build was rebuilt without the AI key afterwards |

## Decisions

**Agreed:** **D53.** PG Claim becomes PG Deduction through the retire procedure. "Additive only" binds the PG Trade Activity graph
only. This was ruled and applied live on 6 Oct.

**Proposed: please look at these first.** Each is built as described.

| ID | One line |
|---|---|
| D54 | Posting rounds. Pre-rebase settlements become posted rounds, and the six never-posted overnight sets are reversed before posting (nothing deleted). Summer Chill posts Round 2 (421,400), so the pack is 22,800 + 421,400 = 444,200 |
| D55 | The Settler clears lines and does not settle. The copy says "cleared for posting", and the 9 lines / AED 486,000 stay. It never acts at posting approval (confirmed at the gate by D98) |
| D56 | The claim cap is per line, lifted on lines paid on proven sell-out. This is why Summer Chill (441,000 incl. tax) can post 444,200 |
| D62 / D95 / D101 | The compatibility map is deleted. The legacy stage/status pair stays as one read-only projection that no writer or gate reads, and no legacy write moves a trade activity (83 → 77 writes) |
| D73 | The fund check reads the support envelope: available 580,000 − pipeline 353,400 = 226,600 ≥ 216,720. Summer Chill therefore shows a fund draw, with a thin margin of 9,880 (the debit-note case is tested too) |
| D88 / D103 / D112 | Line claims follow a dispute's concession: conceded stores go to 0. Only lines whose spread changed are rewritten, and only their amount; a resolution that concedes no store changes nothing |
| D90 | The portal claim (PC-PG-3001, AED 51,800) is not seeded: seeding it moved 37 tests. It arrives live from the Deductions page. **Needs a ruling:** seed it and accept the test rewrites, or add a "waiting claim document" record that the portal writes |
| D113 | Decision history and decision time read the decisions of record on the spine. Tariq's History goes from 6 to 7 decisions, and his average from 2.2 days to 1.2 days, timed from when the step reached him. Say if the old definition (timed from funds review) is preferred |

**All other Phase 3 decisions** (D57–D61, D63–D72, D74–D87, D89, D91–D94, D96–D100, D102, D104–D111 and D114–D118) are
**Proposed** and built as recorded in `DECISIONS.md`. D88 is Superseded by D103.

## Known gaps carried forward

- **Probes P1 and P5** are still pending: they need a second, non-admin user. The M2 hand-off is therefore tested only on the
  simulated Kissflow.
- **The Deadline Shepherd's proof-overdue move** runs in the presenter's session; there is no timer. A native integration is the
  production path.
- **Kissflow-native decisions:** a finance review taken in Kissflow's native form writes no activity row, so it would not show as
  a decision of record. A principal decision with no row is dated to the last level's day, because there is no
  `Principal_Decided_On` field.
- **Send-backs** on the spine are activity rows only. They are not yet decisions of record in the History (D113).
- **Concessions:** the conceded stores are inferred from the dispute thread (D112). Storing them needs a PG Dispute field.
- **Sample reads** are stored as Intake_By Human, because there is no "simulated" list value (D108).
- **Derived Settled_Amount:** on rows seeded before D116, the live value keeps its old figure until a write touches the row. It is
  display-only in Kissflow, and the app never reads it back.
- **Video:** the recorder is on the new spine but was not run. The narration lines `a1-overnight` and `a3-settled` were re-worded
  and need their voice clips regenerated.

## What is left for Phases 4–7

- **Phase 4 (changes, deduction claiming and retroactive).**
  - Change Request: revise, cancel, amend type; the cancellation branch and resolution chain; M2 banners.
  - The sales-unit claim loop, using the Sales unit review step and the loop back to it (D70).
  - The Partially claimed and Unclaimed classifications.
  - Close outcomes charge-back and write-off, which Phase 3 refuses with "Phase 4".
  - The retroactive fast lane.
  - Seed S4; new `cancel`, `revise`, `deduction-claim` and `retro` specs.
- **Phase 5 (agreements and rebates).**
  - Trade Agreement with Term, Annexure and Element.
  - Rebate accrual and settlement (`Rebate_Settlement` waits for this phase) and the Rebate Accruer.
  - The principal's rebate statement; `story-act4` extended.
- **Phase 6 (bulk import, delegation, cockpit and copilot).**
  - Bulk import.
  - Delegation, depending on the P5 outcome.
  - Act 1's new cockpit instruments and overdue tasks.
  - Copilot tools.
  - Optional M3 native integrations, for example the proof-overdue move without a browser.
- **Phase 7 (video, docs and hardening).**
  - Re-voice the two narration lines, run the recorder dry run, re-record and render.
  - The configuration guide.
  - A final full sweep and reseed check.
