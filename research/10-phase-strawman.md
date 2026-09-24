# Phase ladder — STRAWMAN (not agreed; refined after the design questions)

The CAFM discipline applies: each phase ends with a summary, then Thomas says "approved" before the next starts. Kissflow stays read-only until the backend phases are approved.

| Phase | Name | Output | Touches Kissflow? |
|---|---|---|---|
| 0 | **Research & planning** (now) | `research/*.md`, questions answered, approaches chosen, design spec | read-only probes at most |
| 1 | **Product & experience design** | Personas, journeys, storyline, screen inventory per role, experience spec, design direction (impeccable), AI/agent catalogue with honesty tags | no |
| 2 | **Clickable UI on demo data** | React app on a deterministic seed world, every role and screen, guided demo, mock services behind a typed seam | no |
| 3 | **Data model** | DATA_MODEL.md + App-Spec IR (flow types, fields, DoA, lines, permissions) for review | no |
| 4 | **Capability probes** | Answers to the VERIFY items (child tables, portal, IDP, SequenceNumber, geolocation, scheduler, aggregates) in a sandbox | sandbox writes only |
| 5 | **Backend A: roles, lists, masters** | Live dataforms + lists + roles, read back | yes |
| 6 | **Backend B: processes, boards, permissions** | Live Promotion / Budget / Claim / Settlement flows, boards, grants, step permissions | yes |
| 7 | **Seed data** | Minimal but story-complete world in Kissflow (backup and reject rules) | yes |
| 8 | **Connect UI ↔ Kissflow** | SDK adapter, real writes with read-back, diagnostics, self-test, Custom UI zip | yes |
| 9 | **Assistive AI** | Forecast, approval brief, terms generator, photo check, claim reader, match explanations, uplift verdict | AI config rows |
| 10 | **Agents** | Agent core, the chosen agents, Agent Run log in Kissflow, agent activity timeline | yes |
| 11 | **External integrations** | Mock ERP, e-invoice document, calendar / FX / weather / maps, notification tiles | maybe |
| 12 | **Copilot & voice** | Ask-your-data with charts, actions, Gemini Live voice for field and approvers | no |
| 13 | **Partner portal** (optional) | Real Kissflow Portal for principal / retailer if probes pass | yes |
| 14 | **Native Kissflow integrations** (last) | Flow stitches authored; turn-on by Thomas | yes |
| 15 | **Hardening & delivery** | Full QA per role, demo script, production + cost doc, pitch write-up, demo film (optional) | read-back |

Open for discussion: order of 2 vs 3 (CAFM did the UI first; the Travel v2 did backend-aware UI), and whether 9–12 interleave with 8.
