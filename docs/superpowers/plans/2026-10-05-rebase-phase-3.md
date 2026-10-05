# Rebase · Phase 3 (proof, finance and posting, plus deduction intake and matching)

**Approved:** D25–D36 (+ D37–D39 and any Phase 2 decisions). Lean scope list. Same binding rules as
`docs/superpowers/plans/2026-10-05-rebase-phase-0-1.md`. Builds on Phase 2 (`docs/superpowers/plans/2026-10-05-rebase-phase-2.md`):
the PG Trade Activity graph is already published in full, so Phase 3 changes are **additive only** (no republish of existing
steps; a non-additive need repeats the retire procedure and must be ruled first).
**Design (binding):** `reference-app/analysis/design-v2.md` — §2.4 rows ACT.EXEC through ACT.DONE (execution and proof,
proof overdue, finance review and its branches FIN_PROOF / FIN_MD / FIN_RET → R1–R4 and the loop, posting approval, ERP posting,
principal acceptance and dispute review incl. P_DISPUTE_INIT / L3 / EXTRA, review), §2.7 (PG Deduction), §2.10 (Posting Set,
Posting Line, Claim Document, Dispute Route and other records), §3.5 (finance mapping and the posting split), §4 (feature
overlay: evidence gate, matching, anomalies, Settler, Exception Worker, Principal Reporter, claim packs, disputes), §5 (screens),
§8.1 seed slice S3, §8.2 Acts 1–5 and 9, §9, §10.1 Phase 3, §10.3 gate. Review notes `check-v2.md`; probes `research/14`.

## Scope
**T3.1 Backend IR (additive)** — PG Settlement → PG Posting Set fields; new PG Posting Line; PG Claim → PG Deduction (intake
channels, matching, matched / partially matched / duplicate classification, close with dispute, link to finance review; the
deduction steps for Phase 4 claiming can exist but stay unused), PG Claim Document channel fields, PG Claim Line additions, PG
Dispute (board) routing fields wired to PG Dispute Route, any PG Trade Activity step-permission additions for the finance and proof
steps that Phase 2 left open. Offline validation; contract note `runs/promotion-governance/PHASE3-FLOWS.md`. No live writes.

**T3.2 App core** — types and seed slice S3 (Summer Chill's proof, finance review, the 4-document posting, principal
acceptance and the Act 3 dispute; the deduction intake + match that Act 2 tells: the key account's statement deduction read by
Claim Intake and matched to Summer Chill's activity lines; the story numbers stay: AED 468,200 claimed, 277,400 straight through,
36,000 held by the evidence gate, 22,800 duplicate, 46,800 recovered, 12,000 accepted, claim pack AED 444,200); engines: per-line
claim and evidence rules per activity type, finance-review decision logic and re-approval scope, posting split on settled lines
(Phase 1 `posting.ts`), deduction-to-activity-line matching (account, period, brand, amount, invoice no.) with confidence,
anomalies (claim > activity incl. tax, proof before start, duplicate proof, already claimed via EXEC). Compatibility map retired
for every screen this phase rebuilds.

**T3.3 Services** — writer and services for EXEC / EXEC_LATE line claims, FIN multi-select branches and re-approval, POST_APPR
(park the posting set + lines) and ERP (simulated park → post, idempotency key, reversal before post), P_ACCEPT and routed
disputes, REVIEW; PG Deduction intake (Claim Document channels incl. the Retail Partner portal claim, D36), matching, classify,
close with dispute, link to FIN (M2 hand-off contract when the actor is not the assignee; M1 in the one-account demo, labelled);
Kissflow mapping; contract cases incl. step permissions.

**T3.4 UI + agents** — Execution & proof per line; Finance review desk (4 outcomes, parallel branches, re-approval marked);
Posting approval (4-document preview) and ERP monitor; Money trail with the postings; principal Proof acceptance and dispute
review; Deductions (intake, match evidence, classify, close); claims-area screens on the new spine (inbox, desk, claim record,
claim packs, principal, retail, disputes, records, Activity 360). Agents: Settler completes finance review within limits, never
posting approval (D29); Exception Worker re-checks before returning; Claim Intake reads deductions; Evidence Chaser through
EXEC → EXEC_LATE; Principal Reporter proof pack. Guided demo steps for Acts 1–5 and 9. e2e: rewrite the story act 1–4 specs,
`act5`, `act9` and the claims-area specs listed in design §10.1; new `posting.spec.ts`, `finance-review.spec.ts`,
`deduction-match.spec.ts`. **All nine acts on the new spine; the compatibility map can go.**

**T3.5 Live + gate** — apply the additive IR live, apply seed slice S3 (idempotent), `kf:check` (integrity 0),
`kf:contract --apply`, `kf-live-sweep`, typecheck, Vitest, Playwright (all), guided + storyline in Rehearsal end to end, build +
no-key. The controller redeploys.

**Demo at the end of Phase 3:** all nine acts on the new backbone — Act 1's deduction drill, Act 2 deduction matched at finance
review (Settler completes "send to posting" for the clean lines; evidence gate holds 3 stores; the duplicate opens a dispute),
Act 3 posting approval with the 4-document split and ERP posting, Act 4 principal proof acceptance and the monthly pack, Act 5
review, Act 9 proof landing on the activity line.
