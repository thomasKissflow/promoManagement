# AI features and agents — long list (to be cut in design)

Honesty tags (Thomas's rule): **AI** = a language or vision model produces the output. **Rules** = deterministic code. **AI+Rules** = code computes, AI explains or decides within guard-rails. Every AI output gets a distinct visual treatment and a "why" trail.

AI stack precedent: Gemini (`gemini-3.8-flash` for text/JSON/vision, `gemini-3.8-live` for voice) with the ephemeral-token pattern from CAFM, and the in-page key for POCs only Thomas uses (Travel).

## A. Assistive AI (at the point of decision)
| # | Feature | Stage | Tag | What it shows |
|---|---|---|---|---|
| A1 | **Promotion forecast** | Build | AI+Rules | Baseline from history (rules) plus uplift by mechanic, account and season; AI narrates the range and its drivers |
| A2 | **Next-best mechanic suggestion** | Build | AI+Rules | "Last Ramadan, display support at hypermarkets returned 142%; price-off 96%" |
| A3 | **Funds risk score** | Budget | AI+Rules | "This account's requests historically run 20% over what gets approved" |
| A4 | **Bounce predictor** | Approve | Rules + AI explanation | Missing fields, unusual amount vs peers, category mismatch |
| A5 | **Approval brief** | Approve | AI | One-screen summary: what, why, cost, forecast, risks, recommendation (Approve / Approve with note / Hold) |
| A6 | **Trade terms generator** | Publish | AI | Bilingual AR/EN terms in the retailer's own format |
| A7 | **Shelf photo verification** | Execute | AI (vision) | Is the display present, which SKUs are visible, price tag correct, planogram match; confidence plus bounding notes |
| A8 | **Live status in plain words** | Execute | Rules + AI | "3 of 5 stores behind schedule, expected to miss the window" |
| A9 | **Claim document reader (IDP)** | Claim | AI (vision/JSON) | Reads retailer deduction notes and distributor debit notes (PDF, Excel or image; AR/EN) into normalised lines |
| A10 | **Match with confidence** | Claim | Rules + AI | Line match against plan, execution and ERP invoice; confidence per line; AI explains mismatches |
| A11 | **Dispute letter drafter** | Claim | AI | Evidence-cited dispute to the retailer, bilingual |
| A12 | **Uplift baseline ("was the lift real?")** | Review | Rules + AI | Counterfactual baseline (moving average / seasonality) vs actual; AI verdict and caveats |
| A13 | **Effectiveness scorecard narrative** | Review | AI+Rules | Ranked mechanics and accounts; what to stop, start, continue |
| A14 | **Copilot / ask your data** | Everywhere | AI + tools | Chat and voice: "Which account leaked most this quarter?" returns a chart. Can act (create a draft promo, open an item) |
| A15 | **Voice intake for field reps** | Execute | AI (Live) | "Store 14 display is up but the price tag is wrong" becomes an execution update plus an exception |
| A16 | **Anomaly detection on deductions** | Claim | Rules + AI | Duplicate deduction, off-period, over-cap, unknown SKU |

## B. Agents (autonomous loops with guard-rails and an audit log)
Each agent has a trigger, tools (Kissflow reads and writes as a service identity, Gemini), a policy (what it may do alone), an escalation path, and an **Agent Run** record in Kissflow (inputs, actions, confidence, outcome) visible on an "Agent activity" timeline.

| # | Agent | Trigger | Acts alone when | Escalates when | Source |
|---|---|---|---|---|---|
| G1 | **Evidence Chaser** | A promo nears its claim window without photo proof | Always nudges the field rep (task + message); re-nudges; re-plans the visit | No proof by T-2 days → KAM | brainstorming |
| G2 | **Exception Queue Worker** | New mismatch in reconciliation | Re-checks evidence, re-matches within tolerance, resolves | Can't resolve → claims analyst with a reasoned note | brainstorming |
| G3 | **Straight-Through Settler** | Match confidence ≥ threshold and evidence gate passed | Approves settlement, drafts the credit note / ERP posting | Borderline confidence or amount above the DoA limit | brainstorming |
| G4 | **Next-Cycle Planner** | Scorecard closed | Drafts next cycle's promotion with a recommended alternative mechanic | Always needs human approval to submit | brainstorming |
| G5 | **Budget Guardian** | A commitment pushes an envelope over X% | Warns the builder, holds new drafts on that envelope, proposes reallocation | Reallocation needs Finance | deck (budget control) |
| G6 | **Claim Intake Agent** | A document arrives (email / portal / upload) | Reads it, creates the claim with lines, links it to the promotion, runs the match | Unknown promotion or low extraction confidence | deck (IDP) |
| G7 | **Deadline Shepherd** | Allocation or submission window open | Reminds at T-1h, locks at the deadline, summarises non-submitters | Critical store missing → HO | NESTO |
| G8 | **Principal Reporter** | Promotion closed / monthly | Builds the evidence-backed claim pack and "what your support bought" report | Principal disputes → KAM | deck, Jaleel |

**Architecture options for agents (to decide in design):**
- (a) The custom UI runs agents when a user opens it. This is simple, but the agents aren't truly autonomous.
- (b) A small agent service (Node, Cloud Run later), triggered by Kissflow webhooks or integrations and a scheduler. This is truly autonomous; it's the CAFM production plan.
- (c) A hybrid: in-page "run now" for the demo, plus a scheduled service. The POC can simulate the clock with a "fast-forward time" control, like CAFM's demo clock.

## C. Honesty guard-rails to carry over
- Calculation stays in code; AI explains ("code computes, AI explains").
- Money is formatted in code, not left to the model (Travel lesson).
- Every agent action is logged, reversible where possible, and labelled "done by agent".
- Confidence is shown as a number with its basis, not as vibes.
- No AI claim about Kissflow-native AI until it is verified (see capability map).
