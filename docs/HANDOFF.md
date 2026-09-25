# Handoff — Promotion Governance

Status at branch `phase-2-ui`, updated 26 Sep (overnight hardening). Sources: `product/PHASES.md`, `DECISIONS.md` (D1–D23, D20 is
the lean-scope ruling), the phase reports under `.superpowers/sdd/`, and the backend worktree's
`runs/promotion-governance/` (read-only from here).

## Status by phase (per D20)

| # | Phase | Status |
|---|---|---|
| 0 | Research & planning | **Done.** |
| 1 | Product & experience design | **Done.** Storyline, per-role experience, AI/agent catalogue, design direction — all approved by Thomas 2026-09-24. |
| 2 | Product UI on demo data | **Done.** Every ★ and ◆ screen, the domain rules engines, the seed world, the guided demo + clock + reset, agents' rules logic on demo data, Playwright gate — built across plans 2A–2G. |
| 3 | Kissflow capability probes | **Done.** D15 recorded the live findings (line dataforms not child tables, SequenceNumber usable, Geolocation fails, no runtime aggregates, boards and grants work). |
| 4 | Solution blueprint | **Done.** D17: 37 flows, 8 roles, 690 fields (after the Phase 5 gap check), 55 lists, 212 grants. Verifier PASS WITH FIXES; coherence gate open with fixes; every storyline act mapped and seedable. |
| 5 | Backend build + seed | **Done.** Roles, flows, fields and grants applied and audited clean; D22 applied live; the full seed is live (5,599 rows, 34 flows verified, 0 field mismatches). Kissflow also holds 181 rows from the two live contract checks (nothing is deleted): the app leaves out the `[TEST]` records and every row pointing at one; only two "Updated the Claim Intake policy" log rows show (the policy itself is unchanged). |
| 6 | Connect UI ↔ Kissflow | **Done; the in-Kissflow role walk is Thomas's.** `kf:contract --apply` ran live 45/45 (25 Sep); the Custom UI is deployed (component `CCEFelgSnxqI`). The read-only live sweep (26 Sep) renders every page and story record on Kissflow data with the same story numbers as demo data. The presenter's data switch (Kissflow live / Rehearsal) and the honest Reset on live data landed on 26 Sep and are **not deployed yet**: `cd app && BUNDLE_AI_KEY=1 npm run deploy:kissflow -- --apply`. |
| 7 | AI features | **Done.** Merged into `phase-2-ui` at `08d248d`. 9 of 12 catalogued AI features are live on Gemini (`gemini-3.8-flash`); 3 stay labelled previews (forecast narrative, funds-risk "why", Budget Guardian's explanation) plus the retail partner's counter-photo, which is checked by a person on purpose (D19). |
| 8 | Agents | **Done, merged into Phase 7 per D20.** All 8 agents run in-page against whichever data source is loaded (demo or Kissflow) — the agent console, Run now, Run all and undo are live. Not yet run against a *fully seeded* live Kissflow backend, because Phase 5/6 aren't finished live. |
| 9 | External integrations | **Done, lite per D20.** Simulated ERP adapter + posting queue, e-invoice-style credit note, an in-house store map, and integration-ready tiles for calendar/FX/weather/maps (none actually connected). |
| 10 | Copilot & voice | **Copilot done; voice not built.** The Ask panel (8 typed tools, Gemini function calling, a numeric guard, charts, 2 confirmed actions, a Rules fallback) is live. Voice was scoped optional under D20 and Field Capture still reads "coming in the final pass." |
| 11 | Partner portal | **Dropped** (D20). |
| 12 | Native Kissflow integrations | **Documented, not built.** Two showcase automations (IDP claim autofill, Gemini evidence vision) are fully specified as inactive, builder-only steps (`integration_notes`, decisions GATE-01) — Thomas hasn't built them in the builder. Folded into the "final pass" with Phase 13 per D20. |
| 13 | Hardening & delivery | **In progress.** This document set (`DEMO-GUIDE.md`, `PRODUCTION.md`, `HANDOFF.md`) is part of the final pass. Per-role fit checks at 1280/390px and the de-brand name check (D13) were done incrementally through plans 2D–2F, not as one closing audit; accessibility and a full de-brand pass have not been run as a single gate. |

## Branches and worktrees

| Path | Branch | Holds |
|---|---|---|
| `Promotion Management` (main checkout, here) | `phase-2-ui` | The React app, domain engines, seed world, AI, copilot, integrations, the presenter/guided-demo layer, and this doc set. |
| `../Promotion Management-backend` | `phase-3-backend` | The Kissflow blueprint (`app-spec.json`), the `tooling/kf/` apply and seeding scripts, decisions, verification and seeding-plan records. Read-only from the main checkout. |

A third, temporary worktree (`../Promotion Management-ai`, branch `phase-7-ai`) held the AI feature work in
isolation while Phase 6 was being built in parallel; it was merged into `phase-2-ui` at `08d248d` and removed
afterwards (its `.env` copy went with it).

## Running it locally

From `app/`:

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at `http://127.0.0.1:5192`. |
| `npm test` | Vitest — 975 passing at this HEAD. |
| `npm run e2e` | Playwright — 139 passing at this HEAD. |
| `npm run typecheck` | `tsc -b`. |
| `npm run build` | Type-check, build, then `check-dist-secrets.mjs` (confirms none of the 4 `.env` secrets reached `dist/`). |
| `npm run zip` | Builds and packages `promotion-governance.zip` for Kissflow's Custom UI upload. Verified today: 1.74 MB, no key, `dist/` clean. |
| `npm run ai:check` | Spends real Gemini tokens (~$0.015) exercising all 9 live AI features once each, through a throwaway dev server and `/ai-proxy`. Needs `GEMINI_API_KEY` in `.env`. |
| `npm run copilot:check` | Spends real Gemini tokens (~$0.0073 for 3 questions) against the Ask panel's tools and function-calling loop. |
| `npm run kf:check` | Reads live Kissflow and reports row counts per flow against the plan, integrity errors, load time. Needs the Kissflow keys in `.env`. |
| `npm run kf:check -- --replay` | The same check, offline, against the seeding payloads instead of a live read. |
| `KF_LIVE=1 PG_PORT=5194 npx playwright test e2e/kf-live-sweep.spec.ts` | The read-only live sweep: every nav page of the 9 roles at 1280, the phone role at 390 and the story records, on demo and on Kissflow data, with the story numbers checked; page texts land in `test-results/kf-live-sweep/` for a diff. Needs a dev server on that port started without `KF_PROXY_WRITES`; it aborts any write itself. `KF_LIVE_REALTIME=1` walks at the real time instead of the design instant. |

## The exact commands for the live Kissflow steps

**Why these haven't run:** each one is either a bulk write (hundreds of sequential Kissflow calls) or a
change to live step permissions, and the session's permission system blocks unattended bulk writes and
permission changes — both need Thomas's own go-ahead, run by hand or approved interactively. Run them from
the paths shown, in this order.

### 1. D22 — make the 5 routing-helper fields Editable

```
cd app
node scripts/kf-d22.mjs              # dry run: must list exactly 5 entities, each "Mandatory"
node scripts/kf-d22.mjs --apply      # Mandatory → Editable, publish, read back
```

**What it does:** Kissflow refuses REST writes to a field marked Mandatory at a step
(`400 PermissionDeniedToUpdate`). This flips exactly 5 Permission entities — PG Promotion Build (Authority
Required, Required Authority Level), PG Plan Change Change Request (the same two), PG Claim Validation
(Write-off Amount) — to Editable, publishes, and reads the change back. It changes only those 5 entities;
never adds or removes one.

**Verify:** the dry run must list exactly 5 entities. If it doesn't, don't apply it — make the change in the
builder instead (open each flow's workflow → the step's field permissions → set each field to Editable →
publish). After applying: set the same 5 to `Editable` in the backend's `app-spec.json` and
`slices/workflow.json`, then run `cd app && npm run kf:blueprint` to regenerate the app's own copy of the
step permissions.

### 2. Full seeding

```
cd ../Promotion\ Management-backend
node tooling/kf/seed/seed-live.mjs                              # dry run: preconditions and live counts, read only
node tooling/kf/seed/seed-live.mjs --apply --gap 3000            # writes, paced 3 s apart
```

**What it does:** creates and walks all 5,599 seed rows across 34 payload files and 37 flows, in dependency
order (masters → money → process items walked step by step → lines → logs), reading every row back and
sampling field values against the seed. Only 130 rows are live so far (the earlier trial); this run picks up
from there.

**About 50 minutes, resumable:** roughly 934 requests (571 writes) remain at a 3-second gap. A ledger
(`seed/live-ledger.json`) is saved after every write, so a stop loses nothing — re-run the exact same command
and it skips rows already in the ledger, adopts any row that exists live but isn't in the ledger yet, and
resumes each process walk from wherever Kissflow says the item currently sits. If it stops on Cloudflare
challenges (exit code 3), wait about 15 minutes and run the same command again. **Never delete
`seed/live-ledger.json`** — it doubles as Phase 6's business-id ↔ Kissflow-item-id map.

**Verify:** check `seed/live-report.json` for per-flow created/failed/waiting counts, and confirm the final
read-back count reaches 5,599 rows with 0 field mismatches.

### 3. Read check

```
cd app
npm run kf:check
```

**What it does:** reads every flow live from Kissflow, counts rows per flow against `seed/plan.json`, and
reports integrity errors (target 0) and load time.

**Verify:** counts match the plan's 5,599 rows across every flow, 0 integrity errors, no unexpected mapping
warnings.

### 4. Write check — `kf:contract --apply`

```
cd app
npm run kf:contract                    # dry run: rehearses all 44 writes against a simulated Kissflow, D22 applied
npm run kf:contract -- --apply         # LIVE: every write once, on [TEST] records
```

**What it does:** starts its own dev server with `KF_PROXY_WRITES=1`, exercises every one of the app's 44
write methods once against live Kissflow (calls paced 400 ms apart by default, `--gap <ms>` to change it),
reads every write back, rejects (never deletes) any `[TEST]` process item still open at the end, and finishes
with a fresh read that confirms none of this run's `[TEST]` data shows in the app's normal world.

**Verify:** open `app/test-results/kf-contract-report.json` — every one of the 44 writes should report ok
(the offline rehearsal already showed "45 of 45 steps ok, nothing left open, nothing leaks into the World";
the live run should match).

### 5. Deploy the Custom UI

```
cd app
npm run deploy:kissflow                                  # dry run: build + zip + checks, read-only look at the component
npm run deploy:kissflow -- --apply                        # uploads and publishes, in place or creates the first component
BUNDLE_AI_KEY=1 npm run deploy:kissflow -- --apply         # only if the Gemini key should ship in this build (D21)
```

**What it does:** builds the app, runs the secrets check, zips `dist/` (1.74 MB today, default build, well
under Kissflow's 5 MB ceiling), then either updates the existing Application component in place (upload →
trigger → poll → publish) or, if none exists, turns Custom UI on and creates one named "Promotion
Governance." Stops and lists components if more than one already exists. Never deletes a component.

**Verify:** open `https://<KF_DOMAIN>/view/application/Promotion_Management_POC_A00/ui`. From the presenter
menu, open `/dev/kf` — run the body-encoding probe once, check the transport and the signed-in user's roles,
and check "Last writes" after a first action. Walk the storyline once and record the steps. The presenter
must be a member of every step's role (Commercial Finance, Approver, Principal, Retail Partner, and so on) —
add them to the same roles the seeding API user already holds, since SDK calls act as the signed-in user.

## Open items

- **The ZZ probe flows are kept on purpose.** They're left over from the live-capability probes (the reject
  route, the body-encoding check) and were never meant to be cleaned up automatically — the apply and seeding
  runners only ever touch the app's own IR ids. They add an 11th role to the tenant, which is why the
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

- **Vitest: 992 passing** (overnight hardening, 26 Sep).
- **Playwright: 144 passing, 2 skipped** (the live sweep, which runs only with `KF_LIVE=1`).
- **Live sweep (26 Sep):** 70 pages on Kissflow data and 70 on demo data, 0 findings, 0 write attempts; every story
  number the same on both.
- **Zip size: 1.74 MB**, default build (no `BUNDLE_AI_KEY`), verified today — well under Kissflow's 5 MB
  ceiling.
