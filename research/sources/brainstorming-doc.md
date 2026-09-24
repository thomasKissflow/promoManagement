<!-- extracted from High-Stakes Hackathon Brainstorming Document.docx; media: ['word/media/image2.png', 'word/media/image1.png'] -->

# Tab 1

### Concept 1 — Promotion Management (Retail & Distribution)

#### Short Description

A centralized workflow application that manages the full trade/consumer promotion lifecycle — promo proposal, budget approval, in-store execution tracking, and post-promotion ROI reconciliation — replacing the spreadsheet-and-email chain most FMCG brands and distributors currently run this through.

#### The Challenge in the Current Market

Trade promotion spend is typically 15–25% of gross FMCG revenue — one of the largest controllable cost lines a company has — yet it's still coordinated almost entirely through email approval chains, static spreadsheets, and disconnected retailer-specific formats. The practical symptoms:

- Promo requests get approved without real-time visibility into remaining budget, so overspend is only discovered after the fact

- In-store execution compliance is unverifiable — no standard way to confirm a promotion was actually displayed as agreed

- Post-promotion ROI reconciliation takes weeks or months, so by the time a brand team learns a promotion underperformed, the budget is already spent and the next cycle has already started

- Trade spend leakage — unauthorized or unreconciled retailer deductions claimed against promotions — is a well-documented industry problem, commonly estimated at 2–5% of total trade spend

#### The Need

GCC retail specifically adds complexity general TPM (trade promotion management) tools don't handle well: each major retail group (Carrefour, LuLu, Spinneys, Union Coop) runs its own promo calendar and claim format; approval trails need bilingual (Arabic/English) documentation for audit and compliance; and most distributors already run SAP, Oracle, or Dynamics for core finance/inventory — they need a workflow layer that plugs into that, not a replacement for it.

GCC retail overall is constrained by fragmented supply chains and limited digital infrastructure — meaning distributors who move first on a structured promo workflow gain a real operating advantage over competitors still running paper trails.The big promotion-management software tools (SAP TPM, Exceedra, etc.) were built for markets like the US and Europe, where a handful of retailers (Walmart, Kroger, Tesco) dominate and everything runs in one language. The GCC is where multiple major retailers (Carrefour, LuLu, Spinneys) each with their own promo rules and claim formats, plus a real need for Arabic/English coordination.

#### What It Resolves

- One auditable flow from promo request → budget approval → execution → claim → reconciliation

- Real-time committed-vs-actual promo spend visibility for brand and trade marketing teams

- Mobile proof-of-execution (photo capture at point of display) to enforce compliance

- ROI reporting compressed from weeks to days

- A structured, disputable trail for retailer deduction claims — directly targeting the leakage problem above

| Stage | Manual (current state) | With centralized workflow |
|---|---|---|
| Budget visibility at approval | Stale/after-the-fact | Real-time committed-vs-actual |
| Execution compliance verification | Unverifiable / trust-based | Photo proof-of-execution at point of sale |
| Claim validation | 15–30 days | Minutes |
| Deduction resolution throughput | Baseline | Up to 2x claims resolved per day, cutting required headcount roughly in half |
| ROI reconciliation | Weeks to months (by month-end reporting, the promotion is already over and the budget already spent) | Days - feeding directly into the next promo cycle instead of two cycles later |

Assumption questions:

1. Does the problem exist as described (or differently)?

- Walk me through what happens today between when a promotion is proposed and when you know if it worked.

- Where does your team spend the most manual effort in that process?

- Has budget overspend on trade promotions ever been discovered after the fact rather than caught in advance?

2. Is the pain severe enough to prioritize?

- If I told you 2-5% of trade spend is typically lost to unreconciled claims, would that number surprise you — or does it feel low, high, or about right for us?

- What's currently the #1 blocker to running more promotions, or running them more confidently?

3. Is now the right time (urgency/priority test)?

- Is this something your team has actively tried to fix, or accepted as "how it works"?

- If this were solved, what would you do differently in the next planning cycle?

- Where does this rank against other initiatives competing for budget/attention this year?

Follow up questions to ask:

| Metric |
|---|
| % of gross revenue spent on trade promotions |
| Number of active retail partners with distinct promo/claim formats |
| Average time from promo end to ROI reconciliation |
| Average claim/deduction validation time |
| Estimated % of trade spend lost to unreconciled/disputed deductions |
| Headcount currently dedicated to claims/deduction processing |
| % of promotions where in-store execution is verified vs. assumed |
| Number of promo cycles per year, per category/retailer |

#### Where AI could help

- Funds? decision point — right now this is a binary gate. AI could add a risk score alongside the yes/no — e.g., flagging that this account's fund requests have historically run 20% over what gets ultimately approved, giving the approver context before they even see the DoA step.

- Two-step approval by DoA — AI could pre-flag approval requests likely to get rejected or bounced back (based on incomplete fields, unusual amounts, or mismatched category), so DoA reviewers spend time on the ones actually likely to need judgment.

- Trade terms auto-generated — beyond just generating terms, AI could tailor language/format per retailer (Carrefour vs. LuLu formats differ, per Slide 6), reducing rejected or disputed terms at the retailer end.

- Live status, no chasing — AI could turn raw status data into a plain-language summary for KAMs ("3 of 5 stores behind schedule, expected to miss window") instead of a raw dashboard.

#### Where Agentic AI could help 

- Exception queue, reasoned — currently a holding pen for mismatches. An agent could work the queue autonomously: re-check evidence, re-attempt matching with adjusted tolerance, and only escalate to a human the ones it genuinely can't resolve — turning a queue into a shrinking backlog instead of a growing one.

- Evidence gate → Reconciliation engine handoff — an agent could chase incomplete evidence before it even reaches the gate: detect a promotion nearing its claim window with no photo proof yet, and autonomously prompt the field rep, instead of the gate just blocking payout after the fact.

- Match? → Settlement approved — for high-confidence matches, an agent could auto-approve and post directly to Financial Posting without human sign-off, reserving human review only for borderline-confidence matches — collapsing several manual steps into one autonomous action.

- Effectiveness scorecard → Build promotion (next cycle) — an agent could close the full loop: read the scorecard, identify underperforming mechanics, and auto-draft the next cycle's "Build promotion" step with a recommended alternative mechanic — instead of the insight sitting in a report that a human has to act on.

### Concept 2 — End-to-End Distribution & Onboarding Suite - Last Mile

Combines the four processes from your image with one addition: customer/distributor onboarding and credit management as the entry point to the flow.

#### Short Description

A unified operations suite covering the full distributor lifecycle in order: new customer onboarding & credit approval → order-to-dispatch(Inventory allocation/sync with ERP) → delivery planning(Route planning and load optimization) & acknowledgement → returns & reverse logistics → distributor claims management — the "last mile" of FMCG operations that sits around the ERP rather than inside it.

#### The Challenge in the Current Market

Most mid-size and large GCC distributors already run a core ERP (SAP, Oracle, Dynamics) for inventory and finance. This mostly runs over WhatsApp, Excel, and paper:

- Onboarding: bringing on a new retailer or sub-distributor — KYC checks, credit assessment, limit approval — routinely takes 1–2 weeks over email chains, with no standard audit trail

- Credit risk: sales reps often push orders without real-time visibility into a customer's remaining credit limit, so exposure is discovered after the breach, not before

- Delivery disputes: without digital proof-of-delivery, disputes over what was and wasn't delivered translate directly into payment delays

- Claims backlog: distributor debit notes for shortages, damages, or promotional deductions pile up unreconciled for months, quietly eroding distributor margins

#### The Need

An application that plugs into the existing ERP rather than competing with it — GCC distributors are not going to rip out SAP or Oracle, so the value has to be the workflow, approval, and mobile layer that ERPs typically leave thin: credit scoring at the point of order, route/dispatch coordination, mobile proof-of-delivery, and a structured claims pipeline.

Current tools for DMS (Distributor Management System) in the market are Aforza, BeatRoute, Bizom, Botree Software are for markets like India. But the main gap is that they're built around the order-to-claims cycle leaving onboarding and credit approval as core modules. There is also a weak integration gap between field/distributor systems and central finance which adds to being a big challenge. 

#### What It Resolves

- Onboarding time cut from weeks to days via an automated, auditable credit approval workflow

- Reduced credit risk through real-time exposure checks before an order is confirmed — not after

- Fewer delivery disputes via mobile proof-of-delivery capture at handoff

- Faster, auditable claims resolution from debit note submission through settlement

- Net effect: a tighter order-to-cash cycle and measurable working-capital improvement

Assumption questions:

### 1. Does the problem exist as described?

### When a sales rep places an order, do they know the customer's remaining credit limit at that moment, or find out later?

### How do delivery disputes usually get resolved today, and how long does that typically take?

### Where do distributor debit notes for damages or shortages actually get tracked — one system, or scattered across email/Excel/WhatsApp?

### 2. Is the pain severe enough to prioritize?

### If I told you distributor claims backlogs quietly erode margin every month, does that match what you see, or is this already tightly controlled?

### Where does slow onboarding actually cost you, lost sales opportunity, competitor beating you to a retailer, internal frustration?

### 3. Is now the right time?

### If onboarding dropped from weeks to days, what would that actually let you do differently , onboard faster, enter new territories, chase smaller accounts you currently skip?

### Where does working capital / Days Sales Outstanding improvement rank against your other priorities this year?

### 4. Does the "layer around the ERP" framing hold?

### Would your team accept a tool that plugs into SAP/Oracle/Dynamics rather than replaces it — or is there appetite for something more integrated even if it takes longer?

### Is mobile proof-of-delivery something your delivery/logistics team could realistically capture today, do drivers have devices, connectivity, and buy-in?

| Metric |
|---|
| Average time to onboard a new retailer/sub-distributor (KYC to first order) |
| Number of active customer/retailer accounts on credit terms |
| % of orders pushed through without a real-time credit limit check |
| Total value of credit exposure breaches in the last 12 months |
| Average days sales outstanding (DSO) tied to delivery disputes |
| Volume/value of unreconciled debit notes (shortages, damages, promo deductions) currently outstanding |
| Headcount currently on onboarding, credit approval, and claims reconciliation combined |
| Number of new retailer/sub-distributor onboardings per month or quarter |
| Current order-to-cash cycle length (order placed to cash collected) |

### Concept 3 — Reconciliation

The connective layer across Concepts 1 and 2, spun out as its own product rather than half-built twice.

#### Short Description

A unified financial reconciliation engine that matches what was agreed or invoiced against what was actually paid, delivered, or claimed — spanning trade promotion spend, retailer chargebacks/deductions, distributor debit notes, and returns settlements — giving Finance and Credit Control one place to see and resolve the gap, instead of chasing it separately across three different teams' spreadsheets.

#### The Challenge in the Current Market

In FMCG distribution, money doesn't usually leak out through one big failure — it leaks through many small, disconnected reconciliation gaps, each owned by a different team with no shared source of truth:

- Trade promotion spend that doesn't match what was actually executed or claimed (Concept 1's problem, viewed from Finance's side)

- Retailer deductions for short shipment, late delivery, or non-compliance fines that go undisputed simply because no one has the bandwidth to chase small-dollar claims individually

- Distributor debit notes for shortages or damages that sit unreconciled for months (Concept 2's claims problem, viewed from Finance's side)

- Returns processed physically in the warehouse but never properly settled financially against the original invoice

Each lives in a different team's spreadsheet. Finance ends up manually chasing all of them at month-end and quarter-end close, and a meaningful share of legitimate claims — commonly cited industry-wide at 2–5% of revenue across combined trade deductions and claims — simply gets written off as not worth the chase.

#### The Need

A reconciliation layer that sits across the other workflows — pulling "agreed amount" vs. "actual/claimed amount" from promotion execution, delivery proof-of-delivery, distributor claims, and returns into one dispute-and-settle workflow, owned by Finance/Credit Control, with a clear audit trail distinguishing write-off approval, active dispute, and recovered amount.

#### What It Resolves

- One place for Finance to see every open reconciliation item across promotions, deductions, claims, and returns, instead of chasing four teams separately

- Faster dispute resolution since claims have a clear owner instead of falling through the cracks

- Better recovery rate on legitimate disputes currently written off purely due to lack of bandwidth

- Cleaner month-end close — reconciliation status is live, not a scramble

- A natural expansion product: sellable standalone to a Finance team with an ERP (and maybe a promo tool) but no dedicated reconciliation layer, or bundled as an add-on module into Concept 1 or Concept 2 accounts

Additional Automation Opportunities — Underserved or Expensive in FMCG

#### Expiry & Near-Expiry Stock Management 

Especially critical for perishable and short-shelf-life food FMCG. Warehouse teams need automated first-expire-first-out alerts and a structured approval workflow for discounting, donating, or writing off near-expiry stock. This has direct, measurable financial impact (spoilage write-offs) but is rarely a first-class feature in general WMS tools.

—--------------------------------------------Vj—-------------------------------------------------------------------

| Use case 1 | Simple meaning | How we should differentiate | Customer problem solved |
|---|---|---|---|
| 1. Retail execution / on-shelf availability exception management | “Make sure the right product is actually on the shelf.” | Don’t sell it as a basic stock alert or audit app. Package it as an execution layer that combines shelf audit, photo proof, task assignment, replenishment escalation, and closure tracking platform. | Prevent lost sales from missing SKUs, reduce manual follow-up, and improve store compliance and visibility |

- Potential market size

Inventory / retail execution software is already a recognized category, and retail execution platforms are widely available platform

- Are we innovators or another shelf product?

Innovator only if you solve the exception workflow better than existing retail execution tools; otherwise it becomes a shelf product platform.softwareone+1.

| Use case 2 | Simple meaning | How we should differentiate | Customer problem solved |
|---|---|---|---|
| 2. End-to-end trade promotion management | “Plan, run, track, settle, and learn from promotions.”  It is the full cycle of planning the promotion, approving spend, confirming stock readiness, executing in channel, tracking performance, and settling the financial outcome. | Differentiate as a workflow-first TPM layer that is lighter, faster to deploy, and easier to use than enterprise TPM suites. Focus on approvals, execution, budget control, evidence capture, settlement, and ROI review in one flow. | Stop margin leakage, slow approvals, promo budget overruns, and weak ROI visibility. |

- Potential market size

TPM is a real and growing global market: estimates in the sources range around USD 0.79B to 1.04B in 2024–2026, with forecasts approaching USD 1.98B–2.38B by 2034–2035.

- Are we innovators or another shelf product?

Innovator if you simplify the workflow and bridge execution + settlement; shelf product if you only duplicate TPM feature lists.

| Use case 3 | Simple meaning | How we should differentiate | Customer problem solved |
|---|---|---|---|
| 3. Distribution exception management | “Fix delivery problems before they become customer/service problems.”  It covers failed deliveries, missed delivery windows, split shipments, route issues, and retail receiving exception | Position it as a distribution control workflow, not a TMS clone. Focus on delivery exceptions, missed windows, split shipments, store rejections, re-routing, escalation, and closure across operations and sales. | Reduce failed deliveries, reschedules, service penalties, and stock impact caused by supply chain exceptions. |

- Potential market size

Distributor management systems are a large market; one source estimates the global DMS market at USD 3.8B in 2025, projected to USD 9.1B by 2034, with FMCG as the largest end-user segment.

- Are we innovators or another shelf product?

Innovator if you own exception management across the chain; shelf product if you just replicate route planning or ERP logistics modules.

—-------------------------------------------------- Data Supported—----------------------------------------------

Profit = Net sales - Costs

Let's break it into layers:

- Net Sales - Increase volume / availability / pricing. In FMCG, a major reason for net sales loss is stock-outs and poor shelf availability.

- Gross Margin - What percent of sales sticks after all the effort. In FMCG, trade promotions, discounts, rebates, claims attribute much to GM. Trade promotion spend is one of the biggest contributor 

- Variable operating costs - Major aspects of costs which has direct impact on top line margin. Distribution, inventory handling and exception cost. Distribution disruptions and failed deliveries create real cost and service penalties. 

- Fixed operating costs - Salary, Building and others (not interested to touch this)

- Shrinkage / leakage - Minimal amounts (maybe can be covered part of enterprise support tools. Not a good candidate for hackathon)

- Other operating income - Minimal impact when covered with core revenue from sales.

| Executive-reported challenge | Evidence | What it means in plain language | Profit layer / use case it supports |
|---|---|---|---|
| Supply-chain uncertainty and service reliability | In Protiviti’s 2025 CPG/Retail survey, 58% of respondents rated uncertainty around the core supply-chain ecosystem as a top risk—the highest-ranked issue. protiviti | Companies are worried that products, transport capacity, suppliers, or deliveries will not work as planned. | Variable operating cost: Delivery Exception Management |
| Service-level expectations | KPMG also identifies service-level expectations as a key supply-chain difficulty for consumer-goods companies. kpmg | Retailers expect accurate, complete, on-time deliveries; failures lead to rework, penalties, and stock-outs. | Variable operating cost: Delivery Exception Management |
| Logistics cost and capacity | KPMG lists logistics cost and logistics capacity as persistent supply-chain difficulties; the AFGC survey similarly identifies rising logistics and raw-material costs as the top two FMCG supply-chain issues. kpmg+1 | Getting products from warehouse to stores is expensive; when a delivery fails, the cost becomes even higher. | Variable operating cost: Delivery Exception Management |
| Promotional effectiveness | Salesforce reports that trade promotions are among the largest consumer-goods expenses, yet fewer than half—46%—deliver a positive ROI. salesforce | FMCG companies spend heavily on discounts and retailer offers, but most do not clearly prove that they made money. | Gross margin: End-to-End Trade Promotion Management |
| Need for better trade-promotion precision | KPMG reports that getting promotions right is a priority for more than two-thirds of CPG companies. kpmg | Companies want better approval, execution, tracking, settlement, and ROI control—not more blanket discounts. | Gross margin: End-to-End Trade Promotion Management |
| Retailer pressure and shopper competition | Bain’s 2025 consumer-products research says executives’ top concerns include increased competition for shoppers, reduced consumer spending, and increased pressure from retailers. bain | Brands need to win the moment of purchase—correct product, correct shelf, correct offer, correct price. | Net sales: Shelf Availability + Promotion Control |
| High promotion intensity but weaker efficiency in UAE | NielsenIQ reports that FMCG promotional activity remained high in the UAE, while promotion efficiency declined slightly year-on-year in a more competitive environment. zawya | Promotions are common in the UAE—but companies are getting less return for the money they spend. | Gross margin: End-to-End Trade Promotion Management |
| Fragmented operating models and stakeholder misalignment | PwC’s survey of 200+ global CPG senior executives identifies outdated operating models, fragmented AI adoption, and stakeholder misalignment as major growth constraints; nearly half cite misaligned stakeholder interests. pwc | Even when systems exist, Sales, Finance, Supply Chain, and field teams may not act from one shared process. | All three: Workflow-led orchestration and exception closure |

| Profit layer | Problem | Use case |
|---|---|---|
| Net sales | Products not available when customer wants to buy | Retail execution / on-shelf availability exception management |
| Gross margin | Promotions are badly planned, executed, or settled | End-to-end trade promotion management |
| Variable operating cost | Deliveries fail, are delayed, or need rework | Distribution exception management |

| Profit layer | Use case | Simple heading | Simple meaning | What it covers | Why it matters |
|---|---|---|---|---|---|
| Net sales protection | 1 | Shelf Availability | Make sure the product is actually available when the customer wants to buy it. | Shelf checks, stock gaps, replenishment follow-up, photo proof, task closure | No product on shelf means no sale, and poor availability silently bleeds revenue field. |
| Net sales protection | 2 | Assortment Optimization | Make sure the right products are listed in the right stores. | SKU selection by store, outlet-wise assortment, planogram fit, outlet-level range decisions link. | Too many or wrong SKUs create complexity; the right assortment drives conversion and sales link. |
| Net sales protection | 3 | Store Execution Audit | Make sure the store is following the expected standards. | Store visit planning, shelf photo capture, planogram compliance, issue logging, closure tracking platform | Without execution discipline, the store looks compliant on paper but not in reality platform |
| Gross margin protection | 1 | Promotion Control | Run promotions without losing money. | Promotion planning, approval, execution, settlement, ROI review resources. | Promotions are a major spend bucket, and poor control burns budget instead of creating profit resources. |
| Gross margin protection | 2 | Claim Settlement | Make sure promotion-related claims are paid correctly. | Claim validation, document matching, retailer settlement, accrual closure learning. | Wrong claims create leakage, delays, and disputes learning. |
| Variable operating cost protection | 1 | Delivery Exception Management | Fix delivery problems before they become bigger service failures. | Missed delivery windows, route failure, partial shipment, retailer rejection. | Failed deliveries create extra cost, delays, and relationship damage |
| Variable operating cost protection | 2 | Rescheduling and Escalation | Reassign and recover failed deliveries quickly. | New delivery slots, escalations, owner assignment, status tracking | Cuts delay cost and reduces service-level penalties. |
| Variable operating cost protection | 3 | Service-Level Tracking | Track whether customers received what was promised, on time. | SLA monitoring, closure logs, penalty tracking, customer communication | Keeps service quality high and avoids recurring operational friction |

# Tab 2

Automation Opportunities — Underserved or Expensive in FMCG

—-------------------------------Metrics taken/Data Supported—----------------------------------------------

Profit = Net sales - Costs

Let's break it into layers:

- Net Sales - Increase volume / availability / pricing. In FMCG, a major reason for net sales loss is stock-outs and poor shelf availability.

- Gross Margin - What percent of sales sticks after all the effort. In FMCG, trade promotions, discounts, rebates, claims attribute much to GM. Trade promotion spend is one of the biggest contributor 

- Variable operating costs - Major aspects of costs which has direct impact on top line margin. Distribution, inventory handling and exception cost. Distribution disruptions and failed deliveries create real cost and service penalties. 

- Fixed operating costs - Salary, Building and others (not interested to touch this)

- Shrinkage / leakage - Minimal amounts (maybe can be covered part of enterprise support tools. Not a good candidate for hackathon)

- Other operating income - Minimal impact when covered with core revenue from sales.

| Executive-reported challenge | Evidence | What it means in plain language | Profit layer / use case it supports |
|---|---|---|---|
| Supply-chain uncertainty and service reliability | In Protiviti’s 2025 CPG/Retail survey, 58% of respondents rated uncertainty around the core supply-chain ecosystem as a top risk—the highest-ranked issue. protiviti | Companies are worried that products, transport capacity, suppliers, or deliveries will not work as planned. | Variable operating cost: Delivery Exception Management |
| Service-level expectations | KPMG also identifies service-level expectations as a key supply-chain difficulty for consumer-goods companies. kpmg | Retailers expect accurate, complete, on-time deliveries; failures lead to rework, penalties, and stock-outs. | Variable operating cost: Delivery Exception Management |
| Logistics cost and capacity | KPMG lists logistics cost and logistics capacity as persistent supply-chain difficulties; the AFGC survey similarly identifies rising logistics and raw-material costs as the top two FMCG supply-chain issues. kpmg+1 | Getting products from warehouse to stores is expensive; when a delivery fails, the cost becomes even higher. | Variable operating cost: Delivery Exception Management |
| Promotional effectiveness | Salesforce reports that trade promotions are among the largest consumer-goods expenses, yet fewer than half—46%—deliver a positive ROI. salesforce | FMCG companies spend heavily on discounts and retailer offers, but most do not clearly prove that they made money. | Gross margin: End-to-End Trade Promotion Management |
| Need for better trade-promotion precision | KPMG reports that getting promotions right is a priority for more than two-thirds of CPG companies. kpmg | Companies want better approval, execution, tracking, settlement, and ROI control—not more blanket discounts. | Gross margin: End-to-End Trade Promotion Management |
| Retailer pressure and shopper competition | Bain’s 2025 consumer-products research says executives’ top concerns include increased competition for shoppers, reduced consumer spending, and increased pressure from retailers. bain | Brands need to win the moment of purchase—correct product, correct shelf, correct offer, correct price. | Net sales: Shelf Availability + Promotion Control |
| High promotion intensity but weaker efficiency in UAE | NielsenIQ reports that FMCG promotional activity remained high in the UAE, while promotion efficiency declined slightly year-on-year in a more competitive environment. zawya | Promotions are common in the UAE—but companies are getting less return for the money they spend. | Gross margin: End-to-End Trade Promotion Management |
| Fragmented operating models and stakeholder misalignment | PwC’s survey of 200+ global CPG senior executives identifies outdated operating models, fragmented AI adoption, and stakeholder misalignment as major growth constraints; nearly half cite misaligned stakeholder interests. pwc | Even when systems exist, Sales, Finance, Supply Chain, and field teams may not act from one shared process. | All three: Workflow-led orchestration and exception closure |

| Profit layer | Problem | Use case |
|---|---|---|
| Net sales | Products not available when customer wants to buy | Retail execution / on-shelf availability exception management |
| Gross margin | Promotions are badly planned, executed, or settled | End-to-end trade promotion management |
| Variable operating cost | Deliveries fail, are delayed, or need rework | Distribution exception management |

| Profit layer | Use case | Simple heading | Simple meaning | What it covers | Why it matters |
|---|---|---|---|---|---|
| Net sales protection | 1 | Shelf Availability | Make sure the product is actually available when the customer wants to buy it. | Shelf checks, stock gaps, replenishment follow-up, photo proof, task closure | No product on shelf means no sale, and poor availability silently bleeds revenue field. |
| Net sales protection | 2 | Assortment Optimization | Make sure the right products are listed in the right stores. | SKU selection by store, outlet-wise assortment, planogram fit, outlet-level range decisions link. | Too many or wrong SKUs create complexity; the right assortment drives conversion and sales link. |
| Net sales protection | 3 | Store Execution Audit | Make sure the store is following the expected standards. | Store visit planning, shelf photo capture, planogram compliance, issue logging, closure tracking platform | Without execution discipline, the store looks compliant on paper but not in reality platform |
| Gross margin protection | 1 | Promotion Control | Run promotions without losing money. | Promotion planning, approval, execution, settlement, ROI review resources. | Promotions are a major spend bucket, and poor control burns budget instead of creating profit resources. |
| Gross margin protection | 2 | Claim Settlement | Make sure promotion-related claims are paid correctly. | Claim validation, document matching, retailer settlement, accrual closure learning. | Wrong claims create leakage, delays, and disputes learning. |
| Variable operating cost protection | 1 | Delivery Exception Management | Fix delivery problems before they become bigger service failures. | Missed delivery windows, route failure, partial shipment, retailer rejection. | Failed deliveries create extra cost, delays, and relationship damage |
| Variable operating cost protection | 2 | Rescheduling and Escalation | Reassign and recover failed deliveries quickly. | New delivery slots, escalations, owner assignment, status tracking | Cuts delay cost and reduces service-level penalties. |
| Variable operating cost protection | 3 | Service-Level Tracking | Track whether customers received what was promised, on time. | SLA monitoring, closure logs, penalty tracking, customer communication | Keeps service quality high and avoids recurring operational friction |

#### Expiry & Near-Expiry Stock Management 

Especially critical for perishable and short-shelf-life food FMCG. Warehouse teams need automated first-expire-first-out alerts and a structured approval workflow for discounting, donating, or writing off near-expiry stock. This has direct, measurable financial impact (spoilage write-offs) but is rarely a first-class feature in general WMS tools.

—--------------------------------------------Vj—-------------------------------------------------------------------

| Use case 1 | Simple meaning | How we should differentiate | Customer problem solved |
|---|---|---|---|
| 1. Retail execution / on-shelf availability exception management | “Make sure the right product is actually on the shelf.” | Don’t sell it as a basic stock alert or audit app. Package it as an execution layer that combines shelf audit, photo proof, task assignment, replenishment escalation, and closure tracking platform. | Prevent lost sales from missing SKUs, reduce manual follow-up, and improve store compliance and visibility |

- Potential market size

Inventory / retail execution software is already a recognized category, and retail execution platforms are widely available platform

- Are we innovators or another shelf product?

Innovator only if you solve the exception workflow better than existing retail execution tools; otherwise it becomes a shelf product platform.softwareone+1.

| Use case 2 | Simple meaning | How we should differentiate | Customer problem solved |
|---|---|---|---|
| 2. End-to-end trade promotion management | “Plan, run, track, settle, and learn from promotions.”  It is the full cycle of planning the promotion, approving spend, confirming stock readiness, executing in channel, tracking performance, and settling the financial outcome. | Differentiate as a workflow-first TPM layer that is lighter, faster to deploy, and easier to use than enterprise TPM suites. Focus on approvals, execution, budget control, evidence capture, settlement, and ROI review in one flow. | Stop margin leakage, slow approvals, promo budget overruns, and weak ROI visibility. |

- Potential market size

TPM is a real and growing global market: estimates in the sources range around USD 0.79B to 1.04B in 2024–2026, with forecasts approaching USD 1.98B–2.38B by 2034–2035.

- Are we innovators or another shelf product?

Innovator if you simplify the workflow and bridge execution + settlement; shelf product if you only duplicate TPM feature lists.

| Use case 3 | Simple meaning | How we should differentiate | Customer problem solved |
|---|---|---|---|
| 3. Distribution exception management | “Fix delivery problems before they become customer/service problems.”  It covers failed deliveries, missed delivery windows, split shipments, route issues, and retail receiving exception | Position it as a distribution control workflow, not a TMS clone. Focus on delivery exceptions, missed windows, split shipments, store rejections, re-routing, escalation, and closure across operations and sales. | Reduce failed deliveries, reschedules, service penalties, and stock impact caused by supply chain exceptions. |

- Potential market size

Distributor management systems are a large market; one source estimates the global DMS market at USD 3.8B in 2025, projected to USD 9.1B by 2034, with FMCG as the largest end-user segment.

- Are we innovators or another shelf product?

Innovator if you own exception management across the chain; shelf product if you just replicate route planning or ERP logistics modules.