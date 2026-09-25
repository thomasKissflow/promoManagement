# Phase 2E + 2F: scope list (lean, D20)

This is not a full-code plan. Builders work from this list, the spec and the existing code patterns in 2A–2D. Plan 2D is the reference for structure: `*.logic.ts` view models with Vitest, thin React screens, `useWorldSlice` slices under the `summary` root, engines from `@/domain/engines`, and writes through `useServices()` + `useMutation`.

**Binding:** everything in `.superpowers/sdd/2026-09-25-phase-2d-money-half/global-constraints.md` applies:
- OKLCH tokens only
- AI teal only for AI output; the Rules chip is neutral
- no dead controls
- money through `formatAed` only
- Dubai dates, canonical ISO
- HashRouter
- module rules
- sentence-case copy, fictional names only
- the commit form with the Opus 5.5 trailer

The honesty rules also bind:
- **Code computes, AI explains** (D12, D18). An AI slot shows a labelled "AI preview · connects in Phase 7" state with a stored or illustrative text, never a live call.
- A stored agent decision is labelled "at the time of the run".

The storyline sources are `product/STORYLINE.md` Acts 5–9 and Close, `product/EXPERIENCE.md` §4.3–4.6 and §4.8–4.9, and `product/AI-CATALOGUE.md`. Story numbers are binding and asserted as literals in the act e2e tests.

**Scope:** only ★ (story-tier) screens and the record pages they link to. ◆ and ○ pages keep their honest placeholder ("arrives in a later phase").

## 2E: story screens, front half (Acts 5–9)

| Batch | Screens (role · page) | Acts | Must show |
|---|---|---|---|
| E1 | Trade · **Workspace** (landing) · **Reviews** · **Calendar** | 5 | **Workspace:** "Needs you" (the Next-Cycle Planner draft, send-backs, disputes routed to the KAM), the pipeline by stage and in-market progress. **Reviews:** Summer Chill, with baseline vs actual, the uplift decomposition (+33.94% gross, 2,551.27 cannibalised, 860.3 dip, net 7,610.96), return by mechanic (display 21.35 vs price-off 15.97 incremental cases per AED 1,000; ROI shown honestly on a diverging axis), the AI verdict (preview) and **"Open next-cycle draft"** leading to PRM-2027-0007. **Calendar:** overlap and cannibalisation warnings (rules). |
| E2 | Trade · **New promotion / Builder** (PRM-2027-0007) | 6 | A stepper: Proposal, Scope, Mechanics & lines (agent draft, each line with its reason), Forecast & P&L, Budget check, Review & submit. **Forecast & P&L:** a range chart with drivers (season +14.69%, last cycle, weather labelled as demo value); baseline 22,191 cases; incremental 8,059–12,526; ROI −72.41% shown honestly; label a "none" forecast source as "no evidence". **Budget check:** the live envelope bar for Halden FY27 H1 goes to **97%**. The Budget Guardian warns and proposes moving **AED 40,000** from PRM-2026-0158-L12, giving 95.4%. **Review & submit:** the bounce predictor flags **Al Ain and Ras Al Khaimah** without targets, plus the unrecorded agreement. Fixing them then submitting goes to funds approval. Form dates use `dubaiDayStart`. |
| E3 | Finance · **Funds control** (landing) · **Approvals**. Approver · **Decisions** with the AI approval brief | 7 | **Funds control:** the envelopes table with envelope bars and Budget Guardian alerts. **Approvals:** funds risk **51/100, medium**, and "Palmgate requests ran **18%** above approved". Approve with note triggers `approveFunds(next: authority)`, since 610K needs the GM. **Decisions:** the queue ("above AED 500K"), the AI brief (preview) and the rules verdict **"Approve with note"**. Approve leads to `approveAuthority`, and the promotion goes to publish. |
| E4 | Trade: terms generation. Retail · **Terms** · **Readiness** (Faisal) | 8 | Trade terms in Palmgate's format, EN + AR (template, bilingual). Faisal accepts and commits the gondola-end slots, and the promotion becomes **Scheduled**. Readiness: planned store quantities are checked against ERP stock, with **2 stores short (flagged)**. Confirm receipt with one store short by 24 cases, which triggers a re-dispatch note. The Deadline Shepherd reminds, then locks. **Carry R-3:** this must run on **PRM-2027-0007**. Add the service writes or seed data it needs, e.g. ERP stock rows so exactly 2 Ramadan stores are short, and update the `SEED_VERSION` fingerprint. |
| E5 | Field · **Today** · **Capture / Visit** (phone shell). Trade · **Execution** | 9 | The presenter fast-forwards into the Ramadan window; this must be clearly labelled. **Today:** Evidence Chaser nudges pinned on top, and today's visits. **Visit at Palmgate Al Barsha:** photo capture (an illustrative shelf image), AI verdict chips (preview): display present, 4 of 5 SKUs, **price tag shows the old price**. The geofence is **computed at capture** with `geofenceCheck` (carry M4). A voice update ("price tag is wrong, fixed by 4 pm", typed or preview) becomes an execution update plus an exception. **Execution** live status reads exactly **"12 of 14 stores verified; 1 price issue; 1 store not yet visited"** for PRM-2027-0007 after fast-forward (carry R-3). The chaser counts only usable photos (carry M9). |

Close ("back to the cockpit"): the numbers moved during the demo, i.e. disputed value caught, evidence coverage, and a new promotion committed inside its envelope. The Act 1–4 cockpit must reflect the demo's writes.

## 2F: presenter layer + agents on demo data

- **Guided demo:** a presenter-only panel (PresenterOnly) listing Acts 1–9 and the side trips. Each step deep-links to the role and page, shows the beat's talking point, and has "next".
- **Fast-forward:** a presenter control (the demo clock `fastForward`), labelled on screen while active. The re-anchor warning already exists on `/dev/data`.
- **Reset demo:** also available from the panel. The Reset e2e dirties the state first (the 2B carry).
- **Agent runtime on demo data:** runs the 2C policies against the world and writes through services.
  - It needs a pure `toAgentRun(decision, ctx)` mapper with one test per agent (carry: reasons become note and actions; stored confidence).
  - The Exception Worker's "done" hands off to `settleOrEscalate` in the same run (I-2).
  - Accept-then-approve must be safe to retry (M5).
  - Undo is offered only for `SUPPORTED_UNDO_KINDS`, and only when state allows it: seeded `void_claim` undos are refused.
  - Add the missing service writes: the chaser's replan and nudge, the Guardian's hold and proposal, and the intake escalate path (M19).
  - Reasons use store names, not slugs (Deadline Shepherd).
- **Agent console** (Admin · Agents, ★ side trip): each agent's policy (thresholds, value limits, on/off; `POLICY_DEFAULTS`), recent runs, and "run now". The envelope thresholds come from one source (M3). Pass `thresholdsFromPolicy`.
- **Claim-pack dispute resolution** (2D carry): use the existing resolve so a pack disputed in the demo can be settled.
- **Gates:**
  - one storyline e2e that walks all 9 acts in order;
  - a role × page sweep: every nav page renders with no console errors and no horizontal overflow at 1280 and 390;
  - a mobile check of the phone shell;
  - the build and a zip under 5 MB.

## Batching and review (D20)
- 2E: five builder dispatches (E1–E5), then one review.
- 2F: two builder dispatches (runtime + console; presenter + gates), then one review.
- Fix only demo-breaking findings. Take a screenshot after each batch.
