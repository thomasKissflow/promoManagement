# v1 apply: ready, waiting for Thomas

- **Dry-run** (2026-09-25 02:31, read-only): 0 conflicts. It scanned 1,750 account flows; 147 GETs hit 52 Cloudflare challenges.
- **Plan:** 8 roles, 55 lists, 37 flows, 5 process step-permission fixes with read-back, 212 sequential grants plus an audit, and the API user (UsATUIj4RC2p) added to all 8 roles. Role PUTs now merge existing members instead of replacing them.
- **Why it hasn't run:** the session's auto-mode permission classifier blocked `--apply` because it grants permissions. It needs your go-ahead.
- **To run it** from this worktree:

      node tooling/kf/apply-v1.mjs --apply --gap 1500

  Use `--gap 1500` to space requests out and avoid Cloudflare challenges. The run is idempotent, so re-run it if it aborts after 4 challenges in a row. It writes `runs/current/apply-report.json`.
- **Afterwards:** `node tooling/kf/apply-v1.mjs --audit` (read-only) to check roles, membership, step permissions and grants.
- **Known platform constraint:** "Editable" on a dataform can only be granted as Member + `["Delete"]` (master.md §214), so 47 grants carry Delete. The custom UI and services never delete (BR14); the risk is recorded.
