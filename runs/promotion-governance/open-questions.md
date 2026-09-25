# Open questions — domain slice (kf-ba, Stage 1)

Status: **for Thomas to confirm or override**. These are domain-level gaps found while authoring
`app-spec.json#domain`; each carries the default I applied so the pipeline is not blocked. Items
already settled by `DECISIONS.md` D1-D8, or already answered in `brd.md` §12 (claim-calc formulas,
authority thresholds, retail-partner claim-format count, and the `[VERIFY]` capability-map items —
child tables, Portal, native IDP/AI, SequenceNumber, Geolocation field, Scheduler connector, runtime
aggregates) are **not** repeated here — those are architecture/data questions for later stages, not
domain ones.

1. **Four business rules I added beyond BRD's numbered BR1-BR14** (BR15 ERP-is-system-of-record,
   BR16 receipt-variance reconciliation, BR17 agent-autonomy/escalation-and-logging, BR18
   terms-acceptance gates Scheduled). Each is evidence-linked to the BRD/research, not invented, but
   none carries a `BR#` in the BRD text itself.
   **Default applied:** keep all four as BR15-BR18 in the domain IR; downstream agents may cite them
   like the original fourteen. Say so if any should be cut or folded into an existing BR.

2. **Upstream Claim Pack cadence** — is a Claim Pack built per individual promotion once it closes,
   or batched monthly per Principal? The BRD's stage-8 description reads per-promotion; the agent
   table (`research/07` G8 Principal Reporter) says "Promotion closed / monthly", i.e. either trigger.
   **Default applied:** journey J-CA2 supports both ("per promotion closed, or per monthly cycle");
   left open rather than forced to one cadence. Confirm if the demo story needs one specific cadence.

3. **Does the Executive ever act as the top-tier Approver** (e.g. a CFO/MD-level authority-matrix
   tier), or is Executive strictly oversight/cockpit-only, with all approval actions — including the
   highest tier — falling to the Approver persona (which already spans "Head of Sales / GM / Finance
   Director, by authority level")?
   **Default applied:** Executive is oversight-only (journey J-EX1, cockpit + drill-down + copilot,
   no approval action); the Approver persona covers every authority level including the top one. This
   matches BRD §4, which lists Approver and Executive as two separate rows with distinct primary
   goals. Confirm, since a real authority matrix sometimes routes the largest promotions to the CFO
   directly.

4. **Revision / Top-up requests (BR4)** — should these be their own journeys/personas, or variants of
   the existing Build (J-TM2) and Approve (J-CF3/J-AP1) journeys reused with an "authorised revision"
   or "top-up" framing?
   **Default applied:** treated as variants, not new journeys — kept the domain layer lean and let the
   architect/workflow-design stage decide whether a revision needs its own steps or just a
   conditional branch on the existing approval flow. Confirm this is the right level of domain detail
   (vs. wanting explicit Revision/Top-up journeys named now).

## Stage 2 — architecture (kf-architect, 2026-09-25)

Defaults applied so the pipeline is not blocked; each is a `proposed` entry in `decisions.md`.

5. **Write-off approver (BR8)** — the BRD says a write-off needs approval but names no one.
   **Default applied:** Commercial Finance approves, in a conditional step on PG Claim (ARCH-10). Say
   if it should be the Approver instead, or tiered by amount.
6. **One retail partner per promotion** — multi-account campaigns become several promotions
   (ARCH-04), so trade terms, acceptance and the three-party agreement stay one step each.
   **Default applied:** yes. Confirm the demo never needs one promotion across two retailers.
7. **Kissflow app name** — the shell is "Promotion Management - POC"; the product is
   "Promotion Governance" (ARCH-25). **Default applied:** keep the shell name. Rename is Thomas's call.

## Stage 2 — integration (kf-integration-analyst, 2026-09-25)

8. **Resolved 2026-09-25 (controller, decisions GATE-05):** PG Envelope Request now carries an optional Reference `Envelope Allocation` (lookup: the allocation's title, AutoFill off). Original question: **PG Envelope Request has no reference field to PG Envelope Allocation.** The Activation step's note ("Sets PG Support Envelope / PG Envelope Allocation rows Active/Approved") implies a Reallocation-type request should update a specific Allocation row, but there is no field on PG Envelope Request to locate which Allocation row — needed from kf-data-architect if this is ever pulled out of the UI/services layer and into a native connector. Not blocking: the step is already annotated "(dataform writes)", i.e. UI/services owns it today.

## Phase 4 gate close (2026-09-25)

9. **O2, where the Gemini key lives** (design spec §8/§11). PG AI Settings is now readable by the 6 internal roles (decisions GATE-04), so it can no longer hold the key. If you approve storing the key in Kissflow for the POC, it needs a separate Admin-only flow. If not, the key stays in the builder's Gemini connection and the in-page path needs another key source.
   **Default applied:** no secret is stored in Kissflow; PG AI Settings holds prompts, model ids and policies only.

## Seeding dry-run gate (2026-09-25)

10. **How a New Envelope request gets its envelope** (decisions GATE-13).
    - **The two models disagree.** The IR (ARCH-08, the domain lifecycle) creates a PG Support Envelope row at status Requested before the request. The approved UI creates the envelope only when the principal approves (`decideRequest`, id `env-<request id>`).
    - **Default applied:** the IR model. Support Envelope stays required, and the seed adds the Requested row `env-er-2026-017` for ER-2026-017.
    - **What this means for the services:** they must flip that row at Activation instead of creating a new one, and every envelope list or total must filter on status.
    - **The alternative:** make the reference optional (one line), which matches the UI.

## Phase 5 gap check (2026-09-25)

11. **Simulated ERP stock in Kissflow** (decisions GATE-25). Phase 6 plans to read readiness stock "from the ERP dataform", but no flow holds the simulated stock table (14 store × brand figures plus a per-tier default). A new dataform needs grants, which were outside this session's authorisation.
    **Default applied:** not persisted. The UI keeps `simulatedErpStock()`, and each readiness row stores the figure it read (`ERP Stock Quantity`, `Stock Checked At`). Approve a "PG ERP Stock" dataform plus Viewer grants if Phase 6 must read it from Kissflow.
    **Resolved 2026-09-25 (controller, D22 / GATE-25):** stays UI-side and simulated; no flow.
12. **UI-only list** (GATE-24). Confirm that approver history, submit and create times, and the other items there may be read from PG Activity Log and the related rows in Phase 6, rather than stored on each record.
13. **Step-level "Mandatory" fields refuse REST writes** (found in the live seeding trial; SEEDING-PLAN "Blocker").
    - **The error:** at PG Promotion Build, the assignee update route answered `400 PermissionDeniedToUpdate` for `Authority_Required` and `Required_Authority_Level`, the two fields whose Build Permission is `Mandatory` (GATE-02). The Editable fields in the same section were accepted.
    - **Same state elsewhere:** `Write_off_Amount` at PG Claim Validation, and PG Plan Change's helpers.
    - **Consequence:** 21 of 24 promotions and all 12 claims cannot pass Build or Validation over REST, and the Custom UI would hit the same wall in Phase 6.
    - **Proposed:** set those 5 Permission entities to Editable, in the IR and live (a step-permission change, so it needs your approval). The UI keeps enforcing the value and writes 0 when none.
    - **Default applied:** nothing changed. PRM-2026-0153 is left at Build.
    - **Ruled 2026-09-25 (controller, main DECISIONS D22):** make the 5 Editable. **Not yet applied:** the session's permission system refused the step-permission change, so it waits for Thomas (decisions "D22 … not yet applied").
