# Promotion Governance, demo video v2: storyboard

Audience: management at GCC FMCG distributors who are seeing the app for the first time. Kissflow shows this video to prospects.
The goal is a plain story from plan to paid: one idea per scene, a few memorable numbers, and the reason it beats how promotions run today.

- **Narration:** `narration.json`, 27 beats (after the first render merged `approve-principal` into `approve-levels`), voiced by Gemini TTS (narrator voice Kore). Joel's voice note is left out to keep the video simple.
- **Spoken length:** 3:23 at 150 words a minute. Kore read the old script at about 160 words a minute, so expect about 3:20 including the 0.35 s pad after each beat.
- **Video length:** about **3:50 to 4:00** once the fast-forwards and card holds are added. The old video ran 254 s of speech in a 319 s video, about 25% overhead. v2 must keep overhead under 40 s: fast-forward at 5-6x and keep silent holds to about 1 s.
  If the first render runs past 4:00, cut in this order: `approve-principal` (5.6 s), `review` (6.0 s), then the second sentence of `field-status`.
- **On screen:** the real app on demo data at the design instant (`atDesignInstant`, 24 Sep 2026 09:00 Dubai), recorded at 1920x1080 with the app zoomed 1.25.
  The overlay from `demo-video/record.spec.ts` (cursor, spotlight, fast-forward badge, dip to dark, full-screen cards) is reused. There is **no caption band**. Full-screen cards are used only for title, today, comparison and close.
- **Fictional names only:** Crescent Bay Distribution (the distributor), Halden Beverages (the brand owner), Palmgate Hypermarkets (the retailer), and the seed's people: Rania, Arjun, Farah, Khalid, Nadia, Tariq, Daniel, Joel, Mariam, Faisal, Omar and Salma.
- **Every spoken number is on screen when it is spoken:** 610,000 · 97 percent · 500,000 · four of five · twelve of fourteen · 468,200 · 36,000 · three stores · 22,800 · 46,800 · 421,400 · four documents · eight agents. 444,200 (the claim pack) is shown but **not spoken**: it is Round 1's AED 22,800 (the original July deduction, DN-PG-2244, settled in August) plus Round 2's 421,400, and a viewer who subtracts would think the caught 22,800 duplicate had been claimed from Halden. The "Number on screen" column names where each one appears.
- **Honesty:**
  - AI is named only where AI runs: the deduction reader, the shelf-photo check and the planner's explanation.
  - "Rules" is said where code decides: line checking, the evidence hold, level four, the accruer and the planner's mix. The posting split and the claim pack are described without an AI word (the pack is drafted by the Principal Reporter agent from posted rounds).
  - People are introduced by their job the first time (Rania in trade marketing, Arjun in finance, Joel a merchandiser, Mariam in trade finance, Daniel the brand owner), so a first-time viewer can follow who is acting.
  - The ERP is simulated, and both the screen and the voice say so.
  - The deduction reader runs live before `claim-read`. A live read can misread a line, and the code's check on the reading then flags it ("4 of 5 stored lines agree"). That take is wrong for a line that says "AI reads each line", so the recorder presses Regenerate until the check passes (at most four tries) and logs each retake.
  - Presenter fast-forwards are labelled in the app. The demo clock shows "fast-forwarded", and levels 2 and 3 show "Presenter: fast-forward". The recorder keeps both labels visible.
  - The Next-Cycle Planner is rules plus AI. Its plan lines come from rules (`src/agents/decisions.ts`) and AI writes the rationale, so the narration says "rules pick the mix, and AI explains why", not "AI drafted the plan".

## Two promotions, one journey

The seed puts two promotions at different points of the journey on the same day. The video uses both and says so:
- **Ramadan Hydration 2027** (`PRM-2027-0007`) covers plan, approval, terms and field proof. This is the guided demo's Acts 6 to 9.
- **Summer Chill** (`PRM-2026-0142`) has already run. It covers the deduction, finance, posting, the brand owner, the claim pack and the review. This is Acts 2 to 5.

The review scene closes the loop: the planner drafted Ramadan from Summer Chill's review.

**Recording order equals narration order:** Acts 6, 7, 8 and 9, then "Back to real time", then Acts 2, 3, 4 and 5, then Phase 4, Phase 5, agents and configuration. The guided demo runs Acts 2 to 5 first. The two promotions are independent records, but the first dry run must check two things:
- (a) Acts 2 to 5 still pass after the Act 9 clock fast-forward is cleared with "Back to real time".
- (b) "Open next-cycle draft" on Summer Chill's review still lands on the Ramadan builder after Ramadan has been submitted.

If (a) fails, record two passes, Ramadan and then Summer Chill and the rest, and join them. `mix.mjs` and `encode.swift` already work from `manifest.tsv` and `audio.json` timestamps, so each pass needs its own output and a concat step.

**Second pass (after the first review):** the Act 9 clock fast-forward to 4 Mar 2027 let the agents catch up to that date, and the Rebate Accruer opened Halden × Palmgate settlements for Sep 2026 to Feb 2027, months that have not happened on 24 Sep 2026. "Back to real time" does not undo records. So `change`, the rebates, the agents and configuration are a second pass from a fresh Rehearsal seed at the design instant: in a cut (dip to dark, recording paused) the recorder clears the origin's local storage (the demo snapshot, the clock, the catch-up marks) and loads the app again, exactly as the recording started. One recording, no join step.

Locators: use `e2e/story.ts`, `e2e/act6.spec.ts`, `e2e/act7.spec.ts`, `e2e/act9.spec.ts`, `e2e/phase4.spec.ts` and `e2e/phase5.spec.ts`, which match the current app. The old recorder's submit button label ("Submit for funds approval · AED 610,000") is out of date. The current label is "Submit · AED 610,000".

AI must be live when recording (the `/ai-proxy` calls, key from the project `.env`, never printed). If AI is off, the app shows "AI not used". That is honest, but it is the wrong take. Make no Kissflow calls.

## Scenes

Seconds are speech at about 160 words a minute, plus the pad and the visible actions. FF = fast-forward with the corner badge.

| # | id | s | Narration | On screen | Route and role | Clicks, spotlight, FF | Number on screen |
|---|---|---|---|---|---|---|---|
| 1 | `title` | 8 | This is Promotion Governance, built on Kissflow: one place to run trade promotions, from plan to paid. | **Title card** (text below) | Card over `/?as=trade#/trade/new/PRM-2027-0007` (preloaded under the card) | Fade in from dark. Card on. | none |
| 2 | `today` | 15 | Today, promotions are approved in a basic workflow, then run on spreadsheets and email. Proof is patchy, deductions are matched by hand, duplicates get paid, brand owners wait, and finance has no single trail. | **Today card** (text below). The bullets can fade in with the words. | Card | Card swap. Hold about 1.5 s after the line. | none |
| 3 | `plan` | 7 | Rania, in trade marketing, plans a Ramadan promotion for Halden Beverages at Palmgate Hypermarkets: 610,000 dirhams. | Builder step 1 "Activity": seasonal festival, Palmgate at chain level, Halden co-funding 60%, the three parties | trade · `#/trade/new/PRM-2027-0007` | Card off. Spot `Trade activity`, then the `Plan summary` aside. | "AED 610,000" in Plan summary |
| 4 | `plan-budget` | 8 | Before she sends it, the budget check shows Halden's budget at 97 percent, and suggests a fix. | Step 5 "Budget check": "97% · attention" and the Guardian's suggestion to move AED 40,000 | same | Click Builder steps "Budget check". Spot region `Checked now`. | "97% · attention" |
| 5 | `plan-route` | 11 | She sees who will approve, by name, and why. Gaps that would bounce the plan are flagged; she fixes them and submits. | Step 6 "Review & submit". Approval route: Funds review (envelope at 97.1%), L1 Farah Mansour, L2 Khalid Nasser, L3 Nadia Khoury, L4 Tariq Al Mansoori (with the reason), Principal Daniel Brooks. Bounce checklist with 3 "Blocking". | same, `?step=review` | Click "Review & submit". Spot list `Approval route` (3 s), then list `Bounce checklist`. **FF 5x:** fill the Al Ain and Ras Al Khaimah targets with 600 and press "Save fixes". Click "Submit · AED 610,000". Spot `Submitted` ("Sent to funds review"). | none spoken |
| 6 | `approve-funds` | 9 | Finance checks the funds first. Arjun sees a risk score with its reasons, and approves with a note. | Funds decision: Funds risk (score out of 100, medium; "Palmgate requests have historically run 18% above what was approved"), "Acting as Arjun Menon" | finance · `#/finance/approvals/PRM-2027-0007` | FF navigation. Spot region `Funds risk`. Check radio "Approve with note", press "Start from the facts", click "Approve with note · AED 610,000". Spot `Decision recorded` ("Funds approved · now with Farah Mansour, Key Account Lead"). | none spoken (the 18% shows but is not read) |
| 7 | `approve-levels` | 9 | Each level is a named person, up to the brand owner. The rules add level four, because the plan is above 500,000 dirhams. | Level decision. Farah approves level 1. The labelled "Presenter: fast-forward" approves levels 2 and 3 for Khalid and Nadia. The Approval route's Level 4 item reads "Level 4 required below full principal funding; Level 4 required above 500,000" (two reasons, so the line must not say "only"). | approver · `#/approver/decisions/PRM-2027-0007` | Click "Approve level 1 · AED 610,000". Click "Fast-forward levels 2 and 3", keeping its label on screen. Spot the Level 4 item in `Approval route`. Click "Approve level 4 · AED 610,000". | "500,000" (Level 4 reason) |
| 8 | `approve-principal` | — | (merged into `approve-levels` after the first render ran 4:16; Daniel's approval plays in the silent fast-forward before the terms) | Principal approval | principal · `#/principal/approvals/PRM-2027-0007` | FF: "Approve · AED 610,000" | none |
| — | (silent) | 3 | none | Trade terms generated and sent; Faisal accepts and commits the slots. Ramadan is Scheduled. | trade, then retail | **FF 6x**: `sendRamadanTerms`, then `acceptTermsAsRetailer`. Needed so Act 9 can start. | none |
| 9 | `field-photo` | 7 | Now jump ahead to Ramadan. Joel, a merchandiser, photographs the shelf, checked against the store's location. | Joel's phone. Demo clock status "fast-forwarded" (the label stays). Today's visits, then Shelf photo: "inside the 150 m geofence (demo location)". | field · `#/field/today`, then `#/field/capture/VS-2027-0007-al-barsha` | **Cut** (dip to dark): guided Go "Act 9 · Joel at the shelf", the presenter tooling off camera, guide closed. Spot status `Demo clock` (1.2 s). Click "Start the visit", then "Use illustrative photo". | none |
| 10 | `field-ai` | 9 | AI reads it: the display is up and four of five products are there, but the price tag is old. | AI photo check verdicts. The photo figure shows "SKUs 4/5", "Old price tag", "At the store". | same | FF 4x while AI runs. Spot region `AI photo check`. Click "Save photo". **FF 5x:** type "Price tag is wrong, store manager will fix by 4 pm", log it, then "Complete visit". | "SKUs 4/5" |
| 11 | `field-status` | 8 | Across the promotion, twelve of fourteen stores are verified. Gaps show up while the promotion is still running. | Rania's live status: "12 of 14 stores verified; 1 price issue; 1 store not yet visited" (the gaps the second sentence names; the 12 photos are labelled "Simulated field activity") | trade · `#/trade/execution` | FF navigation. Spot the Ramadan status card (`12 of 14 stores verified`). | "12 of 14 stores verified" |
| — | (silent) | 1 | none | none | none | **Cut**: "Back to real time", then go to the deduction. | none |
| 12 | `claim-read` | 8 | Now Summer Chill, an earlier promotion that has ended. Palmgate deducts 468,200 dirhams, and AI reads each line. | Deduction DN-PG-2291: Claim position, and "AI: What the reader found" with a live read ("read live", the lines add up to AED 468,200) | claims · `#/claims/inbox/DN-PG-2291` | In the cut before: press "Read the document with AI" and wait for the live result. Spot region `Claim position` (1.5 s), then `AI: What the reader found`. | "AED 468,200" |
| 13 | `claim-hold` | 8 | Rules check each line against the plan. 36,000 dirhams is held, because three stores have no photo proof. | Evidence gate · line 4: "11 of 14", "AED 36,000 held for 3 stores" | same | Spot region `Evidence gate · line 4`. | "AED 36,000 held for 3 stores" |
| 14 | `claim-dup` | 6 | And 22,800 dirhams is caught as a duplicate of a line Palmgate already claimed. | Line 5, the duplicate: the rules' finding "Repeats DN-PG-2244-L1 (PG-PO-7731): … AED 22,800 were already claimed on DN-PG-2244" (so "claimed", the word on screen) | same | Spot button `DN-PG-2291-L5 … AED 22,800` together with the "Repeats DN-PG-2244-L1" line. | "AED 22,800" |
| 15 | `claim-recovered` | 10 | Mariam, in trade finance, disputes both. Palmgate answers in its own portal, and 46,800 dirhams is recovered. | Dispute sent. Faisal's portal reply (accepts the duplicate and 2 stores, photo for Motor City). Claim position shows the recovery. | claims, then retail `#/retail/disputes/DSP-2026-031`, then claims `#/claims/inbox/DN-PG-2291` | Before the line, **FF 10x**: `recordAct2Match`, "Draft dispute · AED 58,800", "Send to Palmgate Hypermarkets · AED 58,800", `linkCloseAndDecideAct2`, Faisal's reply on DSP-2026-032 and the reply written on DSP-2026-031. The line opens on Faisal's reply (spotlit about 2 s). **FF 12x:** send it, `resolveAsAnalyst`, back to DN-PG-2291 until Claim position shows AED 46,800. Spot `Claim position` **before the word "46,800"**. | "AED 46,800" |
| 16 | `posting` | 9 | 421,400 dirhams, split into four documents and sent to a simulated ERP. A person approves it, never an agent. | Posting approval: "Documents to post" (4: customer credit note, fund draw, distributor share, margin adjustment). After approval: "Posted to the Simulated ERP". | finance · `#/finance/posting/PRM-2026-0142` | FF: `closeProofRework`. Spot list `Documents to post` before the line starts and keep it up until "A person approves". Then click "Approve posting · AED 421,400". Spot `Decision recorded`. Then **FF 5x**: `completeErpOnCatchUp` on `#/finance/erp` ("completed ERP posting … (Simulated ERP)"). | "AED 421,400", the 4 listed documents, "Simulated ERP" |
| 17 | `principal-proof` | 7 | Halden sees the proof behind every line, with the verified shelf photos, and accepts it. | Proof acceptance: lines, proof per line, "12 verified photos; showing 9" | principal · `#/principal/proof/PRM-2026-0142` | FF navigation. Spot list `Verified shelf photos`. Click "Accept the proof". Spot `Decision recorded` ("Accepted · now at Review"). | none spoken |
| 18 | `claim-pack` | 9 | An agent drafts the claim pack from what was posted, all backed by evidence. Halden confirms it and records the payment. | Claim pack CP-2026-014 (drafted by the Principal Reporter agent): Pack figures ("Claimed from the brand owner" AED 444,200, not spoken; "Posted spend with evidence" 100%). Halden's view: statement of account, Paid. | claims · `#/claims/claim-packs/CP-2026-014`, then principal · `#/principal/overview` | Spot `Pack figures`. Click "Submit to Halden Beverages · AED 444,200". **FF 5x:** confirm "Confirm AED 444,200", then record payment HB-PAY-90117. Spot `Statement of account`. | "100%" (Posted spend with evidence); 444,200 shown, not spoken |
| 19 | `review` | 7 | Was the lift real? Measured against a seasonal baseline, displays returned more than price cuts. | Review: Uplift figures; "Display returned 21.35 incremental cases per AED 1,000; price-off 15.97." | trade · `#/trade/reviews/PRM-2026-0142` | FF navigation. Spot `Uplift figures`, then the display-vs-price-off line. | none spoken |
| 20 | `next-plan` | 9 | From that review, an agent drafted the next plan, our Ramadan plan: rules pick the mix, and AI explains why. | The review's next-cycle recommendation (the planner's run, with its AI + rules tag), then the Ramadan builder (planner card "confidence 81% at the time of the run") | same, then `#/trade/new/PRM-2027-0007` | Spot the planner recommendation / AI + rules region. Click "Open next-cycle draft". Spot the region `Where this draft came from` on step 1. | none spoken |
| 21 | `change` | 11 | Plans change. To cancel a promotion in stores, the app shows who may ask, refuses anyone else, and routes a valid request to the right approver. | Crisps Bulk Rebate, Change requests. Raise as Omar: Eligibility "During the campaign only Khalid Nasser (level 2 from the directory) …", "Not eligible yet", button disabled. Then Khalid's request CHG-2026-0002 is applied by Omar. Change result: "Salma Rashed (level 3 from the directory …)". | trade · `#/trade/promotions/PRM-2026-0150?tab=approvals` | **Cut (second pass, fresh seed).** Click "Raise a change request", radio "Cancel", Raised by "Omar Haddad · initiator". Spot only the "Who may cancel now: …only Khalid Nasser…" line. **FF 8x:** open the page again so the raise form closes. Click "Apply cancel CHG-2026-0002". Spot the stage line of `Change result` ("Crisps Bulk Rebate moved to Cancellation: level 3: Salma Rashed … decides"). | none |
| 22 | `rebate-accrue` | 8 | Yearly agreements live here too. Once approved, a rules engine works out each month's rebate from that month's sales. | Halden × Dunefresh agreement (Salma approved level 1 in the seed) approved: Tariq at level 2, then Daniel ("Active: the Rebate Accruer accrues it from here"). Finance › Rebates: the Rebate Accruer (Rules), "Run the Accruer now", then the Accruer result opening one settlement per ended month. | approver `#/approver/decisions`, principal `#/principal/approvals`, then finance `#/finance/rebates` | **FF 5x:** "Approve at level 2", then "Approve the agreement" (spot `Agreement decision recorded` 1 s at 1x). Spot region `Rebate Accruer`. Click "Run the Accruer now". Spot `Accruer result`. | none |
| 23 | `rebate-settle` | 8 | Each month becomes a settlement that finance reviews, a person posts, and the brand owner can see. | REB-2026-0005: accrual rows ("Volume rebate · 2%") and posting documents. Then posting "Approve and post" (Parked, Simulated ERP), and Halden's rebate statement (row Completed). | claims `#/claims/rebates/REB-2026-0005`, then finance `#/finance/posting`, `#/finance/erp`, then principal `#/principal/rebates` | Spot table `Accrual rows`. Click "Send to posting approval". **FF 5x:** "Approve and post", then "Complete ERP posting". Spot table `Rebate statement for AGR-HAL-DUN-001`. | none |
| 24 | `agents` | 8 | Overnight, eight agents do the routine work. Each has an off switch, limits, and a receipt for every action. | Agent console: Agent figures "8 of 8", the agent cards with policy and runs | admin · `#/admin/agents` | FF navigation. Spot `Agent figures`. Point at the Straight-Through Settler's switch. Optionally switch it off ("Switched off", 7 of 8) and back on. Spot its runs list. | "8 of 8" |
| 25 | `honesty` | 5 | Rules decide. AI reads and explains. People approve the money. | Settler card "Rules · Clears lines for posting, by rules only; never posts". Claim Intake card "AI + rules · Never moves money". | same | Spot region `Straight-Through Settler`, then `Claim Intake`. | none |
| 26 | `config` | 8 | When policy changes, an admin edits the approval rules without code, and sees what will change before switching. | Configuration › Approval rules, Governed preset. Choosing Lean shows "What switching to Lean changes" and "Applies at the next submit". | admin · `#/admin/configuration` | FF navigation. Spot the preset group. Click radio "Lean". Spot region `What switching to Lean changes`. **Do not switch.** | none spoken |
| 27 | `compare` | 13 | Today, each step lives in a different tool. Here, every step shares one trail, from plan to paid. | **Comparison card** (text below). Rows fade in one by one. | Card | Card on. Hold about 5 s after the line so the six rows can be read. | none |
| 28 | `close` | 7 | Promotion Governance, built on Kissflow. Every dirham planned, proven and accounted for. | **Close card** (text below) | Card | Card swap. Hold 2 s, then fade to dark. | none |

Totals: 28 spoken beats and 508 words. About 200 s of speech plus 30 to 40 s of fast-forwards, cuts and card holds gives 3:50 to 4:00, so the overhead must stay under 40 s (or apply the cut order above).

## Card text (exact)

The cards use the old recorder's style: dark `#15171e` background, IBM Plex Sans, the Kissflow lockup from `src/ui/KissflowLogo.tsx`, and magenta `#cf2c91` for the accent.

### 1. Title card
- Logo: the Kissflow lockup
- **Promotion Governance**
- Trade promotions from plan to paid, in one place
- Chips: `Plan` `Approve` `Prove` `Claim` `Post` `Recover` `Learn` (Learn in magenta)
- Small: Built on Kissflow · Demo data, fictional companies

### 2. Today card
- **How promotions usually run today**
- Two blocks side by side:
  - **Approval** — A basic approval workflow
  - **After approval** — Spreadsheets and email
- Under them, five lines:
  - Store proof is patchy
  - Retailer deductions are matched by hand
  - Duplicate claims get paid
  - Brand owners wait for reports
  - Finance has no single trail
- Small: A typical picture across the industry, not any one company

### 3. Comparison card
- **Today vs with Promotion Governance**

| | Today | With Promotion Governance |
|---|---|---|
| Plan and approve | Approvers chased by hand; budget checked late | Approvers named by your rules before you submit, with a live budget check |
| Store proof | Photos scattered across chats and email | Shelf photos checked against the store's location and read by AI; unproven stores held |
| Retailer deductions | Matched by hand in spreadsheets | Every line matched to the plan by rules; duplicates caught before payment |
| Finance | Postings keyed by hand; no single trail | A person approves; rules split each posting into ERP documents; every step on record |
| Brand owner | Waits for reports, then questions the claim | Approves, accepts the proof and confirms the claim pack in their own view |
| Changes and rebates | Emails and side spreadsheets | Change requests checked against rules; rebates accrued monthly into settlements |

### 4. Close card
- Logo: the Kissflow lockup
- **Promotion Governance on Kissflow**
- One trail for trade marketing, finance, field teams, retailers and brand owners
- Chips: `Rules decide` `AI reads and explains` `People approve money` (the last in magenta)
- Small: Demo data, fictional companies · ERP simulated · Narration voiced by AI (Gemini text-to-speech) · kissflow.com

## Notes for the pipeline copy (demo-video-v2)

- **`narrate.mjs`:** v2 has no `joel` block. The copy must skip the Joel job when `cfg.joel` is missing (today it builds `{ id: "joel", … }` unconditionally). Everything else is unchanged: the key comes from the project `.env` in a header and is never printed.
- **`record.spec.ts`:**
  - **Spotlight:** the box comes down before anything scrolls, is drawn once its target has stopped moving (and once AI text above it has finished, where asked), and then follows the target on every frame, clamped to the pane it scrolls in. Fixed bars (the Demo clock) are spotlit where they are, never scrolled to. The pointer scrolls only to a target out of view.
  - **No sliced header:** the shells size to `100dvh`, which the 1.25 zoom pushed to 1350 px, so the window scrolled and cut the top bar. The overlay gives the shells `--app-vh: calc(100dvh / 1.25)` and stops the window scrolling; only the app's main pane scrolls.
  - **Presenter view of the text:** internal decision ids ("(D29)", "one-account demo, D30") and apply-mode codes ("M1", "(M2)") are taken out of the words on screen; the sentences and figures are as the app wrote them.
  - **No loading frames:** page loads and AI calls (the budget step's notes, the capture page, the shelf-photo check, Halden's AI cards) finish inside fast-forwards; the saved visit card (a stock illustrative shelf) plays inside the fast-forward after `field-ai`.
  - Keep the overlay, the `Recorder`, `beat` / `fast` / `cut` and the cards. Remove the Ask, Act 1 cockpit, Act 8 stock readiness and Joel voice-note blocks.
  - Add the Phase 4 and Phase 5 scenes from `e2e/phase4.spec.ts` and `e2e/phase5.spec.ts`.
  - The comparison card needs a table layout. Add CSS for `#dv-card table` (two text columns plus a row label, about 22 px).
- **Output:** `demo-video-v2/out/`. The final file is `demo/Promotion Governance - Kissflow demo v2.mp4`. Do not touch `demo-video/` or the v1 mp4.
- **Share copy:** `share.swift` (AVFoundation, no new dependencies) re-encodes the final file at 1280x720, H.264 about 700 kbps, soundtrack copied: `demo/Promotion Governance - Kissflow demo v2 (share).mp4`, under 28 MB. `share --info <file> [seconds…]` prints whether it plays, its length, size and tracks, and saves decoded frames. `render.sh` makes it after the main file.
