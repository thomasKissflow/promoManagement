# Per-role experience (Phase 1 · design section 2)

Status: **approved by Thomas 2026-09-24**. This section covers structure only: what each role sees and does. The visual look comes in section 4 (design direction). It uses the Kissflow experience-spec vocabulary (page archetypes `command | queue | intake | analytics | operations | board | directory | master-detail | calendar`) so it lowers into `experience-spec.json` and the Kissflow review/prototype in the data-model phase.

Grounding: the journeys in `runs/current/app-spec.json#domain`, the storyline in `STORYLINE.md`, and comparable products in `research/11` (role workspaces à la Aforza/Salesforce, confidence + evidence inline à la HighRadius/ClaimIQ, photo verdicts à la retail image recognition).

**Tiers:**
- ★ **story**: needed for the storyline; built first.
- ◆ **depth**: makes the product feel complete.
- ○ **extra**: only if time allows.

---

## 1. Shell (shared by every role)
| Element | Behaviour |
|---|---|
| **Top bar** | Kissflow lockup + product name · global search (⌘K) across promotions, claims, stores and envelopes · **Ask** (copilot) · **Agents** indicator ("3 agents active · 14 actions today", opens the agent timeline) · tasks inbox · the user's role label |
| **Navigation** | Role-specific left rail, in a different order per role. The Field Merchandiser gets a phone bottom tab bar instead |
| **Copilot "Ask"** | A **docked right-hand panel** opened from the top bar or ⌘K. It is *not* a floating bubble. It knows the current page and record, answers with text and charts, and can take actions after confirming (create a draft, open a record, draft a letter). Voice is available on the same panel |
| **AI treatment** | Every AI output sits in a visibly different "AI card" style with: what it says · why (sources, expandable) · confidence where relevant · "AI" or "AI + rules" tag. Code-computed numbers never wear the AI style |
| **Presenter layer** (dev/demo only) | Guided-demo panel (the acts from STORYLINE.md) · role switcher (dev-gated, per master §6.7) · **fast-forward clock** · **Reset demo**. Hidden from real, non-builder users |
| **States** | Every screen has designed loading (skeletons), empty, error, first-run and "all clear" states |

## 2. Signature components (reused across roles, the product's identity)
| Component | What it is | Where |
|---|---|---|
| **Lifecycle spine** | A 10-stage strip (Proposal → Budget → Build → Approve → Publish → Readiness → Execute → Claim → Settle → Review) on every promotion; "Plan & fund" lives at envelope level, not on the promotion. Current stage lit, gates shown (budget ✓, terms accepted ✓, evidence 11/14 ⚠), blockers named | Promotion 360, cards, queues |
| **Envelope bar** | One segmented bar: cap / committed / claimed / settled / available, with the "this plan" segment in preview while building | Builder, Funds control, Principal overview |
| **Evidence tile** | Store photo + AI verdict chips (display ✓ · SKUs 4/5 · price ✗) + geofence badge + timestamp + human override | Execution, claims, claim pack |
| **Match row** | A claim line with a **triple check** (plan ✓ · evidence ⚠ · ERP invoice ✓), a confidence bar, the amount, and an expandable explanation | Reconcile workspace |
| **Two-sided ledger** | One promotion's money in two columns: *retailer side* (deducted, disputed, recovered) and *principal side* (claimed, confirmed, paid), reconciling to the same evidence | Promotion 360, Money trail |
| **AI brief card** | Summary · recommendation (Approve / Approve with note / Hold) · risks · drivers · sources | Approvals, reviews |
| **Agent run chip / timeline** | Agent avatar · what it did · why · confidence · the record it touched · **undo** where reversible | Everywhere; the Agents page |
| **Promo calendar** | Swimlanes by retailer, promotions as bars coloured by stage, seasonal windows shaded (Ramadan, Eid, National Day, shopping festival, back to school) | Trade Marketing, Executive, Principal |

## 3. Shared record pages (role-tailored panels)
| Page | Archetype | Content | Tier |
|---|---|---|---|
| **Promotion 360** | master-detail | Lifecycle spine · header (retailer, brand owner, window, mechanic mix, spend, owner) · tabs: Plan (lines grid) · Budget · Approvals · Terms · Readiness · Execution (evidence map + tiles) · Claims (two-sided ledger) · Review · **Activity** (append-only log, humans and agents). Panels switch on and off by role | ★ |
| **Claim record** | master-detail | Source document preview with extracted fields highlighted · claim lines as match rows · evidence per line · decisions (accept / dispute / write off) · dispute thread | ★ |
| **Envelope record** | record | Terms (rate, cap, categories, period) · burn over time · promotions drawing on it · reallocations · principal approvals | ◆ |
| **Store record** | record | Map pin · promotions running · visit history · evidence history · readiness and variances | ◆ |

---

## 4. Roles

### 4.1 Executive (Hessa, CFO): "Governance cockpit"
**Job:** know whether trade spend is under control and proven, and where money is leaking.

**Nav:** Cockpit · Money trail · Performance · Promotions (read-only) · Agents · (Ask)

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Cockpit** (landing) | command | **The 4 pilot metrics** as instrument rows (value, target tick, trend note, per DESIGN-DIRECTION §7, not big-number cards): claim cycle days · % of spend with evidence · disputed value caught before payment · % reviewed before next cycle → trade-spend **waterfall** (planned → committed → claimed → settled → recovered) → envelope burn by brand owner (progress) → leakage caught per month (area) → ROI by mechanic (bar) → **top exceptions by value at risk** (list) → agent activity strip (timeline) | ★ |
| **Money trail** | analytics | The two-sided ledger across all promotions: retailer deductions vs principal claims, gaps highlighted, drill to the promotion | ◆ |
| **Performance** | analytics | Scorecards by brand owner × retailer × mechanic, uplift real vs claimed, "stop / start / continue" AI narrative | ◆ |
| **Agents** | operations | What the agents did (timeline, filter by agent), value handled, escalations, override rate | ◆ |

### 4.2 Claims Analyst (Mariam): "Claims desk"
**Job:** validate every deduction and claim against plan and evidence, dispute what's wrong, settle what's right, fast.

**Nav:** Desk · Inbox · Disputes · Claim packs · Settlements

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Desk** (landing) | queue | **Exception queue ranked by value at risk**, each with its reason and confidence → stat cards: open claim value · avg validation cycle · straight-through rate · open disputed value · SLAs at risk → today's agent work (settled, escalated) | ★ |
| **Inbox** | queue | Incoming documents read by the Claim Intake agent: retailer, format, extraction confidence, linked promotion, amount → opens the Claim record | ★ |
| **Reconcile** (= Claim record) | master-detail | Document left, match rows right, evidence drawer, **Draft dispute** (AI, bilingual), accept / dispute / write off | ★ |
| **Disputes** | board | Kanban: Raised → With retailer → Responded → Resolved / Written off, SLA clocks, value per card (a Kissflow **Board**) | ★ |
| **Claim packs** | queue | Upstream packs to brand owners: drafted by Principal Reporter → submitted → confirmed → paid; open a pack for a preview of exactly what the principal sees | ◆ |
| **Settlements** | directory | Credit notes, e-invoice document, ERP posting status (simulated) | ◆ |

### 4.3 Trade Marketing (Rania, with a KAM view): "Promotion workspace"
**Job:** build promotions that win, get them approved fast, watch execution, learn what worked.

**Nav:** Workspace · Calendar · Promotions · New promotion · Execution · Reviews · Accounts · Mechanics

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Workspace** (landing) | operations | **"Needs you"** (agent drafts to review, sent-back items, principal disputes routed to the KAM) → my promotions by lifecycle stage (pipeline counts) → live execution progress for in-market promotions → upcoming seasonal windows | ★ |
| **Calendar** | calendar | The promo calendar with overlap and cannibalisation warnings (rules) | ★ |
| **Promotions** | board | All promotions by stage (kanban) or table; filter by retailer, brand owner, window | ◆ |
| **New promotion / Builder** | intake | Stepper: **Proposal** (objective, metric, three-party agreement) → **Scope** (retailer, store map, SKUs) → **Mechanics & lines** (SKU × store grid, qty, spend; templates or the agent draft) → **Forecast & P&L** (range chart, drivers; AI + rules) → **Budget check** (envelope bar, Budget Guardian) → **Review & submit** (bounce-predictor checklist). A sticky summary rail shows spend, envelope %, forecast ROI | ★ |
| **Execution** | operations | In-market promotions: stores verified / total, live status sentence (rules + AI), issues (price tag, missing display), Evidence Chaser activity, evidence map | ★ |
| **Reviews** | analytics | Post-event review: baseline vs actual, uplift decomposition (base · incremental · cannibalisation · post-promo dip), ROI by mechanic, AI verdict, **"Open next-cycle draft"** | ★ |
| **Accounts** (KAM view) | directory | Per retailer: agreements, targets, performance, open disputes, claim formats | ○ |
| **Mechanics** | directory | Mechanic library with claim-calculation rules and past effectiveness | ○ |

### 4.4 Commercial Finance (Arjun): "Funds control"
**Job:** never commit more than the brand owner granted; allocate and reallocate wisely.

**Nav:** Funds control · Approvals · Envelopes · Budgets

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Funds control** (landing) | command | **Envelopes table with envelope bars** (cap / committed / claimed / settled / available) per brand owner and period → stat cards: total envelope · committed % · available · at-risk envelopes · awaiting my funds approval → committed vs cap over time (area) → Budget Guardian alerts and proposed reallocations | ★ |
| **Approvals** (funds step) | queue | Promotions awaiting the funds step: amount, envelope impact, **funds risk score**, approve / send back with note | ★ |
| **Envelopes** | directory | Envelope requests to principals (draft → pending → approved), envelope records | ◆ |
| **Budgets** | analytics | Annual trade budget vs rolling forecast by brand owner and category | ○ |

### 4.5 Approver (Tariq, GM; authority by matrix): "Decisions"
**Job:** approve the right promotions quickly, with enough context.

**Nav:** Decisions · History · Portfolio

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Decisions** (landing) | queue | **Approval queue** (value, due, retailer, why it's here, e.g. "above AED 500K") → selecting one opens the **AI approval brief** beside it → Approve · Approve with note · Send back · Reject → stat cards: awaiting me · value awaiting · avg decision time | ★ |
| **History** | directory | Decisions made, with outcomes later (did approved promotions deliver?) | ◆ |
| **Portfolio** | calendar | Read-only calendar and cockpit subset | ○ |

Responsive for phone. An optional **"Brief me" voice** reads the AI brief aloud. ○

### 4.6 Field Merchandiser (Joel): "Today" (phone-first)
**Job:** confirm each display fast and prove it; their evidence releases the claim.

**Bottom tabs:** Today · Stores · Capture · Issues · Me

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Today** (landing) | operations | Evidence Chaser nudges pinned on top ("Palmgate Mirdif: no proof, claim window closes in 5 days") → today's route (map + ordered visit cards with the promo tasks at each store) | ★ |
| **Visit** | intake | Per-promotion checklist · **camera capture → instant AI verdict chips** · geofence badge · **voice update** ("price tag is wrong, fixed by 4 pm" becomes an update plus an issue) · complete visit | ★ |
| **Stores** | directory | Assigned stores, open tasks, last visit | ◆ |
| **Issues** | queue | Raised issues and their status | ◆ |

### 4.7 Principal (Daniel, Halden Beverages, external): "My support"
**Job:** agree support, know what it bought, confirm claims, pay.

**Nav:** Overview · Envelope requests · Promotions · Claim packs · Statements

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Overview** (landing) | command | **"What my support bought"**: granted / committed / claimed / paid (envelope bar), evidence coverage %, uplift and ROI by mechanic, an evidence photo mosaic → claim packs awaiting my confirmation | ★ |
| **Claim packs** | queue | Pack preview (spend by mechanic, evidence gallery, uplift), confirm / dispute with reason | ★ |
| **Envelope requests** | queue | Support requests to approve, with the three-party objective | ◆ |
| **Promotions** | calendar | Promotions funded, read-only | ◆ |
| **Statements** | directory | Statement of account, confirm, upload payment proof | ◆ |

### 4.8 Retail Partner (Faisal, Palmgate, external): "Partner desk"
**Job:** agree terms, commit space and quantities, get deductions settled without a fight.

**Nav:** Desk · Terms · Readiness · Claims · Disputes · Credit notes

| Page | Archetype | Hero → emphasis | Tier |
|---|---|---|---|
| **Desk** (landing) | queue | **Needs your response**: terms to accept, readiness windows closing (countdown from Deadline Shepherd), disputes awaiting a reply → claims status summary | ★ |
| **Disputes** | master-detail | Our evidence against their claim, side by side; accept or counter with a photo or document (AI-checked) | ★ |
| **Terms** | queue | Bilingual trade terms in *their* format; accept and commit slots | ◆ |
| **Readiness** | queue | Confirm store quantities (≥ 0, never blank) and receipt (short or excess) before the window locks | ◆ |
| **Claims** | queue | Submit a deduction or claim (upload any format); track status to settlement | ◆ |
| **Credit notes** | directory | Settlement documents | ○ |

### 4.9 Admin (setup, Kissflow built-in Admin): "Setup"
**Nav:** Masters · Authority matrix · Policies · Agent console · AI settings · Integrations · Data

| Page | Archetype | Tier |
|---|---|---|
| **Agent console**: each agent's policy (thresholds, value limits, on/off), recent runs, success and override rates, "run now" | operations | ★ (demo side trip) |
| **Authority matrix**: visual amount × mechanic × tier grid | directory | ◆ |
| **Masters**: brand owners, brands, SKUs, retailers, stores (map), mechanics with claim formulas | directory | ◆ |
| **Policies**: tolerances, evidence-gate thresholds, dispute SLA | record | ◆ |
| **AI settings**: model, key status (never shown), prompts, self-test | record | ◆ |
| **Integrations**: ERP (simulated), calendar, FX, weather, maps: status and last sync | operations | ◆ |
| **Data**: every Kissflow flow as a read-only table (CAFM pattern) | directory | ○ |

---

## 5. Counts
- **Distinct screens:** about 50 across 9 personas. ★ story ≈ 21, ◆ depth ≈ 23, ○ extra ≈ 6.
- **Kissflow shapes behind them** (decided in the data model; listed here so the experience stays buildable):
  - processes for Promotion, Envelope request, Claim and Claim pack
  - a **board** for Disputes and the exception queue
  - dataforms for masters, evidence, match results, Agent Run and settings
  - a line dataform for promotion lines (pending the child-table probe)

## 6. Mobile
- **Field Merchandiser:** phone-first.
- **Approver and Retail Partner:** fully responsive.
- **Everyone else:** desktop-first, with a designed mobile layout (bottom tabs, single column).
- A mobile preview toggle for the demo (master §7.5).

## 7. Language
- EN first.
- **Arabic** for generated documents (trade terms, dispute letters, credit notes), plus a full **RTL** switch as a side trip.
