# Rebase · Phases 0 and 1 (platform probes, configuration foundation)

**Approved:** D25–D36 (Thomas, "as recommended", 5 Oct). Lean scope list (D20 style), not a full-code plan.
**Design (binding):** `reference-app/analysis/design-v2.md` (gitignored; read it by absolute path:
`/Users/thomas/Documents/Kissflow Projects/POC/Promotion Management/reference-app/analysis/design-v2.md`), sections cited below.
**Review notes to apply:** `reference-app/analysis/check-v2.md` items 29–46 (retire keyed on reject note + Stage_Code, drafts, child
items, SoD on PG Person identity, presenter in every role queue, decision ids = D25+, timer defaults as assumptions, no customer
codes or currency in generic defaults).

## Binding rules (every task)
- Kissflow app `Promotion_Management_POC_A00` on the dev tenant (`.env` KF_*). Never delete anything in Kissflow; reject `[TEST]`
  items; leave the `ZZ` probe flows in place. Requests spaced ≥ 1.5 s (Cloudflare; 429 after ~18 batch creates → wait 5 min).
- The reference customer's app is never touched (its keys are being revoked; never read `.env.reference`).
- **No customer-identifying content** anywhere in code, data, docs or commits: no company, person, principal or brand names from
  the reference, no its currency, ERP posting keys, internal acronyms or dataset names as product defaults. Our fictional cast
  (Crescent Bay, Halden, Palmgate…) stays.
- Code computes, AI explains; AI teal only for AI; Rules chip neutral; no dead controls; money via `formatAed`; Dubai time.
- Existing behaviour keeps working: all 9 acts, all Vitest and Playwright specs stay green in Phase 1 (no process graph changes).
- Commits: `git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.
- App work: main checkout `app/`, branch `phase-2-ui`. Backend work: worktree `../Promotion Management-backend`, branch `phase-3-backend`.

## Phase 0 · Decisions and platform probes
- **P0.1 Decisions** — done: DECISIONS.md D25–D36.
- **P0.2 Probes** (design §7) in new `ZZ` probe flows, with the existing harness `tooling/kf/probe/` (ir.mjs, lib.mjs, 00-apply.mjs,
  q1–q11 as patterns). Run as the API user (an admin member of every role — note where that weakens a conclusion):
  - P2 write ReadOnly / Hidden fields at Start and at later steps (SDK not available headless → REST as the assignee);
  - P3 field-based assignee (User and MultiUser field resource): authoring through our engine (a new verb if needed), routing,
    blank field skips the step, Field + AppRole together;
  - P4 overdue twin: step SLA from a value; a conditional twin step entered on `SLA_Breached = Yes` at submit;
  - P6 parallel branches (multi-select decision) and goto/loop back to an earlier step, through our engine;
  - P7 Reject enabled on a step: reject with "[RETIRED]" keeps the record (status Rejected, out of inboxes); withdraw by initiator;
  - P8 desk check: the field type-change list against design §2 (no live writes);
  - P9 dataform self-reference (Parent_Chain → same flow) and MultiSelect writes;
  - P10 per-step permission enforcement: a write outside a step's permission is refused, naming the fields.
  - P1 and P5 (non-assignee moves, reassign) need a second non-admin user Thomas has not provided yet: record them as
    **pending**, with the design's fallbacks (M2 hand-off; delegation applies to new resolutions) as the working assumption.
  - Output: `research/14-rebase-probes.md` (each probe: method, evidence, verdict, fallback chosen) + the probe scripts, committed.

## Phase 1 · Configuration foundation (no process graph changes)
**T1.1 Backend IR** (design §2.1 rows 12, 20–31, 36–37 and §3): add the configuration dataforms — PG Legal Entity, PG Sales Unit,
PG Activity Type, PG Approver Directory, PG Delegation, PG Notification Rule, PG Notification Log, PG Stage Map, PG Tax Class,
PG GL Account, PG Posting Rule, PG Principal Margin, PG Dispute Route — and the field additions on PG Principal, PG Retail Partner
(→ Customer Account fields), PG Brand / PG SKU, PG Mechanic, PG Authority Matrix (→ Approval Rule fields; new field ids where a type
changes, old fields hidden, never deleted), PG Policy, PG Person; new lists. Grants: Admin writes all config; internal roles read.
Validate offline with the engine; apply to the live app additively (new flows created; existing flows field-additive only), read
back, regenerate the app's `src/services/kissflow/blueprint.json` (`npm run kf:blueprint`) and `plan-counts.json`. Commit.

**T1.2 App core** (design §3.2–3.8, §4 routing/tax/posting rows):
- Domain types for every config collection; seed world rows (generic defaults, §3.7; three presets §3.2; ~20 directory rows over
  our fictional cast; stage map rows for the activity codes §2.3/§3.4; 22 notification rules; 8 dispute routes; tax classes;
  GL accounts; posting rules; principal margins; policy keys §3.6). `SEED_VERSION` bumped; integrity checks extended.
- Engines in `src/domain/engines/` (pure, barrel export, purity test): `routing.ts` (`approvalLevels(rules, item)` with strictest-
  mode-wins, `resolveApprovers(...)` per §3.3 steps 1–8 incl. delegation, SoD on PG Person identity, noMatch Block/Fallback/Skip,
  escalation fallback chain, explanation, hash), `tax.ts` (per-line tax, base/gross), `posting.ts` (the 4-document split §3.5,
  zero lines omitted, recovery rule incl. fund check NA when the fund module is off), `configChecks.ts` (directory validation,
  coverage, SoD and catch-all reports, simulator). Unit tests with real seed numbers, incl. the §3.3 worked example (de-identified)
  run on fictional data.

**T1.3 Services** — reads and writes for every config collection through the Services contract (demo store and Kissflow:
`flows.ts`, `forward.ts`, `inverse.ts`, writer, blueprint), retire-not-delete, an Activity Log row per write; contract suite cases.

**T1.4 Configuration hub UI** — Admin › Configuration (design §3.1, §5 Admin row): editors for approval rules (preset switcher with
a diff view), approver directory (with the "who would approve this?" simulator and the coverage / SoD / catch-all reports),
delegation, notification rules, activity types, stage map (relabel levels), finance mapping (tax, GL, posting rules, margins),
policy timers (dirty-save), legal entities and sales units; Masters editable. Accessible, OKLCH tokens, no dead controls.
e2e: `config.spec.ts`, `routing-simulator.spec.ts`; sweep and all legacy specs green.

**T1.5 Live seed + gate** — config rows into the live app (seed export → payloads → seed-live, only the new flows), `kf:check`
(integrity 0), `kf:contract --apply` (new write cases), typecheck, Vitest, Playwright, build, no-key/secrets checks, redeploy.

**Demo at the end of Phase 1:** relabel levels; edit the directory; the simulator explains its choice; the coverage report flags a
gap; posting preview on a sample; all 9 legacy acts still work.
