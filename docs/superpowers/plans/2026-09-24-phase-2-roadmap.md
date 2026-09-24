# Phase 2 roadmap — Product UI on demo data

Phase 2 is split into seven plans. Each plan produces working, tested software on its own, and each is executed and reviewed before the next is written in full. They share one codebase, `app/`, and the spec `docs/superpowers/specs/2026-09-24-promotion-governance-design.md`.

| Plan | Scope | Deliverable you can see | Depends on |
|---|---|---|---|
| **2A · UI foundation** | Scaffold with Kissflow build conventions, design tokens (light/dark, contrast-tested), IBM Plex, base primitives, the 9 signature components, roles and navigation, shell B (graphite rail, top bar, command palette, Ask panel, agents indicator), phone shell, component gallery, zip, Playwright smoke | App runs at `localhost:5192`; every role lands in its own shell; `/#/dev/gallery` shows every component in light and dark; `npm run zip` builds a Kissflow-ready zip | — |
| **2B · Data foundation** | Domain types, the deterministic seed world (story numbers exact), demo clock with date translation, services contracts + demo implementation + TanStack Query hooks | Placeholder landings show live seed data per role; seed and contract tests green | 2A |
| **2C · Domain engines** | Pure, TDD rules: envelope maths, authority routing, claim calc per mechanic, matching + confidence, evidence gate, forecast, uplift/baseline/cannibalisation/dip/ROI, funds risk score, bounce predictor, anomaly detection, agent policies | 100% of the story numbers reproduced by engines in tests | 2B types |
| **2D · Story screens: money half** | Executive cockpit, Claims desk / inbox / reconcile / disputes, Retail Partner desk + dispute response, Principal overview + claim pack, Promotion 360 | Acts 1–4 clickable on demo data | 2A, 2B, 2C |
| **2E · Story screens: front half** | Reviews, Trade workspace / calendar / builder / execution, Funds control + approvals, Decisions, Field phone Today / Visit, Retail terms / readiness, Agent console | Acts 5–9 clickable on demo data | 2A, 2B, 2C |
| **2F · Presenter layer & agents on demo data** | Guided demo (acts + side trips), fast-forward, reset, agent runtime (rules logic, Agent Run log, timeline), AI preview slots, Playwright storyline gate + role × page sweep + mobile audit | The whole storyline runs as a guided demo | 2D, 2E |
| **2G · Depth & polish** | ◆ screens, impeccable critique / audit / polish passes, `DESIGN.md` documented from the build, accessibility audit, de-brand check | Phase 2 gate: complete product UI on demo data | 2F |
