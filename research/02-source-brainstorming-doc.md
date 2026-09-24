# Source 2 — "High-Stakes Hackathon Brainstorming Document"

Raw text: `sources/brainstorming-doc.md`. This is the **working notes behind the deck**: three concepts, where AI and agents fit, and supporting market data.

## Concept 1 — Promotion Management (the one that became the deck)
**Lifecycle (flow image):**
1. Promo proposal (drafted by the brand team)
2. Budget approval (no real-time spend check today)
3. In-store execution (compliance can't be verified)
4. Claim submission (retailer deduction filed)
5. ROI reconciliation (manual, weeks to months)
6. Next cycle

**Before vs after:**
| Stage | Manual | With workflow |
|---|---|---|
| Budget visibility | stale | real-time committed vs actual |
| Execution compliance | trust-based | photo proof at point of sale |
| Claim validation | 15–30 days | minutes |
| Deduction throughput | baseline | up to 2x per day, roughly half the headcount |
| ROI reconciliation | weeks to months | days, feeding the next cycle |

**GCC specifics:**
- Each retail group (Carrefour, LuLu, Spinneys, Union Coop) has its own promo calendar **and claim format**.
- Approval trails need bilingual (Arabic/English) audit documentation.
- The system must plug into SAP / Oracle / Dynamics, not replace them.

**Discovery questions (useful as demo framing):** 8 metrics:
- % of revenue spent on trade
- number of retailers with distinct formats
- time from promo end to ROI
- claim validation time
- % leaked
- claims headcount
- % of execution verified
- promo cycles per year

## Where AI helps (verbatim ideas, tagged)
| Idea | Where | Type |
|---|---|---|
| **Risk score at the Funds? gate**, e.g. "this account's requests run 20% over what finally gets approved" | Budget | AI + rules (history is computed, AI narrates) |
| **Pre-flag DoA requests likely to be rejected or sent back** (incomplete fields, unusual amounts, mismatched category) | Approval | Rules for the checks, AI for the explanation |
| **Trade terms auto-generated and tailored per retailer format** (Carrefour vs LuLu) | Publish | AI (generation) |
| **Plain-language status for KAMs**: "3 of 5 stores behind schedule, expected to miss window" | Execute | Rules compute the numbers, AI writes the sentence |

## Where agentic AI helps (the "agents" the user wants)
| Agent | What it does autonomously | Human only when |
|---|---|---|
| **Exception-queue worker** | Re-checks evidence, re-matches with adjusted tolerance, shrinks the backlog | It genuinely can't resolve an item |
| **Evidence chaser** | Spots promos near their claim window with no photo proof and prompts the field rep *before* the gate blocks payout | Rep doesn't respond, so it escalates |
| **Straight-through settler** | Auto-approves high-confidence matches and posts to Financial Posting | Match confidence is borderline |
| **Next-cycle planner** | Reads the effectiveness scorecard, finds weak mechanics, drafts the next cycle's "Build promotion" with a recommended alternative | Always: a human approves the draft |

## Concept 2 — Distribution and onboarding suite (adjacent, not in scope)
- Stages: Onboarding & credit approval → order-to-dispatch (no credit check) → delivery & acknowledgement (no proof of delivery) → returns → distributor claims (debit notes pile up).
- Competitors named: Aforza, BeatRoute, Bizom, Botree.

## Concept 3 — Reconciliation (the connective layer)
- Matches agreed or invoiced amounts against what was paid, delivered or claimed, across trade spend, retailer deductions, distributor debit notes and returns.
- Finance owns one dispute-and-settle workflow.
- The audit trail distinguishes **write-off approval / active dispute / recovered amount**. That three-state split is directly reusable in our claim module.

## Other opportunities mentioned
- Expiry and near-expiry stock (discount, donate or write off, with approval).
- Retail execution / on-shelf availability.
- Distribution exception management.
- Assortment optimisation.
- Store execution audit.
- Profit-layer framing: net sales (availability) · **gross margin (promotions, claims)** · variable cost (delivery exceptions).

## Market data to reuse (as cited)
- TPM market: USD 0.79–1.04B (2024–26), rising to 1.98–2.38B by 2034–35.
- DMS market: USD 3.8B (2025), rising to 9.1B (2034).
- NielsenIQ: UAE promo intensity is high while efficiency declined year on year.
- PwC: nearly half of CPG executives cite misaligned stakeholders.

## Implications for the POC
- The **four agents above** give "agents" a concrete, defensible meaning. Each one closes a loop the deck names. Build these rather than a generic chatbot.
- **Retailer-specific claim formats** justify document intelligence: read a Carrefour-style or LuLu-style deduction note (PDF or Excel, AR/EN) and normalise it.
- Keep Concepts 2 and 3 out of scope. Reuse only the reconciliation states and the "write-off / dispute / recovered" ledger.
