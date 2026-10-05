# 14 — Rebase platform probes (P0.2), 2026-10-05

These are live answers to the platform questions in design v2 §7. Every write went into `Promotion_Management_POC_A00` on the dev tenant, into **new** flows named `ZZ Rebase …`. No PG flow was touched, and nothing was deleted, archived or turned on. Test items are titled `[TEST]`. They are rejected, withdrawn or left where they stopped, never deleted. The ZZ flows stay in place.

- **How it was run.** `tooling/kf/probe/p0-apply.mjs` builds the flows with the engine through `apply-ir.mjs` (which reuses the app and blocks page, nav and app-publish writes). It then adds what the engine cannot author with the new **`tooling/kf/workflow-ext.mjs`**, and publishes. There is one script per probe (`p2-p10-p7-perms.mjs`, `p3-field-assignee.mjs`, `p3b-blank-condition.mjs`, `p4-overdue-twin.mjs`, `p6-loops.mjs`, `p8-typechange.mjs`, `p9-dataform.mjs`). The scripts are re-runnable, and item ids are kept in `tooling/kf/probe/state-rebase/items.json`.
- **Pacing.** `rebase-lib.mjs` throttles every HTTP request in the process, the engine's included, to at least 1.5 s apart. A 429 is held for 60 s and re-sent. No 429 occurred.
- **Evidence.** `tooling/kf/probe/evidence/rebase-*.json` records the status, error type, code, message and `request_id` prefix of every call, with read-backs. It holds no secrets.
- **Identity.** Everything ran as the API user (the product owner's admin account), who is an app admin and the only member of `ZZ Probe Role`. Wherever being an admin could flatter a result, the verdict says so. `ZZ Rebase Empty Role` has **no members**, so a task that reaches the API user through it can only have come from a field.
- **Not available headless.** There is no ordinary-user SDK session here, so "as the assignee" means the REST assignee routes the Custom UI's writer already uses.

## Verdicts at a glance

| # | Probe | Verdict | Build uses |
|---|---|---|---|
| P1 | Non-assignee moves | **PENDING** (needs a second, non-admin user) | Working assumption: **M2 prompted hand-off** (design §2.5); M3 native integration for production |
| P2 | ReadOnly / Hidden fields written at Start | **REFUSED on update, LEAKY on create.** The Start update route refuses ReadOnly and Hidden fields with `400 050313`, naming them. **Create accepts ReadOnly values** and **silently drops Hidden ones** | **F1: Editable at Start** (D22 precedent), plus re-verification, the hash and the tamper anomaly; control fields at later steps stay ReadOnly or Hidden (enforced) |
| P3 | Field-based assignees | **WORKS** (User, MultiUser, `_created_by`, Field + AppRole), with two rules: a **blank field refuses the submit** (`400 050501`) instead of skipping the step, and the skip condition `NOT(ISBLANK(field))` needs the function-category fix | Field assignees on L1–L4, the twins, CXL_L3, the dispute steps and ACT.CANCELLED, each with a `NOT(ISBLANK(<approver field>))` condition |
| P4 | Overdue twin | **WORKS** for (a) the SLA from a value and (c) the twin on `SLA_Breached_L1 = "Yes"`. (b) Native breach only marks a deadline: no move and no flag. (d) Not created | Native step SLA from `sla.approvalDays`; the twin entered by an assignee submit (**F2**: the Deadline Shepherd in the presenter's session); **F1** native integration is production |
| P5 | Reassigning open tasks | **PENDING** (needs a second user) | Working assumption: **F1**, delegation applies to new resolutions; Admin reassigns natively |
| P6 | Parallel branches + goto loop | **WORKS**: a multi-select drives the branches, the goto loops back, and native send-back works. `HAS()` needs the function-category fix | GotoTask loops as designed (FIN loop, P_DISPUTE → P_ACCEPT, APPROVED → L1); send-back stays for ad-hoc rework |
| P7 | Retire and cancel endings | **WORKS.** A Hidden Reject is **enforced over REST** (`400 050312`). A shown Reject with "[RETIRED]" ends the item **Rejected**, keeps the record and the note, and takes it out of the in-progress list. Withdraw by the initiator works. A field assignee can reject | Reject hidden on business steps and shown on ACT.CANCELLED; retire = reject with "[RETIRED]"; withdraw for initiator pull-backs |
| P8 | Field type-change list (desk) | **LIST READY.** 4 named changes are confirmed in the blueprint. The §2 tables show 1 nominal change (`Hold_Reason`), which we keep as is | New field ids for the 4; old fields Hidden, never deleted |
| P9 | Dataform self-reference + Multiselect | **WORKS.** An off-list multi-select value **silently clears** the field (`200`) | `Parent_Chain` as a self-reference (no Text fallback); services validate multi-select values against the list before writing |
| P10 | Per-step permission enforcement | **ENFORCED.** Writes outside a step's rights are refused with `400 050313`, naming every offending field. A mixed write lands nothing (no partial write) | Per-step rights as designed; services check first, so users see a clear message |

## Engine gaps found and patched in tooling (not in the engine copy)

App Agents engine 1.6 authors only AppRole assignees. It has no goto, no step SLA and no per-step buttons, and it stamps `NOT` / `ISBLANK` / `HAS` with categories the runtime cannot dispatch. **`tooling/kf/workflow-ext.mjs`** is a post-build draft transform plus `patchProcess(id, ext)` (GET draft → transform → PUT → publish). It writes the shapes Kissflow itself stores, which were read from the reference app's exported process metadata:

| Verb | Stored shape | Proven by |
|---|---|---|
| `assignees` | `Resource{ValueType:"Field", Field, DisplayValue, Activity}` in `Activity::Resource`, plus the `Field::Resource` back-ref. AppRole entries are kept unless `replace` is set | P3, P4 |
| `gotos` | `Activity{NodeType:"GotoTask", Goto:<target>, Activity::Expression}` after the anchor in the same ProcessDef, plus the target's `Goto::Activity` | P6 |
| `sla` | `SLA{ActivityDefaultSLA, SLA::Expression}` in minutes (`SLA_Days * 60 * 24`), linked from `ActivityDefaultSLA::SLA` | P4 |
| `buttons` | A Button column (`Reject`, `Send back`, `Reassign`, `Withdraw`) in `Button::Row`, plus a per-step `Permission{Permission:"Hidden"}`. No permission means the button is shown | P7 |
| `conditions` | Replaces a step condition (compiled by the engine's `compileFormula`) | P3b |
| always: `fixFunctionCategories` | `NOT` → Category `Boolean`; `AND`/`OR` → `Logical`; `ISBLANK`/`HAS` → the operand's category (`User`, `UserList`, `StringList`, `String`, …); DataType `Boolean`. The engine emits `Logical`/`String`, and every submit into such a step fails with `400 01088 "Function is not implemented"` | P3b run 1 vs 2, P6 run 1 vs 2 |
| always: back-refs + comparisons | `Column::Permission` back-refs (field, section and button columns) and `patch-comparisons.mjs` | — |

Offline test: `node --test tooling/kf/workflow-ext.test.mjs` → 5/5. **Follow-up for T1.1:** `apply-ir.mjs`'s draft-PUT interception applies the comparison fix but not yet `fixFunctionCategories`. Wire it in before any PG condition uses `NOT`, `ISBLANK` or `HAS`.

---

## P1 — A non-assignee moves an item: PENDING

**Why pending:** the API user is an admin and a member of every role, so it cannot stand in for a non-assignee. The product owner has not yet provided the second, non-admin user (design §7: "Nothing in this plan creates accounts"). **Working assumption for the build:** M2 prompted hand-off, which collapses to M1 in the demo because the presenter holds every slot. M3, native integrations with "Update an item" + "Approve", is the production path. **What we do know:** create and submit at Start by the creator works over REST. This was seen on all 23 process items created here, and it covers bulk import, retroactive creation and the Rebate Accruer (design §2.5: no move needed).

## P2 — Writing ReadOnly / Hidden fields at Start

**Method.** On `ZZ Rebase Perms` the Start step marks `Level_1_Approver` (MultiUser), `Routing_JSON` and `Stage_Code` as ReadOnly, and `Routing_Hash` and `Control_Flag` as Hidden. We tried (1) a create carrying one such field at a time, (2) the Start update route of a draft, one field at a time, and (3) a mixed write. Each attempt was read back. Evidence: `rebase-p2-p10-p7.json`.

| Attempt | ReadOnly at Start | Hidden at Start |
|---|---|---|
| Create `POST /process/2/{acc}/{P}` with the field | **200, value stored** (`Level_1_Approver`, `Routing_JSON`, `Stage_Code` all read back) | **200, value silently dropped** (`Routing_Hash`, `Control_Flag` read back null) |
| Start update `POST …/{item}/{aiid}` | **400 `PermissionDeniedToUpdate` 050313**, names the field; nothing stored | same 400, names the field |
| Mixed `{Header_Note, Routing_JSON, Routing_Hash}` | 400 naming `Routing_JSON` and `Routing_Hash`; `Header_Note` **not** stored either (no partial write) | — |

**Verdict.** The update route enforces the expected refusal. The create path does not enforce ReadOnly (a gap) and swallows Hidden. **Weakness:** this ran as an admin API key, and an ordinary user's SDK `createItem` may behave differently.

**Fallback chosen: F1, approver and routing fields Editable at Start** (D22 precedent). The reason: routing must re-run on every resubmit, after an L1 scope edit and after a principal return, and all of those go through the update route, which refuses ReadOnly fields. "ReadOnly at Start, written at create" would work only for the first submit. The mitigations stay: re-verification at every approval, the routing hash, the tamper anomaly and negative tests. Control fields written at later steps (Activity_Cancelled, Claim_Source, Stage_Code, Level_n_Approved_By) are ReadOnly or Hidden where the step's actor must not set them, and P10 proves that is enforced. Where an M2 hand-off needs the assignee to write them, they are Editable at that step (design §2.5, "Control-field risk").

## P3 — Field-based assignees

**Method.** `ZZ Rebase Field Assignee` has these steps: Field user step [`L1_Approver`, User] → Field multi step [`L2_Approvers`, MultiUser] → Field plus role step [`ZZ Rebase Empty Role` + `L1_Approver`] → Initiator step [`_created_by`] → Conditional field step [`L3_Approver`, when `L3_Required = "Yes"`] → Blank field step [`L3_Approver`]. Each item was walked by submitting its open step, and the assignees were read from `_current_context[]._context_assigned_to`. Evidence: `rebase-p3-field-assignee.json`, `rebase-p3b-run1-engine-not-isblank.json`, `rebase-p3b-blank-condition.json`.

| Check | Result |
|---|---|
| User field → assignee | `Field user step → [API user (User)]` |
| MultiUser field → assignee | `Field multi step → [API user (User)]` |
| Field + AppRole on one step | `→ [ZZ Rebase Empty Role (AppRole), API user (User)]`. The role has no members, so the API user came through the field |
| `_created_by` (initiator) | `Initiator step → [API user (User)]` |
| Text condition `L3_Required = "Yes"` (as the engine emits it) | `"No"` skips the step; `"Yes"` runs it (items p3a / p3b) |
| **Blank field, no condition** | Submit into the step → **400 `ValidationExceptions` 050501 "There is no assignee for the next step Blank field step"**. The item stays where it is (p3a at Initiator step; p3c at Start: "…for the next step Field user step") |
| Condition `NOT(ISBLANK(L3_Approver))`, engine shape | Every submit into the step → **400 01088 "Function is not implemented"** |
| Same, after `fixFunctionCategories` | L3 set → the step runs (p3d2, assigned the API user); L3 blank → skipped and Completed (p3e2) |
| Two fields holding the same user (twin, P4) | Shown once in `_context_assigned_to` (de-duplicated) |
| **In-flight item after a republish** | p3a, stuck before the blank step, completed once the new condition was published. **Running items follow the latest published workflow** |

**Verdict: works.** The engine needed the `assignees` verb. The design's "a step conditioned on a blank field is skipped" is true only with an explicit condition, never implicitly.

**Build rule.** Every field-assigned step gets `NOT(ISBLANK(<field>))`, ANDed with the global rules (`Activity_Cancelled = "No"`, …), and is applied through `workflow-ext.mjs` so the categories are right.

**Pending with P1/P5** (one user only): with **two people** in one MultiUser field, do both see the task, can either complete it, and does the other copy close?

**Fallback if that fails:** F2, where the first person is the assignee and the others are shown as informed.

## P4 — Overdue twin

**Method.** `ZZ Rebase Overdue Twin`: Approval level 1 [Field `L1_Approver`, SLA `SLA_Days * 60 * 24` minutes] → Approval level 1 overdue [Field `L1_Approver` + Field `L1_Escalation`, when `SLA_Breached_L1 = "Yes"` (a Select)] → Approval level 2 → Done. Evidence: `rebase-p4-run1-twin-routing.json`, `rebase-p4-overdue-twin.json`, `rebase-p4-breach.json`.

| Part | Result |
|---|---|
| (a) SLA from a value | The open context carries **`ExpectedAt`**. `SLA_Days 1`: assigned `08:07:06Z` → ExpectedAt `2026-10-06T08:07:06Z` (+1 day). `SLA_Days 0.002`: `08:06:04Z` → `08:08:56Z` (+2.88 min). The deadline follows the field value exactly |
| (b) Native behaviour on breach | Read 5 min after the deadline: still at Approval level 1, same assignee, `SLA_Breached_L1` still "No", and **no breach key** anywhere in the item, its context or the admin read. Only `ExpectedAt` is in the past. Kissflow does not move the item. Whether it emails or notifies on breach is not visible over REST |
| (c) Assignee submit with the flag | Flag "No" → the twin is skipped → Approval level 2 → Completed (p4a). The assignee writes `SLA_Breached_L1 = "Yes"` (200), then submits → **Approval level 1 overdue** → Approval level 2 → Completed (p4b) |
| (d) Native integration on SlaBreached | **Not run.** Scripts create no connections or integrations. The reference shows the pattern in production; this stays a production item |

**Verdict.** (a) and (c) work, and (b) is a deadline marker only. **Chosen for the POC: F2.** The Deadline Shepherd compares `ExpectedAt` (or `sla.approvalDays`) with now, then sets the flag and submits in the presenter's session (M1). **F3**, soft escalation, applies on a multi-user tenant. **F1**, a native SlaBreached integration with Approve, is production.

## P5 — Reassigning open tasks: PENDING

The API user is the assignee everywhere, so (a)–(d) cannot discriminate without a second user. **Working assumption: F1.** Delegation applies to new resolutions only. Open tasks stay put, the delegate and Admin get a list, and Admin reassigns in the native UI. **Extra facts:** `_current_context` already exposes `_context_is_step_reassigned`, `_context_reassignments` and `_context_delegations`, so the UI can show a reassignment once one happens. The Reassign button can be shown or hidden per step with `workflow-ext` `buttons`.

## P6 — Parallel branches and goto loops through our engine

**Method.** `ZZ Rebase Loops`: Execution → Finance review [`Finance_Decision` Multiselect, `Rework_Code`] → Parallel { Proof rework [`HAS(Finance_Decision,"Insufficient proof")`] | Master data fix [`HAS(…,"Master data correction")`] } → **GotoTask "Back to finance review"** [`Rework_Code = 1`] → Posting approval → Done. Evidence: `rebase-p6-run1-engine-has.json`, `rebase-p6-loops.json`.

| Item | Path (each hop read back) |
|---|---|
| Run 1 (engine `HAS` shape) | The multi-select write is accepted (200). Submit at Finance review → **400 01088 "Function is not implemented"** on `HAS(…)` |
| p6a (after the fix) | {Insufficient proof, Master data correction}, code 1 → **both arms** open → submit one, the other stays → submit the second (join) → **goto → Finance review** (new instance) → {Send to posting}, code 0 → arms and goto skipped → Posting approval → **native send-back** to Finance review (`GET …/sendback/path` offered Request, Execution and Finance review; `POST …/sendback {Note,_id}` 200) → Finance review → Posting approval → **Completed** |
| p6b | {Insufficient proof}, code 0 → **only the proof arm** → no loop → Posting approval → Completed |

**Verdict: works**, with the `gotos` verb and the function-category fix. The send-back path lists only the steps the item has passed, not arms it skipped. **Build:** use real GotoTask loops for FIN → FIN, P_DISPUTE* → P_ACCEPT, APPROVED → L1 (revise) and the DED partial loop. The named fallbacks (send-back, fixed rounds) are not needed.

## P7 — Retire and cancel endings

**Method.** Reject was shown at Approval level 2 and hidden at Approval level 1 and Post approval through `buttons`; the publish returned 200. Each item was then read back. Evidence: `rebase-p2-p10-p7.json` (and Phase 3 `q11-reject.json`, which showed that a default step rejects).

| Check | Result |
|---|---|
| REST reject where Reject is **Hidden** (L1 and Post approval) | **400 `ButtonValidationError` 050312** "You cannot Reject this item as it is restricted at this step." The item stays InProgress |
| REST reject where it is **shown** (L2), note `[RETIRED] …` | `_status` **Rejected**. It was in `myitems/inprogress` before and is gone after, and it now appears in `myitems/rejected`. The **record is kept** (the admin read shows Title, status Rejected and no current assignee). `_note` keeps `{Type:"reject", Note:"[RETIRED] …", NotifiedBy}` |
| Reject by a **field** assignee (Field user step) | Rejected |
| Withdraw by the initiator, `POST …/{item}/withdraw {Note}` (item at L1) | `_status` **Withdrawn**. This confirms the writer's assumed route |
| Native inbox | There is no REST "my tasks" list (`mytasks` → 404 on GET, POST and `/list`), so "out of inboxes" is shown by the status, the empty assignee and the move between `myitems` views. The native inbox follows from the status |

**Verdict: works.** Hidden Reject is enforced even for an admin key. **Build:** Reject is hidden on business steps and shown only at ACT.CANCELLED (field `Cancel_Final_Actor`), so the UI rejects in that session with the reason. Retire = reject with "[RETIRED]" at a step where Reject is shown. Drafts are retired by re-titling, as designed, because a never-submitted draft cannot be rejected (live 050202, writer.ts). Withdraw covers initiator pull-backs.

## P8 — Field type-change list (desk check, no Kissflow calls)

**Method.** `p8-typechange.mjs` parses design §2.2–§2.10 (223 field rows) against the backend blueprint (`runs/promotion-governance/app-spec.json`, 37 flows), with the renamed flows mapped to their kept ids. It also checks the four candidates design §7 names. Evidence: `rebase-p8-typechange.json`.

| Flow (id kept) | Field | Blueprint | Design | Action |
|---|---|---|---|---|
| PG Retail Partner → Customer Account | `Retail_Group` | Text | `Customer_Group` Select | New field `Customer_Group`; hide `Retail_Group` at every step; reseed fills it |
| PG Authority Matrix → Approval Rule | `Mechanic` | Reference → PG Mechanic | Reference → PG Activity Type | New field `Activity_Type`; hide `Mechanic` (a reference target cannot change in place) |
| PG Authority Matrix → Approval Rule | `Required_Authority_Level` | Select (PG Authority Level) | Replaced by `L1_Mode` … `L4_Mode` (Select) | Four new fields; hide the old one and `Required_Authority_Level_Code` |
| PG Person | `Authority_Level` | Select (PG Authority Level) | Retired (positions live in PG Approver Directory) | Hide; no replacement on Person |
| PG Promotion → Trade Activity | `Hold_Reason` | Textarea | "Text" | **No change.** Textarea already holds a reason; re-typing it would only lose length |

All other design rows on existing flows are new fields (108) or keep their type. The six unresolved names are ADD flows (new, so they have nothing to change). The list is ready for T1.1.

## P9 — Dataform self-reference and Multiselect writes

**Method.** `ZZ Rebase Account` has `Parent_Chain` (Reference → **itself**) and `Suspected_Units` (Multiselect, list `ZZ Rebase Units`). The flow **published with the self-reference** (`rebase-p0-apply.json`: `Parent_Chain:Reference→ZZ_Rebase_Account_A00`, status Live). Evidence: `rebase-p9-dataform.json`. The first run's create echoes (below) are not in the file because the second run overwrote it, but its list read-back shows the same rows.

| Check | Result |
|---|---|
| Batch create chain row, `Suspected_Units: ["North","East"]` | 200; echo `["North","East"]` (`PkEJWDXYflYe`) |
| Batch create store row, `Parent_Chain: {_id: chain}` | 200; echo nests `{_id, Name, Account_Name:"[TEST] P9 chain"}` (`PkEJWDZIq0eT`) |
| Partial update `["South","West"]` | 200, read back `["South","West"]`; other fields kept |
| Off-list `["Nowhere"]` | **200, and the field reads back `[]`**. The write was accepted and silently **cleared the field** |
| List and single GET | Self-reference nested and resolved; multi-select as a string array |
| Process-side multi-select (`Finance_Decision`, assignee route) | 200 and read back (P6) |

**Verdict: works.** `Parent_Chain` is a real self-reference, so the `Parent_Chain_Code` Text fallback is not needed. **Build rule:** services validate every multi-select value against the list before writing, because Kissflow drops unknown values without an error.

## P10 — Per-step permission enforcement (live)

**Method.** One control item was walked through `ZZ Rebase Perms`, writing one field per request on the assignee route at each step and reading it back. Evidence: `rebase-p2-p10-p7.json`.

| Step | Allowed (200, stored) | Refused (400 050313, field named, nothing stored) |
|---|---|---|
| Approval level 1 (co-author) | Title, Amount, Header_Note, Remarks | Stage_Code (ReadOnly), Control_Flag (Hidden), Routing_JSON, Level_1_Approver; mixed `{Header_Note, Stage_Code, Control_Flag}` → refused, naming `Control_Flag, Stage_Code`; Header_Note **not** stored |
| Approval level 2 (Remarks only) | Remarks | Header_Note, Amount, Stage_Code |
| Post approval (read-only) | — | Remarks, Header_Note |

**Verdict: enforced, and atomic.** This held even for an admin key. **Build:** per-step rights as designed (L1 edits header and lines; L2–L4 Remarks only; POST_APPR read-only; control sections locked). Services check first, so users get a clear message rather than a raw 400. The contract suite (`kf:contract --apply`) can rely on 050313 naming the fields.

---

## Other findings
1. **Running items pick up a republished workflow** (P3: p3a). A workflow fix reaches in-flight items. It also means a broken condition breaks every in-flight item at that hop, so smoke-test a fresh item after every publish.
2. **The SLA deadline is readable:** `_current_context[].ExpectedAt`. The UI and the Deadline Shepherd can use it rather than recomputing it.
3. **There is no REST "my tasks" list** for processes. Queues come from `myitems` views plus `_current_context` (as today), or from SDK `getMyTasksItems` inside a session.
4. **The engine auto-creates an "All Items" report per process** for the granted role (seen in the apply log). It is harmless and left in place.

## Probe artefacts created (left in place)

**Role:** `ZZ Rebase Empty Role` `RoEJVq13wybc` (0 members). We reused `ZZ Probe Role` `RoEFeCnZtH6O` (member: the API user).

**Lists:** `ZZ_Rebase_Yes_No_A00`, `ZZ_Rebase_Decision_A00`, `ZZ_Rebase_Units_A00`.

**Flows** (all Live):

| Id | Type | Probes |
|---|---|---|
| `ZZ_Rebase_Perms_A00` | Process | P2, P10, P7 |
| `ZZ_Rebase_Field_Assignee_A00` | Process | P3, P7 (field-assignee reject) |
| `ZZ_Rebase_Overdue_Twin_A00` | Process | P4 |
| `ZZ_Rebase_Loops_A00` | Process | P6 |
| `ZZ_Rebase_Account_A00` | Form | P9 |

**Items:** every one is `[TEST]`, and the ids are in `tooling/kf/probe/state-rebase/items.json`.

- **Left at their stop points:**
  - P3: p3c (Draft), p3d and p3e (at Initiator step, from the failed run 1).
  - P4: p4c and p4d (at Approval level 1).
  - P6: run 1 (at Finance review).
  - The five P2 create probes (Draft).
- **Ended Rejected:** P7 s2 (retired at L2) and s5 (field assignee).
- **Ended Withdrawn:** P7 s3.
- **Completed:** the rest.

Nothing was deleted. No pages, nav, integrations, connections or app publishes were made. The guard blocked the engine's two role-membership PUTs (`blocked` in `rebase-p0-apply.json`), and the engine attempted no app-level writes in this apply.
