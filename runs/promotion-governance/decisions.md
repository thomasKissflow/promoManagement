# Decisions log — run `promotion-governance`

Seeded from `../../DECISIONS.md` (D1-D8, all Agreed except D7 Proposed) and this run's Stage 1
(`/author-brief`, agent **kf-ba**) ingest. Full rationale for D1-D8 lives in the root file; this log
adds run-local, domain-authoring decisions made while producing `app-spec.json#domain`.

| ID | Date | Decision | Status | Rationale |
|---|---|---|---|---|
| D1-D8 | 2026-09-24 | See `../../DECISIONS.md` — generic POC scope, phase-by-phase gating, research file layout, 8 Kissflow roles + Admin, operating model (Distributor in the middle), provisional Q2-Q9 defaults, Phase 1 kickoff. | Agreed (D7 Proposed) | Thomas's brief; recorded before this run |
| RUN-1 | 2026-09-24 | Domain slice authored as 9 personas (the 8 D6 roles + Admin), 25 journeys, 32 entities, 18 business rules (BR1-BR14 from `brd.md` §6 kept verbatim with original ids, plus BR15-BR18 inferred from evidence and flagged in `open-questions.md` item 1). | Proposed | kf-ba Stage 1 domain pass — see `open-questions.md` for the specific judgment calls (BR15-BR18, Claim Pack cadence, Executive's approval authority, Revision/Top-up modelling) |
| RUN-2 | 2026-09-24 | Agents (Evidence Chaser, Exception Queue Worker, Straight-Through Settler, Next-Cycle Planner, Budget Guardian, Claim Intake Agent, Deadline Shepherd, Principal Reporter) are named as step actors inside journeys, never as personas — matches D6's "Agents show up in the UI as a visible actor... not a role." | Agreed | brd.md §4, §8; research/07-ai-and-agents.md §B |
| RUN-3 | 2026-09-24 | No client names, brand names, distributor names or real retailer names appear anywhere in `app-spec.json#domain` — only role/party terms (Principal, Distributor, Retail Partner, Store) per D1 and the generic-POC hard rule. | Agreed | D1; task hard rules |

## Ingest summary

Read in full before authoring: `runs/current/brd.md` (all 12 sections), `reference/CONCEPTS.md`, and
targeted passes over `research/01` (hackathon deck), `research/02` (brainstorming), `research/03`
(distributor/agency scope), `research/04` (retailer SRS), `research/05` (domain synthesis),
`research/07` (AI and agents), and `DECISIONS.md`. `research/06`, `08`, `09`, `10` were not needed for
the domain slice (capability map, integrations detail, open-questions source doc, and phase strawman
are downstream/architecture concerns).

Output: `runs/current/app-spec.json` (`domain` object only — personas, journeys, entities,
business_rules, summary), validated shape-clean except the expected `NO_APP_NAME` (domain-only
blackboard spec, no `app` section yet — that is the architect's job next).

## Stage 2 — architecture (`/author-plan`, agent **kf-architect**, 2026-09-25)

Slice written: `app-spec.json#architecture` plus the lowered engine skeleton (`app`, `roles`,
`forms[]` with `flowType` + rationale, `childTables: []`, `lists: []`, `permissions: []`,
`pages: []`). 37 flows (5 Processes, 1 Board, 31 Dataforms), 8 app roles + built-in Admin,
67 reference edges + 7 soft keys, 25/25 journeys and 32/32 entities mapped. Inputs: the design
spec, BRD, EXPERIENCE, AI-CATALOGUE, DECISIONS D5–D14, `research/13` probes (Q1–Q10), CAFM
engine-gap memory. Ids below are `ARCH-nn` so later stages can cite them.

### Flow naming — every flow and list carries the "PG " prefix
- **Ref:** ARCH-01. Expected ids `PG_<Name>_A00` (e.g. `PG_Promotion_A00`); the services layer binds to these.
- **Why:** flow names are account-global (LESSONS §5) and `applyIR` PASS 1 *adopts* any same-named flow found via account-wide explore when it hits `FlowNameAlreadyExists` (engine/client.mjs) — an unprefixed "Store", "Category" or "Promotion" could silently bind us to another app's flow on this shared tenant.
- **Alternatives:** prefix only generic masters (inconsistent ids, residual risk on names like "Evidence"); rely on the engine's auto-rename fallback (non-deterministic ids).
- **Status:** proposed

### Promotion — one full-lifecycle Process, 12 steps
- **Ref:** ARCH-02. Proposal → Three-Party Agreement (parallel: Principal ∥ Retail Partner) → Build → Funds Approval (CF) → Authority Approval (Approver, conditional) → Publish Terms → Terms Acceptance (RP) → Stock Readiness → Execution → Claim and Settlement (CA) → Review → Closed (explicit terminal, CAFM).
- **Why:** `_current_step` then drives the lifecycle spine directly (custom Status fields are never auto-set — memory 2026-07-30); native step permissions lock the plan header after approval (BR4); the "Kissflow under the hood" side trip shows Summer Chill at a real step (Claim and Settlement). Parallel fork/join and conditions are verified live (Q6).
- **Alternatives:** process ends at Approved with later stages on a Stage select or a board (loses native lock + step history, and the side trip shows a completed item); separate processes per stage (fragmented record).
- **Status:** proposed

### Three-party agreement and budget — agreement is a Promotion step; budget approval is envelope-level only
- **Ref:** ARCH-03. Principal and Retail Partner each act in the parallel Agreement step (J-PR2, J-RP1, J-TM1). No per-promotion principal budget approval: Stage 2 is the Envelope Request (brief decision), and the promotion's Funds step checks envelope headroom (BR1/BR2). This answers spec §4's open question "does a large promotion need its own principal approval": no — the principal already agrees each proposal's objective and support rate.
- **Why:** journeys require both external parties to act inside the flow; keeping budget at envelope level avoids a second principal hop per promotion.
- **Alternatives:** agreement as checkbox fields set by Trade Marketing (weaker governance, no external action); a conditional principal budget step for promotions above a threshold (more hops, not in any journey).
- **Status:** proposed

### Promotion scope — one principal, one retail partner, one envelope; mechanic lives on the line
- **Ref:** ARCH-04. Mechanic is a reference on PG Promotion Line (N:1), not on the promotion; multi-account campaigns are several promotions.
- **Why:** the storyline promotions mix mechanics (price-off + display; + free-goods bundle) while trade terms, acceptance and the three-party agreement are per retail partner. The authority matrix uses the strictest mechanic in the mix (domain/ rule).
- **Alternatives:** multi-retailer promotions (terms/acceptance per partner cannot be one process step); mechanic on the promotion (contradicts the storyline).
- **Status:** proposed

### Repeating records — separate PG line dataforms, never child tables
- **Ref:** ARCH-05. PG Promotion Line, PG Claim Line, PG Claim Pack Line, PG Envelope Allocation, PG Store Readiness, PG Store Visit, PG Evidence, PG Match Result each hold a Reference to their parent; engine `childTables: []`.
- **Why:** process child-table rows are not REST-writable on this tenant (Q1); a line dataform referencing the process item is verified end to end (Q2) and lets lines carry their own status and actuals.
- **Relies on:** `[impossibility]`-class claim Q1, `[tier:reproduced]` (SDK `initForm().getTable().addRow` and the admin PUT route untested) — challengeable; the design does not need it reversed.
- **Alternatives:** embedded child tables (unwritable, unseedable).
- **Status:** proposed

### Derived money and totals — plain Number fields written by the services layer
- **Ref:** ARCH-06. Envelope Committed/Claimed/Settled/Available, promotion Planned Spend and Evidence Coverage, claim Write-off Amount etc. are computed in `domain/` and written as Numbers; routing helpers are written before the StartEvent/step submit that needs them.
- **Why:** native cross-flow aggregates publish but are never returned by REST (Q5); step conditions read the item's own fields (Q6).
- **Relies on:** `[impossibility]`-class claim Q5, `[tier:reproduced]` (native UI render untested).
- **Alternatives:** native aggregates (invisible to UI, agents and conditions).
- **Status:** proposed

### Process header fields are step-scoped — continuously written data lives on dataforms
- **Ref:** ARCH-07. AI outputs (PG AI Output), logs (PG Activity Log, PG Agent Run), nudges, envelope positions and line actuals are dataform rows; process header fields are written only at the steps where they are Editable.
- **Why:** a process field is writable only at its step (CAFM Q42/step-permission root cause); dataform batch updates work at any time (Q2). Keeps agents from failing with `PermissionDeniedToUpdate`.
- **Alternatives:** write AI output onto process headers (fails outside the step window).
- **Status:** proposed

### Envelope funding — Support Envelope + Envelope Allocation dataforms, Envelope Request process
- **Ref:** ARCH-08. Commercial Finance creates the envelope row at status Requested (plus allocation rows by category), then raises PG Envelope Request (Request → Principal Approval → Activation → Closed) referencing it; Activation flips the dataform rows Active/Approved. Request types: New envelope, Top-up, Reallocation. Confirmed 2026-09-25 after the seeding dry-run (GATE-13): the request's Support Envelope stays required, and a New Envelope request references the Requested row.
- **Why:** no reference write-back into a process after its start step and no Form↔Process cycle; allocation by category serves J-CF2/J-PR1 and makes BR1 coverage checkable.
- **Alternatives:** envelope as the Process itself (running positions then only writable at a step); Activation writes a new envelope ref back into the request (autofill/step-permission traps, CAFM).
- **Status:** proposed

### Authority routing — one Approver role, conditional authority step, level enforced in services
- **Ref:** ARCH-09. The Authority Approval step is assigned to the Approver role and runs only when `domain/` (reading PG Authority Matrix) sets the Number helper before Build submit. The required approver level is a Number on the promotion; the custom UI routes to approvers whose PG Person authority level is high enough and blocks lower levels.
- **Why:** D6/D10 fix a single Approver role covering all tiers; the engine only emits AppRole assignees (field-based assignees need the builder UI, CAFM).
- **Trade-off:** natively every Approver member sees every authority item; level enforcement is service-layer, not platform.
- **Alternatives:** one role per authority level (breaks D6); field-based assignee set by hand in the builder (not rebuildable from IR).
- **Status:** proposed

### Claims — intake document dataform + Claim process; settlement is a dataform; write-off approved by Commercial Finance
- **Ref:** ARCH-10. PG Claim Document (upload/simulated inbox) → Claim Intake agent creates PG Claim (Intake → Validation → Write-off Approval [conditional, Commercial Finance] → Settlement → Closed) + PG Claim Line rows. PG Settlement (credit note, SequenceNumber) is written per settled batch of lines, by the Straight-Through Settler or the analyst.
- **Why:** the Inbox screen and the intake agent start from a document; the Retail Partner raises a deduction by uploading, so it needs no claim-process initiation rights; the document form is the trigger for the native IDP showcase (Q9). Lines settle independently of the claim step (Act 2), so settlements cannot each be routed items. BR8 names no approver: Commercial Finance is the finance control distinct from the analyst.
- **Alternatives:** Retail Partner initiates PG Claim directly (co-initiator rights, no inbox state); Settlement as a Process (floods queues, duplicates the claim step); Approver as write-off approver (heavier for small lines).
- **Status:** proposed

### Disputes — one Board for both counterparties, status "With Counterparty"
- **Ref:** ARCH-11. Raised → With Counterparty → Responded → Resolved | Written Off; board Prefix PGD (revised 2026-09-25, verifier M1: engine `createFlow` derives the case prefix from the name and ignores the IR's `DSP`; no product doc used `DSP-`); a Counterparty field says Retail Partner or Principal; the custom UI labels the column "With retailer" / "With principal", so the approved experience is unchanged.
- **Why:** J-CA4 covers disputes from both sides with one SLA (BR10); the approved label "With retailer" is wrong for claim-pack disputes. SequenceNumber on a Case is plan-gated (CASE_SEQUENCE_NUMBER), so the board Prefix numbers cards (Q7 showed `ZPB-0001`). Built through applyIR with the authored `Dispute Title` (DATA-06 revised, C1); the q7 append pattern is no longer needed.
- **Alternatives:** keep "With Retailer" and handle principal disputes only via Claim Pack send-back (no SLA tracking for them).
- **Status:** proposed

### Claim Pack — Process plus a pack-line dataform; payment confirmation folded in
- **Ref:** ARCH-12. Prepare (agent draft, analyst submits) → Principal Confirmation → Statement of Account → Payment Confirmation → Closed; PG Claim Pack Line holds one row per promotion. Statement of account and payment proof are fields on the later steps (ent-payment-confirmation).
- **Why:** D10 keeps both per-promotion and monthly cadence, so a pack can span promotions (child rows → dataform per Q1); payment proof is a confirmation step, not a separate record lifecycle.
- **Alternatives:** separate Payment Confirmation form (an extra record with no workflow of its own).
- **Status:** proposed

### Trade terms — folded into the Promotion process
- **Ref:** ARCH-13. A Terms section on PG Promotion, produced at Publish Terms and accepted at Terms Acceptance (BR18); generated text is also stored in PG AI Output.
- **Why:** 1:1 with the promotion under ARCH-04, and its lifecycle *is* those two steps; native step permissions give the lock and the actor.
- **Alternatives:** separate PG Trade Terms form (would need its own acceptance state that duplicates the step).
- **Status:** proposed

### Revision and top-up — PG Plan Change process
- **Ref:** ARCH-14. Change Request → Funds Approval → Authority Approval (conditional) → Apply Change → Closed; Change Type Revision | Top-up | Reallocation (Budget Guardian's "move 40K from a low-performing line" is a Reallocation on the donor promotion). Proposed lines are PG Promotion Line rows linked to the change.
- **Why:** BR4 needs an authorised change on a locked plan; D10 makes it a variant of build/approve — same two keys, and the parent promotion never leaves its step. Built last among processes (extra tier, side trip).
- **Alternatives:** a new Promotion item per revision (duplicates lines and re-runs the whole lifecycle); no model (the side trip could not write a real record).
- **Status:** proposed

### Plan lock on lines — enforced by services, not the platform
- **Ref:** ARCH-15. Native step permissions lock only the promotion header. PG Promotion Line rows stay writable by any role with edit rights on that dataform, so the services layer refuses plan edits after approval and logs them; actuals stay editable.
- **Why:** a separate dataform (ARCH-05) has no per-step permissions.
- **Alternatives:** none viable on this tenant while child tables are unwritable.
- **Status:** proposed

### Next-cycle recommendation — a Draft PG Promotion created by the agent
- **Ref:** ARCH-16. The Next-Cycle Planner creates a Draft promotion (Origin = Next-Cycle Planner, Source Promotion soft key) with lines, plus its rationale in PG AI Output.
- **Why:** Act 5/6 open the draft and submit it; no extra entity.
- **Risk:** process Drafts are visible only to their creator. That is fine in the POC (agents run in the signed-in session), but in production the planner must create the draft as the owning trade marketer or hand it off.
- **Alternatives:** a PG Recommendation form the TM converts (extra entity and a second step for the user).
- **Status:** proposed

### Execution issues — fields on PG Store Visit, no extra board
- **Ref:** ARCH-17. Issue type, note, status and fix-by live on the visit. The Issues page (◆) is a filtered view.
- **Why:** Act 9 raises one issue per visit, and a board adds build cost (append pattern, members) for a depth-tier page.
- **Alternatives:** a PG Execution Issue board (upgrade if visits need several independently tracked issues).
- **Status:** proposed

### Logs and AI output — soft keys, not References
- **Ref:** ARCH-18. PG Agent Run, PG AI Output and PG Activity Log point at any record through Record Type + Record Id + Record Number; the custom UI handles drill-through. They are append-only (BR14).
- **Why:** a Reference targets one flow, and these span six or more.
- **Alternatives:** one reference field per target flow (sparse, 6+ fields, breaks with each new flow).
- **Status:** proposed

### People and external scoping — PG Person directory; scoping in services for the POC
- **Ref:** ARCH-19. PG Person maps the fictional cast to role, organisation (Principal / Retail Partner), authority level and managed account. A Principal sees only its principal and a Retail Partner only its account, enforced by services.
- **Why:** needed for ARCH-09, merchandiser routes and role switching; native row-level report scoping exists (owner Q3) but the engine has not learned it, and the Portal is the production answer (D7).
- **Alternatives:** User fields only (the cast are not real Kissflow users).
- **Status:** proposed

### Roles — 8 app roles plus built-in Admin; agents are not roles; co-initiator trade-off named
- **Ref:** ARCH-20. Trade Marketing, Commercial Finance, Approver, Field Merchandiser, Claims Analyst, Executive, Principal, Retail Partner; Admin reused, User untouched. Every role that acts on a process step gets InitiateItems (LESSONS §18), and Executive read access to processes implies it too, so the custom UI gates "+ New". The app will hold 11 roles (with ZZ Probe Role), so the page_size=200 wrapper fix is mandatory.
- **Why:** D6/D10; LESSONS §18; CAFM duplicate-role bug.
- **Status:** proposed

### Experience — Custom UI only, no native pages
- **Ref:** ARCH-21. `pages: []`, app nav untouched, apply only through `tooling/kf/apply-ir.mjs` (pageMode none, page/nav/app-publish guard). The experience designer derives dashboards for the custom UI, not Kissflow pages.
- **Why:** D9 approach A; applyIR otherwise creates Kanban pages and rewrites and publishes the app nav (research/13 findings §5).
- **Status:** proposed

### Money, geotags and numbers
- **Ref:** ARCH-22. Money is Number (AED), never Currency; store and evidence geotags are Latitude/Longitude Numbers; SequenceNumber on PG Promotion, PG Claim, PG Claim Pack, PG Envelope Request, PG Plan Change (issued at first submit, so the UI shows "Draft" before that) and PG Settlement, PG Support Envelope (issued on create).
- **Why:** CAFM (Currency values arrive as "3.5 AED" text, Currency formulas return null); Q4; Q3; BR5.
- **Relies on:** Q4 `[tier:reproduced]` — the Geolocation input format is unknown, not proven impossible; revisit after one UI-set value is read back.
- **Status:** proposed

### AI configuration split — PG AI Settings (Admin-only) vs PG Policy (readable)
- **Ref:** ARCH-23. PG AI Settings holds model ids, key status, daily cap and self-test. Revised 2026-09-25 (verifier I7): it is now ReadOnly for the 6 internal roles and holds **no secret**; the Gemini key is not stored in Kissflow until O2 is answered (see "PG AI Settings readable" below). PG Policy holds tolerances, the evidence gate, STP limit, dispute SLA, budget warn/hold and per-agent on/off as key/value rows.
- **Why:** agents and analysts must read guard-rails ("settled because confidence ≥ policy") without read access to a secret.
- **Status:** proposed

### Simulated facts — ERP invoices and sell-out are dataforms linked by soft key
- **Ref:** ARCH-24. PG ERP Invoice (sell-in, labelled simulated) carries the promotion number as text; PG Sell-Out is weekly per retail partner × SKU (revised 2026-09-25, GATE-09: it was per store × SKU; Store is now optional on both facts, GATE-09/GATE-10). Performance actuals are computed from them and summarised on PG Scorecard.
- **Why:** BR15 ERP boundary (a real ERP would not hold a Kissflow link); these feed the triple match (F8), forecast (F1) and uplift (F10).
- **Status:** proposed

### App identity — reuse Promotion_Management_POC_A00 under its current name
- **Ref:** ARCH-25. `app.name` stays "Promotion Management - POC" (the live shell); the product name "Promotion Governance" goes in the description. Renaming the Kissflow app is Thomas's call.
- **Why:** apply-ir.mjs requires `app.id` to equal the .env app; validation-gate diffs flag an `app` name change.
- **Status:** proposed

## Stage 2 — workflow (`/author-plan` wave 2, agent **kf-workflow-designer**, 2026-09-25)

Source of truth: `slices/workflow.json`, merged into `forms[].workflow` (5 Processes), `PG Dispute.caseflow`
and top-level `workflow_meta`. Every process ends in an explicit `Closed` terminal; no Rejected steps
(native reject/send-back with mandatory comment on every step). Ids `WF-nn`.

### Step field permissions are keyed on SECTIONS — contract for kf-data-architect
- **Ref:** WF-01. Each process header field must sit in exactly one of these sections (exact names): **PG Promotion** Proposal · Principal Agreement · Retail Partner Agreement · Plan · Routing · Funds Decision · Authority Decision · Terms · Acceptance · Execution · Settlement · Review. **PG Plan Change** Change · Routing · Funds Decision · Authority Decision · Apply. **PG Envelope Request** Request · Principal Decision · Activation. **PG Claim** Intake · Validation · Write-off Decision · Settlement. **PG Claim Pack** Pack · Principal Confirmation · Statement of Account · Payment. Every step sets every section explicitly (Editable where the step's actor writes, ReadOnly elsewhere); decision sections are ReadOnly at Start; Plan and Routing are ReadOnly from Funds Approval onward (BR4 header lock).
- **Why:** a section key cascades to its fields, so the matrix survives field churn and the data slice keeps full control of field names; the validator rejects keys that are not a field/section (`STEP_PERM_FIELD_MISSING`) once fields land. Do not give a field the same name as one of these sections (`PERM_KEY_AMBIGUOUS`).
- **Alternatives:** per-field keys (couples this slice to every field rename); rely on defaults (Editable at Start, ReadOnly after — later actors could write nothing).
- **Status:** proposed

### Routing helper fields requested from kf-data-architect
- **Ref:** WF-02. PG Promotion and PG Plan Change: `Authority Required` Number 0/1 (default 0) + `Required Authority Level` Number, both in section **Routing**. PG Claim: `Write-off Amount` Number ≥ 0, never blank, in section **Validation**. PG Dispute: `SLA Due Date` Date and `Escalated` Number 0/1.
- **Why:** conditions compile only against Number fields on the item itself (research/13 Q6). Conditions: `Authority_Required = 1` (Promotion, Plan Change — `=` on a Number code is the safest form) and `Write_off_Amount > 0` (Claim — `>` routes only through `tooling/kf/apply-ir.mjs`'s comparison fix). A blank helper is untested, so the UI always writes 0. Revised 2026-09-25 (verifier I1): each helper is also **Mandatory** at the step that writes it (see "Routing helpers are Mandatory" below).
- **Alternatives:** `Planned_Spend > threshold` in the condition (hard-codes the matrix into metadata; the matrix is amount × mechanic × tier); a `Write-off Required` 0/1 helper with `=` (fallback if `>` misbehaves after apply).
- **Status:** proposed

### Plan Change writes its routing helper at Start
- **Ref:** WF-03. On PG Plan Change the Routing section is Editable at Change Request because Funds Approval follows directly; on PG Promotion it is written at Build.
- **Why:** a process field is writable only at steps where it is Editable (ARCH-07); the helper must exist before the step that reads it. Trade-off: the initiator could edit it in the native form; the services layer recomputes it before submit.
- **Status:** proposed

### Dispute SLA (BR10) — due-date field + agent, not native SLA
- **Ref:** WF-04. Services set `SLA Due Date` when the card moves Raised → With Counterparty (today + PG Policy dispute-SLA days); the Deadline Shepherd reminds, and on breach sets `Escalated = 1` and notifies Trade Marketing (KAM) and the Claims Analyst. No native SLA on any step; the BRD states no other time limits (BR12 windows are dataform deadlines handled by the same agent).
- **Why:** native SLA/escalation is builder-only (CAFM) and the engine cannot emit it; the due date must also be readable by the custom UI's SLA clock.
- **Status:** proposed

### Dispute board transitions restricted to the designed graph
- **Ref:** WF-05. Raised → With Counterparty | Resolved (withdrawn); With Counterparty → Responded | Resolved | Written Off; Responded → With Counterparty (another round) | Resolved | Written Off. Resolved and Written Off are terminal: since 2026-09-25 (verifier M2) each carries one explicit transition to the system Reopened status, so the compiled board lets them move only to Reopened instead of anywhere. Written Off requires the write-off to be approved on the PG Claim (BR8) — enforced in the UI, since board transitions carry no role or guard.
- **Why:** keeps the SLA story honest (a card cannot skip "With Counterparty" back to "Raised") while letting a dispute go several rounds (Act 3).
- **Alternatives:** free movement (board default).
- **Status:** proposed

### Same-actor adjacent steps kept on purpose
- **Ref:** WF-06. Claim Intake → Validation (both Claims Analyst): Intake is the agent-created StartEvent that issues the CLM number; Validation is the human's work. Stock Readiness → Execution (both Trade Marketing): separated by the execution-window wait and they drive the lifecycle spine.
- **Status:** proposed

## Stage 2 — data (`/author-plan` wave 2, agent **kf-data-architect**, 2026-09-25)

Slice source of truth: `runs/current/slices/data.json`, generated by `tooling/kf/gen-data-slice.py` and merged into `app-spec.json` (forms[].fields + lists[] only) by `tooling/kf/merge-data-slice.py` (mtime-guarded). 37 forms, 688 fields, 55 "PG …" lists, 15 formulas, 67 references each with an explicit lookup. Validate 0/0; verify 0 errors (NO_PAGES expected, ARCH-21); offline build compiles every formula to a real node tree and no QueryDefinition sets AutoFill.

### Display numbers — SequenceNumber plus a writable "<X> Reference" Text
- **Ref:** DATA-01. PG Promotion (`PRM-`), PG Claim (`CLM-`), PG Claim Pack (`CPK-`), PG Settlement (`CN-`), PG Support Envelope (`ENV-`) each carry a server-assigned SequenceNumber and a Text `Promotion Reference` / `Claim Reference` / `Pack Reference` / `Credit Note Reference` / `Envelope Reference`. The UI shows the Reference when set, else the SequenceNumber ("Draft" before first submit on processes). PG Envelope Request (`ENR-`) and PG Plan Change (`CHG-`) have the SequenceNumber only.
- **Why:** STORYLINE/BR5 numbers such as PRM-2026-0142 must seed exactly, and a SequenceNumber is server-assigned and never writable (LESSONS §16, probe Q3). Retailer-issued numbers (DN-PG-2291) live in `Retailer Document Number` on PG Claim Document and PG Claim.
- **Alternatives:** SequenceNumber only (story numbers cannot be reproduced); Text only (loses the native counter the probes verified).
- **Status:** proposed

### References — lookup = target title only, AutoFill off, reference by form name
- **Ref:** DATA-02. Every Reference has `lookup[0]` = the target's first Text field (its title, e.g. `Promotion Title`), plus a second id-verified Text column where the UI needs it (`Promotion Reference`, `SKU Code`, `Store Code`, `Envelope Reference`, `Claim Reference`, `Pack Reference`, `Credit Note Reference`). No AutoFill anywhere; copies the UI needs (e.g. `Principal Name` on PG Envelope Request) are plain fields written by services. `ref` holds the target form name, because forms in this spec have no `id` and the engine keys by `id || name`.
- **Why:** CAFM: AutoFill onto fields hidden at a step silently corrupts API creates; a missing lookup lets the engine default to the target's first field.
- **Status:** proposed

### Formulas — dataform-only, flat, Number, + − ×
- **Ref:** DATA-03. 15 formulas: envelope and allocation `Committed Amount` / `Available Amount`, trade budget `Unallocated Amount`, line `Quantity Variance` / `Spend Variance`, readiness `Receipt Variance` (the "short by 24 cases" is −24), claim line and match `Amount Variance`, ERP invoice `Gross` / `Discount` / `Net Amount`, scorecard `Spend Variance` / `Net Incremental Volume`. `Available Amount` is written flat (`Cap − Approved − Pending`), not chained on `Committed Amount`, so nothing is deeper than one formula.
- **Not formulas, on purpose:** process header math (`Spend Delta`, `Envelope Utilisation After Plan Pct`, Promotion positions), percentages needing division (`Completion Pct`, `Evidence Coverage Pct`; division is unverified on this tenant), mechanic-dependent `Planned Spend` / `Expected Amount` (BR13 rules live in domain/) and uplift decomposition (F10). The services layer computes and writes these as plain Numbers (ARCH-06).
- **Why:** kf-engine-gaps: only `+ − *`, `=`, IF and 2-arg AND/OR are proven at runtime, depth ≤ 3; formula fields are read-only, so seed data writes the inputs.
- **Status:** proposed

### Routing helpers, sections and step-scoped caches on processes
- **Ref:** DATA-04. Process header fields sit in exactly the WF-01 sections (Promotion: Proposal … Review; Plan Change: Change/Routing/Funds Decision/Authority Decision/Apply; Envelope Request: Request/Principal Decision/Activation; Claim: Intake/Validation/Write-off Decision/Settlement; Claim Pack: Pack/Principal Confirmation/Statement of Account/Payment). `Authority Required` and `Required Authority Level` (Number) are in Routing; `Write-off Amount` (Number) is in Validation; PG Dispute has `SLA Due Date` (Date) and `Escalated` (Number 0/1). Fields are required only in the start section, so no required-but-read-only field can block a later submit.
- **Risk:** the Promotion Execution/Settlement/Review caches (`Stores Verified`, `Evidence Coverage Pct`, `Claimed Amount` …) are writable only while their section is Editable. They are display caches: the source of truth is always the line dataforms (PG Evidence, PG Claim Line, PG Scorecard), and the UI should compute from those whenever a cache is stale.
- **Status:** proposed

### Booleans for flags, Number codes for anything a condition or formula reads
- **Ref:** DATA-05. Yes/no attributes (`Is Active`, `Window Locked`, `Duplicate Flag`, `Is Simulated`, `Undone`, `Is Current`) are Boolean; anything a step condition or formula reads is a Number (`Authority Required`, `Escalated`, `Required Authority Level`). Three-state checks (the evidence chips and triple match) use the `PG Check Result` list (Pass/Fail/Partial/Not Checked).
- **Why:** Q6: conditions route reliably only on Number `=`; a bare Boolean works as an IF condition (CAFM), but Boolean REST writes have not been probed on this tenant.
- **Status:** proposed

### PG Dispute title — an authored, required "Dispute Title" as the first field (revised)
- **Ref:** DATA-06 (revised 2026-09-25 for verifier C1). The apply path is applyIR through `tooling/kf/apply-v1.mjs`. applyIR REPLACES the case `Model::Field`, so the starter `Summary`, `Description` and `Attachment` fields are orphaned (research/13 Q7). The card title is therefore an authored required Text field, `Dispute Title`, placed first on PG Dispute. It is never named "Summary", which would collide with the orphaned starter field. Nothing references PG Dispute, so no lookup elsewhere changes.
- **Superseded:** the original DATA-06 said the starter `Summary`, kept by the q7-board append pattern, was the card title.
- **Status:** accepted by controller

### Security — step actors Editable (co-initiators), readers ReadOnly on processes
- **Ref:** SEC-01. Every process step actor gets Editable (Member + InitiateItems); pure readers (Executive everywhere, Field Merchandiser on PG Promotion) get ReadOnly, which the engine lowers to Member ["View"]. Designated initiators: Trade Marketing (Promotion, Plan Change), Commercial Finance (Envelope Request), Claims Analyst (Claim, Claim Pack). Ten co-initiator grants result: Principal on Envelope Request, Promotion, Claim Pack; Commercial Finance on Promotion, Plan Change, Claim; Approver on Promotion, Plan Change; Claims Analyst and Retail Partner on Promotion.
- **Why:** step submit needs process membership (research/13 Q3/Q8); the platform has no "act but not raise" grant (master §3.4). Mitigation: the custom UI shows "+ New" only to the initiator, and services reject a StartEvent submit from any other persona.
- **Alternatives:** ReadOnly/View for step actors (unproven that a View member can submit its step; risk of lockout).
- **Status:** proposed

### Security — external-party isolation is a UI convention, not row-level security
- **Ref:** SEC-02. Principal and Retail Partner grants are flow-level: through the API or report either party can read every row of a granted flow. In permissions[] the "own-party" scope is lowered to engine scope `my`, because the engine only accepts all, my and my-team. The custom UI must filter by the persona's organisation in PG Person, not by who created the row. Every role reads PG Person, externals included, so the whole cast directory is readable.
- **Why:** row-level report scoping has not been learned by the engine, and the Portal is out of POC scope (D7).
- **Alternatives:** Portal (production); native row-level report scoping once its shape is probed.
- **Status:** proposed (OPEN RISK: do not present the POC as tenant-isolated)

### Security — agent writes follow the session's grants; Claim Intake creation runs in Claims Analyst sessions
- **Ref:** SEC-03. A Retail Partner upload writes only PG Claim Document. Claim Intake creates the PG Claim, its lines and the Agent Run when a Claims Analyst session picks up unprocessed documents from the Inbox. The Deadline Shepherd's dispute SLA writes run in Claims Analyst sessions and its readiness lock in Trade Marketing sessions. PG Activity Log and PG AI Output are writable by every role except Executive (ReadOnly). PG Agent Run is writable by Trade Marketing, Commercial Finance, Field Merchandiser and Claims Analyst. PG AI Conversation is writable by all 8 roles. PG AI Settings has no app-role grant (Admin only).
- **Why:** the brief says the Retail Partner never initiates PG Claim, and agents act under the signed-in session (AI-CATALOGUE §2). The demo presenter (Admin with every role) hides these gaps, so the design must hold for single-role users.
- **Alternatives:** give Retail Partner InitiateItems on PG Claim (breaks the separation of duties).
- **Status:** proposed

### Security — hide internal sections on external process steps (proposal to kf-workflow-designer)
- **Ref:** SEC-04. On Principal Agreement, Retail Partner Agreement and Terms Acceptance, set Routing, Funds Decision and Authority Decision to Hidden, and also Review on Retail Partner steps. This is not applied in this wave, because the forms slice belongs to the workflow designer.
- **Status:** proposed

### Integration — automations kept, and why the obvious ones were rejected (kf-integration-analyst)
- **Kept (internal, native-connector showcases, created OFF):**
  1. **PG Claim Document created → IDP "Autofill a process form" → create PG Claim** (`auto-idp-claim-autofill`). Native showcase of F7 ("AI (or Kissflow native extraction if verified)"). Simple-typed fields only (Extracted Total/Period/Line Count/Retailer Document Number/Language/Format) — Reference fields (Promotion, Retail Partner) are out of scope for IDP autofill and stay with the in-page Claim Intake Agent (G1). This is an ALTERNATE input path to G1, not additive — Thomas enables at most one, else a document gets read twice.
  2. **PG Evidence created → Gemini "Analyze image" then self-update PG Evidence** (`auto-gemini-evidence-vision`). Native showcase of F6 ("AI (vision) + rules"). Only writes the AI-sourced fields (Display Check, Price Check, SKUs Visible, AI Confidence/Note/Model/Generated At); Geofence Check and Window Check stay Rules, and Evidence Verdict stays an in-page rules combination of AI + geofence — this integration never sets Evidence Verdict. Also an ALTERNATE path to the in-page shelf-photo check.
- **Flagged, not authored (external channel):** PG Dispute reaching a Closed-category status (Resolved or Written Off, per `caseflow.statuses`) → notify via Email/Teams (`auto-dispute-resolution-notify`). Recorded with `channel:"external"` for the integration layer to wire later; the engine does not build external channels.
- **Rejected outright (traced to domain text, not authored at all):**
  - PG Envelope Request "Activation" step → update PG Support Envelope / PG Envelope Allocation: the workflow's own step note says "(dataform writes)" — kf-workflow-designer already assigned this to the UI/services layer, not the integration layer. Also PG Envelope Request has no reference field to PG Envelope Allocation, so a "Reallocation"-type request has no record locator for that target (would need a new field — data-architect's call, not mine to invent).
  - PG Plan Change "Apply Change" step → update PG Promotion Line rows: same "(dataform writes)" annotation, and the relationship a Plan Change would need to update is one-to-many (a Plan Change can touch several Promotion Line rows) with no single-record locator — not a native-connector shape (master §4.8: no bulk update).
  - PG Claim "Closed" → create PG Settlement: the Settlement record is created earlier, DURING the Settlement step itself, by the Straight-Through Settler agent (G3, in-page, rules-only) — a post-completion create would be redundant/mistimed (the record already exists by the time Claim reaches Closed).
  - PG Promotion "Closed" → create PG Scorecard: the Review step's own note ("Scorecard to PG Scorecard") ties this to the in-page Review screen and the F10 AI verdict feature, which happens before Closed and fills fields no connector could (AI Verdict Narrative, Caveats) — authoring a bare-shell create here would race the UI's own write to the same record with no locator to reconcile them.
  - Scheduler (daily) → Webhook/HTTP to an external agent service: this is explicitly the PRODUCTION path (AI-CATALOGUE: agents run in-page for the POC, in a server with a service identity only later) — no real Kissflow flow trigger to anchor an IR entry against today; noted as future/external only, not modeled.
- **Status:** proposed

### External steps hide internal decision sections — accepted
- **Why:** external parties must not see internal funds/authority reasoning; custom UI already scopes, this makes native Kissflow consistent
- **Status:** accepted by controller

## Phase 4 gate close — controller rulings on `verification.md` and `coherence.md` (2026-09-25)

Implemented in `app-spec.json` and in `slices/data.json` (via `tooling/kf/gen-data-slice.py`), `slices/workflow.json`, `slices/security.json` and `slices/automations.json`. The item-by-item response is in `verification-response.md`.

### Native showcases and the dispute notify move to `integration_notes` (builder only)
- **Ref:** GATE-01 (verifier C2). `automations` is `[]`. The IDP claim autofill, the Gemini evidence vision and the external dispute notify are kept as documentation under the top-level key `integration_notes`, each with `channel: "builder"` and exact `manual_steps` for Thomas: create the IDP and Gemini connections with his own keys in the builder, build each integration INACTIVE, choose the native or the agent path so nothing runs twice, then re-run `node tooling/kf/apply-v1.mjs --audit`.
- **Why:** the engine has no dataform connector and no IDP or Gemini step. An API apply would throw after `POST …/integration` and leave empty integration shells, might mint a system connection, and risks the CAFM grant flip.
- **Also:** `tooling/kf/apply-v1.mjs` strips `automations` again before applyIR and refuses to run if any integration artifact would be built.
- **Status:** accepted by controller

### Routing helpers are Mandatory at the step that writes them
- **Ref:** GATE-02 (verifier I1). `Authority Required` and `Required Authority Level` are Mandatory at PG Promotion "Build" and at PG Plan Change "Change Request"; `Write-off Amount` is Mandatory at PG Claim "Validation". The field-level override wins over the section cascade in `addWorkflow`, and the compiled blobs carry the Mandatory Permission entities (2 / 2 / 1).
- **Default 0:** not added. The engine has no default-value support (`buildForm` emits no DefaultValue), so a `default` key would be a silent no-op. Services and the UI still write 0.
- **Still to prove live:** the post-publish smoke test (submit once with a blank helper and once with 0 or 1) stays a Phase 5 check.
- **Status:** accepted by controller

### Trade Marketing and Claims Analyst may write envelope positions
- **Ref:** GATE-03 (verifier I3). Trade Marketing and Claims Analyst are Editable (Form Member `["Delete"]`) on PG Support Envelope and PG Envelope Allocation, because services write positions from their sessions:
  - Trade Marketing: Pending Commitments at Build submit, Budget Guard State.
  - Claims Analyst: Claimed / Settled Amount when the Straight-Through Settler runs.
- **Trade-off:** the grant is flow-level. Either role can create, edit or delete any envelope or allocation row, and any field of it, over the API. The custom UI and services limit which fields they touch; Commercial Finance stays the only designated creator.
- **Status:** accepted by controller

### PG AI Settings readable by internal roles; no secret stored
- **Ref:** GATE-04 (verifier I7). PG AI Settings is ReadOnly (Form Viewer) for the 6 internal roles: Trade Marketing, Commercial Finance, Approver, Field Merchandiser, Claims Analyst and Executive. Admin writes it. Grants go from 206 to 212.
- **No secret:** no secret, and no Gemini key, is stored there until Thomas answers O2 (design spec §8/§11). The flow holds prompts, model ids and policies only. The `Secret Value` field was removed from the data slice so the key cannot land in a readable flow by habit. If O2 = yes, the key goes to a separate Admin-only flow designed then, never PG AI Settings.
- **Consequence:** `Calls Today` and the self-test fields stay Admin-written. Non-admin sessions cannot increment the counter, so a daily cap for single-role users must be derived from PG AI Output / PG Agent Run rows, which every internal role writes. This is deferred to the services build.
- **Status:** accepted by controller

### PG Envelope Request references the allocation it targets
- **Ref:** GATE-05 (coherence J-CF2/J-CF4, open question 8). PG Envelope Request has a Reference `Envelope Allocation` to PG Envelope Allocation, in the Request section (Editable at Request, ReadOnly afterwards). The lookup display is the allocation's title (`Allocation Title`; the form has no code field). AutoFill is off. The field is optional, because a New Envelope request may create several allocation rows, and those reference the envelope.
- **Status:** accepted by controller

### Gate waiver: page-derived findings and the automations floor
- **Ref:** GATE-06 (verifier I5). `engine gate` stays exit 1 by design in Custom-UI mode (ARCH-21, `pages: []`). Waived:
  - `FORM_NO_UI` (13): mandatory references with no native page.
  - `PERM_INERT` (198): grants reached by no page card.
  - `NO_PAGES`.
  - `AUTOMATIONS_MISSING` (new, a direct consequence of GATE-01). The app's automated behaviour is carried by the UI/agent layer (Deadline Shepherd, Evidence Chaser, Budget Guardian, Straight-Through Settler) and by the three inactive builder integrations in `integration_notes`.
- **The real requirement behind FORM_NO_UI stays:** the 13 flows no app role may create (11 masters, PG ERP Invoice, PG Sell-Out) are seeded as Admin, and "masters seeded and read back" is an exit criterion of the seeding step.
- **Status:** accepted by controller

### Minor one-line IR fixes
- **Ref:** GATE-07. Applied:
  - M1: PG Dispute prefix `PGD`, matching what `createFlow` derives. Notification templates now read `{PGD-n}`.
  - M2: explicit `Resolved → Reopened` and `Written Off → Reopened` transitions, so the terminal statuses no longer move freely.
- **Handled in the runner:** M3 (the guard's board-page error is expected) and M4 (one automatic applyIR re-run).
- **Deferred:** M5–M8 (see `verification-response.md`).
- **Status:** accepted by controller

### Apply path — `tooling/kf/apply-v1.mjs`
- **Ref:** GATE-08 (verifier C3, I2, I6). One runner, dry-run by default. `--apply` runs in this order:
  1. Exact-id pre-flight, plus an account-wide name diff; abort on anything owned by another app.
  2. Roles by normalised name.
  3. Lists and items, read back.
  4. applyIR (reuse app, automations/pages/permissions stripped, list items not re-posted, creator role PUT blocked), then a flow read-back.
  5. Per process, always: fixStepPerms plus the comparison fix, a read-back of Permission entities against Column::Permission back-refs (fail loudly), then publish.
  6. Sequential grants with 423/429 retry, a read-back audit, one regrant pass.
  7. The API user in all 8 roles, verified with the per-role GET.
  8. `runs/current/apply-report.json`.
- **Retry policy:** `tooling/kf/client.mjs` now retries 5xx only for GET; writes retry only on 423/429 (final-review ruling).
- **Status:** accepted by controller

## Seeding dry-run gate — controller rulings on `seed/SEEDING-PLAN.md` (2026-09-25)

The offline seeding pipeline (`tooling/kf/seed/*.mjs`, ff45032) found 4,877 validation errors from 5 root causes, 8 `step.scope` warnings and one type mismatch.

**Where the fixes live:**
- `tooling/kf/gen-data-slice.py` → `slices/data.json` → `app-spec.json`. Fields and lists are merged with the `merge-data-slice.py` logic; `architecture.er_map`, the `domain` wording and the flow descriptions are edited to match.
- The seed side is in `tooling/kf/seed/mapping.mjs` and `build-payloads.mjs`.

**Scope of change:** every change is additive or relaxes a constraint. No step permission, section, workflow or grant changed, so the C3 back-ref fix and the grants plan are untouched. The offline dry-run shows the same 37 flows, 212 grants and Permission entities per process; only the list items grow, from 259 to 263.

### PG Sell-Out is per retail partner; Store optional
- **Ref:** GATE-09 (seeding gap 1, 3,744 errors).
- **Change:** a new required Reference `Retail Partner` → PG Retail Partner, placed before `Store`. Its lookup is `Retail Partner Name`, with AutoFill off per DATA-02. `Store` becomes optional, so store-level sell-out stays possible. ARCH-24 is revised. `er_map` gains PG Sell-Out → PG Retail Partner (N:1, required) and marks Store optional.
- **Why:** the seed, and the UI's matching and uplift engines, use weekly sell-out per SKU × retail partner. Store-level seed rows would change every engine number (D18).
- **Status:** accepted by controller

### PG ERP Invoice: Store optional
- **Ref:** GATE-10 (gap 2, 936 errors).
- **Change:** `Store` is optional. `Retail Partner` was already required and stays that way. The principal is derived through SKU → Brand → Principal; no field was added.
- **Why:** the simulated invoices run distributor → retail partner, per principal, not per store.
- **Status:** accepted by controller

### PG Promotion Line: SKU optional
- **Ref:** GATE-11 (gap 3, 188 errors).
- **Change:** `SKU` is optional; `Mechanic` stays the required discriminator. The `er_map` entry and the ent-promotion-line wording are updated.
- **Why:** store-level lines (display, listing, flyer, sampling, loyalty) have no SKU by design.
- **Status:** accepted by controller

### PG Claim Calc Rule holds all 8 claim formulas
- **Ref:** GATE-12 (gap 4, 8 errors).
- **Change:** four items are added: `Units above Threshold x Rate`, `Fixed Fee`, `Sessions x Cost` and `Spend x Co-op Rate`. The four original items are unchanged. PG Mechanic's description now lists the 8 mechanics.
- **Order:** the items follow `ClaimFormula` in `app/src/domain/types/master.ts` (main checkout, read only): `units_x_unit_rate`, `free_units_x_unit_cost`, `units_above_threshold_x_rate`, `fee_x_store_weeks`, `fee_x_sku_stores`, `fixed_fee`, `sessions_x_cost`, `spend_x_coop_rate`.
- **Seed map:** code → item is `mapping.mjs` `V.calcRule`.
- **Status:** accepted by controller

### PG Envelope Request keeps a required Support Envelope; a new envelope is the Requested envelope row
- **Ref:** GATE-13 (gap 5, 1 error; controller ruling 5).
- **Ruling:** make the reference optional, unless the IR already has a separate "new envelope" or "requested allocation" concept.
- **Finding:** the IR has one. ARCH-08 and the ent-support-envelope lifecycle (`Requested → Approved by Principal → Active`) say Commercial Finance creates the PG Support Envelope row at status Requested, then raises the request against it, and Activation flips the row.
- **Change:** that concept is used, so the reference stays required and no IR field changed. The `er_map` note records this. The "requested allocation" concept (PG Envelope Allocation rows at Proposed, the GATE-05 reference) was not needed.
- **Seed:** `mapping.mjs` `requestedEnvelopes` derives the Requested envelope row for ER-2026-017, the one pending New Envelope request with no envelope:
  - id `env-er-2026-017`, the id the UI's `decideRequest` gives the envelope on approval;
  - cap = the requested AED 2,600,000;
  - the request's principal, period and categories, and the FY27 trade budget;
  - commitments 0;
  - `Approval Request Number` = ER-2026-017.

  PG Support Envelope goes from 6 rows to 7.
- **Why not optional:** it keeps BR1 coverage and own-party scoping on the envelope's Principal reference. It also avoids the write-back into the request after its start step, which ARCH-08 rejected.
- **Divergence to settle:** the UI creates the envelope only when the principal approves (`app/src/services/demo/writes-plan.ts` `decideRequest`; `EnvelopeRequest.envelopeId` means "created once approved").
  - The Kissflow services must flip the Requested row at Activation instead.
  - Every envelope list and total must filter on status.
  - Reverting to optional takes one line in `gen-data-slice.py`, plus dropping `requestedEnvelopes`.
- **Status:** accepted by controller (the conditional branch of ruling 5)

### PG Promotion Committed Slots is Text
- **Ref:** GATE-14 (the seeding type mismatch).
- **Change:** `Committed Slots` (section Acceptance) goes from Number to Text. This is the only type change.
- **Why:** the partner's commitment is free text ("End-cap in 6 stores"), like `Requested Slots` and `Agreed Slots`, and the UI stores `TradeTerms.slotsCommitted` as a string.
- **Seed:** the value is now written at Terms Acceptance for the 12 accepted promotions.
- **Reviewed, not changed:** PG Store Visit `Planned Date` stays a Date. The seed's `scheduledFor` has a time, but the UI only ever uses the calendar day (`evidenceChaser`, `summary.visitsToday`, and the `on` filter in `reads`).
- **Status:** accepted by controller

### Step-scope warnings: no step permission widened; the related record holds the value
- **Ref:** GATE-15 (8 `step.scope` warnings).
- **Change:** no step permission changed. Each of the 8 fields stays blank on its process item, because its section is Editable only at a later step than the one where the seeded item stops, and a related record already stores the value. The item gets the field at its own step later (UI / services), per `architecture.derived_values.step_scope_rule`.
- **Check:** `build-payloads.mjs` confirms that the holder row in the payload set carries the same value (`mapping.mjs` `STEP_SCOPE_ACCEPTED`), then logs the drop as info `step.scope.accepted`. An unlisted drop, or one whose holder check fails, stays a warning.
- **The 8 fields:**
  - PRM-2026-0142 (stops at Claim and Settlement): Actual Volume, Baselined Uplift Pct and Trade ROI are on PG Scorecard SC-PRM-2026-0142 (draft). Next-Cycle Draft Id is on PG Promotion PRM-2027-0007 as `Source Promotion Id`.
  - PRM-2026-0156 (sent back, stops at Build): Funds Decision Note is on PG Activity Log ACT-0087 as `Reason` (promotion.funds_sent_back). The send-back is not replayed, because no REST send-back route is verified.
  - DN-PG-2291 (stops at Validation): Settled Amount (277,400) is on PG Settlement STL-2026-0318. Recovered Amount and Written Off Amount (both 0) are on its 5 PG Claim Line rows.
- **Status:** accepted by controller

## Phase 5 gap check — what the UI persists vs the live IR (2026-09-25)

**Scope:** since the IR at 0ee671f, the UI's domain and services (main checkout, `phase-2-ui`, read only) gained `Promotion.hold`, a chosen agreement day, `StoreVisit.updates` and `.nudges`, trade-terms generate and send, policy edits, and a simulated ERP stock table outside the World (commits 7f374f0, d7c5857, 31ba62b, 321b898, 97a932c). Phase 6 hydrates a whole `World` from Kissflow (`docs/superpowers/plans/2026-09-25-phase-6-scope.md`), so every World collection was compared with its flow, field by field, including the gaps the seeding dry-run had only listed (`validation.json → seedFieldsNotWritten`).

**Rule applied:** add a field when a screen, engine or agent reads the value and nothing persisted can give it back. Otherwise it is UI-only for the POC, with the reason recorded. List-valued sub-records on dataforms go to one `… JSON` Textarea, which is the IR's existing pattern (`Inputs JSON`, `Extraction JSON`, `Output JSON`); the scalar fields keep the latest value for native views.

**Change:** only additive. 34 new optional fields on 14 flows, one new list (`PG AI State`) and one new item (`PG Issue Type` + "Missing SKUs"). Every new field is appended after its section's live fields, so no layout row moves. On processes the fields sit in sections that already exist, so no step permission, section, workflow, grant or role changed. Applied with `tooling/kf/apply-delta.mjs` (below). The seed seeds every new field that has seed data (`mapping.mjs`); validation is still PASS with 0 errors and 0 warnings.

### PG Promotion: the Budget Guardian's hold
- **Ref:** GATE-16.
- **Change:** four fields in section Plan: `On Hold` (Boolean), `Held By` (Text: a person's or an agent's name), `Held At` (DateTime), `Hold Reason` (Textarea).
- **Why Plan:** the UI holds only a plan in progress (draft or sent back), and Plan is Editable at exactly Proposal and Build. A release clears `On Hold`. The hold and release are also PG Activity Log rows (`promotion.held` / `promotion.hold_released`) and a Budget Guardian PG Agent Run with its `release_hold` undo.
- **Seed:** none held.
- **Status:** applied

### PG Promotion: scope and requested spend
- **Ref:** GATE-17.
- **Change:** `Store Codes` (Textarea, section Plan): the scope as comma-separated Store Codes. `openReadiness` opens one readiness row per scoped store and the builder edits the scope. Also `Requested Spend` (Number, section Routing): the amount first submitted to funds, read by Funds control, Promotion 360, the trade workspace and the funds-risk engine. It is written at the Build submit.
- **Status:** applied

### Display number and brands on envelope requests and envelopes
- **Ref:** GATE-18.
- **Change:**
  - PG Envelope Request, section Request (Editable at the Request StartEvent): `Request Reference` (Text; the "<X> Reference" convention was missing here) and `Brand Codes` (Text). `decideRequest` copies the brands onto the envelope.
  - PG Support Envelope: `Brand Codes` (Text). `checkEnvelope` refuses a promotion whose brand the envelope does not cover.
- **Seed:** the request's business key is now `Request_Reference` (ER-2026-017), not its title.
- **Status:** applied

### PG Store Visit: field updates, nudges, planned time, checklist
- **Ref:** GATE-19.
- **Change:**
  - `Scheduled For` (DateTime). `scheduleVisit` plans a time of day; `Planned Date` keeps the day.
  - `Checklist JSON` (Textarea): a visit can carry its own checklist.
  - `Issue Owner` (Text).
  - `Updates JSON` and `Nudges JSON` (Textarea): the ordered `updates[]` and `nudges[]`.
- **Existing fields carry the latest one:** `Issue Type` / `Issue Status` / `Fix By` / `Issue Owner` for the latest exception, and `Nudge Count` / `Last Nudged At` for the nudges.
- **List:** PG Issue Type gains "Missing SKUs" for the UI's third exception check (`skus`). "Missing Display" and "Price Tag" map the other two.
- **Seed:** the seed has no updates or nudges; the services add them. This also revises GATE-14's "Planned Date stays a Date": it does, and the planned instant is now kept beside it.
- **Status:** applied

### Trade terms, the agreement day, and readiness times
- **Ref:** GATE-20.
- **Change:**
  - PG Promotion `Terms Generated At` (DateTime, section Terms, written at Publish Terms).
  - PG Store Readiness `Stock Checked At` (DateTime; when the simulated ERP stock was read) and `Received At` (DateTime).
- **Derived, not stored:** the terms status. Draft is Publish Terms with `Terms Generated At` set; sent is `Terms Published On`; accepted is `Terms Accepted On`. "declined" is never written by the services.
- **Already covered:** the agreement day the builder now chooses. `Principal Agreed On` and `Retail Partner Agreed On` are Dates, and the UI records a day (`dubaiDayStart`), so no change.
- **Status:** applied

### Plan lines, claim lines, settlements, disputes, the next-cycle decision
- **Ref:** GATE-21.
- **Change:**
  - PG Promotion Line: `Unit Rate` (every mechanic, including loyalty co-op, which had no rate field) and `Target Quantity` (the bounce predictor, and readiness' planned cases).
  - PG Claim Line: `Retailer Line Reference` (the duplicate rule), `Promotion Line Refs` and `Store Codes` (every plan line and store a line claims; the single references stay for one-to-one lines), `Period From` and `Period To`.
  - PG Settlement: `Allocations JSON` (per-line settled amounts, which every "settled" figure is summed from).
  - PG Dispute: `Store Codes` and `Thread JSON` (the full message thread).
- **No new field:** the Next-Cycle Planner's stored decision (scorecard, time, run, proposed mix) goes into the existing `Output JSON` of its rationale PG AI Output row.
- **Status:** applied (board fields appended to the PG Dispute model only; the caseflow and its statuses were not touched)

### AI honesty and the agent log
- **Ref:** GATE-22.
- **Change:**
  - PG AI Output `AI State` (Select, new list PG AI State: Ready / Preview / Stale / Unavailable), so a preview or stale text never reads as live. `Is Current` stays.
  - PG Evidence `Check Source` (Select, PG AI Tag: AI or Rules; blank while pending). Act 9's simulated photos are a rules check (01b3509) and must not show as AI. Also `Illustration JSON`: the illustrative shelf spec, never a real photo.
  - PG Agent Run `Tokens Total` (the UI keeps one total) and `Records Touched JSON` (every record a run touched; the screens find runs by record).
- **Status:** applied

### Master labels
- **Ref:** GATE-23.
- **Change:** PG Retail Partner `Retail Group` and PG Mechanic `Short Name`, both read by the screens.
- **Status:** applied

### UI-only for the POC (not persisted in Kissflow), with the reason
- **Ref:** GATE-24.
- **Every World id:** the seeding ledger `seed/live-ledger.json` (business id ↔ Kissflow item id) is Phase 6's id map. The `… Reference` fields and titles carry the ids too.
- **Derived from other flows:**
  - `Promotion.mechanicIds` comes from its lines.
  - `ClaimLine.promotionId` comes via the claim.
  - `ClaimLine.mechanicId`: `Claimed Mechanic` holds the unique mechanic name.
  - `Dispute.partnerId` / `principalId` come via the claim or pack.
  - `Dispute.letterId`, `ClaimPack.narrativeId` and `Scorecard.verdictId` are the PG AI Output rows with that `Record Id`.
  - `ClaimPack.draftedBy` / `draftedAt` are the Principal Reporter's PG Agent Run.
  - `MatchResult.agentDecision`: straight-through is Claim Line `Decided By` = Agent; escalated is the Exception Queue Worker's escalated run.
  - `Scorecard.status`: final ⇔ `Reviewed On` is set.
  - `TradeTerms.id` / `partnerId` / `status` (GATE-20).
- **History the PG Activity Log already holds (actor, action, instant, note):**
  - `Promotion.approvals` (approver and decision code; the item keeps notes and dates), `submittedAt`, `createdAt`, `revision`;
  - EnvelopeRequest `requestedById` / `decidedById` / `submittedAt`;
  - ClaimPack `submittedAt` / `confirmedById`; Scorecard `finalisedById`; PaymentConfirmation `recordedById`.
- **Not read by any screen:** `SeasonalWindow.kind`, `SupportEnvelope.approvedById`, `Scorecard.createdAt`, `CreditNote.issuedAt` / `status` / `language` / `format`, `MatchResult.erpInvoiceIds` / `evidenceIds` (runtime inputs; `matchClaimLine()` recomputes from the world).
- **Files, not data:** `PaymentConfirmation.proofDocumentName`. `Payment Proof` is an Attachment and a name is not a file.
- **Already covered, no change:**
  - Policy edits: `updatePolicy` writes `Numeric Value` and `Is Enabled` on the agent's PG Policy rows, and the Guardian's warn and hold shares also go on the `policy.envelopeWarnPct` / `envelopeHoldPct` rows, in the same write (`Last Changed At` exists).
  - The chosen agreement day (GATE-20).
  - `recordVisit`'s past `visitedAt` (`Visited At`).
- **Status:** decided (controller may overrule any line)

### Simulated ERP stock stays outside Kissflow in Phase 5
- **Ref:** GATE-25.
- **Finding:** `app/src/seed/execution.ts` `simulatedErpStock` (14 store × brand figures plus a per-tier default) is not a World collection, because the ERP is outside Kissflow. Accepting terms reads it once per store. The reading is persisted: PG Store Readiness `ERP Stock Quantity` plus the new `Stock Checked At`.
- **Not done:** persisting the table itself. It needs a new dataform (for example "PG ERP Stock", `Is Simulated`) and grants for the roles that accept terms. That is outside this session's authorisation (additive field and list changes only; no grant changes).
- **Ruling (controller, 2026-09-25; main DECISIONS D22):** ERP stock stays UI-side and simulated, labelled simulated. No flow is added. Phase 6 keeps `simulatedErpStock()` and drops the carry "read it from the ERP dataform".
- **Status:** ruled

### Apply path for additive changes: `tooling/kf/apply-delta.mjs`
- **Why not `apply-v1.mjs --apply`:** a full re-apply would re-POST 55 list item sets, re-publish every process, re-run the Dispute caseflow swap and re-POST 212 grants. That is hundreds of writes under the tenant's Cloudflare limit, and it touches grants.
- **What the runner does:** it rebuilds the live IR (git 4d2ee72) and the new IR with the engine, exactly as `applyIR` does.
  - **Gates:** the base must hash to `apply-state.json`'s manifest for all 37 flows, and it did. The diff must be append-only: new entities, and arrays that only gain ids; no removal and no scalar change.
  - **Merge:** it 3-way merges the new entities onto each live draft, which keeps the live C3 back-refs and the comparison fix.
  - **Per changed process:** PUT the draft, fixStepPerms, gate the read-back, publish, read back.
  - **Afterwards:** it updates the manifest hash, so a later `apply-v1.mjs` run skips those flows.
- **Result (2026-09-25 10:43–10:48 UTC, `apply-delta-report.json`):**
  - 2 list operations were written and read back (PG Issue Type 7/7; PG AI State created, 4/4).
  - 14 flows got draft 200 and publish 200, with every new field in the model and resolved.
  - C3: PG Envelope Request 93/93 and PG Promotion 1,184/1,184 Permission entities linked.
  - 88 requests at a 3 s gap, with 0 Cloudflare challenges.
- **Status:** applied

### Live seeding runner and trial
- **Ref:** Phase 5 step 4 (`tooling/kf/seed/seed-live.mjs`; SEEDING-PLAN "Live run").
- **Runner:** dry run by default; `--apply` writes. It works in dependency order: dataform batches of 50, process items created at the StartEvent and walked step by step as the API user, board cards moved. A ledger saved after every write makes it resumable, and it adopts rows by key after a crash or a 5xx. Every flow's count is read back, plus a sample of field values. It is paced (`--gap`, Cloudflare stop), writes a report, and never deletes.
- **Trial (2026-09-25):** 130 rows, all read back with 0 field mismatches: 11 master and money dataforms, 1 promotion line, PRM-2026-0153 and ER-2026-004. ER-2026-004 was walked Request → Principal Approval → Activation → Closed. PRM-2026-0153 passed the parallel agreement arms and is **left at Build** (open question 13: the Mandatory routing helpers refuse REST writes).
- **Status:** full run pending (controller); blocker pending a ruling

### REST reject verified; the seeding runner rejects reject targets
- **Ref:** GATE-26 (seeding open issue 2; probe `tooling/kf/probe/q11-reject.mjs`, evidence `probe/evidence/q11-reject.json`).
- **Finding:** `POST /process/2/{acc}/{process}/{item}/{activityInstance}/reject?_application_id={app}` with body `{"Comment": "…"}` answered `200 {"Success":"Rejected successfully"}`. The item's `_status` became `Rejected` and it moved to the myitems `rejected` view. This was done as the API user, a member of the step role, at a later UserTask ("Finance Review GT").
- **The test item:** `[TEST] Q11 reject probe` (ZZ Probe Promotion, `PkEFtw2X7yGN`). It was created in the probe sandbox so that no [TEST] row lands in a PG flow, and it is left in place, rejected.
- **Change:** `seed-live.mjs` now writes a reject target's step fields, then rejects with the step's decision note as the comment. The only reject target in the seed is PRM-2026-0168 at Funds Approval. The read-back counts a reject target as reached when `_status` is Rejected.
- **Status:** verified live; wired

### D22 (step-Mandatory routing helpers → Editable): approved, not yet applied
- **Ref:** main DECISIONS D22 (controller ruling on open question 13).
- **Scope:** 5 Permission entities: PG Promotion Build (Authority Required, Required Authority Level), PG Plan Change Change Request (the same two) and PG Claim Validation (Write-off Amount). The IR and `slices/workflow.json` change from Mandatory to Editable, then the change goes live, with a C3 re-link, publish and audit.
- **Status:** **not applied in this session.** The session's permission system refused the step-permission change, both the IR edit and the live apply, so nothing was changed. The IR and the live app still say Mandatory and still match each other. The full seeding run was refused by the permission system in the same way and has not started. Both wait for Thomas.

### GATE-26 — D22 applied live (2026-09-25)
- The 5 step-Mandatory routing helpers are now **Editable**, because Kissflow refuses REST writes to step-Mandatory fields (400 PermissionDeniedToUpdate):
  - PG Promotion · Build: Authority Required, Required Authority Level
  - PG Plan Change · Change Request: Authority Required, Required Authority Level
  - PG Claim · Validation: Write-off Amount
- Applied with `app/scripts/kf-d22.mjs --apply` (main checkout): published 200, and read back as Editable. The IR and the workflow slice are aligned (`mandatory_at` → `written_at` plus a permission note). This reverses I1; see DECISIONS D22.
