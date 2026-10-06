# Demo guide — Promotion Governance

Status: for a 20-minute mixed executive and operations audience (about 23½ minutes with the two ★ acts). All names
are fictional (Crescent Bay Distribution and cast); never use a client name. Sources: `product/STORYLINE.md` (the
approved script), `app/src/shell/guidedSteps.ts` (the built guided-demo data, which is what actually runs on screen),
the e2e story specs (`app/e2e/story.ts`, `storyline.spec.ts`), DECISIONS.md D53–D118, and the rebase phase 3 reports
under `.superpowers/sdd/rebase-phase-3/`. Updated after Rebase Phase 3 (6 Oct 2026): the money half of the story
(deductions, finance review, posting, ERP, the principal's proof acceptance) now runs on the trade-activity spine.

## Setup

**Where to run it**
- **Standalone dev server:** `cd app && npm run dev` → `http://127.0.0.1:5192`. Demo data, always resettable.
  `?data=kf` reads the live Kissflow app through the dev proxy instead (reads only unless the server was started
  with `KF_PROXY_WRITES=1`).
- **Inside Kissflow:** `https://<KF_DOMAIN>/view/application/Promotion_Management_POC_A00/ui` (`docs/DEPLOY.md`).
  The rebased backend and seed are live there: the trade activity graph (46 steps) with seed slice S2's 24
  activities (5 Oct), and Phase 3's slice S3 (6 Oct): 12 deductions, 14 posting sets, 5 dispute routes,
  PRM-2026-0145 at finance review, and all 10 Settler runs re-worded to "cleared for posting". The
  legacy items the rebase replaced were retired, never deleted (see gotcha 10). Present Phase 3 inside Kissflow
  only with the Phase 3 UI build deployed there.
  **Live data is single-use:** nothing in Kissflow is ever deleted, so every write the storyline makes stays,
  and the next walk starts from where this one ended. On Kissflow, one walk records the match and the link on
  DN-PG-2291 and closes it, posts Summer Chill's Round 2, records Halden's acceptance and completes Summer Chill,
  then approves Ramadan Hydration 2027 and moves it into execution. Rehearse on **Rehearsal** data (below), and
  switch back to Kissflow for the real run.

**Have two files on the presenting machine.** Act 3 needs a shelf photo for Faisal to upload for Palmgate Motor City
(the photo check reports what it actually sees, so use a real gondola-end photo); Act 4 needs a small PDF as
Halden's payment proof. Joel's Act 9 photo needs nothing: use **Use illustrative photo**.

**Roles.** `?as=<role>` jumps straight to a role's landing page: `executive`, `claims`, `trade`, `finance`,
`approver`, `field`, `principal`, `retail`, `admin`. Without it, the app uses the last role stored in the
browser, or falls back to the Executive cockpit. In presenter mode, the "Viewing as" switcher in the rail (or
the phone shell) does the same thing with a click.

**Presenter mode.** On automatically outside the Kissflow iframe. Inside Kissflow it turns on when the
dev-runtime probe answers (`kf.app.getRoles()` resolves only in a builder/developer session, master.md §6.7);
if it doesn't come on, press **Alt+Shift+P** (Option+Shift+P on a Mac) inside the app: that toggles presenter
mode and remembers it in this browser. `?dev=1` / `?dev=0` still force it either way (useful to preview exactly
what a real, non-presenter user sees). It adds: the role switcher, the guided demo panel, the data switch, the
presenter menu (top bar: "Component gallery" and "Kissflow connection", i.e. `/dev/kf`), and the amber
demo-clock bar whenever the clock is fast-forwarded.

**Data switch: Kissflow (live) or Rehearsal (local demo data).** In the guided panel (under the progress bar),
on `/dev/kf` and on `/dev/data`. Inside Kissflow the default is Kissflow. Rehearsal runs the same app on the
local demo seed, writes nothing to Kissflow, and every screen shows an amber **Rehearsal: local demo data** chip.
The choice is kept in this browser and applied with a reload. A `?data=` in the address still wins. Outside
Kissflow the switch moves the page between `?data=kf` and demo data.

**Guided demo panel.** Open or close it with the **G** key, or the "Guided demo" button in the top bar. It
holds the **storyline (23 steps)** and **9 side trips**. It docks beside the app on screens 1024px and wider
(folding into a bar under the page instead, so the app keeps its own layout, unless the window is 1600px or
wider); on narrower screens it opens as a bottom sheet. Each step has a Go button that switches role, navigates
to the right page, and opens the right record; the bar's **Next** / **Previous** (or the **]** and **[** keys)
walk the steps in order. The bar shows "Step n of 23 · role · person · page · record", the talking point and any
presenter note. The panel remembers its place across a reload.

The 23 steps: Act 1 (1) · Act 2 (2: the deduction, finance review) · Act 3 (5: Faisal replies, Mariam resolves,
the proof rework closes, Arjun approves the posting, ERP on the next catch-up) · ★ Act 4 (3: Daniel accepts the
proof, the claim pack, Daniel confirms) · Act 5 (1) · Act 6 (1) · Act 7 (3) · ★ Act 8 (3) · Act 9 (3: Joel at
the shelf, Rania's live status, proof on the activity line) · Close (1).

**Reset demo — two controls, not the same thing:**
- `/dev/data` (a side trip in the guided panel, "Demo data") resets the data and the demo clock only.
- The guided panel's own **Reset demo…** resets the data, the clock, *and* the panel's own place in the script.

Use the guided panel's Reset before presenting, so you don't restart parked on a later act.

**On live Kissflow data there is no data reset.** The guided panel's "Reset demo…" says so plainly (nothing in
Kissflow is ever deleted) and offers **Switch to rehearsal** or **Restart the guide only** (Act 1 and real time,
data untouched); `/dev/data` shows the same note instead of its Reset button.

**Fast-forwards: always visible, always labelled, always recorded for the person of record.** The presenter
holds every slot in a one-account demo, so wherever the story needs someone who is not on stage, the screen
records a real decision for the person of record and says so:
- **Act 3, the proof rework:** the return is recorded for Rania Aziz (the initiator's slot; the guided bar says so).
- **Act 7, levels 2 and 3:** "Fast-forward levels 2 and 3" records Khalid Nasser's and Nadia Khoury's approvals.
- **Act 5 with Act 4 skipped:** "Accept as Halden (fast-forward, recorded)" records Daniel Brooks's acceptance.
- **Act 9's Go:** moves the demo clock to 4 Mar 2027 (inside the Ramadan window) and walks Ramadan into execution
  on its own steps: "Readiness confirmed for Faisal Qureshi on the start date (presenter fast-forward)" (and, if
  Act 8 was skipped, the Deadline Shepherd's start-date confirmation and the customer acceptance too), each
  recorded for its holder of record and said on screen. While the clock
  is moved, every screen shows an amber bar, "Demo clock: fast-forwarded to 4 Mar 2027", with **Back to real
  time** to snap back.
- **The KAM side trip:** walks Chill Back to School to Halden's pricing dispute (see Side trips).

On Kissflow data each of these writes real, permanent records.

---

## The acts

Act times are the guided panel's: 19½ minutes for the core acts, 23½ with Acts 4 and 8 (both ★). Skip the ★ acts
for the tightest run; add them back for a longer or more claims/ops-heavy session. Record ids below are the real
seed ids the guided panel opens; button names are the on-screen labels.

### Act 1 — "Where's the money?" · Executive (Hessa Al Suwaidi, CFO) · 2 min
- **Click:** Executive → **Cockpit** (landing page).
- **Say:** the four pilot metrics (claim validation cycle, spend with evidence, caught before payment, reviewed
  before next cycle) are live from records. The overnight strip reads: "Claim Intake read 6 deductions ·
  Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue." Cleared for
  posting, not paid: a person in Commercial Finance approves every posting (D29, D55).
- **Ask:** "Which retailer over-claimed most this quarter?" The cockpit's "Over-claimed by retailer, last 90
  days" list answers by rules: Palmgate Hypermarkets AED 69,000, then Souqline Cash & Carry 6,000, then Dunefresh
  Supermarkets 3,400 (the copilot gives the same answer). Click Palmgate to drill into its Summer Chill
  deduction, `DN-PG-2291`: AED 468,200 claimed; "Cleared 3 lines for posting · AED 277,400"; the old overnight
  settlement STL-2026-0318 reads "Reversed before posting".
- **Optional:** the **Money trail** page shows postings by round: Summer Chill's Round 1 (AED 22,800) is labelled
  Pre-rebase and "Posted (Simulated ERP)"; the trail's last stage is "Posted", AED 734,650 on the seed.
- **Shows:** control over the whole trade spend in one screen; agents doing the work while people slept.

### Act 2 — "Prove this deduction is wrong" · Claims Analyst (Mariam Saleh) · 4 min
- **Click:** Claims Analyst → **Deductions** → `DN-PG-2291`.
- **Say:** Palmgate deducted AED 468,200 against 420,000 planned. Claim Intake read it and the rules matched it
  line by line to Summer Chill's activity lines (match evidence per line, with the checks each line passed and
  its confidence). The Settler cleared 277,400 for posting overnight. The evidence gate on line 4 holds AED 36,000
  for 3 stores with no photo (11 of 14 proven). Line 5 is a 22,800 duplicate, excluded.
- **Do, in this order:**
  1. **Record the match: Matched.**
  2. **Draft dispute · AED 58,800** — the lines and evidence are picked by rules and the letter is a code
     template; ask the model for the bilingual English and Arabic draft, edit it, then **Send to Palmgate
     Hypermarkets · AED 58,800**. Two disputes land on the board with their route's owner and SLA.
  3. **Link DN-PG-2291 to Summer Chill.** The screen says "M1 · Link applied now because you are also the
     current assignee (one-account demo, D30)". Say it: in production, when the analyst does not hold the
     activity's step, the link waits as a request (M2) until the activity's assignee applies it.
  4. **Close with a dispute · AED 22,800** — "the remainder was already disputed."
- **Click:** Go (step 3) → Claims Analyst → **Finance review** → `PRM-2026-0142`. The link moved Summer Chill to
  finance review. With 3 stores short of proof it is outside the Settler's limits, so the rules suggest "Send to
  posting + Insufficient proof" ("AED 36,000 of it for missing proof"; Insufficient proof is already ticked).
  Add a finance comment and **Record the finance decision**: Summer Chill is now at Proof rework, with Rania, and
  the clean lines post once it closes.
- **Shows:** evidence gates money; line-by-line matching; the agent's work is visible, and a person decides what
  it cannot.

### Act 3 — "Settle it without a fight" · Retail Partner (Faisal Qureshi) → Claims Analyst (Mariam) → Trade Marketing (Rania) → Commercial Finance (Arjun Menon) · 3 min
- **Click:** Retail Partner → **Desk** (lands on the desk, not the dispute record: the disputes only exist once
  Act 2 sent them) → "Disputes awaiting your reply" → `DSP-2026-031`.
- **Say:** Faisal sees the dispute with Crescent Bay's evidence already attached. He accepts the deduction for
  Palmgate Silicon Oasis and Al Qusais (AED 24,000) and sends a staff photo for Palmgate Motor City; **Send reply
  to Crescent Bay**. On `DSP-2026-032` (the duplicate) he sends his reply too.
- **Click:** Claims Analyst → **Disputes** → `DSP-2026-031`. Mariam checks Faisal's photo (the photo check says
  what it sees; she decides), notes what she checked, **Display is present**, then **Resolve: AED 24,000
  recovered, AED 12,000 accepted**. On `DSP-2026-032`: **Resolve: AED 22,800 recovered, AED 0 accepted**.
- **Numbers:** AED 58,800 disputed, 46,800 recovered, 12,000 accepted on the retailer's new evidence — caught
  before payment.
- **Click:** Trade Marketing → **Execution** → `PRM-2026-0142`. The Exception Queue Worker's re-check on the
  proof rework now reads "Re-check passes" (the disputes are resolved). **Return to finance review**: "Proof rework
  closed · now at Posting approval". The return is recorded for Rania Aziz; the presenter holds her slot.
- **Click:** Commercial Finance → **Posting approval** → `PRM-2026-0142`. Round 2 is parked as AED 421,400 in four
  documents from the posting rules: the customer credit note AED 421,400 (with per-line tax), the fund draw
  216,720, the distributor share 160,533.34 and the margin adjustment 24,080. No agent acts at posting approval.
  **Approve posting · AED 421,400**: "Posted to the Simulated ERP · now at ERP posting". Do not press "Send back
  and reverse" on the story path.
- **Click:** Commercial Finance → **ERP monitor**. Summer Chill waits under "Awaiting ERP references". The
  references come back on the next catch-up; **Run the Settler's watch now** stands in for it: "completed ERP
  posting on 1 activity (Simulated ERP)". Summer Chill goes on to Halden's proof acceptance.
- **Shows:** the retailer is a user inside the flow; fewer disputes, faster closure, and posting a person approves.

### ★ Act 4 — "Show me what my support bought" · Principal (Daniel Brooks) → Claims Analyst → Principal · 2 min
- **Click:** Principal → **Proof acceptance** → `PRM-2026-0142`.
- **Say:** Halden sees the Principal Reporter's proof pack on the activity: the lines (claimed and posted AED
  444,200), proof per line, the verified photos ("12 verified photos; showing 9" → **Show all 12 verified
  photos**, Motor City now among them) and only the posted documents Halden may see: the customer credit note and
  its own recovery document; the distributor share and margin adjustment stay internal. Choosing "Dispute it"
  shows the route a dispute would take before it is sent. **Accept the proof**: "Accepted · now at Review".
- **Click:** Claims Analyst → **Claim packs** → `CP-2026-014`. The pack is built from the posted rounds: AED
  444,200 (Round 1 22,800 + Round 2 421,400), spend by mechanic, 100% of spend with evidence, photos per store,
  sell-out uplift. **Submit to Halden Beverages · AED 444,200** ("Amount fixed at submission").
- **Click:** Principal → **Overview** → "Claim packs awaiting your confirmation" → Summer Chill → **Confirm AED
  444,200**. The statement of account SOA-2026-014 is generated; enter a payment reference and attach the
  payment proof PDF, then **Record payment**.
- **Shows:** one record proves both sides; the brand owner's trust.

### Act 5 — "Was the lift real?" · Trade Marketing (Rania Aziz) · 2 min
- **Click:** Trade Marketing → **Reviews** → `PRM-2026-0142` (Summer Chill).
- **Say:** uplift over a seasonal baseline, computed in code: +33.94% gross, net 7,610.96 cases after
  cannibalisation of the 1L range and the post-promo dip. Display returned 21.35 incremental cases per
  AED 1,000 against 15.97 for price-off. The AI writes the verdict and "stop, start, continue" caveats.
- **Click:** **Close review** (in "Review on the activity spine"): "Review closed: the activity is completed".
  Close review appears only once Halden has accepted. **If Act 4 was skipped**, press **Accept as Halden
  (fast-forward, recorded)** first: it records a real acceptance for Daniel Brooks, labelled.
- Open the next-cycle draft (**Open next-cycle draft**) — the Next-Cycle Planner has already drafted Ramadan
  Hydration 2027.
- **Shows:** learning feeds the next decision automatically, but a human decides.

### Act 6 — "Build it right the first time" · Trade Marketing (Rania) · 3 min
- **Click:** Trade Marketing → **New promotion** → `PRM-2027-0007` (Ramadan Hydration 2027).
- **Say:** the planner's draft as a trade activity: seasonal festival, Palmgate at chain level, Halden co-funding
  60%, quantity lines and a lump-sum line, each with its tax. The forecast range and its drivers (season,
  weather, last cycle). The budget bar takes Halden FY27 H1 to 97%; the Budget Guardian proposes moving
  AED 40,000. The bounce predictor flags Al Ain and Ras Al Khaimah with no targets and a crisps line that is
  not Halden's brand; the live route names every approver and why. Fix them (600 cases each is enough), **Save
  fixes**, then **Submit · AED 610,000**: "Sent to funds review".
- **Shows:** nothing drafts outside an envelope; the budget is checked before approval.

### Act 7 — "The right keys, the right people" · Commercial Finance (Arjun Menon) → Approvers → Principal (Daniel Brooks) · 3 min
- **Click:** Commercial Finance → **Approvals** → `PRM-2027-0007`.
- **Say:** funds review runs because the envelope is at 97% under the Governed preset; funds risk is medium —
  Palmgate requests have historically run 18% above what's finally approved. Arjun approves with a note, and
  610,000 goes on to Farah Mansour, the Key Account Lead.
- **Click:** Approver → **Decisions** → `PRM-2027-0007`. The queue is by level, with SLA ageing. Farah edits a
  line as co-author and approves level 1. **Fast-forward levels 2 and 3** (Khalid Nasser, Nadia Khoury) records
  each approval for its approver of record. Level 4 runs because co-funding is 60% and 610K is above 500K:
  Tariq Al Mansoori reads the AI approval brief and the rules verdict, "Approve with note," and approves. Each
  approval re-verifies the routing record.
- **Click:** Principal → **Approvals** → `PRM-2027-0007`. Daniel approves for Halden (co-funding AED 366,000);
  it moves to "Approved: agreement issued". A dispute would return it to Rania and back through level 1. The
  approval trail now lists every decision of record: funds, levels 1 to 4, the principal.
- **Shows:** a two-step approval by authority, context at the point of decision, and governance you can see.
- **Gotcha:** see below — don't quote a funds-risk number here.

### ★ Act 8 — "Agreement and readiness" · Trade Marketing → Retail Partner · 2 min
- **Click:** Trade Marketing → **Promotions** → `PRM-2027-0007` → Terms tab. **Generate trade terms** in
  Palmgate's format, English and Arabic, and **Send to Palmgate Hypermarkets**: that issues the agreement
  (Palmgate is a portal customer) and the activity waits on Faisal's acceptance.
- **Click:** Retail Partner → **Terms** → `TT-2027-0007`. Faisal fills in the gondola-end slots he commits and
  **Accept terms and commit slots** — Ramadan Hydration 2027 becomes Scheduled, order SO-2027-0007 is recorded
  to the simulated ERP, and readiness runs because the seasonal type requires it.
- **Click:** Retail Partner → **Readiness** → `PRM-2027-0007`. The ERP stock check flags 2 stores short.
  Confirm quantities, then receipt — Palmgate Deira is 24 cases short, which requests a re-dispatch, and the
  Deadline Shepherd reminds and then locks the window.
- **Gotcha:** the receipt form starts at the confirmed quantity — see below.

### Act 9 — "Proof at the shelf" · Field Merchandiser (Joel Fernandes) → Trade Marketing (Rania) · 2 min
- **Click:** Field Merchandiser → **Today**. This beat's Go fast-forwards the demo clock to 4 Mar 2027 and walks
  Ramadan into execution on its own steps (labelled; see Setup), then writes the simulated field activity: "12
  verified shelf photos, 14 visits planned". The Evidence Chaser's nudges sit on Today.
- **Say:** at Palmgate Al Barsha (**Start the visit** → **Use illustrative photo** → **Save photo**), Joel
  photographs the gondola end — display present, 4 of 5 promoted SKUs visible, the price tag shows the old price
  — and logs the price issue (**Log update and raise the price issue**, then **Complete visit**).
- **Gotcha:** keep the demo location — see below.
- **Click:** Trade Marketing → **Execution**. Live status reads "12 of 14 stores verified; 1 price issue;
  1 store not yet visited." The Evidence Chaser has already nudged the missing store.
- **Click:** Next → Trade Marketing → **Execution** → `PRM-2027-0007` (Execution and proof). Joel's photo is on
  Palmgate Al Barsha's activity line, with the old price tag that keeps it from counting until the store fixes
  it: "Verified shelf photos on 12 of 14 photo lines". The claim is protected before it is ever filed.
- **Shows:** evidence captured where it happens; the claim is protected before it's ever filed.

### Close — back to the cockpit · Executive (Hessa) · 30 s
- **Click:** Executive → **Cockpit**.
- **Say:** the numbers moved during the demo — disputed value caught before payment, evidence coverage, and
  Ramadan Hydration 2027 committed inside its envelope at 97% (Halden: "97% of AED 2.4M").
- **Line:** "The loop closed: Summer Chill's proof and lessons became Ramadan's plan."

---

## What is AI, what is rules, and what is simulated

Every AI card on screen carries one of three honest tags (`product/AI-CATALOGUE.md` principle 2). No agent
ever uses AI to decide something that moves money (principle 4): clearing for posting, approving and writing off
are always rules or people, and no agent acts at posting approval — a person approves every posting (D29).

| Tag | Meaning | In this demo |
|---|---|---|
| **AI** | the model produces the output | the bilingual dispute letter (Act 2), trade terms text (Act 8), the copilot's answers |
| **AI + rules** | code computes/decides, the model explains or writes | Claim Intake's reading of a deduction and the match explanations (Act 2), the partner photo check (Act 3), the approval brief (Act 7 — must start with the rules verdict), the review verdict (Act 5), the claim pack narrative (Act 4), the next-cycle rationale (Act 5/6), the shelf photo check (Act 9 — vision reports what it sees, rules decide the verdict) |
| **Rules** | no model involved | deduction-to-activity-line matching and its confidence, the evidence gate, the finance review suggestion, the four-document posting split, the Straight-Through Settler (clears lines for posting; never posts), the Exception Queue Worker's re-check, dispute routes, the live-status sentence on Execution, duplicate/anomaly detection, overlap and cannibalisation warnings, the geofence check, the bounce predictor, the funds risk *score* (only its one-line "why" is AI), the Evidence Chaser, the Deadline Shepherd |

**No previews left (final pass, 2026-09-28):** the forecast narrative (F1), the Budget Guardian's explanation (G6),
the funds risk "why" (F2), the partner photo check and Field Capture's voice update are all live now. With AI
switched off, each card shows its stored or illustrative text with the reason, and the rules-computed numbers stay
the same. Every nav page of all 9 roles is a real screen; none shows a placeholder.

**Live in this build:** the claim reader, match explainer, dispute drafter, claim pack narrative, review
verdict, next-cycle rationale, approval brief, trade terms generator and shelf photo check (nine features,
real Gemini calls), plus the Ask panel copilot. Two honest exceptions: the overnight readings on the seed
(DN-PG-2291's "What the reader found") are stored readings, and the waiting sample documents on the Deductions
page are read as **"Simulated read"** — the sample's lines are filled in, no model is called, and Claim Intake's
rules check them (D108).

**Simulated, not a real integration:**
- **ERP** — fully simulated (invoices, stock, orders, posting sets, ERP references) and labelled "Simulated ERP"
  everywhere: posting approval says "Posted to the Simulated ERP", the ERP monitor says "no real ERP call is
  made", and the references "return" on the next catch-up (or **Run the Settler's watch now**). The credit
  note's TRN fields are marked "Demo placeholder" and its QR code is an outline, not scannable.
- **FX** — the tenant's XE.com connector is available but unused; the rate is fixed at AED.
- **Calendar** — not connected; seasonal windows are stored records, some with estimated dates.
- **Weather** — a fixed ×1.00 factor, labelled a demo value.
- **Maps** — an in-house SVG built from store latitude/longitude, not the Google Maps connector.
- **Field activity in Act 9** — the 12 verified photos and 14 visits the fast-forward writes are labelled
  "Simulated field activity"; Joel's own photo is the one captured on stage.
- **Kissflow's native IDP and Gemini connectors** are available on the account but not used (D21). Two
  "native showcase" automations exist only as documented, inactive builder steps — see `docs/PRODUCTION.md`.

---

## Side trips

The guided panel holds 9 side trips; the rest below are reachable from the nav. On Kissflow data, any side trip
that writes (Run now, the KAM fast-forward, the routing block, a deduction read) writes for good.

- **Agent console** (Admin → Agent console, the Admin's landing page): every agent's policy, its runs with
  the confidence at the time of the run, Run now, and Undo where one exists. Only the Straight-Through
  Settler clears money, by rules, for posting, and it never approves a posting. Undo on a line it cleared
  reopens it, and the line stays with the analyst: no agent clears it again.
  **Morning catch-up** (top of the console): there is no server, so agents marked "In the catch-up" run when the
  first internal user opens the app each day (a fast-forward counts as a new morning). No agent is marked in the
  seed, so the rehearsed story never changes on its own; to show it, mark one agent and press "Run today's
  catch-up now". Its runs are labelled "Morning catch-up".
- **An approval past its deadline** (Admin → Agent console → Deadline Shepherd → Run now): Winter Hair
  Rituals has waited at level 2 past its 3-day deadline; the Shepherd sets the breach flag, submits it into the
  overdue step and notifies Nadia; Decisions shows it escalated. Use Run now on the Shepherd only (Run all also
  drafts two claim packs).
- **No approver found, and segregation of duties** (Admin → Configuration → Approver directory): retire DIR-01
  and open Ramadan's builder — level 1 finds nobody, the submit is blocked and Admin is alerted. Make Rania the
  key account lead instead, and segregation of duties removes her: blocked again.
- **A brand owner's dispute, routed by rule** (guided side trip; Trade Marketing → Execution → `PRM-2026-0147`):
  its Go is a labelled fast-forward that walks Chill Back to School on its own steps — links DF-CLM-0612 and
  DF-CLM-0615 (M1), finance review "Send to posting", posting approval, the Simulated ERP references — to
  Halden's dispute of the proof on pricing. The Pricing Issue route sends it to the initiator, Omar Haddad, the key
  account manager: he answers it on Execution & proof ("Settle the dispute"), and it goes back to Halden to
  accept or dispute again. A second press says it "already waits on the initiator's answer".
- **Finance review with a finance change** (Claims Analyst → Finance review → Souqline Summer Bulk,
  `PRM-2026-0145`, seeded at finance review): match confidence 0.80 is below the Settler's 0.90, so "Let the
  Settler complete it" is off. Link SQ-DN-3307 (the round would park AED 54,400, previewed as documents), then
  choose Master data correction + Claim or co-funding change: two arms open in parallel with Omar Haddad, and the
  co-funding change goes to a re-approval at level 2 of record (Khalid Nasser), marked "Re-approval after a
  finance change". Comments are required unless the decision is Send to posting alone.
- **Intake from every channel** (Claims Analyst → Deductions → "Read a new deduction"): one waiting document per
  channel — a statement deduction, Faisal's portal claim PC-PG-3001 (AED 51,800 against Back to School Hair
  Care), an email, a WhatsApp message and a paper claim typed by hand. **Read PC-PG-3001 (simulated)**, then match
  it (0.80 to PRM-2026-0149), link and close; Faisal sees it on his claims list. Do this only after Act 7: the
  portal claim adds to Palmgate's claimed totals, which Act 7's funds risk reads (D90).
- **Navigation rail:** rests as icons and opens over the page on hover (or keyboard focus); the pin at its foot
  keeps it open beside the page.
- **`/dev/data`** (guided panel → "Demo data"): record counts per entity, how far the world is date-shifted,
  the demo clock, and its own Reset (data + clock only — see Setup).
- **`/dev/kf`** (presenter menu → "Kissflow connection"): transport and SDK status, the signed-in user and
  roles, row counts per flow against the plan, load time, world offset, integrity errors and mapping
  warnings, the fields Kissflow doesn't store, the last 30 calls, and a read-only body-encoding probe.
  "Last writes" appears after a first write.
- **Integrations** (Admin → Integrations): the ERP posting queue (empty on the seed: the eight pre-rebase sets
  posted, the six overnight sets reversed before posting, with void credit notes and no "Post to ERP" on them),
  invoices, stock reads, orders; the FX, calendar, weather and maps tiles; the Kissflow connectors table.
  Postings themselves are approved on Commercial Finance → Posting approval and watched on → ERP monitor.
- **Copilot questions** (Ask panel, top bar or ⌘K, per-role suggested questions): Claims Analyst — "What is
  in the exception queue, and what is at risk?" Trade Marketing — "How did Summer Chill perform?" (states its
  ROI honestly — see the ROI gotcha below).
- **From STORYLINE's own side-trip list, also built into the guided panel:** the Budget Guardian off the
  story path (Winter Festival Crisps would take Orchardline FY26 H2 to 95%; the Guardian proposes moving
  AED 40,000 from Autumn Crisps Display, to 91.7%); a small write-off (`DSP-2026-028`: Dunefresh could not
  support AED 3,400 of a loyalty claim, approved by Arjun below the recovery threshold, on record from before the
  rebase); Arabic trade terms side by side (`TT-2026-0153`); a second retailer's claim format (Dunefresh's Excel
  claim, `DF-CLM-0612`, read into a deduction whose line the Settler cleared for posting overnight).

---

## Known gotchas

1. **Act 7's funds risk score reads 65/100 on the full walk, not 51.** Act 2's AED 58,800 dispute raises
   Palmgate's dispute rate (to 8% of its claimed value), so the rules-computed score moves when you run the acts
   in order (it reads 51 only when Act 7 is opened on its own). It's still "medium," still 18%, still "Approve
   with note" — an honest side effect, not a bug. The talking point above gives no number on purpose; say
   "medium" and the 18% line, and only quote a score if asked.
2. **Enter the 24-case shortfall yourself at Act 8.** The readiness receipt form starts at the confirmed
   quantity. At Palmgate Deira, type **1,176** (of 1,200) to show the 24-case shortfall and the re-dispatch
   note.
3. **Keep the "demo location" in Act 9.** In a demo room, do not press "Use this phone's location" on Joel's
   capture screen — the built-in geofence check is anchored to the store's own coordinates, not wherever the
   room actually is.
4. **"Run all agents" drafts extra claim packs.** On the seed the Principal Reporter drafts two more packs (its
   candidates are PRM-2026-0137 and PRM-2026-0145), on top of what the guided acts show. Nothing moves money,
   but it clutters the claim packs queue — use it only off the story path, not mid-demo.
5. **The Arabic text needs a native-speaker check.** Trade terms, dispute letters and credit notes generate
   Arabic text that hasn't had a fluent review yet. Say so if asked; don't present it as final copy.
6. **ROI is negative by design.** Summer Chill's trade ROI reads about −72.7%, margin-based (D18). That's
   intentional honesty, paired with "incremental cases per AED 1,000" for the mechanic comparison — not a
   data error. Say so plainly if the copilot or the review screen surfaces it.
7. **Seeded AI texts are samples.** The dispute letters, approval briefs, overnight deduction readings and other
   AI text already sitting on the seed records were written once to build the seed, not generated live — though
   they still carry a model label as if they were live. Only what you trigger on stage (the bilingual draft in
   Act 2, the copilot, Run now in the agent console) calls Gemini in real time. The sample documents on the
   Deductions page are not AI at all: they say "Simulated read".
8. **Present after 07:30 IST (06:00 Dubai).** The overnight agent runs sit between 01:00 and 06:00 Dubai time on
   today's calendar, so before 06:00 Dubai some are still "in the future" and the cockpit's overnight strip
   ("cleared 9 lines for posting (AED 486K)") is incomplete. Same on demo and Kissflow data.
9. **Kissflow data differs from Rehearsal in small, honest ways.** A Kissflow Date field keeps no time of day,
   so such values show as a day without a time (Faisal's terms "Accepted 19 Aug 2026"), and SKUs are keyed by
   their SKU code. Stage ages now match the seed (`kf:check`: 0 differ, 6 Oct), and seeded approvals read at their
   seeded times because each one has its own activity-log row (D114). Every story number is the same.
10. **Kissflow's own views still show the retired items.** Nothing is deleted, so the rebase retired the items it
    replaced by rejecting them: 17 legacy items marked "[RETIRED] rebase phase 2", and the three open legacy
    claims DN-PG-2291, SQ-DN-3290 and DN-PG-2263 marked "[RETIRED] rebase phase 3". In Kissflow's own PG
    Deduction view every one of the 12 deduction ids appears twice: the legacy claim (retired, or Completed before
    the rebase) and the new deduction with the same id. The live contract
    checks also leave Resolved test cards on `[TEST]` records (one titled DSP-2026-031 on the Disputes board).
    The app leaves out every retired and `[TEST]` row; demo from the app, not from Kissflow's native lists.
11. **On live data, AI cards save what they generate.** The approval brief, review verdict, claim pack narrative,
    match explanations and planner rationale generate once on first view (bundled key) and save an AI Output row
    in Kissflow; a later session reuses it instead of generating and saving it again.
12. **The money half runs in a fixed order.** Act 2 must link before it closes (a close is refused while a matched
    line could still link). Act 3's proof rework returns only once the Worker's re-check passes, so resolve both
    disputes first. Act 4's pack reads AED 22,800 until Round 2 posts, so Act 3's posting and ERP steps come first.
    Act 5's Close review waits on Halden's acceptance (Act 4, or the labelled fast-forward). The guided steps
    already run in this order; skipping a step inside Acts 2–3 is what breaks it.

**If something is off on stage**
- **A button the beat expects is missing** (no "Record the match", no "Approve posting"): the record is already
  past that step — on Kissflow, an earlier walk used it. Live data cannot be reset: switch to Rehearsal (guided
  panel → Reset demo… → **Switch to rehearsal**), or carry on and narrate from the record's history.
- **Act 9's Go says "is not approved yet, so the clock did not move. Walk Acts 6 to 8 first."** Ramadan has not
  been through Act 7. Go back and approve it (Act 8 is optional; Act 9's Go covers its steps).
- **The demo clock says it is past Ramadan's window**, or screens show dates you don't expect: press **Back to
  real time** on the amber bar (or Reset demo on Rehearsal).
- **The guided panel shows "Re-anchor"**: the demo world has drifted more than 21 days from its design date;
  re-anchor `DEMO_DESIGN_NOW` before the demo (a developer task, not a stage fix).
- **The Terms panel offers "Issue the agreement"** after Act 8's send: the terms were sent but the agreement did
  not issue. Press it, then go on to Faisal.
- **An agent run shows muted, not green**: it changed nothing (or the agent is switched off). Nothing is wrong;
  say so. A red "Stopped: …" line is a real failure; read it out and move on. If the Settler's watch completes
  nothing on the ERP monitor, the screen keeps **Complete ERP posting**: press that instead.
- **Inside Kissflow, no role switcher or guide**: presenter mode is off; press **Alt+Shift+P**.
- **Anything else on Rehearsal**: guided panel → **Reset demo…** puts data, clock and guide back at Act 1.

**A few smaller things worth knowing before a projector demo:**
- The guided panel's Reset restores the data, clock *and* script position; `/dev/data`'s own Reset does not
  touch the script position.
- Act 3's Faisal beat lands on his desk, and Act 8's Faisal beat lands on the terms queue — not directly on
  the record — because those records only exist once the earlier beat in the act has run.
- The ERP monitor and posting approval show simulated ERP numbers and idempotency keys; they are honest detail,
  not something to explain unless asked.
- The deduction record's "Match evidence per line" panel scrolls sideways in a narrow column; worth a look on
  the actual projector or screen you'll use.
