# Source 3 — Jaleel Stratex portal scope of work (a real client scope)

Raw text: `sources/jaleel-promotion.md`. The deck's "two written client scopes" line likely refers to this document and NESTO. **The POC is generic: use the shape, not the names.** No Jaleel, distributor or brand names go into the POC.

## Operating model
The scope's author is a marketing and sales entity acting for **non-resident principals** (brand owners). **Distributors** across UAE / Oman / Qatar / Kuwait / Bahrain / KSA execute in-market. This is exactly the deck's "we sit in the middle" model:

**principal ↔ Stratex (brand team, MIS, finance) ↔ distributors ↔ outlets.**

Internal teams: Brand team (Brand Executive and hierarchy), Sales, MIS, FTL (freight/logistics), Finance.

## Modules and what they teach us
### 1. Masters
- **Article master:** code, description, barcode (multiple), UOM with factor.
- **Customer / outlet master:** code, name, location, channel, hierarchy, customer group.
- Brand-team hierarchy drives workflow and notifications.
- User-level table privileges.
- **SAP integration** for customer / article / vendor masters and the cost sheet.
- **Budget:** annual budget upload (Excel) plus a quarterly **rolling forecast**.

### 2. Distributor stock reporting (weekly and monthly)
- **Weekly:** the distributor uploads a closing-stock file (barcode, article, closing stock). The system builds the report:
  - opening stock, purchases, sales, others, closing stock
  - 4-, 8- and 12-week average sales
  - 4-, 8- and 12-week stock ratio
- **Monthly:** adds **MSL** (minimum stock level), **GIT** (goods in transit), Variance/MSL, average sales and **STR** (stock turnover ratio).
- Brand Executive verifies, then the principal is notified and can download.
- Relevance: gives us **sell-through data** for promotion baselining (the deck's "visibility stops at sell-in").

### 3. Monthly Promotion Plan, "LSP" (**core to us**)
- The distributor proposes promotions per brand under **mechanic heads: FOC (free of charge), QPS (quantity purchase scheme), Price offer, Display support, …**.
- The per-outlet grid has, for each scheme and objective:
  - outlet
  - AVG (average sales)
  - PLAN
  - ACTUALS
  - SPEND PLAN
  - ACTUAL SPEND
  - % SPEND
  - TOTAL
- **Summary sheet** columns: channel, number of outlets, objective, activity, SKU, planned qty, average sales, target value, spend %.
- Rules:
  - A **number range** for every scheme (sequence id).
  - **After approval, only actuals are editable.** Once actuals are in, the whole record locks.
  - Editing an approved scheme needs **user authorisation** (a change request).
  - Additional quantity can be added on the same screen (a top-up).
- The brand team evaluates against several reports (weekly, ageing, GIT, SP budget, secondary budget), then approves through the hierarchy. The distributor and backend team are notified, status is visible, and there's an **alert for the claim-submission date**.

### 4. Claim submission (debit note from the distributor)
- **Today:** sorted by scheme, summarised by LSP, calculated by hand, soft copy for approval, original by courier.
- **To-be:**
  1. The distributor uploads actuals against the approved LSP, plus PDF support.
  2. The brand team approves or rejects **each claim line**. A rejected line goes back to the distributor to resubmit.
  3. The approved summary is **parked in SAP** and MIS is notified.
  4. MIS posts, and a **system-generated, non-editable credit note** appears in the portal with an email.
  5. The distributor downloads and **confirms the SOA** (statement of account).

### 5. Debit note to the principal (the upstream claim)
- **Today:**
  - After the special promotion account is released, the brand executive prepares a debit note with support (emails, invoices, outlet debit notes) by the 20th.
  - A balance-confirmation letter goes out on the 1st.
  - The principal signs it, pays by the 20th, and sends a SWIFT copy.
- **To-be:** debit note uploaded → principal notified and confirms → SOA updated → principal confirms the SOA → principal uploads the SWIFT copy.

### 6. Supply chain (out of scope for promotion)
- Suggested order quantity every 15 days from MSL / budget / RF / GIT.
- RFQ → PI → PO (SAP) → principal updates production / stuffing / transit → document tracking → sales invoice → GRN.
- Relevance: only the "stock readiness for a promotion" check.

## Key insights
- The upstream and downstream claims are **two separate money trails**. The distributor claims from us, and we claim from the principal. The deck's two-sided reconciliation is exactly this.
- **Mechanic heads** (FOC / QPS / Price off / Display support / …) should be a first-class master that drives the claim-calculation rules.
- **Lock-after-approval plus actuals-only editing plus authorised change** is a strong governance behaviour to show. Kissflow per-step field permissions fit it naturally.
- **SOA confirmation** and **balance confirmation** are good "partner inside the flow" moments.
