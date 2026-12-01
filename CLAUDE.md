# Promotion Governance POC — instructions for Claude

A trade-promotion governance POC: a Kissflow app (`Promotion_Management_POC_A00` on the Kissflow dev sandbox) with a
React 19 / TypeScript Custom UI. Status, commands and the live state are in `docs/HANDOFF.md`; decisions in
`DECISIONS.md`; the demo script in `docs/DEMO-GUIDE.md`.

## ALWAYS push every change to GitHub (standing instruction from the project owner)
After EVERY change you make to files in this repo — code, docs, config, anything — without being asked:
1. `git add` only the files you changed (never `git add -A` blindly; check `git status` first).
2. `git commit` with a clear message.
3. `git push` the current branch to `origin`.
4. If the push is rejected, `git pull --rebase` and push again. Never force-push. Never rewrite pushed history.
Do this in whichever checkout you changed (the app checkout and the backend worktree are separate branches; push each).
Tell the user the commit hash you pushed.

## NEVER commit or push
- `.env`, `.env.*` (Kissflow and Gemini keys), any key, token or password, in any file.
- `reference-app/` (a reference customer's data: read-only, never shared), `engine/`, `reference/` (plugin copies).
- Build output, `*.zip`, `*.mp4`, `app/demo-video*/out/`, voice WAVs.
- Names or details of any real customer. Only the seed's fictional names (Crescent Bay Distribution, Halden Beverages,
  Palmgate Hypermarkets, …).

## Layout (two branches, two folders side by side)
- `Promotion Management/` → branch `phase-2-ui`: the app (`app/`), docs, decisions.
- `Promotion Management-backend/` → branch `phase-3-backend`: the Kissflow IR (`runs/promotion-governance/`) and the
  apply tooling (`tooling/kf/`). App scripts read it at `../Promotion Management-backend` (kf:blueprint, kf:plan-counts).

Setup after cloning into a folder named `Promotion Management`:
```bash
git worktree add "../Promotion Management-backend" phase-3-backend
cd app && npm install
```
Then create `.env` in the repo root with these keys (ask the project owner for the values): `KF_DOMAIN`, `KF_ACCOUNT_ID`,
`KF_APP_ID`, `KF_ACCESS_KEY_ID`, `KF_ACCESS_KEY_SECRET`, `GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`. The backend apply runners
also need the Kissflow plugin's engine copy (`engine/`, re-created with `/author-setup`).

## Kissflow safety rules (binding)
- Never delete anything in Kissflow. Bad or test items are rejected and titled `[TEST]`, or retired with `[RETIRED]`.
- Rehearse live seeding with `--fake` first (`npm run kf:rebase -- seed-sN --apply --fake`), then apply.
- Backend changes are additive (no step or field removed or renamed on published flows); dry-run apply runners first.
- Live data is single-use; demos are rehearsed on demo data.
- Gemini key: root `.env` → `GEMINI_API_KEY=`. The Kissflow deploy bundles it only with `BUNDLE_AI_KEY=1`; after a key
  change, redeploy: `cd app && BUNDLE_AI_KEY=1 npm run deploy:kissflow -- --apply`. Never print a key.

## Checks before pushing code
`cd app && npm run typecheck && npx vitest run` (and `npx playwright test` for UI changes).
