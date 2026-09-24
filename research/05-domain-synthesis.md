# Domain synthesis — one generic promotion lifecycle from four sources

Each source sees a different slice of the same chain:

```
PRINCIPAL (brand owner, funds)  ⇄  DISTRIBUTOR / AGENCY ("us", governs)  ⇄  RETAILER (runs it, deducts)  →  STORES / OUTLETS
      deck upstream · Jaleel §5          deck core · Jaleel §3–4              deck downstream · NESTO (internal)
```

| Source | Whose view | Strongest contribution |
|---|---|---|
| Hackathon deck | Distributor in the middle | The six stages, the controls, the AI spots, pilot metrics, the ERP boundary |
| Brainstorming doc | Same, working notes | Four concrete **agents**, AI touchpoints, reconciliation states |
| Jaleel scope | Agency for principals, with distributors | Mechanic heads, outlet-level plan grid, lock-after-approval, two money trails, SOA and debit note, stock reports |
| NESTO SRS | Retailer head office → stores | Store allocation with deadlines, warehouse readiness, dispatch, receipt variance |

## Proposed generic lifecycle (to validate in design)
0. **Plan & fund.** Annual trade budget per principal / brand / category, the principal's support envelope, a rolling forecast, and a promo calendar with seasonal windows (Ramadan, Eid, back to school, national days, shopping festivals).
1. **Proposal.** Objective, success metric, accounts in scope, and the three-party agreement (principal / us / retailer).
2. **Budget request.** Support is requested from the principal and approved; allocation by category; a **live committed-vs-available check**.
3. **Build.** Mechanic, SKUs, accounts / stores, targets by store, and a spend plan. Built from a template or from last cycle's AI suggestion. **Forecast before approval.**
4. **Approve.** A two-step DoA from a matrix (amount × mechanic × account tier), with a risk score and a likely-to-bounce pre-flag.
5. **Publish.** Trade terms generated per retailer format; the order is recorded to the ERP; the partner accepts in the portal.
6. **Stock readiness** *(from NESTO)*. Store quantities, warehouse check, dispatch, receipt variance.
7. **Execute.** Store-level checklist, geotagged shelf photos, AI photo check, live completion %, and the evidence chaser.
8. **Claim (two-sided).**
   - Downstream: a retailer deduction or distributor debit note arrives in its own format → document read → matched against the plan → evidence gate → accept / dispute / write off.
   - Upstream: a claim pack goes to the principal → confirmed → SOA → payment proof.
9. **Settle.** Straight-through for high confidence; human review for borderline; credit note / e-invoice document; ERP posting.
10. **Review.** Plan vs actual, a baselined uplift (was the lift real?), an effectiveness score by mechanic, and the next-cycle planner draft.

## Candidate personas (to be trimmed; the deck says "five roles" for NOW)
| Persona | Side | Primary screens | Source |
|---|---|---|---|
| Trade Marketing Manager | us | build promotion, calendar, templates | deck, Jaleel |
| Key Account Manager | us | accounts, targets, retailer agreements, live execution | deck |
| Commercial Finance / Budget Controller | us | envelopes, committed vs available, DoA | deck |
| Approver (Head of Sales / GM / Finance Director) | us | approval queue with AI brief | deck |
| Field Merchandiser | us (mobile) | store visits, checklist, photo evidence | deck |
| Trade Finance / Claims Analyst | us | claim inbox, reconciliation, exception queue, disputes | deck, Jaleel |
| Supply / Warehouse coordinator | us | stock readiness, dispatch | NESTO |
| Executive / CFO | us | governance cockpit, leakage, ROI | deck |
| Principal (brand owner) | external | envelope approvals, claim packs, "what my support bought" | deck, Jaleel |
| Retail partner (buyer / claims) | external | accept terms, commit slots, raise deductions, see settlement | deck, NESTO |
| Admin | us | masters, DoA matrix, AI settings, integrations | CAFM pattern |

## Candidate entities (first pass, not yet typed)
- **Masters:**
  - Principal, Brand, Category, SKU/Article (barcode, UOM), Retailer / Account (group, format, claim format)
  - Store / Outlet (geo, channel, tier), Mechanic (FOC, QPS, price off, display, listing fee, gondola end, flyer, sampling, loyalty points…)
  - Seasonal Window, DoA Matrix, Fiscal Period, Tolerance rules, Retailer claim templates
- **Money:** Trade Budget (annual / RF), Principal Envelope (support agreement), budget commitments / ledger entries.
- **Work:**
  - Promotion (header, lifecycle) and Promotion Lines (SKU × account/store × plan qty / spend)
  - Trade Terms document, Store Allocation / Dispatch / Receipt
  - Execution Task / Store Visit, Evidence (photo, geo, AI verdict)
  - Retailer Deduction / Distributor Claim, Claim Lines, Match results
  - Upstream Claim Pack (to principal), Dispute, Settlement / Credit Note, ERP posting record
- **Learning:** Performance actuals (sell-in, sell-out, baseline), Effectiveness Scorecard, Next-cycle recommendation.
- **AI / agents:** Agent Run log (what each agent did, why, and its confidence), AI Conversation, AI Settings.

## Business rules found in the sources (seed of the "ten rules")
1. No promotion can be drafted outside an approved principal envelope. (deck)
2. The budget check happens **before** approval, against live committed vs available. (deck)
3. Approval authority comes from the DoA matrix, in two steps. (deck)
4. After approval only actuals are editable; changes need authorised revision; a top-up is a separate request. (Jaleel)
5. Every scheme gets a number-range id. (Jaleel)
6. **No payout without evidence**: the evidence gate. (deck)
7. Claims are validated line by line; a rejected line returns to the submitter to resubmit. (Jaleel)
8. Every claim ends as recovered, disputed or written off; a write-off needs approval. (brainstorming)
9. Every promotion must be reviewed before the next cycle's proposal for the same account and mechanic. (deck pilot metric)
10. Store quantities are ≥ 0 and never blank; submissions lock at the deadline with a T-1h reminder. (NESTO)
11. Receipt variance (short / excess) triggers re-dispatch or adjustment. (NESTO)
12. Disputes need a resolution SLA. (deck, as-is gap)

## Tensions to resolve in design
- **Scope size.** The deck's NOW is five roles and eight screens; the user wants "everything". We could build a coherent core first and treat the rest as later phases.
- **Retailer internal flow (NESTO)** vs the distributor-centred story (deck): include it as a module, a portal view, or leave it out.
- **Partner portal** (a real Kissflow Portal) vs app roles for external parties. CAFM used app roles first, with a portal as an optional later phase.
- **Line-item shape** (SKU × store): Kissflow child tables vs separate line dataforms (see the capability map).
