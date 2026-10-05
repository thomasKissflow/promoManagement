# Research index — Promotion Management POC (generic, not client-specific)

Started 2026-09-24. Planning phase. Nothing built yet; Kissflow untouched.

| File | What's in it |
|---|---|
| `sources/*.md` | Raw text extracted from the four inputs (docx, pptx, pdf). Images viewed separately |
| `01-source-hackathon-deck.md` | Kissflow's pitch: the six stages, 11 missing controls, to-be controls, AI spots, personas, numbers, pilot metrics, ERP boundary |
| `02-source-brainstorming-doc.md` | Working notes: AI touchpoints, **four agents**, reconciliation states, adjacent concepts (out of scope) |
| `03-source-jaleel-scope.md` | Agency/distributor client scope: mechanic heads, outlet plan grid, lock-after-approval, two money trails, SOA, stock reports |
| `04-source-nesto-srs.md` | Retailer SRS: store allocation with deadlines, private-label branch, warehouse dispatch, receipt variance, SAP feeds |
| `05-domain-synthesis.md` | One generic lifecycle (0–10), candidate personas, entities, business rules, tensions |
| `06-kissflow-capability-map.md` | Need → Kissflow mechanism → CONFIRMED / DOCUMENTED / VERIFY / NO, plus probes to run |
| `07-ai-and-agents.md` | 16 assistive AI features + 8 agents with honesty tags and guard-rails |
| `08-integrations.md` | 15 third-party integration candidates, real vs mock |
| `09-open-questions.md` | Planning questions with defaults |
| `10-phase-strawman.md` | Draft phase ladder (0–15), not agreed |
| `11-comparable-products.md` | Enterprise TPM, deductions automation, retail image recognition, uplift method, Kissflow's own public AI claims, experience takeaways |
| `12-kissflow-app-inventory.md` | Read-only inventory of the target app and the account's connectors |
| `13-capability-probes.md` | Phase 3 live probes (child tables, line dataform, SequenceNumber, Geolocation, aggregates, conditions/parallel, board, roles/grants, IDP metadata, Custom UI endpoint) with verdicts, evidence and blueprint decisions |
| `14-rebase-probes.md` | Rebase P0.2 live probes in new `ZZ Rebase` flows (field assignees, goto loops, step SLA and overdue twin, per-step rights, Reject per step and withdraw, self-reference and multi-select; P1 and P5 pending a second user), with the `tooling/kf/workflow-ext.mjs` patch for what the engine cannot author |

**Phase 1 artifacts** live in `../product/` (`BRD.md`, `PHASE-1-PLAN.md`, …) and in the Kissflow run `../runs/promotion-governance/` (domain IR, open questions, decision log).

Canon references: `/Users/thomas/Downloads/master.md` (Kissflow builder manual), sibling projects `../CAFM` and `../Travel Request`, plugin reference `~/.claude/plugins/cache/kissflow/app-agents/1.6.0/reference/`.

**No-client rule:** Jaleel and NESTO are shape references only. No client names, brands, distributors or people go into the POC. Deck figures are industry citations and must be labelled as such, never as Kissflow results.
