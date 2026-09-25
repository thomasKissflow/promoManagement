# Putting Promotion Governance on Kissflow

These are the commands that take the app from the dev tenant's seeded backend to a Custom UI that reads and writes the live
`Promotion_Management_POC_A00` app. Each script does a dry run by default. It writes only when you pass `--apply`.

Paths:
- `app/` means the main checkout (`Promotion Management/app`).
- `backend/` means the backend worktree (`Promotion Management-backend`).
- The Kissflow keys come from the project `.env` and are never printed.

## Order

Run the steps in this order: D22 first, because seeding and the app's writes both need it.

### 1. D22: the routing helpers become Editable

Kissflow refuses REST writes to fields that are Mandatory at a step (`400 PermissionDeniedToUpdate`). Until D22 is applied,
these writes fail:
- the seeding walk;
- the app's promotion submit (Build step);
- closing a claim (Validation step).

The app reports them as a plain error, and nothing is shown as saved.

```
cd app
node scripts/kf-d22.mjs              # dry run: must list exactly 5 entities, each "Mandatory"
node scripts/kf-d22.mjs --apply      # Mandatory → Editable, publish, read back
```

The 5 fields:
- PG Promotion, Build step: Authority Required and Required Authority Level.
- PG Plan Change, Change Request step: the same two fields.
- PG Claim, Validation step: Write-off Amount.

The script changes only those Permission entities. It never adds or removes one.

If the dry run does not show exactly 5, don't apply it. Make the change in the builder instead: open each flow's workflow, go to the step's field permissions, set each field to Editable, and publish.

Afterwards:
- Set the same 5 to `Editable` in `backend/runs/promotion-governance/app-spec.json` and `slices/workflow.json`, so the backend's next apply compares clean.
- Then run `cd app && npm run kf:blueprint`. It regenerates the app's copy of the step permissions.

### 2. Seeding (backend worktree)

```
cd backend
node tooling/kf/seed/seed-live.mjs            # dry run: preconditions and live counts, read only
node tooling/kf/seed/seed-live.mjs --apply    # create, walk, verify
```

The seeding run can be resumed. If it stops on Cloudflare challenges (exit 3), wait about 15 minutes and run the same command again.

### 3. Read check

```
cd app
npm run kf:check                  # counts per flow against the plan, integrity errors (target 0), load time
npm run kf:check -- --replay      # offline: the reader on the seeding payloads
```

### 4. Write check (the Kissflow contract)

```
cd app
npm run kf:contract                      # dry run: rehearses every write on the simulated Kissflow (D22 applied)
npm run kf:contract -- --d22-pending     # the same rehearsal, as the live app behaves before D22
npm run kf:contract -- --apply           # LIVE: every write once on [TEST] records
```

What the live run does:
- It starts its own dev server on a free port with `KF_PROXY_WRITES=1`, and stops it at the end.
- Calls go out 400 ms apart. Use `--gap <ms>` to change that.
- Every write is saved to Kissflow and read back.
- [TEST] process items still open at the end are rejected, never deleted.
- A final fresh read checks that the app's world does not show the run.

The report is written to `app/test-results/kf-contract-report.json`.

Before D22, `promotions.submit` fails with the D22 message, and the storyline steps after it are reported as blocked.

The run adds one real row: `agents.updatePolicy` saves a policy again with its own values, and that write logs one activity row about the real policy.

### 5. Deploy the Custom UI

```
cd app
npm run deploy:kissflow                      # build + zip + checks, then a read-only look at the Custom UI component
npm run deploy:kissflow -- --offline         # build + zip + checks only, no Kissflow call
npm run deploy:kissflow -- --apply           # upload into the component in place (or create the first one), publish
BUNDLE_AI_KEY=1 npm run deploy:kissflow -- --apply   # only when asked: the Gemini key goes into the bundle (D21)
```

The build is checked before it is zipped:
- The zip uses base `""`, has `manifest.json` (`{Category: Application, Framework: React}`) at its root, and has `crossorigin` stripped from the HTML.
- It must be under 5 MB. Today it is about 1.5 MB.
- It must hold none of the `.env` secrets. The Gemini key is the one exception, and only with `BUNDLE_AI_KEY=1`. In that case, keep the zip private and rotate the key after the POC.

How the script deploys:
- **An existing Application component** is updated in place: upload, then trigger, then poll, then publish. This is the same path as CAFM's `redeploy-ui.mjs`.
- **No component yet:** the script turns Custom UI on, creates one component named "Promotion Governance", then uploads.
- **More than one component:** the script stops and lists them.

It never deletes a component.

### 6. Inside Kissflow

1. Open `https://<KF_DOMAIN>/view/application/Promotion_Management_POC_A00/ui`.
2. From the presenter menu, open `/dev/kf`:
   - Run the body-encoding probe once. It shows whether the host honours JSON-string or object bodies.
   - Check the transport and the user's roles.
   - Check "Last writes" after a first action.
3. Walk the storyline once, and record the steps.
   - The signed-in presenter acts through the SDK as themself. They need to be a member of the role that owns each step: Commercial Finance, Approver, Principal, Retail Partner, and so on. The seeding API user is in every role; add the presenter to the same roles.

## What each write does in Kissflow

These are in `app/src/services/kissflow/writer.ts`:
- **Order:** integrity check on the would-be world → Kissflow first, parents before children, the PG Activity Log row last (one row per write, BR14) → read every changed item back → only then does the screen change.
- **Row types:** dataform rows go through `POST /form/2/{acc}/{form}/batch`. Process items use the assignee update route, then `submit`, `reject {Comment}` or `sendback`, step by step. Board cards are created, updated and moved with `POST …/{item}/{fromStatus}/move`.
- **Dates:** un-shifted by the demo clock's whole-day offset. DateTime values are written in UTC without milliseconds.
- **Retries** are safe:
  - ids are kept as soon as Kissflow gives them;
  - a process item is walked from the step Kissflow reports;
  - a create whose answer was lost is looked up by its business key before anything is created again.
- **Nothing is deleted.** A promotion line that a plan edit drops is retitled `[RETIRED] …`, and the reader leaves it out.

Not yet verified live (the contract run checks each one):
- the send-back route `…/{item}/{aiid}/sendback {Comment, Step}`;
- the board-card field update `POST /case/…/{item}`, with a fallback to the view-scoped `PUT …/view/{board}_all/{item}/update`;
- the single dataform read `GET /form/2/{acc}/{form}/{item}`.
