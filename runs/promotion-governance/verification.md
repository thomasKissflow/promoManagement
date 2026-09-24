# Verification — Stage 2 plan (v1), Promotion Governance POC

- **Verifier:** kf-verifier (adversarial gate), 2026-09-25
- **Branch / HEAD:** `phase-3-backend` @ `b348387`
- **Input:** `runs/current/app-spec.json` (37 flows: 5 Processes, 1 Board, 31 Dataforms; 688 fields, 55 lists, 67 references, 15 formulas, 206 grants, 3 automations)
- **Scope:** dry-run only. No Kissflow calls, `app-spec.json` not edited.

## Verdict: PASS WITH FIXES (do not apply until C1–C3 are fixed)

The data, workflow and security slices hold up structurally. Every reference, lookup, list, formula, condition, section key and sequence number checks out, both in the IR and in the compiled blobs. Three defects would still fail live and must be fixed before the apply:

- **C1** is one IR edit.
- **C2 and C3** are changes to the apply runner.

The Important items should be fixed before Phase 6 (Custom UI) or waived explicitly.

| Severity | Count |
|---|---|
| Critical | 3 |
| Important | 7 |
| Minor | 8 |

## What was run (evidence)

| Command | Result |
|---|---|
| `node engine/cli.mjs validate` | 0 errors, 2 warnings (`AUTO_SELF` ×2) |
| `node engine/cli.mjs verify` | 0 errors, 3 warnings (`AUTO_SELF` ×2, `NO_PAGES`, expected under ARCH-21) |
| `node engine/cli.mjs gate` | **exit 1**: 13 blockers, all `FORM_NO_UI` (see I5); 195 risks, 192 of them `PERM_INERT` caused by `pages: []` (expected under ARCH-21) |
| `node engine/cli.mjs build --no-pages --out <scratch>/kf-build-out` | 309 artifacts (8 roles, 55 lists, 31 forms, 5 processes, 1 case + caseflow, 206 permissions, 2 integrations), 0 errors, 2 `ORPHAN_ENTITY` (integration connectors) |
| `node engine/slice-ir.mjs --for verify` | produced; the slice omits `automations` and `lists` (see M6) |
| Custom checker over the IR and every compiled blob (scratchpad `check.mjs`) | results below |
| `tooling/kf/patch-comparisons.mjs` `fixComparisonCategory()` run on each compiled blob | 1 node re-homed (PG Claim `>`), 0 Boolean-category comparisons left |

Code paths read to predict live behaviour:

- `tooling/kf/apply-ir.mjs` (`applyInto`, `guardedClient`, `fixStepPerms`)
- `engine/client.mjs`: `applyIR` passes 1, 1b, 2, 2.5, the board page, grants and automations; `createFlow`
- `engine/builders.mjs`: `addWorkflow`, `buildBoard`
- `engine/integrations.mjs`: `CONNECTOR_CATALOG`, `resolveSkeleton`, `buildIntegrationDraft`, `applyIntegrationResolved`

---

## Critical — must fix before apply

### C1. PG Dispute board goes live with no title field
- **Where:**
  - `forms["PG Dispute"]` (27 fields, none a title)
  - DATA-06 ("the board's starter Summary … is the card title")
  - `engine/client.mjs` applyIR PASS 2 graft
- **What fails live:** The Summary field is dropped:
  - DATA-06 assumes the starter `Summary` survives "by the q7-board append pattern". The chosen apply path is `apply-ir.mjs` → `applyIR`, and that path does **not** append.
  - PASS 2 merges the root entity as `{...starter.Root, ...my.Root}`. The IR's `Model::Field` (27 ids, no Summary) therefore **replaces** the starter's list, so Summary, Description and Attachment are orphaned. This is exactly research/13 Q7 ("Building a board through applyIR REPLACES Model::Field and drops Summary").
  - The compiled `case/PG_Dispute_A00.blob.json` confirms it: no Summary-like field.

  Consequences:
  - Cards publish with no title.
  - Any UI or agent create that sends `Summary` is expected to hit `404 FieldNotFound 01003`, as unknown keys did in Q1.
  - The dispute journey (J-CA4, Act 3) breaks, and publish still returns 200, so nothing flags it.
- **Fix:** Add a required Text field `Dispute Title` as the first PG Dispute field. Do not name it "Summary", which would collide with the orphaned starter field. Update DATA-06. Alternatively, apply PG Dispute with the `tooling/kf/probe/q7-board.mjs` append pattern, but the IR field is robust under any apply path.
- **Owner:** kf-data-architect.

### C2. The two "native showcase" automations cannot be built and leave junk on the tenant
- **Where:**
  - `automations[auto-idp-claim-autofill]`, `automations[auto-gemini-evidence-vision]`
  - `engine/integrations.mjs`
  - applyIR automations pass
- **What fails live:**
  1. **No connector for either source.** Both sources are Dataforms (PG Claim Document, PG Evidence). `connectorKeyFor("Form")` returns `"dataform"`, but `CONNECTOR_CATALOG` has **no `dataform` entry**, so `buildIntegrationDraft` throws `no connector for source 'dataform'`.
  2. **The throw comes too late.** It happens after `applyIntegrationResolved` has already done `POST /flow/2/{acc}/integration`. Two **empty, unpublishable integration records** are left in the app, reported only as `automations[].status:"partial"` (not in `report.errors`). Re-applies skip them by name ("exists"), so they are never repaired.
  3. **A system connection may be minted.** Before the create, `ensureConnections` may provision a SystemApiKey connection for the Process connector, which mints a system key on the shared tenant without a human.
     - Also, `GET /connector/2/{acc}/subscription` is not page_size-patched by the guard. Only the first 10 connectors are seen (CAFM: default page = 10).
  4. **Even with a dataform connector, neither integration does what it claims.** The engine can only emit Kissflow-connector `CreateAndSubmitItem` / `UpdateAnItem` bound on `process_id` (CAFM: Dataform needs `form_id`). There is no IDP or Gemini step in any compiled artifact:
     - **IDP automation** degrades to "on document created → create **and submit** a PG Claim by copying the (still blank) `Extracted_*` fields". That makes a phantom CLM-numbered claim per upload.
     - **Gemini automation** degrades to "update PG Evidence with the literal strings `GEMINI(display_present)` …", with no record locator (unresolved `_id`).
     - The IR's "1 trigger + 2 actions" compiles to 1 action.
  5. **Grant corruption risk.** CAFM on this tenant saw all member roles flip to DataAdmin after integrations were created. Here that would give Principal and Retail Partner data-admin on every flow.
  6. **Oversized description.** The IDP rationale (376 characters) becomes the integration root `Description` unclamped, which risks a bare 413 on the draft PUT.
- **Fix:** Apply a copy of the IR with `automations: []`. Keep the three entries as documentation, for example move them to `integration_notes` with `channel: "builder"`. Research/13 Q9 already says a human creates the IDP and Gemini connections, so build both showcases by hand in the integration builder, inactive.
- **Owner:** kf-integration-analyst (IR); apply-runner owner (strip step).

### C3. Step field permissions stay unlinked unless the runner opts in
- **Where:** `tooling/kf/apply-ir.mjs`. `applyInto()` never calls `fixStepPerms`; the CLI runs it only with `--fix-step-perms`, which the usage line lists as optional. No v1 apply runner exists yet; only `tooling/kf/probe/00-apply.mjs` does this correctly.
- **What fails live:**
  - The engine emits `Permission{Activity,Column}` plus `Activity::Permission` but no `Column::Permission` back-refs. The compiled PG Promotion has 1093 Permission entities and 0 back-refs.
  - Kissflow then falls back to its defaults (Start editable, every later step read-only), per CAFM `fix-step-perms` and research/13 finding 3.

  In this plan that causes silent governance bypasses:
  - At Build, the UI cannot write `Authority Required` (a Routing field, which would be read-only). The Authority Approval condition `Authority_Required = 1` is never true, so **BR3's second key is skipped**.
  - At Validation, `Write-off Amount` cannot be written, so **BR8 write-off approval is skipped**, or submit errors (see I1).
  - Every decision section (Funds, Authority, Terms, Acceptance, Payment …) is read-only.
  - The accepted SEC-04 "Hidden on external steps" does not take effect, so externals see internal funds and authority sections.
- **Fix:** Make `fixStepPerms` unconditional for every Process after every apply, including re-applies. A re-graft drops the back-refs again (Q-finding 3). Then read back and assert `stepPermsLinked == permissions` per process, as `00-apply.mjs` does. Expected counts:

  | Process | Permissions |
  |---|---|
  | Promotion | 1093 |
  | Claim | 166 |
  | Claim Pack | 136 |
  | Plan Change | 95 |
  | Envelope Request | 81 |

  Use a fresh `--state` dir (for example `runs/current/apply-state/`), not `tooling/kf/probe/state`.
- **Owner:** apply-runner owner (orchestrator / kf-builder).

---

## Important — fix before Phase 6 or waive explicitly

### I1. Routing helpers have no default and no "Mandatory" guard; a blank value is untested
- **Where:**
  - PG Claim `Write-off Amount` (condition `Write_off_Amount > 0`)
  - PG Promotion and PG Plan Change `Authority Required` (`Authority_Required = 1`)
  - WF-02 ("A blank helper is untested, so the UI always writes 0")
- **What fails live:**
  - The engine has no default-value support.
  - Anyone who submits Validation or Build from the native Kissflow inbox, or any agent that forgets, leaves the helper blank.
  - Research/13 Q6: a condition that throws blocks **every** submit on that process. If `null > 0` throws the way the unpatched `>` did, all PG Claim Validation submits die. If it evaluates to false, write-offs silently skip BR8.
- **Fix:**
  - Set `"Write-off Amount": "Mandatory"` in the Validation step's `field_permissions`.
  - Set `"Authority Required": "Mandatory"` at PG Promotion Build and at PG Plan Change Change Request. The engine accepts Mandatory per step (builders.mjs `addWorkflow`).
  - Add a post-publish smoke test per process: submit once with the helper blank and once with 0 or 1, and record the behaviour.
- **Owner:** kf-workflow-designer.

### I2. The grant pass races itself; failures are partly silent
- **Where:** applyIR grants `pMap(permissions, 5)`. Permissions are ordered by flow, so **202 of 202** concurrency windows hit the same flow at once.
- **What fails live:**
  - CAFM on this tenant: parallel member grants return 423 (locked).
  - The engine retries once after 1.5 s. After that:
    - member failures go to `report.errors`;
    - report-member failures are only logged;
    - formview-member failures are swallowed (`.catch(() => {})`, status unchecked).
  - A role can end up with no report or formview access and nothing says so.
  - CAFM also saw the developer silently dropped from app roles after a build.
- **Fix:** After the apply, run a sequential regrant for any failed pair. Then run an audit that reads back `GET /flow/2/{acc}/{family}/{flow}/member` for all 37 flows against `permissions[]` (206 rows) and per-role `UserCount` (research/13 Q8). Port CAFM `regrant.mjs` / `audit-grants.mjs` into `tooling/kf/`.
- **Owner:** apply-runner owner.

### I3. Envelope positions are writable only by Commercial Finance
- **Where:**
  - PG Support Envelope and PG Envelope Allocation: only CF is Editable; TM, AP, CA and Principal are ReadOnly.
  - ARCH-06 and SEC-03 agent sessions.
- **What fails live** (for single-role users):
  - Services write `Pending Commitments` at Build submit in a **TM** session.
  - They write `Claimed Amount` / `Settled Amount` when claims settle. The Straight-Through Settler runs in a **CA** session.
  - The Budget Guardian writes `Budget Guard State` in **TM** sessions.
  - All of these writes hit form members with Viewer rights, so they are refused.
  - The formula fields `Committed Amount` / `Available Amount` then go stale between CF actions. The BR1 headroom gate and the Budget Guardian read wrong numbers.
  - The Admin presenter hides this in the demo.
- **Fix:** One of:
  - grant TM and CA `Editable` on both envelope flows, since the fields are services-written anyway; or
  - compute positions on read from promotion and claim rows, and let only CF sessions persist them (then state this in ARCH-06).
- **Owner:** kf-security-analyst with kf-data-architect.

### I4. Pure process readers probably have no REST read path
- **Where:** Executive (ReadOnly on all 5 processes) and Field Merchandiser (ReadOnly on PG Promotion), which the engine lowers to Member `["View"]`.
- **What fails live:**
  - `reference/LESSONS.md` §Runtime: a process list is REST-listable only via `/process/2/{acc}/{id}/myitems`, which returns items the user initiated, participated in or is assigned.
  - CAFM read all items through `getAdminItems`, which needs admin rights.
  - A single-role Executive therefore probably sees **no promotions, claims or packs**: the Executive dashboards are empty in practice. A Field Merchandiser sees no promotion context. Externals see only items routed to them.
  - This is unverified: no probe used a non-admin, non-participant user.
- **Fix:** Before Phase 6, probe with a single-role test user in each of Executive and FM. If `myitems` is empty, pick one of:
  - a services-maintained read model on a dataform (for example a promotion index with status, spend and dates);
  - make Executive a process Admin;
  - declare the Executive and FM views presenter-only.
- **Owner:** kf-architect.

### I5. The gate blocks on 13 `FORM_NO_UI`; needs a waiver plus a seeding condition
- **Where:** `gate` exit 1. Mandatory references with no page:
  - PG Brand.Principal
  - PG SKU.Brand, PG SKU.Category
  - PG Store.Retail Partner
  - PG Envelope Allocation.Support Envelope
  - PG Promotion Line.Promotion, .SKU, .Mechanic
  - PG Store Readiness.Promotion Line, .Store
  - PG Claim Line.Claim
  - PG Match Result.Claim Line
  - PG Claim Pack Line.Claim Pack
- **What fails live:**
  - These are false positives in Custom-UI mode (ARCH-21, `pages: []`).
  - The real requirement behind them still applies. No app role is Editable on 13 flows (the 11 masters plus PG ERP Invoice and PG Sell-Out). Those flows must therefore be **seeded as Admin** before any mandatory reference can be satisfied.
- **Fix:**
  - Record a waiver for `FORM_NO_UI` and `PERM_INERT` under ARCH-21.
  - Make "masters seeded and read back" an apply exit criterion.
  - See the ratchet section for the gate change.
- **Owner:** orchestrator (waiver); seed-script owner.

### I6. No account-wide name pre-flight; applyIR adopts collisions and writes into adopted lists
- **Where:** applyIR PASS 1 (`FlowNameAlreadyExists` → adopts any same-named flow from account-wide explore) and PASS 1b (`putListItems` on every list artifact, adopted ones included).
- **What fails live:**
  - `research/12-kissflow-app-inventory.json` is app-scoped, so the 92 names (37 flows and 55 lists) were never diffed against the account.
  - The "PG " prefix lowers the odds. But a hit on, say, `PG Language` or `PG UOM` would silently bind this app to another app's list and **overwrite that list's items**.
- **Fix:** Add a read-only pre-flight: `GET /flow/2/{acc}/explore?page_size=200`, diff all 92 names, and abort on any hit that is not already in `id-map.json`.
- **Owner:** apply-runner owner.

### I7. PG AI Settings is Admin-only but holds values that non-admin sessions must read and write
- **Where:** PG AI Settings (no app-role grant; SEC-03) holds model ids, `Calls Today`, `Last Self-Test At` and `Self-Test Result`. ARCH-23 and SEC-03 say "the design must hold for single-role users".
- **What fails live:** Agents run in TM, CF, FM and CA sessions. They cannot read the model id or daily cap, and cannot increment `Calls Today`. The daily cap is unenforceable and AI features fail or fall back for every single-role user.
- **Fix:** Move the non-secret settings (model ids, daily cap, call counter, self-test status) to PG Policy, or to a readable and writable PG AI Usage form. Keep only `Secret Value` in Admin-only PG AI Settings.
- **Owner:** kf-architect with kf-security-analyst.

---

## Minor

| # | Where | What fails live | Fix / owner |
|---|---|---|---|
| M1 | PG Dispute `prefix: "DSP"` (ARCH-11) | `createFlow` derives the case Prefix from the name (`"PG Dispute"` → **`PGD`**) and ignores the IR prefix, so cards will be `PGD-0001`. CAFM: a prefix change is ignored once items exist. | Set the prefix right after the shell is created, before any card (`PUT /flow/2/{acc}/case/{id}`), or accept PGD and update ARCH-11. No product doc references `DSP-`. Owner: apply-runner owner. |
| M2 | PG Dispute caseflow (WF-05 "Resolved and Written Off are terminal") | The builder gives free movement to statuses with no designed outward transitions. Compiled: Resolved and Written Off can move to any status, including back to Raised. | Add explicit transitions `Resolved → Reopened`, `Written Off → Reopened`, or accept UI-only enforcement and say so in WF-05. Owner: kf-workflow-designer. |
| M3 | applyIR board-page step (runs even with `pageMode: "none"`) | The Kanban page POST is blocked by the guard (599), so `report.errors` gets "board page PG Dispute Board …" and the CLI exits 1 on an otherwise good apply. No Kanban caseview is created (only system views such as `{id}_all`). | Filter that error as expected. Create a caseview via `POST …/case/{id}/caseview/` only if the native board view is wanted (Q7). Owner: apply-runner owner. |
| M4 | Forward references in form order: PG Store→PG Person, PG Promotion Line→PG Plan Change, PG Claim Document→PG Claim, PG Claim Line→PG Settlement | PASS 2 publishes 4-wide in nondeterministic order, so a referencer can publish before its target's lookup field exists. It is unproven whether Kissflow rejects this (Q2 published the target first on purpose). | If a publish 500s on a lookup, re-run the apply. It is idempotent: published flows are hash-skipped. Owner: apply-runner owner. |
| M5 | Reference fields whose writers cannot read the target: Retail Partner (PG Evidence.Store Visit, PG Dispute.Claim Pack, PG Activity Log.Agent Run); Principal (PG Dispute.Claim, .Claim Line, PG Activity Log.Agent Run); Approver (PG Activity Log.Agent Run) | The lookup renders blank in those sessions. A write may be refused if services set these in an external or Approver session. | Services leave them unset in those sessions, or grant ReadOnly on the target. Owner: kf-security-analyst. |
| M6 | `engine/slice-ir.mjs --for verify` | The verify slice omits `automations` and `lists`. A verifier reading only the slice would have missed C2 and the list checks. | Add both to `SLICES.verify`. Owner: engine maintainer. |
| M7 | `process/PG_Promotion_A00.blob.json` (289 KB, 73 fields × 13 activities = 1093 Permissions; about 1093 more back-refs after C3) | This is the largest draft PUT on this tenant so far. No limit is known, but a bare 413 would not be localized by `localize500`. | If it 413s, move the Settlement and Review caches off the header (they are display caches per DATA-04). Owner: kf-data-architect (contingency). |
| M8 | 25 Boolean fields (DATA-05); leftover `ZZ Probe` flows and role in the app (11 roles) | Boolean REST writes are unprobed on this tenant. Probe flows clutter the app and every role list. | Include a Boolean write in the post-apply smoke test. Thomas decides probe cleanup. The page_size guard stays mandatory. Owner: orchestrator. |

---

## Checked and clean (evidence for PASS)

**References and lists**
- 67/67 references resolve to existing flows.
- 98 lookup columns all exist on their target and are Text.
- No `QueryDefinition` carries AutoFill.
- No lookup id collides with a local field.
- 55/55 lists are non-empty and used; no Select (required or not) points at an empty or missing list.
- Compiled `ListItems` shape matches PASS 1b.

**Formulas**
- 15 formulas, all Number and all on dataforms, using only `+ − ×`.
- Depth 1, no chains, no dotted tokens, no Currency, no division, no Text formula reading a Number.
- Operator precedence compiles correctly (PG ERP Invoice `Net Amount` AST = `(Q×UP) − (Q×DPU)`).
- Every formula has a node tree.

**Conditions (the `>` bug)**
- There are 3 conditions:
  - PG Promotion and PG Plan Change `Authority_Required = 1` keep `Category:"Boolean"`, which works as emitted (Q6 `Over_Threshold = 1`).
  - PG Claim `Write_off_Amount > 0` is emitted `Category:"Boolean"`. `fixComparisonCategory` re-homes it to `Number` (the Field child resolves to a Number field), leaving 0 Boolean comparison nodes.
- `guardedClient` intercepts both `call()` and `putDraft()` draft PUTs, including the `localize500` path. The fix is **only** present when the apply goes through `apply-ir.mjs`.
- All condition fields exist on the item and are Number. All 3 conditions are attached (`Activity::Expression`), none dropped.

**Workflows**
- All five end in an explicit `Closed` EndEvent.
- Every UserTask has an AppRole assignee, and every step actor holds `Editable` (InitiateItems) on its process.
- Each process has its designated initiator.
- The parallel Three-Party Agreement compiles to a Parallel activity with two branch ProcessDefs (the shape verified in Q6).
- Required fields sit only in start sections that are Editable at the StartEvent.
- No section is never-editable.

**Step permissions**
- Every `field_permissions` key resolves to a compiled Section column: Promotion 12, Plan Change 5, Envelope Request 3, Claim 4, Claim Pack 4.
- Every non-terminal step sets every section.
- 1093/166/136/95/81 Permission entities, with no id collisions or dangling refs.
- Hidden cascades on external steps are present (Principal Agreement 9 Hidden, Retail Partner Agreement 15, Terms Acceptance 15), subject to C3.

**Sequence numbers**
- 7 fields: PRM-, ENR-, CHG-, CLM-, CPK- on processes; ENV-, CN- on dataforms.
- Each has Padding `0001` and the PrefixExpression chain; process fields also have `Step` → StartEvent.
- This is identical to the Q3-verified shape.

**Names and descriptions**
- No field is literally Name, Status, Type, Summary or Description.
- No field shares a name with a section (`PERM_KEY_AMBIGUOUS`).
- All flows and lists carry the "PG " prefix.
- No form, field or role description exceeds 250 characters. The only over-length texts are the integration rationales, which C2 removes.

**Readers and board**
- Every flow has at least one reader except PG AI Settings (Admin-only by design; see I7).
- The board has 6 member grants (Claims Analyst gets case Admin via the "coordinator" intent) and 5 designed statuses plus system Reopened.

---

## Ratchet: new structural classes to codify in `checkGateIR`

1. **CASE_TITLE_DROPPED:** a Case with no authored Text title field while the apply path replaces `Model::Field`, so the starter Summary is orphaned (C1).
2. **AUTOMATION_UNBUILDABLE:** an automation whose source or target flowType maps to a connector key absent from `CONNECTOR_CATALOG` (`dataform`), or whose `field_map` values are pseudo-calls (`GEMINI(...)`) or connector intents the emitter cannot express (C2).
3. **CONDITION_FIELD_UNGUARDED:** a step-condition field that is neither Mandatory at the step that writes it nor defaulted (I1).
4. **CASE_PREFIX_IGNORED:** IR `prefix` ≠ the prefix `createFlow` will derive from the name (M1).
5. **TERMINAL_STATUS_FREE_MOVE:** a caseflow status marked `is_terminal` that compiles with a non-empty `OutwardStatus` (M2).
6. **Custom-UI mode for the gate:** when `pages: []` is intentional (`--no-pages` or an architecture flag), downgrade `FORM_NO_UI` and `PERM_INERT` to a "seed-before-use" check against a seed manifest (I5).
