# Rebase · Phase 2 (backbone and approvals)

**Approved:** D25–D36 (+ D37–D39 from Phase 1). Lean scope list. Same binding rules as
`docs/superpowers/plans/2026-10-05-rebase-phase-0-1.md` (Kissflow safety, no customer-identifying content, honesty rules,
commits with the Opus 5.5 trailer, app on `phase-2-ui`, backend on `phase-3-backend`).
**Design (binding):** `reference-app/analysis/design-v2.md` — §2.2 (PG Trade Activity fields), §2.3 (steps and assignment),
§2.4 (stage list / conditions), §2.5 (move contract), §3.2–3.4 (rules, directory, stage map), §4 (feature overlay), §5 (screens),
§7 (probes), §8 (data and storyline: seed slice S2, Acts 6–8), §9 (change list), §10.1 Phase 2 and §10.3 (gate + retire procedure).
**Review notes:** `reference-app/analysis/check-v2.md` items 29–46. **Probe results (binding):** backend
`research/14-rebase-probes.md` and D37:
- P2 → approver and routing fields Editable at Start (F1), re-verified at every approval (re-resolution + hash).
- P3 → field-based assignees work; every field-assigned step carries the condition `NOT(ISBLANK(<field>))`, authored through
  `tooling/kf/workflow-ext.mjs` (wire its NOT/ISBLANK/HAS fix into the apply path before any PG step uses them).
- P4 → overdue twin entered by submit with `SLA_Breached_Ln = Yes`; Kissflow does not move items on breach: the Deadline
  Shepherd sets the flag and submits (F2) in the presenter's session; soft escalation otherwise.
- P6 → loops back and parallel branches are real steps (no send-back fallbacks needed).
- P7 → Reject must be visible on a step to work; retire = reject with "[RETIRED] rebase phase 2".
- Running items pick up a republished graph → retire legacy items BEFORE publishing the new graph (retire procedure §10.3,
  with check-v2 #29–#31: exclusion keyed on the reject note / Stage_Code, drafts handled, linked child items noted).
- No API list of "my tasks" → services filter by assignee fields themselves.

## Scope
**T2.1 Backend IR (offline first)** — PG Promotion → PG Trade Activity (display name; id kept): the §2.2 fields (≈70; type changes
get new field ids, old hidden), the FULL step graph of §2.3 (Phase 3 steps included, so the graph is published once): stage codes,
field-based assignees (Level_n_Approver / Escalation, initiator), conditions, overdue twins L1–L4, loops, send-back targets,
per-step permissions (L1 co-author edits header + lines; L2–L4 Remarks only; POST_APPR read-only; control sections locked), Reject
visible where retire/cancel needs it, neutral native step names. PG Promotion Line → PG Activity Line fields (lump-sum or
quantity, tax, line claim fields). Validate with the engine + workflow-ext; dry-run the apply. Write
`runs/promotion-governance/TRADE-ACTIVITY.md` (step ids ↔ stage codes, fields, assignee fields, conditions) for the app.
Do NOT publish live in this task.

**T2.2 App core** — types for the trade activity and activity lines (stage codes, approvers of record, routing JSON/hash,
SLA flags, checkpoints, origin; Phase 3 finance and Phase 4 cancel fields present but unused); seed slice S2 (activities across
the Phase 2 stages: levels resolved from the directory, one overdue twin, one principal return, one hold, optional acceptance and
readiness; the Act 6–8 story numbers kept: envelope 97%, Guardian AED 40,000 → 95.4%, bounce flags incl. the new "brand not under
principal"); the **compatibility map** (new stage codes → the legacy stage/status that unrebuilt screens and engines read);
routing at submit (approvalLevels + resolveApprovers into the fields, Routing_JSON/hash) and re-verification at approval;
bounce-predictor new checks (§4). Engines stay pure; tests with real seed values.

**T2.3 Services** — writer for the new graph: create/submit at Start with resolved approver fields; approve/send back per level;
twin entry via the SLA flag; principal approve/return; hold/resume; optional acceptance/readiness; reject (retire); notification
log writes from the notification rules; Kissflow forward/inverse for the new fields; demo store parity; contract cases incl. the
P10 step-permission checks (write outside permission is refused).

**T2.4 UI + agents** — Builder rebased (activity type, sales unit, customer account / chain, principal co-funding, lump-sum and
quantity lines, live "who will approve" preview with names and why); Decisions as a queue by level with SLA ageing, overdue badges,
L1 co-author editing, re-approval marking; principal Approvals page and return path; hold; optional acceptance and readiness
screens on the new spine; in-app notifications from the log. Deadline Shepherd: approval SLA (flag + submit into the twin in the
presenter's session) and start-date confirmation (APPROVED → EXEC). Guided demo steps for Acts 6–8 updated. e2e: rewrite
`act6`, `act7`, `act8`; new `escalation.spec.ts`, `routing-block.spec.ts`; all other legacy specs pass through the compatibility
map (any that cannot is listed and re-enabled in Phase 3).

**T2.5 Live + gate** — retire procedure live (enable Reject on legacy steps → publish; reject open legacy items with
"[RETIRED] rebase phase 2" as the presenter/API user; never delete), publish the new graph (apply path with workflow-ext), apply
seed slice S2 live (idempotent), `kf:check` (integrity 0), `kf:contract --apply` (incl. step permissions), `kf-live-sweep`,
typecheck, Vitest, Playwright (all), guided + storyline in Rehearsal, build + no-key. The controller redeploys.

**Demo at the end of Phase 2:** Acts 6, 7 and 8 on the new backbone (levels with names, L1 edits as co-author, L4 because
co-funding < 100, principal approval after the internal chain); Acts 1–5 and 9 through compatibility; side trips: no-match
block, segregation of duties, overdue twin.
