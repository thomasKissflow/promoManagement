# Decisions log — run `promotion-governance`

Seeded from `../../DECISIONS.md` (D1-D8, all Agreed except D7 Proposed) and this run's Stage 1
(`/author-brief`, agent **kf-ba**) ingest. Full rationale for D1-D8 lives in the root file; this log
adds run-local, domain-authoring decisions made while producing `app-spec.json#domain`.

| ID | Date | Decision | Status | Rationale |
|---|---|---|---|---|
| D1-D8 | 2026-09-24 | See `../../DECISIONS.md` — generic POC scope, phase-by-phase gating, research file layout, 8 Kissflow roles + Admin, operating model (Distributor in the middle), provisional Q2-Q9 defaults, Phase 1 kickoff. | Agreed (D7 Proposed) | Thomas's brief; recorded before this run |
| RUN-1 | 2026-09-24 | Domain slice authored as 9 personas (the 8 D6 roles + Admin), 25 journeys, 32 entities, 18 business rules (BR1-BR14 from `brd.md` §6 kept verbatim with original ids, plus BR15-BR18 inferred from evidence and flagged in `open-questions.md` item 1). | Proposed | kf-ba Stage 1 domain pass — see `open-questions.md` for the specific judgment calls (BR15-BR18, Claim Pack cadence, Executive's approval authority, Revision/Top-up modelling) |
| RUN-2 | 2026-09-24 | Agents (Evidence Chaser, Exception Queue Worker, Straight-Through Settler, Next-Cycle Planner, Budget Guardian, Claim Intake Agent, Deadline Shepherd, Principal Reporter) are named as step actors inside journeys, never as personas — matches D6's "Agents show up in the UI as a visible actor... not a role." | Agreed | brd.md §4, §8; research/07-ai-and-agents.md §B |
| RUN-3 | 2026-09-24 | No client names, brand names, distributor names or real retailer names appear anywhere in `app-spec.json#domain` — only role/party terms (Principal, Distributor, Retail Partner, Store) per D1 and the generic-POC hard rule. | Agreed | D1; task hard rules |

## Ingest summary

Read in full before authoring: `runs/current/brd.md` (all 12 sections), `reference/CONCEPTS.md`, and
targeted passes over `research/01` (hackathon deck), `research/02` (brainstorming), `research/03`
(distributor/agency scope), `research/04` (retailer SRS), `research/05` (domain synthesis),
`research/07` (AI and agents), and `DECISIONS.md`. `research/06`, `08`, `09`, `10` were not needed for
the domain slice (capability map, integrations detail, open-questions source doc, and phase strawman
are downstream/architecture concerns).

Output: `runs/current/app-spec.json` (`domain` object only — personas, journeys, entities,
business_rules, summary), validated shape-clean except the expected `NO_APP_NAME` (domain-only
blackboard spec, no `app` section yet — that is the architect's job next).
