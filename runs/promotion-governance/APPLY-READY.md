# v1 apply: ready, waiting for Thomas

> **IR fixed after the seeding dry-run; re-run the online dry-run before --apply.** The IR hash changed from `#a04e59d6b96c3650` to `#4cde7f8fc498165e` (decisions GATE-09 to GATE-15). The 02:31 dry-run below was for the old hash.

- **What changed** (2026-09-25, offline, no Kissflow call):
  - PG Sell-Out has a new required `Retail Partner` reference, and its `Store` is optional.
  - `Store` is optional on PG ERP Invoice, and `SKU` is optional on PG Promotion Line.
  - PG Claim Calc Rule has 8 items instead of 4.
  - PG Promotion `Committed Slots` is Text instead of Number.
  - PG Envelope Request is unchanged: Support Envelope stays required (GATE-13, ARCH-08).
  - No step permission, section, workflow or grant changed.
- **Offline dry-run, before → after** (`node tooling/kf/apply-v1.mjs --dry-run --offline`):
  - 8 roles → 8.
  - 55 lists → 55, but list items 259 → **263**.
  - 37 flows (31 Form, 5 Process, 1 Case) → the same.
  - IR fields 689 → **690**.
  - 212 grants → 212.
  - Step-permission targets are unchanged (Permission entities / Mandatory): Envelope Request 85/0, Promotion 1093/2, Plan Change 95/2, Claim 166/1, Claim Pack 136/0.
- **Engine checks** (validate / verify / build) are unchanged: 0 errors. The only warning is `NO_PAGES`, which is expected under ARCH-21. Build: 313 artifacts.
- **Seeding** (`tooling/kf/seed/build-payloads.mjs --strict`) now passes with 0 errors and 0 warnings (it was 4,877 errors and 8 warnings). See `seed/SEEDING-PLAN.md`.
- **An earlier `--apply` attempt:** an untracked `apply-report.json` records an `--apply` against the old hash at 07:55–07:58 IST. It aborted after 6 Cloudflare challenges in 32 requests, with no step completed. Check the account state in the online dry-run.
- **Dry-run** (2026-09-25 02:31, read-only, old IR): 0 conflicts. It scanned 1,750 account flows; 147 GETs hit 52 Cloudflare challenges.
- **Plan:** 8 roles, 55 lists, 37 flows, 5 process step-permission fixes with read-back, 212 sequential grants plus an audit, and the API user (UsATUIj4RC2p) added to all 8 roles. Role PUTs now merge existing members instead of replacing them.
- **Why it hasn't run:** the session's auto-mode permission classifier blocked `--apply` because it grants permissions. It needs your go-ahead.
- **To run it** from this worktree, first re-run the online dry-run (read-only), then apply:

      node tooling/kf/apply-v1.mjs --gap 1500
      node tooling/kf/apply-v1.mjs --apply --gap 1500

  Use `--gap 1500` to space requests out and avoid Cloudflare challenges. The run is idempotent, so re-run it if it aborts after 4 challenges in a row. It writes `runs/current/apply-report.json`.
- **Afterwards:** `node tooling/kf/apply-v1.mjs --audit` (read-only) to check roles, membership, step permissions and grants.
- **Known platform constraint:** "Editable" on a dataform can only be granted as Member + `["Delete"]` (master.md §214), so 47 grants carry Delete. The custom UI and services never delete (BR14); the risk is recorded.
