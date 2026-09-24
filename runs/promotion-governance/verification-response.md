# Verification response — Phase 4 gate close

- **Inputs:**
  - `verification.md` (kf-verifier: 3 Critical, 7 Important, 8 Minor, 6 ratchet classes)
  - `coherence.md` (kf-coherence-critic)
- **Branch:** `phase-3-backend`, 2026-09-25
- **Rulings:** implemented as the controller directed; each has an "accepted by controller" entry (GATE-01 … GATE-08) at the end of `decisions.md`.
- **Nothing was applied to Kissflow.** The only calls were read-only GETs from the runner's dry-run smoke test.

**Legend:**
- **fixed:** changed in the IR or the tooling in this commit.
- **waived:** accepted with a recorded reason.
- **deferred:** owner and trigger named; not blocking the Phase 5 apply.

## Re-run evidence after the fixes

| Command | Before | After |
|---|---|---|
| `node engine/cli.mjs validate runs/current/app-spec.json` | 0 errors, 2 warnings (`AUTO_SELF` ×2) | **0 errors, 0 warnings** |
| `node engine/cli.mjs verify runs/current/app-spec.json` | 0 errors, 3 warnings | **0 errors, 1 warning** (`NO_PAGES`, expected under ARCH-21) |
| `node engine/cli.mjs gate runs/current/app-spec.json` | exit 1: 13 `FORM_NO_UI`, 192 `PERM_INERT` | exit 1: 13 `FORM_NO_UI` + 1 `AUTOMATIONS_MISSING`; 198 `PERM_INERT` + `NO_PAGES` (all waived, GATE-06) |
| `node engine/cli.mjs build … --no-pages --out <scratch>/kf-build-out` | 309 artifacts, 2 integrations, 2 `ORPHAN_ENTITY` | **8 roles, 55 lists, 31 forms, 5 processes, 1 case + caseflow, 212 permissions, 0 integrations; 0 errors, 0 warnings** |
| Compiled-blob check (scratchpad `check-build.mjs`) | — | See below |
| `node tooling/kf/apply-v1.mjs --dry-run --offline` | — | 8 roles, 55 lists (259 items), 37 flows (31 Form, 5 Process, 1 Case), 212 grants, 5 step-permission targets, 0 automations |
| `node tooling/kf/apply-v1.mjs` (online dry-run, read-only GETs only) | — | Pre-flight scanned 1750 account flows: **0 conflicts**. Plan: 37 flows create, 55 lists create, 8 roles create; API user `UsATUIj4RC2p` via `api/verify` (member of 0/8, since the roles do not exist yet). 150 GETs, **55 Cloudflare challenges** (see the rate-limit risk below) |

**Compiled-blob check results:**
- PG Dispute's first field is `Dispute_Title` (Text, Required), and there is no Summary field.
- The caseflow sends Resolved and Written Off to `[Reopened]` only.
- 0 integration artifacts.
- 0 AutoFill QueryDefinitions.
- `fixComparisonCategory` re-homes 1 node (PG Claim `Write_off_Amount > 0` becomes `>:Number`). The two `Authority_Required = 1` conditions stay `=:Boolean`, as they are proven to work. All 3 conditions are covered.
- Mandatory Permission entities: Promotion 2, Plan Change 2, Claim 1.
- Permission entities per process: Promotion 1093, Claim 166, Claim Pack 136, Plan Change 95, Envelope Request **85** (81 + 4: the new `Envelope Allocation` field on 4 activities).
- The Envelope Allocation QueryDefinition points at `PG_Envelope_Allocation_A00`, LookupField `Allocation_Title`, with no AutoFill.
- PG AI Settings has no `Secret Value` field.

**Rate-limit risk for the Phase 5 apply.** Cloudflare now challenges this IP about once every 3 requests, even at 4 requests per second. The paced dry-run needed about 18 minutes for 150 GETs. The mock rehearsal shows `--apply` makes about 1,300 requests, so at the current throttle it would take hours.
- **Recommendation:** re-check with one GET first, and run `--apply` only once challenges have stopped; raise `--gap` (for example 1000 ms) if they reappear.
- **Safety:** the runner pauses on each challenge and aborts after 4 in a row. Every step can be re-run: pre-flight reclassifies what already exists as an update.

## Critical

| # | Finding | Status | Where |
|---|---|---|---|
| C1 | PG Dispute ships with no title (applyIR replaces `Model::Field`) | **fixed** | Required Text `Dispute Title` is the first PG Dispute field (never "Summary"): `tooling/kf/gen-data-slice.py` → `slices/data.json` → `app-spec.json`. DATA-06 is revised and ARCH-11 amended in `decisions.md`. The architecture build-order note now says applyIR plus the authored title |
| C2 | The IDP and Gemini showcases cannot be built and leave junk integrations | **fixed** | `automations: []`. All three entries (including the external dispute notify) moved to top-level `integration_notes` with `channel: "builder"` and exact `manual_steps` (connections with Thomas's keys, build inactive, choose native or agent path, re-audit). Done in both `app-spec.json` and `slices/automations.json`. `apply-v1.mjs` strips automations again and refuses any integration artifact (GATE-01) |
| C3 | Step field permissions stay unlinked unless the runner opts in | **fixed (runner)** | `tooling/kf/apply-v1.mjs` step 5 always calls `fixStepPerms` (now also doing the comparison re-home in the same draft PUT; `tooling/kf/apply-ir.mjs`). It then reads back through the new `stepPermsStatus()` and fails loudly if back-refs are 0 or fewer than the Permission entities, if a Boolean `> < >= <= !=` node remains, or if the live count is below the compiled count. Only then does it publish and read back again. It uses a fresh state dir `runs/current/apply-state/` |

## Important

| # | Finding | Status | Where |
|---|---|---|---|
| I1 | Routing helpers have no default and no Mandatory guard | **fixed** (Mandatory); **default not possible** | `field_permissions` in `slices/workflow.json` and `app-spec.json`:<br>• PG Promotion Build and PG Plan Change Change Request: `Authority Required` and `Required Authority Level` = Mandatory.<br>• PG Claim Validation: `Write-off Amount` = Mandatory.<br>The engine emits no DefaultValue, so no `default` key was added (GATE-02). **Deferred:** the blank-vs-0 submit smoke test, one per process, to the Phase 5 post-apply checks |
| I2 | The grant pass races itself; failures are partly silent | **fixed (runner)** | applyIR gets `permissions: []`, so there is no `pMap(…,5)` grant race. `apply-v1.mjs` steps 7–8:<br>• sequential member/batch plus report View and formview Viewer, with status checked and 423/429 retried by `client.mjs`;<br>• a read-back audit of every flow's members and report members against `permissions[]`;<br>• one sequential regrant pass, then a re-audit;<br>• mismatches go to `apply-report.json` with exit 1.<br>Formview members are status-checked at write time and not read back, because the member GET is unverified |
| I3 | Envelope positions are writable only by Commercial Finance | **fixed** | Trade Marketing and Claims Analyst are Editable on PG Support Envelope and PG Envelope Allocation: permissions, `security.matrix` and `security.agent_sessions.envelope_positions`, in `app-spec.json` and `slices/security.json`. The flow-level-write trade-off is recorded (GATE-03) |
| I4 | Pure process readers (Executive, Field Merchandiser) probably have no REST read path | **deferred** | Owner: kf-architect. Trigger: before Phase 6, probe `myitems` with a single-role Executive and Field Merchandiser test user. If the result is empty, pick a services read model, process Admin, or presenter-only views. Nothing in the backend shape blocks this |
| I5 | Gate blocks on 13 `FORM_NO_UI` | **waived** | GATE-06 waives `FORM_NO_UI`, `PERM_INERT`, `NO_PAGES` and the new `AUTOMATIONS_MISSING` (caused by C2). The seeding condition stays: the 13 Admin-only flows are seeded as Admin and read back as the seeding step's exit criterion |
| I6 | No account-wide name pre-flight; applyIR adopts collisions | **fixed (runner)** | `apply-v1.mjs` step 1 checks every flow by exact id (`GET …/{id}/draft`) and every list by exact id (`GET /flow/…/list/{id}`):<br>• 404 means free;<br>• this app plus the same name means update in place;<br>• another app, or the same name under another id, means **abort before any write**.<br>All names are also diffed against the whole account (explore returns all 1750 flows in one page). After applyIR, every flow is read back for owner and name, so an adopted or renamed flow fails the run |
| I7 | PG AI Settings is Admin-only but agents must read it | **fixed** | ReadOnly for the 6 internal roles (6 new grants; 206 → 212). No secret is stored there until O2: the `Secret Value` field was removed, the description and rationale were rewritten, and `security.admin` was updated. The counter and self-test writes stay Admin-only; the usage cap for single-role sessions derives from PG AI Output / PG Agent Run rows (**deferred** to the services build). O2 is added as open question 9 (GATE-04) |

## Minor

| # | Finding | Status | Where |
|---|---|---|---|
| M1 | Case prefix `DSP` is ignored; cards will be `PGD-` | **fixed** (accepted PGD) | `forms[PG Dispute].prefix` and `architecture.flows` set to `PGD`; notification templates changed to `{PGD-n}`; ARCH-11 amended |
| M2 | Terminal dispute statuses compile with free movement | **fixed** | Added `Resolved → Reopened` and `Written Off → Reopened` (the system status), so the compiled OutwardStatus is `[Reopened]` for both. WF-05 amended |
| M3 | The guard's blocked Kanban page makes the CLI exit 1 | **fixed (runner)** | `apply-v1.mjs` treats `board page …` errors as expected under ARCH-21 (`expectedErrors` in the report). No caseview is created; the Custom UI renders the board |
| M4 | Forward references could publish before their targets | **fixed (runner)** | `apply-v1.mjs` re-runs applyIR once automatically when errors remain. Published flows are hash-skipped and ids come from `id-map.json`. It fails if errors persist |
| M5 | Reference fields whose writers cannot read the target (external and Approver sessions) | **deferred** | Owner: kf-security-designer with the services build. Default: services leave these references unset in those sessions. Granting externals more reads would widen the SEC-02 exposure, so no grant was added |
| M6 | `engine/slice-ir.mjs --for verify` omits `automations` and `lists` | **deferred** | Engine change (vendored `engine/`). Owner: engine maintainer / plugin upstream |
| M7 | The PG Promotion draft (289 KB, about 2,186 entities after back-refs) is the largest PUT so far | **deferred** (contingency) | If the fixStepPerms PUT 413s, move the Settlement and Review caches off the header (DATA-04). The runner stops at the C3 gate with the status in the report |
| M8 | Boolean REST writes unprobed; ZZ Probe clutter | **deferred** | Include a Boolean write in the Phase 5 post-apply smoke test. ZZ Probe flows and role are left untouched (the runner only touches IR ids); Thomas decides cleanup |

## Ratchet (new `checkGateIR` classes)

| # | Class | Status |
|---|---|---|
| 1 | CASE_TITLE_DROPPED | **deferred** to the engine maintainer. The case is covered in this IR by C1 |
| 2 | AUTOMATION_UNBUILDABLE | **deferred** (engine). Covered here by C2 and by the runner's refusal of integration artifacts |
| 3 | CONDITION_FIELD_UNGUARDED | **deferred** (engine). Covered here by I1 (Mandatory) |
| 4 | CASE_PREFIX_IGNORED | **deferred** (engine). Covered here by M1 |
| 5 | TERMINAL_STATUS_FREE_MOVE | **deferred** (engine). Covered here by M2 |
| 6 | Custom-UI mode for the gate | **deferred** (engine). Waived here by GATE-06 |

## Coherence critique

| Item | Status | Where |
|---|---|---|
| `AUTO_SELF` ×2 (same-flow automations unconfirmed) | **fixed** | Gone with C2: no automations are applied, and the builder steps in `integration_notes` are human-built and inactive |
| J-CF2 / J-CF4: envelope request cannot name its allocation (open question 8) | **fixed** | `PG Envelope Request.Envelope Allocation` Reference, lookup `Allocation Title`, AutoFill off, Request section (GATE-05). Open question 8 is marked resolved |
| J-CF4 / Act 6–7: live envelope recompute service | **deferred** | UI/services build before demo rehearsal (as the critic ruled). I3 now gives Trade Marketing and Claims Analyst sessions the write rights it needs |
| External-party isolation is UI-only (HIGH, accepted for the POC) | **deferred** (carried forward) | SEC-02 is unchanged. It needs a named acceptance test (log in as Retail Partner; no other party's data through any surface, ⌘K or copilot). Owner: kf-security-designer + kf-acceptance |
| PG Person readable by externals | **waived** (POC, fictional cast) | `security.pg_person_exposure`, unchanged |
| Re-run the gate after `pages[]` is lowered | **deferred** | kf-experience-designer. The page-derived findings are waived until then (GATE-06) |

## Tooling changes in this commit

- **`tooling/kf/client.mjs`:** retries 5xx only for GET. POST, PUT and DELETE retry only on 423/429 (final-review ruling). Residual: the vendored engine client used inside applyIR still retries writes on 429/502/503/504 (never on 500). It is left as vendored; the runner's own writes go through `client.mjs`.
- **`tooling/kf/apply-ir.mjs`:**
  - `skipListItems` option: PASS 1b does not re-POST lists the caller already wrote and read back.
  - `fixStepPerms({ fixComparisons })`: back-refs and the comparison re-home in one PUT.
  - New read-only `stepPermsStatus()`.
  - The probe runner (`probe/00-apply.mjs`) is unaffected.
- **`tooling/kf/apply-v1.mjs` (new):** dry-run by default, plus `--apply` and a read-only `--audit`.
  - **Pacing:** every request the process makes is paced, the engine's included, by wrapping global `fetch`: at least 250 ms between request starts (`--gap`). A Cloudflare challenge page (`429 Just a moment…`) pauses all traffic for 20 s × the consecutive count and aborts after 4 in a row; every step can be re-run.
  - **Why the pacing:** the first online dry-run went 4-wide, unpaced, and drew those challenges on this tenant after about 50 GETs. The challenge state then persisted for a while even at 4 requests per second.
- **Offline rehearsal of `--apply`:** run against an in-memory Kissflow mock (scratchpad `mock-kf.mjs`, loaded with `node --import`, which replaces `fetch`; nothing leaves the machine).
  - **Clean run:** 1,320 requests, exit 0.
  - **Flows:** 8 roles created, 55 lists read back, 37 flows created and published. The only error was the expected board-page error.
  - **Step permissions:** PG Claim comparison patched; linked 85/85, 1093/1093, 95/95, 166/166 and 136/136 before publish.
  - **Grants:** 212/212, with injected 423s retried. The audit found 0 mismatches.
  - **API user:** in all 8 roles.
  - **Untouched:** 0 writes to ZZ or foreign flows.
  - **Conflict run:** a foreign `PG_Policy_A00` and a foreign "PG UOM" list made it abort in pre-flight with 0 writes.
