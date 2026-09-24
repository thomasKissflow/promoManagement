# Coherence critique — Promotion Governance POC (Stage 2 backend plan)

**Scope note:** this is a Custom-UI app. `app-spec.json#pages = []` is *intentional* — the real
experience is the React UI in `product/EXPERIENCE.md`, not native Kissflow pages. All findings below
judge coherence against that document and `product/STORYLINE.md`, not against native page cards.

**Method:** ran `node engine/cli.mjs gate runs/current/app-spec.json` first (structural pass), then
read `domain.journeys` (25), `architecture.journey_flow_map`, `workflow.processes` (steps/branches/
conditions), `security.data_scope` / `external_party_isolation`, `automations.json`, and the field
lists of every flow named in the storyline's seed numbers, cross-checked against `EXPERIENCE.md`,
`STORYLINE.md`, `AI-CATALOGUE.md`, `decisions.md` and `open-questions.md`.

## Verdict: **GATE OPEN WITH FIXES**

Every one of the 25 journeys resolves end-to-end to real flows/steps/fields with zero orphan flows;
the storyline's 9 Acts and its exact seed numbers are all seedable on this backend. Nothing here
blocks proceeding to the experience/prototype stage. Two real issues need an owner's attention before
final acceptance (an accepted-but-under-flagged security risk, and a documented-but-still-open data
cross-reference); neither requires re-opening this backend slice's shape.

---

## 1. Deterministic gate result

`13 errors, 195 warnings` — but 205 of the 208 findings are `FORM_NO_UI` (13) and `PERM_INERT` (192),
both purely a function of `pages=[]`. Since native pages are deliberately absent, these are **not**
real coherence defects at this stage; they will re-evaluate once `kf-experience-designer` lowers
`EXPERIENCE.md` into `pages[]`/`experience-spec.json`. Re-run the gate after that lowering — do not
carry this list forward as-is.

Genuinely non-page findings:
- **`[AUTO_SELF]`** on `auto-gemini-evidence-vision` and `auto-dispute-resolution-notify` — each
  automation's source flow equals its target flow (PG Evidence→PG Evidence, PG Dispute→PG Dispute).
  Both are documented same-record updates (vision result written back onto the photo that triggered
  it; a Resolved/Written-Off dispute notifying on its own record) and the trigger event (`created` /
  a terminal status) cannot re-fire itself, so this reads as a false-positive of the gate's self-stitch
  heuristic rather than an infinite-loop risk — **but it has not been confirmed live against the
  Kissflow automation designer**, which may reject same-flow source/target outright regardless of
  intent. **Severity: low. Where:** `automations.json` (`auto-gemini-evidence-vision`,
  `auto-dispute-resolution-notify`). **Fix/owner:** kf-integration-analyst to verify same-flow
  automations are buildable in the target Kissflow tenant before build; if not, move the vision call to
  an in-page fetch (already the documented fallback) and the dispute notify to the external channel
  it's already flagged as (`channel: "external"`).

## 2. Outcome-level completeness matrix (25/25 journeys)

| # | Journey | Persona | Verdict | Note |
|---|---|---|---|---|
| J-TM1 | Propose a promotion | Trade Marketing | ✓ | Native `Parallel` branches (Principal Arm / Retail Partner Arm) auto-join into Build — matches "all three parties confirm" exactly |
| J-TM2 | Build the promotion plan | Trade Marketing | ✓ | `Build` step + `PG Plan Change` variant; Forecast/Funds-Risk fields present on PG Promotion |
| J-TM3 | Publish terms, get RP commitment | Trade Marketing | ✓ | `Publish Terms`→`Terms Acceptance`, Terms Text EN/AR fields present |
| J-TM4 | Check stock readiness | Trade Marketing | ✓ | `Stock Readiness` step + `PG Store Readiness` dataform (Shortfall Quantity, Window Locked) |
| J-TM5 | Watch live execution | Trade Marketing | ✓ | `Execution` step reads Store Visit/Evidence; Evidence Chaser agent wired |
| J-TM6 | Review + next-cycle draft | Trade Marketing | ✓ | `Review`→`Closed`; PG Promotion carries Baselined Uplift Pct, Trade ROI, Next-Cycle Draft Id |
| J-CF1 | Plan/fund annual budget | Commercial Finance | ✓ | `PG Envelope Request` Request→Principal Approval→Activation→Closed |
| J-CF2 | Request/secure budget approval | Commercial Finance | **partial** | Writes `PG Envelope Allocation` but `PG Envelope Request` has no Reference field to a specific Allocation row (only to the parent Support Envelope) — which allocation a request produced is not natively traceable. Already logged as open-questions.md #8 ("not blocking: UI/services owns it today"); still true, still worth closing before this becomes a native connector |
| J-CF3 | Approve funds step | Commercial Finance | ✓ | `Funds Approval` step + Plan Change variant; Funds Risk Score field present |
| J-CF4 | Monitor committed vs available | Commercial Finance | **partial** | Same allocation-linkage gap as J-CF2, plus: the "live" committed/available bar (Act 6/7) depends on a **services layer writing plain Number fields** (`architecture.derived_values`) that is out of scope for this backend stage — the formula fields (`Committed Amount = Approved + Pending Commitments`) and the seed values are real and correct, but nothing in this stage yet re-computes them when a Promotion's ask changes. Not a defect of this slice (explicitly deferred), but a dependency the next stage must actually build, not assume |
| J-AP1 | Authority-level approval | Approver | ✓ | Conditional `Authority Approval` (`Authority_Required = 1`, safe `=` comparison per platform lesson) on both PG Promotion and PG Plan Change |
| J-FM1 | Store visit + evidence capture | Field Merchandiser | ✓ | PG Store Visit (Select-driven status, Voice Transcript) + PG Evidence (Display/Price/SKUs checks, geofence) |
| J-FM2 | Respond to Evidence Chaser nudges | Field Merchandiser | ✓ | Nudge Count / Last Nudged At on PG Store Visit; escalation path to Trade Marketing documented |
| J-CA1 | Validate a claim | Claims Analyst | ✓ | Claim Document→Claim (Intake/Validation/Write-off conditional `Write_off_Amount > 0`)→Dispute; Match Result present |
| J-CA2 | Build/submit upstream claim pack | Claims Analyst | ✓ | PG Claim Pack full lifecycle incl. Statement/Payment fields |
| J-CA3 | Settle a claim | Claims Analyst | ✓ | PG Settlement has Credit Note EN/AR, E-Invoice JSON, ERP Posting fields, Idempotency Key (matches G3's stated safety rule) |
| J-CA4 | Resolve a dispute within SLA | Claims Analyst | ✓ | PG Dispute (Case) has SLA Due Date + Escalated fields; SLA honestly flagged as non-native (Deadline Shepherd-mediated) |
| J-EX1 | Monitor governance cockpit | Executive | ✓ | Read-only across all flows (`data_scope: all`); no workflow path needed, matches EXPERIENCE.md Cockpit |
| J-PR1 | Agree/approve support envelope | Principal | ✓ | `Principal Approval` step on PG Envelope Request |
| J-PR2 | Agree promotion objective (3-party) | Principal | ✓ | `Principal Agreement` parallel-branch step |
| J-PR3 | Receive/confirm claim pack | Principal | ✓ | `Principal Confirmation`→`Payment Confirmation` steps |
| J-RP1 | Accept terms, commit slots | Retail Partner | ✓ | `Retail Partner Agreement` branch + `Terms Acceptance` step |
| J-RP2 | Confirm readiness quantities | Retail Partner | ✓ | PG Store Readiness (Confirmed/Received Quantity, Window Locked) — RP scope is `own-party`, correctly excludes PG Store Visit |
| J-RP3 | Raise claim, get settled | Retail Partner | ✓ | PG Claim Document (uploaded) + Dispute response path |
| J-AD1 | Set up masters/governance | Admin | ✓ | All 12 master/settings forms exist and are Admin-writable; matches EXPERIENCE.md §4.9 |

**25/25 resolve; 2 marked partial share one root cause (envelope-allocation traceability) that is
already tracked, not new, and explicitly UI/services-owned for the POC.**

## 3. Storyline walkability (Acts 1–9)

All nine Acts are performable by the named role on this backend:

| Act | Can it run here? | Evidence |
|---|---|---|
| 1 Executive cockpit | ✓ | Agent Run/AI Output/AI Conversation forms exist for the activity strip + copilot; all read-scoped `all` for Executive |
| 2 Claim intake/evidence gate/dispute | ✓ | Claim Document→Claim→Match Result→Dispute chain complete; `auto-idp-claim-autofill` + Gemini vision automations wired |
| 3 Retail partner responds w/ evidence | ✓ | Dispute `With Counterparty`→`Responded`; RP `own-party` scope lets Faisal see only Palmgate's own dispute |
| 4 Claim pack to principal | ✓ | Claim Pack process + Principal `own-party` scope on Claim Pack/Claim Pack Line |
| 5 Review / next-cycle draft | ✓ | Scorecard form + Promotion Baselined Uplift/Trade ROI/Next-Cycle Draft Id |
| 6 Build with envelope check | ✓ (see J-CF4 caveat) | Forecast + Funds Risk Score + Envelope Utilisation fields present; live re-computation is a later-stage dependency, not missing data |
| 7 Funds then authority approval | ✓ | Two-step conditional routing verified in workflow IR, correct comparison operator chosen per platform lesson |
| 8 Terms acceptance + readiness | ✓ | Terms Text EN/AR + Store Readiness Window Locked/Shortfall fields |
| 9 Field visit evidence | ✓ | Store Visit (Voice Transcript, Nudge Count) + Evidence (geofence, Display/Price/SKUs checks) |

**Exact seed data — all confirmed writable/seedable:**
- `PRM-2026-0142` → `PG Promotion.Promotion Reference` (Text, seedable) sits beside the
  server-assigned `Promotion Number` (SequenceNumber, never writable) — correct pattern per
  decisions.md line 229.
- `DN-PG-2291` → `PG Claim Document.Retailer Document Number` / mirrored on `PG Claim` — present.
- `11/14` evidence → `PG Promotion.Stores Verified` / `Store Count` / `Evidence Coverage Pct` — present.
- Envelope cap 2.4M / committed 1.72M → `PG Support Envelope.Envelope Cap` (plain Number) +
  `Approved Commitments`/`Pending Commitments` (plain Numbers) → `Committed Amount` is a **form
  formula**, not a native cross-flow aggregate (correctly avoids the "aggregates don't return via
  REST" platform trap) — seed `Approved Commitments = 1,720,000` and it will read back correctly.

Dispute board Kanban in EXPERIENCE.md ("Raised → With retailer → Responded → Resolved / Written
off") maps 1:1 onto `PG Dispute`'s 5 case statuses (Raised, With Counterparty, Responded, Resolved,
Written Off) — naming variance only ("With retailer" vs "With Counterparty"), not a defect.

## 4. Cross-reference consistency & orphans

- **Zero orphan flows**: all 37 `forms[]` entries are referenced by at least one journey's
  path/reads/writes in `architecture.journey_flow_map`.
- Role/flow/status references in `journey_flow_map` were spot-checked against the actual
  `workflow.processes` step names for every process (PG Promotion, PG Plan Change, PG Envelope
  Request, PG Claim, PG Claim Pack) and the PG Dispute case statuses — all resolve exactly, including
  the two named conditional branches and the one native `Parallel` (Three-Party Agreement).
- No field orphans were found among the fields spot-checked (Promotion, Claim, Claim Document,
  Support Envelope, Envelope Allocation, Envelope Request, Settlement, Claim Pack, Store Visit, Store
  Readiness, Evidence, Dispute) — every field checked is written or read by a named journey/agent/AI
  feature.

## 5. External-party data exposure (HIGH — already self-flagged, re-elevating)

`security.external_party_isolation` states plainly: **Kissflow grants are flow-level, not row-level.**
A Principal or Retail Partner holding a read grant on e.g. `PG Claim` can list every row through the
API/report layer — Palmgate could read Halden's or any other principal's/retailer's claims, disputes,
settlements. Isolation for the POC is **UI-filter-only** (custom React app filters by `PG Person`
organisation), explicitly marked `OPEN RISK — do not present the POC as tenant-isolated`. This is
consistent with `security.data_scope` declaring `"own-party"` for Principal/Retail Partner on ~10
flows each — that scope is a *convention the UI must enforce*, not a Kissflow-enforced grant.

**Severity: high (accepted-for-POC, not accepted-for-production). Where:** every flow with
`data_scope: "own-party"` for Principal/Retail Partner (Promotion, Claim, Claim Pack, Dispute,
Settlement, Store, Store Readiness, Evidence, Person, Brand, SKU, Envelope*). **Fix/owner:**
kf-security-modeler/kf-architect must carry this forward explicitly into the experience-designer and
acceptance stages (it is already written down, but easy to lose): the custom UI (and any copilot tool
call touching these flows) MUST filter by organisation on every read for these two roles, with no code
path that surfaces an unfiltered list/report/export to an external persona. Recommend a named
acceptance-test: log in as Retail Partner, confirm no principal-side or other-retailer data is
reachable via any UI surface, including global search (⌘K) and the copilot.

## 6. Minor / for the record
- `PG Person` is readable by every role including externals (`pg_person_exposure`), so Faisal/Daniel
  can see the whole fictional cast directory. Accepted explicitly for the POC; same owner/fix as §5.
- The `Next-Cycle Planner`/`Budget Guardian`/`Principal Reporter` "drafts, never submits" convention
  (AI-CATALOGUE §2) is consistent everywhere it's referenced in `journey_flow_map` — no journey lets
  an agent auto-submit a money-moving step. No violation found.

---

### Owners for follow-up
| Item | Owner | Blocking? |
|---|---|---|
| Re-run gate after `pages[]` is populated | kf-experience-designer → re-check by this critic | No (expected at this stage) |
| Confirm same-flow automations buildable, or reroute | kf-integration-analyst | No |
| Add PG Envelope Request → PG Envelope Allocation reference (or document the services-layer match rule explicitly) | kf-data-architect | No |
| Build the envelope live-recompute service before Act 6/7 is demoed | kf-integration-analyst / UI build stage | Yes, before demo rehearsal (not before this gate) |
| Keep external-party isolation as a named, tested acceptance criterion | kf-security-modeler + kf-acceptance | Yes, before go-live framing (not before this gate) |
