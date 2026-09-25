# Phase ladder — Promotion Governance

Status: **proposed with the Phase 1 spec**. It replaces `research/10-phase-strawman.md`.

Every phase ends with a summary, then an explicit "approved" from Thomas before the next phase starts. Kissflow stays read-only until Phase 3 is approved.

| # | Phase | Output (definition of done) | Kissflow |
|---|---|---|---|
| 0 | **Research & planning** ✅ | `research/*`, sources extracted, BRD | — |
| 1 | **Product & experience design** ✅ (pending spec approval) | Domain IR, storyline, per-role experience, AI & agent catalogue, PRODUCT.md, design direction, design spec | — |
| 2 | **Product UI on demo data** ✅ | `DESIGN.md` + design system · the React app with every ★ screen, then ◆ · the seed world · **`domain/` rules engines built for real** (envelope, authority, claim calc, matching, gate, forecast, uplift, risk, bounce) · guided demo + demo clock + reset · the agents' **rules** logic running on demo data · AI slots showing a labelled "AI preview: connects in Phase 7" state · Playwright gate + unit tests | — |
| 3 | **Kissflow capability probes** ✅ | Answers to the VERIFY list (child tables, Portal, native document extraction and Assist, SequenceNumber, Geolocation, Scheduler connector, runtime aggregates, SDK body shape) in a sandbox app; decisions updated | sandbox writes only (needs app id, O1) |
| 4 | **Solution blueprint** ✅ | Kissflow `/author-plan` → App-Spec (flow types, fields, lines, authority conditions, permissions, agents' records) → `/author-review` review page for Thomas; verify + dry-run | read-only |
| 5 | **Backend build + seed** ✅ | Stage A: roles, lists, dataforms · Stage B: processes, boards, grants, step permissions · seed from the same world · `kf-suite` green | yes |
| 6 | **Connect UI ↔ Kissflow** ✅ (in-Kissflow role walk pending) | The Kissflow services implementation, real writes with read-back, diagnostics + in-app self-test, Custom UI zip deployed in place, every role × page checked inside Kissflow | yes |
| 7 | **AI features** ✅ | The 12 features live (Gemini, and Kissflow native where Phase 3 confirmed it), stored on records, AI self-test, measured cost | AI settings rows |
| 8 | **Agents** | Agent runtime + console + Agent Run log in Kissflow; the 8 agents live against the backend; policy, idempotency and undo tests | yes |
| 9 | **External integrations** ✅ (lite) | Simulated ERP API, e-invoice-style credit note document, calendar / FX / weather / maps with fallbacks, integration-ready tiles | — |
| 10 | **Copilot & voice** ✅ (copilot; voice optional) | Ask panel with tools and charts, actions with confirm; Gemini Live voice for field updates (and "brief me") with auto-restart | — |
| 11 | **Partner portal** (optional) | A real Kissflow Portal for principal and retailer, if Phase 3 proved it viable | yes |
| 12 | **Native Kissflow integrations** | Flow stitches authored (e.g. claim settled → posting record); Thomas turns them on in the builder | yes |
| 13 | **Hardening & delivery** | Full QA per role, accessibility and mobile audit, three-layer de-brand audit, demo guide (acts + side trips), production & cost doc, pitch write-up, HANDOFF, optional demo film | read-back |

**Why this order:** the UI and all deterministic logic are proven first on demo data (fast iteration, no tenant risk). The capability probes then shape the Kissflow blueprint before anything real is built. AI and agents come after the backend is live, so they run against real records. Integrations and the Portal that turn on inside Kissflow come last, because they need a human, as in CAFM Phase 9.

> **Lean scope (D20, 2026-09-25):** Phase 2 finishes as 2C → 2D (Acts 1–4) → 2E (Acts 5–9, built from a scope list) → 2F (presenter + agents on demo data). 2G merges into the final pass. Phases 7 and 8 are merged. Phase 9 is lite (simulated ERP + static map). Phase 10 is the copilot, with voice optional. Phase 11 is dropped. Phases 12 and 13 become one light final pass.
