# Source 1 — Kissflow Promotion Governance hackathon deck (22 slides)

Raw text: `sources/hackathon-deck.md`. This is **Kissflow's own pitch**. It is the strongest statement of *what the product is* and should be treated as the product thesis for the POC.

## Thesis in one line
Trade promotion is 15–25% of FMCG gross revenue, the largest controllable line, and the least governed. The gap is **governance and evidence, not analytics**. Kissflow is the governance and evidence layer that sits between the ERP, the principal (who funds) and the retailer (who deducts).

## Who "we" are
**The distributor sits in the middle** and has to prove itself in both directions:
- **Upstream: the principal / brand owner.** It funds support, approves the envelope, and receives our claim.
- **Downstream: retail partners.** The promotion runs there, and deductions originate there.
- One record proves both sides, instead of "two reconciliations that never agree".

## The six stages (slide 8) — the spine of the product
| # | Stage | Owner | Key actions | States |
|---|---|---|---|---|
| 1 | Proposal | Trade Marketing + Principal | Objective agreed, success metric agreed, scope by account | Draft → Agreed |
| 2 | Budget | Commercial Finance | Request support, principal approves, allocate by category | Draft → Pending → Approved |
| 3 | Build | Trade Marketing | From a template or from scratch; products and accounts; targets by store | Draft → Review → Approved |
| 4 | Execute | Field Sales | Confirm per store, geotagged photo, completion % live | In execution |
| 5 | Claim | Trade Finance | Claim up to the principal, validate deductions, evidence gates it | Claimed → Settled |
| 6 | Review | Automatic | Plan vs actual, target vs achieved, feeds the next proposal | Closed |

What each party agrees at Stage 1:
- **Principal:** brand objective, support rate available, and the reporting it expects back.
- **Distributor:** volume and value target, spend envelope requested, accounts in scope.
- **Retailer:** mechanic, period, space or slot committed, and the sell-out measure.

"Every later stage is validated against what was agreed here."

**Boundary rule:** Kissflow owns the objective, decisions, handoffs and evidence. The ERP keeps every balance, priced document and posting. "14 of 20 touchpoints are reads; every write is a request the ERP validates."

## As-is (slide 7): the 11 missing controls
Missing controls:
- No approved envelope on record
- No budget check before approval
- No delegation of authority (DoA) enforced
- Unmonitored file storage
- Claims matched by VLOOKUP against sales orders
- Postings made by hand
- Verbal or email trade terms
- Evidence not captured
- No resolution SLA for disputes
- No post-promotion review
- Short-paid claims with no evidence pack

Outcomes: data in silos, undocumented approvals, a **45+ day payout cycle** (claim validation alone is 25 days), budget overspend, and "nothing survives an audit".

## To-be (slide 9): control points and AI badges
The flow and its controls:
- Build promotion
- Live budget check ("Funds?")
- **Two-step approval by DoA** against a DoA matrix
- Publish & schedule
- Record order to ERP
- Trade terms auto-generated
- In-store execution, with photo proof at the shelf and live status ("no chasing")
- **Evidence gate before any payout**
- Claim via partner portal
- **Reconciliation engine**, then a "Match?" decision
- Settlement approved
- Financial posting and credit note
- Effectiveness scorecard
- Exception queue, "reasoned"

Purple badges mark where AI does the work:
- "AI suggests from last cycle"
- **Kissflow IDP** reading photos and documents
- **Confidence score** on matching
- **AI Insights**

## Eight platform capabilities (slide 10)
- **Control:** budget control (live committed vs available) and approval authority (two steps, by delegation matrix).
- **Planning:** promotion forecasting **(AI)** — volume, spend and uplift before approval.
- **Evidence:** execution evidence **(AI)** — geotagged, immutable shelf photos.
- **Collaboration:** partner portal — principal and retailer work inside the flow.
- **Settlement:** claim reconciliation **(AI)** — two-sided (principal claims and retailer deductions), with a confidence score on every line.
- **Insight:**
  - Interactive analytics: drill from Brand → Account → Store → Promotion, including spend by mechanic (Display support 142%, Price off 96%, Free goods 61%).
  - Effectiveness score **(AI)**: ranked by mechanic, feeds the next cycle. It "baselines the uplift" — was the lift real, or would it have sold anyway?

Differentiators:
- Partners are users.
- Evidence gates money.
- Configured, not coded.
- Documents can be PDF or Excel, in Arabic or English.

## Stakeholders (slide 11) → candidate personas
| Stakeholder | Today | With governance | Question they ask |
|---|---|---|---|
| Principal / brand owner | Approves by email; gets claims months later with no proof | Structured budget request, then an evidence-backed claim pack | "Show me what my support actually bought." |
| Commercial Finance | Tracks the envelope in a spreadsheet | Live committed vs available | "Have we committed more than we were granted?" |
| Trade Marketing | Builds in spreadsheets, chases approvals by email | Template builder, budget checked at submit | |
| Key Account Manager (KAM) | Targets sit in a separate file | Targets at chain or store level on the promotion | |
| Field Sales / Merchandiser | Photos on a phone nobody looks at | Geotagged evidence on the record; their work releases the claim | |
| Trade Finance / Claims | Manual matching, 15–30 day backlog | Auto-matched against the plan, both directions | "Prove this deduction is wrong." |
| Retail partner | Deducts off invoice, then waits out the dispute | Faster settlement, evidence attached | |
| IT | Asked to build yet another point solution | Read-heavy layer; ERP stays the system of record | |

## Numbers the deck uses
**Industry figures (as cited by the deck):**
- Trade spend is 15–25% of gross revenue (Deloitte: 20–30%).
- 46% of promotions have positive ROI (Salesforce 2025); 59% lose money (McKinsey/Nielsen).
- 2–5% of trade spend leaks.
- Retailers withhold 5–15% as deductions.
- A single claim takes 15–30 days to validate.
- About 40% of GCC trade spend lands in Ramadan and festive windows.
- Six retail groups dominate GCC modern trade.

**Illustrative business case (slide 12):**
- $120M gross revenue, $18M trade spend, 100 users.
- $1.36M gross benefit over 3 years, $255K TCO, 440% ROI, payback in month 7.
- Assumptions: 2% leakage with 50% recovered, 4 FTE released, claim cycle down from 25 to 5 days.

**Pilot metrics (slide 18) — the POC's own success metrics:**
| Metric | Baseline | Target |
|---|---|---|
| Claim validation cycle | 15–30 days | < 5 days |
| Spend with evidence | unmeasured | 100% |
| Disputed value found before payment | not measured | measured |
| Promotions evaluated before the next cycle | ~0 | 80%+ |

**Product scope named "NOW" (slide 16):** "One workflow. Budget → build → approve → execute → claim → close. **Five roles, eight screens, ten rules.**"
- NEXT: distributor portal, sell-out capture, deduction matching, accruals.
- THEN: onboarding, price change, new listing, POSM, damage claims, tenders.

**Why now (slide 22):**
- UAE e-invoicing, including credit notes: ASP appointment by Oct 2026, go-live Jan 2027 for AED 50M+ entities.
- KSA ZATCA Phase 2.
- UAE corporate tax makes substantiating a deduction a tax matter.

## Implications for the POC
1. The six stages plus the evidence gate plus two-sided reconciliation are **the core flow**. Everything else decorates it.
2. The four AI spots named by the deck are the AI features management will look for:
   - forecast before approval
   - read the evidence
   - reconcile with confidence
   - baseline the uplift
3. The deck claims a **partner portal** and **Kissflow IDP**. Neither is proven in our past builds, so treat both as needs-verification (see `06-kissflow-capability-map.md`).
4. The ERP boundary is a design rule. We **mock the ERP (SAP) as an external system**; Kissflow never holds balances as the source of truth.
5. The dashboard's hero numbers are the four pilot metrics.
