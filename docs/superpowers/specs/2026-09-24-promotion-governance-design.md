# Promotion Governance — design spec

Date: 2026-09-24 · Phase 1 output · Status: **for Thomas's review**

This spec consolidates Phase 1. Detail lives in the linked documents; this file is the contract the implementation plans are written from.

| Topic | Source of truth |
|---|---|
| Requirements (what and why, 18 business rules) | `product/BRD.md`, domain IR `runs/promotion-governance/app-spec.json#domain` |
| Storyline (the demo) | `product/STORYLINE.md` (approved) |
| Per-role experience (screens, nav, tiers) | `product/EXPERIENCE.md` (approved) |
| AI features and agents | `product/AI-CATALOGUE.md` (approved) |
| Product context and visual direction | `PRODUCT.md`, `product/DESIGN-DIRECTION.md` (confirmed) |
| Decisions | `DECISIONS.md` (D1–D12) |
| Evidence and research | `research/00-INDEX.md` |

---

## 1. Goal
A generic, product-grade **Promotion Governance** POC for FMCG distributors:
- the whole trade-promotion lifecycle, from funding to review
- two-sided money reconciliation (retailer deductions and the claim to the brand owner)
- a real **Kissflow backend**
- a custom React UI in the confirmed design direction
- AI at decision points, eight autonomous agents, and third-party integrations
- a 17-minute guided story across eight roles

Nothing is client-specific.

**Success:**
- The storyline runs end to end on the real Kissflow backend.
- Every role lands on a meaningful screen.
- Every AI output is honestly labelled.
- Every number drills to records.
- Every write is read back.
- Nothing fails a mobile, accessibility or de-brand audit.

## 2. Operating model
The **distributor** runs the system between the **principal** (brand owner, funds promotions) and the **retail partner** (runs promotions, deducts) (D5).

**Eight roles** (D6):
- Trade Marketing (incl. KAM)
- Commercial Finance
- Approver
- Field Merchandiser
- Claims Analyst
- Executive
- Principal (external)
- Retail Partner (external)

Setup runs under Kissflow's built-in Admin. External parties are app roles for the POC; a real Portal is an optional later phase (D7).

**The ERP remains the system of record** for balances, priced documents and postings (BR15). It is **simulated** in the POC and labelled as such.

## 3. Architecture (approach A, D9)
```
┌────────────────────────── Kissflow Custom UI (React, one zip) ───────────────────────────┐
│  ui/        role shells · screens · design system (tokens from DESIGN.md)               │
│   │  reads/writes ONLY through ▼                                                          │
│  services/  typed contracts ── demo implementation (seed world, in memory)                │
│             (the seam)      └─ kissflow implementation (SDK: kf.app.*, kf.api)            │
│   ▲                                                                                       │
│  intelligence/  ai/ (Gemini client, prompts, JSON schemas, cache-on-record, cost meter)   │
│                 agents/ (runtime: triggers, policies, runner, Agent Run log, undo)         │
│                 copilot/ (tools over services) · voice/ (Gemini Live)                      │
│  domain/    pure rules: envelope maths, authority routing, claim calc per mechanic,       │
│             matching + confidence, evidence gate, forecast, uplift/baseline, risk score,  │
│             bounce predictor, anomaly detection                                           │
│  integrations/  simulated ERP · e-invoice-style credit note · calendar · FX · weather ·   │
│                 maps/geofence (cached, with honest fallbacks)                             │
│  demo/      presenter layer: guided demo, demo clock (relative anchor + fast-forward),    │
│             reset, dev-gated role switcher                                                │
└───────────────────────────────────────────────────────────────────────────────────────────┘
         │ SDK as the signed-in user                          │ HTTPS (Gemini, public APIs)
┌────────▼───────── Kissflow app (dev tenant) ─────────┐   ┌──▼──────────────────────────────┐
│ roles · lists · dataforms (masters, evidence, match,  │   │ Gemini API · calendar · FX ·    │
│ Agent Run, AI settings) · processes (Promotion,       │   │ weather · maps                   │
│ Envelope request, Claim, Claim pack) · boards         │   └──────────────────────────────────┘
│ (Disputes) · grants · step permissions                │
└───────────────────────────────────────────────────────┘
tooling/ (Node scripts, never bundled): engine IR build/apply, grants, seed, backups, redeploy-ui, suites
```

**Module rules (isolation and clarity):**
- **`ui/` never imports a data implementation.** It depends only on `services/` contracts (CAFM D24).
- **`domain/` is pure** (no I/O) and fully unit-tested. Every number on screen and every agent decision comes from here.
- **`intelligence/` uses `services/` like the UI does.** So agents and AI work identically on demo data and on Kissflow, and never know which is behind them.
- **AI output is stored on the record** through `services/` (model, time, basis), so the demo doesn't depend on a live call.
- **`integrations/` wraps every external call** with a timeout, cache and labelled fallback. The simulated ERP exposes an API-shaped interface, so it can be swapped for a real ERP connector later.
- **The seed world is generated once** (deterministic, mulberry32) and feeds both the demo implementation and the Kissflow seeding scripts, so Kissflow and the screens always agree (CAFM D49).
- **The same intelligence core can later run on a server.** Only the transport changes; that's written up in the production doc.

**Stack:**
- Vite + React + TypeScript + Tailwind v4 + Radix primitives + Recharts + Lucide.
- IBM Plex (self-hosted).
- `@kissflow/lowcode-client-sdk` (the CAFM precedent). Which SDK is used, and whether the `kf.api` body is sent as a string or an object, is verified in the capability-probe phase (master §6.3 vs CAFM D55).

## 4. Kissflow shape (indicative; finalised in the blueprint phase)
| Kissflow flow type | Used for |
|---|---|
| **Dataforms** | Principal, Brand, Category, SKU, Retail Partner, Store, Mechanic (with claim-calc rule), Seasonal Window, Authority Matrix, Policies, Trade Budget, Support Envelope, Promotion Lines, Evidence, Store Readiness, Match Result, Settlement, Agent Run, AI Settings, AI Conversation |
| **Processes** | Promotion (Proposal → Build → Funds step → Authority step [conditional on the matrix] → Publish → Execute → Claim/Review → Closed); Envelope Request (Commercial Finance → Principal); Deduction/Claim (intake → validation → decision); Claim Pack (draft → submit → principal confirm → paid) |
| **Boards** | Disputes (Raised → With retailer → Responded → Resolved / Written off); optionally the exception queue |
| **Lists** | App-prefixed option sets (`PG …`) |

Stage 2 (budget request to the principal) is modelled at **envelope level** (Envelope Request process); each promotion's funds step checks against an approved envelope (BR1/BR2). Whether a large promotion also needs its own principal approval is decided in the blueprint.

Probe-dependent choices:
- promotion lines as a child table vs a line dataform
- SequenceNumber vs a generated id
- the Geolocation field
- native document extraction and Assist
- the Portal

Known platform rules we design around (master.md, CAFM memory):
- runtime formula operator limits (no `>=`, NOT or Currency maths → Number helpers)
- step-permission back-refs
- process items advance past step 1 only as real users
- roles need members
- integrations ship off
- nothing is deleted (reject instead)

## 5. Data flow (three representative paths)
1. **Build → approve.**
   1. The builder writes a Promotion draft plus lines through `services`.
   2. `domain` computes the envelope impact, forecast, risk score and bounce checks live.
   3. Submit creates and submits the Kissflow process item.
   4. The workflow routes to Commercial Finance, then (when the matrix condition is true) to the Approver.
   5. Each approval is the assignee's SDK action.
   6. The UI reads the record back and shows "Saved to Kissflow".
2. **Deduction → settlement.**
   1. A document is uploaded (partner view or simulated inbox).
   2. The Claim Intake agent calls `ai` for extraction (or Kissflow native, if verified) and creates the Claim and lines.
   3. `domain` matches each line (plan · evidence · simulated ERP invoice) and computes the confidence.
   4. The Straight-Through Settler settles only if the rules policy passes.
   5. Otherwise the line goes to the exception queue. The Exception Worker re-checks it and escalates to the Claims Analyst with an AI note.
   6. A dispute becomes a Disputes board card. Settlement produces a credit note document and a simulated ERP posting.
   7. Every agent step writes an Agent Run record.
3. **Review → next cycle.**
   1. On close, `domain` computes the baseline, incremental volume, cannibalisation, dip and ROI by mechanic, and `ai` writes the verdict.
   2. The Next-Cycle Planner ranks candidate mechanics with rules within the envelope and window, and creates a draft Promotion with an AI rationale.
   3. Trade Marketing reviews the draft and submits.

## 6. Error handling
- **Scope:** errors are scoped per widget. A failed secondary read never blanks a page. Loading, empty, error, first-run, all-clear and simulated states are designed.
- **Kissflow writes:**
  - an optimistic UI, then a **read-back**
  - a refused field (`PermissionDeniedToUpdate`) is named and learned, not retried blindly
  - 429 and 423 retried with jitter
  - dataform creates are always sequential
  - no `Promise.all` on writes to one record
- **AI:** calls time out, then the last stored output is shown with its age, or computed facts only. It is never faked. There's a daily call cap and a visible cost meter.
- **Agents:**
  - an idempotency key per run
  - policy checks before acting
  - escalation on any failure
  - a kill switch per agent
  - compensating undo where reversible
  - no deletes
- **Integrations:** timeout, cache, labelled fallback ("demo value"); one call per session where the data is static (the CAFM weather pattern).
- **Diagnostics:** an in-app Kissflow diagnostics page and self-test (CAFM D55/D56 pattern), with the bundle hash shown so "which build is running" is answerable.

## 7. Testing and verification
| Layer | What | Tool |
|---|---|---|
| Domain rules | Every formula and rule (envelope, authority, claim calc per mechanic, match confidence, gate, uplift, forecast, risk, bounce, anomalies), including boundary cases | Vitest |
| Service contract | The demo and Kissflow implementations satisfy the same contract (adapter check from Node through a REST stand-in, CAFM `adapter-check`) | Vitest + Node script |
| UI | Storyline act by act · every role × every page renders real content inside the root, zero console errors · guided demo · mobile DOM-walk overflow check (not `scrollWidth`) · EN and RTL | Playwright gate (CAFM `npm run gate` pattern) |
| AI | Schema parsing, the injection-safe prompt context, the self-test (Admin → AI settings), measured cost per story run | Vitest + in-app self-test + cost script |
| Agents | Policy boundaries (settle vs escalate), idempotency, undo, run logging, on demo data and against Kissflow | Vitest + scenario scripts |
| Kissflow backend | Structure, lists populated, roles and members, grants, step permissions, seed counts, formulas at runtime, a scenario run per process (reject, never delete) | `kf-suite` (CAFM pattern) + Kissflow `/author-qa` |
| Inside Kissflow | In-app self-test as the signed-in user; the boot spread clears on the built zip | Manual + in-app |
| Release | Three-layer de-brand audit (text, rendered, embedded assets), secrets scan, zip < 5 MB | Scripts |

## 8. Security and honesty
- No Kissflow admin keys in any bundle; they live in tooling `.env` only.
- **The Gemini key location for the POC** (Kissflow AI Settings, readable by admins only, the CAFM D65 pattern) needs Thomas's explicit OK for this project before the AI phase. Production moves the key to a server.
- AI, Rules and agent outputs are always labelled.
- Simulated systems (ERP, inboxes, the demo clock) are always labelled.
- Industry figures from the deck are cited as industry figures, never as results.

## 9. Scope for the POC
- **In:** everything in `EXPERIENCE.md`. ★ screens first, then ◆ depth. ○ extras only if time allows.
- **Out:**
  - a real ERP
  - real e-invoice submission
  - real WhatsApp or email intake (simulated)
  - procurement, onboarding, returns
  - a real Portal (optional later phase)

## 10. Phase ladder
See `product/PHASES.md`. Each phase ends with a summary and an explicit "approved" from Thomas.

## 11. Open items (non-blocking for Phase 2)
| # | Item | Needed by |
|---|---|---|
| O1 | Kissflow app id (new app on the dev tenant development-r1100?) | Capability probes |
| O2 | OK to store the Gemini key in a Kissflow AI Settings form for the POC | AI phase |
| O3 | Put the project under git so specs and plans are committed (superpowers expects it) | Now |
| O4 | Final fictional names (distributor, brand owners, retailers, people): de-brand check | Phase 2 |
