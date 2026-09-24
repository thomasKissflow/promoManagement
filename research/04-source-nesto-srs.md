# Source 4 — NESTO Promotions Management System SRS (a retailer's internal process)

Raw text: `sources/nesto-promotion-doc.md` (26 pages). The workflow images from pages 6 and 25 were viewed. **The POC is generic: use the shape, not the names.**

## Operating model
This is the **retailer's own view**: a hypermarket chain's head office decides which promotion articles go to which stores and in what quantity, then moves stock from the warehouse to stores. It's the downstream "execute" half of the deck, seen from inside the retailer. **SAP is the master data source.**

## Roles (8)
- HO Buyer
- HO HOD
- Store Buyer
- Private Label Buyer
- Private Label Warehouse Receiver
- Normal Warehouse Receiver
- Store Receiver
- Store Manager

## Flow (from the swimlane on page 6 and the flowchart on page 25)
1. **HO Buyer creates the promotion list.** Articles are picked from SAP (code, description, UOM, selling price, cost, category, division); the buyer also picks target stores.
   - Header fields: promo code (from SAP), name, deadline date/time, submission end time, period, start/end, photo, flyer type (Print/PDF).
   - Grid entry or Excel upload.
   - Saved as a draft until submitted.
2. **Notify.** Email and task go to Store Buyers, Store Managers and HODs with a link to the list.
3. **Store Buyer enters the required quantity per article.**
   - Must be **0 or more, never blank**.
   - Sees **current stock and 30- or 60-day sales** from SAP.
   - Download, edit and upload are supported.
   - **Reminder 1 hour before the deadline; the upload is disabled after it.**
4. **HO Buyer opens the consolidated report** (article × store quantities, DC stock, total).
   - Edits quantities to match availability.
   - **Submit freezes it.**
   - Each store sees only its own quantities.
5. **Division check:** Normal articles (division "00 cross") go to the HO Buyer; Private Label articles (N1–N9) go to the Private Label Buyer. Each buyer:
   - re-edits quantities
   - checks warehouse stock
   - if short, **arranges stock from the supplier**
   - if available, sends to the matching warehouse (the flowchart calls this document a "GRN", i.e. a pick requirement)
6. **Warehouse dispatch.**
   - Normal: enter dispatch qty and create a **stock transfer order in SAP** (STO number recorded).
   - Private Label: enter dispatch qty and create an **invoice / PO**.
   - Dispatch can be scheduled; export to Excel.
7. **Store Receiver** enters the received quantity.
   - The system shows the **variance (short / excess)** per store and article.
   - A discrepancy means confirming with the warehouse and re-dispatching, which **loops back to step 6**. The store generates a **GRV**.
8. **Final reports** for HO Buyer / HOD / Store Buyer: article × store totals, filtered by date.

## SAP data feeds named
- Site master (daily delta)
- Article master (code, description, UOM, department, division)
- Promotion master (code)
- Current selling price by site with validity dates
- Daily stock (DC and per store)
- Daily last-month sales per store

## Key insights for the POC
- Adds the **"stock readiness" stage** the deck only names in passing (Use case 2: "confirming stock readiness"): allocation → warehouse check → dispatch → receipt variance.
- **Deadline-driven collaboration** (a submission window, a reminder at T-1h, auto-lock) is a good native Kissflow demo moment. Scheduler integration and SLA are candidates, but both need verification.
- The **Normal vs Private Label branch** is a clean example of a conditional route. In our generic world it becomes "own-label vs principal-brand" or "DC-fulfilled vs direct-store-delivery".
- The **receipt-variance loop** (short / excess, then re-dispatch) is a second place for exception handling and an agent.
- **Scale warning:** the store × article grid is a *child-table-heavy* shape. master.md says process child-table REST writes 500'd on one tenant, so model lines as **separate dataform rows that reference the promotion** unless child tables are proven on our tenant (see capability map).

## How it fits the generic story
NESTO is the **retail partner's internal promotion execution**. In a distributor-centred POC it can appear as:
- (a) the **retail partner's portal** view: accept the promo, commit slots and quantities, confirm receipt, raise a deduction; or
- (b) the distributor's own **stock readiness and allocation** step before execution.

A decision is needed: see `09-open-questions.md` (Q1).
