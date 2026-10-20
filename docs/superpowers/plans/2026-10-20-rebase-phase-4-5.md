# Rebase · Phases 4 and 5 (changes, deduction claiming, retroactive; agreements and rebates) — POC scope

**Approved:** Thomas, 20 Oct: "start phase 4 and 5 … POC … minimal tests and make them work … do not work more and do not
hallucinate … a good flow". Same binding rules as `docs/superpowers/plans/2026-10-05-rebase-phase-0-1.md` (Kissflow safety,
never delete, no customer-identifying content, honesty labels, commits with the Opus 5.5 trailer, app on `phase-2-ui`, backend
on `phase-3-backend`). **Design (binding where it is in scope below):** `reference-app/analysis/design-v2.md` §2.6, §2.7
steps 3–6, §2.8, §2.9, §8.1 S4/S5, §8.3 side trips for phases 4 and 5, §10.1. Graph contracts: backend
`runs/promotion-governance/TRADE-ACTIVITY.md`, `PHASE3-FLOWS.md`.

**POC rule:** build the demo flow end to end and make it work live; minimal tests (engine unit tests for the rules, one
contract case per new write on both stores, one e2e spec per phase walking its side trips); keep every existing test green;
fix only what breaks the demo. Anything trimmed below is recorded as a decision (D119+), not half-built.

## Already live (do not rebuild)
- PG Trade Activity: Revise loop (`Revise_Requested = Yes` → goto ACT.L1; `Revision_Round`, `Revision_Scope`), the
  cancellation branch (ACT.CXL_FIN, ACT.CXL_L3, ACT.CANCELLED; `Activity_Cancelled`, `Cancel_Phase`, `Cancel_Approver`,
  `Cancel_Final_Actor`, `Agreement_Issued`), retroactive origin (`Origin = Retroactive` skips ACT.APPROVED;
  `Claim_Source = Deduction` jumps to ACT.FIN).
- PG Deduction: DED.UNIT_CLAIM (field `Claimers`, `Claim_Route = Sales unit`), DED.CLOSE with Close_Outcome Dispute /
  Charge-back / Write-off, DED.WRITEOFF (Commercial Finance).
- Stage map rows for CHG.*, AGR.*, REB.*, DED.*.

## Phase 4 scope
**T4.1 Backend (offline, additive):** new process **PG Change Request** (CHG.REQ → CHG.DONE; fields per design §2.6 for
Revise and Cancel: Change_Type, Target_Activity, Requester, Reason, Reason_To_Revise, New_Start, New_End, New_Sub_Type,
Eligibility_Result, Apply_Mode); any list values missing for Phase 4; grants. Proposed lines reuse PG Activity Line rows
(Line_Status Proposed / Superseded) only if the fields exist; otherwise the revise carries line changes in the request
(decide, record).
**T4.2 App:** change-request engine (Revise and Cancel eligibility exactly as §2.6: window ±`change.windowDays` 15, dates-only
→ L1 only, same posting class; cancel timing before / during / after, during-campaign only the level-2 person, not at a
principal step, no proof or deduction link, one live cancel, refusal names who may cancel; Cancel_Approver chain), apply
(Revise M1 → goto L1; Cancel → flag + submit into the branch → CXL_FIN when agreement issued and ended → CXL_L3 →
ACT.CANCELLED rejected in session with the reason; Reverse sets the flag back and sends back); deduction claim loop
(DED.UNIT_CLAIM with claimers from the directory by suspected sales units, claim = link activities or propose a retroactive
one, over-claim guard total ≤ statement; DED.CLOSE outcomes Dispute / Charge-back / Write-off; write-off → DED.WRITEOFF
approval; classify Matched / Partially claimed / Unclaimed); retroactive fast lane (activity created from a claim with
Origin Retroactive, Claim_Source Deduction → straight to finance review); M2 banners where the actor is not the step holder.
Services on both stores, Kissflow mapping, seed **S4** (4 change requests: 3 cancels before start / during / after end, 1
revise; 2 deductions: partially claimed, unclaimed), `kf:rebase seed-s4` with a `--fake` rehearsal. UI: Change request
panel on the activity (Revise / Cancel with eligibility shown before submit), cancellation approvals in Decisions, the
deduction claim step for claimers, Close outcomes, retroactive draft. Guided side trips: cancel during the campaign, cancel
after the end, revise within the window, unclaimed → claim → retroactive.
**Trimmed for the POC:** the partial-claim repeat loop (one claim round; the remainder goes to Close), Amend agreement
change type, M3 integrations.

## Phase 5 scope
**T5.1 Backend (offline, additive):** new process **PG Trade Agreement** (AGR.DRAFT → AGR.L1 → AGR.L2 → AGR.PRINCIPAL
(conditional) / AGR.PRINCIPAL_RET → AGR.ACTIVE → AGR.EXPIRED → AGR.CLOSED; header fields per §2.8, field assignees
Level_1/2_Approver with NOT(ISBLANK())); dataforms **PG Agreement Term**, **PG Agreement Annexure**, **PG Agreement
Element** (catalogue), **PG Rebate Accrual**; process **PG Rebate Settlement** (REB.FIN → REB.POST_APPR → REB.ERP →
REB.DONE); lists; grants.
**T5.2 App:** engines (bands contiguous and non-overlapping, rate ≤ 100; accrual: fixed = annual ÷ 12 × months, sales =
whole amount at the band rate if sales fall in [From, To) else 0 kept; period keys YYYY-MM / YYYY-Qn / YYYY-Hn / YYYY;
accrual key unique; supersede by Combo_Key on activation; expiry at end or terminate date; rebate split per row reusing
the posting split with the principal margin); routing at submit for L1/L2 from the stage map; the **Rebate Accruer**
agent (Rules; runs on the first catch-up of the month and on Run now; one settlement per agreement × period); settlement
FIN → posting approval (person only) → simulated ERP → done. Services both stores, Kissflow mapping, seed **S5** (2
agreements with 8 terms: fixed monthly visibility, slab on sales for loyalty, principal- and distributor-funded, one
shared; annexure rows; about 12 accruals; 3 settlements at different stages), `kf:rebase seed-s5` with `--fake`. UI:
Agreements list and record (terms, annexure, approvals), agreement builder, Rebates page (accruals, settlements), the
principal's rebate statement. Guided side trip: agreement → monthly accrual → rebate settlement.
**Trimmed for the POC:** progressive slab mode (whole-amount only), payout conditions, renewal copy, the fiscal-year-end
policy, F5 agreement terms text unless it is a one-line reuse.

## Gate (controller, live)
Apply the IR (new flows created through the engine, read back), seed S4 and S5 (rehearsed with `--fake` first), `kf:check`
integrity 0, `kf:contract --apply` green, live sweep 0 findings, typecheck, Vitest, Playwright, build + no-key, redeploy.
