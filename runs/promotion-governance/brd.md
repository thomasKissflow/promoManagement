# BRD — Promotion Governance (generic Kissflow POC)

Version 0.1 · 2026-09-24 · Phase 1 draft · Status: for review

> This BRD is **generic** and describes no single client. It was synthesised from four inputs (evidence tags in brackets):
> - **[DECK]** the Kissflow Promotion Spend Governance hackathon deck
> - **[BRAIN]** the hackathon brainstorming notes
> - **[SCOPE-A]** a distributor/agency client scope
> - **[SCOPE-B]** a retailer client SRS
>
> Also tagged: **[DEC-n]** for agreed decisions in `../DECISIONS.md`, and **[ASSUMPTION]** where we inferred.
>
> Detail behind every section is in `../research/`. No client names, brands or people appear in the POC.

---

## 1. Purpose

**Problem [DECK slides 2–5, BRAIN].**
- Trade promotion spend is commonly cited at 15–25% of an FMCG company's gross revenue. It is one of the largest controllable lines, and one of the least governed.
- Promotions are approved on email, executed without proof, and settled against claims nobody can verify.
- Industry sources cited in the deck:
  - 2–5% of trade spend leaks through unverified claims and undisputed deductions.
  - Fewer than half of promotions return a positive ROI.
  - A single claim takes 15–30 days to validate.
  - Payout cycles run 45+ days.

These are **industry citations, not Kissflow results**, and must be labelled that way anywhere they appear.

**Thesis [DECK slide 4–5].** The unsolved layer is **governance and evidence**, not analytics:
- a budget check before approval
- enforced approval authority
- evidence that gates money
- two-sided reconciliation
- a review that feeds the next cycle

**Goal of the POC.** Show a working Promotion Governance product that:
- runs on a **real Kissflow backend**
- has a **custom UI** that looks like a product, not a form
- has **AI at each decision point**, plus **agents** that close loops on their own
- connects to **third-party services**
- is convincing enough that a finance director, a head of revenue management, and a trade marketer each say "this is how it should work"

## 2. Operating model [DEC-5, DECK slide 8, SCOPE-A]
```
PRINCIPAL (brand owner)  ⇄  DISTRIBUTOR (runs this system)  ⇄  RETAIL PARTNER (retail group)  →  STORES
funds support envelopes      governs, executes, claims          runs promotions, deducts
```
- The **Distributor** is "us". It spends the Principal's money through promotions at Retail Partners, so it must prove itself in both directions.
- The **Principal** and the **Retail Partner** are **external parties who act inside the flow**: they agree, approve, accept, submit and confirm.
- **ERP boundary [DECK slide 8, 15]:**
  - Kissflow owns the objective, the decisions, the handoffs and the evidence.
  - An ERP owns balances, priced documents and postings.
  - The POC uses a **simulated ERP**, clearly labelled as such.
  - Kissflow reads ERP masters, stock and invoices, and sends requests (orders, postings, credit notes) that the ERP validates.

## 3. Scope
**In scope**
- the full promotion lifecycle (§5)
- two money trails: downstream deductions and claims, upstream claim to the Principal
- budget envelopes and live commitment
- the approval-authority matrix
- execution evidence
- a light stock-readiness step
- settlement documents
- review and learning
- AI features and agents (§8)
- integrations (§9)
- a role-specific custom UI
- a guided demo

**Out of scope [BRAIN concepts 2–3, SCOPE-A supply chain]**
- procurement: RFQ, PI, PO, goods in transit
- distributor onboarding and credit
- delivery exception management
- returns
- near-expiry stock
- a real ERP
- real e-invoice submission to a tax authority
- a real Kissflow Portal (a later optional phase, [DEC-7])

## 4. Personas and roles [DEC-6]
| Role | Side | Who | Primary goal |
|---|---|---|---|
| **Trade Marketing** (includes the Key Account Manager view) | Distributor | Trade marketing managers and KAMs | Build promotions that win at each account, get them approved fast, see live execution, learn what worked |
| **Commercial Finance** | Distributor | Budget controller | Never commit more than the Principal granted; see committed vs available live |
| **Approver** | Distributor | Head of Sales / GM / Finance Director, by authority level | Approve the right promotions quickly, with enough context to judge |
| **Field Merchandiser** | Distributor (mobile) | Store-visiting field staff | Confirm each display fast and prove it with photos; their evidence releases the claim |
| **Claims Analyst** | Distributor | Trade finance / claims | Validate every deduction and claim against the plan and evidence; dispute what's wrong; settle what's right, fast |
| **Executive** | Distributor | CFO / MD | See leakage, evidence coverage, cycle times and return on spend, and drill to the proof |
| **Principal** | External | Brand owner's trade/finance contact | Approve support; receive an evidence-backed claim; know what the support bought |
| **Retail Partner** | External | Retail group buyer / claims desk | Agree terms, commit space and quantities, raise deductions, get settled without a fight |

- Setup (masters, the authority matrix, tolerances, AI and agent settings) is done by the built-in **Admin** role.
- **Agents** show up in the UI as a visible actor, with a name, what they did, why, and how confident they were.

## 5. Lifecycle (stages, owners, outputs)
| # | Stage | Owner(s) | Output / state | Source |
|---|---|---|---|---|
| 0 | **Plan & fund** | Commercial Finance, Principal | Annual trade budget per Principal / brand / category; **Support Envelope** agreed with the Principal (support rate, cap, period, categories, expected reporting); promo calendar with seasonal windows | DECK s8/s11, SCOPE-A budget/RF |
| 1 | **Proposal** | Trade Marketing (+ Principal + Retail Partner) | Objective, success metric, accounts in scope, the three-party agreement; Draft → Agreed | DECK s8 |
| 2 | **Budget request** | Commercial Finance → Principal | Support requested against an envelope and approved by the Principal; allocated by category; Draft → Pending → Approved | DECK s8 |
| 3 | **Build** | Trade Marketing | Mechanic, SKUs, retail partner / stores, target per store, spend plan per line, forecast; from a template or last cycle's suggestion; Draft → Review | DECK s8, SCOPE-A LSP |
| 4 | **Approve** | Commercial Finance (funds step) → Approver (authority step) | Two-step approval driven by the authority matrix; Approved / Rejected / Sent back | DECK s9 |
| 5 | **Publish** | Trade Marketing → Retail Partner | Trade terms generated in the Retail Partner's format (EN/AR); Retail Partner accepts and commits slots / quantities; order recorded to the ERP; Scheduled | DECK s9, BRAIN |
| 6 | **Stock readiness** (light) | Trade Marketing, Retail Partner | Planned store quantities checked against ERP stock; shortfalls flagged; Retail Partner confirms quantities received (short / excess variance) | SCOPE-B, [DEC-7] |
| 7 | **Execute** | Field Merchandiser (+ Trade Marketing watching) | Per-store checklist, geotagged shelf photos, AI photo check, live completion %; In execution | DECK s8/s10 |
| 8 | **Claim** (two-sided) | Claims Analyst, Retail Partner, Principal | *Downstream*: Retail Partner deduction / claim in its own format → lines read → matched against plan, execution and ERP invoices → evidence gate → accept / dispute / write off. *Upstream*: evidence-backed **Claim Pack** to the Principal → confirmed or disputed → statement of account → payment proof | DECK s8–s10, SCOPE-A claims + debit note |
| 9 | **Settle** | Claims Analyst (+ agent) | Settlement approved (straight-through when confident), credit note / settlement document, ERP posting request; Settled | DECK s9, BRAIN |
| 10 | **Review** | Automatic + Trade Marketing | Plan vs actual, baselined uplift ("was the lift real?"), effectiveness score by mechanic, recommendation for the next cycle; Closed | DECK s8/s10, BRAIN |

## 6. Business rules
- **BR1** No promotion can be drafted against a Principal unless an **approved Support Envelope** covers its brand, category and period. [DECK s9 "nothing drafts outside an approved envelope"]
- **BR2** Every promotion is checked against **live committed vs available** on its envelope **before approval**. Committed = approved + pending promotions; available = envelope cap − committed. [DECK s8–s10]
- **BR3** Approval follows the **authority matrix** (amount × mechanic × account tier) in two steps: a funds step (Commercial Finance), then an authority step (Approver, at the level the matrix requires). Thresholds are configurable; demo values are illustrative. [DECK s9]
- **BR4** Once approved, a promotion's plan is **locked**. Only execution actuals are editable. A change needs an authorised **revision**, and extra quantity is a separate **top-up** request. [SCOPE-A LSP]
- **BR5** Every promotion, claim and settlement has a human-readable **number** (e.g. PRM-2026-0142). [SCOPE-A]
- **BR6** **No payout without evidence.** A claim line cannot settle unless its promotion's execution evidence meets the gate (store coverage ≥ threshold, photos verified). [DECK s9–s10]
- **BR7** Claims are validated **line by line**. A disputed or rejected line returns to the submitter with a reason and can be resubmitted. [SCOPE-A]
- **BR8** Every claim line ends as **Recovered / Settled**, **Disputed** or **Written off**. A write-off needs approval. [BRAIN concept 3]
- **BR9** High-confidence matches under a value limit may be **settled straight through** by an agent. Everything else goes to a human. [BRAIN]
- **BR10** Disputes have a **resolution SLA**. [DECK s7]
- **BR11** A promotion must be **reviewed before** the next proposal for the same Retail Partner + mechanic is approved. [DECK pilot metric "80%+ evaluated before next cycle"]
- **BR12** Store quantities are **≥ 0, never blank**. Confirmation windows lock at their deadline, with a reminder beforehand. [SCOPE-B]
- **BR13** Each mechanic has its own **claim calculation** (e.g. price-off = units sold × discount per unit; free goods = free units × unit cost; display = fee × stores × weeks; listing = fixed fee per SKU per store). Claims are validated against it with a **tolerance**. [SCOPE-A mechanic heads, ASSUMPTION on formulas]
- **BR14** Every action on a promotion, claim or settlement is kept in an **append-only activity log** (who or which agent, what, when, why). [DECK s5 "immutable evidence", worded "append-only" per CAFM D19]

## 7. Core business objects (untyped)
- **Masters:** Principal · Brand · Category · SKU (barcode, UOM, unit cost, list price) · Retail Partner (group, format, claim format, tier) · Store (partner, city, geo, channel, tier) · Mechanic (with claim-calc rule) · Seasonal Window · Authority Matrix · Tolerances & policies.
- **Money:** Trade Budget · Support Envelope · Commitment (derived).
- **Work:** Promotion · Promotion Line (SKU × store or partner, planned qty, planned spend) · Trade Terms · Store Readiness · Store Execution / Visit · Evidence (photo, location, AI verdict).
- **Claims:** Deduction / Claim (downstream) · Claim Line · Match Result · Dispute · Settlement (credit note) · Claim Pack (upstream) · Payment Confirmation.
- **Learning:** Performance actuals (sell-in, sell-out, baseline) · Effectiveness Scorecard · Next-cycle Recommendation.
- **AI:** Agent Run (the agent's log) · AI Conversation · AI Settings.

## 8. AI and agents (requirement level; the design phase cuts and details)
Honesty rule: **code computes, AI explains**. Every AI output is visibly marked, cites its basis, and shows a confidence where relevant. No claim of Kissflow-native AI until verified. [Thomas feedback, research/07]

**Assistive AI (at decision points).** Four spots are named by the deck:
- **Forecast** before approval
- **Read the evidence**: shelf photos and claim documents, PDF, Excel or image, EN/AR
- **Reconcile with confidence**
- **Baseline the uplift**

Plus:
- approval brief
- funds risk score
- likely-to-bounce warning
- trade terms generator
- plain-language live status
- dispute letter drafter
- scorecard narrative
- a copilot (ask your data, with charts, and take actions)
- voice updates for field staff

**Agents (autonomous loops with guard-rails, each run logged).** Candidates:
| Agent | What it does | Source |
|---|---|---|
| Evidence Chaser | Nudges field staff before a claim window closes | BRAIN |
| Exception Queue Worker | Re-checks and re-matches mismatches | BRAIN |
| Straight-Through Settler | Settles high-confidence matches under a limit | BRAIN |
| Next-Cycle Planner | Drafts the next promotion from the scorecard; a human approves | BRAIN |
| Budget Guardian | Warns and holds before an envelope overruns | DECK |
| Claim Intake Agent | Reads incoming documents and creates claims | DECK IDP |
| Deadline Shepherd | Reminds and locks windows | SCOPE-B |
| Principal Reporter | Builds the claim pack and "what your support bought" | DECK, SCOPE-A |

## 9. Integrations (research/08; the design phase decides real vs mock)
- **Real candidates:**
  - Gemini (text, vision, voice)
  - maps and geofence for store photos
  - an Islamic calendar / public-holidays API for seasonal windows
  - FX rates for multi-country envelopes
  - weather as a demand driver
- **Simulated:**
  - ERP (masters, stock, invoices, sell-out, postings)
  - e-invoice-style credit note document
  - retailer sell-out feed
  - WhatsApp / email intake
- **Kissflow native integrations** are authored as showcases; turn-on is done by a human.

## 10. Non-functional
- **Product-grade custom UI:** dense, colourful and professional, and every role lands on a meaningful first screen. Mobile-first for the Field Merchandiser.
- EN first, with Arabic/RTL readiness for documents and UI.
- A deterministic, fictional GCC seed world: fictional principals, brands, retail groups, stores and people. It includes realistic edge cases (an overrun, a missing photo, a duplicate deduction, an overdue dispute).
- Every write is a real Kissflow call that can be read back. The UI shows honest states when something is simulated.
- Test data is never deleted (rejected items are titled `[TEST]`). Secrets never go in the bundle, except the POC-only Gemini exception if Thomas approves it again.

## 11. Success measures
**Product KPIs**: the dashboard's hero numbers, taken from the deck's pilot metrics:
- claim validation cycle (target < 5 days)
- % of spend with evidence (target 100%)
- disputed value identified before payment
- % of promotions evaluated before the next cycle (target 80%+)

Plus committed vs available, leakage recovered, and ROI by mechanic.

**POC success**:
- A 15–20 minute guided story runs end to end across all eight roles on the real backend.
- Each AI feature and agent is shown doing real work.
- Every number on screen drills down to its records.

## 12. Assumptions and open points
- **[ASSUMPTION]** Claim-calculation formulas per mechanic (BR13) and authority thresholds (BR3) are illustrative until design.
- **[ASSUMPTION]** Retail Partner claim formats are simulated as 2–3 distinct fictional templates (for example, a PDF deduction note and an Excel claim), in EN and AR.
- **[VERIFY]** before the backend design is final:
  - Kissflow child tables vs separate line records
  - Portal
  - Kissflow-native IDP / AI
  - SequenceNumber
  - Geolocation field
  - Scheduler connector
  - runtime aggregates

  See `research/06-kissflow-capability-map.md`.
- Open items are listed in `../OPEN_QUESTIONS.md`.
