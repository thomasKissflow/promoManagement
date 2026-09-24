# 13 — Kissflow capability probes (Phase 3 spike), 2026-09-24

Live answers to the open platform questions in `06-kissflow-capability-map.md`, so the Phase 4 blueprint rests on evidence. All writes went into `Promotion_Management_POC_A00` only, into disposable flows named `ZZ Probe …`. Nothing was deleted, archived, or turned on. The app itself is untouched: still Draft, no pages added, nav unchanged, no integrations, Custom UI flag still off.

- **How it was run:** App Agents engine 1.6.0 (`engine/`) through the new wrapper `tooling/kf/apply-ir.mjs` (reuse app id, page_size fix, app-level write guard, comparison fix, step-permission back-refs). The probe IR is in `tooling/kf/probe/ir.mjs` (stages A–D). There is one script per question in `tooling/kf/probe/`. They are re-runnable and reuse their own `[TEST]` items.
- **Evidence:** `tooling/kf/probe/evidence/*.json`. It holds every call's status, error type, error code and `request_id` prefix, plus the read-backs. It contains no secrets. Ids for the probe items are in `tooling/kf/probe/state/probe-state.json`.
- **Identity:** the API key belongs to **Thomas** (`UsATUIj4RC2p`), who is also the app creator (from `_created_by` on the first item).

## Verdicts at a glance

| # | Question | Verdict |
|---|---|---|
| 1 | Child table on a Process, rows over REST | **DOESN'T WORK** (create: `404 FieldNotFound`; update route: `500 processError`; scalars on the same route work) |
| 2 | Lines as a separate dataform + Reference to the process item | **WORKS** (batch create, list read-back with nested lookup, batch partial update, `q=` search) |
| 3 | SequenceNumber (dataform and process) | **WORKS** (dataform: `ZPF-0001` on batch create and on draft→submit; process: `ZPS-0001` issued at StartEvent **submit**, blank at create) |
| 4 | Geolocation write/read | **DOESN'T WORK over REST** (4 shapes rejected: objects → `500 FormError`, strings → `400 InvalidGeolocationFormat 01090`) |
| 5 | Runtime cross-flow aggregate (SUM of line amounts) | **DOESN'T WORK as observable** (publishes, but no REST read ever returns the value: before/after lines, after edits, parent save, submit, admin read) |
| 6 | Step condition + Parallel, routing | **WORKS WITH CAVEAT**. The engine-emitted `Amount > 50000` blocks every submit (`400 FormulaExecutionException 01088 "Function is not implemented"`). With the comparison node's Category re-homed (now automatic in `apply-ir.mjs`), `>`, `=`, parallel fork, join and completion all route correctly. The same fix makes `>`/`>=` work in field formulas |
| 7 | Board (Case) end to end | **WORKS** (Summary kept, statuses, Kanban view, members, card `ZPB-0001` moved Open → Investigating → Resolved, read back each hop) |
| 8 | Role + members + grants | **WORKS** (`PUT /app_role Users[]` landed first try; per-role GET and list both show `UserCount 1`; member/batch on 5 flows read back exactly) |
| 9 | IDP connector "Autofill a dataform" metadata (read-only) | **WORKS (read)**. Four inputs, supported field types known; the connection needs a Kissflow access key entered by a human |
| 10 | Custom UI component endpoint (read-only) | **WORKS (read)**. `GET …/component/custom/list?Category=Application` → `200 []`; app `_is_custom_ui_enabled:false` |

---

## Q1 — Child table (promotion lines) embedded on a Process
**Verdict: DOESN'T WORK over REST with an API key** (master §3.6 reproduced on this tenant).

Setup: `ZZ Probe Promotion` (Process) with embedded table `ZZ Probe Promo Lines` (SKU, Qty, Unit Price, Line Amount = `Qty * Unit_Price`) and an embedded aggregate `Lines Total`. It published first time. `GET /process/2/{acc}/{proc}/allfields` lists `Tables:["ZZ_Probe_Promo_Lines_A00"]`, and an item with no rows has no table key at all.

| Try | Call | Result |
|---|---|---|
| 1 | `POST /process/2/{acc}/{proc}` with `{ZZ_Probe_Promo_Lines_A00:[rows]}` | `404 FieldNotFound 01003` "field … does not exist in the flow", `process.create-item` |
| 2 | Assignee update route `POST /process/2/{acc}/{proc}/{item}/{aiid}` with `{ZZ_Probe_Promo_Lines_A00:[rows]}`, item at StartEvent (Draft, caller assigned) | `500 processError` "unexpected error", `process.update-item`; read-back: no rows |
| 3 | Same route, rows with `_is_created:true` (the dataform batch convention) | `500 processError`, `process.update-item`; no rows |
| control | Same route, same item, `{Amount:1234}` only | `200`, read-back `Amount 1234` |

So the route works and only table payloads crash it. The embedded aggregate could not be exercised because no rows could be written. CAFM hit the same thing on this tenant (`WO Parts: 0 rows → Parts AED undefined`). **Not tested:** the SDK form API inside the runtime (`proc.initForm(id) → getTable(id).addRow`), and the admin route `PUT /process/2/{acc}/admin/{proc}/{item}` (skipped to stay within the two-alternative budget).

**Phase 4:** don't embed promotion lines as a process child table. Model them as a separate line dataform (Q2). Keep child tables only for small, UI-edited lists that nothing else reads, and never plan to seed them over REST.

## Q2 — Line records as a separate Dataform referencing the parent process item
**Verdict: WORKS.**

- `ZZ Probe Promo Line` (Form) has `Promotion` = Reference → `ZZ Probe Promotion` (Process), with lookup `Promo Title`. It published in stage B, after the process.
- **Batch create:** `POST /form/2/{acc}/ZZ_Probe_Promo_Line_A00/batch`, 4 rows `_is_created:true`, `Promotion:{_id:<process item>}` → `200`. The echo already nests `{_id, Name, Promo_Title}`.
- **List read-back:** `POST /form/2/{acc}/{form}/allitems/list?page_size=200&page_number=1` → all 4 rows. The reference comes back nested (`{_id, Name:"ZZ Probe Promotion from Thomas", Promo_Title}`) and every parent id matched.
- **Server-side search:** the same list with `&q=Q2 low` → `200` and exactly the 3 matching rows.
- **Batch partial update:** the same `/batch` route with `[{_id, Qty:3, Line_Amount:60}]` (no `_is_created`) → `200`. Those fields changed, and `Line_Label` and `Promotion` were kept.
- **Single-item update:** `POST /form/2/{acc}/{form}/{itemId}` `{Qty:2, Line_Amount:40}` → `200`, read back.

**Phase 4:** promotion lines (SKU × store × mechanic) go in their own dataform with a Reference to the promotion process item, plus references to masters. Create and update them in batches from the custom UI or agent. The UI reads them by list plus client filter on `Promotion._id`, or with `q=` for search. Lines can carry their own status and actuals fields, which a child table couldn't.

## Q3 — SequenceNumber
**Verdict: WORKS on both.**

| Flow | Path | Result |
|---|---|---|
| `ZZ Probe Seq Form` (dataform), field `Form No` prefix `ZPF-` padding `0001` | batch create (`_is_created`) | `200`, `Form_No:"ZPF-0001"` in echo and list |
| same | draft → submit (`POST /form/2/{acc}/{form}` → `draft_UsATUIj4RC2p` → `…/{draft}/submit`) | `200`, `Form_No:"ZPF-0002"` |
| `ZZ Probe Seq Process`, field `Request No` prefix `ZPS-` | create `POST /process/2/{acc}/{proc}` | `200`; `Request_No` **absent** while Draft |
| same | StartEvent submit (after the role had a member) | `200`; `Request_No:"ZPS-0001"`, item at `Review` |

The engine emits Padding, the PrefixExpression chain and the `Step` property (bound to the StartEvent). No `Model.SequenceNumber` was needed on this tenant. The process's first submit attempt, made before the role had members, returned `403 ValidationExceptions 050302` "You don't have permission to submit this item anymore" (`process.submit-item`). After Q8 added the member, it passed.

**Phase 4:** use SequenceNumber for promotion, claim and settlement numbers. On a process the number exists only after StartEvent submit, so the UI shows "Draft" (or the `_request_number` counter) until then. Keep legacy or imported numbers in a separate Text field (server-assigned, never writable).

## Q4 — Geolocation
**Verdict: DOESN'T WORK over REST** (format unknown; I stopped after four shapes).

Field `Store_Location` (`Type:"Geolocation"`, no sub-properties in `/fields`). One-row batch per shape:

| Shape | Result |
|---|---|
| `{latitude, longitude, address, city, country}` | `500 FormError`, `Form.batch-update` |
| `"25.197197,55.279783"` | `400 InvalidGeolocationFormat 01090` (echoes the value) |
| `{lat, lng}` | `500 FormError` |
| `JSON.stringify({latitude, longitude})` (tried because objects crash the parser but strings are validated) | `400 InvalidGeolocationFormat 01090` |

The formula registry has Geolocation functions (LATITUDE, LONGITUDE, ADDRESS, CITY…), so the field stores a structured value; the REST input format is the unknown.

**Phase 4:** store geotags as two Number fields (`Latitude`, `Longitude`) plus an optional Text address. These are proven types that the UI fills from browser geolocation. Cheapest way to settle it: set one location in the Kissflow form UI and `GET` the row to see the stored shape (one minute for Thomas).

## Q5 — Runtime aggregate across the line dataform
**Verdict: DOESN'T WORK as observable over REST.**

Stage C added `Line Records Total` to the published process: SUM `Line_Amount` over `ZZ_Probe_Promo_Line_A00` where `Promotion = _id`. This is the cross-flow shape from master §4.4: `LHSModel` = line form, `LHSModelApplicationId`, `FlowType:"Form"`, Criteria/Condition `Promotion EQUAL_TO _id`, no `LHSRootModel`. Draft and publish returned `200`, and the field exists (`Line_Records_Total:Number/Aggregation`).

| Read | Expected | Got |
|---|---|---|
| Q6 LOW item (lines written before the field existed) | 190 | key absent (null) |
| Q6 EDGE item | 500 | null |
| Fresh Draft parent, 0 → 2 lines → 3 lines → edited line | 0 → 70 → 100 → 105 | null at every step |
| After a scalar save on the parent (update route) | 105 | null |
| Admin read `GET /process/2/{acc}/admin/{proc}/{item}` | 105 | key absent |
| After StartEvent submit, assignee and admin reads | 105 | null |

The embedded child-table aggregate (`Lines Total`) couldn't be exercised (Q1). **Unknown:** whether the Kissflow form UI computes and shows the value at render. Open `[TEST] Q5 aggregate parent` (`PkEFeMqtymj9`) in the UI to check.

**Phase 4:** don't depend on native aggregates for anything the custom UI, agents, or step conditions read. Compute committed / available / actuals in the UI or agent layer from the line rows (Q2). Where a total must drive routing (DoA), write it into a plain Number field on the promotion before StartEvent submit; the scalar update route works at Draft, and conditions read the item's own fields.

## Q6 — Step conditions and a Parallel step
**Verdict: WORKS WITH CAVEAT.** The engine's comparison output is broken as emitted; one metadata fix repairs it.

Workflow: `Submit → Finance Review GT [Amount > 50000] → Finance Review EQ [Over_Threshold = 1] → Parallel Review {Trade Review | Category Review} → Final Approval → Closed`. `Over_Threshold = IF(ABS(Amount - 50000) = Amount - 50000, 1, 0)` is the CAFM-safe ">=".

**Run 1, as the engine emits it:** every StartEvent submit failed with `400 FormulaExecutionException KISSFLOW_ERROR_01088` "An error occurred while executing the expression Amount > 50000. Exception: Function is not implemented." (`process.submit-item`). No item could leave Draft, including the LOW item where the condition should have been false. The `Over_Threshold` formula itself evaluated correctly (1 / 1 / 0). Evidence: `evidence/q6-run1-engine-gt-condition.json`.

- **Cause:** the engine stamps every infix comparison node `Category:"Boolean"`. Kissflow maps the symbol to an engine function (`">"→GT…OPER`, `"="→EQOPER`, per `reference/METADATA_ATTRIBUTES_model.md` E6–E8) and dispatches it inside that Category. `=` exists under Boolean and `>` does not.
- **Fix:** set the comparison node's Category to its operand type (`Number`). `tooling/kf/patch-comparisons.mjs` does this on a live draft, and `apply-ir.mjs` now applies it to every draft PUT.

**Run 2, after the fix:**

| Item | Amount | Landed after StartEvent submit | Expected |
|---|---|---|---|
| HIGH `PkEFeF9v1WXf` | 80000 | Finance Review GT | ✓ |
| EDGE `PkEFeFFQApAE` | 50000 | Finance Review EQ (GT false, ">=" true) | ✓ |
| LOW `PkEFeFINasAC` | 1000 | Trade Review + Category Review (two `_current_context` entries) | ✓ |

The HIGH item was then driven to the end as the API user: GT → EQ → parallel (2 contexts) → submit Trade Review (1 context left: Category Review) → submit Category Review (join) → Final Approval → submit → `Completed`. Every `…/{item}/{aiid}/submit` returned `200`, and each hop was read back from `_current_context[]`.

**Field formulas (stage D):** `Big Line GT = IF(Line_Amount > 100, 1, 0)` and `Big Line GE = IF(Line_Amount >= 100, 1, 0)`, with the same fix applied. Amounts 40/50/100/150/500 gave GT 0/0/0/1/1 and GE 0/0/1/1/1, correct on re-save and at create. This run had no unpatched control; the control is CAFM on the same tenant, where every `>`/`>=` formula returned null.

**Phase 4:**
- Always apply through `apply-ir.mjs` (or run `patch-comparisons.mjs` after any engine graft). `>`, `<`, `>=` and `<=` are then usable in conditions and formulas, and the ABS/key workarounds become optional.
- A broken condition anywhere blocks **all** submits on that process. Every process needs a StartEvent submit smoke test right after publish.
- **Surprise:** an API user who is a member of a step's role can submit every later step, through a parallel join, to completion. master §3.6 says only the StartEvent is submittable; that holds only when the step role has no resolved user. Seeding and test scripts can therefore drive items through whole workflows, as long as the API user is a member of each step role.
- Untested: a text-compare condition (`Field = "Text"`). CAFM's `Subcontractor_Response = "Dispute"` never routed. Keep conditions on Number codes.

## Q7 — Board (Case)
**Verdict: WORKS** (CAFM re-confirmed, with two corrections to the manual).

| Step | Call | Result |
|---|---|---|
| Shell | `POST /flow/2/{acc}/case/` `{Name, Prefix:"ZPB", ItemType:"Card"}` | `200`, `ZZ_Probe_Board_A00`, caseflow `ZZ_Probe_Board_A00_flow_A00` |
| Form | graft engine `buildBoard` fields **appended** to the starter model (which ships `Summary`, `Description`, `Attachment`) + `Model::Appearance`; PUT + publish | `200 / 200` |
| Statuses | caseflow draft swap (Open NotStarted, Investigating InProgress, Resolved Closed, system Reopened); PUT + publish | `200 / 200` |
| Kanban | `POST /flow/2/{acc}/case/{id}/caseview/` `{Name, ViewType:"Kanban"}` | `200` `ZZ_Probe_Kanban_A00`; system views (`_all`, `assigned_to_me`, …) listed under `Views` |
| Members | `POST …/case/{id}/member/batch` `[{ZZ Probe Role, Role:"Member", Permission:[]}]` | `200`, read back `ZZ Probe Role:Member:[]` |
| Card | `POST /case/2/{acc}/{id}` `{Summary, Promo_Ref, Exception_Amount}` | `200` `ZPB-0001`, status Open, all fields in `/list` |
| Move | `POST /case/2/{acc}/{id}/{item}/{CURRENT statusId}/move` `{_status_id:<target>}` ×2 | `200` each; `GET /case/2/{acc}/{id}/{item}` → Investigating, then Resolved |

**Corrections to master §3.7:**
- `GET /case/2/{acc}/{id}/field/_lifecycle_status/values` returns the flow lifecycle `["Live","Archived"]`, not board statuses. Read status ids from the caseflow draft.
- `GET /case/2/{acc}/{id}/view/{id}_all/{item}/transition` returns the item's transition history (`_from`/`_to`), not the allowed targets.
- Building a board through `applyIR` REPLACES `Model::Field` and drops `Summary`, which is why CAFM boards had none. Build boards with the `q7-board.mjs` pattern (append).

**Phase 4:** boards for the exception queue, disputes and store tasks. Build them with the append pattern and grant members explicitly. Card creation and moves are REST-drivable from the UI or agent.

## Q8 — Role, members, grants
**Verdict: WORKS.**

- `ZZ Probe Role` (`RoEFeCnZtH6O`) was created by `applyIR`. Its automatic "add the app creator to every role" PUT was blocked by the wrapper on purpose, so the role started at `UserCount 0` (per-role GET) and this step's membership evidence is clean.
- `PUT /app_role/2/{acc}/RoEFeCnZtH6O?_application_id=…` `{Name, _application_id, Users:[{_id:"UsATUIj4RC2p", Name:"Thomas", Kind:"User"}]}` → `200 {"status":…}`. The per-role GET showed `UserCount 1`, `Members:[Thomas]` on the **first** attempt (no flaky 500). The list GET also showed `UserCount 1`.
- member/batch, sequential with a 423 retry (none needed), each read back with `GET /flow/2/{acc}/{family}/{flow}/member`:

| Flow | Family | Read back |
|---|---|---|
| ZZ_Probe_Promotion_A00 | process | Member `["InitiateItems"]` |
| ZZ_Probe_Seq_Process_A00 | process | Member `["InitiateItems"]` |
| ZZ_Probe_Seq_Form_A00 | form | Member `["Delete"]` |
| ZZ_Probe_Promo_Line_A00 | form | Member `["Delete"]` |
| ZZ_Probe_Board_A00 | case | Member `[]` |

- Without a member, the step role blocks StartEvent submit (Q3 `403 050302`).

**Phase 4:** after every apply, add the test users (and the API user, for scripted walkthroughs) to every role through `Users[]`, and verify with the per-role GET. Grant sequentially and read the members back.

## Q9 — IDP connector (read-only)
**Verdict: metadata readable. What an integration needs is below.** Nothing was created.

- `GET /connector/2/{acc}/subscription?page_size=200&page_number=1` → 62 connectors. IDP is `Connector_Parse_Document` v1.0.0, built-in, `ApiKeyAuth`, 5 actions, 0 triggers.
- `GET /connector/2/{acc}/Connector_Parse_Document/metadata/1.0.0` → `200`. Raw copy: `evidence/q9-idp-connector-metadata.raw.json`.

**"Autofill a dataform"** (`Action_Dataform_Document_Parser`, type `FormParseDocumentAction`): "parses a document, autofills dataform fields and submits it". It **creates and submits a new item** in the target dataform. Inputs:

| Input | Required | Type | Filled from |
|---|---|---|---|
| `Attachment` ("Select document") | yes | Attachment, `AttachmentType:"Dynamic"` | mapped from the trigger item's attachment field |
| `FlowId` ("Select dataform") | yes | String, dropdown | `GET /flow/2/{acc}/form` (paginated, searchable) |
| `FieldIds` ("Select fields to autofill") | yes | String, multi | `GET /form/2/{acc}/{FlowId}/allfields`, limited to non-system, non-read-only fields of types Number, Text, Textarea, Date, DateTime, Currency, Email, Select, Multiselect, StarRating, Checkbox, Checklist. **Child-table columns are offered** (`[Table-<name>] …`). Reference, User, Attachment and Geolocation are not offered |
| `AttachmentFieldId` ("Select attachment field") | no | String | an Attachment/SmartAttachment field on the target, where the source document is stored |

- **Connection:** the connector authenticates with account id, account domain, access key id and access key secret. Its test request is `GET /user/2/{acc}/api/verify`. A human creates the connection in the builder with a key; we never enter credentials.
- **Siblings:** "Autofill a process form" / "board form" take the same four inputs (a process id / board id). "Map data to a custom JSON schema" takes `Attachment` + `FieldMeta` (a JSON schema string) and returns the extracted JSON without creating an item. That gives the agent layer a native extraction step.

**Phase 4:** design the claim-intake stitch as: Trigger (Dataform connector "item added" on an intake form with the deduction-note attachment) → IDP "Autofill a dataform" into a Claim dataform. Target fields must be simple types (Text/Number/Date/Currency/Select); keep reference matching in the agent. Thomas creates the IDP connection with his key and turns the integration on (integrations ship off). Gemini in the custom UI stays the demo's primary path, with native IDP as the "built into Kissflow" moment.

## Q10 — Custom UI component endpoint (read-only)
**Verdict: WORKS (read).**

- `GET /application/2/{acc}/Promotion_Management_POC_A00/component/custom/list?page_number=1&page_size=300&Category=Application` → `200 []` (no category filter: also `[]`).
- `GET /flow/2/{acc}/application/{app}` → `Status:"Draft"`, `_is_custom_ui_enabled:false`.

**Phase 6 needs** the create path from `engine/deploy-ui.mjs` once, because CAFM's `redeploy-ui.mjs` refuses to create:
1. `PUT /flow/2/{acc}/application/{app}` `{_is_custom_ui_enabled:true}` first. Otherwise the create returns `403 CustomUINotEnabled`.
2. `POST /application/2/{acc}/{app}/component/custom/` `{Name, Category:"Application", Framework:"React", Layout:"Web", _application_id}` → component id.
3. Upload: `POST /upload/2/{acc}/?_application_id=` → PUT the zip to the signed URL → `POST …/{id}/trigger` → poll `…/{id}/upload/status`.
4. `POST …/{id}/publish` `{Source:"Zip"}`.

After that, redeploy in place (the CAFM pattern with the new component id). **Do not** run deploy-ui's step 5 ("delete stale Application components") unreviewed, and say in the plan that the app is still Draft (the app publish is a separate decision).

---

## Other findings (surprises)
1. **Engine comparison nodes are broken as emitted** (Q6). The fix is in `apply-ir.mjs` and `patch-comparisons.mjs`. It is also worth reporting upstream to the plugin (compileFormula should set Category from the operand type).
2. **The API user can walk a process end to end** when it is a member of each step role (Q6). This corrects master §3.6.
3. **Adding a field to a published process with live items works** (stage C re-graft: draft `200`, publish `200`). The re-graft drops the `Column::Permission` back-refs (42 re-added), so run `fixStepPerms` after every process apply; the wrapper's probe runner does.
4. The server adds a `SendBackToInitiator` activity to every published process.
5. **`applyIR` in reuse mode still:**
   - adds the app creator to every role in the IR (a `PUT /app_role`);
   - would create a Kanban page per Case and then rewrite the app nav and publish the app.

   `apply-ir.mjs` blocks page, nav and app-publish writes (logged as `blocked`); the role PUT is optional.
6. The dataform `/batch` route does partial updates (row with `_id`, no `_is_created`). `allitems/list` supports `q=` search.

## Decisions for the blueprint

| Topic | Decision | Basis |
|---|---|---|
| Promotion lines | Separate line dataform with `Promotion` Reference (+ SKU/store refs), batch-written by UI/agent | Q1 ✗, Q2 ✓ |
| Child tables on processes | Only for small UI-edited lists nothing else reads; never REST-seeded | Q1 |
| Record numbers | SequenceNumber on promotion/claim/settlement; process number appears at StartEvent submit | Q3 |
| Geotag | Two Number fields (Latitude, Longitude) + Text address; revisit Geolocation after a UI control read | Q4 |
| Committed / available / actuals | Computed in UI/agent from line rows; routing amounts written to a plain Number before submit; no native aggregates in any read path | Q5 |
| DoA routing | Step conditions on Number fields; `>`/`>=` allowed **only** via `apply-ir.mjs` (comparison fix); `=` on Number codes as the fallback; StartEvent smoke test after every publish | Q6 |
| Parallel approvals | Native Parallel block (fork + auto-join verified) | Q6 |
| Scripted walkthroughs / seeding | API user added to every step role, so items can be advanced past step 1 by script | Q6, Q8 |
| Exception queue, disputes, store tasks | Boards built with the append pattern + explicit case members; REST create/move from UI | Q7 |
| Roles | `Users[]` PUT + per-role GET verify after every apply; sequential grants with read-back | Q8 |
| Apply path | `tooling/kf/apply-ir.mjs` (reuse app, page guard, comparison fix) + `fixStepPerms` on every process | Q6, findings |
| Claim document reading | Native IDP "Autofill a dataform" stitch as the showcase (human creates the connection and turns it on); Gemini in UI/agent as the primary path | Q9 |
| Custom UI | Phase 6 creates the first Application component (enable flag → create → upload → publish), then redeploys in place | Q10 |

## Probe artifacts created (left in place; Thomas decides cleanup)

**Role:** `ZZ Probe Role` `RoEFeCnZtH6O`, members: Thomas (`UsATUIj4RC2p`).

**Flows** (all Live):

| Id | Type | Purpose |
|---|---|---|
| `ZZ_Probe_Promotion_A00` | Process | child table, aggregates, conditions, parallel |
| `ZZ_Probe_Seq_Process_A00` | Process | SequenceNumber |
| `ZZ_Probe_Seq_Form_A00` | Form | SequenceNumber |
| `ZZ_Probe_Promo_Line_A00` | Form | line records, Reference, Geolocation, formula comparisons |
| `ZZ_Probe_Board_A00` | Case, prefix `ZPB` | board; extra caseview `ZZ_Probe_Kanban_A00` |

**Items** (all titled `[TEST] …`):

- **ZZ Probe Promotion:**
  - `PkEFeF9v1WXf` Q6 high: Completed
  - `PkEFeFFQApAE` Q6 edge: at Finance Review EQ
  - `PkEFeFINasAC` Q6 low: at Trade + Category Review
  - `PkEFeJG6UpHv` Q1 update route: Draft
  - `PkEFeMqtymj9` Q5 aggregate parent: at Trade + Category Review
- **ZZ Probe Seq Process:** `PkEFeDZPbnD6` (ZPS-0001, at Review).
- **ZZ Probe Seq Form:** `PkEFeDVQhKME` (ZPF-0001), `PkEFeDXTCokc` (ZPF-0002).
- **ZZ Probe Promo Line:**
  - Q2 rows: `PkEFeKjVOyIl`, `PkEFeKjYmq40`, `PkEFeKjZaAMl`, `PkEFeKjZzKW9`
  - Q5 rows: `PkEFeMrXe_p0`, `PkEFeMra7dmJ`, `PkEFeMuqUQdY`
  - Q6b row: `PkEFeTBZsaLQ`
  - The Geolocation attempts created no rows.
- **ZZ Probe Board:** card `ZPB-0001` (Resolved).

**Not created:** no pages, nav changes, lists, integrations, connections or custom components. The app was not published. The app's `Home Page` predates this run (created 18:17Z; first probe write 18:43Z).
