# Demo storyline — "The loop closes" (Phase 1 · design section 1)

Status: **approved by Thomas 2026-09-24**. All names are provisional and fictional; a de-brand check happens in Phase 2. Every number is from our own seed world, not from the deck. **Rebased in Rebase Phase 3 (6 Oct 2026):** Acts 1–5 and 9 and the Close now run on the trade-activity spine (design v2 §8.2), with the Phase 3 seed slice (S3) also live in Kissflow. Acts 6–8 were rebased in Phase 2. The presenter's guided demo (`app/src/shell/guidedSteps.ts`, 23 story beats) and the `storyline` e2e test follow this document beat for beat.

## The idea
One promotion can't show every stage live without faking weeks of time. So the story runs **two promotions for the same brand owner and retailer**, and the first one creates the second:

- **Thread 1 — "Summer Chill" (closing).** Ran 1 Jul – 31 Aug 2026. It's now in the money half: deduction → match → dispute → finance review → proof rework → posting approval → ERP posting → the principal's proof acceptance → claim pack → review.
- **Thread 2 — "Ramadan Hydration 2027" (being born).** The Next-Cycle Planner agent drafts it from Summer Chill's scorecard. It runs through the front half: proposal → build → budget → approvals → terms → readiness → execution and proof.

The audience sees **both halves of the lifecycle on real records**. The review of one promotion becomes the plan for the next, which is the deck's "scored before the next cycle" promise shown rather than told.

**Words the presenter uses for money (D29, D55):** the Straight-Through Settler **clears lines for posting**; it never settles and never posts. Money **posts** only in a posting round that a person in Commercial Finance approves. The ERP is **simulated** and every screen says so ("Simulated ERP"). The overnight settlements from before the rebase (STL-2026-0318 to 0323) read "Reversed before posting".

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

## The money half in numbers (binding; asserted in the seed and e2e tests)
| What | AED | Where it shows |
|---|---|---|
| Palmgate's deduction DN-PG-2291 for Summer Chill, 5 lines | 468,200 (against 420,000 planned) | Deductions · DN-PG-2291 |
| Matched / duplicate / unmatched | 445,400 / 22,800 / 0 → **Matched** | the record's Match panel |
| Cleared for posting overnight by the Settler (3 price-off lines) | 277,400 | "Posting rounds and credit notes" |
| Held by the evidence gate (line 4: 11 of 14 stores with verified photos) | 36,000 for 3 stores | Evidence gate · line 4 |
| Duplicate (line 5 repeats Palmgate reference PG-PO-7731, deducted in August) | 22,800 | line 5 |
| Disputed: DSP-2026-031 (36,000) + DSP-2026-032 (22,800) | 58,800 | Disputes board |
| Recovered: 24,000 (two stores) + 22,800 (duplicate) | 46,800 | dispute outcomes |
| Accepted on Faisal's Motor City photo | 12,000 | DSP-2026-031 outcome |
| Round 2 posted: 277,400 price-off + 132,000 display proven + 12,000 accepted | 421,400 | Posting approval |
| Round 2's four documents | credit note 421,400 · fund draw 216,720 · distributor share 160,533.34 · margin adjustment 24,080 | Posting approval |
| Claim pack CP-2026-014: Round 1 (22,800, pre-rebase) + Round 2 | 444,200 | Claim packs; Proof acceptance |
| Cockpit "Caught before payment" | 19.6K on the seed → 78,400 after Act 3 (recovered 8,000 → 54,800) | Cockpit |

## The acts (core ≈ 19½ min; ★ = optional)

### Act 1 — "Where's the money?" · Executive · 2 min
*(Rebased in Phase 3 on the trade-activity spine.)* **Lands on:** Executive · Cockpit, then Money trail · DN-PG-2291.
- Hessa opens the **governance cockpit**. It shows the four deck metrics live from our records (seed values in brackets):
  - claim validation cycle (4.2 days, read from the line decisions of record)
  - % of spend with evidence (96.9%)
  - disputed value caught before payment (AED 19.6K)
  - % of promotions reviewed before the next cycle (75%)
- Below them: envelope burn by brand owner, leakage caught per month, and return by mechanic.
- An **agent activity strip** shows the overnight work, word for word: *"Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue."*
- She asks the **copilot**: "Which retailer over-claimed most this quarter?" A chart answers: Palmgate AED 69,000, then Souqline Cash & Carry 6,000 and Dunefresh Supermarkets 3,400. The same list sits on the cockpit ("Over-claimed by retailer, last 90 days").
- Palmgate drills to its Summer Chill deduction on the **money trail**: AED 468,200 claimed, 3 lines cleared for posting (AED 277,400), and the note that cleared lines post in a round at posting approval, by a person in Commercial Finance. The old overnight settlement STL-2026-0318 reads "Reversed before posting". The money trail's postings by round show Summer Chill's Round 1 (AED 22,800, pre-rebase, posted to the Simulated ERP); the trail ends at **Posted** (AED 734,650 on the seed), not "settled".
- **Shows:** control over the whole trade spend in one screen; agents doing the work while people slept.

### Act 2 — "Prove this deduction is wrong" · Claims Analyst · 4 min
*(Rebased in Phase 3.)* **Lands on:** Claims Analyst · Deductions · DN-PG-2291, then Finance review · PRM-2026-0142.
- Palmgate's **deduction note** for Summer Chill arrived on its statement: a PDF in Arabic and English, AED 468,200 against 420,000 planned.
- The **Claim Intake Agent** has already read it into 5 lines ("Read by Claim Intake (AI + rules) · 94% at intake"); the reading is labelled as AI.
- The rules **match** each line to Summer Chill's activity lines (account, stage, period, brand, amount, invoice no.), each with a **confidence score** and a plain-language reason. The deduction is classified **Matched**: AED 445,400 matched, 22,800 duplicate, 0 unmatched.
  - 3 price-off lines match actual sell-through (volume above plan but within tolerance and envelope) → already **cleared for posting** overnight by the Settler (AED 277,400), with its reasoning shown.
  - Line 4, display support (14 stores × AED 12,000 = 168,000): **verified photos exist for only 11**. The **evidence gate** holds 3 stores (AED 36,000).
  - Line 5: a **duplicate** of a price-off line already deducted in August (AED 22,800). The **Exception Queue Worker** found it with a rules check and explained it with AI.
- Mariam opens a blocked store (Palmgate Motor City) and sees what the gate saw: no shelf photo inside the window, and a missed visit.
- She records the match the rules found, then clicks **Draft dispute · AED 58,800**. The AI writes a bilingual letter citing the photos, the visit log and the earlier deduction. She edits it and sends. Two disputes (DSP-2026-031, DSP-2026-032) appear on the **dispute board**, each with its route, owner and SLA clock (10 days).
- She **links** DN-PG-2291 to Summer Chill. The screen says how: "M1 · Link applied now because you are also the current assignee (one-account demo, D30)". With separate users this is **M2**: a hand-off recorded for the activity's step holder, who applies it. She closes the deduction; the remainder was already disputed.
- The link moves Summer Chill to **finance review**. With 3 stores short of proof it is outside the Settler's limits (confidence at least 0.90, at most AED 150,000 a line, nothing held, disputed or anomalous), so a person decides. The line decisions suggest **Send to posting + Insufficient proof** ("AED 36,000 of it for missing proof"); Mariam records it, and a **proof rework** opens with Rania. The clean lines post once it closes.
- **Shows:** evidence gates money; line-by-line matching; the agent's work is visible, and a person decides what it cannot.

### Act 3 — "Settle it without a fight" · Retail Partner → Claims Analyst → Trade Marketing → Commercial Finance · 3 min
*(Rebased in Phase 3.)* **Lands on:** Retail Partner · Desk, Claims Analyst · Disputes · DSP-2026-031, Trade Marketing · Execution · PRM-2026-0142, Commercial Finance · Posting approval · PRM-2026-0142, then ERP monitor.
- Faisal, in the **partner view** (on his phone), sees the dispute *with the evidence already attached*.
- He accepts the duplicate and 2 of the 3 stores (Silicon Oasis and Al Qusais, AED 24,000). For Palmgate Motor City he sends a photo from his own staff. Mariam checks it (the AI photo check when a reading is stored; display present, date inside the window), confirms the display and resolves both disputes.
- **Result:** AED 58,800 disputed, 46,800 recovered, and 12,000 accepted on the retailer's new evidence. It was caught **before payment**, and the cockpit number moves (19.6K → 78,400).
- **The proof rework closes:** the Exception Queue Worker re-checks it and it passes now that the missing-evidence dispute is resolved. Rania returns Summer Chill to finance review, and the round parks for posting. The presenter holds the initiator's slot: the return is recorded for Rania Aziz, and the screen says so.
- **Posting approval:** Round 2 is parked as AED 421,400 in **four documents** from the posting rules: the customer credit note (with per-line tax, e-invoice style), the fund draw (216,720), the distributor share (160,533.34) and the margin adjustment (24,080). Arjun approves it. No agent acts at posting approval; a send-back would reverse the parked set before anything posts.
- **ERP monitor:** the ERP references come back on the next catch-up, simulated and labelled so. The Settler's watch completes ERP posting, and Summer Chill goes on to Halden's proof acceptance.
- **Shows:** the retailer is a user inside the flow; fewer disputes, faster closure, and posting a person approves.

### ★ Act 4 — "Show me what my support bought" · Principal · 2 min
*(Rebased in Phase 3.)* **Lands on:** Principal · Proof acceptance · PRM-2026-0142, Claims Analyst · Claim packs · CP-2026-014, then Principal · Overview.
- Halden sees the **Principal Reporter's** proof pack on the activity: claimed on the lines AED 444,200 · posted AED 444,200, proof per line, the verified shelf photos (12; the screen shows 9, then "Show all 12 verified photos") and only the posted documents Halden may see (the credit note and its fund draw, not the internal distributor share or margin).
- Daniel **accepts the proof**, and Summer Chill moves to Review. Had he chosen to dispute it, the screen would show the route first: a Pricing Issue, for example, is reviewed by the initiator (Rania Aziz) and then comes back to Halden.
- The Principal Reporter has built Summer Chill's **claim pack** from the posted rounds: AED 444,200 (Round 1 22,800 + Round 2 421,400), spend by mechanic, 100% of spend with evidence, photos per store, and sell-out uplift. Mariam submits it; the amount is fixed at submission.
- Daniel reviews it in his view and confirms. A **statement of account** (SOA-2026-014) is generated, and he records the payment proof.
- **Shows:** one record proves both sides; the brand owner's trust.

### Act 5 — "Was the lift real?" · Trade Marketing · 2 min
*(Rebased in Phase 3.)* **Lands on:** Trade Marketing · Reviews · PRM-2026-0142, then New promotion · PRM-2027-0007.
- Summer Chill closes into its **review**:
  - plan vs actual
  - a **baselined uplift**: +33.94% gross over a seasonal baseline of 32,477.47 cases, net **7,610.96 incremental cases** after cannibalisation of the 1L range (2,551.27 cases, Orange 1L and Mango 1L) and a post-promo dip (860.3 cases), all computed in code
  - an **effectiveness score by mechanic**: display support returned 21.35 incremental cases per AED 1,000 against 15.97 for price-off at hypermarkets
- The AI writes the verdict and caveats: "stop, start, continue".
- Rania **closes the review** on the activity spine, which completes Summer Chill. If Act 4 was skipped, Summer Chill still waits on Halden's acceptance: "Accept as Halden (fast-forward, recorded)" records a real acceptance for the principal of record first, labelled.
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
*(Rebased in Phase 3.)* **Lands on:** Field Merchandiser · Today, Trade Marketing · Execution, then Execution · PRM-2027-0007.
- A demo **fast-forward** moves the clock into the Ramadan window ("Demo clock: fast-forwarded to 4 Mar 2027"). This is clearly labelled. Ramadan moves into execution through its own steps: readiness is confirmed on the start date for its holder of record (Faisal Qureshi), recorded and labelled as a presenter fast-forward, and the field activity that would have happened by then is written as simulated (12 verified shelf photos, 14 visits planned).
- Joel's phone shows today's visits and the **Evidence Chaser's** nudges (Palmgate Al Barsha, Palmgate Mirdif). At Palmgate Al Barsha he photographs the gondola end. The **AI photo check** says: display present, 4 of 5 promoted SKUs visible, **price tag shows the old price**. It also confirms the photo was taken at the store (inside the 150 m geofence; the demo location in a demo room).
- He says by voice: "Price tag is wrong, store manager will fix by 4 pm". That becomes an execution update and an exception (price issue, fix by 16:00), and Rania's **live status** reads: "12 of 14 stores verified; 1 price issue; 1 store not yet visited."
- The **Evidence Chaser** has already nudged the visit for the missing store, well before the claim window.
- **Proof on the activity line:** in Execution & proof, Joel's photo lands on Palmgate Al Barsha's activity line ("4 Mar 2027, 10:40 by Joel Fernandes: Old price tag"), which keeps it from counting until the store fixes it. "Verified shelf photos on 12 of 14 photo lines"; Palmgate Mirdif has none yet.
- **Shows:** evidence captured where it happens; the claim for this promotion is protected before it's ever filed.

### Close — back to the cockpit · Executive · 30 s
**Lands on:** Executive · Cockpit.
- The numbers moved during the demo: disputed value caught before payment (19.6K → 78,400 after Act 3), evidence coverage, and Ramadan Hydration 2027 committed inside its envelope (Halden FY27 H1 at **97% of AED 2.4M**). The cockpit's "Settled" stays within what retailers claimed, because the overnight sets reversed before posting no longer count (D116).
- **"The loop closed: Summer Chill's proof and lessons became Ramadan's plan."**

## Side trips (30–60 s each, for Q&A)
- Budget Guardian **holds** a draft that would take an envelope over 100%.
- **Write-off** approval for a small, unrecoverable line (Dunefresh, AED 3,400, DSP-2026-028; on record from before the rebase).
- **A brand owner's dispute, routed by rule:** a labelled fast-forward walks Chill Back to School (PRM-2026-0147) on its own steps through finance review, posting approval and the Simulated ERP, then Halden disputes its proof on pricing. The dispute route sends a Pricing Issue to the initiator, Omar Haddad (Key Account Manager), who answers it in Execution & proof; it then goes back to Halden to accept or dispute again.
- **The Settler inside its limits:** Bars Back to School (PRM-2026-0144). Once its two overnight deductions are linked, the Settler completes finance review (AED 65,100 cleared for posting). Posting approval shows two documents (the distributor share and margin adjustment are zero, and the screen says so). A person approves it, or sends it back, which reverses the parked set before anything posts.
- **Intake from every channel:** the Deductions page offers one waiting sample per channel (a statement deduction, Faisal's portal claim PC-PG-3001, an email, a WhatsApp message and a paper claim typed by hand). A sample read is labelled "Simulated read": no model is called, and Claim Intake's rules check the lines.
- A **revision request** on a locked, approved plan.
- **Arabic** trade terms and an RTL view.
- A **second retailer claim format**: an Excel claim from Dunefresh (DF-CLM-0612.xlsx) read by the same intake into a deduction, with its line cleared for posting by the Settler overnight.
- The **agent console**: every agent's policy, recent runs and confidence thresholds (Admin). Only the Straight-Through Settler clears money, by rules, and it never approves a posting. Undo reopens a cleared line.
- An **approval past its deadline**: the Deadline Shepherd moves Winter Hair Rituals into level 2's overdue step and the escalation (Nadia) can decide.
- **No approver found, and segregation of duties**: retire the key-account-lead row and the submit is blocked with Admin alerted; make the initiator the approver and segregation of duties removes her.
- The "**Kissflow under the hood**" moment: the same Summer Chill record in native Kissflow (process step, assignee, field locks).

## Time model
- The world is **anchored relative to today** (CAFM D70 pattern). "Summer Chill ended 3 weeks ago" stays true on any demo date. The Ramadan window comes from the calendar integration.
- The **fast-forward** in Act 9 is a visible demo control, never hidden. So are the presenter's recorded moves in other roles' slots (the levels in Act 7, the proof rework in Act 3, Halden's acceptance in Act 5 when Act 4 is skipped): each is recorded for its holder of record and labelled.
- The ERP is a simulated adapter: parking, posting and the returned references are labelled "Simulated ERP" wherever they show.
- The two threads live in Kissflow as real records. A **Reset demo** control restores the starting state.

## What each role gets to show (coverage check)
| Role | Acts |
|---|---|
| Executive | 1, Close |
| Claims Analyst | 2, 3, 4 |
| Retail Partner | 3, 8 |
| Principal | 4, 7 |
| Trade Marketing | 3 (proof rework), 5, 6, 8, 9 (live status, proof on the line) |
| Commercial Finance | 3 (posting approval, ERP monitor), 7 |
| Approver | 7 |
| Field Merchandiser | 9 |

All 8 agents appear at least once. All four deck AI spots appear: forecast (Act 6), reading the evidence (Acts 2, 9), reconciling with confidence (Act 2), baselining the uplift (Act 5).
