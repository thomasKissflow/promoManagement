# Run: promotion-governance

- stage: **plan** (architecture slice done — data model next)
- target: dev
- generated: no

## Versions
- 2026-10-05 [agent] A 3-way draft merge must union arrays BY VALUE: QueryDefinition.LookupField holds objects, so includes() never matches and a re-run duplicates every lookup (fixed in apply-delta.mjs and apply-rebase-t11.mjs; test in rebase-t11.test.mjs).
- 2026-10-05 [app:Promotion_Management_POC_A00] Rebase T1.1 live: 13 configuration dataforms, 43 optional fields appended to 7 dataforms, 5 P8 hides (form Column.IsHidden, old field kept), 41 lists + 4 extended, 86 grants (audit 86/86). Apply only through tooling/kf/apply-rebase-t11.mjs (additive gates, base 491a9fb); contract in CONFIG-FLOWS.md. A subset IR of dataforms trips the engine's whole-app heuristic WORKFLOW_MISSED: ignore it for subset applies. [tier:reproduced]
