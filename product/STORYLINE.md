# Demo storyline — "The loop closes" (Phase 1 · design section 1)

Status: **approved by Thomas 2026-09-24**. All names are provisional and fictional; a de-brand check happens in Phase 2. Every number is from our own seed world, not from the deck.

## The idea
One promotion can't show every stage live without faking weeks of time. So the story runs **two promotions for the same brand owner and retailer**, and the first one creates the second:

- **Thread 1 — "Summer Chill" (closing).** Ran 1 Jul – 31 Aug 2026. It's now in the money half: deduction → claim → dispute → settlement → claim pack → review.
- **Thread 2 — "Ramadan Hydration 2027" (being born).** The Next-Cycle Planner agent drafts it from Summer Chill's scorecard. It runs through the front half: proposal → build → budget → approvals → terms → readiness → execution.

The audience sees **both halves of the lifecycle on real records**. The review of one promotion becomes the plan for the next, which is the deck's "scored before the next cycle" promise shown rather than told.

## The cast (fictional)
| Role | Person | Organisation |
|---|---|---|
| Executive (CFO) | Hessa Al Suwaidi | Crescent Bay Distribution ("us") |
| Claims Analyst | Mariam Saleh | Crescent Bay |
| Trade Marketing (with KAM view) | Rania Aziz | Crescent Bay |
| Commercial Finance | Arjun Menon | Crescent Bay |
| Approver (GM) | Tariq Al Mansoori | Crescent Bay |
| Field Merchandiser (phone) | Joel Fernandes | Crescent Bay |
| Principal (brand owner) | Daniel Brooks, regional trade lead | Halden Beverages |
| Retail Partner (claims desk) | Faisal Qureshi | Palmgate Hypermarkets (14 stores, UAE) |

**Agents on stage:** Claim Intake · Exception Queue Worker · Straight-Through Settler · Principal Reporter · Next-Cycle Planner · Budget Guardian · Evidence Chaser · Deadline Shepherd.

## The promotions (illustrative seed numbers, AED)
| | Summer Chill (Thread 1) | Ramadan Hydration 2027 (Thread 2) |
|---|---|---|
| Brand owner × retailer | Halden Beverages × Palmgate | Halden Beverages × Palmgate |
| Window | 1 Jul – 31 Aug 2026 (UAE summer) | Ramadan 2027, approx. early Feb – early Mar (exact dates from a calendar API; to verify) |
| Mechanics | 15% price-off on the 1.5L juice range + display support (gondola ends) in 14 stores | Drafted by the agent: more display support, a smaller price-off, and an iftar-bundle free-goods line |
| Planned spend | 420,000 | ~610,000 |
| Envelope | Halden FY26 H2 Support | Halden FY27 H1 Support (cap 2.4M; 1.72M committed before this one) |

## The acts (core ≈ 17 min; ★ = optional)

### Act 1 — "Where's the money?" · Executive · 2 min
- Hessa opens the **governance cockpit**. It shows the four deck metrics live from our records:
  - claim validation cycle
  - % of spend with evidence
  - disputed value caught before payment
  - % of promotions reviewed before the next cycle
- Below them: envelope burn by brand owner, leakage recovered, and ROI by mechanic.
- An **agent activity strip** shows the overnight work: *"Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue."*
- She asks the **copilot**: "Which retailer over-claimed most this quarter?" A chart answers, and it drills down to Palmgate's Summer Chill deduction.
- **Shows:** control over the whole trade spend in one screen; agents doing the work while people slept.

### Act 2 — "Prove this deduction is wrong" · Claims Analyst · 4 min
- Palmgate's **deduction note** for Summer Chill arrived: a PDF in Arabic and English, AED 468,200 against 420,000 planned.
- The **Claim Intake Agent** has already read it into 5 normalised claim lines, linked to the promotion. This uses Kissflow's native document extraction if the probe confirms it, otherwise Gemini; the source is labelled honestly either way.
- Each line is **matched** against the plan, the store evidence and the simulated ERP invoices, with a **confidence score** and a plain-language explanation:
  - 3 price-off lines match actual sell-through (volume above plan but within tolerance and envelope) → already **settled straight through** by the agent (AED 277,400), with its reasoning shown.
  - Line 4, display support (14 stores × AED 12,000 = 168,000): **verified photos exist for only 11**. The **evidence gate** blocks 3 stores (AED 36,000).
  - Line 5: a **duplicate** of a price-off line already deducted in August (AED 22,800). The **Exception Queue Worker** found it with a rules check and explained it with AI.
- Mariam opens a blocked store and sees what the gate saw: no photo, and a missed visit.
- She clicks **Draft dispute**. The AI writes a bilingual letter citing the photos, the visit log and the earlier deduction. She edits it and sends. The dispute appears on the **dispute board** with an SLA clock.
- **Shows:** evidence gates money; line-by-line validation; the agent's work is visible and can be reversed.

### Act 3 — "Settle it without a fight" · Retail Partner · 2 min
- Faisal, in the **partner view**, sees the dispute *with the evidence already attached*.
- He accepts the duplicate and 2 of the 3 stores. For the third store he uploads a photo from their own staff. The AI checks it (display present, date inside the window) and Mariam accepts it.
- Settlement is approved. A **credit note** is generated (structured, e-invoice style) and a posting request goes to the simulated ERP.
- **Result:** AED 58,800 disputed, 46,800 recovered, and 12,000 accepted on the retailer's new evidence. It was caught **before payment**, and the cockpit number moves.
- **Shows:** the retailer is a user inside the flow; fewer disputes, faster closure.

### ★ Act 4 — "Show me what my support bought" · Principal · 2 min
- The **Principal Reporter agent** has built the Summer Chill **claim pack**: spend by mechanic, 100% of spend with evidence, a photo gallery per store, and sell-out uplift.
- Mariam submits it. Daniel (Halden) reviews it in his view and confirms. A **statement of account** is generated, and later a payment proof is uploaded.
- **Shows:** one record proves both sides; the brand owner's trust.

### Act 5 — "Was the lift real?" · Trade Marketing · 2 min
- Summer Chill closes into its **review**:
  - plan vs actual
  - a **baselined uplift**: incremental volume over a seasonal baseline, net of cannibalisation of the 1L range and a post-promo dip (all computed in code)
  - an **effectiveness score by mechanic**: display support outperformed price-off at hypermarkets
- The AI writes the verdict and caveats: "stop, start, continue".
- The **Next-Cycle Planner agent** has already drafted **Ramadan Hydration 2027**: more display, a smaller price-off, plus an iftar-bundle line, each with its reason. Rania opens the draft.
- **Shows:** learning feeds the next decision automatically, but a human decides.

### Act 6 — "Build it right the first time" · Trade Marketing · 3 min
*(Rebased in Phase 2 on the trade-activity backbone, design v2 §8.2 / §9.6.)*
- Rania completes the planner's draft as a **trade activity**: activity type (seasonal festival), sales unit, Palmgate at **chain** level, Halden **co-funding 60%**, the principal and document references, and lines that are **quantity-based** (SKUs, 14 stores, a target per store) or **lump-sum** (one amount, a document as proof), each with its tax.
- The **pre-event forecast** shows a volume and uplift range with its drivers (season, weather, last cycle) and a pre-event P&L; it reads "not applicable" on lump-sum lines.
- A **live budget bar** shows the Halden FY27 H1 envelope: this plan takes it to **97%**. **Budget Guardian** raises a warning and proposes moving 40K from a low-performing Dunefresh line.
- The **bounce predictor** flags 2 stores without targets and a crisps line whose brand is not Halden's. A live **"who will approve"** panel names every level's approver and the rule behind it. She fixes the flags and submits.
- **Shows:** nothing drafts outside an envelope; the budget and the route are checked *before* approval; it's as capable as enterprise TPM at the builder.

### Act 7 — "The right keys, the right people" · Commercial Finance → Approvers → Principal · 3 min
- **Role switch:** the item is visibly in Arjun's queue. Routing ran at submit: **funds review** runs because the envelope is at 97% under the Governed preset.
- Arjun sees committed vs available and a **funds risk score**: "Palmgate requests have historically run 18% above what's finally approved." He approves with a note.
- The **levels** decide, by name, from the approver directory: **Farah Mansour** (Key Account Lead) edits a line as co-author and approves level 1; levels 2 and 3 (**Khalid Nasser**, **Nadia Khoury**) play as a labelled presenter fast-forward that records each decision for its approver of record; level 4 runs because co-funding is below 100% and 610K is above 500K, and **Tariq Al Mansoori** reads the one-screen **AI approval brief** (rules verdict first, "Approve with note") and approves. Every approval re-verifies the routing record.
- **Halden approves** after the internal chain: Daniel Brooks sees what Halden co-funds (AED 366,000). A dispute would return it to Rania and bring it back through level 1.
- The plan is now **locked**; a later change needs an authorised revision.
- **Shows:** approval levels with names and reasons, segregation of duties, the principal's sign-off after the internal chain, and governance you can see.

### ★ Act 8 — "Agreement and readiness" · Trade Marketing → Retail Partner · 2 min
- **Trade terms** are generated in Palmgate's format, in English and Arabic. Sending them **issues the agreement** (Palmgate is a portal customer), and the activity waits on Palmgate's acceptance. Faisal accepts and commits the gondola-end slots. The activity becomes **Scheduled**, the order is recorded to the simulated ERP, and **readiness** runs because the seasonal activity type requires it.
- **Stock readiness:** the planned store quantities are checked against ERP stock, and 2 stores are short (flagged). Faisal later confirms receipt; one store is short by 24 cases, which triggers a re-dispatch. The **Deadline Shepherd** reminds and then locks the confirmation window.

### Act 9 — "Proof at the shelf" · Field Merchandiser (phone) · 2 min
- A demo **fast-forward** moves the clock into the Ramadan window. This is clearly labelled.
- Joel's phone shows today's visits. At Palmgate Al Barsha he photographs the gondola end. The **AI photo check** says: display present, 4 of 5 promoted SKUs visible, **price tag shows the old price**. It also confirms the photo was taken at the store (geofence).
- He says by voice: "Price tag is wrong, store manager will fix by 4 pm". That becomes an execution update and an exception, and Rania's **live status** reads: "12 of 14 stores verified; 1 price issue; 1 store not yet visited."
- The **Evidence Chaser** has already nudged the visit for the missing store, well before the claim window.
- **Shows:** evidence captured where it happens; the claim for this promotion is protected before it's ever filed.

### Close — back to the cockpit · Executive · 30 s
- The numbers moved during the demo: disputed value caught, evidence coverage, a new promotion committed inside its envelope.
- **"The loop closed: Summer Chill's proof and lessons became Ramadan's plan."**

## Side trips (30–60 s each, for Q&A)
- Budget Guardian **holds** a draft that would take an envelope over 100%.
- **Write-off** approval for a small, unrecoverable line.
- **Dispute SLA breach** escalates to the KAM.
- A **revision request** on a locked, approved plan.
- **Arabic** trade terms and an RTL view.
- A **second retailer claim format** (an Excel claim from Dunefresh) read by the same intake.
- The **agent console**: every agent's policy, recent runs and confidence thresholds (Admin).
- An **approval past its deadline**: the Deadline Shepherd moves Winter Hair Rituals into level 2's overdue step and the escalation (Nadia) can decide.
- **No approver found, and segregation of duties**: retire the key-account-lead row and the submit is blocked with Admin alerted; make the initiator the approver and segregation of duties removes her.
- The "**Kissflow under the hood**" moment: the same Summer Chill record in native Kissflow (process step, assignee, field locks).

## Time model
- The world is **anchored relative to today** (CAFM D70 pattern). "Summer Chill ended 3 weeks ago" stays true on any demo date. The Ramadan window comes from the calendar integration.
- The **fast-forward** in Act 9 is a visible demo control, never hidden.
- The two threads live in Kissflow as real records. A **Reset demo** control restores the starting state.

## What each role gets to show (coverage check)
| Role | Acts |
|---|---|
| Executive | 1, Close |
| Claims Analyst | 2, 3, 4 |
| Retail Partner | 3, 8 |
| Principal | 4 |
| Trade Marketing | 5, 6, 8, 9 (live status) |
| Commercial Finance | 7 |
| Approver | 7 |
| Field Merchandiser | 9 |

All 8 agents appear at least once. All four deck AI spots appear: forecast (Act 6), reading the evidence (Acts 2, 9), reconciling with confidence (Act 2), baselining the uplift (Act 5).
