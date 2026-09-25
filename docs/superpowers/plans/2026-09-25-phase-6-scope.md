# Phase 6: connect the UI to Kissflow (lean scope, D20)

This is not a full-code plan. Builders work from this list plus the existing seams. The pattern is the CAFM POC (`/Users/thomas/Documents/Kissflow Projects/POC/CAFM`: `src/services/types.ts` holds the contracts, `mock/` the demo data, and `kissflow/` hydrates from the SDK and writes to Kissflow first) and master.md §6 (Custom UI and the SDK).

## Goal
The same React app runs inside Kissflow as a Custom UI and reads and writes the live `Promotion_Management_POC_A00` app. The demo services stay available as a fallback (`?data=demo`) and for the tests. The storyline still runs end to end on Kissflow data.

## Shape
- **`KissflowServices` implements the existing `Services` contract** (`app/src/services/contracts.ts`), so no screen changes.
  - It uses `@kissflow/lowcode-client-sdk` (`initialize()`), as CAFM does.
  - Re-verify the SDK body-stringify behaviour against CAFM D55 and master.md §6.3, and read the result back.
  - It lives in `app/src/services/kissflow/`. `provider.tsx` chooses the implementation: Kissflow when running inside Kissflow (the SDK is available), demo otherwise, and `?data=demo` forces demo.
- **Hydrate on load.**
  - Read every seeded flow into a `World`. The id map comes from the seeding state (business id ↔ Kissflow item id).
  - Sell-out and ERP invoices are large, so read them once and cache them for the session.
  - Show progress during the load, and state honest errors per flow.
- **Dates.** Kissflow holds the unshifted design-date world (Phase 5).
  - Shift on read by the same whole-day `worldOffsetMs` the demo uses.
  - Un-shift on write, so Kissflow stays in one time frame.
  - DateTime values are written without milliseconds.
- **Writes: Kissflow first, then read back.** A write updates local state only after Kissflow confirms it.
  - Each services write maps to Kissflow calls: create or update a dataform row, submit or advance a process item with the actor's role, or move a board status.
  - The integrity check still runs before the write is sent.
- **Roles.** Map the signed-in user's app roles (`kf.user.AppRoles`) to our 9 roles. Presenter mode, meaning the role switcher, is on for the Admin role only.
- **Diagnostics.** Add a presenter-only in-app self-test page: counts per flow, one write with read-back on a `[TEST]` record that is rejected afterwards (never deleted), and SDK and connection status. This is the CAFM KfDiag pattern.
- **Deploy.**
  - Build the zip, keeping it under 5 MB.
  - Upload it into the Custom UI component with a redeploy-in-place script, following CAFM's `redeploy-ui.mjs`. The first component is created as described in the D15 notes.
  - Check every role × page inside Kissflow.
  - Put the Gemini key in the bundle, sent in the `x-goog-api-key` header (D21), but only when Phase 7 wires AI.

## Carries that land here
- The alternate-key plan-line link write on claim lines (from 2F).
- Narrow the invalidation roots (from the 2D re-verification).
- Replace the simulated ERP stock table with a read from the ERP dataform.
- Settler retry safety, re-checked against real latency.
- A single-role reader REST check (I4).
- Test whether a process can be rejected over REST, on a `[TEST]` item (seeding open question).

## Gates
- The Vitest suite stays green, with the demo services as the default in tests.
- Add a Kissflow contract test suite, run manually against the dev app, that exercises every write once with read-back.
- Walk the storyline once inside Kissflow and record the steps.
