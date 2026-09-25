# AI features & agents: final cut (Phase 1 · design section 3)

Status: **approved by Thomas 2026-09-24**. This replaces the long list in `research/07`.

## 0. Principles
1. **Code computes, AI explains.**
   - Every number, confidence score, match decision and money amount is computed by deterministic code and inserted into AI text by code, never typed by the model.
   - The model writes, reads (documents, photos, speech) and explains.
2. **Honest tags on screen.**
   - **AI**: the model produces the output.
   - **AI + rules**: code decides, the model explains or writes.
   - **Rules**: no model involved. It still counts as "smart", but it isn't called AI.
3. **Agents are autonomous loops, not chatbots.** An agent = a trigger + a policy + actions + escalation + a log. Some agents use AI and some are pure rules; each is tagged.
4. **Money-moving decisions are always rules.** No model ever decides to settle, approve or write off.
5. **Everything is logged and reversible where possible.** AI outputs are stored on the record, with model and timestamp. Agent actions are stored as Agent Run records with an undo where one exists.
6. **Graceful degradation.** If the AI is unavailable, the computed facts still show, and AI cards show their last stored output with its age, or "AI unavailable". **We never fake AI output.**
7. **Kissflow-native first where verified.** If the capability probes confirm Kissflow AI **document extraction** and **Assist**, they're used and badged "built into Kissflow". Otherwise the same feature runs on Gemini.

**Models:** Gemini `gemini-3.8-flash` (text, JSON schema output, vision) and `gemini-3.8-live` (voice), as used in CAFM and Travel in Sep 2026. Model ids are re-verified against Google's docs at build time.

**Runtime:** the shared intelligence core (D9) runs in the Kissflow page for the POC. The key lives in the Kissflow AI Settings form, readable by admins only (the CAFM D65 pattern).

---

## 1. Assistive AI (12)
| # | Feature | Where (screen · act) | Code computes | Model does | Tag | Stored on | Tier |
|---|---|---|---|---|---|---|---|
| F1 | **Pre-event forecast & P&L** | Builder · Act 6 | Seasonal baseline from sell-out history × mechanic uplift factors learned from past promotions × season/weather factor → volume and uplift **range**, spend, pre-event P&L, ROI | Explains the range and its top drivers in 2–3 sentences | AI + rules | Promotion (forecast JSON + narrative) | ★ |
| F2 | **Funds risk score** | Funds approvals · Act 7 | Score from the retailer's historical request-vs-approved ratio, envelope headroom after this plan, and the retailer's dispute rate | One-line explanation ("Palmgate requests have run 18% above approved") | Rules + AI explanation | Promotion | ★ |
| F3 | **Bounce predictor** | Builder submit · Act 6 | Missing required data, stores without targets, spend outliers vs peer promotions, category/mechanic mismatch | — | **Rules** | (computed live) | ★ |
| F4 | **Approval brief** | Decisions · Act 7 | The facts: spend, envelope impact, forecast, risk flags, a rules verdict (Approve / Approve with note / Hold) | Writes the one-screen brief. May only recommend a verdict consistent with the rules verdict, and both are shown | AI + rules | Promotion | ★ |
| F5 | **Trade terms generator** | Promotion → Terms · Act 8 | All amounts, dates, stores and SKUs placed into the retailer's template slots | Writes the surrounding bilingual (EN/AR) terms text in that retailer's format and tone | AI | Trade Terms document | ◆ |
| F6 | **Shelf photo check** | Field visit · Act 9; retailer counter-evidence · Act 3 | **Geofence** (photo location vs store coordinates), timestamp inside the window | Vision: display present? Promoted SKUs visible (n of m)? Price tag shows the promo price? Confidence + a short note, as JSON | AI (vision) + rules | Evidence | ★ |
| F7 | **Claim document reader** | Claims inbox · Act 2 | Links lines to promotion, SKU and store by reference, retailer and period; totals check | Reads PDF, Excel or image, EN or AR, into normalised header + lines as JSON with per-field confidence | AI (or **Kissflow native extraction** if verified) | Claim + lines | ★ |
| F8 | **Match with confidence** | Reconcile · Act 2 | Triple check per line (plan · evidence · ERP invoice); the mechanic's claim-calc formula with tolerance; **confidence computed by code** from which checks pass | Plain-language explanation of each mismatch | Rules + AI explanation | Match Result | ★ |
| F9 | **Dispute letter drafter** | Reconcile · Act 2 | Picks the evidence to cite (photos, visit log, earlier deduction) and the amounts | Writes a firm, polite bilingual letter; the analyst edits before sending | AI | Dispute | ★ |
| F10 | **Review: "was the lift real?"** | Reviews · Act 5 | Baseline, incremental volume, cannibalisation of sister SKUs, post-promo dip, trade ROI by mechanic | Verdict + caveats + "stop / start / continue" | AI + rules | Scorecard | ★ |
| F11 | **Copilot "Ask"** | Everywhere · Act 1 | Tool functions return the data: spend by any dimension, top-N, trends, lookups | Understands the question, picks tools, writes the answer, returns a **chart spec** built from the tool data. Takes actions (draft, open, compose) only after confirmation | AI + tools | AI Conversation | ★ |
| F12 | **Voice** | Field "Capture" · Act 9; copilot; Approver "brief me" (○) | The same tool functions (e.g. `log_execution_update`, `raise_issue`) | Gemini Live conversation, interruptible, EN/AR; auto-restarts and apologises if it fails (Travel lesson) | AI | Execution update / AI Conversation | ★ (field) |

**Deliberately *not* AI (honest Rules):**
- the "live status" sentence on Execution ("12 of 14 verified · 1 price issue · 1 not visited"): counts plus a template
- duplicate and anomaly detection on deductions
- overlap and cannibalisation warnings on the calendar
- the geofence check

Each is labelled **Rules**. If someone asks the copilot "why", *that* answer is AI.

---

## 2. Agents (8)
**Common anatomy:**
- **Trigger:** an event or a clock tick.
- **Policy:** thresholds and value limits, editable in the Agent console and stored in Kissflow.
- **Actions:** Kissflow reads and writes.
- **Escalation:** to a named role.
- **Agent Run log record:** agent, trigger, inputs, actions, records touched, policy values applied, confidence, outcome (done / escalated / skipped), undo reference, model and tokens if AI was used.

| # | Agent | Trigger | Acts alone when (policy) | Actions | Escalates when → to | Uses AI for | Tag | Undo | Act |
|---|---|---|---|---|---|---|---|---|---|
| G1 | **Claim Intake** | A document arrives (upload in the partner view, simulated email/WhatsApp inbox) | Extraction confidence ≥ policy and the promotion is identified | Creates the Claim + lines, links the promotion, starts matching | Low confidence or unknown promotion → Claims Analyst | Reading the document (F7) | AI + rules | Void claim | 2 |
| G2 | **Exception Queue Worker** | A line fails matching, or a new line enters the queue | A rules re-check resolves it: alternate keys, widened tolerance within policy, a duplicate found | Resolves or annotates the line; flags duplicates | Still unresolved → Claims Analyst, with a reasoned note | Writing the reasoned note (F8) | Rules + AI explanation | Reopen line | 2 |
| G3 | **Straight-Through Settler** | A line is matched | Confidence ≥ threshold **and** evidence gate passed **and** amount ≤ value limit **and** plan and amount checks pass **and** no anomaly (duplicate, off-period, over the cap) | Approves settlement, drafts the credit note, queues the ERP posting | Any condition fails → Claims Analyst | — | **Rules** | Reverse settlement (before posting) | 1–2 |
| G4 | **Principal Reporter** | A promotion's execution completes, or month end | Always drafts; never submits | Builds the claim pack: spend by mechanic, evidence coverage, gallery, uplift | Draft → Claims Analyst to submit | "What your support bought" narrative | AI + rules | Discard draft | 4 |
| G5 | **Next-Cycle Planner** | A review closes | Always drafts; never submits | Picks the next mechanic mix within envelope and window using rules (ranking by ROI and constraints); creates a draft promotion with reasons | Draft → Trade Marketing to approve or edit | Rationale and objective text | AI + rules | Discard draft | 5 |
| G6 | **Budget Guardian** | A commitment or draft changes an envelope | Warns at ≥ 90% of cap; **holds** new drafts at > 100% | Warning on the builder and funds control; proposes a reallocation (from low-performing, unspent lines) | Reallocation needs Commercial Finance | Explanation of the proposal | Rules + AI explanation | Release hold | 6 |
| G7 | **Evidence Chaser** | Clock tick: a promotion in market, stores without verified evidence, claim window approaching | Always nudges; re-plans the visit if missed | Pins a nudge in the merchandiser's Today view (simulated message) and adds a visit task | No proof by T−2 days → Trade Marketing (KAM) | Nudge wording (EN/AR), optional | Rules | — | 9 |
| G8 | **Deadline Shepherd** | Clock tick: readiness or confirmation windows | Always | Reminder at T−1h; **locks** the window at the deadline; lists non-responders | Critical store missing → Trade Marketing | — | **Rules** | Reopen window (admin) | 8 |

Of the 8 agents: 3 are pure Rules (G3, G7, G8) and 5 use AI for language or reading (G1, G2, G4, G5, G6). **No agent uses AI to decide anything that moves money.**

### How agents run in the POC (approach A, honest version)
- **Event triggers** run immediately in the page when the event happens (e.g. a document is uploaded, so Claim Intake runs).
- **Clock triggers** run when the app opens, on a timer while it's open, and on **fast-forward** (presenter). The Agent console has **"Run now"** per agent.
- **Identity:** in the POC, agents act **with the signed-in user's Kissflow session**. For the demo that's Thomas, an admin with every role. Production moves them to a server with a service identity, triggered by Kissflow webhooks and a scheduler (documented in the production doc).
- **Safety:**
  - an idempotency key per run, so the same line is never settled twice
  - every write read back
  - a kill switch per agent
  - nothing is ever deleted (only voided, reopened or rejected)
  - a daily AI call cap and cost meter

---

## 3. Where this shows in each role (summary)
| Role | AI they see | Agents they work with |
|---|---|---|
| Executive | Copilot, review verdicts, agent activity | All (visibility) |
| Claims Analyst | Document reader, match explanations, dispute drafter | Claim Intake, Exception Worker, Settler, Principal Reporter |
| Trade Marketing | Forecast, bounce predictor, review verdict, terms generator | Next-Cycle Planner, Budget Guardian, Evidence Chaser, Deadline Shepherd |
| Commercial Finance | Funds risk score | Budget Guardian |
| Approver | Approval brief (+ "brief me" voice ○) | — |
| Field Merchandiser | Photo check, voice updates | Evidence Chaser |
| Principal | Claim pack narrative | Principal Reporter |
| Retail Partner | Photo check on their counter-evidence, bilingual terms | Deadline Shepherd |
| Admin | AI settings + self-test | Agent console (policies, runs) |

## 4. Cost & measurement
Cost per demo run and per promotion is **measured, not estimated**, in the AI phase with a token-counting script (Travel `cost-per-trip.mjs` method). It's reported in the production doc alongside the server cost of moving agents out of the page.
