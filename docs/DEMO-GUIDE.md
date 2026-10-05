# Demo guide — Promotion Governance

Status: for a 15–20 minute mixed executive and operations audience. All names are fictional (Crescent Bay
Distribution and cast); never use a client name. Sources: `product/STORYLINE.md` (the approved script),
`app/src/shell/guidedSteps.ts` (the built guided-demo data, which is what actually runs on screen), and the
phase 2E/2F/9-lite build reports under `.superpowers/sdd/`.

## Setup

**Where to run it**
- **Standalone dev server:** `cd app && npm run dev` → `http://127.0.0.1:5192`. Demo data, always resettable.
  `?data=kf` reads the live Kissflow app through the dev proxy instead (reads only unless the server was started
  with `KF_PROXY_WRITES=1`).
- **Inside Kissflow:** `https://<KF_DOMAIN>/view/application/Promotion_Management_POC_A00/ui` (`docs/DEPLOY.md`).
  All 5,599 seed rows are live there. **Live data is single-use:** nothing in Kissflow is ever deleted, so every
  write the storyline makes (Act 2's dispute, the approvals, Act 9's simulated field activity, Run now) stays,
  and the next walk starts from where this one ended. Rehearse on **Rehearsal** data (below), and switch back to
  Kissflow for the real run.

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
docks beside the app on screens 1024px and wider (folding under the page instead, so the app keeps its own
layout, unless the window is 1600px or wider); on narrower screens it opens as a bottom sheet. Each beat has a
Go button that switches role, navigates to the right page, and opens the right record.

**Reset demo — two controls, not the same thing:**
- `/dev/data` (a side trip in the guided panel, "Demo data") resets the data and the demo clock only.
- The guided panel's own **Reset** resets the data, the clock, *and* the panel's own place in the script.

Use the guided panel's Reset before presenting, so you don't restart parked on a later act.

**On live Kissflow data there is no data reset.** The guided panel's "Reset demo…" says so plainly (nothing in
Kissflow is ever deleted) and offers **Switch to rehearsal** or **Restart the guide only** (Act 1 and real time,
data untouched); `/dev/data` shows the same note instead of its Reset button.

**Fast-forward.** Act 9's Go button moves the demo clock into the Ramadan window — a visible, labelled
control, never hidden. While it's engaged, every screen shows an amber bar: "Demo clock: fast-forwarded to
…", with **Back to real time** to snap back.

---

## The acts

STORYLINE.md: "core ≈ 17 min; ★ = optional." Skip Acts 4 and 8 (both ★) for the tightest run; add them back
for a longer or more claims/ops-heavy session. Record ids below are the real seed ids the guided panel opens.

### Act 1 — "Where's the money?" · Executive (Hessa Al Suwaidi, CFO) · 2 min
- **Click:** Executive → **Cockpit** (landing page).
- **Say:** the four pilot metrics are live from records. The agent activity strip shows the overnight work:
  6 deductions read, 9 lines settled for AED 486,000, 2 sent to the exception queue.
- **Ask the copilot:** "Which retailer over-claimed most this quarter?" A Rules-computed chart answers
  (verified live against Gemini: Palmgate Hypermarkets AED 69,000, then Souqline Cash & Carry AED 6,000, then
  Dunefresh Supermarkets AED 3,400, last 90 days) — drill into Palmgate's Summer Chill deduction.
- **Shows:** control over the whole trade spend in one screen; agents doing the work while people slept.

### Act 2 — "Prove this deduction is wrong" · Claims Analyst (Mariam Saleh) · 4 min
- **Click:** Claims Analyst → **Inbox** → `DN-PG-2291`.
- **Say:** Palmgate deducted AED 468,200 against 420,000 planned. The Straight-Through Settler already
  settled AED 277,400 across 3 lines. The evidence gate holds AED 36,000 for 3 stores with no photo. A 22,800
  duplicate is caught by the Exception Queue Worker.
- Open a blocked store to show what the gate saw (no photo, a missed visit). Click **Draft dispute** — the AI
  writes a bilingual letter citing the photos, the visit log and the earlier deduction; edit it, then send.
  The dispute lands on the Disputes board with an SLA clock.
- **Shows:** evidence gates money; line-by-line validation; the agent's work is visible and reversible (Void
  claim / Reopen line, from the agent console).

### Act 3 — "Settle it without a fight" · Retail Partner (Faisal Qureshi) → Claims Analyst (Mariam) · 2 min
- **Click:** Retail Partner → **Desk** (lands on the desk, not the dispute record — the dispute only exists
  once Act 2 has drafted it).
- **Say:** Faisal accepts the duplicate and 2 of the 3 stores; for Palmgate Motor City he uploads a staff
  photo. The photo check reports what it sees; Mariam checks and accepts it.
- **Click:** Claims Analyst → **Disputes** → `DSP-2026-031` → resolve.
- **Numbers:** AED 58,800 disputed, 46,800 recovered, 12,000 accepted on the retailer's new evidence — caught
  before payment. A credit note (e-invoice style) and a simulated ERP posting follow.
- **Shows:** the retailer is a user inside the flow; fewer disputes, faster closure.

### ★ Act 4 — "Show me what my support bought" · Claims Analyst → Principal (Daniel Brooks) · 2 min
- **Click:** Claims Analyst → **Claim packs** → `CP-2026-014` → Submit. Then Principal → **Overview**.
- **Say:** the Principal Reporter agent built Summer Chill's claim pack — spend by mechanic, 100% of spend
  with evidence, a photo gallery per store, sell-out uplift. Daniel reviews and confirms; a statement of
  account is generated and the payment proof is recorded.
- **Shows:** one record proves both sides; the brand owner's trust.

### Act 5 — "Was the lift real?" · Trade Marketing (Rania Aziz) · 2 min
- **Click:** Trade Marketing → **Reviews** → `PRM-2026-0142` (Summer Chill).
- **Say:** uplift over a seasonal baseline, computed in code: +33.94% gross, net 7,610.96 cases after
  cannibalisation of the 1L range and the post-promo dip. Display returned 21.35 incremental cases per
  AED 1,000 against 15.97 for price-off. The AI writes the verdict and "stop, start, continue" caveats.
- Open the next-cycle draft — the Next-Cycle Planner has already drafted Ramadan Hydration 2027.
- **Shows:** learning feeds the next decision automatically, but a human decides.

### Act 6 — "Build it right the first time" · Trade Marketing (Rania) · 3 min
- **Click:** Trade Marketing → **New promotion** → `PRM-2027-0007` (Ramadan Hydration 2027).
- **Say:** the planner's draft as a trade activity: seasonal festival, Palmgate at chain level, Halden co-funding
  60%, quantity lines and a lump-sum line, each with its tax. The forecast range and its drivers (season,
  weather, last cycle). The budget bar takes Halden FY27 H1 to 97%; the Budget Guardian proposes moving
  AED 40,000. The bounce predictor flags Al Ain and Ras Al Khaimah with no targets and a crisps line that is
  not Halden's brand; the live route names every approver and why. Fix them, then submit.
- **Shows:** nothing drafts outside an envelope; the budget and the route are checked before approval.

### Act 7 — "The right keys, the right people" · Commercial Finance (Arjun Menon) → Approvers → Principal (Daniel Brooks) · 3 min
- **Click:** Commercial Finance → **Approvals** → `PRM-2027-0007`.
- **Say:** funds review runs because the envelope is at 97% under the Governed preset; funds risk is medium —
  Palmgate requests have historically run 18% above what's finally approved. Arjun approves with a note, and
  610,000 goes on to Farah Mansour, the Key Account Lead.
- **Click:** Approver → **Decisions** → `PRM-2027-0007`. The queue is by level, with SLA ageing. Farah edits a
  line as co-author and approves level 1. Levels 2 and 3 (Khalid Nasser, Nadia Khoury) play as the labelled
  presenter fast-forward, which records each approval for its approver of record. Level 4 runs because
  co-funding is 60% and 610K is above 500K: Tariq Al Mansoori reads the AI approval brief and the rules
  verdict, "Approve with note," and approves. Each approval re-verifies the routing record.
- **Click:** Principal → **Approvals** → `PRM-2027-0007`. Daniel approves for Halden (co-funding AED 366,000);
  it moves to Approved. A dispute would return it to Rania and back through level 1.
- **Shows:** levels with names and reasons, the principal after the internal chain, governance you can see.
- **Gotcha:** see below — don't quote a funds-risk number here.

### ★ Act 8 — "Agreement and readiness" · Trade Marketing → Retail Partner · 2 min
- **Click:** Trade Marketing → **Promotions** → `PRM-2027-0007` → Terms tab. Generate the trade terms in
  Palmgate's format, English and Arabic, and send them: that issues the agreement (Palmgate is a portal
  customer) and the activity waits on Palmgate's acceptance.
- **Click:** Retail Partner → **Terms** → `TT-2027-0007`. Faisal accepts and commits the gondola-end slots —
  Ramadan Hydration 2027 becomes Scheduled, the order is recorded to the simulated ERP, and readiness runs
  because the seasonal type requires it.
- **Click:** Retail Partner → **Readiness** → `PRM-2027-0007`. The ERP stock check flags 2 stores short.
  Confirm quantities, then receipt — Palmgate Deira is 24 cases short, which requests a re-dispatch, and the
  Deadline Shepherd reminds and then locks the window.
- **Gotcha:** the receipt form starts at the confirmed quantity — see below.

### Act 9 — "Proof at the shelf" · Field Merchandiser (Joel Fernandes) → Trade Marketing (Rania) · 2 min
- **Click:** Field Merchandiser → **Today**. This beat's Go also fast-forwards the demo clock into the
  Ramadan window, labelled on screen.
- **Say:** at Palmgate Al Barsha, Joel photographs the gondola end — display present, 4 of 5 promoted SKUs
  visible, the price tag shows the old price. He logs the price issue.
- **Gotcha:** keep the demo location — see below.
- **Click:** Trade Marketing → **Execution**. Live status reads "12 of 14 stores verified; 1 price issue;
  1 store not yet visited." The Evidence Chaser has already nudged the missing store.
- **Shows:** evidence captured where it happens; the claim is protected before it's ever filed.

### Close — back to the cockpit · Executive (Hessa) · 30 s
- **Click:** Executive → **Cockpit**.
- **Say:** the numbers moved during the demo — disputed value caught before payment, evidence coverage, and
  Ramadan Hydration 2027 committed inside its envelope at 97%.
- **Line:** "The loop closed: Summer Chill's proof and lessons became Ramadan's plan."

---

## What is AI, what is rules, and what is simulated

Every AI card on screen carries one of three honest tags (`product/AI-CATALOGUE.md` principle 2). No agent
ever uses AI to decide something that moves money (principle 4) — settling, approving and writing off are
always rules.

| Tag | Meaning | In this demo |
|---|---|---|
| **AI** | the model produces the output | the dispute letter (Act 2), trade terms text (Act 8), the copilot's answers |
| **AI + rules** | code computes/decides, the model explains or writes | the claim reader and match explanations (Act 2), the approval brief (Act 7 — must start with the rules verdict), the review verdict (Act 5), the claim pack narrative (Act 4), the next-cycle rationale (Act 5/6), the shelf photo check (Act 9 — vision reports what it sees, rules decide the verdict) |
| **Rules** | no model involved | the live-status sentence on Execution, duplicate/anomaly detection, overlap and cannibalisation warnings, the geofence check, the bounce predictor, the funds risk *score* (only its one-line "why" is AI), the Straight-Through Settler, the Evidence Chaser, the Deadline Shepherd |

**No previews left (final pass, 2026-09-28):** the forecast narrative (F1), the Budget Guardian's explanation (G6),
the funds risk "why" (F2), the partner photo check and Field Capture's voice update are all live now. With AI
switched off, each card shows its stored or illustrative text with the reason, and the rules-computed numbers stay
the same. Every nav page of all 9 roles is a real screen; none shows a placeholder.

**Live in this build:** the claim reader, match explainer, dispute drafter, claim pack narrative, review
verdict, next-cycle rationale, approval brief, trade terms generator and shelf photo check (nine features,
real Gemini calls), plus the Ask panel copilot.

**Simulated, not a real integration:**
- **ERP** — fully simulated (invoices, stock, postings). "Post to ERP (simulated)" is labelled as such. The
  credit note's TRN fields are marked "Demo placeholder" and its QR code is an outline, not scannable.
- **FX** — the tenant's XE.com connector is available but unused; the rate is fixed at AED.
- **Calendar** — not connected; seasonal windows are stored records, some with estimated dates.
- **Weather** — a fixed ×1.00 factor, labelled a demo value.
- **Maps** — an in-house SVG built from store latitude/longitude, not the Google Maps connector.
- **Kissflow's native IDP and Gemini connectors** are available on the account but not used (D21). Two
  "native showcase" automations exist only as documented, inactive builder steps — see `docs/PRODUCTION.md`.

---

## Side trips

- **Agent console** (Admin → Agent console, the Admin's landing page): every agent's policy, its runs with
  the confidence at the time of the run, Run now, and Undo where one exists. Only the Straight-Through
  Settler moves money, and only by rules.
  **Morning catch-up** (top of the console): there is no server, so agents marked "In the catch-up" run when the
  first internal user opens the app each day (a fast-forward counts as a new morning). No agent is marked in the
  seed, so the rehearsed story never changes on its own; to show it, mark one agent and press "Run today's
  catch-up now". Its runs are labelled "Morning catch-up".
- **An approval past its deadline** (Admin → Agent console → Deadline Shepherd → Run now): Winter Hair
  Rituals has waited at level 2 past its 3-day deadline; the Shepherd sets the breach flag, submits it into the
  overdue step and notifies Nadia; Decisions shows it escalated. Use Run now on the Shepherd only (Run all also
  drafts four claim packs).
- **No approver found, and segregation of duties** (Admin → Configuration → Approver directory): retire DIR-01
  and open Ramadan's builder — level 1 finds nobody, the submit is blocked and Admin is alerted. Make Rania the
  key account lead instead, and segregation of duties removes her: blocked again.
- **Navigation rail:** rests as icons and opens over the page on hover (or keyboard focus); the pin at its foot
  keeps it open beside the page.
- **`/dev/data`** (guided panel → "Demo data"): record counts per entity, how far the world is date-shifted,
  the demo clock, and its own Reset (data + clock only — see Setup).
- **`/dev/kf`** (presenter menu → "Kissflow connection"): transport and SDK status, the signed-in user and
  roles, row counts per flow against the plan, load time, world offset, integrity errors and mapping
  warnings, the fields Kissflow doesn't store, the last 30 calls, and a read-only body-encoding probe.
  "Last writes" appears after a first write.
- **Integrations** (Admin → Integrations): the ERP posting queue (counts, amounts, last posting/exchange),
  invoices, stock reads, orders; the FX, calendar, weather and maps tiles; the Kissflow connectors table.
- **Copilot questions** (Ask panel, top bar or ⌘K, per-role suggested questions): Claims Analyst — "What is
  in the exception queue, and what is at risk?" Trade Marketing — "How did Summer Chill perform?" (states its
  ROI honestly — see the ROI gotcha below).
- **From STORYLINE's own side-trip list, also built into the guided panel:** the Budget Guardian off the
  story path (Winter Festival Crisps would take Orchardline FY26 H2 to 95%; the Guardian proposes moving
  AED 40,000 from Autumn Crisps Display, to 91.7%); a claim-pack dispute routed to the KAM (Omar Haddad); a
  small write-off (Dunefresh, AED 3,400, approved by Arjun below the recovery threshold); Arabic trade terms
  side by side (`TT-2026-0153`); a second retailer's claim format (Dunefresh's Excel claim, `DF-CLM-0612`).

---

## Known gotchas

1. **Act 7's funds risk score reads 65/100 on the full walk, not 51.** Act 2's AED 58,800 dispute raises
   Palmgate's dispute rate, so the rules-computed score moves when you run the acts in order (it reads 51
   only when Act 7 is opened on its own). It's still "medium," still 18%, still "Approve with note" — an
   honest side effect, not a bug. The talking point above gives no number on purpose; say "medium" and the
   18% line, and only quote a score if asked.
2. **Enter the 24-case shortfall yourself at Act 8.** The readiness receipt form starts at the confirmed
   quantity. At Palmgate Deira, type **1,176** (of 1,200) to show the 24-case shortfall and the re-dispatch
   note.
3. **Keep the "demo location" in Act 9.** In a demo room, do not press "Use this phone's location" on Joel's
   capture screen — the built-in geofence check is anchored to the store's own coordinates, not wherever the
   room actually is.
4. **"Run all agents" drafts extra claim packs.** On the seed data it logs 4 packs, 3 Planner escalations, 1
   Guardian warning, 1 Chaser run and 1 Shepherd list, on top of what the guided acts already show. Nothing
   moves money, but it clutters the claim packs queue — use it only off the story path, not mid-demo.
5. **The Arabic text needs a native-speaker check.** Trade terms, dispute letters and credit notes generate
   Arabic text that hasn't had a fluent review yet. Say so if asked; don't present it as final copy.
6. **ROI is negative by design.** Summer Chill's trade ROI reads about −72.7%, margin-based (D18). That's
   intentional honesty, paired with "incremental cases per AED 1,000" for the mechanic comparison — not a
   data error. Say so plainly if the copilot or the review screen surfaces it.
7. **Seeded AI texts are samples.** The dispute letters, approval briefs and other AI text already sitting on
   the seed records were written once to build the seed, not generated live — though they still carry a
   model label as if they were live. Only what you trigger on stage (Draft dispute in Act 2, the copilot,
   Run now in the agent console) calls Gemini in real time.

8. **Present after 07:30 IST (06:00 Dubai).** The overnight agent runs sit between 01:00 and 06:00 Dubai time on
   today's calendar, so before 06:00 Dubai some are still "in the future" and the cockpit's overnight strip
   ("settled 9 lines, AED 486K") is incomplete. Same on demo and Kissflow data.
9. **Kissflow data differs from demo data in four small, honest ways** (the read-only live sweep, 26 Sep; every
   story number is identical): a Kissflow Date field keeps no time of day, so such values show as a day without a
   time (Faisal's terms "Accepted 19 Aug 2026"); Ramadan Suhoor Bars reads as Proposal, not Budget, because it has
   no agreement date in Kissflow; Summer Bars Sampling's review "opened" shows its promotion's end date (Kissflow
   has no created field for a scorecard); and SKUs are keyed by their SKU code.
10. **After Act 2 on live data, Kissflow's own board shows two DSP-2026-031 cards.** The live contract check on
    25 Sep left a Resolved test card with that title (on a `[TEST]` claim; nothing is ever deleted). The app leaves
    it out and shows only the dispute Act 2 raises.
11. **On live data, AI cards save what they generate.** The approval brief, review verdict, claim pack narrative,
    match explanations and planner rationale generate once on first view (bundled key) and save an AI Output row
    in Kissflow; from this build on, a later session reuses it instead of generating and saving it again.

**A few smaller things worth knowing before a projector demo:**
- The guided panel's Reset restores the data, clock *and* script position; `/dev/data`'s own Reset does not
  touch the script position.
- Act 3's Faisal beat lands on his desk, and Act 8's Faisal beat lands on the terms queue — not directly on
  the record — because those records only exist once the earlier beat in the act has run.
- The claim record's "Lines matched" table sits in a horizontal-scroll container that can clip the amounts
  column at 1280px; worth a look on the actual projector or screen you'll use.
