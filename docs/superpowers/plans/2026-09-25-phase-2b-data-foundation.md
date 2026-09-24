# Phase 2B — Data Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Promotion Governance app its data layer: route-level error handling and record routes, the typed domain model, a deterministic seed world that reproduces every storyline number exactly, a demo clock that keeps the world on today's calendar, and a services seam (contracts, demo implementation, TanStack Query hooks) that the placeholder landings already read live.

**Architecture:** `domain/types` holds plain camelCase types (ISO dates in canonical Dubai form, AED numbers). `seed/` builds the world once with fixed tables plus mulberry32 for generated series, authored around `DEMO_DESIGN_NOW`; `shiftWorld` moves every date by the same offset. `services/contracts.ts` is the only thing screens and agents depend on; `services/demo` implements it in memory over the shifted seed, saves a snapshot to localStorage and notifies subscribers; `services/provider.tsx` wires the demo clock, the services and TanStack Query. Numbers that engines derive (envelope %, confidence, uplift, ROI) are never stored.

**Tech Stack:** Vite 5.4 · React 19.3 · TypeScript 7 (strict) · Tailwind 4.3 · react-router-dom 6.30 (HashRouter) · @tanstack/react-query ^5.103 (new) · Vitest 2.1 (node environment) · Playwright 1.63.

**Spec:** `docs/superpowers/specs/2026-09-24-promotion-governance-design.md` (binding). Scope: row 2B of `docs/superpowers/plans/2026-09-24-phase-2-roadmap.md`, plus the items plan 2A carried into 2B (`docs/superpowers/plans/2026-09-24-phase-2a-execution-notes.md`). Story numbers: `product/STORYLINE.md`. Roles and screens: `product/EXPERIENCE.md`. Agent Run fields: `product/AI-CATALOGUE.md` §2. Lifecycle and rules: `product/BRD.md` §5–§7. Entities: `runs/promotion-governance/app-spec.json#domain.entities`.

## Global Constraints

- Project root: `/Users/thomas/Documents/Kissflow Projects/POC/Promotion Management`. The app lives in `app/`; **run every command from `app/`**. Git branch `phase-2-ui` (HEAD when this plan was written: `78f52a0`).
- Dev server: `http://127.0.0.1:5192`, `strictPort: true`. Playwright reuses a running dev server; before `npx playwright test` run `rm -rf node_modules/.vite` (2A ruling: stale optimize cache causes dual-React errors).
- Kissflow build conventions (master.md §6.12) stay as they are: Vite `base: ""`, `resolve.dedupe`, `dist/manifest.json`, zip < 5 MB.
- Colours are OKLCH CSS variables only; no hex in components. Status is never colour alone (chips carry text). `tabular-nums` on numbers. Visible focus ring.
- **AI teal (`--ai`) is only for AI output.** Rules output uses the neutral Rules chip.
- No dead controls: anything not yet functional is disabled or says when it arrives.
- Money is AED as a plain `number`; it is formatted only by `formatAed` (`lib/format.ts`). Dates are shown in `Asia/Dubai`.
- `localStorage` access is always wrapped in try/catch (`lib/storage.ts`).
- Routing uses `HashRouter`; never read `window.location.pathname` for routing.
- Copy: sentence case, plain and specific; never "successfully", "seamless", "unlock", "please".
- Fictional names only (DECISIONS.md D13). No client or shape-reference names (DECISIONS.md D1) anywhere in `app/`, including tests.
- Every commit uses exactly this form (the trailer is the only attribution line; no other Co-Authored-By):
  `git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
- Unit tests: Vitest, `environment: "node"`, files `src/**/*.test.ts` (Task 1 widens this to `.test.{ts,tsx}`). No DOM in unit tests. Import alias `@/` → `app/src`.
- **Module rules (spec §3):** `ui/` and `shell/` never import `services/demo`, `seed/` or `demo/`; they read through `services/hooks.ts`, `services/provider.tsx` (`useServices`) or `services/clock-context.tsx`. `domain/` and `seed/` are pure (no `window`, no I/O).
- **Dates in the data world:** every timestamp is canonical Dubai form `YYYY-MM-DDTHH:mm:ss+04:00` (`at()` in the seed, `toDubaiIso()` at runtime). Window and period ends are the last day, inclusive, stored as `00:00` of that day. Stored AI texts never contain absolute dates (they must stay true after shifting).
- **Stored facts only:** committed/available, confidence, uplift, baseline, ROI, variance and shortfall are computed by the 2C engines and never stored. Stored decisions (agent decisions, AI texts, approvals) are records.
- Every demo services write appends exactly one `ActivityEntry` (BR14). Nothing is ever deleted: records are voided, withdrawn, reversed or rejected.

## Story numbers this plan must reproduce (binding, from STORYLINE.md)

| Thread / act | Fact | Seed value |
|---|---|---|
| Summer Chill `PRM-2026-0142` | Halden Beverages × Palmgate, 1 Jul – 31 Aug 2026, 14 stores | window `2026-07-01`…`2026-08-31`, 14 Palmgate stores |
| | Planned 420,000 = price-off 252,000 + display 14 × 12,000 | price-off lines 84,000 × 3 (12,000 cs × 7, 14,000 cs × 6, 10,500 cs × 8); display 14 × (8 store-weeks × 1,500) |
| Act 2 `DN-PG-2291` | 468,200 in 5 lines | L1 99,400 + L2 78,000 + L3 100,000 + L4 168,000 + L5 22,800 |
| | 3 price-off lines settled straight through: 277,400 | L1 14,200 cs × 7; L2 13,000 cs × 6 (15 Jul–31 Aug); L3 12,500 cs × 8 — sell-out at Palmgate matches exactly |
| | Display: verified photos for 11 of 14; gate blocks 3 stores (36,000) | blocked: Silicon Oasis, Motor City, Al Qusais (missed visits, no photo). Al Barsha is verified (Act 9 uses it) |
| | Duplicate line 22,800 of an August deduction | L5 repeats `DN-PG-2244-L1` (ref `PG-PO-7731`, Lemon Mint 1.5L, 1–14 Jul, 3,800 cs × 6) |
| Act 3 | 58,800 disputed, 46,800 recovered, 12,000 accepted on new evidence | exercised by the Task 11 contract test |
| Act 1 overnight | Claim Intake read 6 deductions; Settler settled 9 lines (AED 486K); 2 to the exception queue | 6 claims received 22:14–00:12; 6 Settler runs over 9 lines = 486,000; exceptions `DN-PG-2291-L4`, `-L5` |
| Ramadan Hydration 2027 `PRM-2027-0007` | Next-Cycle Planner draft ≈ 610,000: more display, smaller price-off, iftar-bundle free goods | display 14 × 18,000 = 252,000; price-off 198,000; FOC 4,000 cs × 40 = 160,000; 2 stores without targets |
| Act 6 | Halden FY27 H1 cap 2,400,000, 1,720,000 committed before → 97% | committed: 0158 380,000 + 0161 520,000 + 0166 460,000 + 0170 360,000; 1,720,000 + 610,000 = 2,330,000 |
| Act 7 | Palmgate requests ran 18% above approved | Σ requested / Σ approved over approved+closed Palmgate promotions = 2,513,400 / 2,130,000 = 1.18 |
| Act 6 | Budget Guardian proposes moving 40K from a low-performing Dunefresh line | New Year flyer line `PRM-2026-0158-L12` (64,000) |

## Design decisions (read before Task 5)

1. **Ids are the human numbers where the business has one (BR5):** promotions `PRM-2026-0142`, claims `DN-PG-2291` / `DF-CLM-0612` / `SQ-DN-3307`, disputes `DSP-2026-031`, settlements `STL-2026-0318`, credit notes `CN-2026-0418`, claim packs `CP-2026-014`. Lines are `<parent>-L<n>`.
2. **World offset is whole Dubai days** (`worldOffsetMs`): `(dubaiDay(realNow) − dubaiDay(DEMO_DESIGN_NOW)) × 24 h`. Gaps between records are preserved exactly, seeded times of day stay true (overnight runs at 02:05, visits at 10:30) and "today" stays today. The clock itself is real time plus a presenter fast-forward.
3. **`shiftWorld` is a structural walk** that shifts every canonical ISO string. The integrity test proves every date-like string is canonical, so no per-field list can fall out of date.
4. **Persistence is a snapshot, not a mutation log:** no replay (write logic can change between builds without corrupting saved state); a saved snapshot is re-dated with `shiftWorld` on load; the static series (sell-out, ERP invoices) are left out so it stays ~150 KB; `SEED_VERSION` discards snapshots from an older seed. Bump `SEED_VERSION` whenever seed data changes shape.
5. **Rules that need maths are inputs, not service logic:** `approveFunds` takes `next: "authority" | "none"` (from the 2C authority engine), `claimPacks.submit` takes the `amount`. Services only enforce state transitions and plain data rules (BR1 envelope cover, BR4 lock, BR12 quantities, amount ≤ undecided).
6. **Claim-line decisions are stored as amounts** (`acceptedAmount`, `disputedAmount`, `recoveredAmount`, `writtenOffAmount`); "undecided" and "settled" are derived.


## File map (what this plan creates or changes, all under `app/`)

```
vite.config.ts                         T1  vitest include → src/**/*.test.{ts,tsx}
package.json                           T12 + @tanstack/react-query
src/
  lib/errors.ts (+test)                T1  isChunkLoadError, errorMessage
  lib/time.ts (+test)                  T4  toDubaiIso, shiftIso, addDays, dubaiDayIndex, CANONICAL_ISO
  lib/storage.ts                       T9  + removeStored, KeyValueStore, browserStore, memoryStore
  ui/ErrorState.tsx                    T1  designed error state (route or widget scope)
  ui/ErrorBoundary.tsx                 T1  ErrorBoundary + RouteErrorState (chunk-error reload)
  ui/signature/AiCard.tsx              T12 `now` defaults to the demo clock (useNow)
  app/App.tsx                          T1, T2, T12 boundaries, record route, ServicesProvider, /dev/data
  app/pages.ts                         T2  + RECORD_PAGES
  app/registry.ts (+test)              T2  registryKeyErrors
  app/roles.ts                         T2  + recordPath
  shell/RecordPlaceholder.tsx          T2  honest record placeholder
  shell/placeholderStats.ts (+test)    T12 per-role live counts
  shell/PagePlaceholder.tsx            T12 shows live counts
  dev/Throw.tsx                        T1  deliberately failing route
  dev/DataPage.tsx                     T12 /dev/data: counts per entity, clock, Reset demo
  domain/types/                        T3  common, master, people, money, promotion, execution, claims, learning,
                                           agents, world, index (+coverage.test.ts)
  seed/constants.ts                    T4  DEMO_DESIGN_NOW, SEED, SEED_VERSION, at()
  seed/masters.ts partners.ts people.ts (+masters.test.ts)          T4
  seed/money.ts lines.ts promotions.ts (+promotions.test.ts)        T5
  seed/execution.ts sellout.ts (+execution.test.ts)                 T6
  seed/claims.ts settlements.ts (+claims.test.ts)                   T7
  seed/learning.ts agents.ts world.ts integrity.ts (+integrity.test.ts, story.test.ts)   T8
  seed/shift.ts (+test)                T9
  demo/clock.ts (+test)                T9
  services/contracts.ts                T10 the seam
  services/summary.ts                  T10 WorldSummary read model
  services/demo/store.ts reads.ts (+store.test.ts, reads.test.ts)   T10
  services/demo/support.ts writes-plan.ts writes-field.ts writes-money.ts writes-agents.ts index.ts (+services.test.ts)   T11
  services/queryKeys.ts (+test) clock-context.tsx provider.tsx hooks.ts   T12
e2e/errors.spec.ts                     T1
e2e/records.spec.ts                    T2
e2e/data.spec.ts                       T12
```

**Test counts.** At HEAD `78f52a0`: 119 unit tests, 18 Playwright tests. After each task the full `npx vitest run` total is: T1 121 · T2 124 · T3 128 · T4 139 · T5 147 · T6 156 · T7 163 · T8 176 · T9 183 · T10 192 · T11 202 · T12 206. Playwright: T1 19 · T2 20 · T12 22.

---


### Task 1: Route-level error boundary and ErrorState (carried from 2A, I7)

**Files:**
- Modify: `vite.config.ts` (the `test.include` value)
- Create: `src/lib/errors.ts`, `src/lib/errors.test.ts`, `src/ui/ErrorState.tsx`, `src/ui/ErrorBoundary.tsx`, `src/dev/Throw.tsx`, `e2e/errors.spec.ts`
- Modify: `src/app/App.tsx` (full replacement below)

**Interfaces:**
- Consumes: `Button` (`@/ui/Button`, props `variant`, `icon`, `onClick`), `PageSkeleton` (`@/ui/Skeleton`), `cn` (`@/lib/cn`), the existing routes in `src/app/App.tsx`.
- Produces:
  - `isChunkLoadError(error: unknown): boolean`, `errorMessage(error: unknown): string` in `src/lib/errors.ts`
  - `ErrorState({ title: string; body: string; actionLabel?: string; onAction?: () => void; secondary?: ReactNode; compact?: boolean; className?: string })` in `src/ui/ErrorState.tsx` — renders `role="alert"`; use `compact` for widget-scoped errors
  - `ErrorBoundary({ children; resetKey?: string; fallback?: (error: unknown, reset: () => void) => ReactNode })` and `RouteErrorState({ error, reset })` in `src/ui/ErrorBoundary.tsx`
  - Route `/#/dev/throw` (throws on render); every routed screen is wrapped in `ErrorBoundary` (inside the shells, around the `Suspense`), reset when the path changes

- [ ] **Step 1: Widen the Vitest include**

In `vite.config.ts` change the last `test` line from
```ts
  test: { environment: "node", include: ["src/**/*.test.ts"] }
```
to
```ts
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"] }
```

- [ ] **Step 2: Write the failing test `src/lib/errors.test.ts`**

`src/lib/errors.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { errorMessage, isChunkLoadError } from "./errors";

describe("isChunkLoadError", () => {
  it("recognises failed lazy imports across browsers", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: http://127.0.0.1:5192/assets/Cockpit-abc.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 42 failed."))).toBe(true);
    const named = new Error("boom");
    named.name = "ChunkLoadError";
    expect(isChunkLoadError(named)).toBe(true);
  });
  it("leaves ordinary errors alone", () => {
    expect(isChunkLoadError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkLoadError("Failed to fetch dynamically imported module")).toBe(false);
    expect(errorMessage("plain")).toBe("plain");
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/lib/errors.test.ts`
Expected: FAIL — `Failed to resolve import "./errors"`.

- [ ] **Step 4: Implement `src/lib/errors.ts`**

`src/lib/errors.ts`:
```ts
// Error classification for boundaries. A failed lazy chunk usually means the app was redeployed while open.
const CHUNK_PATTERNS = [/Failed to fetch dynamically imported module/i, /error loading dynamically imported module/i, /Importing a module script failed/i, /Loading chunk [\w-]+ failed/i];

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "ChunkLoadError" || CHUNK_PATTERNS.some((re) => re.test(error.message));
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
```

Run: `npx vitest run src/lib/errors.test.ts`
Expected: 2 passed.

- [ ] **Step 5: Create `src/ui/ErrorState.tsx`**

`src/ui/ErrorState.tsx`:
```tsx
import type { ReactNode } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

/**
 * Says what happened and what to do next. Use it for a whole route (ErrorBoundary) or scoped to one widget,
 * so a failed secondary read never blanks the page (spec §6).
 */
export function ErrorState({ title, body, actionLabel = "Reload", onAction, secondary, compact = false, className }: { title: string; body: string; actionLabel?: string; onAction?: () => void; secondary?: ReactNode; compact?: boolean; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-2 rounded-panel border border-critical/25 bg-critical-soft text-center", compact ? "px-4 py-5" : "px-6 py-10", className)}>
      <TriangleAlert className="size-6 text-critical-ink" aria-hidden />
      <p className="text-md font-semibold text-ink">{title}</p>
      <p className="max-w-prose text-sm text-muted">{body}</p>
      {(onAction !== undefined || secondary !== undefined) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {onAction !== undefined && (
            <Button variant="secondary" icon={<RotateCw />} onClick={onAction}>
              {actionLabel}
            </Button>
          )}
          {secondary}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Create `src/ui/ErrorBoundary.tsx`**

`src/ui/ErrorBoundary.tsx`:
```tsx
import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkLoadError } from "@/lib/errors";
import { Button } from "./Button";
import { ErrorState } from "./ErrorState";

type Fallback = (error: unknown, reset: () => void) => ReactNode;

/** Route-level fallback: a failed chunk load offers a reload; anything else offers a retry and a reload. */
export function RouteErrorState({ error, reset }: { error: unknown; reset: () => void }) {
  const reload = () => window.location.reload();
  if (isChunkLoadError(error)) return <ErrorState title="A newer version of this page is available" body="The app was updated while it was open, so this screen could not load. Reload to get the latest version." onAction={reload} />;
  return (
    <ErrorState
      title="This page hit a problem"
      body="Nothing you saved is lost. Try again, or reload the page. If it keeps happening, switch role and come back."
      onAction={reload}
      secondary={
        <Button variant="ghost" onClick={reset}>
          Try again
        </Button>
      }
    />
  );
}

/** Catches render errors below it. `resetKey` (e.g. the route) clears the error when it changes. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; fallback?: Fallback }, { error: unknown; key: string | undefined }> {
  state: { error: unknown; key: string | undefined } = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown error") };
  }

  static getDerivedStateFromProps(props: { resetKey?: string }, state: { error: unknown; key: string | undefined }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Screen error", error, info.componentStack);
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error === null) return this.props.children;
    const fallback = this.props.fallback ?? ((error: unknown, reset: () => void) => <RouteErrorState error={error} reset={reset} />);
    return <div className="p-6">{fallback(this.state.error, this.reset)}</div>;
  }
}
```

- [ ] **Step 7: Create `src/dev/Throw.tsx`**

`src/dev/Throw.tsx`:
```tsx
/** Dev-only route that fails on purpose, so the error boundary can be tested end to end. */
export default function Throw(): never {
  throw new Error("Deliberate test error from /dev/throw");
}
```

- [ ] **Step 8: Replace `src/app/App.tsx`**

First run `git diff 78f52a0 -- src/app/App.tsx`. If it prints nothing, replace the file with the version below. If it prints changes, keep them and apply only these edits by hand: import `useLocation` and `type ReactNode`; import `ErrorBoundary`; add the `Throw` lazy import and the `DevRoute` component; wrap the routed `body` in `<ErrorBoundary resetKey={location.pathname}>`; route `/dev/gallery` and `/dev/throw` through `DevRoute`.

`src/app/App.tsx`:
```tsx
import * as Tooltip from "@radix-ui/react-tooltip";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { PhoneShell } from "@/shell/PhoneShell";
import { NotFound } from "@/shell/NotFound";
import { PagePlaceholder } from "@/shell/PagePlaceholder";
import { Shell } from "@/shell/Shell";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { PageSkeleton } from "@/ui/Skeleton";
import { PAGES } from "./pages";
import { findPage, isRoleKey, pagePath, ROLES } from "./roles";
import { SessionProvider, useSession } from "./session";

const Gallery = lazy(() => import("@/dev/Gallery"));
const Throw = lazy(() => import("@/dev/Throw"));

function Home() {
  const { role } = useSession();
  return <Navigate to={pagePath(role, ROLES[role].landing)} replace />;
}

/** Dev screens get the same error boundary and loading state as product screens. */
function DevRoute({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

function RoleRoute() {
  const params = useParams();
  const location = useLocation();
  const { role, setRole } = useSession();
  const roleParam = params.role;
  useEffect(() => {
    if (isRoleKey(roleParam) && roleParam !== role) setRole(roleParam);
  }, [roleParam, role, setRole]);
  if (!isRoleKey(roleParam)) return <NotFound />;
  const page = findPage(roleParam, params.page ?? "");
  if (page === undefined) return <Navigate to={pagePath(roleParam, ROLES[roleParam].landing)} replace />;
  const Screen = PAGES[`${roleParam}/${page.slug}`];
  const body = (
    <ErrorBoundary resetKey={location.pathname}>
      {Screen !== undefined ? (
        <Suspense fallback={<PageSkeleton />}>
          <Screen />
        </Suspense>
      ) : (
        <PagePlaceholder role={roleParam} page={page} />
      )}
    </ErrorBoundary>
  );
  return ROLES[roleParam].device === "phone" ? (
    <PhoneShell role={roleParam} page={page}>
      {body}
    </PhoneShell>
  ) : (
    <Shell role={roleParam} page={page}>
      {body}
    </Shell>
  );
}

export function App() {
  return (
    <SessionProvider>
      <Tooltip.Provider delayDuration={300}>
        <HashRouter>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/dev/gallery" element={<DevRoute><Gallery /></DevRoute>} />
            <Route path="/dev/throw" element={<DevRoute><Throw /></DevRoute>} />
            <Route path="/:role/:page" element={<RoleRoute />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </HashRouter>
      </Tooltip.Provider>
    </SessionProvider>
  );
}
```

- [ ] **Step 9: Write the Playwright test `e2e/errors.spec.ts`**

`e2e/errors.spec.ts`:
```ts
import { expect, test } from "@playwright/test";

test("a screen that throws shows the designed error state, not a blank page", async ({ page }) => {
  await page.goto("/#/dev/throw");
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert.getByText("This page hit a problem")).toBeVisible();
  await expect(alert.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
});
```

- [ ] **Step 10: Verify**

Run: `npx vitest run && npm run typecheck`
Expected: 121 passed; typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test`
Expected: 19 passed (the 18 from 2A plus the error-state test). React logs the deliberate error to the console on `/dev/throw`; that test does not track console errors on purpose.

- [ ] **Step 11: Commit**

```bash
git add vite.config.ts src/lib/errors.ts src/lib/errors.test.ts src/ui/ErrorState.tsx src/ui/ErrorBoundary.tsx src/dev/Throw.tsx src/app/App.tsx e2e/errors.spec.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(app): route error boundary with a designed error state and chunk-reload" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 2: Record-page routes and the registry-key test (carried from 2A, I8)

**Files:**
- Modify: `src/app/pages.ts` (full replacement), `src/app/roles.ts` (add `recordPath`), `src/app/App.tsx` (full replacement)
- Create: `src/app/registry.ts`, `src/app/registry.test.ts`, `src/shell/RecordPlaceholder.tsx`, `e2e/records.spec.ts`

**Interfaces:**
- Consumes: `findPage(role, slug)`, `isRoleKey(v)`, `pagePath(role, slug)`, `TIER_LABEL`, `NavPage`, `RoleKey` from `src/app/roles.ts`; `EmptyState` (`@/ui/EmptyState`); `ErrorBoundary` from Task 1.
- Produces:
  - `RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>>` in `src/app/pages.ts`, keyed `"role/slug"` (the nav page the record is opened from)
  - `registryKeyErrors(keys: string[]): string[]` in `src/app/registry.ts`
  - `recordPath(role: RoleKey, slug: string, id: string): string` in `src/app/roles.ts` (id is URI-encoded)
  - `RecordPlaceholder({ role, page, id })` in `src/shell/RecordPlaceholder.tsx`
  - Route `/:role/:page/:id`, e.g. `#/claims/inbox/DN-PG-2291`, `#/trade/promotions/PRM-2026-0142`

- [ ] **Step 1: Write the failing test `src/app/registry.test.ts`**

`src/app/registry.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { PAGES, RECORD_PAGES } from "./pages";
import { registryKeyErrors } from "./registry";
import { recordPath } from "./roles";

describe("screen registries", () => {
  it("only register screens for real nav pages", () => {
    expect(registryKeyErrors([...Object.keys(PAGES), ...Object.keys(RECORD_PAGES)])).toEqual([]);
  });
  it("catch a mistyped slug, an unknown role and a stray segment", () => {
    expect(registryKeyErrors(["claims/inbox", "claims/inboxx", "nobody/desk", "trade/promotions/extra"])).toEqual(["claims/inboxx", "nobody/desk", "trade/promotions/extra"]);
  });
  it("builds record paths with the id encoded", () => {
    expect(recordPath("claims", "inbox", "DN-PG-2291")).toBe("/claims/inbox/DN-PG-2291");
    expect(recordPath("trade", "promotions", "A/B")).toBe("/trade/promotions/A%2FB");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/app/registry.test.ts`
Expected: FAIL — `Failed to resolve import "./registry"`.

- [ ] **Step 3: Replace `src/app/pages.ts`**

`src/app/pages.ts`:
```ts
import type { ComponentType, LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". Plans 2D–2G add entries, e.g.
 *   "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit"))
 * A missing entry renders the honest placeholder inside the real shell.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox": lazy(() => import("@/screens/claims/ClaimRecord"))   →  #/claims/inbox/DN-PG-2291
 * A missing entry renders the record placeholder.
 */
export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {};
```

- [ ] **Step 4: Create `src/app/registry.ts`**

`src/app/registry.ts`:
```ts
import { findPage, isRoleKey } from "./roles";

/** Registry keys that don't name a real nav page ("role/slug"). Catches typos in PAGES and RECORD_PAGES. */
export function registryKeyErrors(keys: string[]): string[] {
  return keys.filter((key) => {
    const [role, slug, ...rest] = key.split("/");
    return rest.length > 0 || !isRoleKey(role) || findPage(role, slug ?? "") === undefined;
  });
}
```

- [ ] **Step 5: Add `recordPath` to `src/app/roles.ts`**

Insert this function directly above `export function findPage(`:

```ts
/** A record opened from a nav page, e.g. recordPath("claims", "inbox", "DN-PG-2291") → "/claims/inbox/DN-PG-2291". */
export function recordPath(role: RoleKey, slug: string, id: string): string {
  return `/${role}/${slug}/${encodeURIComponent(id)}`;
}
```

Run: `npx vitest run src/app/registry.test.ts`
Expected: 3 passed.

- [ ] **Step 6: Create `src/shell/RecordPlaceholder.tsx`**

`src/shell/RecordPlaceholder.tsx`:
```tsx
import { Link } from "react-router-dom";
import { pagePath, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import { EmptyState } from "@/ui/EmptyState";

/** Honest scaffold for a record screen (Promotion 360, claim record, envelope record) that a later plan builds. */
export function RecordPlaceholder({ role, page, id }: { role: RoleKey; page: NavPage; id: string }) {
  return (
    <div className="p-6">
      <EmptyState
        icon={<page.icon />}
        title={`Record ${id} opens here in a later Phase 2 plan`}
        body={`The record page for ${page.label} is a ${TIER_LABEL[page.tier]}. The route, shell and data behind it are live.`}
        action={
          <Link to={pagePath(role, page.slug)} className="text-primary underline">
            Back to {page.label}
          </Link>
        }
      />
    </div>
  );
}
```

- [ ] **Step 7: Replace `src/app/App.tsx`**

This is the Task 1 file plus: imports `RecordPlaceholder` and `RECORD_PAGES`; `RoleRoute` picks a record screen when `params.id` is present; one `Suspense` wraps whichever screen renders; a second route `/:role/:page/:id`.

`src/app/App.tsx`:
```tsx
import * as Tooltip from "@radix-ui/react-tooltip";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { PhoneShell } from "@/shell/PhoneShell";
import { NotFound } from "@/shell/NotFound";
import { PagePlaceholder } from "@/shell/PagePlaceholder";
import { RecordPlaceholder } from "@/shell/RecordPlaceholder";
import { Shell } from "@/shell/Shell";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { PageSkeleton } from "@/ui/Skeleton";
import { PAGES, RECORD_PAGES } from "./pages";
import { findPage, isRoleKey, pagePath, ROLES } from "./roles";
import { SessionProvider, useSession } from "./session";

const Gallery = lazy(() => import("@/dev/Gallery"));
const Throw = lazy(() => import("@/dev/Throw"));

function Home() {
  const { role } = useSession();
  return <Navigate to={pagePath(role, ROLES[role].landing)} replace />;
}

/** Dev screens get the same error boundary and loading state as product screens. */
function DevRoute({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

function RoleRoute() {
  const params = useParams();
  const location = useLocation();
  const { role, setRole } = useSession();
  const roleParam = params.role;
  useEffect(() => {
    if (isRoleKey(roleParam) && roleParam !== role) setRole(roleParam);
  }, [roleParam, role, setRole]);
  if (!isRoleKey(roleParam)) return <NotFound />;
  const page = findPage(roleParam, params.page ?? "");
  if (page === undefined) return <Navigate to={pagePath(roleParam, ROLES[roleParam].landing)} replace />;
  const key = `${roleParam}/${page.slug}`;
  const recordId = params.id;
  let content: ReactNode;
  if (recordId !== undefined) {
    const RecordScreen = RECORD_PAGES[key];
    content = RecordScreen !== undefined ? <RecordScreen id={recordId} /> : <RecordPlaceholder role={roleParam} page={page} id={recordId} />;
  } else {
    const Screen = PAGES[key];
    content = Screen !== undefined ? <Screen /> : <PagePlaceholder role={roleParam} page={page} />;
  }
  const body = (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageSkeleton />}>{content}</Suspense>
    </ErrorBoundary>
  );
  return ROLES[roleParam].device === "phone" ? (
    <PhoneShell role={roleParam} page={page}>
      {body}
    </PhoneShell>
  ) : (
    <Shell role={roleParam} page={page}>
      {body}
    </Shell>
  );
}

export function App() {
  return (
    <SessionProvider>
      <Tooltip.Provider delayDuration={300}>
        <HashRouter>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/dev/gallery" element={<DevRoute><Gallery /></DevRoute>} />
            <Route path="/dev/throw" element={<DevRoute><Throw /></DevRoute>} />
            <Route path="/:role/:page" element={<RoleRoute />} />
            <Route path="/:role/:page/:id" element={<RoleRoute />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </HashRouter>
      </Tooltip.Provider>
    </SessionProvider>
  );
}
```

- [ ] **Step 8: Write the Playwright test `e2e/records.spec.ts`**

`e2e/records.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("a record URL opens inside its role shell with an honest placeholder", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  await expect(page.getByText("Record DN-PG-2291 opens here in a later Phase 2 plan")).toBeVisible();
  await page.getByRole("link", { name: "Back to Inbox" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox$/);
  expect(errors).toEqual([]);
});
```

- [ ] **Step 9: Verify**

Run: `npx vitest run && npm run typecheck`
Expected: 124 passed; typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test`
Expected: 20 passed.

- [ ] **Step 10: Commit**

```bash
git add src/app/pages.ts src/app/registry.ts src/app/registry.test.ts src/app/roles.ts src/app/App.tsx src/shell/RecordPlaceholder.tsx e2e/records.spec.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(app): record routes /:role/:page/:id with a registry-key guard" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 3: Domain types

**Files:**
- Create: `src/domain/types/common.ts`, `master.ts`, `people.ts`, `money.ts`, `promotion.ts`, `execution.ts`, `claims.ts`, `learning.ts`, `agents.ts`, `world.ts`, `index.ts`, `coverage.test.ts` (all in `src/domain/types/`)

**Interfaces:**
- Consumes: `RoleKey` (`@/app/roles`); `StageKey`, `CheckState`, `AiState` (`@/ui/signature/geometry`).
- Produces (everything is re-exported from `@/domain/types`):
  - common: `Id`, `IsoDateTime`, `Aed`, `AgentKey`, `Actor` (`{ kind: "human"; personId } | { kind: "agent"; agent }`), `RecordKind`, `RecordRef` (`{ kind; id }`), `RoleKey`
  - masters: `Principal`, `Brand`, `Category`, `Sku`, `RetailPartner` (`PartnerFormat`, `ClaimFormat`, `PartnerTier`), `Store` (`StoreTier`), `Mechanic` + `ClaimCalcRule` + `ClaimFormula`, `SeasonalWindow`, `AuthorityRule` + `ApprovalStep`, `Policy`; people: `Person`
  - money: `TradeBudget`, `SupportEnvelope`, `EnvelopeRequest`, `EnvelopeRequestStatus`
  - promotion: `Promotion`, `PromotionLine`, `PromotionStage` (`StageKey | "closed"`), `PromotionStatus`, `ApprovalEntry`, `PROMOTION_STATUSES`, `COMMITTING_STATUSES`
  - execution: `TradeTerms`, `StoreReadiness`, `StoreVisit`, `Evidence`, `EvidenceCheck`, `EvidenceVerdict`, `SellOutWeek`, `ErpInvoice`
  - claims: `Claim`, `ClaimLine`, `MatchResult`, `Dispute`, `DisputeStatus`, `DISPUTE_STATUSES`, `DisputeReason`, `DisputeMessage`, `Settlement`, `CreditNote`, `ClaimPack`, `ClaimPackStatus`, `PaymentConfirmation`
  - learning: `Scorecard`, `NextCycleRecommendation`
  - agents: `AgentMeta`, `AGENTS`, `AGENT_KEYS`, `AgentPolicy`, `UndoKind`, `AgentRun`, `AiOutputKind`, `AiOutput`, `ActivityEntry`, `AiConversation`, `AiSettings`
  - world: `World` (38 collections), `CollectionKey`, `COLLECTION_KEYS`, `RECORD_KIND_COLLECTION`; index: `ENTITY_TYPES` (IR entity name → type)

- [ ] **Step 1: Write the failing test `src/domain/types/coverage.test.ts`**

It reads the domain IR from the project root and checks every entity name is covered.

`src/domain/types/coverage.test.ts`:
```ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AGENT_KEYS, AGENTS, COLLECTION_KEYS, ENTITY_TYPES, RECORD_KIND_COLLECTION, type World } from "./index";

const specPath = fileURLToPath(new URL("../../../../runs/promotion-governance/app-spec.json", import.meta.url));
const spec = JSON.parse(readFileSync(specPath, "utf8")) as { domain: { entities: Array<{ name: string }> } };

describe("domain types", () => {
  it("cover every entity in the domain IR by name", () => {
    const missing = spec.domain.entities.map((e) => e.name).filter((n) => ENTITY_TYPES[n] === undefined);
    expect(missing).toEqual([]);
  });
  it("list every World collection exactly once", () => {
    const sample: Record<keyof World, true> = Object.fromEntries(COLLECTION_KEYS.map((k) => [k, true])) as Record<keyof World, true>;
    expect(new Set(COLLECTION_KEYS).size).toBe(COLLECTION_KEYS.length);
    expect(Object.keys(sample)).toHaveLength(38);
  });
  it("map every record kind to a real collection", () => {
    for (const c of Object.values(RECORD_KIND_COLLECTION)) expect(COLLECTION_KEYS).toContain(c);
  });
  it("name all eight agents", () => {
    expect(AGENT_KEYS).toHaveLength(8);
    expect(AGENTS.straight_through_settler.tag).toBe("Rules");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/domain`
Expected: FAIL — `Failed to resolve import "./index"`.

- [ ] **Step 3: Create `src/domain/types/common.ts`**

`src/domain/types/common.ts`:
```ts
// Shared vocabulary for the whole domain model. Plain data only: no functions, no I/O.
import type { RoleKey } from "@/app/roles";

/** A record id. Where the business has a human number (BR5), the id IS that number, e.g. "PRM-2026-0142". */
export type Id = string;

/**
 * An instant in canonical Dubai form "YYYY-MM-DDTHH:mm:ss+04:00" (lib/time.ts `toDubaiIso`).
 * Window and period ends are the last day, inclusive, stored as 00:00 of that day.
 */
export type IsoDateTime = string;

/** Money is always AED as a plain number; formatting lives in lib/format.ts. */
export type Aed = number;

export type AgentKey =
  | "claim_intake"
  | "exception_worker"
  | "straight_through_settler"
  | "principal_reporter"
  | "next_cycle_planner"
  | "budget_guardian"
  | "evidence_chaser"
  | "deadline_shepherd";

/** Who did something. Agents are visible actors, not roles (D6). */
export type Actor = { kind: "human"; personId: Id } | { kind: "agent"; agent: AgentKey };

export type RecordKind =
  | "promotion"
  | "promotionLine"
  | "envelope"
  | "envelopeRequest"
  | "tradeTerms"
  | "storeReadiness"
  | "storeVisit"
  | "evidence"
  | "claim"
  | "claimLine"
  | "dispute"
  | "settlement"
  | "creditNote"
  | "claimPack"
  | "scorecard"
  | "recommendation"
  | "agentRun"
  | "agentPolicy"
  | "aiOutput";

export interface RecordRef {
  kind: RecordKind;
  id: Id;
}

export type { RoleKey };
```

- [ ] **Step 4: Create `src/domain/types/master.ts` and `people.ts`**

`src/domain/types/master.ts`:
```ts
import type { Aed, Id, IsoDateTime } from "./common";

export interface Principal {
  id: Id;
  name: string;
  market: string;
  /** Person id of the principal's trade contact. */
  contactId: Id;
  reportingExpectation: string;
}

export interface Brand {
  id: Id;
  name: string;
  principalId: Id;
  categoryId: Id;
}

export interface Category {
  id: Id;
  name: string;
  parentId: Id | null;
}

export interface Sku {
  id: Id;
  code: string;
  /** Fictional 13-digit barcode. */
  barcode: string;
  name: string;
  brandId: Id;
  categoryId: Id;
  uom: "case";
  unitsPerCase: number;
  /** AED per case. */
  listPrice: Aed;
  /** AED per case: the free-goods claim basis. */
  unitCost: Aed;
}

export type PartnerFormat = "hypermarket" | "supermarket" | "cash_and_carry";
export type ClaimFormat = "pdf_deduction_note" | "excel_claim" | "scanned_image";
export type PartnerTier = "strategic" | "key" | "standard";

export interface RetailPartner {
  id: Id;
  name: string;
  group: string;
  format: PartnerFormat;
  claimFormat: ClaimFormat;
  tier: PartnerTier;
  contactId: Id;
}

export type StoreTier = "A" | "B" | "C";

export interface Store {
  id: Id;
  partnerId: Id;
  name: string;
  city: string;
  lat: number;
  lng: number;
  channel: PartnerFormat;
  tier: StoreTier;
}

/** How a mechanic's claim is calculated (BR13). The maths itself lives in the 2C claim-calc engine. */
export type ClaimFormula =
  | "units_x_unit_rate"
  | "free_units_x_unit_cost"
  | "units_above_threshold_x_rate"
  | "fee_x_store_weeks"
  | "fee_x_sku_stores"
  | "fixed_fee"
  | "sessions_x_cost"
  | "spend_x_coop_rate";

export interface ClaimCalcRule {
  formula: ClaimFormula;
  description: string;
  /** What a line's quantity counts, e.g. "cases" or "store-weeks". */
  qtyUnit: string;
  /** Allowed claimed-vs-calculated variance as a fraction, e.g. 0.02. */
  tolerancePct: number;
  /** The proof the evidence gate expects for this mechanic. */
  evidence: "photo" | "sell_out" | "erp_invoice" | "document";
}

export interface Mechanic {
  id: Id;
  name: string;
  shortName: string;
  claimRule: ClaimCalcRule;
}

export interface SeasonalWindow {
  id: Id;
  name: string;
  kind: "religious" | "national" | "retail" | "school" | "season";
  start: IsoDateTime;
  end: IsoDateTime;
  /** True when the dates are an estimate (the lunar calendar is confirmed by the calendar integration later). */
  approximate: boolean;
}

export type ApprovalStep = "funds" | "authority";

/** One row of the authority matrix (BR3): amount × mechanic × account tier → steps and approver level. */
export interface AuthorityRule {
  id: Id;
  minAmount: Aed;
  /** Inclusive; null = no upper bound. */
  maxAmount: Aed | null;
  /** Empty = any mechanic. */
  mechanicIds: Id[];
  /** Empty = any tier. */
  partnerTiers: PartnerTier[];
  steps: ApprovalStep[];
  /** 0 = no authority step; 1 = Head of Sales; 2 = General Manager. */
  approverLevel: 0 | 1 | 2;
  label: string;
}

/** Tolerances and guard rails (BR6, BR9, BR10, BR12, BR13). One record. */
export interface Policy {
  id: Id;
  claimTolerancePct: number;
  evidenceCoverageThreshold: number;
  straightThroughConfidence: number;
  straightThroughValueLimit: Aed;
  intakeConfidenceMin: number;
  disputeSlaDays: number;
  envelopeWarnPct: number;
  envelopeHoldPct: number;
  geofenceRadiusM: number;
  readinessReminderHours: number;
  evidenceChaseDaysBefore: number;
}
```

`src/domain/types/people.ts`:
```ts
import type { Id, RoleKey } from "./common";

export interface Person {
  id: Id;
  name: string;
  role: RoleKey;
  title: string;
  orgKind: "distributor" | "principal" | "retail";
  /** Principal or retail partner id for external people; null for the distributor. */
  orgId: Id | null;
  /** Authority level for Approvers (1 Head of Sales, 2 General Manager). */
  approverLevel: 0 | 1 | 2;
}
```

- [ ] **Step 5: Create `src/domain/types/money.ts` and `promotion.ts`**

`src/domain/types/money.ts`:
```ts
import type { Aed, Id, IsoDateTime } from "./common";

export interface TradeBudget {
  id: Id;
  principalId: Id;
  fiscalYear: string;
  amount: Aed;
}

/**
 * The principal-approved cap (BR1). Committed, claimed, settled and available are NOT stored:
 * the 2C envelope engine derives them from promotions, claim lines and settlements (BR2).
 */
export interface SupportEnvelope {
  id: Id;
  name: string;
  principalId: Id;
  brandIds: Id[];
  categoryIds: Id[];
  tradeBudgetId: Id;
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  /** Principal support as a share of sell-in, e.g. 0.06. */
  supportRatePct: number;
  cap: Aed;
  status: "requested" | "approved" | "closed";
  approvedById: Id | null;
  approvedAt: IsoDateTime | null;
  reportingCadence: "per_promotion" | "monthly";
}

export type EnvelopeRequestStatus = "draft" | "pending" | "approved" | "rejected";

export interface EnvelopeRequest {
  id: Id;
  kind: "new" | "top_up";
  principalId: Id;
  /** The envelope created (kind "new", once approved) or topped up. */
  envelopeId: Id | null;
  name: string;
  amount: Aed;
  brandIds: Id[];
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  objective: string;
  status: EnvelopeRequestStatus;
  requestedById: Id;
  submittedAt: IsoDateTime | null;
  decidedById: Id | null;
  decidedAt: IsoDateTime | null;
  note: string | null;
}
```

`src/domain/types/promotion.ts`:
```ts
import type { StageKey } from "@/ui/signature/geometry";
import type { Aed, Id, IsoDateTime } from "./common";

/** The 10 lifecycle stages (LifecycleStrip) plus "closed" after the review. */
export type PromotionStage = StageKey | "closed";

export type PromotionStatus = "draft" | "pending_funds" | "pending_authority" | "sent_back" | "approved" | "rejected" | "withdrawn" | "closed";

export const PROMOTION_STATUSES: readonly PromotionStatus[] = ["draft", "pending_funds", "pending_authority", "sent_back", "approved", "rejected", "withdrawn", "closed"];

/** BR2: committed = approved + pending. Closed promotions keep consuming their envelope. */
export const COMMITTING_STATUSES: readonly PromotionStatus[] = ["pending_funds", "pending_authority", "approved", "closed"];

export interface ApprovalEntry {
  step: "funds" | "authority";
  decision: "approved" | "approved_with_note" | "sent_back" | "rejected";
  byId: Id;
  at: IsoDateTime;
  note: string | null;
}

export interface Promotion {
  id: Id;
  name: string;
  principalId: Id;
  brandId: Id;
  partnerId: Id;
  envelopeId: Id;
  ownerId: Id;
  seasonalWindowId: Id | null;
  start: IsoDateTime;
  end: IsoDateTime;
  stage: PromotionStage;
  status: PromotionStatus;
  origin: "manual" | "agent";
  /** Set when the Next-Cycle Planner drafted it. */
  sourceRecommendationId: Id | null;
  objective: string;
  successMetric: string;
  /** The retail partner's side of the three-party agreement, e.g. slots committed. */
  partnerCommitment: string | null;
  proposalAgreedAt: IsoDateTime | null;
  /** Stores in scope (the builder's scope step). */
  storeIds: Id[];
  /** Distinct mechanics across the lines (kept equal to the lines by the seed and services). */
  mechanicIds: Id[];
  /** Sum of line plannedSpend (kept equal by the seed and services). */
  plannedSpend: Aed;
  /** The amount first submitted to the funds step; null until submitted. */
  requestedSpend: Aed | null;
  submittedAt: IsoDateTime | null;
  approvals: ApprovalEntry[];
  revision: number;
  createdAt: IsoDateTime;
}

export interface PromotionLine {
  id: Id;
  promotionId: Id;
  mechanicId: Id;
  /** Null for store-level lines such as display support. */
  skuId: Id | null;
  /** Null for partner-wide lines. */
  storeId: Id | null;
  /** In the mechanic's qtyUnit (cases, store-weeks, sessions…). */
  plannedQty: number;
  /** AED per qty unit. */
  unitRate: Aed;
  /** Always plannedQty × unitRate. */
  plannedSpend: Aed;
  /** Sell-out target in cases for store lines; null = not set (the bounce predictor flags it). */
  targetQty: number | null;
  note: string | null;
}
```

- [ ] **Step 6: Create `src/domain/types/execution.ts`**

`src/domain/types/execution.ts`:
```ts
import type { CheckState } from "@/ui/signature/geometry";
import type { Aed, Id, IsoDateTime } from "./common";

export interface TradeTerms {
  id: Id;
  promotionId: Id;
  partnerId: Id;
  language: "en" | "en+ar";
  status: "draft" | "sent" | "accepted" | "declined";
  generatedAt: IsoDateTime;
  sentAt: IsoDateTime | null;
  acceptedAt: IsoDateTime | null;
  acceptedById: Id | null;
  slotsCommitted: string | null;
  /** Simulated ERP order reference, set on acceptance. */
  erpOrderRef: string | null;
}

/** Stock readiness per promotion × store (BR12). Shortfall and variance are derived, not stored. */
export interface StoreReadiness {
  id: Id;
  promotionId: Id;
  storeId: Id;
  plannedQty: number;
  erpStockQty: number;
  checkedAt: IsoDateTime;
  confirmBy: IsoDateTime;
  confirmedQty: number | null;
  confirmedAt: IsoDateTime | null;
  receivedQty: number | null;
  receivedAt: IsoDateTime | null;
  redispatchRequested: boolean;
}

export interface StoreVisit {
  id: Id;
  promotionId: Id;
  storeId: Id;
  merchandiserId: Id;
  scheduledFor: IsoDateTime;
  status: "scheduled" | "completed" | "missed";
  visitedAt: IsoDateTime | null;
  checklist: Array<{ label: string; done: boolean }>;
  note: string | null;
}

export type EvidenceCheck = "display" | "skus" | "price";

export interface EvidenceVerdict {
  check: EvidenceCheck;
  state: CheckState;
  /** Shown on the chip, e.g. "SKUs 4/5". */
  label: string;
}

export interface Evidence {
  id: Id;
  visitId: Id | null;
  promotionId: Id;
  storeId: Id;
  capturedAt: IsoDateTime;
  capturedBy: { kind: "field" | "retailer"; personId: Id };
  lat: number;
  lng: number;
  /** Result of the rules geofence check at capture (kept consistent with lat/lng by a seed test). */
  geofence: "inside" | "outside" | "unknown";
  /** Seeded evidence is a clearly illustrative ShelfIllustration, never a real photo. */
  photo: { kind: "illustration"; seed: string; display: boolean; priceTag: "promo" | "old" | "none"; brandHue: number };
  verdicts: EvidenceVerdict[];
  source: "ai" | "rules" | "pending";
  /** Model-reported confidence of the photo check; null until checked. */
  aiConfidence: number | null;
  override: { byId: Id; check: EvidenceCheck; state: CheckState; note: string; at: IsoDateTime } | null;
}

/** Weekly sell-out (units in cases) per SKU × retail partner. A week counts toward a window when its weekStart falls inside it. */
export interface SellOutWeek {
  id: Id;
  skuId: Id;
  partnerId: Id;
  /** Monday 00:00 Dubai. */
  weekStart: IsoDateTime;
  units: number;
}

/** Simulated ERP sell-in invoice (distributor → retail partner). */
export interface ErpInvoice {
  id: Id;
  partnerId: Id;
  principalId: Id;
  invoiceDate: IsoDateTime;
  lines: Array<{ skuId: Id; qty: number; unitPrice: Aed }>;
}
```

- [ ] **Step 7: Create `src/domain/types/claims.ts`**

`src/domain/types/claims.ts`:
```ts
import type { Actor, Aed, Id, IsoDateTime } from "./common";
import type { ClaimFormat } from "./master";

/** A downstream deduction or claim from a retail partner, in its own format. The id is its document number, e.g. "DN-PG-2291". */
export interface Claim {
  id: Id;
  partnerId: Id;
  principalId: Id;
  promotionId: Id | null;
  format: ClaimFormat;
  language: "en" | "ar" | "en+ar";
  channel: "partner_upload" | "email_inbox" | "whatsapp_inbox";
  sourceDocumentName: string;
  receivedAt: IsoDateTime;
  /** The total printed on the document. */
  documentTotal: Aed;
  /** Extraction confidence reported by the reader (AI or Kissflow native); null for manual entry. */
  intakeConfidence: number | null;
  intakeSource: "ai" | "kissflow_native" | "manual";
  status: "open" | "closed" | "void";
}

/**
 * One normalised claim line. Decisions are stored as amounts (BR8): the still-undecided amount is
 * claimedAmount − accepted − disputed − recovered − writtenOff, and "settled" comes from settlement allocations.
 */
export interface ClaimLine {
  id: Id;
  claimId: Id;
  lineNo: number;
  promotionId: Id | null;
  /** Plan lines this line claims against (a display line covers one line per store). */
  promotionLineIds: Id[];
  mechanicId: Id;
  skuId: Id | null;
  storeIds: Id[];
  description: string;
  /** The retailer's own line reference, used by duplicate detection. */
  retailerRef: string;
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  claimedQty: number;
  claimedAmount: Aed;
  acceptedAmount: Aed;
  /** Currently in an open dispute. */
  disputedAmount: Aed;
  /** Disputed, then conceded by the retailer: money kept by the distributor. */
  recoveredAmount: Aed;
  writtenOffAmount: Aed;
}

/** What a line was matched against (inputs only). Confidence and check states are computed by the 2C engine. */
export interface MatchResult {
  id: Id;
  claimLineId: Id;
  matchedAt: IsoDateTime;
  promotionLineIds: Id[];
  erpInvoiceIds: Id[];
  evidenceIds: Id[];
  /** Set by the Exception Queue Worker's duplicate rule. */
  duplicateOfLineId: Id | null;
  /** The agent's stored decision on this line. */
  agentDecision: "straight_through" | "escalated" | null;
  agentRunId: Id | null;
  /** AiOutput with the plain-language explanation, when one exists. */
  explanationId: Id | null;
}

export type DisputeStatus = "raised" | "with_retailer" | "responded" | "resolved" | "written_off";
export const DISPUTE_STATUSES: readonly DisputeStatus[] = ["raised", "with_retailer", "responded", "resolved", "written_off"];
export type DisputeReason = "missing_evidence" | "duplicate" | "over_claim" | "price_mismatch" | "not_in_plan";

export interface DisputeMessage {
  at: IsoDateTime;
  actor: Actor;
  body: string;
  evidenceId: Id | null;
}

export interface Dispute {
  id: Id;
  /** Exactly one of claimLineId / claimPackId is set. */
  claimId: Id | null;
  claimLineId: Id | null;
  claimPackId: Id | null;
  partnerId: Id | null;
  principalId: Id | null;
  amount: Aed;
  storeIds: Id[];
  reason: DisputeReason;
  status: DisputeStatus;
  raisedBy: Actor;
  raisedAt: IsoDateTime;
  slaDueAt: IsoDateTime;
  /** AiOutput holding the dispute letter. */
  letterId: Id | null;
  thread: DisputeMessage[];
  outcome: { recovered: Aed; accepted: Aed; writtenOff: Aed } | null;
  resolvedAt: IsoDateTime | null;
}

export interface Settlement {
  id: Id;
  claimId: Id;
  allocations: Array<{ lineId: Id; amount: Aed }>;
  amount: Aed;
  approvedBy: Actor;
  approvedAt: IsoDateTime;
  status: "approved" | "posted" | "reversed";
  /** Simulated ERP posting. */
  erpPosting: "queued" | "posted";
  creditNoteId: Id;
}

export interface CreditNote {
  id: Id;
  settlementId: Id;
  partnerId: Id;
  amount: Aed;
  issuedAt: IsoDateTime;
  language: "en+ar";
  /** Structured, e-invoice style document (never submitted to a real e-invoice system). */
  format: "e_invoice_style";
  status: "issued" | "void";
}

export type ClaimPackStatus = "draft" | "submitted" | "confirmed" | "disputed" | "paid" | "withdrawn";

/** The upstream, evidence-backed claim to a principal. */
export interface ClaimPack {
  id: Id;
  principalId: Id;
  promotionIds: Id[];
  cadence: "per_promotion" | "monthly";
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  /** Fixed at submission; null while a draft (the 2C engine computes the live figure). */
  amount: Aed | null;
  status: ClaimPackStatus;
  draftedBy: Actor;
  draftedAt: IsoDateTime;
  submittedAt: IsoDateTime | null;
  confirmedAt: IsoDateTime | null;
  confirmedById: Id | null;
  statementNo: string | null;
  narrativeId: Id | null;
}

export interface PaymentConfirmation {
  id: Id;
  claimPackId: Id;
  amount: Aed;
  reference: string;
  paidAt: IsoDateTime;
  proofDocumentName: string;
  recordedById: Id;
}
```

- [ ] **Step 8: Create `src/domain/types/learning.ts` and `agents.ts`**

`src/domain/types/learning.ts`:
```ts
import type { Aed, Id, IsoDateTime } from "./common";

/**
 * The review record. Baseline, uplift, cannibalisation, dip and ROI are computed by the 2C engines
 * from sell-out and claims; only the review's status and its AI verdict are stored.
 */
export interface Scorecard {
  id: Id;
  promotionId: Id;
  status: "draft" | "final";
  createdAt: IsoDateTime;
  finalisedAt: IsoDateTime | null;
  finalisedById: Id | null;
  verdictId: Id | null;
}

/** The Next-Cycle Planner's stored decision. */
export interface NextCycleRecommendation {
  id: Id;
  scorecardId: Id;
  sourcePromotionId: Id;
  createdPromotionId: Id | null;
  createdAt: IsoDateTime;
  agentRunId: Id;
  proposedMix: Array<{ mechanicId: Id; plannedSpend: Aed; reason: string }>;
  rationaleId: Id | null;
}
```

`src/domain/types/agents.ts`:
```ts
import type { AiState } from "@/ui/signature/geometry";
import type { Actor, AgentKey, Id, IsoDateTime, RecordRef, RoleKey } from "./common";

export type { AgentKey };

export interface AgentMeta {
  key: AgentKey;
  name: string;
  tag: "AI + rules" | "Rules + AI explanation" | "Rules";
  escalatesTo: RoleKey;
}

/** The eight agents (AI-CATALOGUE §2). */
export const AGENTS: Record<AgentKey, AgentMeta> = {
  claim_intake: { key: "claim_intake", name: "Claim Intake", tag: "AI + rules", escalatesTo: "claims" },
  exception_worker: { key: "exception_worker", name: "Exception Queue Worker", tag: "Rules + AI explanation", escalatesTo: "claims" },
  straight_through_settler: { key: "straight_through_settler", name: "Straight-Through Settler", tag: "Rules", escalatesTo: "claims" },
  principal_reporter: { key: "principal_reporter", name: "Principal Reporter", tag: "AI + rules", escalatesTo: "claims" },
  next_cycle_planner: { key: "next_cycle_planner", name: "Next-Cycle Planner", tag: "AI + rules", escalatesTo: "trade" },
  budget_guardian: { key: "budget_guardian", name: "Budget Guardian", tag: "Rules + AI explanation", escalatesTo: "finance" },
  evidence_chaser: { key: "evidence_chaser", name: "Evidence Chaser", tag: "Rules", escalatesTo: "trade" },
  deadline_shepherd: { key: "deadline_shepherd", name: "Deadline Shepherd", tag: "Rules", escalatesTo: "trade" }
};
export const AGENT_KEYS = Object.keys(AGENTS) as AgentKey[];

export interface AgentPolicy {
  id: Id;
  agent: AgentKey;
  enabled: boolean;
  /** Thresholds and value limits, editable in the Agent console. */
  values: Record<string, number>;
}

export type UndoKind = "void_claim" | "reopen_line" | "reverse_settlement" | "discard_draft" | "release_hold" | "reopen_window";

/** One agent action: the Agent Run log record (AI-CATALOGUE §2). Append-only; undo sets undoneAt. */
export interface AgentRun {
  id: Id;
  agent: AgentKey;
  trigger: { kind: "event" | "clock" | "manual"; event: string };
  inputs: Record<string, string | number | boolean | null>;
  actions: string[];
  recordsTouched: RecordRef[];
  policyApplied: Record<string, number | boolean>;
  /** Computed by code when the run was made (a stored decision, not re-derived). */
  confidence: number | null;
  outcome: "done" | "escalated" | "skipped";
  escalatedTo: RoleKey | null;
  undo: { kind: UndoKind; target: RecordRef } | null;
  undoneAt: IsoDateTime | null;
  model: string | null;
  tokens: number | null;
  idempotencyKey: string;
  at: IsoDateTime;
  note: string;
}

export type AiOutputKind =
  | "claim_extraction_note"
  | "match_explanation"
  | "dispute_letter"
  | "approval_brief"
  | "funds_risk_note"
  | "forecast_narrative"
  | "review_verdict"
  | "next_cycle_rationale"
  | "claim_pack_narrative"
  | "photo_check_note"
  | "terms_text"
  | "reallocation_note";

/** AI text stored on its record (spec §3: the demo never depends on a live call). Numbers inside are inserted by code. */
export interface AiOutput {
  id: Id;
  kind: AiOutputKind;
  recordRef: RecordRef;
  /** The AiCard tags (AI-CATALOGUE §0): "AI + rules" when code decided and the model explains. */
  tag: "AI" | "AI + rules";
  state: AiState;
  model: string;
  basis: string;
  generatedAt: IsoDateTime;
  text: string;
  textAr: string | null;
}

/** Append-only activity log (BR14). */
export interface ActivityEntry {
  id: Id;
  at: IsoDateTime;
  actor: Actor;
  /** Dotted verb, e.g. "promotion.submitted". */
  action: string;
  recordRef: RecordRef;
  summary: string;
  note: string | null;
}

export interface AiConversation {
  id: Id;
  personId: Id;
  startedAt: IsoDateTime;
  turns: Array<{ at: IsoDateTime; from: "user" | "ai"; text: string }>;
}

export interface AiSettings {
  id: Id;
  model: string;
  liveModel: string;
  /** Whether a key is configured; the key itself never enters the UI. */
  keyStatus: "configured" | "not_configured";
  dailyCallCap: number;
  features: Record<string, boolean>;
}
```

- [ ] **Step 9: Create `src/domain/types/world.ts` and `index.ts`**

`src/domain/types/world.ts`:
```ts
import type { AgentPolicy, AgentRun, AiConversation, AiOutput, AiSettings, ActivityEntry } from "./agents";
import type { Claim, ClaimLine, ClaimPack, CreditNote, Dispute, MatchResult, PaymentConfirmation, Settlement } from "./claims";
import type { RecordKind } from "./common";
import type { ErpInvoice, Evidence, SellOutWeek, StoreReadiness, StoreVisit, TradeTerms } from "./execution";
import type { NextCycleRecommendation, Scorecard } from "./learning";
import type { AuthorityRule, Brand, Category, Mechanic, Policy, Principal, RetailPartner, SeasonalWindow, Sku, Store } from "./master";
import type { EnvelopeRequest, SupportEnvelope, TradeBudget } from "./money";
import type { Person } from "./people";
import type { Promotion, PromotionLine } from "./promotion";

/** The whole data world: every collection the services expose. The seed builds one; the demo store holds one. */
export interface World {
  principals: Principal[];
  brands: Brand[];
  categories: Category[];
  skus: Sku[];
  retailPartners: RetailPartner[];
  stores: Store[];
  mechanics: Mechanic[];
  seasonalWindows: SeasonalWindow[];
  authorityRules: AuthorityRule[];
  policies: Policy[];
  agentPolicies: AgentPolicy[];
  people: Person[];
  tradeBudgets: TradeBudget[];
  supportEnvelopes: SupportEnvelope[];
  envelopeRequests: EnvelopeRequest[];
  promotions: Promotion[];
  promotionLines: PromotionLine[];
  tradeTerms: TradeTerms[];
  storeReadiness: StoreReadiness[];
  storeVisits: StoreVisit[];
  evidence: Evidence[];
  sellOut: SellOutWeek[];
  erpInvoices: ErpInvoice[];
  claims: Claim[];
  claimLines: ClaimLine[];
  matchResults: MatchResult[];
  disputes: Dispute[];
  settlements: Settlement[];
  creditNotes: CreditNote[];
  claimPacks: ClaimPack[];
  paymentConfirmations: PaymentConfirmation[];
  scorecards: Scorecard[];
  nextCycleRecommendations: NextCycleRecommendation[];
  agentRuns: AgentRun[];
  aiOutputs: AiOutput[];
  activity: ActivityEntry[];
  aiConversations: AiConversation[];
  aiSettings: AiSettings[];
}

export type CollectionKey = keyof World;

export const COLLECTION_KEYS: readonly CollectionKey[] = [
  "principals", "brands", "categories", "skus", "retailPartners", "stores", "mechanics", "seasonalWindows", "authorityRules", "policies",
  "agentPolicies", "people", "tradeBudgets", "supportEnvelopes", "envelopeRequests", "promotions", "promotionLines", "tradeTerms",
  "storeReadiness", "storeVisits", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "matchResults", "disputes", "settlements",
  "creditNotes", "claimPacks", "paymentConfirmations", "scorecards", "nextCycleRecommendations", "agentRuns", "aiOutputs", "activity",
  "aiConversations", "aiSettings"
];

/** Which collection a RecordRef points into. */
export const RECORD_KIND_COLLECTION: Record<RecordKind, CollectionKey> = {
  promotion: "promotions",
  promotionLine: "promotionLines",
  envelope: "supportEnvelopes",
  envelopeRequest: "envelopeRequests",
  tradeTerms: "tradeTerms",
  storeReadiness: "storeReadiness",
  storeVisit: "storeVisits",
  evidence: "evidence",
  claim: "claims",
  claimLine: "claimLines",
  dispute: "disputes",
  settlement: "settlements",
  creditNote: "creditNotes",
  claimPack: "claimPacks",
  scorecard: "scorecards",
  recommendation: "nextCycleRecommendations",
  agentRun: "agentRuns",
  agentPolicy: "agentPolicies",
  aiOutput: "aiOutputs"
};
```

`src/domain/types/index.ts`:
```ts
export * from "./common";
export * from "./master";
export * from "./people";
export * from "./money";
export * from "./promotion";
export * from "./execution";
export * from "./claims";
export * from "./learning";
export * from "./agents";
export * from "./world";

/**
 * Every entity in the domain IR (runs/promotion-governance/app-spec.json#domain.entities) → where it lives here.
 * "derived:" entries are computed by the 2C engines and deliberately not stored.
 */
export const ENTITY_TYPES: Record<string, string> = {
  Principal: "Principal",
  Brand: "Brand",
  Category: "Category",
  SKU: "Sku",
  "Retail Partner": "RetailPartner",
  Store: "Store",
  Mechanic: "Mechanic",
  "Seasonal Window": "SeasonalWindow",
  "Authority Matrix": "AuthorityRule",
  "Tolerances & Policies": "Policy + AgentPolicy",
  "Trade Budget": "TradeBudget",
  "Support Envelope": "SupportEnvelope",
  "Commitment (derived)": "derived: envelope engine (2C) from Promotion + COMMITTING_STATUSES",
  Promotion: "Promotion",
  "Promotion Line": "PromotionLine",
  "Trade Terms": "TradeTerms",
  "Store Readiness": "StoreReadiness",
  "Store Execution (Visit)": "StoreVisit",
  Evidence: "Evidence",
  "Deduction / Claim (downstream)": "Claim",
  "Claim Line": "ClaimLine",
  "Match Result": "MatchResult",
  Dispute: "Dispute",
  Settlement: "Settlement + CreditNote",
  "Claim Pack (upstream)": "ClaimPack",
  "Payment Confirmation": "PaymentConfirmation",
  "Performance Actuals": "SellOutWeek + ErpInvoice",
  "Effectiveness Scorecard": "Scorecard",
  "Next-Cycle Recommendation": "NextCycleRecommendation",
  "Agent Run": "AgentRun",
  "AI Conversation": "AiConversation",
  "AI Settings": "AiSettings"
};
```

- [ ] **Step 10: Verify**

Run: `npx vitest run src/domain && npx vitest run && npm run typecheck`
Expected: 4 passed in `src/domain`; 128 passed in total; typecheck clean.

- [ ] **Step 11: Commit**

```bash
git add src/domain
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(domain): typed domain model covering every IR entity" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 4: Time helpers and seed masters (catalogue, partners, people)

**Files:**
- Create: `src/lib/time.ts`, `src/lib/time.test.ts`, `src/seed/constants.ts`, `src/seed/masters.ts`, `src/seed/partners.ts`, `src/seed/people.ts`, `src/seed/masters.test.ts`

**Interfaces:**
- Consumes: types from Task 3; `ROLES`, `ROLE_ORDER` (`@/app/roles`).
- Produces:
  - `src/lib/time.ts`: `DAY_MS = 86_400_000`, `CANONICAL_ISO: RegExp`, `toDubaiIso(ms: number): string`, `shiftIso(iso: string, ms: number): string`, `addDays(iso: string, days: number): string`, `dubaiDayIndex(ms: number): number`
  - `src/seed/constants.ts`: `DEMO_DESIGN_NOW = "2026-09-24T09:00:00+04:00"`, `SEED = 20260924`, `SEED_VERSION = 1`, `at(date: string, time = "00:00"): string`
  - `src/seed/masters.ts`: `categories` (9), `principals` (3), `brands` (6), `skus` (24), `mechanics` (8, ids `mech-price-off`, `mech-foc`, `mech-qps`, `mech-display`, `mech-listing`, `mech-flyer`, `mech-sampling`, `mech-loyalty`), `seasonalWindows` (14), `authorityRules` (5), `policies` (1, id `policy-default`), `agentPolicies` (8), `aiSettings` (1)
  - `src/seed/partners.ts`: `retailPartners` (`rp-palmgate`, `rp-dunefresh`, `rp-souqline`), `stores` (14 + 9 + 5; ids `st-pg-<slug>`, `st-df-<slug>`, `st-sq-<slug>`), `storeIdsOf(partnerId): string[]`
  - `src/seed/people.ts`: `people` (18; ids `ps-hessa`, `ps-mariam`, `ps-sara`, `ps-rania`, `ps-omar`, `ps-arjun`, `ps-tariq` (level 2), `ps-nadia` (level 1), `ps-joel`, `ps-priya`, `ps-imran`, `ps-daniel`, `ps-claire`, `ps-lina`, `ps-faisal`, `ps-ahmed`, `ps-vikram`, `ps-leena`)

- [ ] **Step 1: Write the failing tests `src/lib/time.test.ts` and `src/seed/masters.test.ts`**

`src/lib/time.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { addDays, CANONICAL_ISO, dubaiDayIndex, shiftIso, toDubaiIso } from "./time";

describe("time", () => {
  it("formats an instant in canonical Dubai form", () => {
    expect(toDubaiIso(Date.parse("2026-09-24T05:00:00Z"))).toBe("2026-09-24T09:00:00+04:00");
    expect(CANONICAL_ISO.test("2026-09-24T09:00:00+04:00")).toBe(true);
    expect(CANONICAL_ISO.test("2026-09-24")).toBe(false);
  });
  it("shifts without changing a canonical string when the offset is zero", () => {
    expect(shiftIso("2026-07-01T00:00:00+04:00", 0)).toBe("2026-07-01T00:00:00+04:00");
    expect(shiftIso("2026-07-01T00:00:00+04:00", 3_600_000)).toBe("2026-07-01T01:00:00+04:00");
  });
  it("adds whole days across a month end", () => {
    expect(addDays("2026-08-31T00:00:00+04:00", 1)).toBe("2026-09-01T00:00:00+04:00");
    expect(addDays("2026-09-14T00:00:00+04:00", -357)).toBe("2025-09-22T00:00:00+04:00");
  });
  it("counts Dubai calendar days, not UTC days", () => {
    const d = dubaiDayIndex(Date.parse("2026-09-24T00:00:00+04:00"));
    expect(dubaiDayIndex(Date.parse("2026-09-24T23:59:59+04:00"))).toBe(d);
    expect(dubaiDayIndex(Date.parse("2026-09-25T00:00:00+04:00"))).toBe(d + 1);
  });
});
```

`src/seed/masters.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { ROLE_ORDER, ROLES } from "@/app/roles";
import { agentPolicies, authorityRules, brands, mechanics, principals, seasonalWindows, skus } from "./masters";
import { retailPartners, stores } from "./partners";
import { people } from "./people";


describe("seed masters", () => {
  it("has 3 principals with 2 brands each and 24 SKUs, 8 per principal", () => {
    expect(principals.map((p) => p.name)).toEqual(["Halden Beverages", "Orchardline Snacks", "Verdalia Personal Care"]);
    expect(brands).toHaveLength(6);
    expect(skus).toHaveLength(24);
    for (const p of principals) {
      const ids = new Set(brands.filter((b) => b.principalId === p.id).map((b) => b.id));
      expect(ids.size).toBe(2);
      expect(skus.filter((s) => ids.has(s.brandId))).toHaveLength(8);
    }
    expect(new Set(skus.map((s) => s.barcode)).size).toBe(24);
    for (const s of skus) expect(s.barcode).toMatch(/^\d{13}$/);
  });
  it("has 8 mechanics, each with a claim-calc rule", () => {
    expect(mechanics).toHaveLength(8);
    for (const m of mechanics) {
      expect(m.claimRule.description.length).toBeGreaterThan(10);
      expect(m.claimRule.tolerancePct).toBeGreaterThanOrEqual(0);
    }
  });
  it("has Palmgate 14, Dunefresh 9 and Souqline 5 stores inside the UAE", () => {
    const count = (id: string) => stores.filter((s) => s.partnerId === id).length;
    expect(retailPartners.map((r) => r.name)).toEqual(["Palmgate Hypermarkets", "Dunefresh Supermarkets", "Souqline Cash & Carry"]);
    expect([count("rp-palmgate"), count("rp-dunefresh"), count("rp-souqline")]).toEqual([14, 9, 5]);
    for (const s of stores) {
      expect(s.lat).toBeGreaterThan(22.5);
      expect(s.lat).toBeLessThan(26.5);
      expect(s.lng).toBeGreaterThan(51);
      expect(s.lng).toBeLessThan(56.5);
    }
    expect(stores.map((s) => s.name)).toEqual(expect.arrayContaining(["Palmgate Al Barsha", "Palmgate Mirdif", "Palmgate Silicon Oasis", "Palmgate Motor City", "Palmgate Al Qusais"]));
  });
  it("gives every role the person named in roles.ts", () => {
    for (const k of ROLE_ORDER) expect(people.find((p) => p.role === k && p.name === ROLES[k].person)?.name).toBe(ROLES[k].person);
    expect(people.find((p) => p.id === "ps-tariq")?.approverLevel).toBe(2);
  });
  it("labels the Ramadan 2027 window as approximate", () => {
    const r = seasonalWindows.find((w) => w.id === "sw-ramadan-2027");
    expect(r).toMatchObject({ start: "2027-02-08T00:00:00+04:00", end: "2027-03-09T00:00:00+04:00", approximate: true });
    expect(seasonalWindows.find((w) => w.id === "sw-national-day-2026")?.start).toBe("2026-12-02T00:00:00+04:00");
  });
  it("routes above AED 500K to the General Manager and has one policy per agent", () => {
    expect(authorityRules.find((r) => r.minAmount === 500_001)?.approverLevel).toBe(2);
    expect(agentPolicies).toHaveLength(8);
  });
  it("uses only the fictional organisations from DECISIONS D13", () => {
    const orgs = new Set([...principals.map((p) => p.name), ...retailPartners.map((r) => r.name), ...ROLE_ORDER.map((k) => ROLES[k].org)]);
    expect([...orgs].sort()).toEqual(["Crescent Bay Distribution", "Dunefresh Supermarkets", "Halden Beverages", "Orchardline Snacks", "Palmgate Hypermarkets", "Souqline Cash & Carry", "Verdalia Personal Care"]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/time.test.ts src/seed`
Expected: FAIL — `Failed to resolve import "./time"` and `"./masters"`.

- [ ] **Step 3: Implement `src/lib/time.ts` and `src/seed/constants.ts`**

`src/lib/time.ts`:
```ts
// Pure date maths for the data world. Dubai has no daylight saving, so +04:00 is fixed all year.
export const DAY_MS = 86_400_000;
const DUBAI_OFFSET_MS = 4 * 3_600_000;

/** Canonical world timestamp: "YYYY-MM-DDTHH:mm:ss+04:00". */
export const CANONICAL_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+04:00$/;

export function toDubaiIso(ms: number): string {
  return `${new Date(ms + DUBAI_OFFSET_MS).toISOString().slice(0, 19)}+04:00`;
}

export function shiftIso(iso: string, ms: number): string {
  return toDubaiIso(Date.parse(iso) + ms);
}

export function addDays(iso: string, days: number): string {
  return shiftIso(iso, days * DAY_MS);
}

/** Whole Dubai calendar days since the epoch. */
export function dubaiDayIndex(ms: number): number {
  return Math.floor((ms + DUBAI_OFFSET_MS) / DAY_MS);
}
```

`src/seed/constants.ts`:
```ts
/** The instant the seed world is authored around. Every seed date is absolute and relative to this (STORYLINE time model). */
export const DEMO_DESIGN_NOW = "2026-09-24T09:00:00+04:00";
/** mulberry32 seed for every generated series. */
export const SEED = 20260924;
/** Bump when the seed changes shape: persisted demo snapshots from an older version are discarded. */
export const SEED_VERSION = 1;

/** A seed timestamp in canonical Dubai form: at("2026-07-01") → "2026-07-01T00:00:00+04:00". */
export function at(date: string, time = "00:00"): string {
  return `${date}T${time}:00+04:00`;
}
```

Run: `npx vitest run src/lib/time.test.ts`
Expected: 4 passed.

- [ ] **Step 4: Create `src/seed/masters.ts`**

`src/seed/masters.ts`:
```ts
// Master data: brand owners, catalogue, mechanics, calendar, authority and policies. Fictional names only (D13).
import type { AgentPolicy, AiSettings, AuthorityRule, Brand, Category, Mechanic, Policy, Principal, SeasonalWindow, Sku } from "@/domain/types";
import { at } from "./constants";

export const categories: Category[] = [
  { id: "cat-beverages", name: "Beverages", parentId: null },
  { id: "cat-snacks", name: "Snacks", parentId: null },
  { id: "cat-personal-care", name: "Personal care", parentId: null },
  { id: "cat-juices", name: "Juices", parentId: "cat-beverages" },
  { id: "cat-water", name: "Water", parentId: "cat-beverages" },
  { id: "cat-crisps", name: "Crisps", parentId: "cat-snacks" },
  { id: "cat-bars", name: "Snack bars", parentId: "cat-snacks" },
  { id: "cat-hair", name: "Hair care", parentId: "cat-personal-care" },
  { id: "cat-body", name: "Body care", parentId: "cat-personal-care" }
];

export const principals: Principal[] = [
  { id: "pr-halden", name: "Halden Beverages", market: "UAE", contactId: "ps-daniel", reportingExpectation: "Claim pack per promotion with store photo evidence" },
  { id: "pr-orchardline", name: "Orchardline Snacks", market: "UAE", contactId: "ps-claire", reportingExpectation: "Monthly claim pack with sell-out uplift" },
  { id: "pr-verdalia", name: "Verdalia Personal Care", market: "UAE", contactId: "ps-lina", reportingExpectation: "Claim pack per promotion" }
];

export const brands: Brand[] = [
  { id: "br-halden-chill", name: "Halden Chill", principalId: "pr-halden", categoryId: "cat-juices" },
  { id: "br-halden-spring", name: "Halden Spring", principalId: "pr-halden", categoryId: "cat-water" },
  { id: "br-orchard-crisps", name: "Orchardline Crisps", principalId: "pr-orchardline", categoryId: "cat-crisps" },
  { id: "br-orchard-bars", name: "Orchardline Bars", principalId: "pr-orchardline", categoryId: "cat-bars" },
  { id: "br-verdalia-botanics", name: "Verdalia Botanics", principalId: "pr-verdalia", categoryId: "cat-hair" },
  { id: "br-verdalia-pure", name: "Verdalia Pure", principalId: "pr-verdalia", categoryId: "cat-body" }
];

type SkuRow = [id: string, code: string, name: string, brandId: string, categoryId: string, unitsPerCase: number, listPrice: number, unitCost: number];
const SKU_ROWS: SkuRow[] = [
  ["sku-hc-or15", "HC-OR-15", "Halden Chill Orange 1.5L", "br-halden-chill", "cat-juices", 6, 46.8, 31.2],
  ["sku-hc-lm15", "HC-LM-15", "Halden Chill Lemon Mint 1.5L", "br-halden-chill", "cat-juices", 6, 40.2, 26.8],
  ["sku-hc-ap15", "HC-AP-15", "Halden Chill Apple 1.5L", "br-halden-chill", "cat-juices", 6, 53.4, 35.6],
  ["sku-hc-or1", "HC-OR-1", "Halden Chill Orange 1L", "br-halden-chill", "cat-juices", 12, 62.4, 41.6],
  ["sku-hc-mg1", "HC-MG-1", "Halden Chill Mango 1L", "br-halden-chill", "cat-juices", 12, 60, 40],
  ["sku-hs-500", "HS-500-12", "Halden Spring Water 500ml ×12", "br-halden-spring", "cat-water", 4, 38, 24],
  ["sku-hs-15", "HS-15-6", "Halden Spring Water 1.5L ×6", "br-halden-spring", "cat-water", 4, 32, 20],
  ["sku-hs-sp330", "HS-SP-330", "Halden Spring Sparkling 330ml ×24", "br-halden-spring", "cat-water", 1, 44, 28],
  ["sku-oc-ss150", "OC-SS-150", "Orchardline Crisps Sea Salt 150g", "br-orchard-crisps", "cat-crisps", 12, 21.6, 13.2],
  ["sku-oc-cl150", "OC-CL-150", "Orchardline Crisps Chilli Lime 150g", "br-orchard-crisps", "cat-crisps", 12, 21.6, 13.2],
  ["sku-oc-co150", "OC-CO-150", "Orchardline Crisps Cheese & Onion 150g", "br-orchard-crisps", "cat-crisps", 12, 21.6, 13.2],
  ["sku-oc-ss45", "OC-SS-45", "Orchardline Crisps Sea Salt 45g", "br-orchard-crisps", "cat-crisps", 48, 43.2, 26.4],
  ["sku-ob-oh", "OB-OH-24", "Orchardline Bars Oat & Honey", "br-orchard-bars", "cat-bars", 24, 60, 38],
  ["sku-ob-da", "OB-DA-24", "Orchardline Bars Date & Almond", "br-orchard-bars", "cat-bars", 24, 64.8, 41],
  ["sku-ob-cc", "OB-CC-24", "Orchardline Bars Cocoa Crunch", "br-orchard-bars", "cat-bars", 24, 60, 38],
  ["sku-ob-pp", "OB-PP-24", "Orchardline Bars Protein Peanut", "br-orchard-bars", "cat-bars", 24, 86.4, 55],
  ["sku-vb-ash", "VB-ASH-400", "Verdalia Botanics Argan Shampoo 400ml", "br-verdalia-botanics", "cat-hair", 12, 190.8, 118],
  ["sku-vb-aco", "VB-ACO-400", "Verdalia Botanics Argan Conditioner 400ml", "br-verdalia-botanics", "cat-hair", 12, 190.8, 118],
  ["sku-vb-rsh", "VB-RSH-400", "Verdalia Botanics Rosemary Shampoo 400ml", "br-verdalia-botanics", "cat-hair", 12, 178.8, 110],
  ["sku-vb-oil", "VB-OIL-200", "Verdalia Botanics Hair Oil 200ml", "br-verdalia-botanics", "cat-hair", 24, 285.6, 176],
  ["sku-vp-oud", "VP-OUD-500", "Verdalia Pure Oud Body Wash 500ml", "br-verdalia-pure", "cat-body", 12, 142.8, 88],
  ["sku-vp-alo", "VP-ALO-500", "Verdalia Pure Aloe Body Wash 500ml", "br-verdalia-pure", "cat-body", 12, 130.8, 80],
  ["sku-vp-olv", "VP-OLV-125", "Verdalia Pure Olive Soap 125g", "br-verdalia-pure", "cat-body", 72, 172.8, 104],
  ["sku-vp-hw", "VP-HW-250", "Verdalia Pure Hand Wash 250ml", "br-verdalia-pure", "cat-body", 24, 115.2, 70]
];

export const skus: Sku[] = SKU_ROWS.map(([id, code, name, brandId, categoryId, unitsPerCase, listPrice, unitCost], i) => ({
  id,
  code,
  barcode: `62900042${String(1000 + i * 37).padStart(5, "0")}`,
  name,
  brandId,
  categoryId,
  uom: "case",
  unitsPerCase,
  listPrice,
  unitCost
}));

export const mechanics: Mechanic[] = [
  { id: "mech-price-off", name: "Price-off", shortName: "Price-off", claimRule: { formula: "units_x_unit_rate", description: "Cases sold in the claim period × agreed discount per case", qtyUnit: "cases", tolerancePct: 0.02, evidence: "sell_out" } },
  { id: "mech-foc", name: "Free goods (FOC)", shortName: "Free goods", claimRule: { formula: "free_units_x_unit_cost", description: "Free cases given × unit cost per case", qtyUnit: "free cases", tolerancePct: 0.02, evidence: "erp_invoice" } },
  { id: "mech-qps", name: "Volume rebate (QPS)", shortName: "Volume rebate", claimRule: { formula: "units_above_threshold_x_rate", description: "Cases bought above the agreed threshold × rebate per case", qtyUnit: "cases", tolerancePct: 0.02, evidence: "erp_invoice" } },
  { id: "mech-display", name: "Display support", shortName: "Display", claimRule: { formula: "fee_x_store_weeks", description: "Display fee per store-week × verified stores × weeks", qtyUnit: "store-weeks", tolerancePct: 0, evidence: "photo" } },
  { id: "mech-listing", name: "Listing fee", shortName: "Listing", claimRule: { formula: "fee_x_sku_stores", description: "Fixed fee per SKU per store listed", qtyUnit: "SKU-stores", tolerancePct: 0, evidence: "photo" } },
  { id: "mech-flyer", name: "Flyer / leaflet", shortName: "Flyer", claimRule: { formula: "fixed_fee", description: "Fixed fee per flyer insertion", qtyUnit: "insertions", tolerancePct: 0, evidence: "document" } },
  { id: "mech-sampling", name: "Sampling", shortName: "Sampling", claimRule: { formula: "sessions_x_cost", description: "Sampling sessions held × cost per session", qtyUnit: "sessions", tolerancePct: 0.05, evidence: "photo" } },
  { id: "mech-loyalty", name: "Loyalty co-op", shortName: "Loyalty", claimRule: { formula: "spend_x_coop_rate", description: "Loyalty member spend on promoted SKUs × co-op rate", qtyUnit: "AED of member spend", tolerancePct: 0.03, evidence: "document" } }
];

type WindowRow = [id: string, name: string, kind: SeasonalWindow["kind"], start: string, end: string, approximate: boolean];
const WINDOW_ROWS: WindowRow[] = [
  ["sw-bts-2025", "Back to school 2025", "school", "2025-08-18", "2025-09-14", false],
  ["sw-national-day-2025", "UAE National Day 2025", "national", "2025-12-02", "2025-12-03", false],
  ["sw-festival-2025", "Winter shopping festival 2025", "retail", "2025-12-15", "2026-01-29", true],
  ["sw-ramadan-2026", "Ramadan 2026", "religious", "2026-02-18", "2026-03-19", true],
  ["sw-eid-fitr-2026", "Eid al-Fitr 2026", "religious", "2026-03-20", "2026-03-22", true],
  ["sw-eid-adha-2026", "Eid al-Adha 2026", "religious", "2026-05-26", "2026-05-29", true],
  ["sw-summer-2026", "Summer 2026", "season", "2026-07-01", "2026-08-31", false],
  ["sw-bts-2026", "Back to school 2026", "school", "2026-08-17", "2026-09-13", false],
  ["sw-national-day-2026", "UAE National Day 2026", "national", "2026-12-02", "2026-12-03", false],
  ["sw-festival-2026", "Winter shopping festival 2026", "retail", "2026-12-15", "2027-01-29", true],
  ["sw-ramadan-2027", "Ramadan 2027 (approx.)", "religious", "2027-02-08", "2027-03-09", true],
  ["sw-eid-fitr-2027", "Eid al-Fitr 2027 (approx.)", "religious", "2027-03-10", "2027-03-12", true],
  ["sw-summer-2027", "Summer 2027", "season", "2027-07-01", "2027-08-31", false],
  ["sw-bts-2027", "Back to school 2027", "school", "2027-08-16", "2027-09-12", false]
];
export const seasonalWindows: SeasonalWindow[] = WINDOW_ROWS.map(([id, name, kind, start, end, approximate]) => ({ id, name, kind, start: at(start), end: at(end), approximate }));

/** Illustrative thresholds (BR3). The 2C authority engine applies the most demanding matching row. */
export const authorityRules: AuthorityRule[] = [
  { id: "auth-1", minAmount: 0, maxAmount: 149_999, mechanicIds: [], partnerTiers: [], steps: ["funds"], approverLevel: 0, label: "Below AED 150K: funds step only" },
  { id: "auth-2", minAmount: 150_000, maxAmount: 500_000, mechanicIds: [], partnerTiers: ["key", "standard"], steps: ["funds", "authority"], approverLevel: 1, label: "AED 150K–500K: Head of Sales" },
  { id: "auth-3", minAmount: 150_000, maxAmount: 500_000, mechanicIds: [], partnerTiers: ["strategic"], steps: ["funds", "authority"], approverLevel: 2, label: "AED 150K–500K at a strategic account: General Manager" },
  { id: "auth-4", minAmount: 500_001, maxAmount: null, mechanicIds: [], partnerTiers: [], steps: ["funds", "authority"], approverLevel: 2, label: "Above AED 500K: General Manager" },
  { id: "auth-5", minAmount: 0, maxAmount: null, mechanicIds: ["mech-listing", "mech-loyalty"], partnerTiers: [], steps: ["funds", "authority"], approverLevel: 1, label: "Listing fees and loyalty co-op: at least Head of Sales" }
];

export const policies: Policy[] = [
  {
    id: "policy-default",
    claimTolerancePct: 0.02,
    evidenceCoverageThreshold: 0.9,
    straightThroughConfidence: 0.9,
    straightThroughValueLimit: 150_000,
    intakeConfidenceMin: 0.85,
    disputeSlaDays: 10,
    envelopeWarnPct: 0.9,
    envelopeHoldPct: 1,
    geofenceRadiusM: 150,
    readinessReminderHours: 1,
    evidenceChaseDaysBefore: 5
  }
];

export const agentPolicies: AgentPolicy[] = [
  { id: "ap-claim-intake", agent: "claim_intake", enabled: true, values: { minExtractionConfidence: 0.85 } },
  { id: "ap-exception-worker", agent: "exception_worker", enabled: true, values: { widenedTolerancePct: 0.03 } },
  { id: "ap-settler", agent: "straight_through_settler", enabled: true, values: { minConfidence: 0.9, valueLimit: 150_000 } },
  { id: "ap-principal-reporter", agent: "principal_reporter", enabled: true, values: { minEvidenceCoverage: 0.9 } },
  { id: "ap-next-cycle", agent: "next_cycle_planner", enabled: true, values: { maxEnvelopeShare: 0.3 } },
  { id: "ap-budget-guardian", agent: "budget_guardian", enabled: true, values: { warnPct: 0.9, holdPct: 1 } },
  { id: "ap-evidence-chaser", agent: "evidence_chaser", enabled: true, values: { chaseDaysBefore: 5, escalateDaysBefore: 2 } },
  { id: "ap-deadline-shepherd", agent: "deadline_shepherd", enabled: true, values: { reminderHours: 1 } }
];

export const aiSettings: AiSettings[] = [
  { id: "ai-settings", model: "gemini-3.8-flash", liveModel: "gemini-3.8-live", keyStatus: "not_configured", dailyCallCap: 400, features: { forecast: true, photoCheck: true, claimReader: true, disputeDrafter: true, copilot: true, voice: true } }
];
```

- [ ] **Step 5: Create `src/seed/partners.ts` and `src/seed/people.ts`**

`src/seed/partners.ts`:
```ts
// Retail partners and their stores, with plausible UAE coordinates (fictional banners, D13).
import type { PartnerFormat, RetailPartner, Store, StoreTier } from "@/domain/types";

export const retailPartners: RetailPartner[] = [
  { id: "rp-palmgate", name: "Palmgate Hypermarkets", group: "Palmgate Retail Group", format: "hypermarket", claimFormat: "pdf_deduction_note", tier: "strategic", contactId: "ps-faisal" },
  { id: "rp-dunefresh", name: "Dunefresh Supermarkets", group: "Dunefresh Holdings", format: "supermarket", claimFormat: "excel_claim", tier: "key", contactId: "ps-ahmed" },
  { id: "rp-souqline", name: "Souqline Cash & Carry", group: "Souqline Trading", format: "cash_and_carry", claimFormat: "scanned_image", tier: "standard", contactId: "ps-vikram" }
];

type StoreRow = [slug: string, name: string, city: string, lat: number, lng: number, tier: StoreTier];

function storesFor(partnerId: string, prefix: string, banner: string, channel: PartnerFormat, rows: StoreRow[]): Store[] {
  return rows.map(([slug, name, city, lat, lng, tier]) => ({ id: `st-${prefix}-${slug}`, partnerId, name: `${banner} ${name}`, city, lat, lng, channel, tier }));
}

export const stores: Store[] = [
  ...storesFor("rp-palmgate", "pg", "Palmgate", "hypermarket", [
    ["al-barsha", "Al Barsha", "Dubai", 25.1136, 55.2003, "A"],
    ["mirdif", "Mirdif", "Dubai", 25.218, 55.421, "A"],
    ["silicon-oasis", "Silicon Oasis", "Dubai", 25.119, 55.389, "B"],
    ["motor-city", "Motor City", "Dubai", 25.045, 55.236, "B"],
    ["al-qusais", "Al Qusais", "Dubai", 25.279, 55.378, "B"],
    ["deira", "Deira", "Dubai", 25.271, 55.307, "A"],
    ["jvc", "Jumeirah Village Circle", "Dubai", 25.059, 55.209, "B"],
    ["marina", "Dubai Marina", "Dubai", 25.08, 55.14, "A"],
    ["al-nahda", "Al Nahda", "Sharjah", 25.3, 55.373, "B"],
    ["al-majaz", "Al Majaz", "Sharjah", 25.326, 55.385, "B"],
    ["khalifa-city", "Khalifa City", "Abu Dhabi", 24.419, 54.578, "A"],
    ["al-reem", "Al Reem Island", "Abu Dhabi", 24.499, 54.406, "A"],
    ["al-ain", "Al Ain", "Al Ain", 24.2075, 55.7447, "C"],
    ["rak", "Ras Al Khaimah", "Ras Al Khaimah", 25.789, 55.943, "C"]
  ]),
  ...storesFor("rp-dunefresh", "df", "Dunefresh", "supermarket", [
    ["jumeirah", "Jumeirah", "Dubai", 25.213, 55.256, "A"],
    ["karama", "Al Karama", "Dubai", 25.245, 55.303, "B"],
    ["arabian-ranches", "Arabian Ranches", "Dubai", 25.055, 55.269, "A"],
    ["al-warqa", "Al Warqa", "Dubai", 25.192, 55.413, "B"],
    ["business-bay", "Business Bay", "Dubai", 25.186, 55.276, "A"],
    ["al-khan", "Al Khan", "Sharjah", 25.324, 55.36, "B"],
    ["ajman", "Al Nuaimiya", "Ajman", 25.392, 55.446, "C"],
    ["khalidiyah", "Al Khalidiyah", "Abu Dhabi", 24.47, 54.347, "A"],
    ["mussafah", "Mussafah", "Abu Dhabi", 24.352, 54.502, "C"]
  ]),
  ...storesFor("rp-souqline", "sq", "Souqline", "cash_and_carry", [
    ["al-quoz", "Al Quoz", "Dubai", 25.138, 55.238, "A"],
    ["ras-al-khor", "Ras Al Khor", "Dubai", 25.186, 55.357, "A"],
    ["sharjah-industrial", "Sharjah Industrial Area", "Sharjah", 25.309, 55.403, "B"],
    ["mina", "Mina Zayed", "Abu Dhabi", 24.512, 54.381, "B"],
    ["ajman-industrial", "Ajman Industrial", "Ajman", 25.395, 55.475, "C"]
  ])
];

export function storeIdsOf(partnerId: string): string[] {
  return stores.filter((s) => s.partnerId === partnerId).map((s) => s.id);
}
```

`src/seed/people.ts`:
```ts
// The cast (STORYLINE.md, D13) plus a few extra field reps, approvers and partner contacts.
import type { Person, RoleKey } from "@/domain/types";

type Row = [id: string, name: string, role: RoleKey, title: string, orgKind: Person["orgKind"], orgId: string | null, level?: 0 | 1 | 2];
const ROWS: Row[] = [
  ["ps-hessa", "Hessa Al Suwaidi", "executive", "Chief Financial Officer", "distributor", null],
  ["ps-mariam", "Mariam Saleh", "claims", "Trade Finance Analyst", "distributor", null],
  ["ps-sara", "Sara Pinto", "claims", "Claims Analyst", "distributor", null],
  ["ps-rania", "Rania Aziz", "trade", "Trade Marketing Manager", "distributor", null],
  ["ps-omar", "Omar Haddad", "trade", "Key Account Manager", "distributor", null],
  ["ps-arjun", "Arjun Menon", "finance", "Commercial Finance Controller", "distributor", null],
  ["ps-tariq", "Tariq Al Mansoori", "approver", "General Manager", "distributor", null, 2],
  ["ps-nadia", "Nadia Khoury", "approver", "Head of Sales", "distributor", null, 1],
  ["ps-joel", "Joel Fernandes", "field", "Field Merchandiser", "distributor", null],
  ["ps-priya", "Priya Nair", "field", "Field Merchandiser", "distributor", null],
  ["ps-imran", "Imran Sheikh", "field", "Field Merchandiser", "distributor", null],
  ["ps-daniel", "Daniel Brooks", "principal", "Regional Trade Lead", "principal", "pr-halden"],
  ["ps-claire", "Claire Whitfield", "principal", "Trade Finance Manager", "principal", "pr-orchardline"],
  ["ps-lina", "Lina Farouk", "principal", "Customer Development Lead", "principal", "pr-verdalia"],
  ["ps-faisal", "Faisal Qureshi", "retail", "Claims Desk Lead", "retail", "rp-palmgate"],
  ["ps-ahmed", "Ahmed Rahimi", "retail", "Commercial Manager", "retail", "rp-dunefresh"],
  ["ps-vikram", "Vikram Das", "retail", "Accounts Payable Lead", "retail", "rp-souqline"],
  ["ps-leena", "Leena Varghese", "admin", "Platform Admin", "distributor", null]
];

export const people: Person[] = ROWS.map(([id, name, role, title, orgKind, orgId, level]) => ({ id, name, role, title, orgKind, orgId, approverLevel: level ?? 0 }));
```

- [ ] **Step 6: Verify**

Run: `npx vitest run src/lib/time.test.ts src/seed && npx vitest run && npm run typecheck`
Expected: 11 passed (4 time + 7 masters); 139 in total; typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add src/lib/time.ts src/lib/time.test.ts src/seed
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(seed): Dubai time helpers, catalogue, mechanics, calendar, partners, stores and people" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 5: Seed envelopes and the 24 promotions (Summer Chill, Ramadan Hydration, the 97% envelope, the 1.18 ratio)

**Files:**
- Create: `src/seed/money.ts`, `src/seed/lines.ts`, `src/seed/promotions.ts`, `src/seed/promotions.test.ts`

**Interfaces:**
- Consumes: `at` (`./constants`), `addDays` (`@/lib/time`), `brands`, `skus` (`./masters`), `stores`, `storeIdsOf` (`./partners`), `COMMITTING_STATUSES`, `Promotion`, `PromotionLine` (`@/domain/types`), `PROMOTION_STAGES` (`@/ui/signature/geometry`).
- Produces:
  - `src/seed/money.ts`: `tradeBudgets` (6), `supportEnvelopes` (6: `env-hal-fy26h2` 1.8M, `env-hal-fy27h1` 2.4M, `env-orc-fy26h2` 1.2M, `env-orc-fy27h1` 1.4M, `env-ver-fy26h2` 0.9M, `env-ver-fy27h1` 1.0M), `envelopeRequests` (8; `ER-2026-017` pending, `ER-2026-018` draft)
  - `src/seed/lines.ts`: `LINE_SPECS`, `buildLines(promotionId: string): PromotionLine[]` (line ids `<promotionId>-L<n>`, display lines per store)
  - `src/seed/promotions.ts`: `promotions` (24), `promotionLines` — key ids: `PRM-2026-0142` Summer Chill (stage `claim`), `PRM-2027-0007` Ramadan Hydration 2027 (draft, origin `agent`, `sourceRecommendationId: "NCR-2026-0142"`), `PRM-2026-0149` Back to School Hair Care (execute), `PRM-2026-0153` Autumn Crisps Display (readiness), `PRM-2026-0152` National Day Hydration (publish), `PRM-2026-0158` New Year Juice Stack (flyer line `PRM-2026-0158-L12`)

- [ ] **Step 1: Write the failing test `src/seed/promotions.test.ts`**

`src/seed/promotions.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { COMMITTING_STATUSES, type Promotion } from "@/domain/types";
import { PROMOTION_STAGES } from "@/ui/signature/geometry";
import { DEMO_DESIGN_NOW } from "./constants";
import { skus } from "./masters";
import { envelopeRequests, supportEnvelopes } from "./money";
import { promotionLines, promotions } from "./promotions";

const byId = (id: string) => promotions.find((p) => p.id === id) as Promotion;
const linesOf = (id: string) => promotionLines.filter((l) => l.promotionId === id);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const spendBy = (id: string, mechanicId: string) => sum(linesOf(id).filter((l) => l.mechanicId === mechanicId).map((l) => l.plannedSpend));

describe("seed promotions", () => {
  it("has 24 promotions with unique ids covering every stage and closed", () => {
    expect(promotions).toHaveLength(24);
    expect(new Set(promotions.map((p) => p.id)).size).toBe(24);
    const stages = new Set(promotions.map((p) => p.stage));
    for (const s of PROMOTION_STAGES) expect(stages.has(s.key)).toBe(true);
    expect(stages.has("closed")).toBe(true);
  });
  it("keeps stage and status consistent", () => {
    for (const p of promotions) {
      if (p.status === "draft" || p.status === "sent_back") expect(["proposal", "budget", "build"]).toContain(p.stage);
      if (p.status === "pending_funds" || p.status === "pending_authority" || p.status === "rejected") expect(p.stage).toBe("approve");
      if (p.status === "approved") expect(["publish", "readiness", "execute", "claim", "settle", "review"]).toContain(p.stage);
      if (p.status === "closed") expect(p.stage).toBe("closed");
    }
  });
  it("keeps every line and header consistent with its plan", () => {
    for (const l of promotionLines) expect(l.plannedSpend).toBe(l.plannedQty * l.unitRate);
    for (const p of promotions) {
      expect(sum(linesOf(p.id).map((l) => l.plannedSpend))).toBe(p.plannedSpend);
      expect([...p.mechanicIds].sort()).toEqual([...new Set(linesOf(p.id).map((l) => l.mechanicId))].sort());
      for (const l of linesOf(p.id)) if (l.storeId !== null) expect(p.storeIds).toContain(l.storeId);
    }
    for (const l of promotionLines.filter((x) => x.mechanicId === "mech-foc")) expect(l.unitRate).toBe(skus.find((s) => s.id === l.skuId)?.unitCost);
  });
  it("reproduces Summer Chill: 420,000 = price-off 252,000 + display 14 × 12,000", () => {
    const sc = byId("PRM-2026-0142");
    expect(sc).toMatchObject({ name: "Summer Chill", principalId: "pr-halden", partnerId: "rp-palmgate", start: "2026-07-01T00:00:00+04:00", end: "2026-08-31T00:00:00+04:00", plannedSpend: 420_000 });
    expect(spendBy(sc.id, "mech-price-off")).toBe(252_000);
    const display = linesOf(sc.id).filter((l) => l.mechanicId === "mech-display");
    expect(display).toHaveLength(14);
    for (const l of display) expect(l.plannedSpend).toBe(12_000);
  });
  it("drafts Ramadan Hydration 2027 by agent: more display, smaller price-off, an iftar-bundle free-goods line", () => {
    const rh = byId("PRM-2027-0007");
    expect(rh).toMatchObject({ status: "draft", origin: "agent", plannedSpend: 610_000, envelopeId: "env-hal-fy27h1", partnerId: "rp-palmgate" });
    expect(spendBy(rh.id, "mech-display")).toBeGreaterThan(spendBy("PRM-2026-0142", "mech-display"));
    expect(spendBy(rh.id, "mech-price-off")).toBeLessThan(spendBy("PRM-2026-0142", "mech-price-off"));
    expect(spendBy(rh.id, "mech-foc")).toBe(160_000);
    expect(linesOf(rh.id).filter((l) => l.mechanicId === "mech-display" && l.targetQty === null)).toHaveLength(2);
  });
  it("takes the Halden FY27 H1 envelope from 1,720,000 committed to 2,330,000 of 2,400,000 (97%)", () => {
    const env = supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    const committed = sum(promotions.filter((p) => p.envelopeId === "env-hal-fy27h1" && COMMITTING_STATUSES.includes(p.status)).map((p) => p.plannedSpend));
    expect(env?.cap).toBe(2_400_000);
    expect(committed).toBe(1_720_000);
    expect(committed + byId("PRM-2027-0007").plannedSpend).toBe(2_330_000);
    expect(Math.round(((committed + 610_000) / 2_400_000) * 100)).toBe(97);
  });
  it("gives Palmgate a historical requested-vs-approved ratio of 1.18", () => {
    const decided = promotions.filter((p) => p.partnerId === "rp-palmgate" && (p.status === "approved" || p.status === "closed"));
    const ratio = sum(decided.map((p) => p.requestedSpend ?? 0)) / sum(decided.map((p) => p.plannedSpend));
    expect(ratio).toBeCloseTo(1.18, 6);
  });
  it("keeps windows inside envelopes and approvals in the past", () => {
    for (const p of promotions) {
      const env = supportEnvelopes.find((e) => e.id === p.envelopeId);
      expect(env?.brandIds).toContain(p.brandId);
      expect(Date.parse(p.start)).toBeGreaterThanOrEqual(Date.parse(env?.periodStart ?? ""));
      expect(Date.parse(p.end)).toBeLessThanOrEqual(Date.parse(env?.periodEnd ?? ""));
      if (p.submittedAt !== null) expect(Date.parse(p.submittedAt)).toBeGreaterThan(Date.parse(env?.approvedAt ?? ""));
      for (const a of p.approvals) expect(Date.parse(a.at)).toBeLessThan(Date.parse(DEMO_DESIGN_NOW));
      expect(Date.parse(p.createdAt)).toBeLessThan(Date.parse(DEMO_DESIGN_NOW));
    }
    expect(envelopeRequests.filter((r) => r.status === "approved")).toHaveLength(6);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/seed/promotions.test.ts`
Expected: FAIL — a `Failed to resolve import` error for `./money` (or `./promotions`).

- [ ] **Step 3: Create `src/seed/money.ts`**

The FY26 H2 envelopes are approved in April so every promotion is submitted after its envelope exists (BR1).

`src/seed/money.ts`:
```ts
// Trade budgets, the six support envelopes (2 per principal) and the envelope requests behind them.
import type { EnvelopeRequest, SupportEnvelope, TradeBudget } from "@/domain/types";
import { at } from "./constants";

export const tradeBudgets: TradeBudget[] = [
  { id: "tb-halden-fy26", principalId: "pr-halden", fiscalYear: "FY26", amount: 3_600_000 },
  { id: "tb-halden-fy27", principalId: "pr-halden", fiscalYear: "FY27", amount: 5_200_000 },
  { id: "tb-orchardline-fy26", principalId: "pr-orchardline", fiscalYear: "FY26", amount: 2_400_000 },
  { id: "tb-orchardline-fy27", principalId: "pr-orchardline", fiscalYear: "FY27", amount: 2_800_000 },
  { id: "tb-verdalia-fy26", principalId: "pr-verdalia", fiscalYear: "FY26", amount: 1_800_000 },
  { id: "tb-verdalia-fy27", principalId: "pr-verdalia", fiscalYear: "FY27", amount: 2_000_000 }
];

type EnvRow = [id: string, name: string, principalId: string, brandIds: string[], categoryIds: string[], budgetId: string, half: "H2-26" | "H1-27", cap: number, approvedBy: string, approvedOn: string, cadence: SupportEnvelope["reportingCadence"]];
const PERIOD = { "H2-26": ["2026-07-01", "2026-12-31"], "H1-27": ["2027-01-01", "2027-06-30"] } as const;
const HALDEN = [["br-halden-chill", "br-halden-spring"], ["cat-juices", "cat-water"]];
const ORCHARD = [["br-orchard-crisps", "br-orchard-bars"], ["cat-crisps", "cat-bars"]];
const VERDALIA = [["br-verdalia-botanics", "br-verdalia-pure"], ["cat-hair", "cat-body"]];

const ENV_ROWS: EnvRow[] = [
  ["env-hal-fy26h2", "Halden FY26 H2 Support", "pr-halden", HALDEN[0], HALDEN[1], "tb-halden-fy26", "H2-26", 1_800_000, "ps-daniel", "2026-04-15", "per_promotion"],
  ["env-hal-fy27h1", "Halden FY27 H1 Support", "pr-halden", HALDEN[0], HALDEN[1], "tb-halden-fy27", "H1-27", 2_400_000, "ps-daniel", "2026-08-20", "per_promotion"],
  ["env-orc-fy26h2", "Orchardline FY26 H2 Support", "pr-orchardline", ORCHARD[0], ORCHARD[1], "tb-orchardline-fy26", "H2-26", 1_200_000, "ps-claire", "2026-04-16", "monthly"],
  ["env-orc-fy27h1", "Orchardline FY27 H1 Support", "pr-orchardline", ORCHARD[0], ORCHARD[1], "tb-orchardline-fy27", "H1-27", 1_400_000, "ps-claire", "2026-09-02", "monthly"],
  ["env-ver-fy26h2", "Verdalia FY26 H2 Support", "pr-verdalia", VERDALIA[0], VERDALIA[1], "tb-verdalia-fy26", "H2-26", 900_000, "ps-lina", "2026-04-17", "per_promotion"],
  ["env-ver-fy27h1", "Verdalia FY27 H1 Support", "pr-verdalia", VERDALIA[0], VERDALIA[1], "tb-verdalia-fy27", "H1-27", 1_000_000, "ps-lina", "2026-09-08", "per_promotion"]
];

export const supportEnvelopes: SupportEnvelope[] = ENV_ROWS.map(([id, name, principalId, brandIds, categoryIds, tradeBudgetId, half, cap, approvedById, approvedOn, reportingCadence]) => ({
  id,
  name,
  principalId,
  brandIds,
  categoryIds,
  tradeBudgetId,
  periodStart: at(PERIOD[half][0]),
  periodEnd: at(PERIOD[half][1]),
  supportRatePct: 0.06,
  cap,
  status: "approved",
  approvedById,
  approvedAt: at(approvedOn, "11:00"),
  reportingCadence
}));

const OBJECTIVE = "Fund in-store execution and price support for the half, with evidence per store";

function approvedRequest(id: string, envelopeId: string, submitted: string): EnvelopeRequest {
  const env = supportEnvelopes.find((e) => e.id === envelopeId);
  if (env === undefined) throw new Error(`unknown envelope ${envelopeId}`);
  return {
    id,
    kind: "new",
    principalId: env.principalId,
    envelopeId,
    name: env.name,
    amount: env.cap,
    brandIds: env.brandIds,
    periodStart: env.periodStart,
    periodEnd: env.periodEnd,
    objective: OBJECTIVE,
    status: "approved",
    requestedById: "ps-arjun",
    submittedAt: at(submitted, "10:00"),
    decidedById: env.approvedById,
    decidedAt: env.approvedAt,
    note: null
  };
}

export const envelopeRequests: EnvelopeRequest[] = [
  approvedRequest("ER-2026-004", "env-hal-fy26h2", "2026-04-01"),
  approvedRequest("ER-2026-005", "env-orc-fy26h2", "2026-04-02"),
  approvedRequest("ER-2026-006", "env-ver-fy26h2", "2026-04-03"),
  approvedRequest("ER-2026-011", "env-hal-fy27h1", "2026-08-06"),
  approvedRequest("ER-2026-013", "env-orc-fy27h1", "2026-08-19"),
  approvedRequest("ER-2026-014", "env-ver-fy27h1", "2026-08-26"),
  {
    id: "ER-2026-017",
    kind: "new",
    principalId: "pr-halden",
    envelopeId: null,
    name: "Halden FY27 H2 Support",
    amount: 2_600_000,
    brandIds: HALDEN[0],
    periodStart: at("2027-07-01"),
    periodEnd: at("2027-12-31"),
    objective: "Summer and back-to-school support across all three banners",
    status: "pending",
    requestedById: "ps-arjun",
    submittedAt: at("2026-09-21", "15:30"),
    decidedById: null,
    decidedAt: null,
    note: null
  },
  {
    id: "ER-2026-018",
    kind: "top_up",
    principalId: "pr-orchardline",
    envelopeId: "env-orc-fy26h2",
    name: "Orchardline FY26 H2 top-up",
    amount: 150_000,
    brandIds: ORCHARD[0],
    periodStart: at("2026-07-01"),
    periodEnd: at("2026-12-31"),
    objective: "Winter festival display at Dunefresh",
    status: "draft",
    requestedById: "ps-arjun",
    submittedAt: null,
    decidedById: null,
    decidedAt: null,
    note: null
  }
];
```

- [ ] **Step 4: Create `src/seed/lines.ts`**

Each line is `plannedQty × unitRate` exactly. Check a few sums before moving on: Summer Chill 84,000 × 3 + 14 × 12,000 = 420,000; Ramadan 14 × 18,000 + 66,000 × 3 + 160,000 = 610,000; New Year Juice Stack 112,000 + 96,000 + 9 × 12,000 + 64,000 = 380,000.

`src/seed/lines.ts`:
```ts
// Promotion line plans. Every line is plannedQty × unitRate exactly, and each promotion's lines sum to its planned spend.
import type { PromotionLine } from "@/domain/types";
import { stores, storeIdsOf } from "./partners";

type LineSpec =
  | { kind: "sku"; mech: string; sku: string; qty: number; rate: number }
  | { kind: "stores"; mech: string; storeIds: string[]; qty: number; rate: number; noTarget: string[] }
  | { kind: "wide"; mech: string; qty: number; rate: number; note: string };

const sku = (mech: string, skuId: string, qty: number, rate: number): LineSpec => ({ kind: "sku", mech: `mech-${mech}`, sku: skuId, qty, rate });
const perStore = (mech: string, storeIds: string[], qty: number, rate: number, noTarget: string[] = []): LineSpec => ({ kind: "stores", mech: `mech-${mech}`, storeIds, qty, rate, noTarget });
const wide = (mech: string, qty: number, rate: number, note: string): LineSpec => ({ kind: "wide", mech: `mech-${mech}`, qty, rate, note });

const PG = storeIdsOf("rp-palmgate");
const DF = storeIdsOf("rp-dunefresh");
const SQ = storeIdsOf("rp-souqline");
const df = (...slugs: string[]) => slugs.map((s) => `st-df-${s}`);

/** Sell-out target (cases) for a display store line, by store tier. */
const TARGET_BY_TIER = { A: 1_200, B: 900, C: 600 } as const;

export const LINE_SPECS: Record<string, LineSpec[]> = {
  "PRM-2026-0131": [sku("price-off", "sku-hs-500", 15_000, 4), sku("price-off", "sku-hs-15", 20_000, 3), perStore("display", df("jumeirah", "karama", "arabian-ranches", "al-warqa", "business-bay", "khalidiyah"), 4, 2_500)],
  "PRM-2026-0133": [sku("price-off", "sku-oc-ss150", 20_000, 3), sku("price-off", "sku-oc-cl150", 20_000, 3), perStore("display", PG, 4, 2_000), wide("flyer", 1, 8_000, "Summer snack flyer, page 3")],
  "PRM-2026-0135": [sku("price-off", "sku-vp-oud", 2_500, 20), sku("price-off", "sku-vp-alo", 2_500, 18), perStore("display", df("jumeirah", "arabian-ranches", "business-bay", "khalidiyah", "al-khan"), 5, 1_000), wide("loyalty", 240_000, 0.125, "Loyalty points on member spend")],
  "PRM-2026-0137": [wide("sampling", 28, 1_100, "In-store sampling sessions"), sku("price-off", "sku-ob-oh", 4_400, 9), sku("price-off", "sku-ob-da", 4_400, 9)],
  "PRM-2026-0142": [sku("price-off", "sku-hc-or15", 12_000, 7), sku("price-off", "sku-hc-lm15", 14_000, 6), sku("price-off", "sku-hc-ap15", 10_500, 8), perStore("display", PG, 8, 1_500)],
  "PRM-2026-0144": [sku("price-off", "sku-ob-oh", 3_600, 9), sku("price-off", "sku-ob-cc", 3_600, 9), sku("price-off", "sku-ob-pp", 3_900, 13), perStore("display", df("jumeirah", "karama", "business-bay", "al-khan", "khalidiyah"), 3, 2_300), wide("flyer", 2, 5_000, "Back-to-school leaflet")],
  "PRM-2026-0145": [sku("qps", "sku-hc-or15", 7_500, 4), sku("qps", "sku-hc-ap15", 7_500, 4), sku("foc", "sku-hc-mg1", 2_250, 40)],
  "PRM-2026-0147": [sku("price-off", "sku-hc-or15", 7_200, 7), sku("price-off", "sku-hc-ap15", 5_400, 8), perStore("display", DF, 4, 2_200), wide("sampling", 31, 1_200, "Lunchbox sampling sessions")],
  "PRM-2026-0149": [sku("price-off", "sku-vb-ash", 2_500, 28), sku("price-off", "sku-vb-aco", 2_500, 28), perStore("display", PG, 5, 2_000)],
  "PRM-2026-0150": [sku("qps", "sku-oc-ss150", 25_000, 2), sku("qps", "sku-oc-cl150", 25_000, 2), sku("qps", "sku-oc-ss45", 10_000, 4)],
  "PRM-2026-0151": [sku("foc", "sku-vp-olv", 500, 104), sku("foc", "sku-vp-hw", 400, 70), perStore("display", SQ, 2, 1_000)],
  "PRM-2026-0152": [sku("price-off", "sku-hs-500", 20_000, 4), sku("price-off", "sku-hs-sp330", 8_000, 5), perStore("display", PG, 2, 5_000)],
  "PRM-2026-0153": [perStore("display", PG, 4, 3_000), sku("price-off", "sku-oc-ss150", 22_000, 3), sku("price-off", "sku-oc-co150", 22_000, 3)],
  "PRM-2026-0156": [sku("price-off", "sku-oc-ss150", 20_000, 3), sku("price-off", "sku-oc-cl150", 20_000, 3), perStore("display", df("jumeirah", "karama", "arabian-ranches", "al-warqa", "business-bay", "al-khan", "khalidiyah"), 2, 5_000)],
  "PRM-2026-0157": [sku("price-off", "sku-vb-ash", 3_000, 28), sku("price-off", "sku-vb-rsh", 3_000, 26), perStore("display", df("jumeirah", "karama", "arabian-ranches", "business-bay", "al-khan", "khalidiyah"), 5, 2_600)],
  "PRM-2026-0158": [sku("price-off", "sku-hc-or15", 16_000, 7), sku("price-off", "sku-hc-lm15", 16_000, 6), perStore("display", DF, 4, 3_000), wide("flyer", 1, 64_000, "New Year flyer, front page")],
  "PRM-2026-0161": [sku("price-off", "sku-hs-500", 40_000, 4), sku("price-off", "sku-hs-15", 40_000, 3), perStore("display", PG, 4, 3_000), wide("flyer", 2, 36_000, "Multipack flyer, two insertions")],
  "PRM-2026-0163": [sku("listing", "sku-ob-pp", 5, 6_000), sku("listing", "sku-ob-cc", 5, 6_000), sku("qps", "sku-ob-oh", 30_000, 2)],
  "PRM-2026-0166": [sku("qps", "sku-hc-or15", 25_000, 4), sku("qps", "sku-hc-lm15", 25_000, 4), sku("qps", "sku-hc-ap15", 25_000, 4), sku("foc", "sku-hc-mg1", 2_600, 40), perStore("display", SQ, 8, 1_400)],
  "PRM-2026-0168": [sku("qps", "sku-vb-ash", 5_000, 10), sku("qps", "sku-vb-oil", 5_000, 16)],
  "PRM-2026-0170": [sku("price-off", "sku-hs-500", 30_000, 4), sku("price-off", "sku-hs-15", 40_000, 3), perStore("display", DF, 6, 2_000), wide("flyer", 1, 12_000, "Summer water flyer")],
  "PRM-2026-0172": [sku("price-off", "sku-ob-oh", 10_000, 9), sku("price-off", "sku-ob-da", 7_000, 10), perStore("display", PG, 1, 5_000)],
  "PRM-2026-0174": [sku("price-off", "sku-vp-oud", 4_000, 20), wide("sampling", 40, 1_500, "Iftar tent sampling"), wide("loyalty", 480_000, 0.125, "Double points on member spend")],
  // Drafted by the Next-Cycle Planner: more display, a smaller price-off, an iftar-bundle free-goods line. Two stores lack targets.
  "PRM-2027-0007": [
    perStore("display", PG, 4, 4_500, ["st-pg-al-ain", "st-pg-rak"]),
    sku("price-off", "sku-hc-or15", 13_200, 5),
    sku("price-off", "sku-hc-lm15", 16_500, 4),
    sku("price-off", "sku-hc-ap15", 13_200, 5),
    sku("foc", "sku-hc-mg1", 4_000, 40)
  ]
};

export function buildLines(promotionId: string): PromotionLine[] {
  const specs = LINE_SPECS[promotionId];
  if (specs === undefined) throw new Error(`no line plan for ${promotionId}`);
  const out: PromotionLine[] = [];
  const push = (l: Omit<PromotionLine, "id" | "promotionId" | "plannedSpend">) =>
    out.push({ id: `${promotionId}-L${out.length + 1}`, promotionId, plannedSpend: l.plannedQty * l.unitRate, ...l });
  for (const s of specs) {
    if (s.kind === "sku") push({ mechanicId: s.mech, skuId: s.sku, storeId: null, plannedQty: s.qty, unitRate: s.rate, targetQty: null, note: null });
    else if (s.kind === "wide") push({ mechanicId: s.mech, skuId: null, storeId: null, plannedQty: s.qty, unitRate: s.rate, targetQty: null, note: s.note });
    else
      for (const storeId of s.storeIds) {
        const store = stores.find((x) => x.id === storeId);
        if (store === undefined) throw new Error(`unknown store ${storeId}`);
        const targetQty = s.mech === "mech-display" && !s.noTarget.includes(storeId) ? TARGET_BY_TIER[store.tier] : null;
        push({ mechanicId: s.mech, skuId: null, storeId, plannedQty: s.qty, unitRate: s.rate, targetQty, note: null });
      }
  }
  return out;
}
```

- [ ] **Step 5: Create `src/seed/promotions.ts`**

`src/seed/promotions.ts`:
```ts
// The 24 promotions, spread across every lifecycle stage so each role has live data.
import type { ApprovalEntry, Promotion, PromotionLine, PromotionStage, PromotionStatus } from "@/domain/types";
import { addDays } from "@/lib/time";
import { at } from "./constants";
import { buildLines } from "./lines";
import { brands } from "./masters";
import { storeIdsOf } from "./partners";

/** One promotion. `authority` is the authority-step approver the matrix required (Tariq level 2, Nadia level 1). */
type Row = {
  id: string;
  name: string;
  brand: string;
  partner: string;
  env: string;
  owner: string;
  window: [string, string];
  sw: string | null;
  stage: PromotionStage;
  status: PromotionStatus;
  planned: number;
  requested: number | null;
  created: string;
  submitted: string | null;
  /** Authority approver; null = funds step only. */
  authority: "ps-tariq" | "ps-nadia" | null;
  objective: string;
  commitment: string | null;
};

const ROWS: Row[] = [
  { id: "PRM-2026-0131", name: "Spring Water Summer Stack", brand: "br-halden-spring", partner: "rp-dunefresh", env: "env-hal-fy26h2", owner: "ps-omar", window: ["2026-07-01", "2026-07-31"], sw: "sw-summer-2026", stage: "closed", status: "closed", planned: 180_000, requested: 190_000, created: "2026-04-20", submitted: "2026-05-04", authority: "ps-nadia", objective: "Grow multipack water share in Dunefresh during peak heat", commitment: "End-cap in 6 stores" },
  { id: "PRM-2026-0133", name: "Crisps Summer Snack Pack", brand: "br-orchard-crisps", partner: "rp-palmgate", env: "env-orc-fy26h2", owner: "ps-rania", window: ["2026-07-01", "2026-07-31"], sw: "sw-summer-2026", stage: "closed", status: "closed", planned: 240_000, requested: 290_000, created: "2026-04-22", submitted: "2026-05-06", authority: "ps-tariq", objective: "Lift 150g crisps velocity at Palmgate over summer", commitment: "Display in all 14 stores and a flyer slot" },
  { id: "PRM-2026-0135", name: "Summer Body Care", brand: "br-verdalia-pure", partner: "rp-dunefresh", env: "env-ver-fy26h2", owner: "ps-omar", window: ["2026-07-01", "2026-08-15"], sw: "sw-summer-2026", stage: "closed", status: "closed", planned: 150_000, requested: 160_000, created: "2026-04-27", submitted: "2026-05-11", authority: "ps-nadia", objective: "Recruit loyalty members to the body wash range", commitment: "Display in 5 stores and loyalty points" },
  { id: "PRM-2026-0137", name: "Summer Bars Sampling", brand: "br-orchard-bars", partner: "rp-palmgate", env: "env-orc-fy26h2", owner: "ps-rania", window: ["2026-07-10", "2026-08-10"], sw: "sw-summer-2026", stage: "review", status: "approved", planned: 110_000, requested: 125_000, created: "2026-05-04", submitted: "2026-05-18", authority: null, objective: "Trial of the bars range through sampling", commitment: "Sampling space on weekends" },
  { id: "PRM-2026-0142", name: "Summer Chill", brand: "br-halden-chill", partner: "rp-palmgate", env: "env-hal-fy26h2", owner: "ps-rania", window: ["2026-07-01", "2026-08-31"], sw: "sw-summer-2026", stage: "claim", status: "approved", planned: 420_000, requested: 495_000, created: "2026-04-28", submitted: "2026-05-12", authority: "ps-tariq", objective: "15% price-off on the 1.5L juice range with gondola-end display support", commitment: "Gondola end in all 14 stores for the full window" },
  { id: "PRM-2026-0144", name: "Bars Back to School", brand: "br-orchard-bars", partner: "rp-dunefresh", env: "env-orc-fy26h2", owner: "ps-omar", window: ["2026-08-10", "2026-09-10"], sw: "sw-bts-2026", stage: "settle", status: "approved", planned: 160_000, requested: 170_000, created: "2026-06-01", submitted: "2026-06-15", authority: "ps-nadia", objective: "Lunchbox occasion for snack bars", commitment: "Display in 5 stores and a leaflet" },
  { id: "PRM-2026-0145", name: "Souqline Summer Bulk", brand: "br-halden-chill", partner: "rp-souqline", env: "env-hal-fy26h2", owner: "ps-omar", window: ["2026-07-15", "2026-08-31"], sw: "sw-summer-2026", stage: "settle", status: "approved", planned: 150_000, requested: 150_000, created: "2026-05-18", submitted: "2026-06-01", authority: "ps-nadia", objective: "Volume rebate for trade buyers on juice", commitment: "Rebate on cases above threshold" },
  { id: "PRM-2026-0147", name: "Chill Back to School", brand: "br-halden-chill", partner: "rp-dunefresh", env: "env-hal-fy26h2", owner: "ps-omar", window: ["2026-08-17", "2026-09-13"], sw: "sw-bts-2026", stage: "settle", status: "approved", planned: 210_000, requested: 225_000, created: "2026-06-03", submitted: "2026-06-17", authority: "ps-nadia", objective: "Lunchbox juice with sampling", commitment: "Display in all 9 stores" },
  { id: "PRM-2026-0149", name: "Back to School Hair Care", brand: "br-verdalia-botanics", partner: "rp-palmgate", env: "env-ver-fy26h2", owner: "ps-rania", window: ["2026-08-24", "2026-09-29"], sw: "sw-bts-2026", stage: "execute", status: "approved", planned: 280_000, requested: 330_000, created: "2026-06-10", submitted: "2026-06-24", authority: "ps-tariq", objective: "Family hair care price support with display", commitment: "Display in all 14 stores" },
  { id: "PRM-2026-0150", name: "Crisps Bulk Rebate", brand: "br-orchard-crisps", partner: "rp-souqline", env: "env-orc-fy26h2", owner: "ps-omar", window: ["2026-09-01", "2026-10-31"], sw: null, stage: "execute", status: "approved", planned: 140_000, requested: 140_000, created: "2026-07-06", submitted: "2026-07-20", authority: null, objective: "Volume rebate for cash and carry buyers", commitment: "Rebate on cases above threshold" },
  { id: "PRM-2026-0151", name: "Soap Bulk Deal", brand: "br-verdalia-pure", partner: "rp-souqline", env: "env-ver-fy26h2", owner: "ps-omar", window: ["2026-09-10", "2026-10-20"], sw: null, stage: "execute", status: "approved", planned: 90_000, requested: 95_000, created: "2026-07-13", submitted: "2026-07-27", authority: null, objective: "Free goods on soap and hand wash bulk packs", commitment: "Pallet display in 5 stores" },
  { id: "PRM-2026-0152", name: "National Day Hydration", brand: "br-halden-spring", partner: "rp-palmgate", env: "env-hal-fy26h2", owner: "ps-rania", window: ["2026-11-25", "2026-12-06"], sw: "sw-national-day-2026", stage: "publish", status: "approved", planned: 260_000, requested: 300_000, created: "2026-08-03", submitted: "2026-08-17", authority: "ps-tariq", objective: "Water and sparkling for National Day gatherings", commitment: null },
  { id: "PRM-2026-0153", name: "Autumn Crisps Display", brand: "br-orchard-crisps", partner: "rp-palmgate", env: "env-orc-fy26h2", owner: "ps-rania", window: ["2026-10-05", "2026-10-31"], sw: null, stage: "readiness", status: "approved", planned: 300_000, requested: 355_000, created: "2026-07-27", submitted: "2026-08-10", authority: "ps-tariq", objective: "Display-led crisps push after the summer", commitment: "Gondola end in all 14 stores" },
  { id: "PRM-2026-0156", name: "Winter Festival Crisps", brand: "br-orchard-crisps", partner: "rp-dunefresh", env: "env-orc-fy26h2", owner: "ps-omar", window: ["2026-12-10", "2026-12-31"], sw: "sw-festival-2026", stage: "build", status: "sent_back", planned: 190_000, requested: 230_000, created: "2026-08-24", submitted: "2026-09-07", authority: null, objective: "Festival crisps display at Dunefresh", commitment: null },
  { id: "PRM-2026-0157", name: "Winter Hair Rituals", brand: "br-verdalia-botanics", partner: "rp-dunefresh", env: "env-ver-fy26h2", owner: "ps-omar", window: ["2026-11-01", "2026-12-15"], sw: null, stage: "approve", status: "pending_authority", planned: 240_000, requested: 240_000, created: "2026-08-31", submitted: "2026-09-14", authority: null, objective: "Winter hair care price support", commitment: null },
  { id: "PRM-2026-0158", name: "New Year Juice Stack", brand: "br-halden-chill", partner: "rp-dunefresh", env: "env-hal-fy27h1", owner: "ps-omar", window: ["2027-01-05", "2027-02-01"], sw: "sw-festival-2026", stage: "publish", status: "approved", planned: 380_000, requested: 410_000, created: "2026-08-24", submitted: "2026-09-01", authority: "ps-nadia", objective: "Festival juice stacks at Dunefresh", commitment: null },
  { id: "PRM-2026-0161", name: "Spring Water Multipack", brand: "br-halden-spring", partner: "rp-palmgate", env: "env-hal-fy27h1", owner: "ps-rania", window: ["2027-04-01", "2027-04-30"], sw: null, stage: "publish", status: "approved", planned: 520_000, requested: 618_400, created: "2026-08-25", submitted: "2026-09-02", authority: "ps-tariq", objective: "Multipack water ahead of the heat", commitment: null },
  { id: "PRM-2026-0163", name: "Q1 Bars Listing", brand: "br-orchard-bars", partner: "rp-souqline", env: "env-orc-fy27h1", owner: "ps-omar", window: ["2027-01-10", "2027-03-31"], sw: null, stage: "approve", status: "pending_funds", planned: 120_000, requested: 120_000, created: "2026-09-14", submitted: "2026-09-21", authority: null, objective: "List two new bars at Souqline", commitment: null },
  { id: "PRM-2026-0166", name: "Cash & Carry Ramadan Bulk", brand: "br-halden-chill", partner: "rp-souqline", env: "env-hal-fy27h1", owner: "ps-omar", window: ["2027-01-25", "2027-03-10"], sw: "sw-ramadan-2027", stage: "approve", status: "pending_authority", planned: 460_000, requested: 460_000, created: "2026-09-07", submitted: "2026-09-15", authority: null, objective: "Pre-Ramadan bulk buying for trade customers", commitment: null },
  { id: "PRM-2026-0168", name: "Eid Hair Care Bulk", brand: "br-verdalia-botanics", partner: "rp-souqline", env: "env-ver-fy27h1", owner: "ps-omar", window: ["2027-03-01", "2027-03-20"], sw: "sw-eid-fitr-2027", stage: "approve", status: "rejected", planned: 130_000, requested: 130_000, created: "2026-09-10", submitted: "2026-09-16", authority: null, objective: "Eid bulk rebate on hair care", commitment: null },
  { id: "PRM-2026-0170", name: "Summer Prep Water", brand: "br-halden-spring", partner: "rp-dunefresh", env: "env-hal-fy27h1", owner: "ps-omar", window: ["2027-05-15", "2027-06-30"], sw: null, stage: "approve", status: "pending_funds", planned: 360_000, requested: 360_000, created: "2026-09-15", submitted: "2026-09-22", authority: null, objective: "Early summer water stacks", commitment: null },
  { id: "PRM-2026-0172", name: "Ramadan Suhoor Bars", brand: "br-orchard-bars", partner: "rp-palmgate", env: "env-orc-fy27h1", owner: "ps-rania", window: ["2027-02-08", "2027-03-09"], sw: "sw-ramadan-2027", stage: "budget", status: "draft", planned: 230_000, requested: null, created: "2026-09-16", submitted: null, authority: null, objective: "Suhoor snacking with bars", commitment: null },
  { id: "PRM-2026-0174", name: "Ramadan Wellness 2027", brand: "br-verdalia-pure", partner: "rp-palmgate", env: "env-ver-fy27h1", owner: "ps-rania", window: ["2027-02-08", "2027-03-09"], sw: "sw-ramadan-2027", stage: "proposal", status: "draft", planned: 200_000, requested: null, created: "2026-09-18", submitted: null, authority: null, objective: "Body care gifting for Ramadan", commitment: null },
  { id: "PRM-2027-0007", name: "Ramadan Hydration 2027", brand: "br-halden-chill", partner: "rp-palmgate", env: "env-hal-fy27h1", owner: "ps-rania", window: ["2027-02-08", "2027-03-09"], sw: "sw-ramadan-2027", stage: "proposal", status: "draft", planned: 610_000, requested: null, created: "2026-09-24", submitted: null, authority: null, objective: "Hydration through iftar: display-led, a lighter price-off and an iftar bundle", commitment: null }
];

const SEND_BACK_NOTE = "Display fee is above the Dunefresh rate card. Resubmit at AED 190,000 or below.";
const REJECT_NOTE = "An Eid rebate on the same range is already funded at Souqline. Not approved.";

function approvals(r: Row): ApprovalEntry[] {
  if (r.submitted === null) return [];
  const fundsAt = at(addDays(at(r.submitted), 3).slice(0, 10), "10:30");
  if (r.status === "pending_funds") return [];
  if (r.status === "sent_back") return [{ step: "funds", decision: "sent_back", byId: "ps-arjun", at: fundsAt, note: SEND_BACK_NOTE }];
  if (r.status === "rejected") return [{ step: "funds", decision: "rejected", byId: "ps-arjun", at: fundsAt, note: REJECT_NOTE }];
  const reduced = r.requested !== null && r.requested !== r.planned;
  const funds: ApprovalEntry = {
    step: "funds",
    decision: reduced ? "approved_with_note" : "approved",
    byId: "ps-arjun",
    at: fundsAt,
    note: reduced ? `Reduced from AED ${(r.requested ?? 0).toLocaleString("en-US")} to AED ${r.planned.toLocaleString("en-US")} to pace the envelope.` : null
  };
  if (r.status === "pending_authority" || r.authority === null) return [funds];
  return [funds, { step: "authority", decision: "approved", byId: r.authority, at: at(addDays(at(r.submitted), 5).slice(0, 10), "16:00"), note: null }];
}

function brandPrincipal(brandId: string): string {
  const b = brands.find((x) => x.id === brandId);
  if (b === undefined) throw new Error(`unknown brand ${brandId}`);
  return b.principalId;
}

export const promotionLines: PromotionLine[] = ROWS.flatMap((r) => buildLines(r.id));

export const promotions: Promotion[] = ROWS.map((r) => {
  const lines = promotionLines.filter((l) => l.promotionId === r.id);
  const agentDrafted = r.id === "PRM-2027-0007";
  return {
    id: r.id,
    name: r.name,
    principalId: brandPrincipal(r.brand),
    brandId: r.brand,
    partnerId: r.partner,
    envelopeId: r.env,
    ownerId: r.owner,
    seasonalWindowId: r.sw,
    start: at(r.window[0]),
    end: at(r.window[1]),
    stage: r.stage,
    status: r.status,
    origin: agentDrafted ? "agent" : "manual",
    sourceRecommendationId: agentDrafted ? "NCR-2026-0142" : null,
    objective: r.objective,
    successMetric: agentDrafted ? "Incremental cases over the Ramadan baseline" : "Incremental cases over baseline",
    partnerCommitment: r.commitment,
    proposalAgreedAt: r.submitted === null ? null : at(addDays(at(r.created), 7).slice(0, 10), "12:00"),
    storeIds: storeIdsOf(r.partner),
    mechanicIds: [...new Set(lines.map((l) => l.mechanicId))],
    plannedSpend: r.planned,
    requestedSpend: r.requested,
    submittedAt: r.submitted === null ? null : at(r.submitted, "09:30"),
    approvals: approvals(r),
    revision: 0,
    createdAt: agentDrafted ? at("2026-09-24", "02:40") : at(r.created, "09:00")
  };
});
```

- [ ] **Step 6: Verify**

Run: `npx vitest run src/seed && npx vitest run && npm run typecheck`
Expected: 15 passed in `src/seed` (7 masters + 8 promotions); 147 in total; typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add src/seed/money.ts src/seed/lines.ts src/seed/promotions.ts src/seed/promotions.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(seed): envelopes and 24 promotions across every stage, story numbers exact" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 6: Seed execution, sell-out and ERP invoices

**Files:**
- Create: `src/seed/execution.ts`, `src/seed/sellout.ts`, `src/seed/execution.test.ts`

**Interfaces:**
- Consumes: `hashString`, `mulberry32` (`@/lib/rng`); `addDays` (`@/lib/time`); `at`, `SEED` (`./constants`); `brands`, `categories`, `skus`, `policies` (`./masters`); `retailPartners`, `stores`, `storeIdsOf` (`./partners`); `promotionLines`, `promotions` (`./promotions`).
- Produces:
  - `src/seed/execution.ts`: `tradeTerms` (one per approved or closed promotion; id `TT-<yyyy-nnnn>`, e.g. `TT-2026-0152` status `sent`), `storeReadiness` (ids `RD-2026-0153-<store slug>`; 0153 has 5 unconfirmed stores and 2 short of ERP stock), `storeVisits` (ids `VS-<yyyy-nnnn>-<store slug>`; `VS-2026-0149-mirdif` scheduled today), `evidence` (ids `EV-<yyyy-nnnn>-<store slug>`)
  - `src/seed/sellout.ts`: `WEEK_STARTS` (52 Mondays, `2025-09-22` … `2026-09-14`), `FIRST_WEEK`, `STORY_SELL_OUT`, `buildSellOut(): SellOutWeek[]`, `buildErpInvoices(sellOut): ErpInvoice[]`, `sellOut` (3,744 rows), `erpInvoices` (117; ids `INV-<yyyymm>-<PAR>-<PRI>`, e.g. `INV-202607-PAL-HAL`)
  - Rule used everywhere: a week counts toward a window when its `weekStart` falls inside it (inclusive).

- [ ] **Step 1: Write the failing test `src/seed/execution.test.ts`**

`src/seed/execution.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "./constants";
import { evidence, storeReadiness, storeVisits, tradeTerms } from "./execution";
import { policies } from "./masters";
import { stores } from "./partners";
import { promotions } from "./promotions";
import { buildSellOut, erpInvoices, sellOut, WEEK_STARTS } from "./sellout";

const fullyVerified = (promotionId: string) => evidence.filter((e) => e.promotionId === promotionId && e.verdicts.every((v) => v.state === "pass"));
const storeName = (id: string) => stores.find((s) => s.id === id)?.name;
const units = (skuId: string, partnerId: string, from: string, to: string) =>
  sellOut.filter((r) => r.skuId === skuId && r.partnerId === partnerId && r.weekStart >= from && r.weekStart <= to).reduce((a, r) => a + r.units, 0);

function metres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

describe("seed execution", () => {
  it("proves Summer Chill display in 11 of 14 stores; Silicon Oasis, Motor City and Al Qusais have no photo and a missed visit", () => {
    const verified = fullyVerified("PRM-2026-0142");
    expect(verified).toHaveLength(11);
    expect(verified.map((e) => storeName(e.storeId))).toContain("Palmgate Al Barsha");
    const blocked = storeVisits.filter((v) => v.promotionId === "PRM-2026-0142" && v.status === "missed").map((v) => storeName(v.storeId));
    expect(blocked.sort()).toEqual(["Palmgate Al Qusais", "Palmgate Motor City", "Palmgate Silicon Oasis"]);
    expect(evidence.filter((e) => e.promotionId === "PRM-2026-0142")).toHaveLength(11);
  });
  it("shows Back to School Hair Care in market: 12 verified, 1 price issue, Mirdif not yet visited", () => {
    expect(fullyVerified("PRM-2026-0149")).toHaveLength(12);
    const issue = evidence.filter((e) => e.promotionId === "PRM-2026-0149" && e.verdicts.some((v) => v.state === "warn"));
    expect(issue.map((e) => storeName(e.storeId))).toEqual(["Palmgate Deira"]);
    const mirdif = storeVisits.find((v) => v.promotionId === "PRM-2026-0149" && v.storeId === "st-pg-mirdif");
    expect(mirdif?.status).toBe("scheduled");
    expect(evidence.some((e) => e.promotionId === "PRM-2026-0149" && e.storeId === "st-pg-mirdif")).toBe(false);
  });
  it("gives Joel three visits today", () => {
    const today = DEMO_DESIGN_NOW.slice(0, 10);
    expect(storeVisits.filter((v) => v.merchandiserId === "ps-joel" && v.scheduledFor.startsWith(today) && v.status === "scheduled")).toHaveLength(3);
  });
  it("keeps every geofence verdict consistent with the photo location", () => {
    const radius = policies[0].geofenceRadiusM;
    for (const e of evidence) {
      const s = stores.find((x) => x.id === e.storeId);
      if (s === undefined) throw new Error(e.storeId);
      expect(e.geofence === "inside").toBe(metres(e.lat, e.lng, s.lat, s.lng) <= radius);
    }
  });
  it("has terms for every approved promotion and readiness windows open for Autumn Crisps Display", () => {
    const decided = promotions.filter((p) => p.status === "approved" || p.status === "closed");
    expect(tradeTerms).toHaveLength(decided.length);
    expect(tradeTerms.find((t) => t.promotionId === "PRM-2026-0152")?.status).toBe("sent");
    const rd = storeReadiness.filter((r) => r.promotionId === "PRM-2026-0153");
    expect(rd).toHaveLength(14);
    expect(rd.filter((r) => r.confirmedQty === null)).toHaveLength(5);
    expect(rd.filter((r) => r.erpStockQty < r.plannedQty)).toHaveLength(2);
    for (const r of rd) expect(Date.parse(r.confirmBy)).toBeGreaterThan(Date.parse(DEMO_DESIGN_NOW));
  });
});

describe("seed sell-out and ERP", () => {
  it("has 52 Monday weeks for 24 SKUs × 3 partners, identical on every build", () => {
    expect(WEEK_STARTS[0]).toBe("2025-09-22T00:00:00+04:00");
    expect(WEEK_STARTS[51]).toBe("2026-09-14T00:00:00+04:00");
    for (const w of WEEK_STARTS) expect(new Date(Date.parse(w)).getUTCDay()).toBe(0); // Monday 00:00 Dubai is Sunday 20:00 UTC
    expect(sellOut).toHaveLength(3_744);
    expect(buildSellOut()).toEqual(sellOut);
  });
  it("hits the Summer Chill sell-through behind the claims exactly", () => {
    const pg = "rp-palmgate";
    expect(units("sku-hc-or15", pg, "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(14_200);
    expect(units("sku-hc-lm15", pg, "2026-07-01T00:00:00+04:00", "2026-07-14T00:00:00+04:00")).toBe(3_800);
    expect(units("sku-hc-lm15", pg, "2026-07-15T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(13_000);
    expect(units("sku-hc-ap15", pg, "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(12_500);
  });
  it("shows cannibalisation of the 1L range and a post-promo dip at Palmgate", () => {
    const avg = (skuId: string, from: string, to: string) => {
      const rows = sellOut.filter((r) => r.skuId === skuId && r.partnerId === "rp-palmgate" && r.weekStart >= from && r.weekStart <= to);
      return rows.reduce((a, r) => a + r.units, 0) / rows.length;
    };
    expect(avg("sku-hc-or1", "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBeLessThan(avg("sku-hc-or1", "2026-06-01T00:00:00+04:00", "2026-06-29T00:00:00+04:00"));
    expect(avg("sku-hc-or15", "2026-09-07T00:00:00+04:00", "2026-09-14T00:00:00+04:00")).toBeLessThan(avg("sku-hc-or15", "2026-05-04T00:00:00+04:00", "2026-06-29T00:00:00+04:00"));
  });
  it("invoices enough sell-in for the Summer Chill claims", () => {
    const sellIn = (skuId: string) => erpInvoices.filter((i) => i.partnerId === "rp-palmgate" && (i.invoiceDate.startsWith("2026-07") || i.invoiceDate.startsWith("2026-08"))).flatMap((i) => i.lines).filter((l) => l.skuId === skuId).reduce((a, l) => a + l.qty, 0);
    expect(sellIn("sku-hc-or15")).toBeGreaterThanOrEqual(14_200);
    expect(sellIn("sku-hc-lm15")).toBeGreaterThanOrEqual(16_800);
    expect(sellIn("sku-hc-ap15")).toBeGreaterThanOrEqual(12_500);
    expect(erpInvoices).toHaveLength(117);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/seed/execution.test.ts`
Expected: FAIL — `Failed to resolve import "./execution"`.

- [ ] **Step 3: Create `src/seed/execution.ts`**

Summer Chill: visits to Silicon Oasis, Motor City and Al Qusais are `missed` and have no photo; the other 11 stores (including Al Barsha) have AI-checked evidence with every verdict passing. Back to School Hair Care: Deira's photo shows the old price tag; Mirdif is on Joel's route today.

`src/seed/execution.ts`:
```ts
// Trade terms, stock readiness, store visits and shelf evidence for the promotions that reached those stages.
import type { Evidence, EvidenceVerdict, StoreReadiness, StoreVisit, TradeTerms } from "@/domain/types";
import { hashString, mulberry32 } from "@/lib/rng";
import { addDays } from "@/lib/time";
import { at } from "./constants";
import { retailPartners, stores, storeIdsOf } from "./partners";
import { promotionLines, promotions } from "./promotions";

const BRAND_HUE: Record<string, number> = { "br-halden-chill": 40, "br-halden-spring": 230, "br-orchard-crisps": 75, "br-orchard-bars": 55, "br-verdalia-botanics": 150, "br-verdalia-pure": 300 };
const TIER_QTY = { A: 1_200, B: 900, C: 600 } as const;

function promo(id: string) {
  const p = promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(`unknown promotion ${id}`);
  return p;
}
function store(id: string) {
  const s = stores.find((x) => x.id === id);
  if (s === undefined) throw new Error(`unknown store ${id}`);
  return s;
}
const pg = (slug: string) => `st-pg-${slug}`;

/** Field reps by territory. */
function merchandiserFor(storeId: string): string {
  const city = store(storeId).city;
  if (city === "Dubai") return "ps-joel";
  if (city === "Abu Dhabi" || city === "Al Ain") return "ps-imran";
  return "ps-priya";
}

// ── Trade terms ────────────────────────────────────────────────────────────────
const TERMS_PENDING: Record<string, { status: TradeTerms["status"]; on: string }> = {
  "PRM-2026-0152": { status: "sent", on: "2026-09-22" },
  "PRM-2026-0158": { status: "sent", on: "2026-09-10" },
  "PRM-2026-0161": { status: "draft", on: "2026-09-09" }
};

export const tradeTerms: TradeTerms[] = promotions
  .filter((p) => p.status === "approved" || p.status === "closed")
  .map((p) => {
    const pending = TERMS_PENDING[p.id];
    const partner = retailPartners.find((r) => r.id === p.partnerId);
    const lastApproval = p.approvals[p.approvals.length - 1]?.at ?? p.createdAt;
    const generatedAt = pending !== undefined ? at(pending.on, "11:00") : addDays(lastApproval, 1);
    const accepted = pending === undefined;
    return {
      id: `TT-${p.id.slice(4)}`,
      promotionId: p.id,
      partnerId: p.partnerId,
      language: "en+ar",
      status: pending?.status ?? "accepted",
      generatedAt,
      sentAt: pending?.status === "draft" ? null : generatedAt,
      acceptedAt: accepted ? addDays(generatedAt, 3) : null,
      acceptedById: accepted ? (partner?.contactId ?? null) : null,
      slotsCommitted: accepted ? p.partnerCommitment : null,
      erpOrderRef: accepted ? `SO-${p.id.slice(4)}` : null
    };
  });

// ── Stock readiness ────────────────────────────────────────────────────────────
function readinessFor(promotionId: string, opts: { checked: string; confirmBy: string; pending: string[]; short: string[]; received: boolean; receivedShort?: { storeId: string; qty: number } }): StoreReadiness[] {
  const p = promo(promotionId);
  return storeIdsOf(p.partnerId).map((storeId) => {
    const planned = TIER_QTY[store(storeId).tier];
    const confirmed = !opts.pending.includes(storeId);
    const receivedQty = opts.received ? planned - (opts.receivedShort?.storeId === storeId ? opts.receivedShort.qty : 0) : null;
    return {
      id: `RD-${promotionId.slice(4)}-${storeId.split("-").slice(2).join("-")}`,
      promotionId,
      storeId,
      plannedQty: planned,
      erpStockQty: opts.short.includes(storeId) ? planned - 180 : planned + 400,
      checkedAt: at(opts.checked, "08:00"),
      confirmBy: at(opts.confirmBy, "18:00"),
      confirmedQty: confirmed ? planned : null,
      confirmedAt: confirmed ? at(opts.checked, "15:00") : null,
      receivedQty,
      receivedAt: receivedQty === null ? null : addDays(at(opts.confirmBy, "10:00"), 3),
      redispatchRequested: opts.receivedShort?.storeId === storeId
    };
  });
}

export const storeReadiness: StoreReadiness[] = [
  ...readinessFor("PRM-2026-0142", { checked: "2026-06-17", confirmBy: "2026-06-24", pending: [], short: [], received: true, receivedShort: { storeId: pg("deira"), qty: 40 } }),
  ...readinessFor("PRM-2026-0149", { checked: "2026-08-10", confirmBy: "2026-08-17", pending: [], short: [], received: true }),
  ...readinessFor("PRM-2026-0153", { checked: "2026-09-20", confirmBy: "2026-09-27", pending: [pg("jvc"), pg("marina"), pg("al-nahda"), pg("al-ain"), pg("rak")], short: [pg("al-nahda"), pg("al-ain")], received: false })
];

// ── Visits and evidence ────────────────────────────────────────────────────────
interface ExecPlan {
  promotionId: string;
  storeIds: string[];
  /** First visit date; each further store is visited a day later (cycling over 5 days). */
  firstVisit: string;
  missed?: string[];
  today?: string[];
  priceIssue?: string[];
  noPhoto?: string[];
}

function skuCount(promotionId: string): number {
  return Math.max(1, new Set(promotionLines.filter((l) => l.promotionId === promotionId && l.skuId !== null).map((l) => l.skuId)).size);
}

function verdictsFor(promotionId: string, priceIssue: boolean): EvidenceVerdict[] {
  const n = skuCount(promotionId);
  return [
    { check: "display", state: "pass", label: "Display present" },
    { check: "skus", state: "pass", label: `SKUs ${n}/${n}` },
    priceIssue ? { check: "price", state: "warn", label: "Old price tag" } : { check: "price", state: "pass", label: "Promo price" }
  ];
}

export const storeVisits: StoreVisit[] = [];
export const evidence: Evidence[] = [];

const TODAY_TIMES = ["10:30", "12:30", "14:30"];

function execute(plan: ExecPlan): void {
  const p = promo(plan.promotionId);
  plan.storeIds.forEach((storeId, i) => {
    const s = store(storeId);
    const slug = storeId.split("-").slice(2).join("-");
    const visitId = `VS-${p.id.slice(4)}-${slug}`;
    const todayIdx = plan.today?.indexOf(storeId) ?? -1;
    const scheduledFor = todayIdx >= 0 ? at("2026-09-24", TODAY_TIMES[todayIdx % 3]) : addDays(at(plan.firstVisit, "10:00"), i % 5);
    const missed = plan.missed?.includes(storeId) ?? false;
    const done = !missed && todayIdx < 0;
    storeVisits.push({
      id: visitId,
      promotionId: p.id,
      storeId,
      merchandiserId: merchandiserFor(storeId),
      scheduledFor,
      status: missed ? "missed" : done ? "completed" : "scheduled",
      visitedAt: done ? scheduledFor : null,
      checklist: [
        { label: "Display built", done },
        { label: "Price tags checked", done },
        { label: "Photo captured", done }
      ],
      note: missed ? "Visit missed: store not reached on the planned day" : null
    });
    if (!done || (plan.noPhoto?.includes(storeId) ?? false)) return;
    const rnd = mulberry32(hashString(visitId));
    const priceIssue = plan.priceIssue?.includes(storeId) ?? false;
    evidence.push({
      id: `EV-${p.id.slice(4)}-${slug}`,
      visitId,
      promotionId: p.id,
      storeId,
      capturedAt: shiftMinutes(scheduledFor, 20),
      capturedBy: { kind: "field", personId: merchandiserFor(storeId) },
      lat: round6(s.lat + (rnd() - 0.5) * 0.0004),
      lng: round6(s.lng + (rnd() - 0.5) * 0.0004),
      geofence: "inside",
      photo: { kind: "illustration", seed: visitId, display: true, priceTag: priceIssue ? "old" : "promo", brandHue: BRAND_HUE[p.brandId] ?? 348 },
      verdicts: verdictsFor(p.id, priceIssue),
      source: "ai",
      aiConfidence: Math.round((0.9 + rnd() * 0.08) * 100) / 100,
      override: null
    });
  });
}

function shiftMinutes(iso: string, minutes: number): string {
  return addDays(iso, minutes / 1440);
}
function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

const PG = storeIdsOf("rp-palmgate");
const DF = storeIdsOf("rp-dunefresh");
const storesWithLines = (promotionId: string) => [...new Set(promotionLines.filter((l) => l.promotionId === promotionId && l.storeId !== null).map((l) => l.storeId as string))];

execute({ promotionId: "PRM-2026-0131", storeIds: storesWithLines("PRM-2026-0131"), firstVisit: "2026-07-02" });
execute({ promotionId: "PRM-2026-0133", storeIds: PG, firstVisit: "2026-07-02", missed: [pg("al-majaz")] });
execute({ promotionId: "PRM-2026-0135", storeIds: storesWithLines("PRM-2026-0135"), firstVisit: "2026-07-03" });
execute({ promotionId: "PRM-2026-0137", storeIds: PG, firstVisit: "2026-07-11" });
// Summer Chill: verified evidence in 11 of 14 stores; the evidence gate blocks Silicon Oasis, Motor City and Al Qusais.
execute({ promotionId: "PRM-2026-0142", storeIds: PG, firstVisit: "2026-07-03", missed: [pg("silicon-oasis"), pg("motor-city"), pg("al-qusais")] });
execute({ promotionId: "PRM-2026-0144", storeIds: storesWithLines("PRM-2026-0144"), firstVisit: "2026-08-11" });
execute({ promotionId: "PRM-2026-0147", storeIds: DF, firstVisit: "2026-08-18" });
execute({ promotionId: "PRM-2026-0149", storeIds: PG, firstVisit: "2026-08-25", today: [pg("mirdif")], priceIssue: [pg("deira")] });
execute({ promotionId: "PRM-2026-0151", storeIds: storeIdsOf("rp-souqline"), firstVisit: "2026-09-15", today: ["st-sq-al-quoz", "st-sq-ras-al-khor"] });
```

- [ ] **Step 4: Create `src/seed/sellout.ts`**

The Summer Chill SKUs at Palmgate are overwritten with exact totals (Orange 14,200 cases over the 9 window weeks; Lemon Mint 3,800 in the 2 weeks of 1–14 Jul and 13,000 in the 7 weeks of 15 Jul–31 Aug; Apple 12,500), so the claim lines in Task 7 match sell-through exactly. The 1L Chill range dips 12% in the window (cannibalisation) and the promoted SKUs dip 15% in the two weeks after it.

`src/seed/sellout.ts`:
```ts
// 52 weeks of weekly sell-out per SKU × retail partner, and simulated ERP sell-in invoices.
// Deterministic (mulberry32). The Summer Chill SKUs at Palmgate hit exact totals so the claim lines match.
import type { ErpInvoice, Promotion, PromotionLine, SellOutWeek, Sku } from "@/domain/types";
import { hashString, mulberry32 } from "@/lib/rng";
import { addDays } from "@/lib/time";
import { SEED, at } from "./constants";
import { brands, categories, skus } from "./masters";
import { retailPartners } from "./partners";
import { promotionLines, promotions } from "./promotions";

/** Mondays: 2025-09-22 … 2026-09-14 (the last complete week before DEMO_DESIGN_NOW). */
export const FIRST_WEEK = at("2025-09-22");
export const WEEK_STARTS: string[] = Array.from({ length: 52 }, (_, i) => addDays(FIRST_WEEK, i * 7));

const PARTNER_FACTOR: Record<string, number> = { "rp-palmgate": 1, "rp-dunefresh": 0.55, "rp-souqline": 0.8 };
const BASE_BY_CATEGORY: Record<string, number> = { "cat-juices": 1_000, "cat-water": 1_400, "cat-crisps": 1_600, "cat-bars": 700, "cat-hair": 320, "cat-body": 380 };
const SKU_TWEAK: Record<string, number> = { "sku-hc-lm15": 1.05, "sku-hc-ap15": 0.9, "sku-hc-or1": 0.8, "sku-hc-mg1": 0.7 };

/** Exact Palmgate totals (cases) behind claim DN-PG-2291 and the earlier DN-PG-2244. */
export const STORY_SELL_OUT: Array<{ skuId: string; from: string; to: string; units: number }> = [
  { skuId: "sku-hc-or15", from: at("2026-07-01"), to: at("2026-08-31"), units: 14_200 },
  { skuId: "sku-hc-lm15", from: at("2026-07-01"), to: at("2026-07-14"), units: 3_800 },
  { skuId: "sku-hc-lm15", from: at("2026-07-15"), to: at("2026-08-31"), units: 13_000 },
  { skuId: "sku-hc-ap15", from: at("2026-07-01"), to: at("2026-08-31"), units: 12_500 }
];
const STORY_SKUS = new Set(["sku-hc-or15", "sku-hc-lm15", "sku-hc-ap15"]);
const SUMMER_CHILL = { from: at("2026-07-01"), to: at("2026-08-31") };
const DIP_WEEKS = new Set([at("2026-09-07"), at("2026-09-14")]);

const inRange = (iso: string, from: string, to: string) => iso >= from && iso <= to;

function parentOf(sku: Sku): string {
  return categories.find((c) => c.id === sku.categoryId)?.parentId ?? "";
}

function seasonFactor(sku: Sku, week: string): number {
  const parent = parentOf(sku);
  const month = Number(week.slice(5, 7));
  let f = 1;
  if (parent === "cat-beverages" && month >= 6 && month <= 8) f *= 1.2;
  if (inRange(week, at("2026-02-16"), at("2026-03-16"))) f *= parent === "cat-snacks" ? 1.1 : 1.25;
  if (parent === "cat-snacks" && (inRange(week, at("2025-08-18"), at("2025-09-14")) || inRange(week, at("2026-08-17"), at("2026-09-13")))) f *= 1.12;
  if (inRange(week, at("2025-12-15"), at("2026-01-29"))) f *= 1.1;
  return f;
}

/** Other promotions that actually ran lift their promoted SKUs (price-off +20%, other mechanics +10%, display adds +10%). */
function promoLift(skuId: string, partnerId: string, week: string, ran: Promotion[], lines: PromotionLine[]): number {
  let lift = 1;
  for (const p of ran) {
    if (p.partnerId !== partnerId || !inRange(week, p.start, p.end)) continue;
    const own = lines.filter((l) => l.promotionId === p.id);
    const skuLine = own.find((l) => l.skuId === skuId);
    if (skuLine === undefined) continue;
    lift *= skuLine.mechanicId === "mech-price-off" ? 1.2 : 1.1;
    if (own.some((l) => l.mechanicId === "mech-display")) lift *= 1.1;
  }
  return lift;
}

/** Splits `total` over `n` weeks with gentle random weights; integers that sum exactly to total. */
function spread(total: number, n: number, rnd: () => number): number[] {
  const w = Array.from({ length: n }, () => 0.9 + rnd() * 0.2);
  const sw = w.reduce((a, b) => a + b, 0);
  const out = w.map((x) => Math.floor((total * x) / sw));
  out[n - 1] += total - out.reduce((a, b) => a + b, 0);
  return out;
}

export function buildSellOut(): SellOutWeek[] {
  const ran = promotions.filter((p) => p.id !== "PRM-2026-0142" && ["execute", "claim", "settle", "review", "closed"].includes(p.stage));
  const rows: SellOutWeek[] = [];
  for (const sku of skus) {
    for (const partner of retailPartners) {
      const rnd = mulberry32(SEED ^ hashString(`${sku.id}|${partner.id}`));
      const base = (BASE_BY_CATEGORY[sku.categoryId] ?? 500) * (SKU_TWEAK[sku.id] ?? 1) * (PARTNER_FACTOR[partner.id] ?? 1);
      const units = WEEK_STARTS.map((week) => {
        let u = base * seasonFactor(sku, week) * promoLift(sku.id, partner.id, week, ran, promotionLines) * (0.92 + rnd() * 0.16);
        if (partner.id === "rp-palmgate" && inRange(week, SUMMER_CHILL.from, SUMMER_CHILL.to) && sku.brandId === "br-halden-chill" && !STORY_SKUS.has(sku.id)) u *= 0.88; // 1L range cannibalised
        if (partner.id === "rp-palmgate" && STORY_SKUS.has(sku.id) && DIP_WEEKS.has(week)) u *= 0.85; // post-promo dip
        return Math.round(u);
      });
      if (partner.id === "rp-palmgate")
        for (const story of STORY_SELL_OUT.filter((s) => s.skuId === sku.id)) {
          const idx = WEEK_STARTS.map((w, i) => (inRange(w, story.from, story.to) ? i : -1)).filter((i) => i >= 0);
          spread(story.units, idx.length, rnd).forEach((u, k) => (units[idx[k]] = u));
        }
      WEEK_STARTS.forEach((weekStart, i) => rows.push({ id: `SO-${sku.id.slice(4)}-${partner.id.slice(3)}-${weekStart.slice(0, 10)}`, skuId: sku.id, partnerId: partner.id, weekStart, units: units[i] }));
    }
  }
  return rows;
}

/** One sell-in invoice per partner × principal × month, dated the 1st: 3% above that month's sell-out, rounded up to 10 cases. */
export function buildErpInvoices(sellOut: SellOutWeek[]): ErpInvoice[] {
  const months = [...new Set(WEEK_STARTS.map((w) => w.slice(0, 7)))];
  const sold = new Map<string, number>();
  for (const r of sellOut) {
    const key = `${r.skuId}|${r.partnerId}|${r.weekStart.slice(0, 7)}`;
    sold.set(key, (sold.get(key) ?? 0) + r.units);
  }
  const out: ErpInvoice[] = [];
  for (const partner of retailPartners)
    for (const principalId of ["pr-halden", "pr-orchardline", "pr-verdalia"]) {
      const own = skus.filter((s) => brands.find((b) => b.id === s.brandId)?.principalId === principalId);
      for (const month of months) {
        const lines = own.map((s) => ({ skuId: s.id, qty: Math.ceil(((sold.get(`${s.id}|${partner.id}|${month}`) ?? 0) * 1.03) / 10) * 10, unitPrice: s.listPrice }));
        out.push({ id: `INV-${month.replace("-", "")}-${partner.id.slice(3, 6).toUpperCase()}-${principalId.slice(3, 6).toUpperCase()}`, partnerId: partner.id, principalId, invoiceDate: at(`${month}-01`, "08:00"), lines });
      }
    }
  return out;
}

export const sellOut: SellOutWeek[] = buildSellOut();
export const erpInvoices: ErpInvoice[] = buildErpInvoices(sellOut);
```

- [ ] **Step 5: Verify**

Run: `npx vitest run src/seed && npx vitest run && npm run typecheck`
Expected: 24 passed in `src/seed`; 156 in total; typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/seed/execution.ts src/seed/sellout.ts src/seed/execution.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(seed): terms, readiness, visits, shelf evidence, 52 weeks of sell-out and ERP sell-in" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 7: Seed claims, disputes, settlements and claim packs (DN-PG-2291)

**Files:**
- Create: `src/seed/claims.ts`, `src/seed/settlements.ts`, `src/seed/claims.test.ts`

**Interfaces:**
- Consumes: `shiftIso`, `addDays` (`@/lib/time`); `at` (`./constants`); `evidence` (`./execution`); `retailPartners` (`./partners`); `promotionLines`, `promotions` (`./promotions`); `erpInvoices` (`./sellout`); `DISPUTE_STATUSES` (`@/domain/types`).
- Produces:
  - `src/seed/claims.ts`: `claims` (12), `claimLines` (ids `<claimId>-L<n>`), `matchResults` (one per line, id `MR-<lineId>`), `AGENT_SETTLED_CLAIMS: Set<string>`
  - `src/seed/settlements.ts`: `settlements` (14; overnight `STL-2026-0318`…`0323`, ERP posting `queued`), `creditNotes` (id `CN-2026-0<nnn+100>`, e.g. `CN-2026-0418`), `disputes` (5, one per board column: `DSP-2026-024` resolved, `-027` with retailer and past SLA, `-028` written off, `-029` responded on claim pack `CP-2026-013`, `-030` raised), `claimPacks` (`CP-2026-011` paid, `-012` confirmed, `-013` disputed, `-014` Summer Chill agent draft), `paymentConfirmations` (1)
  - **Forward references resolved in Task 8** (the integrity test there proves them): `matchResults[].agentRunId` uses `AR-EXC-<claimLineId>` for escalated lines and `AR-SET-<claimId>` for straight-through lines; `explanationId` uses `AI-MX-DN-PG-2291-L4` / `-L5`; `CP-2026-014.narrativeId` is `AI-CPN-CP-2026-014`.

- [ ] **Step 1: Write the failing test `src/seed/claims.test.ts`**

`src/seed/claims.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { DISPUTE_STATUSES, type ClaimLine } from "@/domain/types";
import { claimLines, claims, matchResults } from "./claims";
import { evidence } from "./execution";
import { promotionLines } from "./promotions";
import { claimPacks, creditNotes, disputes, paymentConfirmations, settlements } from "./settlements";

const line = (id: string) => claimLines.find((l) => l.id === id) as ClaimLine;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const OVERNIGHT_FROM = Date.parse("2026-09-23T18:00:00+04:00");
const DESIGN_NOW = Date.parse("2026-09-24T09:00:00+04:00");

describe("seed claims", () => {
  it("reads DN-PG-2291 as AED 468,200 in five lines", () => {
    const dn = claims.find((c) => c.id === "DN-PG-2291");
    const lines = claimLines.filter((l) => l.claimId === "DN-PG-2291");
    expect(dn).toMatchObject({ partnerId: "rp-palmgate", promotionId: "PRM-2026-0142", documentTotal: 468_200, language: "en+ar", status: "open" });
    expect(lines).toHaveLength(5);
    expect(sum(lines.map((l) => l.claimedAmount))).toBe(468_200);
  });
  it("has three price-off lines worth 277,400, accepted in full and settled straight through", () => {
    const priceOff = ["DN-PG-2291-L1", "DN-PG-2291-L2", "DN-PG-2291-L3"].map(line);
    expect(sum(priceOff.map((l) => l.claimedAmount))).toBe(277_400);
    for (const l of priceOff) expect(l.acceptedAmount).toBe(l.claimedAmount);
    const stl = settlements.find((s) => s.claimId === "DN-PG-2291");
    expect(stl).toMatchObject({ amount: 277_400, approvedBy: { kind: "agent", agent: "straight_through_settler" } });
    for (const l of priceOff) {
      const rate = promotionLines.find((p) => l.promotionLineIds.includes(p.id))?.unitRate ?? 0;
      expect(l.claimedQty * rate).toBe(l.claimedAmount);
    }
  });
  it("blocks 3 of 14 display stores (AED 36,000) and flags a 22,800 duplicate of DN-PG-2244: 58,800 disputable", () => {
    const display = line("DN-PG-2291-L4");
    expect(display).toMatchObject({ claimedAmount: 168_000, acceptedAmount: 0 });
    expect(display.storeIds).toHaveLength(14);
    const proven = new Set(evidence.filter((e) => e.promotionId === "PRM-2026-0142" && e.verdicts.every((v) => v.state === "pass")).map((e) => e.storeId));
    const blocked = display.storeIds.filter((s) => !proven.has(s));
    expect(blocked.sort()).toEqual(["st-pg-al-qusais", "st-pg-motor-city", "st-pg-silicon-oasis"]);
    expect(blocked.length * (display.claimedAmount / display.storeIds.length)).toBe(36_000);
    const dup = line("DN-PG-2291-L5");
    const original = line("DN-PG-2244-L1");
    expect(matchResults.find((m) => m.claimLineId === dup.id)?.duplicateOfLineId).toBe(original.id);
    expect([dup.retailerRef, dup.skuId, dup.claimedQty, dup.claimedAmount, dup.periodStart]).toEqual([original.retailerRef, original.skuId, original.claimedQty, original.claimedAmount, original.periodStart]);
    expect(36_000 + dup.claimedAmount).toBe(58_800);
  });
  it("shows the overnight work: 6 deductions read, 9 lines settled for AED 486,000, 2 escalated", () => {
    const overnight = claims.filter((c) => Date.parse(c.receivedAt) >= OVERNIGHT_FROM && Date.parse(c.receivedAt) < DESIGN_NOW);
    expect(overnight).toHaveLength(6);
    const bySettler = settlements.filter((s) => s.approvedBy.kind === "agent" && Date.parse(s.approvedAt) >= OVERNIGHT_FROM && Date.parse(s.approvedAt) < DESIGN_NOW);
    expect(sum(bySettler.map((s) => s.allocations.length))).toBe(9);
    expect(sum(bySettler.map((s) => s.amount))).toBe(486_000);
    const escalated = matchResults.filter((m) => m.agentDecision === "escalated" && overnight.some((c) => m.claimLineId.startsWith(c.id)));
    expect(escalated.map((m) => m.claimLineId)).toEqual(["DN-PG-2291-L4", "DN-PG-2291-L5"]);
  });
  it("keeps line decisions, settlements and credit notes consistent", () => {
    for (const l of claimLines) {
      expect(l.acceptedAmount + l.disputedAmount + l.recoveredAmount + l.writtenOffAmount).toBeLessThanOrEqual(l.claimedAmount);
      const settled = sum(settlements.flatMap((s) => s.allocations).filter((a) => a.lineId === l.id).map((a) => a.amount));
      expect(settled).toBeLessThanOrEqual(l.acceptedAmount);
    }
    for (const s of settlements) {
      expect(s.amount).toBe(sum(s.allocations.map((a) => a.amount)));
      expect(creditNotes.find((c) => c.id === s.creditNoteId)?.amount).toBe(s.amount);
    }
    for (const c of claims) {
      const lines = claimLines.filter((l) => l.claimId === c.id);
      const done = lines.every((l) => l.claimedAmount === l.acceptedAmount + l.recoveredAmount + l.writtenOffAmount && l.disputedAmount === 0);
      expect(c.status === "closed").toBe(done);
      expect(c.documentTotal).toBe(sum(lines.map((l) => l.claimedAmount)));
    }
    expect(matchResults).toHaveLength(claimLines.length);
  });
  it("fills every dispute board column, with open amounts matching their lines and one SLA already breached", () => {
    expect(new Set(disputes.map((d) => d.status))).toEqual(new Set(DISPUTE_STATUSES));
    for (const d of disputes.filter((x) => x.claimLineId !== null && (x.status === "raised" || x.status === "with_retailer" || x.status === "responded"))) expect(line(d.claimLineId as string).disputedAmount).toBe(d.amount);
    const breached = disputes.find((d) => d.id === "DSP-2026-027");
    expect(Date.parse(breached?.slaDueAt ?? "")).toBeLessThan(DESIGN_NOW);
  });
  it("has four claim packs; the Summer Chill pack is an agent draft and the paid pack has its payment", () => {
    expect(claimPacks.map((p) => p.status)).toEqual(["paid", "confirmed", "disputed", "draft"]);
    const draft = claimPacks.find((p) => p.id === "CP-2026-014");
    expect(draft).toMatchObject({ amount: null, draftedBy: { kind: "agent", agent: "principal_reporter" }, promotionIds: ["PRM-2026-0142"] });
    expect(paymentConfirmations[0].amount).toBe(claimPacks[0].amount);
    expect(claimPacks[0].amount).toBe(176_600);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/seed/claims.test.ts`
Expected: FAIL — `Failed to resolve import "./claims"`.

- [ ] **Step 3: Create `src/seed/claims.ts`**

Arithmetic to check while typing: DN-PG-2291 = 99,400 + 78,000 + 100,000 + 168,000 + 22,800 = 468,200; the three price-off lines = 277,400. The overnight settled lines = 277,400 + 48,300 + 30,600 + 28,000 + 26,400 + 34,500 + 40,800 = 486,000 over 9 lines.

`src/seed/claims.ts`:
```ts
// Downstream deductions and claims, their normalised lines and what each line was matched against.
import type { Claim, ClaimLine, MatchResult } from "@/domain/types";
import { shiftIso } from "@/lib/time";
import { at } from "./constants";
import { evidence } from "./execution";
import { retailPartners } from "./partners";
import { promotionLines, promotions } from "./promotions";
import { erpInvoices } from "./sellout";

type LineRow = {
  mech: string;
  sku?: string;
  stores?: string[];
  desc: string;
  ref: string;
  period: [string, string];
  qty: number;
  amount: number;
  accepted: number;
  disputed?: number;
  recovered?: number;
  writtenOff?: number;
  escalated?: boolean;
  duplicateOf?: string;
};
type ClaimRow = { id: string; promotionId: string; received: string; channel: Claim["channel"]; language: Claim["language"]; confidence: number; lines: LineRow[] };

const PG_ALL = ["al-barsha", "mirdif", "silicon-oasis", "motor-city", "al-qusais", "deira", "jvc", "marina", "al-nahda", "al-majaz", "khalifa-city", "al-reem", "al-ain", "rak"].map((s) => `st-pg-${s}`);
const df = (...slugs: string[]) => slugs.map((s) => `st-df-${s}`);
const JUL_AUG: [string, string] = ["2026-07-01", "2026-08-31"];

const CLAIM_ROWS: ClaimRow[] = [
  { id: "DF-CLM-0588", promotionId: "PRM-2026-0131", received: "2026-08-10T11:20", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-hs-500", desc: "Price-off Spring 500ml ×12", ref: "DF-0588-1", period: ["2026-07-01", "2026-07-31"], qty: 14_600, amount: 58_400, accepted: 58_400 },
    { mech: "price-off", sku: "sku-hs-15", desc: "Price-off Spring 1.5L ×6", ref: "DF-0588-2", period: ["2026-07-01", "2026-07-31"], qty: 19_400, amount: 58_200, accepted: 58_200 },
    { mech: "display", stores: df("jumeirah", "karama", "arabian-ranches", "al-warqa", "business-bay", "khalidiyah"), desc: "End-cap display, 6 stores", ref: "DF-0588-3", period: ["2026-07-01", "2026-07-31"], qty: 24, amount: 60_000, accepted: 60_000 }
  ] },
  { id: "DN-PG-2187", promotionId: "PRM-2026-0133", received: "2026-08-06T10:05", channel: "email_inbox", language: "en+ar", confidence: 0.95, lines: [
    { mech: "price-off", sku: "sku-oc-ss150", desc: "Price-off Crisps Sea Salt 150g", ref: "PG-PO-7702", period: ["2026-07-01", "2026-07-31"], qty: 19_500, amount: 58_500, accepted: 58_500 },
    { mech: "price-off", sku: "sku-oc-cl150", desc: "Price-off Crisps Chilli Lime 150g", ref: "PG-PO-7703", period: ["2026-07-01", "2026-07-31"], qty: 20_400, amount: 61_200, accepted: 61_200 },
    { mech: "display", stores: PG_ALL, desc: "Display support, 14 stores", ref: "PG-DS-7704", period: ["2026-07-01", "2026-07-31"], qty: 56, amount: 112_000, accepted: 104_000, recovered: 8_000, escalated: true },
    { mech: "flyer", desc: "Summer snack flyer", ref: "PG-FL-7705", period: ["2026-07-01", "2026-07-31"], qty: 1, amount: 8_000, accepted: 8_000 }
  ] },
  { id: "DN-PG-2244", promotionId: "PRM-2026-0142", received: "2026-08-11T09:40", channel: "email_inbox", language: "en+ar", confidence: 0.96, lines: [
    { mech: "price-off", sku: "sku-hc-lm15", desc: "Price-off Chill Lemon Mint 1.5L, 1–14 Jul", ref: "PG-PO-7731", period: ["2026-07-01", "2026-07-14"], qty: 3_800, amount: 22_800, accepted: 22_800 }
  ] },
  { id: "DF-CLM-0590", promotionId: "PRM-2026-0135", received: "2026-08-25T14:10", channel: "email_inbox", language: "en", confidence: 0.98, lines: [
    { mech: "price-off", sku: "sku-vp-oud", desc: "Price-off Pure Oud Body Wash", ref: "DF-0590-1", period: ["2026-07-01", "2026-08-15"], qty: 2_450, amount: 49_000, accepted: 49_000 },
    { mech: "loyalty", desc: "Loyalty co-op on member spend", ref: "DF-0590-2", period: ["2026-07-01", "2026-08-15"], qty: 267_200, amount: 33_400, accepted: 30_000, writtenOff: 3_400, escalated: true },
    { mech: "display", stores: df("jumeirah", "arabian-ranches", "business-bay", "khalidiyah", "al-khan"), desc: "Display, 5 stores", ref: "DF-0590-3", period: ["2026-07-01", "2026-08-15"], qty: 25, amount: 25_000, accepted: 25_000 }
  ] },
  { id: "DN-PG-2263", promotionId: "PRM-2026-0137", received: "2026-08-28T16:00", channel: "email_inbox", language: "en+ar", confidence: 0.93, lines: [
    { mech: "sampling", desc: "Sampling sessions", ref: "PG-SM-7790", period: ["2026-07-10", "2026-08-10"], qty: 30, amount: 33_000, accepted: 30_800, disputed: 2_200, escalated: true },
    { mech: "price-off", sku: "sku-ob-oh", desc: "Price-off Bars Oat & Honey", ref: "PG-PO-7791", period: ["2026-07-10", "2026-08-10"], qty: 4_150, amount: 37_350, accepted: 37_350 },
    { mech: "price-off", sku: "sku-ob-da", desc: "Price-off Bars Date & Almond", ref: "PG-PO-7792", period: ["2026-07-10", "2026-08-10"], qty: 4_600, amount: 41_400, accepted: 41_400 }
  ] },
  { id: "SQ-DN-3290", promotionId: "PRM-2026-0145", received: "2026-09-15T12:30", channel: "whatsapp_inbox", language: "en", confidence: 0.9, lines: [
    { mech: "foc", sku: "sku-hc-mg1", desc: "Free goods Chill Mango 1L", ref: "SQ-3290-1", period: ["2026-07-15", "2026-08-31"], qty: 2_400, amount: 96_000, accepted: 90_000, disputed: 6_000, escalated: true }
  ] },
  // Overnight: six deductions read by Claim Intake between 22:00 and 01:00.
  { id: "DN-PG-2291", promotionId: "PRM-2026-0142", received: "2026-09-23T22:14", channel: "email_inbox", language: "en+ar", confidence: 0.94, lines: [
    { mech: "price-off", sku: "sku-hc-or15", desc: "Price-off Chill Orange 1.5L", ref: "PG-PO-7810", period: JUL_AUG, qty: 14_200, amount: 99_400, accepted: 99_400 },
    { mech: "price-off", sku: "sku-hc-lm15", desc: "Price-off Chill Lemon Mint 1.5L, 15 Jul–31 Aug", ref: "PG-PO-7811", period: ["2026-07-15", "2026-08-31"], qty: 13_000, amount: 78_000, accepted: 78_000 },
    { mech: "price-off", sku: "sku-hc-ap15", desc: "Price-off Chill Apple 1.5L", ref: "PG-PO-7812", period: JUL_AUG, qty: 12_500, amount: 100_000, accepted: 100_000 },
    { mech: "display", stores: PG_ALL, desc: "Display support, gondola ends, 14 stores", ref: "PG-DS-7813", period: JUL_AUG, qty: 112, amount: 168_000, accepted: 0, escalated: true },
    { mech: "price-off", sku: "sku-hc-lm15", desc: "Price-off Chill Lemon Mint 1.5L, 1–14 Jul", ref: "PG-PO-7731", period: ["2026-07-01", "2026-07-14"], qty: 3_800, amount: 22_800, accepted: 0, escalated: true, duplicateOf: "DN-PG-2244-L1" }
  ] },
  { id: "DF-CLM-0612", promotionId: "PRM-2026-0147", received: "2026-09-23T23:02", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-hc-or15", desc: "Price-off Chill Orange 1.5L", ref: "DF-0612-1", period: ["2026-08-17", "2026-09-13"], qty: 6_900, amount: 48_300, accepted: 48_300 }
  ] },
  { id: "DF-CLM-0613", promotionId: "PRM-2026-0144", received: "2026-09-23T23:05", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-ob-oh", desc: "Price-off Bars Oat & Honey", ref: "DF-0613-1", period: ["2026-08-10", "2026-09-10"], qty: 3_400, amount: 30_600, accepted: 30_600 }
  ] },
  { id: "SQ-DN-3307", promotionId: "PRM-2026-0145", received: "2026-09-23T23:40", channel: "whatsapp_inbox", language: "en", confidence: 0.91, lines: [
    { mech: "qps", sku: "sku-hc-or15", desc: "Volume rebate Chill Orange 1.5L", ref: "SQ-3307-1", period: ["2026-07-15", "2026-08-31"], qty: 7_000, amount: 28_000, accepted: 28_000 },
    { mech: "qps", sku: "sku-hc-ap15", desc: "Volume rebate Chill Apple 1.5L", ref: "SQ-3307-2", period: ["2026-07-15", "2026-08-31"], qty: 6_600, amount: 26_400, accepted: 26_400 }
  ] },
  { id: "DF-CLM-0614", promotionId: "PRM-2026-0144", received: "2026-09-24T00:10", channel: "email_inbox", language: "en", confidence: 0.98, lines: [
    { mech: "display", stores: df("jumeirah", "karama", "business-bay", "al-khan", "khalidiyah"), desc: "Display, 5 stores", ref: "DF-0614-1", period: ["2026-08-10", "2026-09-10"], qty: 15, amount: 34_500, accepted: 34_500 }
  ] },
  { id: "DF-CLM-0615", promotionId: "PRM-2026-0147", received: "2026-09-24T00:12", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-hc-ap15", desc: "Price-off Chill Apple 1.5L", ref: "DF-0615-1", period: ["2026-08-17", "2026-09-13"], qty: 5_100, amount: 40_800, accepted: 40_800 }
  ] }
];

/** Claims whose lines the Straight-Through Settler settled (the rest were decided by an analyst). */
export const AGENT_SETTLED_CLAIMS = new Set(["DF-CLM-0588", "DN-PG-2187", "DN-PG-2244", "DN-PG-2263", "DN-PG-2291", "DF-CLM-0612", "DF-CLM-0613", "SQ-DN-3307", "DF-CLM-0614", "DF-CLM-0615"]);

function promo(id: string) {
  const p = promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(`unknown promotion ${id}`);
  return p;
}

function planLinesFor(promotionId: string, r: LineRow): string[] {
  const mechanicId = `mech-${r.mech}`;
  return promotionLines
    .filter((l) => l.promotionId === promotionId && l.mechanicId === mechanicId)
    .filter((l) => (r.sku !== undefined ? l.skuId === r.sku : r.stores !== undefined ? l.storeId !== null && r.stores.includes(l.storeId) : true))
    .map((l) => l.id);
}

export const claimLines: ClaimLine[] = CLAIM_ROWS.flatMap((c) =>
  c.lines.map((r, i) => ({
    id: `${c.id}-L${i + 1}`,
    claimId: c.id,
    lineNo: i + 1,
    promotionId: c.promotionId,
    promotionLineIds: planLinesFor(c.promotionId, r),
    mechanicId: `mech-${r.mech}`,
    skuId: r.sku ?? null,
    storeIds: r.stores ?? [],
    description: r.desc,
    retailerRef: r.ref,
    periodStart: at(r.period[0]),
    periodEnd: at(r.period[1]),
    claimedQty: r.qty,
    claimedAmount: r.amount,
    acceptedAmount: r.accepted,
    disputedAmount: r.disputed ?? 0,
    recoveredAmount: r.recovered ?? 0,
    writtenOffAmount: r.writtenOff ?? 0
  }))
);

const undecided = (l: ClaimLine) => l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;

export const claims: Claim[] = CLAIM_ROWS.map((c) => {
  const p = promo(c.promotionId);
  const partner = retailPartners.find((r) => r.id === p.partnerId);
  const lines = claimLines.filter((l) => l.claimId === c.id);
  const settledOut = lines.every((l) => undecided(l) === 0 && l.disputedAmount === 0);
  const [date, time] = c.received.split("T");
  return {
    id: c.id,
    partnerId: p.partnerId,
    principalId: p.principalId,
    promotionId: p.id,
    format: partner?.claimFormat ?? "pdf_deduction_note",
    language: c.language,
    channel: c.channel,
    sourceDocumentName: `${c.id}.${partner?.claimFormat === "excel_claim" ? "xlsx" : partner?.claimFormat === "scanned_image" ? "jpg" : "pdf"}`,
    receivedAt: at(date, time),
    documentTotal: lines.reduce((a, l) => a + l.claimedAmount, 0),
    intakeConfidence: c.confidence,
    intakeSource: "ai",
    status: settledOut ? "closed" : "open"
  };
});

function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endKey = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= endKey) return out;
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
}

const PHOTO_MECHANICS = new Set(["mech-display", "mech-sampling", "mech-listing"]);

export const matchResults: MatchResult[] = CLAIM_ROWS.flatMap((c) => {
  const p = promo(c.promotionId);
  return c.lines.map((r, i) => {
    const lineId = `${c.id}-L${i + 1}`;
    const line = claimLines.find((l) => l.id === lineId) as ClaimLine;
    const months = monthsBetween(line.periodStart, line.periodEnd);
    const erpInvoiceIds = line.skuId === null ? [] : erpInvoices.filter((inv) => inv.partnerId === p.partnerId && inv.principalId === p.principalId && months.includes(inv.invoiceDate.slice(0, 7))).map((inv) => inv.id);
    const evidenceIds = PHOTO_MECHANICS.has(line.mechanicId) ? evidence.filter((e) => e.promotionId === p.id && (line.storeIds.length === 0 || line.storeIds.includes(e.storeId))).map((e) => e.id) : [];
    const straight = r.escalated !== true && AGENT_SETTLED_CLAIMS.has(c.id);
    return {
      id: `MR-${lineId}`,
      claimLineId: lineId,
      matchedAt: shiftIso(at(c.received.split("T")[0], c.received.split("T")[1]), 40_000),
      promotionLineIds: line.promotionLineIds,
      erpInvoiceIds,
      evidenceIds,
      duplicateOfLineId: r.duplicateOf ?? null,
      agentDecision: r.escalated === true ? "escalated" : straight ? "straight_through" : null,
      agentRunId: r.escalated === true ? `AR-EXC-${lineId}` : straight ? `AR-SET-${c.id}` : null,
      explanationId: c.id === "DN-PG-2291" && r.escalated === true ? `AI-MX-${lineId}` : null
    };
  });
});
```

- [ ] **Step 4: Create `src/seed/settlements.ts`**

`src/seed/settlements.ts`:
```ts
// Disputes, settlements with their credit notes, and the upstream claim packs with payment.
import type { Actor, ClaimPack, CreditNote, Dispute, PaymentConfirmation, Settlement } from "@/domain/types";
import { addDays } from "@/lib/time";
import { at } from "./constants";
import { claimLines, claims } from "./claims";

const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const settler: Actor = { kind: "agent", agent: "straight_through_settler" };

type SettlementRow = [id: string, claimId: string, lines: Array<[lineNo: number, amount: number]>, by: Actor, on: string, time: string, posted: boolean];
const SETTLEMENT_ROWS: SettlementRow[] = [
  ["STL-2026-0301", "DF-CLM-0588", [[1, 58_400], [2, 58_200], [3, 60_000]], settler, "2026-08-11", "02:10", true],
  ["STL-2026-0302", "DN-PG-2187", [[1, 58_500], [2, 61_200], [4, 8_000]], settler, "2026-08-07", "02:20", true],
  ["STL-2026-0305", "DN-PG-2187", [[3, 104_000]], mariam, "2026-08-20", "11:00", true],
  ["STL-2026-0306", "DN-PG-2244", [[1, 22_800]], settler, "2026-08-12", "02:15", true],
  ["STL-2026-0309", "DF-CLM-0590", [[1, 49_000], [2, 30_000], [3, 25_000]], mariam, "2026-09-05", "10:00", true],
  ["STL-2026-0311", "DN-PG-2263", [[2, 37_350], [3, 41_400]], settler, "2026-08-29", "02:05", true],
  ["STL-2026-0312", "DN-PG-2263", [[1, 30_800]], mariam, "2026-09-09", "15:00", true],
  ["STL-2026-0314", "SQ-DN-3290", [[1, 90_000]], mariam, "2026-09-22", "12:00", true],
  // Overnight, Straight-Through Settler: 9 lines, AED 486,000. ERP postings still queued.
  ["STL-2026-0318", "DN-PG-2291", [[1, 99_400], [2, 78_000], [3, 100_000]], settler, "2026-09-24", "02:05", false],
  ["STL-2026-0319", "DF-CLM-0612", [[1, 48_300]], settler, "2026-09-24", "02:07", false],
  ["STL-2026-0320", "DF-CLM-0613", [[1, 30_600]], settler, "2026-09-24", "02:08", false],
  ["STL-2026-0321", "SQ-DN-3307", [[1, 28_000], [2, 26_400]], settler, "2026-09-24", "02:10", false],
  ["STL-2026-0322", "DF-CLM-0614", [[1, 34_500]], settler, "2026-09-24", "02:12", false],
  ["STL-2026-0323", "DF-CLM-0615", [[1, 40_800]], settler, "2026-09-24", "02:13", false]
];

const cnId = (settlementId: string) => `CN-2026-0${Number(settlementId.slice(-3)) + 100}`;
const partnerOf = (claimId: string) => claims.find((c) => c.id === claimId)?.partnerId ?? "";

export const settlements: Settlement[] = SETTLEMENT_ROWS.map(([id, claimId, lines, by, on, time, posted]) => {
  const allocations = lines.map(([n, amount]) => ({ lineId: `${claimId}-L${n}`, amount }));
  return {
    id,
    claimId,
    allocations,
    amount: allocations.reduce((a, x) => a + x.amount, 0),
    approvedBy: by,
    approvedAt: at(on, time),
    status: posted ? "posted" : "approved",
    erpPosting: posted ? "posted" : "queued",
    creditNoteId: cnId(id)
  };
});

export const creditNotes: CreditNote[] = settlements.map((s) => ({
  id: s.creditNoteId,
  settlementId: s.id,
  partnerId: partnerOf(s.claimId),
  amount: s.amount,
  issuedAt: addDays(s.approvedAt, 1 / 24),
  language: "en+ar",
  format: "e_invoice_style",
  status: "issued"
}));

function lineDispute(id: string, claimLineId: string, amount: number, reason: Dispute["reason"], status: Dispute["status"], raised: string, extra: Partial<Dispute> = {}): Dispute {
  const line = claimLines.find((l) => l.id === claimLineId);
  if (line === undefined) throw new Error(`unknown claim line ${claimLineId}`);
  const raisedAt = at(raised.split("T")[0], raised.split("T")[1]);
  return {
    id,
    claimId: line.claimId,
    claimLineId,
    claimPackId: null,
    partnerId: partnerOf(line.claimId),
    principalId: null,
    amount,
    storeIds: [],
    reason,
    status,
    raisedBy: mariam,
    raisedAt,
    slaDueAt: addDays(raisedAt, 10),
    letterId: null,
    thread: [{ at: raisedAt, actor: mariam, body: "Dispute raised with the supporting evidence attached.", evidenceId: null }],
    outcome: null,
    resolvedAt: null,
    ...extra
  };
}

export const disputes: Dispute[] = [
  lineDispute("DSP-2026-024", "DN-PG-2187-L3", 8_000, "missing_evidence", "resolved", "2026-08-07T10:00", {
    storeIds: ["st-pg-al-majaz"],
    outcome: { recovered: 8_000, accepted: 0, writtenOff: 0 },
    resolvedAt: at("2026-08-14", "13:00"),
    thread: [
      { at: at("2026-08-07", "10:00"), actor: mariam, body: "No display evidence for Palmgate Al Majaz and the planned visit was missed.", evidenceId: null },
      { at: at("2026-08-13", "09:20"), actor: { kind: "human", personId: "ps-faisal" }, body: "Accepted. The display was not built at Al Majaz.", evidenceId: null }
    ]
  }),
  lineDispute("DSP-2026-027", "DN-PG-2263-L1", 2_200, "over_claim", "with_retailer", "2026-09-10T10:30", {
    thread: [{ at: at("2026-09-10", "10:30"), actor: mariam, body: "30 sessions claimed; 28 were planned and evidenced.", evidenceId: null }]
  }),
  lineDispute("DSP-2026-028", "DF-CLM-0590-L2", 3_400, "price_mismatch", "written_off", "2026-08-26T09:00", {
    outcome: { recovered: 0, accepted: 0, writtenOff: 3_400 },
    resolvedAt: at("2026-09-05", "09:45"),
    thread: [
      { at: at("2026-08-26", "09:00"), actor: mariam, body: "Loyalty co-op claimed on AED 267,200 of member spend; the plan covers AED 240,000.", evidenceId: null },
      { at: at("2026-09-02", "16:10"), actor: { kind: "human", personId: "ps-ahmed" }, body: "Our loyalty report shows the higher spend. We cannot reissue it.", evidenceId: null },
      { at: at("2026-09-05", "09:45"), actor: { kind: "human", personId: "ps-arjun" }, body: "Write-off approved: below the recovery threshold.", evidenceId: null }
    ]
  }),
  {
    id: "DSP-2026-029",
    claimId: null,
    claimLineId: null,
    claimPackId: "CP-2026-013",
    partnerId: null,
    principalId: "pr-verdalia",
    amount: 25_000,
    storeIds: [],
    reason: "missing_evidence",
    status: "responded",
    raisedBy: { kind: "human", personId: "ps-lina" },
    raisedAt: at("2026-09-16", "11:00"),
    slaDueAt: at("2026-09-26", "11:00"),
    letterId: null,
    thread: [
      { at: at("2026-09-16", "11:00"), actor: { kind: "human", personId: "ps-lina" }, body: "Display photos are missing from the pack for two stores.", evidenceId: null },
      { at: at("2026-09-18", "14:30"), actor: mariam, body: "Photos for all five stores attached from the visit log.", evidenceId: null }
    ],
    outcome: null,
    resolvedAt: null
  },
  lineDispute("DSP-2026-030", "SQ-DN-3290-L1", 6_000, "over_claim", "raised", "2026-09-22T11:30", {
    thread: [{ at: at("2026-09-22", "11:30"), actor: mariam, body: "2,400 free cases claimed; 2,250 were planned.", evidenceId: null }]
  })
];

const settledFor = (promotionId: string) =>
  settlements.filter((s) => claims.find((c) => c.id === s.claimId)?.promotionId === promotionId).reduce((a, s) => a + s.amount, 0);

export const claimPacks: ClaimPack[] = [
  { id: "CP-2026-011", principalId: "pr-halden", promotionIds: ["PRM-2026-0131"], cadence: "per_promotion", periodStart: at("2026-07-01"), periodEnd: at("2026-07-31"), amount: settledFor("PRM-2026-0131"), status: "paid", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-08-12", "03:00"), submittedAt: at("2026-08-18", "10:00"), confirmedAt: at("2026-08-25", "15:00"), confirmedById: "ps-daniel", statementNo: "SOA-2026-011", narrativeId: null },
  { id: "CP-2026-012", principalId: "pr-orchardline", promotionIds: ["PRM-2026-0133"], cadence: "monthly", periodStart: at("2026-07-01"), periodEnd: at("2026-07-31"), amount: settledFor("PRM-2026-0133"), status: "confirmed", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-08-21", "03:00"), submittedAt: at("2026-08-24", "10:00"), confirmedAt: at("2026-09-03", "12:00"), confirmedById: "ps-claire", statementNo: "SOA-2026-012", narrativeId: null },
  { id: "CP-2026-013", principalId: "pr-verdalia", promotionIds: ["PRM-2026-0135"], cadence: "per_promotion", periodStart: at("2026-07-01"), periodEnd: at("2026-08-15"), amount: settledFor("PRM-2026-0135"), status: "disputed", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-09-06", "03:00"), submittedAt: at("2026-09-08", "10:00"), confirmedAt: null, confirmedById: null, statementNo: null, narrativeId: null },
  { id: "CP-2026-014", principalId: "pr-halden", promotionIds: ["PRM-2026-0142"], cadence: "per_promotion", periodStart: at("2026-07-01"), periodEnd: at("2026-08-31"), amount: null, status: "draft", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-09-24", "03:10"), submittedAt: null, confirmedAt: null, confirmedById: null, statementNo: null, narrativeId: "AI-CPN-CP-2026-014" }
];

export const paymentConfirmations: PaymentConfirmation[] = [
  { id: "PAY-2026-011", claimPackId: "CP-2026-011", amount: settledFor("PRM-2026-0131"), reference: "HB-PAY-88410", paidAt: at("2026-09-10", "12:00"), proofDocumentName: "HB-PAY-88410.pdf", recordedById: "ps-mariam" }
];
```

- [ ] **Step 5: Verify**

Run: `npx vitest run src/seed && npx vitest run && npm run typecheck`
Expected: 31 passed in `src/seed`; 163 in total; typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/seed/claims.ts src/seed/settlements.ts src/seed/claims.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(seed): deductions, claim lines, matches, disputes, settlements and claim packs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 8: Seed learning, agent runs, activity, world assembly, integrity and story invariants

**Files:**
- Create: `src/seed/learning.ts`, `src/seed/agents.ts`, `src/seed/world.ts`, `src/seed/integrity.ts`, `src/seed/integrity.test.ts`, `src/seed/story.test.ts`

**Interfaces:**
- Consumes: every seed module from Tasks 4–7; `shiftIso`, `CANONICAL_ISO` (`@/lib/time`); `COLLECTION_KEYS`, `RECORD_KIND_COLLECTION`, `AGENT_KEYS`, `COMMITTING_STATUSES`, `World` (`@/domain/types`).
- Produces:
  - `src/seed/learning.ts`: `scorecards` (5; `SC-PRM-2026-0142` draft with verdict `AI-RV-SC-PRM-2026-0142`), `nextCycleRecommendations` (`NCR-2026-0142` → `PRM-2027-0007`, run `AR-NCP-PRM-2026-0142`), `aiOutputs` (7, state `ready`, no absolute dates)
  - `src/seed/agents.ts`: `agentRuns` (37, sorted by time; ids `AR-INT-<claimId>`, `AR-SET-<claimId>`, `AR-EXC-<claimLineId>`, `AR-PRP-<claimPackId>`, `AR-NCP-PRM-2026-0142`, `AR-BG-PRM-2027-0007`, `AR-EC-PRM-2026-0149`, `AR-EC-PRM-2026-0151`, `AR-DS-PRM-2026-0153`), `activity` (ids `ACT-0001`…, time order)
  - `src/seed/world.ts`: `buildSeedWorld(): World` — a fresh deep copy on every call, **not yet shifted**
  - `src/seed/integrity.ts`: `integrityErrors(w: World): string[]` — duplicate ids and every unresolved foreign key (messages like `line PRM-2026-0142-L1 → skus/sku-missing`); reused by the services tests

- [ ] **Step 1: Write the failing tests `src/seed/integrity.test.ts` and `src/seed/story.test.ts`**

`src/seed/integrity.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS } from "@/domain/types";
import { CANONICAL_ISO } from "@/lib/time";
import { integrityErrors } from "./integrity";
import { buildSeedWorld } from "./world";

describe("seed world integrity", () => {
  it("resolves every foreign key and has unique ids", () => {
    expect(integrityErrors(buildSeedWorld())).toEqual([]);
  });
  it("catches a dangling reference", () => {
    const w = buildSeedWorld();
    w.promotionLines[0].skuId = "sku-missing";
    expect(integrityErrors(w)).toEqual([`line ${w.promotionLines[0].id} → skus/sku-missing`]);
  });
  it("stores every date in canonical Dubai form", () => {
    const bad: string[] = [];
    const walk = (v: unknown, path: string): void => {
      if (typeof v === "string") {
        if (/^\d{4}-\d{2}-\d{2}/.test(v) && !CANONICAL_ISO.test(v)) bad.push(`${path}=${v}`);
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (v !== null && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    };
    walk(buildSeedWorld(), "world");
    expect(bad).toEqual([]);
  });
  it("fills every collection except AI conversations", () => {
    const w = buildSeedWorld();
    for (const k of COLLECTION_KEYS) if (k !== "aiConversations") expect(w[k].length, k).toBeGreaterThan(0);
  });
  it("hands out fresh copies", () => {
    const a = buildSeedWorld();
    a.promotions[0].name = "changed";
    expect(buildSeedWorld().promotions[0].name).not.toBe("changed");
  });
});
```

`src/seed/story.test.ts`:
```ts
// Story invariants: the numbers STORYLINE.md promises, asserted on the assembled seed world.
import { describe, expect, it } from "vitest";
import { AGENT_KEYS, COMMITTING_STATUSES } from "@/domain/types";
import { buildSeedWorld } from "./world";

const w = buildSeedWorld();
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const promo = (id: string) => w.promotions.find((p) => p.id === id);
const spendBy = (promotionId: string, mechanicId: string) => sum(w.promotionLines.filter((l) => l.promotionId === promotionId && l.mechanicId === mechanicId).map((l) => l.plannedSpend));
const OVERNIGHT = [Date.parse("2026-09-23T18:00:00+04:00"), Date.parse("2026-09-24T09:00:00+04:00")];
const overnight = (iso: string) => Date.parse(iso) >= OVERNIGHT[0] && Date.parse(iso) < OVERNIGHT[1];

describe("story invariants", () => {
  it("Thread 1: Summer Chill, Halden × Palmgate, 1 Jul – 31 Aug, 14 stores, AED 420,000", () => {
    expect(promo("PRM-2026-0142")).toMatchObject({ name: "Summer Chill", principalId: "pr-halden", partnerId: "rp-palmgate", plannedSpend: 420_000, stage: "claim" });
    expect(promo("PRM-2026-0142")?.storeIds).toHaveLength(14);
    expect([spendBy("PRM-2026-0142", "mech-price-off"), spendBy("PRM-2026-0142", "mech-display")]).toEqual([252_000, 168_000]);
  });
  it("Act 2: DN-PG-2291 = 468,200; 277,400 settled straight through; 36,000 gated; 22,800 duplicate", () => {
    const lines = w.claimLines.filter((l) => l.claimId === "DN-PG-2291");
    expect(sum(lines.map((l) => l.claimedAmount))).toBe(468_200);
    expect(sum(w.settlements.filter((s) => s.claimId === "DN-PG-2291").map((s) => s.amount))).toBe(277_400);
    const proven = new Set(w.evidence.filter((e) => e.promotionId === "PRM-2026-0142" && e.verdicts.every((v) => v.state === "pass")).map((e) => e.storeId));
    const display = lines.find((l) => l.mechanicId === "mech-display");
    expect((display?.storeIds.filter((s) => !proven.has(s)).length ?? 0) * 12_000).toBe(36_000);
    expect(w.matchResults.find((m) => m.duplicateOfLineId === "DN-PG-2244-L1")?.claimLineId).toBe("DN-PG-2291-L5");
    expect(lines.find((l) => l.id === "DN-PG-2291-L5")?.claimedAmount).toBe(22_800);
  });
  it("Act 1: overnight, Claim Intake read 6 deductions; the Settler settled 9 lines (AED 486K); 2 went to the exception queue", () => {
    const runs = w.agentRuns.filter((r) => overnight(r.at));
    expect(runs.filter((r) => r.agent === "claim_intake")).toHaveLength(6);
    const settler = runs.filter((r) => r.agent === "straight_through_settler");
    expect(sum(settler.map((r) => r.recordsTouched.filter((t) => t.kind === "claimLine").length))).toBe(9);
    const settledIds = new Set(settler.flatMap((r) => r.recordsTouched.filter((t) => t.kind === "settlement").map((t) => t.id)));
    expect(sum(w.settlements.filter((s) => settledIds.has(s.id)).map((s) => s.amount))).toBe(486_000);
    expect(runs.filter((r) => r.agent === "exception_worker" && r.outcome === "escalated")).toHaveLength(2);
  });
  it("Thread 2: Ramadan Hydration 2027 is the Next-Cycle Planner's draft, ~610,000, taking Halden FY27 H1 to 97%", () => {
    const rh = promo("PRM-2027-0007");
    expect(rh).toMatchObject({ status: "draft", origin: "agent", plannedSpend: 610_000, sourceRecommendationId: "NCR-2026-0142" });
    const rec = w.nextCycleRecommendations.find((r) => r.id === "NCR-2026-0142");
    for (const m of rec?.proposedMix ?? []) expect(spendBy("PRM-2027-0007", m.mechanicId)).toBe(m.plannedSpend);
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    const committed = sum(w.promotions.filter((p) => p.envelopeId === env?.id && COMMITTING_STATUSES.includes(p.status)).map((p) => p.plannedSpend));
    expect([env?.cap, committed, committed + (rh?.plannedSpend ?? 0)]).toEqual([2_400_000, 1_720_000, 2_330_000]);
    expect(Math.round(((committed + 610_000) / 2_400_000) * 100)).toBe(97);
  });
  it("Act 7: Palmgate requests have historically run 18% above what was approved", () => {
    const decided = w.promotions.filter((p) => p.partnerId === "rp-palmgate" && (p.status === "approved" || p.status === "closed"));
    expect(sum(decided.map((p) => p.requestedSpend ?? 0)) / sum(decided.map((p) => p.plannedSpend))).toBeCloseTo(1.18, 6);
  });
  it("puts all eight agents on stage with about thirty runs", () => {
    expect(w.agentRuns.length).toBeGreaterThanOrEqual(30);
    expect(new Set(w.agentRuns.map((r) => r.agent))).toEqual(new Set(AGENT_KEYS));
  });
  it("stores AI outputs as ready texts with no absolute dates", () => {
    for (const o of w.aiOutputs) {
      expect(o.state).toBe("ready");
      expect(o.text).not.toMatch(/\b20\d\d\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/);
    }
  });
  it("keeps the activity log append-only in time order", () => {
    const times = w.activity.map((a) => a.at);
    expect([...times].sort()).toEqual(times);
    expect(w.activity.length).toBeGreaterThan(100);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/seed/integrity.test.ts src/seed/story.test.ts`
Expected: FAIL — `Failed to resolve import "./integrity"` / `"./world"`.

- [ ] **Step 3: Create `src/seed/learning.ts`**

`src/seed/learning.ts`:
```ts
// Reviews, the Next-Cycle Planner's recommendation and the AI texts the storyline shows (stored, state "ready").
// AI texts never contain absolute dates, so they stay true after the world is shifted to today.
import type { AiOutput, NextCycleRecommendation, Scorecard } from "@/domain/types";
import { at } from "./constants";

export const scorecards: Scorecard[] = [
  { id: "SC-PRM-2026-0131", promotionId: "PRM-2026-0131", status: "final", createdAt: at("2026-08-20", "03:00"), finalisedAt: at("2026-09-02", "11:00"), finalisedById: "ps-omar", verdictId: null },
  { id: "SC-PRM-2026-0133", promotionId: "PRM-2026-0133", status: "final", createdAt: at("2026-08-22", "03:00"), finalisedAt: at("2026-09-05", "11:00"), finalisedById: "ps-rania", verdictId: null },
  { id: "SC-PRM-2026-0135", promotionId: "PRM-2026-0135", status: "final", createdAt: at("2026-09-06", "03:00"), finalisedAt: at("2026-09-12", "11:00"), finalisedById: "ps-omar", verdictId: null },
  { id: "SC-PRM-2026-0137", promotionId: "PRM-2026-0137", status: "draft", createdAt: at("2026-09-15", "03:00"), finalisedAt: null, finalisedById: null, verdictId: null },
  { id: "SC-PRM-2026-0142", promotionId: "PRM-2026-0142", status: "draft", createdAt: at("2026-09-24", "02:30"), finalisedAt: null, finalisedById: null, verdictId: "AI-RV-SC-PRM-2026-0142" }
];

export const nextCycleRecommendations: NextCycleRecommendation[] = [
  {
    id: "NCR-2026-0142",
    scorecardId: "SC-PRM-2026-0142",
    sourcePromotionId: "PRM-2026-0142",
    createdPromotionId: "PRM-2027-0007",
    createdAt: at("2026-09-24", "02:40"),
    agentRunId: "AR-NCP-PRM-2026-0142",
    proposedMix: [
      { mechanicId: "mech-display", plannedSpend: 252_000, reason: "Display support outperformed price-off at hypermarkets" },
      { mechanicId: "mech-price-off", plannedSpend: 198_000, reason: "A lighter price-off protects margin" },
      { mechanicId: "mech-foc", plannedSpend: 160_000, reason: "An iftar bundle targets the evening basket" }
    ],
    rationaleId: "AI-NCR-NCR-2026-0142"
  }
];

const MODEL = "gemini-3.8-flash";

export const aiOutputs: AiOutput[] = [
  {
    id: "AI-EXN-DN-PG-2291", kind: "claim_extraction_note", recordRef: { kind: "claim", id: "DN-PG-2291" }, tag: "AI", state: "ready", model: MODEL, basis: "deduction note PDF, English and Arabic", generatedAt: at("2026-09-23", "22:15"),
    text: "Read 5 lines from a bilingual deduction note. The header total of AED 468,200 matches the sum of the lines. The promotion was identified from the Palmgate reference and the claim period.", textAr: null
  },
  {
    id: "AI-MX-DN-PG-2291-L4", kind: "match_explanation", recordRef: { kind: "claimLine", id: "DN-PG-2291-L4" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "plan, visit log and shelf evidence", generatedAt: at("2026-09-24", "02:20"),
    text: "Display support is claimed for 14 stores at AED 12,000 each. Verified shelf photos exist for 11 stores. Silicon Oasis, Motor City and Al Qusais have no photo and their planned visits were missed, so the evidence gate holds AED 36,000.", textAr: null
  },
  {
    id: "AI-MX-DN-PG-2291-L5", kind: "match_explanation", recordRef: { kind: "claimLine", id: "DN-PG-2291-L5" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "earlier deductions from Palmgate", generatedAt: at("2026-09-24", "02:21"),
    text: "This line repeats Palmgate reference PG-PO-7731: the same SKU, the same 3,800 cases and the same AED 22,800 already deducted on DN-PG-2244 and settled. It is a duplicate.", textAr: null
  },
  {
    id: "AI-NCR-NCR-2026-0142", kind: "next_cycle_rationale", recordRef: { kind: "recommendation", id: "NCR-2026-0142" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "Summer Chill review and the Halden FY27 H1 envelope", generatedAt: at("2026-09-24", "02:40"),
    text: "Display support returned more incremental cases per dirham than price-off at Palmgate in Summer Chill, so this draft moves spend into display. The price-off drops to about 10% to protect margin, and an iftar bundle with free Mango 1L targets the evening basket. Two stores have no last-cycle history and no target yet.", textAr: null
  },
  {
    id: "AI-RLN-PRM-2027-0007", kind: "reallocation_note", recordRef: { kind: "promotion", id: "PRM-2027-0007" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "envelope position and committed lines", generatedAt: at("2026-09-24", "02:42"),
    text: "This plan takes the Halden FY27 H1 envelope to 97% of its cap. The New Year flyer at Dunefresh has the lowest expected return of the committed lines; moving AED 40,000 from it keeps the envelope below 96%.", textAr: null
  },
  {
    id: "AI-RV-SC-PRM-2026-0142", kind: "review_verdict", recordRef: { kind: "scorecard", id: "SC-PRM-2026-0142" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "sell-out baseline, claims and evidence", generatedAt: at("2026-09-24", "02:30"),
    text: "Provisional: the lift was real but uneven. Display stores beat price-off-only stores, the 1L range lost some volume to the promoted 1.5L range, and sales dipped for two weeks afterwards. Continue display at hypermarkets, reduce the price-off depth, start a bundle mechanic.", textAr: null
  },
  {
    id: "AI-CPN-CP-2026-014", kind: "claim_pack_narrative", recordRef: { kind: "claimPack", id: "CP-2026-014" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "plan, settlements and shelf evidence", generatedAt: at("2026-09-24", "03:10"),
    text: "Summer Chill: AED 420,000 planned across price-off and display support in 14 Palmgate stores. Price-off is settled against sell-out. Display proof covers 11 stores; 3 stores are in dispute with the retailer.", textAr: null
  }
];
```

- [ ] **Step 4: Create `src/seed/agents.ts`**

Runs are derived from the claim, settlement and pack records so they can never disagree with them. The overnight window (23 Sep 18:00 – 24 Sep 09:00) holds 20 runs: 6 Claim Intake, 6 Settler, 2 Exception Worker, 1 Principal Reporter, 1 Next-Cycle Planner, 1 Budget Guardian, 2 Evidence Chaser, 1 Deadline Shepherd.

`src/seed/agents.ts`:
```ts
// Agent Run records (the overnight work and earlier runs) and the append-only activity log, derived from the seed records.
import type { ActivityEntry, Actor, AgentRun, RecordRef } from "@/domain/types";
import { shiftIso } from "@/lib/time";
import { at } from "./constants";
import { AGENT_SETTLED_CLAIMS, claimLines, claims, matchResults } from "./claims";
import { promotions } from "./promotions";
import { claimPacks, disputes, settlements } from "./settlements";

const MODEL = "gemini-3.8-flash";
const HOUR = 3_600_000;
const ref = (kind: RecordRef["kind"], id: string): RecordRef => ({ kind, id });
const linesOf = (claimId: string) => claimLines.filter((l) => l.claimId === claimId);

function run(r: Omit<AgentRun, "undoneAt" | "idempotencyKey" | "model" | "tokens" | "escalatedTo"> & Partial<Pick<AgentRun, "model" | "tokens" | "escalatedTo">>): AgentRun {
  return { undoneAt: null, idempotencyKey: `${r.agent}:${r.recordsTouched[0]?.id ?? r.id}`, model: null, tokens: null, escalatedTo: null, ...r };
}

const intakeRuns: AgentRun[] = claims.map((c) =>
  run({
    id: `AR-INT-${c.id}`,
    agent: "claim_intake",
    trigger: { kind: "event", event: "document.received" },
    inputs: { document: c.sourceDocumentName, partnerId: c.partnerId },
    actions: [`Read ${linesOf(c.id).length} lines`, `Linked ${c.promotionId ?? "no promotion"}`, "Started matching"],
    recordsTouched: [ref("claim", c.id), ...linesOf(c.id).map((l) => ref("claimLine", l.id))],
    policyApplied: { minExtractionConfidence: 0.85 },
    confidence: c.intakeConfidence,
    outcome: "done",
    undo: { kind: "void_claim", target: ref("claim", c.id) },
    model: MODEL,
    tokens: 1_200 + linesOf(c.id).length * 900,
    at: shiftIso(c.receivedAt, 60_000),
    note: `Read ${c.sourceDocumentName} into ${linesOf(c.id).length} lines`
  })
);

const settlerRuns: AgentRun[] = claims
  .filter((c) => AGENT_SETTLED_CLAIMS.has(c.id))
  .map((c) => {
    const s = settlements.find((x) => x.claimId === c.id && x.approvedBy.kind === "agent");
    if (s === undefined) throw new Error(`no agent settlement for ${c.id}`);
    return run({
      id: `AR-SET-${c.id}`,
      agent: "straight_through_settler",
      trigger: { kind: "event", event: "line.matched" },
      inputs: { claimId: c.id, lines: s.allocations.length },
      actions: [`Settled ${s.allocations.length} lines`, `Drafted credit note ${s.creditNoteId}`, "Queued the ERP posting"],
      recordsTouched: [...s.allocations.map((a) => ref("claimLine", a.lineId)), ref("settlement", s.id), ref("creditNote", s.creditNoteId)],
      policyApplied: { minConfidence: 0.9, valueLimit: 150_000, evidenceGate: true },
      confidence: 0.96,
      outcome: "done",
      undo: { kind: "reverse_settlement", target: ref("settlement", s.id) },
      at: s.approvedAt,
      note: `Settled AED ${s.amount.toLocaleString("en-US")} straight through`
    });
  });

const exceptionRuns: AgentRun[] = matchResults
  .filter((m) => m.agentDecision === "escalated")
  .map((m) => {
    const duplicate = m.duplicateOfLineId !== null;
    return run({
      id: `AR-EXC-${m.claimLineId}`,
      agent: "exception_worker",
      trigger: { kind: "event", event: "line.failed_match" },
      inputs: { claimLineId: m.claimLineId },
      actions: duplicate ? [`Found duplicate of ${m.duplicateOfLineId}`, "Wrote a reasoned note"] : ["Re-checked with widened tolerance", "Still unresolved", "Wrote a reasoned note"],
      recordsTouched: [ref("claimLine", m.claimLineId)],
      policyApplied: { widenedTolerancePct: 0.03 },
      confidence: duplicate ? 0.99 : 0.62,
      outcome: "escalated",
      escalatedTo: "claims",
      undo: { kind: "reopen_line", target: ref("claimLine", m.claimLineId) },
      model: MODEL,
      tokens: 900,
      at: shiftIso(m.matchedAt, 4 * HOUR),
      note: duplicate ? "Duplicate line escalated to the Claims Analyst" : "Unresolved line escalated to the Claims Analyst"
    });
  });

const reporterRuns: AgentRun[] = claimPacks.map((p) =>
  run({
    id: `AR-PRP-${p.id}`,
    agent: "principal_reporter",
    trigger: { kind: "event", event: "execution.completed" },
    inputs: { principalId: p.principalId, promotions: p.promotionIds.length },
    actions: ["Built spend by mechanic", "Collected the evidence gallery", "Drafted the pack"],
    recordsTouched: [ref("claimPack", p.id)],
    policyApplied: { minEvidenceCoverage: 0.9 },
    confidence: null,
    outcome: "done",
    escalatedTo: "claims",
    undo: { kind: "discard_draft", target: ref("claimPack", p.id) },
    model: MODEL,
    tokens: 2_400,
    at: p.draftedAt,
    note: `Drafted claim pack ${p.id} for the Claims Analyst to submit`
  })
);

const storyRuns: AgentRun[] = [
  run({
    id: "AR-NCP-PRM-2026-0142", agent: "next_cycle_planner", trigger: { kind: "event", event: "review.opened" }, inputs: { sourcePromotionId: "PRM-2026-0142", envelopeId: "env-hal-fy27h1" },
    actions: ["Ranked mechanics by return", "Fitted the mix inside the envelope and the Ramadan window", "Created draft PRM-2027-0007"],
    recordsTouched: [ref("promotion", "PRM-2027-0007"), ref("recommendation", "NCR-2026-0142"), ref("scorecard", "SC-PRM-2026-0142")], policyApplied: { maxEnvelopeShare: 0.3 }, confidence: 0.81, outcome: "done", escalatedTo: "trade",
    undo: { kind: "discard_draft", target: ref("promotion", "PRM-2027-0007") }, model: MODEL, tokens: 3_100, at: at("2026-09-24", "02:40"), note: "Drafted Ramadan Hydration 2027 for Trade Marketing to review"
  }),
  run({
    id: "AR-BG-PRM-2027-0007", agent: "budget_guardian", trigger: { kind: "event", event: "draft.changed" }, inputs: { envelopeId: "env-hal-fy27h1", draft: "PRM-2027-0007" },
    actions: ["Warned: envelope at 97% with this draft", "Proposed moving AED 40,000 from PRM-2026-0158-L12"],
    recordsTouched: [ref("promotion", "PRM-2027-0007"), ref("envelope", "env-hal-fy27h1"), ref("promotionLine", "PRM-2026-0158-L12")], policyApplied: { warnPct: 0.9, holdPct: 1 }, confidence: null, outcome: "escalated", escalatedTo: "finance",
    undo: null, model: MODEL, tokens: 700, at: at("2026-09-24", "02:42"), note: "Reallocation proposal needs Commercial Finance"
  }),
  run({
    id: "AR-EC-PRM-2026-0149", agent: "evidence_chaser", trigger: { kind: "clock", event: "daily.06:00" }, inputs: { promotionId: "PRM-2026-0149", storesWithoutProof: 1 },
    actions: ["Pinned a nudge for Joel Fernandes: Palmgate Mirdif has no proof", "Kept today's visit on the route"],
    recordsTouched: [ref("promotion", "PRM-2026-0149"), ref("storeVisit", "VS-2026-0149-mirdif")], policyApplied: { chaseDaysBefore: 5, escalateDaysBefore: 2 }, confidence: null, outcome: "done",
    undo: null, at: at("2026-09-24", "06:00"), note: "Nudged the Mirdif visit five days before the window closes"
  }),
  run({
    id: "AR-EC-PRM-2026-0151", agent: "evidence_chaser", trigger: { kind: "clock", event: "daily.06:00" }, inputs: { promotionId: "PRM-2026-0151", storesWithoutProof: 2 },
    actions: ["Pinned nudges for Souqline Al Quoz and Ras Al Khor"],
    recordsTouched: [ref("promotion", "PRM-2026-0151"), ref("storeVisit", "VS-2026-0151-al-quoz"), ref("storeVisit", "VS-2026-0151-ras-al-khor")], policyApplied: { chaseDaysBefore: 5, escalateDaysBefore: 2 }, confidence: null, outcome: "done",
    undo: null, at: at("2026-09-24", "06:01"), note: "Two pallet displays still need proof"
  }),
  run({
    id: "AR-DS-PRM-2026-0153", agent: "deadline_shepherd", trigger: { kind: "clock", event: "daily.06:00" }, inputs: { promotionId: "PRM-2026-0153", unconfirmedStores: 5 },
    actions: ["Reminded Palmgate: 5 stores have not confirmed quantities", "Listed the non-responders"],
    recordsTouched: [ref("promotion", "PRM-2026-0153")], policyApplied: { reminderHours: 1 }, confidence: null, outcome: "done",
    undo: null, at: at("2026-09-24", "06:02"), note: "Readiness window for Autumn Crisps Display closes soon"
  })
];

export const agentRuns: AgentRun[] = [...intakeRuns, ...settlerRuns, ...exceptionRuns, ...reporterRuns, ...storyRuns].sort((a, b) => a.at.localeCompare(b.at));

// ── Activity log ───────────────────────────────────────────────────────────────
const human = (personId: string): Actor => ({ kind: "human", personId });
type Draft = Omit<ActivityEntry, "id">;
const drafts: Draft[] = [];
const log = (at_: string, actor: Actor, action: string, recordRef: RecordRef, summary: string, note: string | null = null) => drafts.push({ at: at_, actor, action, recordRef, summary, note });

for (const p of promotions) {
  const r = ref("promotion", p.id);
  log(p.createdAt, p.origin === "agent" ? { kind: "agent", agent: "next_cycle_planner" } : human(p.ownerId), "promotion.created", r, `Created ${p.name}`);
  if (p.submittedAt !== null) log(p.submittedAt, human(p.ownerId), "promotion.submitted", r, `Submitted for funds approval at AED ${(p.requestedSpend ?? p.plannedSpend).toLocaleString("en-US")}`);
  for (const a of p.approvals) log(a.at, human(a.byId), `promotion.${a.step}_${a.decision}`, r, `${a.step === "funds" ? "Funds" : "Authority"} step: ${a.decision.replace(/_/g, " ")}`, a.note);
}
for (const c of claims) log(c.receivedAt, { kind: "agent", agent: "claim_intake" }, "claim.received", ref("claim", c.id), `Received ${c.id} for AED ${c.documentTotal.toLocaleString("en-US")}`);
for (const s of settlements) log(s.approvedAt, s.approvedBy, "settlement.approved", ref("settlement", s.id), `Settled AED ${s.amount.toLocaleString("en-US")} on ${s.claimId}`);
for (const d of disputes) {
  log(d.raisedAt, d.raisedBy, "dispute.raised", ref("dispute", d.id), `Raised a dispute for AED ${d.amount.toLocaleString("en-US")}`);
  if (d.resolvedAt !== null) log(d.resolvedAt, d.status === "written_off" ? human("ps-arjun") : human("ps-mariam"), `dispute.${d.status}`, ref("dispute", d.id), d.status === "written_off" ? "Written off" : "Resolved");
}
for (const p of claimPacks) {
  log(p.draftedAt, p.draftedBy, "claimPack.drafted", ref("claimPack", p.id), `Drafted claim pack ${p.id}`);
  if (p.submittedAt !== null) log(p.submittedAt, human("ps-mariam"), "claimPack.submitted", ref("claimPack", p.id), `Submitted ${p.id} to the principal`);
  if (p.confirmedAt !== null && p.confirmedById !== null) log(p.confirmedAt, human(p.confirmedById), "claimPack.confirmed", ref("claimPack", p.id), `Confirmed ${p.id}`);
}

export const activity: ActivityEntry[] = drafts
  .sort((a, b) => a.at.localeCompare(b.at))
  .map((d, i) => ({ id: `ACT-${String(i + 1).padStart(4, "0")}`, ...d }));
```

- [ ] **Step 5: Create `src/seed/world.ts` and `src/seed/integrity.ts`**

`src/seed/world.ts`:
```ts
// Assembles the seed world once. Callers always get a fresh deep copy, so no one can mutate the seed.
import type { World } from "@/domain/types";
import { activity, agentRuns } from "./agents";
import { claimLines, claims, matchResults } from "./claims";
import { evidence, storeReadiness, storeVisits, tradeTerms } from "./execution";
import { aiOutputs, nextCycleRecommendations, scorecards } from "./learning";
import { agentPolicies, aiSettings, authorityRules, brands, categories, mechanics, policies, principals, seasonalWindows, skus } from "./masters";
import { envelopeRequests, supportEnvelopes, tradeBudgets } from "./money";
import { retailPartners, stores } from "./partners";
import { people } from "./people";
import { promotionLines, promotions } from "./promotions";
import { erpInvoices, sellOut } from "./sellout";
import { claimPacks, creditNotes, disputes, paymentConfirmations, settlements } from "./settlements";

const SEED_WORLD: World = {
  principals, brands, categories, skus, retailPartners, stores, mechanics, seasonalWindows, authorityRules, policies, agentPolicies, people,
  tradeBudgets, supportEnvelopes, envelopeRequests, promotions, promotionLines, tradeTerms, storeReadiness, storeVisits, evidence, sellOut,
  erpInvoices, claims, claimLines, matchResults, disputes, settlements, creditNotes, claimPacks, paymentConfirmations, scorecards,
  nextCycleRecommendations, agentRuns, aiOutputs, activity, aiConversations: [], aiSettings
};

/** The deterministic seed world, authored around DEMO_DESIGN_NOW (not yet shifted to today). */
export function buildSeedWorld(): World {
  return structuredClone(SEED_WORLD);
}
```

`src/seed/integrity.ts`:
```ts
// Referential integrity for a World: every id is unique and every foreign key resolves. Used by seed and service tests.
import { COLLECTION_KEYS, RECORD_KIND_COLLECTION, type Actor, type CollectionKey, type RecordRef, type World } from "@/domain/types";

export function integrityErrors(w: World): string[] {
  const errors: string[] = [];
  const index = new Map<CollectionKey, Set<string>>();
  for (const key of COLLECTION_KEYS) {
    const ids = (w[key] as Array<{ id: string }>).map((r) => r.id);
    const set = new Set(ids);
    if (set.size !== ids.length) errors.push(`${key}: duplicate ids`);
    index.set(key, set);
  }
  const has = (key: CollectionKey, id: string) => index.get(key)?.has(id) === true;
  const fk = (label: string, key: CollectionKey, id: string | null | undefined) => {
    if (id !== null && id !== undefined && !has(key, id)) errors.push(`${label} → ${key}/${id}`);
  };
  const fks = (label: string, key: CollectionKey, ids: string[]) => ids.forEach((id) => fk(label, key, id));
  const actor = (label: string, a: Actor) => (a.kind === "human" ? fk(label, "people", a.personId) : undefined);
  const recordRef = (label: string, r: RecordRef) => fk(label, RECORD_KIND_COLLECTION[r.kind], r.id);

  w.brands.forEach((x) => (fk(`brand ${x.id}`, "principals", x.principalId), fk(`brand ${x.id}`, "categories", x.categoryId)));
  w.categories.forEach((x) => fk(`category ${x.id}`, "categories", x.parentId));
  w.principals.forEach((x) => fk(`principal ${x.id}`, "people", x.contactId));
  w.skus.forEach((x) => (fk(`sku ${x.id}`, "brands", x.brandId), fk(`sku ${x.id}`, "categories", x.categoryId)));
  w.retailPartners.forEach((x) => fk(`partner ${x.id}`, "people", x.contactId));
  w.stores.forEach((x) => fk(`store ${x.id}`, "retailPartners", x.partnerId));
  w.authorityRules.forEach((x) => fks(`authority ${x.id}`, "mechanics", x.mechanicIds));
  w.people.forEach((x) => fk(`person ${x.id}`, x.orgKind === "principal" ? "principals" : "retailPartners", x.orgKind === "distributor" ? null : x.orgId));
  w.tradeBudgets.forEach((x) => fk(`budget ${x.id}`, "principals", x.principalId));
  w.supportEnvelopes.forEach((x) => {
    const l = `envelope ${x.id}`;
    fk(l, "principals", x.principalId), fks(l, "brands", x.brandIds), fks(l, "categories", x.categoryIds), fk(l, "tradeBudgets", x.tradeBudgetId), fk(l, "people", x.approvedById);
  });
  w.envelopeRequests.forEach((x) => {
    const l = `envelope request ${x.id}`;
    fk(l, "principals", x.principalId), fk(l, "supportEnvelopes", x.envelopeId), fks(l, "brands", x.brandIds), fk(l, "people", x.requestedById), fk(l, "people", x.decidedById);
  });
  w.promotions.forEach((x) => {
    const l = `promotion ${x.id}`;
    fk(l, "principals", x.principalId), fk(l, "brands", x.brandId), fk(l, "retailPartners", x.partnerId), fk(l, "supportEnvelopes", x.envelopeId), fk(l, "people", x.ownerId);
    fk(l, "seasonalWindows", x.seasonalWindowId), fk(l, "nextCycleRecommendations", x.sourceRecommendationId), fks(l, "stores", x.storeIds), fks(l, "mechanics", x.mechanicIds);
    x.approvals.forEach((a) => fk(l, "people", a.byId));
  });
  w.promotionLines.forEach((x) => {
    const l = `line ${x.id}`;
    fk(l, "promotions", x.promotionId), fk(l, "mechanics", x.mechanicId), fk(l, "skus", x.skuId), fk(l, "stores", x.storeId);
  });
  w.tradeTerms.forEach((x) => (fk(`terms ${x.id}`, "promotions", x.promotionId), fk(`terms ${x.id}`, "retailPartners", x.partnerId), fk(`terms ${x.id}`, "people", x.acceptedById)));
  w.storeReadiness.forEach((x) => (fk(`readiness ${x.id}`, "promotions", x.promotionId), fk(`readiness ${x.id}`, "stores", x.storeId)));
  w.storeVisits.forEach((x) => (fk(`visit ${x.id}`, "promotions", x.promotionId), fk(`visit ${x.id}`, "stores", x.storeId), fk(`visit ${x.id}`, "people", x.merchandiserId)));
  w.evidence.forEach((x) => {
    const l = `evidence ${x.id}`;
    fk(l, "storeVisits", x.visitId), fk(l, "promotions", x.promotionId), fk(l, "stores", x.storeId), fk(l, "people", x.capturedBy.personId), fk(l, "people", x.override?.byId);
  });
  w.sellOut.forEach((x) => (fk(`sell-out ${x.id}`, "skus", x.skuId), fk(`sell-out ${x.id}`, "retailPartners", x.partnerId)));
  w.erpInvoices.forEach((x) => (fk(`invoice ${x.id}`, "retailPartners", x.partnerId), fk(`invoice ${x.id}`, "principals", x.principalId), fks(`invoice ${x.id}`, "skus", x.lines.map((l) => l.skuId))));
  w.claims.forEach((x) => (fk(`claim ${x.id}`, "retailPartners", x.partnerId), fk(`claim ${x.id}`, "principals", x.principalId), fk(`claim ${x.id}`, "promotions", x.promotionId)));
  w.claimLines.forEach((x) => {
    const l = `claim line ${x.id}`;
    fk(l, "claims", x.claimId), fk(l, "promotions", x.promotionId), fks(l, "promotionLines", x.promotionLineIds), fk(l, "mechanics", x.mechanicId), fk(l, "skus", x.skuId), fks(l, "stores", x.storeIds);
  });
  w.matchResults.forEach((x) => {
    const l = `match ${x.id}`;
    fk(l, "claimLines", x.claimLineId), fks(l, "promotionLines", x.promotionLineIds), fks(l, "erpInvoices", x.erpInvoiceIds), fks(l, "evidence", x.evidenceIds);
    fk(l, "claimLines", x.duplicateOfLineId), fk(l, "agentRuns", x.agentRunId), fk(l, "aiOutputs", x.explanationId);
  });
  w.disputes.forEach((x) => {
    const l = `dispute ${x.id}`;
    fk(l, "claims", x.claimId), fk(l, "claimLines", x.claimLineId), fk(l, "claimPacks", x.claimPackId), fk(l, "retailPartners", x.partnerId), fk(l, "principals", x.principalId);
    fks(l, "stores", x.storeIds), actor(l, x.raisedBy), fk(l, "aiOutputs", x.letterId);
    x.thread.forEach((m) => (actor(l, m.actor), fk(l, "evidence", m.evidenceId)));
    if ((x.claimLineId === null) === (x.claimPackId === null)) errors.push(`${l}: needs exactly one of claimLineId / claimPackId`);
  });
  w.settlements.forEach((x) => {
    const l = `settlement ${x.id}`;
    fk(l, "claims", x.claimId), fks(l, "claimLines", x.allocations.map((a) => a.lineId)), actor(l, x.approvedBy), fk(l, "creditNotes", x.creditNoteId);
  });
  w.creditNotes.forEach((x) => (fk(`credit note ${x.id}`, "settlements", x.settlementId), fk(`credit note ${x.id}`, "retailPartners", x.partnerId)));
  w.claimPacks.forEach((x) => {
    const l = `claim pack ${x.id}`;
    fk(l, "principals", x.principalId), fks(l, "promotions", x.promotionIds), actor(l, x.draftedBy), fk(l, "people", x.confirmedById), fk(l, "aiOutputs", x.narrativeId);
  });
  w.paymentConfirmations.forEach((x) => (fk(`payment ${x.id}`, "claimPacks", x.claimPackId), fk(`payment ${x.id}`, "people", x.recordedById)));
  w.scorecards.forEach((x) => (fk(`scorecard ${x.id}`, "promotions", x.promotionId), fk(`scorecard ${x.id}`, "people", x.finalisedById), fk(`scorecard ${x.id}`, "aiOutputs", x.verdictId)));
  w.nextCycleRecommendations.forEach((x) => {
    const l = `recommendation ${x.id}`;
    fk(l, "scorecards", x.scorecardId), fk(l, "promotions", x.sourcePromotionId), fk(l, "promotions", x.createdPromotionId), fk(l, "agentRuns", x.agentRunId);
    fks(l, "mechanics", x.proposedMix.map((m) => m.mechanicId)), fk(l, "aiOutputs", x.rationaleId);
  });
  w.agentRuns.forEach((x) => {
    x.recordsTouched.forEach((r) => recordRef(`agent run ${x.id}`, r));
    if (x.undo !== null) recordRef(`agent run ${x.id} undo`, x.undo.target);
  });
  w.aiOutputs.forEach((x) => recordRef(`ai output ${x.id}`, x.recordRef));
  w.activity.forEach((x) => (actor(`activity ${x.id}`, x.actor), recordRef(`activity ${x.id}`, x.recordRef)));
  w.aiConversations.forEach((x) => fk(`conversation ${x.id}`, "people", x.personId));
  return errors;
}
```

- [ ] **Step 6: Verify**

Run: `npx vitest run src/seed && npx vitest run && npm run typecheck`
Expected: 44 passed in `src/seed` (masters 7, promotions 8, execution 9, claims 7, integrity 5, story 8); 176 in total; typecheck clean. If the integrity test lists a dangling reference, fix the id in the seed module it names; never loosen the check.

- [ ] **Step 7: Commit**

```bash
git add src/seed/learning.ts src/seed/agents.ts src/seed/world.ts src/seed/integrity.ts src/seed/integrity.test.ts src/seed/story.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(seed): agent runs, AI outputs, activity log, world assembly, integrity and story invariants" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 9: Demo clock and `shiftWorld`

**Files:**
- Modify: `src/lib/storage.ts` (add the key-value store seam)
- Create: `src/demo/clock.ts`, `src/demo/clock.test.ts`, `src/seed/shift.ts`, `src/seed/shift.test.ts`

**Interfaces:**
- Consumes: `readStored`, `writeStored` (`@/lib/storage`); `DAY_MS`, `dubaiDayIndex`, `toDubaiIso`, `CANONICAL_ISO`, `shiftIso` (`@/lib/time`); `DEMO_DESIGN_NOW` (`@/seed/constants`); `buildSeedWorld`, `integrityErrors` (Task 8).
- Produces:
  - `src/lib/storage.ts`: `removeStored(key)`, `interface KeyValueStore { get(key): string | null; set(key, value): void; remove(key): void }`, `browserStore: KeyValueStore`, `memoryStore(initial?: Record<string, string>): KeyValueStore`
  - `src/demo/clock.ts`: `worldOffsetMs(designNowIso: string, realNowMs: number): number`; `interface DemoClock { now(): number; nowIso(): string; readonly worldOffsetMs: number; fastForwardMs(): number; fastForward(ms: number): void; reset(): void; subscribe(listener: () => void): () => void }`; `createDemoClock(opts?: { designNowIso?: string; realNow?: () => number; storage?: KeyValueStore }): DemoClock` (fast-forward persisted under `pg.demo.fastForwardMs`)
  - `src/seed/shift.ts`: `shiftWorld<T>(value: T, offsetMs: number): T` — pure, shifts every canonical ISO string anywhere inside `value`

- [ ] **Step 1: Write the failing tests `src/demo/clock.test.ts` and `src/seed/shift.test.ts`**

`src/demo/clock.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { createDemoClock, worldOffsetMs } from "./clock";

const DESIGN = "2026-09-24T09:00:00+04:00";
const ms = (iso: string) => Date.parse(iso);

describe("worldOffsetMs", () => {
  it("is zero on the design day, whatever the time", () => {
    expect(worldOffsetMs(DESIGN, ms("2026-09-24T00:05:00+04:00"))).toBe(0);
    expect(worldOffsetMs(DESIGN, ms("2026-09-24T23:55:00+04:00"))).toBe(0);
  });
  it("counts whole Dubai days forwards and backwards", () => {
    expect(worldOffsetMs(DESIGN, ms("2026-09-25T00:00:00+04:00"))).toBe(DAY_MS);
    expect(worldOffsetMs(DESIGN, ms("2026-10-24T18:30:00+04:00"))).toBe(30 * DAY_MS);
    expect(worldOffsetMs(DESIGN, ms("2026-09-20T12:00:00+04:00"))).toBe(-4 * DAY_MS);
  });
});

describe("createDemoClock", () => {
  it("runs on real time and fixes the world offset at load", () => {
    let real = ms("2026-10-01T10:00:00+04:00");
    const clock = createDemoClock({ designNowIso: DESIGN, realNow: () => real, storage: memoryStore() });
    expect(clock.worldOffsetMs).toBe(7 * DAY_MS);
    expect(clock.nowIso()).toBe("2026-10-01T10:00:00+04:00");
    real += 60_000;
    expect(clock.now()).toBe(ms("2026-10-01T10:01:00+04:00"));
    expect(clock.worldOffsetMs).toBe(7 * DAY_MS);
  });
  it("fast-forwards, persists the jump and resets to real time", () => {
    const storage = memoryStore();
    const real = ms("2026-10-01T10:00:00+04:00");
    const clock = createDemoClock({ designNowIso: DESIGN, realNow: () => real, storage });
    let heard = 0;
    clock.subscribe(() => (heard += 1));
    clock.fastForward(130 * DAY_MS);
    clock.fastForward(-5);
    expect(clock.nowIso()).toBe("2027-02-08T10:00:00+04:00");
    expect(createDemoClock({ designNowIso: DESIGN, realNow: () => real, storage }).fastForwardMs()).toBe(130 * DAY_MS);
    clock.reset();
    expect(clock.now()).toBe(real);
    expect(storage.get("pg.demo.fastForwardMs")).toBeNull();
    expect(heard).toBe(2);
  });
});
```

`src/seed/shift.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { CANONICAL_ISO, DAY_MS } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "./constants";
import { integrityErrors } from "./integrity";
import { shiftWorld } from "./shift";
import { buildSeedWorld } from "./world";

const OFFSET = 30 * DAY_MS;

function pairs(a: unknown, b: unknown, out: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof a === "string" && typeof b === "string") {
    if (CANONICAL_ISO.test(a)) out.push([a, b]);
    else expect(b).toBe(a);
  } else if (Array.isArray(a) && Array.isArray(b)) a.forEach((x, i) => pairs(x, b[i], out));
  else if (a !== null && typeof a === "object" && b !== null && typeof b === "object") for (const k of Object.keys(a)) pairs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], out);
  else expect(b).toEqual(a);
  return out;
}

describe("shiftWorld", () => {
  const seed = buildSeedWorld();
  const shifted = shiftWorld(seed, OFFSET);

  it("moves every date by exactly the offset and leaves ids, names and numbers alone", () => {
    const dates = pairs(seed, shifted);
    expect(dates.length).toBeGreaterThan(4_000);
    for (const [before, after] of dates) expect(Date.parse(after) - Date.parse(before)).toBe(OFFSET);
    expect(shifted.promotions.find((p) => p.id === "PRM-2026-0142")?.start).toBe("2026-07-31T00:00:00+04:00");
  });
  it("keeps 'Summer Chill ended 24 days ago' true relative to the shifted now", () => {
    const gap = (endIso: string, nowIso: string) => Date.parse(nowIso) - Date.parse(endIso);
    const shiftedNow = shiftWorld(DEMO_DESIGN_NOW, OFFSET);
    const sc = (w: typeof seed) => w.promotions.find((p) => p.id === "PRM-2026-0142")?.end ?? "";
    expect(gap(sc(shifted), shiftedNow)).toBe(gap(sc(seed), DEMO_DESIGN_NOW));
    expect(gap(sc(seed), DEMO_DESIGN_NOW)).toBe(24 * DAY_MS + 9 * 3_600_000);
  });
  it("is pure and reversible", () => {
    expect(seed).toEqual(buildSeedWorld());
    expect(shiftWorld(shifted, -OFFSET)).toEqual(seed);
    expect(integrityErrors(shifted)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/demo src/seed/shift.test.ts`
Expected: FAIL — `Failed to resolve import "./clock"` and `"./shift"`.

- [ ] **Step 3: Add the key-value store seam to `src/lib/storage.ts`**

Insert this block directly above `export function usePersistentFlag(` (leave the rest of the file unchanged):

```ts
export function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing stored, nothing to remove.
  }
}

/** A string key-value store. The demo clock and demo services take one, so tests inject memoryStore(). */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const browserStore: KeyValueStore = { get: readStored, set: writeStored, remove: removeStored };

export function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const m = new Map(Object.entries(initial));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}
```

- [ ] **Step 4: Create `src/demo/clock.ts`**

`src/demo/clock.ts`:
```ts
// The demo clock (STORYLINE time model, CAFM D70). Real time plus a presenter fast-forward, and the offset that
// moves the seed world from its design instant onto today's calendar. Always labelled as a demo control in the UI.
import { browserStore, type KeyValueStore } from "@/lib/storage";
import { DAY_MS, dubaiDayIndex, toDubaiIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";

const FF_KEY = "pg.demo.fastForwardMs";

/**
 * Whole Dubai days between the design instant and real now. Whole days keep every seeded time of day
 * (overnight agent runs, 10:30 visits) and keep "today" meaning today; gaps between records are preserved exactly.
 */
export function worldOffsetMs(designNowIso: string, realNowMs: number): number {
  return (dubaiDayIndex(realNowMs) - dubaiDayIndex(Date.parse(designNowIso))) * DAY_MS;
}

export interface DemoClock {
  /** Demo "now" in ms: real time plus any fast-forward. */
  now(): number;
  nowIso(): string;
  /** Fixed at load: how far the seed world is shifted. */
  readonly worldOffsetMs: number;
  fastForwardMs(): number;
  /** Presenter control: moves "now" forward (Act 9). Non-positive values are ignored. */
  fastForward(ms: number): void;
  /** Back to real time. */
  reset(): void;
  subscribe(listener: () => void): () => void;
}

export function createDemoClock(opts: { designNowIso?: string; realNow?: () => number; storage?: KeyValueStore } = {}): DemoClock {
  const realNow = opts.realNow ?? (() => Date.now());
  const storage = opts.storage ?? browserStore;
  const offset = worldOffsetMs(opts.designNowIso ?? DEMO_DESIGN_NOW, realNow());
  const stored = Number(storage.get(FF_KEY) ?? "0");
  let ff = Number.isFinite(stored) && stored > 0 ? stored : 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    now: () => realNow() + ff,
    nowIso: () => toDubaiIso(realNow() + ff),
    worldOffsetMs: offset,
    fastForwardMs: () => ff,
    fastForward(ms: number) {
      if (!(ms > 0)) return;
      ff += ms;
      storage.set(FF_KEY, String(ff));
      emit();
    },
    reset() {
      ff = 0;
      storage.remove(FF_KEY);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
```

- [ ] **Step 5: Create `src/seed/shift.ts`**

`src/seed/shift.ts`:
```ts
// Moves every date in a world (or any part of one) by the same offset, so relative gaps survive (CAFM D70).
// Every date is stored in canonical Dubai form (enforced by the integrity test), so a structural walk finds them all.
import { CANONICAL_ISO, shiftIso } from "@/lib/time";

function shiftValue(v: unknown, ms: number): unknown {
  if (typeof v === "string") return CANONICAL_ISO.test(v) ? shiftIso(v, ms) : v;
  if (Array.isArray(v)) return v.map((x) => shiftValue(x, ms));
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shiftValue(x, ms)]));
  return v;
}

/** Pure: returns a shifted deep copy and never mutates its input. */
export function shiftWorld<T>(value: T, offsetMs: number): T {
  return shiftValue(value, offsetMs) as T;
}
```

- [ ] **Step 6: Verify**

Run: `npx vitest run src/demo src/seed/shift.test.ts && npx vitest run && npm run typecheck`
Expected: 7 passed (4 clock + 3 shift); 183 in total; typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add src/lib/storage.ts src/demo src/seed/shift.ts src/seed/shift.test.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(demo): demo clock with fast-forward, whole-day world offset and shiftWorld" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 10: Services contracts, the demo store and the read side

**Files:**
- Create: `src/services/contracts.ts`, `src/services/summary.ts`, `src/services/demo/store.ts`, `src/services/demo/reads.ts`, `src/services/demo/store.test.ts`, `src/services/demo/reads.test.ts`

**Interfaces:**
- Consumes: all domain types; `KeyValueStore`, `memoryStore` (Task 9); `toDubaiIso`, `DAY_MS` (`@/lib/time`); `SEED_VERSION`, `DEMO_DESIGN_NOW` (`@/seed/constants`); `shiftWorld` (Task 9); `buildSeedWorld` (Task 8); `PROMOTION_STAGES`, `CheckState` (`@/ui/signature/geometry`).
- Produces:
  - `src/services/contracts.ts` — the seam, implementation-agnostic: `ServiceError` (`code: "not_found" | "invalid_state" | "invalid_input"`), `ServicesChange`, `ServicesListener`, `Unsubscribe`, `SummaryScope`, `WorldSummary`, inputs (`LineInput`, `DraftInput`, `DraftPatch`, `EnvelopeRequestInput`, `EvidenceInput`, `IngestInput`, `DecideLineInput`, `PromotionFilter`), APIs (`MastersApi`, `EnvelopesApi`, `PromotionsApi`, `ExecutionApi`, `PerformanceApi`, `ClaimsApi`, `DisputesApi`, `SettlementsApi`, `ClaimPacksApi`, `LearningApi`, `AgentsApi`, `ActivityApi`) and `Services` (those twelve plus `kind`, `summary(scope?)`, `subscribe(listener)`, `reset()`). Every method returns a `Promise`.
  - `src/services/summary.ts`: `summarize(w: World, nowIso: string, scope?: SummaryScope): WorldSummary`, `undecidedAmount(line: ClaimLine): number`
  - `src/services/demo/store.ts`: `SNAPSHOT_KEY = "pg.demo.snapshot"`, `interface DemoStore { world(): World; nowIso(): string; write<T>(collections: CollectionKey[], fn: (w: World) => T): T; subscribe(listener): Unsubscribe; reset(): void }`, `createDemoStore(opts: { storage: KeyValueStore; offsetMs: number; now: () => number }): DemoStore`
  - `src/services/demo/reads.ts`: `mastersReads`, `envelopeReads`, `promotionReads`, `executionReads`, `performanceReads`, `claimReads`, `disputeReads`, `settlementReads`, `claimPackReads`, `learningReads`, `agentReads`, `activityReads` — each `(s: DemoStore) => Pick<…Api, read methods>`; results are deep copies; lists that are logs come newest first

- [ ] **Step 1: Write the failing tests `src/services/demo/store.test.ts` and `src/services/demo/reads.test.ts`**

`src/services/demo/store.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoStore, SNAPSHOT_KEY } from "./store";

const now = () => Date.parse(DEMO_DESIGN_NOW);
const rename = (name: string) => (w: { promotions: Array<{ id: string; name: string }> }) => {
  const p = w.promotions.find((x) => x.id === "PRM-2026-0142");
  if (p !== undefined) p.name = name;
};

describe("demo store", () => {
  it("starts from the seed shifted by the world offset", () => {
    const store = createDemoStore({ storage: memoryStore(), offsetMs: 7 * DAY_MS, now });
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.start).toBe("2026-07-08T00:00:00+04:00");
    expect(store.nowIso()).toBe(DEMO_DESIGN_NOW);
  });
  it("saves a snapshot without the static series, notifies, and reloads it", () => {
    const storage = memoryStore();
    const store = createDemoStore({ storage, offsetMs: 0, now });
    const heard: string[][] = [];
    store.subscribe((c) => heard.push(c.collections));
    store.write(["promotions"], rename("Summer Chill (edited)"));
    expect(heard).toEqual([["promotions", "activity"]]);
    const saved = JSON.parse(storage.get(SNAPSHOT_KEY) ?? "{}") as { collections: Record<string, unknown> };
    expect(saved.collections.sellOut).toBeUndefined();
    expect(createDemoStore({ storage, offsetMs: 0, now }).world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill (edited)");
  });
  it("re-dates a saved snapshot when the app opens on a later day", () => {
    const storage = memoryStore();
    createDemoStore({ storage, offsetMs: 0, now }).write(["promotions"], rename("kept"));
    const later = createDemoStore({ storage, offsetMs: 3 * DAY_MS, now });
    const sc = later.world().promotions.find((p) => p.id === "PRM-2026-0142");
    expect(sc?.name).toBe("kept");
    expect(sc?.start).toBe("2026-07-04T00:00:00+04:00");
    expect(later.world().sellOut[0].weekStart).toBe("2025-09-25T00:00:00+04:00");
  });
  it("rolls back a write that throws and ignores an unreadable snapshot", () => {
    const storage = memoryStore({ [SNAPSHOT_KEY]: "{not json" });
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(() =>
      store.write(["promotions"], (w) => {
        rename("half-done")(w);
        throw new Error("refused");
      })
    ).toThrow("refused");
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill");
  });
  it("resets to the seed, clears the snapshot and tells every listener", () => {
    const storage = memoryStore();
    const store = createDemoStore({ storage, offsetMs: 0, now });
    store.write(["promotions"], rename("gone after reset"));
    let heard = 0;
    store.subscribe(() => (heard += 1));
    store.reset();
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill");
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
    expect(heard).toBe(1);
  });
});
```

`src/services/demo/reads.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { summarize } from "../summary";
import { claimReads, executionReads, mastersReads, promotionReads } from "./reads";
import { createDemoStore } from "./store";

const store = createDemoStore({ storage: memoryStore(), offsetMs: 0, now: () => Date.parse(DEMO_DESIGN_NOW) });

describe("demo reads", () => {
  it("filters promotions and returns copies", async () => {
    const reads = promotionReads(store);
    const pending = await reads.list({ status: ["pending_funds", "pending_authority"] });
    expect(pending.map((p) => p.id).sort()).toEqual(["PRM-2026-0157", "PRM-2026-0163", "PRM-2026-0166", "PRM-2026-0170"]);
    const sc = await reads.get("PRM-2026-0142");
    if (sc === null) throw new Error("missing");
    sc.name = "mutated";
    expect((await reads.get("PRM-2026-0142"))?.name).toBe("Summer Chill");
    expect(await reads.lines("PRM-2026-0142")).toHaveLength(17);
  });
  it("reads claims, their lines in order and today's visits", async () => {
    expect((await claimReads(store).lines({ claimId: "DN-PG-2291" })).map((l) => l.lineNo)).toEqual([1, 2, 3, 4, 5]);
    expect(await claimReads(store).matchResults({ claimId: "DN-PG-2291" })).toHaveLength(5);
    expect(await executionReads(store).visits({ merchandiserId: "ps-joel", on: "2026-09-24", status: ["scheduled"] })).toHaveLength(3);
    expect((await mastersReads(store).people({ role: "approver" })).map((p) => p.name)).toEqual(["Tariq Al Mansoori", "Nadia Khoury"]);
  });
});

describe("summarize", () => {
  it("counts the design-instant world", () => {
    const s = summarize(store.world(), DEMO_DESIGN_NOW);
    expect(s).toMatchObject({
      openClaims: 3,
      claimLinesAwaitingDecision: 2,
      exceptions: 2,
      openDisputes: 3,
      disputesPastSla: 1,
      settlementsQueuedForErp: 6,
      claimPacksDraft: 1,
      termsAwaitingPartner: 2,
      readinessAwaitingPartner: 5,
      visitsToday: 3,
      envelopeRequestsPending: 1,
      agentRunsLast24h: 20,
      escalationsLast24h: 3
    });
    expect(s.promotionsByStage.approve).toBe(5);
    expect(s.promotionsByStatus.draft).toBe(3);
    expect(s.counts.promotions).toBe(24);
  });
  it("scopes to one retail partner", () => {
    const s = summarize(store.world(), DEMO_DESIGN_NOW, { partnerId: "rp-palmgate" });
    expect(s).toMatchObject({ openClaims: 2, termsAwaitingPartner: 1, readinessAwaitingPartner: 5, openDisputes: 1, agentRunsLast24h: 0, claimPacksDraft: 0 });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/services`
Expected: FAIL — `Failed to resolve import "./store"` / `"../summary"`.

- [ ] **Step 3: Create `src/services/contracts.ts`**

`src/services/contracts.ts`:
```ts
// The services seam (spec §3). Screens (2D/2E) and agents (2F) read and write ONLY through these interfaces.
// The demo implementation (services/demo) and the Kissflow implementation (Phase 6) both satisfy them.
import type {
  Actor, AgentKey, AgentPolicy, AgentRun, AiOutput, AiOutputKind, ActivityEntry, AuthorityRule, Brand, Category, Claim, ClaimLine, ClaimPack,
  ClaimPackStatus, CollectionKey, CreditNote, Dispute, DisputeReason, DisputeStatus, EnvelopeRequest, EnvelopeRequestStatus, ErpInvoice, Evidence,
  EvidenceCheck, Mechanic, MatchResult, NextCycleRecommendation, PaymentConfirmation, Person, Policy, Principal, Promotion, PromotionLine,
  PromotionStage, PromotionStatus, RecordRef, RetailPartner, RoleKey, Scorecard, SeasonalWindow, SellOutWeek, Settlement, Sku, Store,
  StoreReadiness, StoreVisit, SupportEnvelope, TradeBudget, TradeTerms
} from "@/domain/types";
import type { CheckState } from "@/ui/signature/geometry";

export type ServiceErrorCode = "not_found" | "invalid_state" | "invalid_input";

/** Every refused write throws this, with a message a screen can show as-is. */
export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  constructor(code: ServiceErrorCode, message: string) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
  }
}

export interface ServicesChange {
  collections: CollectionKey[];
}
export type ServicesListener = (change: ServicesChange) => void;
export type Unsubscribe = () => void;

/** Limits a summary to one external party's records (principal or retail partner views). */
export interface SummaryScope {
  principalId?: string;
  partnerId?: string;
}

/** Counts for landings and /dev/data. Money maths (envelope %, confidence, ROI) comes from the 2C engines, not from here. */
export interface WorldSummary {
  nowIso: string;
  counts: Record<CollectionKey, number>;
  promotionsByStage: Record<PromotionStage, number>;
  promotionsByStatus: Record<PromotionStatus, number>;
  openClaims: number;
  claimLinesAwaitingDecision: number;
  exceptions: number;
  openDisputes: number;
  disputesPastSla: number;
  settlementsQueuedForErp: number;
  claimPacksDraft: number;
  claimPacksAwaitingPrincipal: number;
  termsAwaitingPartner: number;
  readinessAwaitingPartner: number;
  visitsToday: number;
  envelopeRequestsPending: number;
  agentRunsLast24h: number;
  escalationsLast24h: number;
}

// ── Inputs ─────────────────────────────────────────────────────────────────────
export type LineInput = Pick<PromotionLine, "mechanicId" | "skuId" | "storeId" | "plannedQty" | "unitRate" | "targetQty" | "note">;

export interface DraftInput {
  name: string;
  brandId: string;
  partnerId: string;
  envelopeId: string;
  ownerId: string;
  start: string;
  end: string;
  seasonalWindowId: string | null;
  objective: string;
  successMetric: string;
  /** Defaults to every store of the partner. */
  storeIds?: string[];
  lines: LineInput[];
  origin?: Promotion["origin"];
  sourceRecommendationId?: string | null;
}

export type DraftPatch = Partial<Pick<Promotion, "name" | "start" | "end" | "objective" | "successMetric" | "partnerCommitment" | "storeIds" | "seasonalWindowId" | "envelopeId">> & {
  /** Replaces every line; plannedSpend and mechanicIds are recomputed. */
  lines?: LineInput[];
  /** Records the three-party agreement. */
  agreeProposal?: boolean;
};

export type EnvelopeRequestInput = Pick<EnvelopeRequest, "kind" | "principalId" | "envelopeId" | "name" | "amount" | "brandIds" | "periodStart" | "periodEnd" | "objective" | "requestedById">;

export type EvidenceInput = Pick<Evidence, "visitId" | "promotionId" | "storeId" | "capturedBy" | "lat" | "lng" | "geofence" | "photo" | "verdicts" | "source" | "aiConfidence"> & { capturedAt?: string };

export interface IngestInput {
  /** The document number becomes the claim id, e.g. "DN-PG-2291". */
  documentNumber: string;
  partnerId: string;
  principalId: string;
  promotionId: string | null;
  format: Claim["format"];
  language: Claim["language"];
  channel: Claim["channel"];
  sourceDocumentName: string;
  documentTotal: number;
  intakeConfidence: number | null;
  intakeSource: Claim["intakeSource"];
  lines: Array<Pick<ClaimLine, "promotionLineIds" | "mechanicId" | "skuId" | "storeIds" | "description" | "retailerRef" | "periodStart" | "periodEnd" | "claimedQty" | "claimedAmount">>;
}

export interface DecideLineInput {
  lineId: string;
  action: "accept" | "dispute" | "write_off";
  /** Must be positive and at most the line's undecided amount. */
  amount: number;
  by: Actor;
  note?: string | null;
  /** Required for action "dispute": creates the dispute card. */
  dispute?: { reason: DisputeReason; storeIds?: string[]; slaDays: number; letterId?: string | null };
}

// ── APIs ───────────────────────────────────────────────────────────────────────
export interface MastersApi {
  principals(): Promise<Principal[]>;
  brands(): Promise<Brand[]>;
  categories(): Promise<Category[]>;
  skus(f?: { brandId?: string; principalId?: string }): Promise<Sku[]>;
  retailPartners(): Promise<RetailPartner[]>;
  stores(f?: { partnerId?: string }): Promise<Store[]>;
  mechanics(): Promise<Mechanic[]>;
  seasonalWindows(): Promise<SeasonalWindow[]>;
  authorityRules(): Promise<AuthorityRule[]>;
  policy(): Promise<Policy>;
  people(f?: { role?: RoleKey; orgId?: string }): Promise<Person[]>;
  person(id: string): Promise<Person | null>;
}

export interface EnvelopesApi {
  list(f?: { principalId?: string }): Promise<SupportEnvelope[]>;
  get(id: string): Promise<SupportEnvelope | null>;
  budgets(f?: { principalId?: string }): Promise<TradeBudget[]>;
  requests(f?: { principalId?: string; status?: EnvelopeRequestStatus[] }): Promise<EnvelopeRequest[]>;
  createRequest(input: EnvelopeRequestInput, by: Actor): Promise<EnvelopeRequest>;
  submitRequest(id: string, by: Actor): Promise<EnvelopeRequest>;
  /** Principal decision. Approving "new" creates the envelope; approving "top_up" raises its cap. */
  decideRequest(id: string, input: { decision: "approved" | "rejected"; byPersonId: string; note?: string | null }): Promise<EnvelopeRequest>;
}

export interface PromotionFilter {
  ids?: string[];
  stage?: PromotionStage[];
  status?: PromotionStatus[];
  principalId?: string;
  partnerId?: string;
  envelopeId?: string;
  ownerId?: string;
}

export interface PromotionsApi {
  list(f?: PromotionFilter): Promise<Promotion[]>;
  get(id: string): Promise<Promotion | null>;
  lines(promotionId: string): Promise<PromotionLine[]>;
  createDraft(input: DraftInput, by: Actor): Promise<Promotion>;
  /** Drafts and sent-back promotions only: an approved plan is locked (BR4). */
  updateDraft(id: string, patch: DraftPatch, by: Actor): Promise<Promotion>;
  submit(id: string, by: Actor): Promise<Promotion>;
  /** `next` comes from the 2C authority engine: whether the matrix needs an authority step. */
  approveFunds(id: string, input: { byPersonId: string; note?: string | null; next: "authority" | "none" }): Promise<Promotion>;
  approveAuthority(id: string, input: { byPersonId: string; note?: string | null }): Promise<Promotion>;
  sendBack(id: string, input: { byPersonId: string; note: string }): Promise<Promotion>;
  reject(id: string, input: { byPersonId: string; note: string }): Promise<Promotion>;
  /** Approved promotions move forward through publish → … → review → closed. */
  advance(id: string, to: PromotionStage, by: Actor): Promise<Promotion>;
}

export interface ExecutionApi {
  terms(f?: { promotionId?: string; partnerId?: string; status?: TradeTerms["status"][] }): Promise<TradeTerms[]>;
  readiness(f?: { promotionId?: string; storeId?: string }): Promise<StoreReadiness[]>;
  /** `on` is a Dubai calendar date "YYYY-MM-DD" matched against scheduledFor. */
  visits(f?: { promotionId?: string; storeId?: string; merchandiserId?: string; status?: StoreVisit["status"][]; on?: string }): Promise<StoreVisit[]>;
  evidence(f?: { promotionId?: string; storeId?: string }): Promise<Evidence[]>;
  acceptTerms(id: string, input: { byPersonId: string; slotsCommitted: string }): Promise<TradeTerms>;
  /** BR12: a whole number ≥ 0, never blank. */
  confirmReadiness(id: string, input: { byPersonId: string; confirmedQty: number }): Promise<StoreReadiness>;
  recordReceipt(id: string, input: { byPersonId: string; receivedQty: number }): Promise<StoreReadiness>;
  recordVisit(id: string, input: { byPersonId: string; checklist: StoreVisit["checklist"]; note?: string | null }): Promise<StoreVisit>;
  addEvidence(input: EvidenceInput, by: Actor): Promise<Evidence>;
  overrideVerdict(evidenceId: string, input: { byPersonId: string; check: EvidenceCheck; state: CheckState; note: string }): Promise<Evidence>;
}

export interface PerformanceApi {
  sellOut(f: { skuIds?: string[]; partnerId?: string; from?: string; to?: string }): Promise<SellOutWeek[]>;
  erpInvoices(f?: { partnerId?: string; principalId?: string; from?: string; to?: string }): Promise<ErpInvoice[]>;
}

export interface ClaimsApi {
  list(f?: { partnerId?: string; principalId?: string; promotionId?: string; status?: Claim["status"][] }): Promise<Claim[]>;
  get(id: string): Promise<Claim | null>;
  lines(f: { claimId?: string; promotionId?: string }): Promise<ClaimLine[]>;
  matchResults(f: { claimId?: string; claimLineId?: string }): Promise<MatchResult[]>;
  /** Creates the claim and its lines from an already-extracted document (Claim Intake, F7). */
  ingestDocument(input: IngestInput, by: Actor): Promise<Claim>;
  recordMatch(input: Omit<MatchResult, "id" | "matchedAt">, by: Actor): Promise<MatchResult>;
  decideLine(input: DecideLineInput): Promise<{ line: ClaimLine; dispute: Dispute | null }>;
}

export interface DisputesApi {
  list(f?: { status?: DisputeStatus[]; partnerId?: string; principalId?: string; claimId?: string }): Promise<Dispute[]>;
  get(id: string): Promise<Dispute | null>;
  /** Board moves between open columns (raised, with retailer, responded). Closing is resolve(). */
  move(id: string, to: DisputeStatus, by: Actor): Promise<Dispute>;
  respond(id: string, input: { by: Actor; body: string; evidenceId?: string | null }): Promise<Dispute>;
  attachLetter(id: string, aiOutputId: string, by: Actor): Promise<Dispute>;
  /** recovered + accepted + writtenOff must equal the dispute amount. */
  resolve(id: string, input: { byPersonId: string; recovered: number; accepted: number; writtenOff: number; note?: string | null }): Promise<Dispute>;
}

export interface SettlementsApi {
  list(f?: { claimId?: string; partnerId?: string }): Promise<Settlement[]>;
  creditNotes(f?: { partnerId?: string; settlementId?: string }): Promise<CreditNote[]>;
  /** Settles accepted, not-yet-settled amounts; issues the credit note and queues the simulated ERP posting. */
  approve(input: { claimId: string; allocations: Array<{ lineId: string; amount: number }>; by: Actor }): Promise<{ settlement: Settlement; creditNote: CreditNote }>;
  markPosted(id: string, by: Actor): Promise<Settlement>;
  /** Only before posting (the Settler's undo). */
  reverse(id: string, by: Actor): Promise<Settlement>;
}

export interface ClaimPacksApi {
  list(f?: { principalId?: string; status?: ClaimPackStatus[] }): Promise<ClaimPack[]>;
  get(id: string): Promise<ClaimPack | null>;
  payments(f?: { claimPackId?: string }): Promise<PaymentConfirmation[]>;
  draft(input: Pick<ClaimPack, "principalId" | "promotionIds" | "cadence" | "periodStart" | "periodEnd" | "narrativeId">, by: Actor): Promise<ClaimPack>;
  /** `amount` comes from the 2C engine at submission and is fixed from then on. */
  submit(id: string, input: { byPersonId: string; amount: number }): Promise<ClaimPack>;
  confirm(id: string, input: { byPersonId: string }): Promise<ClaimPack>;
  dispute(id: string, input: { byPersonId: string; amount: number; reason: DisputeReason; body: string; slaDays: number }): Promise<Dispute>;
  recordPayment(id: string, input: { byPersonId: string; amount: number; reference: string; proofDocumentName: string }): Promise<PaymentConfirmation>;
}

export interface LearningApi {
  scorecards(f?: { promotionId?: string }): Promise<Scorecard[]>;
  recommendations(f?: { sourcePromotionId?: string }): Promise<NextCycleRecommendation[]>;
  aiOutputs(f?: { recordRef?: RecordRef; kind?: AiOutputKind }): Promise<AiOutput[]>;
  saveAiOutput(input: Omit<AiOutput, "id">, by: Actor): Promise<AiOutput>;
  finaliseScorecard(id: string, input: { byPersonId: string }): Promise<Scorecard>;
}

export interface AgentsApi {
  /** Newest first. */
  runs(f?: { agent?: AgentKey; since?: string; recordRef?: RecordRef }): Promise<AgentRun[]>;
  policies(): Promise<AgentPolicy[]>;
  updatePolicy(id: string, input: { byPersonId: string; enabled?: boolean; values?: Record<string, number> }): Promise<AgentPolicy>;
  /** Idempotent: a second run with the same idempotencyKey returns the first. */
  logRun(input: Omit<AgentRun, "id" | "undoneAt">): Promise<AgentRun>;
  /** Marks the run undone and applies its compensating action where one exists. Nothing is deleted. */
  undo(runId: string, input: { byPersonId: string }): Promise<AgentRun>;
}

export interface ActivityApi {
  /** Newest first. */
  list(f?: { recordRef?: RecordRef; limit?: number }): Promise<ActivityEntry[]>;
  append(input: Omit<ActivityEntry, "id" | "at">): Promise<ActivityEntry>;
}

export interface Services {
  readonly kind: "demo" | "kissflow";
  masters: MastersApi;
  envelopes: EnvelopesApi;
  promotions: PromotionsApi;
  execution: ExecutionApi;
  performance: PerformanceApi;
  claims: ClaimsApi;
  disputes: DisputesApi;
  settlements: SettlementsApi;
  claimPacks: ClaimPacksApi;
  learning: LearningApi;
  agents: AgentsApi;
  activity: ActivityApi;
  summary(scope?: SummaryScope): Promise<WorldSummary>;
  /** Called after every write with the collections it changed. */
  subscribe(listener: ServicesListener): Unsubscribe;
  /** Restores the starting state (Reset demo). */
  reset(): Promise<void>;
}
```

- [ ] **Step 4: Create `src/services/summary.ts`**

`src/services/summary.ts`:
```ts
// Pure read model behind WorldSummary. Any Services implementation can compute it from a World.
import { COLLECTION_KEYS, PROMOTION_STATUSES, type ClaimLine, type CollectionKey, type PromotionStage, type PromotionStatus, type World } from "@/domain/types";
import { PROMOTION_STAGES } from "@/ui/signature/geometry";
import type { SummaryScope, WorldSummary } from "./contracts";

const OPEN_DISPUTE = new Set(["raised", "with_retailer", "responded"]);

export function undecidedAmount(l: ClaimLine): number {
  return l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;
}

export function summarize(w: World, nowIso: string, scope: SummaryScope = {}): WorldSummary {
  const now = Date.parse(nowIso);
  const scoped = scope.principalId !== undefined || scope.partnerId !== undefined;
  const okParty = (principalId: string | null, partnerId: string | null) =>
    (scope.principalId === undefined || principalId === scope.principalId) && (scope.partnerId === undefined || partnerId === scope.partnerId);

  const promotions = w.promotions.filter((p) => okParty(p.principalId, p.partnerId));
  const promoIds = new Set(promotions.map((p) => p.id));
  const claims = w.claims.filter((c) => okParty(c.principalId, c.partnerId));
  const claimIds = new Set(claims.map((c) => c.id));
  const lines = w.claimLines.filter((l) => claimIds.has(l.claimId));
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const disputes = w.disputes.filter((d) => (d.claimId !== null ? claimIds.has(d.claimId) : okParty(d.principalId, d.partnerId)));
  const openDisputes = disputes.filter((d) => OPEN_DISPUTE.has(d.status));
  const today = nowIso.slice(0, 10);
  const recentRuns = scoped ? [] : w.agentRuns.filter((r) => Date.parse(r.at) <= now && Date.parse(r.at) > now - 86_400_000);

  const byStage = Object.fromEntries([...PROMOTION_STAGES.map((s) => s.key), "closed"].map((k) => [k, 0])) as Record<PromotionStage, number>;
  const byStatus = Object.fromEntries(PROMOTION_STATUSES.map((k) => [k, 0])) as Record<PromotionStatus, number>;
  for (const p of promotions) {
    byStage[p.stage] += 1;
    byStatus[p.status] += 1;
  }

  return {
    nowIso,
    counts: Object.fromEntries(COLLECTION_KEYS.map((k) => [k, w[k].length])) as Record<CollectionKey, number>,
    promotionsByStage: byStage,
    promotionsByStatus: byStatus,
    openClaims: claims.filter((c) => c.status === "open").length,
    claimLinesAwaitingDecision: lines.filter((l) => undecidedAmount(l) > 0).length,
    exceptions: w.matchResults.filter((m) => m.agentDecision === "escalated" && (lineById.get(m.claimLineId) ?? null) !== null && undecidedAmount(lineById.get(m.claimLineId) as ClaimLine) > 0).length,
    openDisputes: openDisputes.length,
    disputesPastSla: openDisputes.filter((d) => Date.parse(d.slaDueAt) < now).length,
    settlementsQueuedForErp: w.settlements.filter((s) => claimIds.has(s.claimId) && s.status === "approved" && s.erpPosting === "queued").length,
    claimPacksDraft: w.claimPacks.filter((p) => okParty(p.principalId, null) && !scope.partnerId && p.status === "draft").length,
    claimPacksAwaitingPrincipal: w.claimPacks.filter((p) => okParty(p.principalId, null) && !scope.partnerId && p.status === "submitted").length,
    termsAwaitingPartner: w.tradeTerms.filter((t) => promoIds.has(t.promotionId) && t.status === "sent").length,
    readinessAwaitingPartner: w.storeReadiness.filter((r) => promoIds.has(r.promotionId) && r.confirmedQty === null && Date.parse(r.confirmBy) > now).length,
    visitsToday: w.storeVisits.filter((v) => promoIds.has(v.promotionId) && v.status === "scheduled" && v.scheduledFor.startsWith(today)).length,
    envelopeRequestsPending: w.envelopeRequests.filter((r) => okParty(r.principalId, null) && !scope.partnerId && r.status === "pending").length,
    agentRunsLast24h: recentRuns.length,
    escalationsLast24h: recentRuns.filter((r) => r.outcome === "escalated").length
  };
}
```

- [ ] **Step 5: Create `src/services/demo/store.ts`**

`src/services/demo/store.ts`:
```ts
// In-memory world for the demo implementation, persisted to localStorage as a snapshot.
// Why a snapshot and not a mutation log: no replay (write logic can change between builds without corrupting
// saved state), and shiftWorld re-dates a saved snapshot onto today's calendar on load. The large static
// series (sell-out, ERP invoices) are never written, so they are left out and the snapshot stays small.
import { COLLECTION_KEYS, type CollectionKey, type World } from "@/domain/types";
import type { KeyValueStore } from "@/lib/storage";
import { toDubaiIso } from "@/lib/time";
import { SEED_VERSION } from "@/seed/constants";
import { shiftWorld } from "@/seed/shift";
import { buildSeedWorld } from "@/seed/world";
import type { ServicesListener, Unsubscribe } from "../contracts";

export const SNAPSHOT_KEY = "pg.demo.snapshot";
const STATIC_COLLECTIONS = new Set<CollectionKey>(["sellOut", "erpInvoices"]);
const SAVED_COLLECTIONS = COLLECTION_KEYS.filter((k) => !STATIC_COLLECTIONS.has(k));

interface Snapshot {
  version: number;
  offsetMs: number;
  collections: Partial<World>;
}

export interface DemoStore {
  /** The live world. Callers must not mutate it outside write(). */
  world(): World;
  nowIso(): string;
  /** Runs fn against the live world; on success saves and notifies, on a throw restores the touched collections. */
  write<T>(collections: CollectionKey[], fn: (w: World) => T): T;
  subscribe(listener: ServicesListener): Unsubscribe;
  reset(): void;
}

export function createDemoStore(opts: { storage: KeyValueStore; offsetMs: number; now: () => number }): DemoStore {
  const { storage, offsetMs } = opts;
  const listeners = new Set<ServicesListener>();
  const fresh = () => shiftWorld(buildSeedWorld(), offsetMs);

  function load(): World {
    const w = fresh();
    let snap: Snapshot | null = null;
    try {
      snap = JSON.parse(storage.get(SNAPSHOT_KEY) ?? "null") as Snapshot | null;
    } catch {
      snap = null;
    }
    if (snap === null || snap.version !== SEED_VERSION) return w;
    const saved = shiftWorld(snap.collections, offsetMs - snap.offsetMs);
    for (const k of SAVED_COLLECTIONS) if (saved[k] !== undefined) (w as unknown as Record<string, unknown>)[k] = saved[k];
    return w;
  }

  let world = load();

  function save(): void {
    const collections = Object.fromEntries(SAVED_COLLECTIONS.map((k) => [k, world[k]])) as Partial<World>;
    storage.set(SNAPSHOT_KEY, JSON.stringify({ version: SEED_VERSION, offsetMs, collections } satisfies Snapshot));
  }

  function emit(collections: CollectionKey[]): void {
    listeners.forEach((l) => l({ collections }));
  }

  return {
    world: () => world,
    nowIso: () => toDubaiIso(opts.now()),
    write(collections, fn) {
      const touched = [...new Set<CollectionKey>([...collections, "activity"])];
      const backup = touched.map((k) => [k, structuredClone(world[k])] as const);
      try {
        const result = fn(world);
        save();
        emit(touched);
        return result;
      } catch (e) {
        for (const [k, v] of backup) (world as unknown as Record<string, unknown>)[k] = v;
        throw e;
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reset() {
      storage.remove(SNAPSHOT_KEY);
      world = fresh();
      emit([...COLLECTION_KEYS]);
    }
  };
}
```

- [ ] **Step 6: Create `src/services/demo/reads.ts`**

Date filters (`from`, `to`, `since`) compare canonical ISO strings, which sort chronologically.

`src/services/demo/reads.ts`:
```ts
// The read half of the demo services. Every result is a deep copy, so callers (and the query cache) can never
// mutate the store by accident.
import type { RecordRef } from "@/domain/types";
import type { ActivityApi, AgentsApi, ClaimPacksApi, ClaimsApi, DisputesApi, EnvelopesApi, ExecutionApi, LearningApi, MastersApi, PerformanceApi, PromotionsApi, SettlementsApi } from "../contracts";
import { ServiceError } from "../contracts";
import type { DemoStore } from "./store";

const copy = <T>(x: T): Promise<T> => Promise.resolve(structuredClone(x));
const eq = <T>(value: T, wanted: T | undefined) => wanted === undefined || value === wanted;
const oneOf = <T>(value: T, wanted: readonly T[] | undefined) => wanted === undefined || wanted.includes(value);
const sameRef = (a: RecordRef, b: RecordRef | undefined) => b === undefined || (a.kind === b.kind && a.id === b.id);
const inRange = (iso: string, from?: string, to?: string) => (from === undefined || iso >= from) && (to === undefined || iso <= to);
/** Newest first; entries written in the same second keep their write order (ids ascend). */
const newestFirst = <T extends { at: string; id: string }>(xs: T[]) => [...xs].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));

export function mastersReads(s: DemoStore): MastersApi {
  const w = () => s.world();
  return {
    principals: () => copy(w().principals),
    brands: () => copy(w().brands),
    categories: () => copy(w().categories),
    skus: (f = {}) => {
      const brandIds = f.principalId === undefined ? null : new Set(w().brands.filter((b) => b.principalId === f.principalId).map((b) => b.id));
      return copy(w().skus.filter((x) => eq(x.brandId, f.brandId) && (brandIds === null || brandIds.has(x.brandId))));
    },
    retailPartners: () => copy(w().retailPartners),
    stores: (f = {}) => copy(w().stores.filter((x) => eq(x.partnerId, f.partnerId))),
    mechanics: () => copy(w().mechanics),
    seasonalWindows: () => copy(w().seasonalWindows),
    authorityRules: () => copy(w().authorityRules),
    policy: () => {
      const p = w().policies[0];
      if (p === undefined) throw new ServiceError("not_found", "No policy is configured.");
      return copy(p);
    },
    people: (f = {}) => copy(w().people.filter((x) => eq(x.role, f.role) && eq(x.orgId, f.orgId))),
    person: (id) => copy(w().people.find((x) => x.id === id) ?? null)
  };
}

export function envelopeReads(s: DemoStore): Pick<EnvelopesApi, "list" | "get" | "budgets" | "requests"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().supportEnvelopes.filter((x) => eq(x.principalId, f.principalId))),
    get: (id) => copy(w().supportEnvelopes.find((x) => x.id === id) ?? null),
    budgets: (f = {}) => copy(w().tradeBudgets.filter((x) => eq(x.principalId, f.principalId))),
    requests: (f = {}) => copy(w().envelopeRequests.filter((x) => eq(x.principalId, f.principalId) && oneOf(x.status, f.status)))
  };
}

export function promotionReads(s: DemoStore): Pick<PromotionsApi, "list" | "get" | "lines"> {
  const w = () => s.world();
  return {
    list: (f = {}) =>
      copy(w().promotions.filter((p) => oneOf(p.id, f.ids) && oneOf(p.stage, f.stage) && oneOf(p.status, f.status) && eq(p.principalId, f.principalId) && eq(p.partnerId, f.partnerId) && eq(p.envelopeId, f.envelopeId) && eq(p.ownerId, f.ownerId))),
    get: (id) => copy(w().promotions.find((p) => p.id === id) ?? null),
    lines: (promotionId) => copy(w().promotionLines.filter((l) => l.promotionId === promotionId))
  };
}

export function executionReads(s: DemoStore): Pick<ExecutionApi, "terms" | "readiness" | "visits" | "evidence"> {
  const w = () => s.world();
  return {
    terms: (f = {}) => copy(w().tradeTerms.filter((t) => eq(t.promotionId, f.promotionId) && eq(t.partnerId, f.partnerId) && oneOf(t.status, f.status))),
    readiness: (f = {}) => copy(w().storeReadiness.filter((r) => eq(r.promotionId, f.promotionId) && eq(r.storeId, f.storeId))),
    visits: (f = {}) =>
      copy(w().storeVisits.filter((v) => eq(v.promotionId, f.promotionId) && eq(v.storeId, f.storeId) && eq(v.merchandiserId, f.merchandiserId) && oneOf(v.status, f.status) && (f.on === undefined || v.scheduledFor.startsWith(f.on)))),
    evidence: (f = {}) => copy(w().evidence.filter((e) => eq(e.promotionId, f.promotionId) && eq(e.storeId, f.storeId)))
  };
}

export function performanceReads(s: DemoStore): PerformanceApi {
  const w = () => s.world();
  return {
    sellOut: (f) => copy(w().sellOut.filter((r) => (f.skuIds === undefined || f.skuIds.includes(r.skuId)) && eq(r.partnerId, f.partnerId) && inRange(r.weekStart, f.from, f.to))),
    erpInvoices: (f = {}) => copy(w().erpInvoices.filter((i) => eq(i.partnerId, f.partnerId) && eq(i.principalId, f.principalId) && inRange(i.invoiceDate, f.from, f.to)))
  };
}

export function claimReads(s: DemoStore): Pick<ClaimsApi, "list" | "get" | "lines" | "matchResults"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().claims.filter((c) => eq(c.partnerId, f.partnerId) && eq(c.principalId, f.principalId) && eq(c.promotionId, f.promotionId) && oneOf(c.status, f.status))),
    get: (id) => copy(w().claims.find((c) => c.id === id) ?? null),
    lines: (f) => copy(w().claimLines.filter((l) => eq(l.claimId, f.claimId) && eq(l.promotionId, f.promotionId)).sort((a, b) => a.lineNo - b.lineNo)),
    matchResults: (f) => {
      const lineIds = f.claimId === undefined ? null : new Set(w().claimLines.filter((l) => l.claimId === f.claimId).map((l) => l.id));
      return copy(w().matchResults.filter((m) => eq(m.claimLineId, f.claimLineId) && (lineIds === null || lineIds.has(m.claimLineId))));
    }
  };
}

export function disputeReads(s: DemoStore): Pick<DisputesApi, "list" | "get"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().disputes.filter((d) => oneOf(d.status, f.status) && eq(d.partnerId, f.partnerId) && eq(d.principalId, f.principalId) && eq(d.claimId, f.claimId))),
    get: (id) => copy(w().disputes.find((d) => d.id === id) ?? null)
  };
}

export function settlementReads(s: DemoStore): Pick<SettlementsApi, "list" | "creditNotes"> {
  const w = () => s.world();
  return {
    list: (f = {}) => {
      const claimIds = f.partnerId === undefined ? null : new Set(w().claims.filter((c) => c.partnerId === f.partnerId).map((c) => c.id));
      return copy(w().settlements.filter((x) => eq(x.claimId, f.claimId) && (claimIds === null || claimIds.has(x.claimId))));
    },
    creditNotes: (f = {}) => copy(w().creditNotes.filter((c) => eq(c.partnerId, f.partnerId) && eq(c.settlementId, f.settlementId)))
  };
}

export function claimPackReads(s: DemoStore): Pick<ClaimPacksApi, "list" | "get" | "payments"> {
  const w = () => s.world();
  return {
    list: (f = {}) => copy(w().claimPacks.filter((p) => eq(p.principalId, f.principalId) && oneOf(p.status, f.status))),
    get: (id) => copy(w().claimPacks.find((p) => p.id === id) ?? null),
    payments: (f = {}) => copy(w().paymentConfirmations.filter((p) => eq(p.claimPackId, f.claimPackId)))
  };
}

export function learningReads(s: DemoStore): Pick<LearningApi, "scorecards" | "recommendations" | "aiOutputs"> {
  const w = () => s.world();
  return {
    scorecards: (f = {}) => copy(w().scorecards.filter((x) => eq(x.promotionId, f.promotionId))),
    recommendations: (f = {}) => copy(w().nextCycleRecommendations.filter((x) => eq(x.sourcePromotionId, f.sourcePromotionId))),
    aiOutputs: (f = {}) => copy(w().aiOutputs.filter((o) => sameRef(o.recordRef, f.recordRef) && eq(o.kind, f.kind)))
  };
}

export function agentReads(s: DemoStore): Pick<AgentsApi, "runs" | "policies"> {
  const w = () => s.world();
  return {
    runs: (f = {}) => copy(newestFirst(w().agentRuns.filter((r) => eq(r.agent, f.agent) && (f.since === undefined || r.at >= f.since) && (f.recordRef === undefined || r.recordsTouched.some((t) => sameRef(t, f.recordRef)))))),
    policies: () => copy(w().agentPolicies)
  };
}

export function activityReads(s: DemoStore): Pick<ActivityApi, "list"> {
  return {
    list: (f = {}) => copy(newestFirst(s.world().activity.filter((a) => sameRef(a.recordRef, f.recordRef))).slice(0, f.limit ?? Number.POSITIVE_INFINITY))
  };
}
```

- [ ] **Step 7: Verify**

Run: `npx vitest run src/services && npx vitest run && npm run typecheck`
Expected: 9 passed (5 store + 4 reads); 192 in total; typecheck clean.

- [ ] **Step 8: Commit**

```bash
git add src/services
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(services): typed contracts, summary read model, demo store with snapshot persistence and reads" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 11: Demo services writes and the contract tests

**Files:**
- Create: `src/services/demo/support.ts`, `src/services/demo/writes-plan.ts`, `src/services/demo/writes-field.ts`, `src/services/demo/writes-money.ts`, `src/services/demo/writes-agents.ts`, `src/services/demo/index.ts`, `src/services/demo/services.test.ts`

**Interfaces:**
- Consumes: `contracts.ts`, `summary.ts` (`summarize`, `undecidedAmount`), `store.ts`, `reads.ts` (Task 10); `integrityErrors` (Task 8); `memoryStore`, `browserStore`, `KeyValueStore` (Task 9); `addDays` (`@/lib/time`); `RECORD_KIND_COLLECTION` (`@/domain/types`).
- Produces:
  - `src/services/demo/support.ts`: `must`, `refuse`, `invalid`, `nextNumber(ids, prefix, width = 4)`, `aed`, `log(w, at, actor, action, recordRef, summary, note?)`, `human(personId)`, `copyOf`
  - write halves: `envelopeWrites`, `promotionWrites` (`writes-plan.ts`); `executionWrites` (`writes-field.ts`); `claimWrites`, `disputeWrites`, `settlementWrites`, `claimPackWrites`, `settledAmount(w, lineId)` (`writes-money.ts`); `learningWrites`, `agentWrites`, `activityWrites` (`writes-agents.ts`)
  - `src/services/demo/index.ts`: `interface ServicesClock { now(): number; readonly worldOffsetMs: number }`, `interface DemoServices extends Services { debugWorld(): World }`, `createDemoServices(opts: { clock: ServicesClock; storage?: KeyValueStore }): DemoServices`
  - New record ids: promotions `PRM-<start year>-<nnnn>` (next after the highest, e.g. `PRM-2027-0008`), envelope requests `ER-<yyyy>-<nnn>`, disputes `DSP-<yyyy>-<nnn>`, settlements `STL-<yyyy>-<nnnn>`, credit notes `CN-<yyyy>-<nnnn>`, claim packs `CP-<yyyy>-<nnn>`, payments `PAY-<yyyy>-<nnn>`, evidence `EV-N-<nnnn>`, AI outputs `AI-N-<nnnn>`, agent runs `AR-N-<nnnn>`, activity `ACT-<nnnn>`; a new envelope from request `ER-2026-017` is `env-er-2026-017`

- [ ] **Step 1: Write the failing test `src/services/demo/services.test.ts`**

It runs Act 7 (Ramadan Hydration through both approval steps) and Acts 2–3 (58,800 disputed, 46,800 recovered, 12,000 accepted, then settled and closed), calls every write at least once, checks refusals, idempotent agent runs, persistence, subscribe and reset, and ends every test with `integrityErrors` empty.

`src/services/demo/services.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import type { Actor } from "@/domain/types";
import { memoryStore, type KeyValueStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { integrityErrors } from "@/seed/integrity";
import { ServiceError } from "../contracts";
import { createDemoServices, type DemoServices } from "./index";

const rania: Actor = { kind: "human", personId: "ps-rania" };
const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const faisal: Actor = { kind: "human", personId: "ps-faisal" };

function make(storage: KeyValueStore = memoryStore()): DemoServices {
  return createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage });
}
function intact(svc: DemoServices): void {
  expect(integrityErrors(svc.debugWorld())).toEqual([]);
}
async function refusedWith(p: Promise<unknown>, code: ServiceError["code"]): Promise<void> {
  await expect(p).rejects.toBeInstanceOf(ServiceError);
  await expect(p).rejects.toMatchObject({ code });
}

describe("demo services: envelopes", () => {
  it("drafts, submits and approves requests: a new envelope is created and a top-up raises the cap", async () => {
    const svc = make();
    const draft = await svc.envelopes.createRequest({ kind: "top_up", principalId: "pr-orchardline", envelopeId: "env-orc-fy27h1", name: "Orchardline FY27 H1 top-up", amount: 100_000, brandIds: ["br-orchard-bars"], periodStart: "2027-01-01T00:00:00+04:00", periodEnd: "2027-06-30T00:00:00+04:00", objective: "Ramadan bars", requestedById: "ps-arjun" }, { kind: "human", personId: "ps-arjun" });
    expect(draft).toMatchObject({ id: "ER-2026-019", status: "draft" });
    await svc.envelopes.submitRequest(draft.id, { kind: "human", personId: "ps-arjun" });
    await svc.envelopes.decideRequest(draft.id, { decision: "approved", byPersonId: "ps-claire" });
    expect((await svc.envelopes.get("env-orc-fy27h1"))?.cap).toBe(1_500_000);
    const created = await svc.envelopes.decideRequest("ER-2026-017", { decision: "approved", byPersonId: "ps-daniel", note: "Agreed" });
    expect(await svc.envelopes.get(created.envelopeId ?? "")).toMatchObject({ cap: 2_600_000, principalId: "pr-halden", tradeBudgetId: "tb-halden-fy27" });
    await refusedWith(svc.envelopes.decideRequest("ER-2026-017", { decision: "rejected", byPersonId: "ps-daniel" }), "invalid_state");
    intact(svc);
  });
});

describe("demo services: promotions", () => {
  it("creates a draft inside an approved envelope and refuses one outside it (BR1)", async () => {
    const svc = make();
    const input = { name: "Eid Juice Stack", brandId: "br-halden-chill", partnerId: "rp-dunefresh", envelopeId: "env-hal-fy27h1", ownerId: "ps-omar", start: "2027-03-10T00:00:00+04:00", end: "2027-03-20T00:00:00+04:00", seasonalWindowId: "sw-eid-fitr-2027", objective: "Eid baskets", successMetric: "Incremental cases", lines: [{ mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeId: null, plannedQty: 5_000, unitRate: 7, targetQty: null, note: null }] };
    const p = await svc.promotions.createDraft(input, rania);
    expect(p).toMatchObject({ id: "PRM-2027-0008", status: "draft", stage: "proposal", plannedSpend: 35_000, principalId: "pr-halden", mechanicIds: ["mech-price-off"] });
    expect(p.storeIds).toHaveLength(9);
    await refusedWith(svc.promotions.createDraft({ ...input, brandId: "br-orchard-bars" }, rania), "invalid_input");
    intact(svc);
  });
  it("runs Act 7 on Ramadan Hydration: edit, submit, funds step, authority step, then the plan is locked (BR4)", async () => {
    const svc = make();
    const rh = await svc.promotions.updateDraft("PRM-2027-0007", { partnerCommitment: "14 gondola ends", agreeProposal: true }, rania);
    expect(rh.stage).toBe("budget");
    const submitted = await svc.promotions.submit("PRM-2027-0007", rania);
    expect(submitted).toMatchObject({ status: "pending_funds", stage: "approve", requestedSpend: 610_000 });
    await svc.promotions.approveFunds("PRM-2027-0007", { byPersonId: "ps-arjun", note: "Within envelope after reallocation", next: "authority" });
    const approved = await svc.promotions.approveAuthority("PRM-2027-0007", { byPersonId: "ps-tariq", note: "Approve with note" });
    expect(approved).toMatchObject({ status: "approved", stage: "publish" });
    expect(approved.approvals.map((a) => [a.step, a.decision, a.byId])).toEqual([["funds", "approved_with_note", "ps-arjun"], ["authority", "approved_with_note", "ps-tariq"]]);
    await refusedWith(svc.promotions.updateDraft("PRM-2027-0007", { name: "late change" }, rania), "invalid_state");
    intact(svc);
  });
  it("replaces draft lines, sends back, rejects and advances only forward", async () => {
    const svc = make();
    const p = await svc.promotions.updateDraft("PRM-2026-0172", { lines: [{ mechanicId: "mech-display", skuId: null, storeId: "st-pg-al-barsha", plannedQty: 4, unitRate: 5_000, targetQty: 1_200, note: null }] }, rania);
    expect([p.plannedSpend, (await svc.promotions.lines("PRM-2026-0172")).length]).toEqual([20_000, 1]);
    expect((await svc.promotions.sendBack("PRM-2026-0170", { byPersonId: "ps-arjun", note: "Trim the flyer" })).status).toBe("sent_back");
    expect((await svc.promotions.reject("PRM-2026-0166", { byPersonId: "ps-tariq", note: "Overlaps the Ramadan plan" })).status).toBe("rejected");
    await refusedWith(svc.promotions.sendBack("PRM-2026-0163", { byPersonId: "ps-arjun", note: " " }), "invalid_input");
    expect((await svc.promotions.advance("PRM-2026-0137", "closed", rania)).status).toBe("closed");
    await refusedWith(svc.promotions.advance("PRM-2026-0149", "publish", rania), "invalid_state");
    intact(svc);
  });
});

describe("demo services: execution", () => {
  it("accepts terms, confirms readiness (BR12), records receipt, completes a visit, adds and overrides evidence", async () => {
    const svc = make();
    await svc.execution.acceptTerms("TT-2026-0152", { byPersonId: "ps-faisal", slotsCommitted: "Gondola end in all 14 stores" });
    expect((await svc.promotions.get("PRM-2026-0152"))?.stage).toBe("readiness");
    await refusedWith(svc.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: -1 }), "invalid_input");
    await refusedWith(svc.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: 1.5 }), "invalid_input");
    await svc.execution.confirmReadiness("RD-2026-0153-jvc", { byPersonId: "ps-faisal", confirmedQty: 900 });
    expect((await svc.execution.recordReceipt("RD-2026-0153-jvc", { byPersonId: "ps-faisal", receivedQty: 876 })).redispatchRequested).toBe(true);
    const visit = await svc.execution.recordVisit("VS-2026-0149-mirdif", { byPersonId: "ps-joel", checklist: [{ label: "Display built", done: true }], note: null });
    expect(visit.status).toBe("completed");
    const ev = await svc.execution.addEvidence({ visitId: visit.id, promotionId: "PRM-2026-0149", storeId: "st-pg-mirdif", capturedBy: { kind: "field", personId: "ps-joel" }, lat: 25.218, lng: 55.421, geofence: "inside", photo: { kind: "illustration", seed: "new", display: true, priceTag: "promo", brandHue: 150 }, verdicts: [], source: "pending", aiConfidence: null }, { kind: "human", personId: "ps-joel" });
    expect(ev).toMatchObject({ id: "EV-N-0001", capturedAt: DEMO_DESIGN_NOW });
    const over = await svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-rania", check: "price", state: "pass", note: "Tag fixed by 4 pm" });
    expect(over.override?.state).toBe("pass");
    intact(svc);
  });
});

describe("demo services: claims, disputes and settlements", () => {
  it("runs Acts 2–3: 58,800 disputed, 46,800 recovered, 12,000 accepted on new evidence, then settles and closes", async () => {
    const svc = make();
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: mariam });
    const d4 = (await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by: mariam, note: "No proof for 3 stores", dispute: { reason: "missing_evidence", storeIds: ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], slaDays: 10 } })).dispute;
    const d5 = (await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } })).dispute;
    if (d4 === null || d5 === null) throw new Error("disputes missing");
    expect([d4.id, d5.id, d4.slaDueAt]).toEqual(["DSP-2026-031", "DSP-2026-032", "2026-10-04T09:00:00+04:00"]);
    await refusedWith(svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 1, by: mariam }), "invalid_input");
    await svc.disputes.move(d4.id, "with_retailer", mariam);
    expect((await svc.disputes.respond(d4.id, { by: faisal, body: "Two stores accepted; photo attached for Motor City" })).status).toBe("responded");
    await svc.disputes.resolve(d4.id, { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
    await svc.disputes.resolve(d5.id, { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
    await refusedWith(svc.disputes.resolve(d5.id, { byPersonId: "ps-mariam", recovered: 1, accepted: 0, writtenOff: 0 }), "invalid_state");
    const lines = await svc.claims.lines({ claimId: "DN-PG-2291" });
    const l4 = lines[3];
    const l5 = lines[4];
    expect([d4.amount + d5.amount, l4.recoveredAmount + l5.recoveredAmount, 12_000]).toEqual([58_800, 46_800, 12_000]);
    const { settlement, creditNote } = await svc.settlements.approve({ claimId: "DN-PG-2291", allocations: [{ lineId: l4.id, amount: l4.acceptedAmount }], by: mariam });
    expect([settlement.amount, creditNote.amount, settlement.erpPosting]).toEqual([144_000, 144_000, "queued"]);
    expect((await svc.claims.get("DN-PG-2291"))?.status).toBe("closed");
    intact(svc);
  });
  it("ingests a document, records a match, writes off, attaches a letter, posts and reverses settlements", async () => {
    const svc = make();
    const claim = await svc.claims.ingestDocument({ documentNumber: "DF-CLM-0620", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "DF-CLM-0620.xlsx", documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DF-0620-1", periodStart: "2026-08-17T00:00:00+04:00", periodEnd: "2026-09-13T00:00:00+04:00", claimedQty: 3, claimedAmount: 4_000 }] }, { kind: "agent", agent: "claim_intake" });
    expect(claim).toMatchObject({ id: "DF-CLM-0620", status: "open", receivedAt: DEMO_DESIGN_NOW });
    await refusedWith(svc.claims.ingestDocument({ documentNumber: "DN-PG-2291" } as never, mariam), "invalid_input");
    const m = await svc.claims.recordMatch({ claimLineId: "DF-CLM-0620-L1", promotionLineIds: [], erpInvoiceIds: [], evidenceIds: [], duplicateOfLineId: null, agentDecision: "escalated", agentRunId: null, explanationId: null }, { kind: "agent", agent: "exception_worker" });
    expect(m.id).toBe("MR-DF-CLM-0620-L1");
    await svc.claims.decideLine({ lineId: "DF-CLM-0620-L1", action: "write_off", amount: 4_000, by: { kind: "human", personId: "ps-arjun" }, note: "Below the recovery threshold" });
    expect((await svc.claims.get("DF-CLM-0620"))?.status).toBe("closed");
    await svc.disputes.attachLetter("DSP-2026-030", "AI-MX-DN-PG-2291-L5", mariam);
    expect((await svc.settlements.markPosted("STL-2026-0319", mariam)).status).toBe("posted");
    await refusedWith(svc.settlements.reverse("STL-2026-0319", mariam), "invalid_state");
    expect((await svc.settlements.reverse("STL-2026-0320", mariam)).status).toBe("reversed");
    expect((await svc.settlements.creditNotes({ settlementId: "STL-2026-0320" }))[0].status).toBe("void");
    intact(svc);
  });
});

describe("demo services: claim packs, learning, agents, activity", () => {
  it("submits, confirms and pays the Summer Chill pack; a principal can dispute another pack", async () => {
    const svc = make();
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 444_200 });
    expect((await svc.claimPacks.confirm("CP-2026-014", { byPersonId: "ps-daniel" })).statementNo).toBe("SOA-2026-014");
    const pay = await svc.claimPacks.recordPayment("CP-2026-014", { byPersonId: "ps-mariam", amount: 444_200, reference: "HB-PAY-90117", proofDocumentName: "HB-PAY-90117.pdf" });
    expect(pay.id).toBe("PAY-2026-012");
    expect((await svc.claimPacks.get("CP-2026-014"))?.status).toBe("paid");
    const draft = await svc.claimPacks.draft({ principalId: "pr-orchardline", promotionIds: ["PRM-2026-0137"], cadence: "monthly", periodStart: "2026-07-01T00:00:00+04:00", periodEnd: "2026-08-31T00:00:00+04:00", narrativeId: null }, { kind: "agent", agent: "principal_reporter" });
    await svc.claimPacks.submit(draft.id, { byPersonId: "ps-mariam", amount: 109_950 });
    const d = await svc.claimPacks.dispute(draft.id, { byPersonId: "ps-claire", amount: 2_200, reason: "over_claim", body: "Two sessions lack photos", slaDays: 10 });
    expect([d.claimPackId, (await svc.claimPacks.get(draft.id))?.status]).toEqual([draft.id, "disputed"]);
    await refusedWith(svc.claimPacks.draft({ principalId: "pr-halden", promotionIds: ["PRM-2026-0137"], cadence: "monthly", periodStart: "2026-07-01T00:00:00+04:00", periodEnd: "2026-07-31T00:00:00+04:00", narrativeId: null }, mariam), "invalid_input");
    intact(svc);
  });
  it("stores AI outputs, finalises a review, logs runs idempotently, updates a policy and undoes the planner's draft", async () => {
    const svc = make();
    const ai = await svc.learning.saveAiOutput({ kind: "approval_brief", recordRef: { kind: "promotion", id: "PRM-2027-0007" }, tag: "AI + rules", state: "ready", model: "gemini-3.8-flash", basis: "plan and envelope", generatedAt: DEMO_DESIGN_NOW, text: "Approve with note.", textAr: null }, { kind: "agent", agent: "next_cycle_planner" });
    expect(ai.id).toBe("AI-N-0001");
    expect((await svc.learning.finaliseScorecard("SC-PRM-2026-0137", { byPersonId: "ps-rania" })).status).toBe("final");
    const input = { agent: "evidence_chaser" as const, trigger: { kind: "clock" as const, event: "tick" }, inputs: {}, actions: ["Nudged"], recordsTouched: [{ kind: "promotion" as const, id: "PRM-2026-0149" }], policyApplied: {}, confidence: null, outcome: "done" as const, escalatedTo: null, undo: null, model: null, tokens: null, idempotencyKey: "evidence_chaser:PRM-2026-0149:tick-1", at: DEMO_DESIGN_NOW, note: "Nudged Mirdif" };
    const first = await svc.agents.logRun(input);
    const before = svc.debugWorld().activity.length;
    expect((await svc.agents.logRun(input)).id).toBe(first.id);
    expect(svc.debugWorld().activity.length).toBe(before);
    expect((await svc.agents.updatePolicy("ap-settler", { byPersonId: "ps-leena", values: { valueLimit: 100_000 } })).values).toEqual({ minConfidence: 0.9, valueLimit: 100_000 });
    await svc.agents.undo("AR-NCP-PRM-2026-0142", { byPersonId: "ps-rania" });
    expect((await svc.promotions.get("PRM-2027-0007"))?.status).toBe("withdrawn");
    await refusedWith(svc.agents.undo("AR-NCP-PRM-2026-0142", { byPersonId: "ps-rania" }), "invalid_state");
    await refusedWith(svc.agents.undo("AR-INT-DN-PG-2291", { byPersonId: "ps-mariam" }), "invalid_state");
    intact(svc);
  });
  it("appends one activity entry per write, persists across reloads, notifies subscribers and resets to the seed", async () => {
    const storage = memoryStore();
    const svc = make(storage);
    const heard: string[][] = [];
    svc.subscribe((c) => heard.push(c.collections));
    const before = (await svc.activity.list()).length;
    await svc.activity.append({ actor: rania, action: "note.added", recordRef: { kind: "promotion", id: "PRM-2026-0142" }, summary: "Called Faisal", note: null });
    await svc.promotions.submit("PRM-2026-0174", rania);
    const log = await svc.activity.list({ limit: 2 });
    expect([(await svc.activity.list()).length - before, log[0].action]).toEqual([2, "promotion.submitted"]);
    expect(heard).toEqual([["activity"], ["promotions", "activity"]]);
    expect((await make(storage).promotions.get("PRM-2026-0174"))?.status).toBe("pending_funds");
    await svc.reset();
    expect((await svc.promotions.get("PRM-2026-0174"))?.status).toBe("draft");
    expect((await make(storage).promotions.get("PRM-2026-0174"))?.status).toBe("draft");
    expect((await svc.summary()).openClaims).toBe(3);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/services/demo/services.test.ts`
Expected: FAIL — `Failed to resolve import "./index"`.

- [ ] **Step 3: Create `src/services/demo/support.ts`**

`src/services/demo/support.ts`:
```ts
// Small helpers shared by the demo write modules.
import type { ActivityEntry, Actor, RecordRef, World } from "@/domain/types";
import { ServiceError } from "../contracts";

export function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new ServiceError("not_found", `${what} was not found.`);
  return value;
}

export function refuse(message: string): never {
  throw new ServiceError("invalid_state", message);
}

export function invalid(message: string): never {
  throw new ServiceError("invalid_input", message);
}

/** Next human number after the highest existing one with this prefix, e.g. nextNumber(ids, "PRM-2027-") → "PRM-2027-0008". */
export function nextNumber(ids: string[], prefix: string, width = 4): string {
  const max = ids.filter((id) => id.startsWith(prefix)).reduce((m, id) => Math.max(m, Number(id.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(width, "0")}`;
}

export const aed = (n: number) => `AED ${n.toLocaleString("en-US")}`;

/** Appends to the activity log (BR14). Every demo write calls this. */
export function log(w: World, at: string, actor: Actor, action: string, recordRef: RecordRef, summary: string, note: string | null = null): ActivityEntry {
  const entry: ActivityEntry = { id: nextNumber(w.activity.map((a) => a.id), "ACT-"), at, actor, action, recordRef, summary, note };
  w.activity.push(entry);
  return entry;
}

export const human = (personId: string): Actor => ({ kind: "human", personId });
export const copyOf = <T>(x: T): T => structuredClone(x);
```

- [ ] **Step 4: Create `src/services/demo/writes-plan.ts`**

`async (…) => s.write(…)` makes a synchronous refusal inside `write` reject the returned promise, and `write` restores the touched collections, so a refused write leaves no trace.

`src/services/demo/writes-plan.ts`:
```ts
// Demo writes for envelopes and promotions. Rules that need maths (authority routing, envelope headroom) are
// decided by the 2C engines and passed in; these writes only enforce state transitions and plain data rules.
import type { Actor, ApprovalEntry, Promotion, PromotionLine, PromotionStage, World } from "@/domain/types";
import type { DraftInput, EnvelopesApi, LineInput, PromotionsApi } from "../contracts";
import { aed, copyOf, human, invalid, log, must, nextNumber, refuse } from "./support";
import type { DemoStore } from "./store";

const AFTER_APPROVAL: PromotionStage[] = ["publish", "readiness", "execute", "claim", "settle", "review", "closed"];

function buildLines(promotionId: string, lines: LineInput[]): PromotionLine[] {
  if (lines.length === 0) invalid("A promotion needs at least one line.");
  return lines.map((l, i) => {
    if (!(l.plannedQty >= 0) || !(l.unitRate >= 0)) invalid("Line quantities and rates must be zero or more.");
    return { id: `${promotionId}-L${i + 1}`, promotionId, plannedSpend: l.plannedQty * l.unitRate, ...l };
  });
}

function applyLines(w: World, p: Promotion, lines: PromotionLine[]): void {
  w.promotionLines = [...w.promotionLines.filter((l) => l.promotionId !== p.id), ...lines];
  p.plannedSpend = lines.reduce((a, l) => a + l.plannedSpend, 0);
  p.mechanicIds = [...new Set(lines.map((l) => l.mechanicId))];
}

/** BR1: an approved envelope must cover the brand and the whole window. */
function checkEnvelope(w: World, envelopeId: string, brandId: string, start: string, end: string): void {
  const env = must(w.supportEnvelopes.find((e) => e.id === envelopeId), `Envelope ${envelopeId}`);
  if (env.status !== "approved" || !env.brandIds.includes(brandId) || start < env.periodStart || end > env.periodEnd) invalid(`${env.name} does not cover this brand and window.`);
}

export function envelopeWrites(s: DemoStore): Pick<EnvelopesApi, "createRequest" | "submitRequest" | "decideRequest"> {
  return {
    createRequest: async (input, by) =>
      s.write(["envelopeRequests"], (w) => {
        must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        if (input.kind === "top_up") must(w.supportEnvelopes.find((e) => e.id === input.envelopeId), `Envelope ${input.envelopeId ?? ""}`);
        if (!(input.amount > 0)) invalid("The amount must be more than zero.");
        const id = nextNumber(w.envelopeRequests.map((r) => r.id), `ER-${s.nowIso().slice(0, 4)}-`, 3);
        const r = { ...input, id, status: "draft" as const, submittedAt: null, decidedById: null, decidedAt: null, note: null };
        w.envelopeRequests.push(r);
        log(w, s.nowIso(), by, "envelopeRequest.created", { kind: "envelopeRequest", id }, `Drafted ${input.name} for ${aed(input.amount)}`);
        return copyOf(r);
      }),
    submitRequest: async (id, by) =>
      s.write(["envelopeRequests"], (w) => {
        const r = must(w.envelopeRequests.find((x) => x.id === id), `Envelope request ${id}`);
        if (r.status !== "draft") refuse("Only a draft request can be submitted.");
        r.status = "pending";
        r.submittedAt = s.nowIso();
        log(w, s.nowIso(), by, "envelopeRequest.submitted", { kind: "envelopeRequest", id }, `Sent ${r.name} to the principal`);
        return copyOf(r);
      }),
    decideRequest: async (id, input) =>
      s.write(["envelopeRequests", "supportEnvelopes"], (w) => {
        const r = must(w.envelopeRequests.find((x) => x.id === id), `Envelope request ${id}`);
        if (r.status !== "pending") refuse("Only a pending request can be decided.");
        const now = s.nowIso();
        if (input.decision === "approved" && r.kind === "top_up") {
          must(w.supportEnvelopes.find((e) => e.id === r.envelopeId), `Envelope ${r.envelopeId ?? ""}`).cap += r.amount;
        } else if (input.decision === "approved") {
          const fy = `FY${r.periodStart.slice(2, 4)}`;
          const budget = w.tradeBudgets.find((b) => b.principalId === r.principalId && b.fiscalYear === fy) ?? must(w.tradeBudgets.find((b) => b.principalId === r.principalId), `Trade budget for ${r.principalId}`);
          const envelopeId = `env-${id.toLowerCase()}`;
          const categoryIds = [...new Set(w.brands.filter((b) => r.brandIds.includes(b.id)).map((b) => b.categoryId))];
          w.supportEnvelopes.push({ id: envelopeId, name: r.name, principalId: r.principalId, brandIds: r.brandIds, categoryIds, tradeBudgetId: budget.id, periodStart: r.periodStart, periodEnd: r.periodEnd, supportRatePct: 0.06, cap: r.amount, status: "approved", approvedById: input.byPersonId, approvedAt: now, reportingCadence: "per_promotion" });
          r.envelopeId = envelopeId;
        }
        r.status = input.decision;
        r.decidedById = input.byPersonId;
        r.decidedAt = now;
        r.note = input.note ?? null;
        log(w, now, human(input.byPersonId), `envelopeRequest.${input.decision}`, { kind: "envelopeRequest", id }, `${input.decision === "approved" ? "Approved" : "Rejected"} ${r.name}`, r.note);
        return copyOf(r);
      })
  };
}

export function promotionWrites(s: DemoStore): Omit<PromotionsApi, "list" | "get" | "lines"> {
  const find = (w: World, id: string) => must(w.promotions.find((p) => p.id === id), `Promotion ${id}`);
  const approval = (w: World, id: string, entry: Omit<ApprovalEntry, "at">, next: Partial<Promotion>, action: string, summary: string) => {
    const p = find(w, id);
    p.approvals.push({ ...entry, at: s.nowIso() });
    Object.assign(p, next);
    log(w, s.nowIso(), human(entry.byId), action, { kind: "promotion", id }, summary, entry.note);
    return copyOf(p);
  };
  const pendingStep = (p: Promotion): "funds" | "authority" => {
    if (p.status === "pending_funds") return "funds";
    if (p.status === "pending_authority") return "authority";
    return refuse(`${p.name} is not awaiting approval.`);
  };
  return {
    createDraft: async (input: DraftInput, by: Actor) =>
      s.write(["promotions", "promotionLines"], (w) => {
        const brand = must(w.brands.find((b) => b.id === input.brandId), `Brand ${input.brandId}`);
        must(w.retailPartners.find((r) => r.id === input.partnerId), `Retail partner ${input.partnerId}`);
        if (input.end < input.start) invalid("The window ends before it starts.");
        checkEnvelope(w, input.envelopeId, brand.id, input.start, input.end);
        const id = nextNumber(w.promotions.map((p) => p.id), `PRM-${input.start.slice(0, 4)}-`);
        const now = s.nowIso();
        const p: Promotion = {
          id, name: input.name, principalId: brand.principalId, brandId: brand.id, partnerId: input.partnerId, envelopeId: input.envelopeId, ownerId: input.ownerId,
          seasonalWindowId: input.seasonalWindowId, start: input.start, end: input.end, stage: "proposal", status: "draft", origin: input.origin ?? "manual",
          sourceRecommendationId: input.sourceRecommendationId ?? null, objective: input.objective, successMetric: input.successMetric, partnerCommitment: null,
          proposalAgreedAt: null, storeIds: input.storeIds ?? w.stores.filter((st) => st.partnerId === input.partnerId).map((st) => st.id), mechanicIds: [],
          plannedSpend: 0, requestedSpend: null, submittedAt: null, approvals: [], revision: 0, createdAt: now
        };
        w.promotions.push(p);
        applyLines(w, p, buildLines(id, input.lines));
        log(w, now, by, "promotion.created", { kind: "promotion", id }, `Created ${p.name} at ${aed(p.plannedSpend)}`);
        return copyOf(p);
      }),
    updateDraft: async (id, patch, by) =>
      s.write(["promotions", "promotionLines"], (w) => {
        const p = find(w, id);
        if (p.status !== "draft" && p.status !== "sent_back") refuse(`${p.name} is locked. A change needs an authorised revision.`);
        const { lines, agreeProposal, ...fields } = patch;
        Object.assign(p, fields);
        if (fields.envelopeId !== undefined || fields.start !== undefined || fields.end !== undefined) checkEnvelope(w, p.envelopeId, p.brandId, p.start, p.end);
        if (lines !== undefined) applyLines(w, p, buildLines(id, lines));
        if (agreeProposal === true) {
          p.proposalAgreedAt = s.nowIso();
          if (p.stage === "proposal") p.stage = "budget";
        }
        log(w, s.nowIso(), by, "promotion.updated", { kind: "promotion", id }, `Updated ${p.name}: ${aed(p.plannedSpend)}`);
        return copyOf(p);
      }),
    submit: async (id, by) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "draft" && p.status !== "sent_back") refuse(`${p.name} has already been submitted.`);
        if (!(p.plannedSpend > 0)) invalid("Add at least one line with spend before submitting.");
        p.status = "pending_funds";
        p.stage = "approve";
        p.requestedSpend = p.requestedSpend ?? p.plannedSpend;
        p.submittedAt = s.nowIso();
        log(w, s.nowIso(), by, "promotion.submitted", { kind: "promotion", id }, `Submitted ${p.name} for funds approval at ${aed(p.plannedSpend)}`);
        return copyOf(p);
      }),
    approveFunds: async (id, input) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "pending_funds") refuse(`${p.name} is not awaiting the funds step.`);
        const next: Partial<Promotion> = input.next === "authority" ? { status: "pending_authority" } : { status: "approved", stage: "publish" };
        return approval(w, id, { step: "funds", decision: input.note ? "approved_with_note" : "approved", byId: input.byPersonId, note: input.note ?? null }, next, "promotion.funds_approved", input.next === "authority" ? "Funds approved; routed to the authority step" : "Funds approved; promotion approved");
      }),
    approveAuthority: async (id, input) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "pending_authority") refuse(`${p.name} is not awaiting the authority step.`);
        return approval(w, id, { step: "authority", decision: input.note ? "approved_with_note" : "approved", byId: input.byPersonId, note: input.note ?? null }, { status: "approved", stage: "publish" }, "promotion.authority_approved", "Authority approved; plan locked");
      }),
    sendBack: async (id, input) =>
      s.write(["promotions"], (w) => {
        if (input.note.trim() === "") invalid("Say what needs to change.");
        const step = pendingStep(find(w, id));
        return approval(w, id, { step, decision: "sent_back", byId: input.byPersonId, note: input.note }, { status: "sent_back", stage: "build" }, "promotion.sent_back", `Sent back at the ${step} step`);
      }),
    reject: async (id, input) =>
      s.write(["promotions"], (w) => {
        if (input.note.trim() === "") invalid("Give the reason for rejecting.");
        const step = pendingStep(find(w, id));
        return approval(w, id, { step, decision: "rejected", byId: input.byPersonId, note: input.note }, { status: "rejected" }, "promotion.rejected", `Rejected at the ${step} step`);
      }),
    advance: async (id, to, by) =>
      s.write(["promotions"], (w) => {
        const p = find(w, id);
        if (p.status !== "approved") refuse(`${p.name} must be approved before it moves on.`);
        if (AFTER_APPROVAL.indexOf(to) <= AFTER_APPROVAL.indexOf(p.stage)) refuse(`${p.name} is already past ${to}.`);
        p.stage = to;
        if (to === "closed") p.status = "closed";
        log(w, s.nowIso(), by, "promotion.advanced", { kind: "promotion", id }, `Moved ${p.name} to ${to}`);
        return copyOf(p);
      })
  };
}
```

- [ ] **Step 5: Create `src/services/demo/writes-field.ts`**

`src/services/demo/writes-field.ts`:
```ts
// Demo writes for terms, stock readiness, store visits and evidence.
import type { Evidence } from "@/domain/types";
import type { ExecutionApi } from "../contracts";
import { copyOf, human, invalid, log, must, nextNumber, refuse } from "./support";
import type { DemoStore } from "./store";

const wholeQty = (q: number) => {
  if (!Number.isInteger(q) || q < 0) invalid("Quantity must be a whole number of zero or more.");
};

export function executionWrites(s: DemoStore): Omit<ExecutionApi, "terms" | "readiness" | "visits" | "evidence"> {
  return {
    acceptTerms: async (id, input) =>
      s.write(["tradeTerms", "promotions"], (w) => {
        const t = must(w.tradeTerms.find((x) => x.id === id), `Trade terms ${id}`);
        if (t.status !== "sent") refuse("Only terms that were sent can be accepted.");
        if (input.slotsCommitted.trim() === "") invalid("Say which slots are committed.");
        const p = must(w.promotions.find((x) => x.id === t.promotionId), `Promotion ${t.promotionId}`);
        Object.assign(t, { status: "accepted", acceptedAt: s.nowIso(), acceptedById: input.byPersonId, slotsCommitted: input.slotsCommitted, erpOrderRef: `SO-${p.id.slice(4)}` });
        p.partnerCommitment = input.slotsCommitted;
        if (p.stage === "publish") p.stage = "readiness";
        log(w, s.nowIso(), human(input.byPersonId), "terms.accepted", { kind: "tradeTerms", id }, `Accepted terms for ${p.name}; order recorded to the simulated ERP`);
        return copyOf(t);
      }),
    confirmReadiness: async (id, input) =>
      s.write(["storeReadiness"], (w) => {
        wholeQty(input.confirmedQty);
        const r = must(w.storeReadiness.find((x) => x.id === id), `Readiness ${id}`);
        if (s.nowIso() > r.confirmBy) refuse("The confirmation window has closed.");
        r.confirmedQty = input.confirmedQty;
        r.confirmedAt = s.nowIso();
        log(w, s.nowIso(), human(input.byPersonId), "readiness.confirmed", { kind: "storeReadiness", id }, `Confirmed ${input.confirmedQty} cases`);
        return copyOf(r);
      }),
    recordReceipt: async (id, input) =>
      s.write(["storeReadiness"], (w) => {
        wholeQty(input.receivedQty);
        const r = must(w.storeReadiness.find((x) => x.id === id), `Readiness ${id}`);
        if (r.confirmedQty === null) refuse("Confirm the quantity before recording receipt.");
        r.receivedQty = input.receivedQty;
        r.receivedAt = s.nowIso();
        r.redispatchRequested = input.receivedQty < r.plannedQty;
        log(w, s.nowIso(), human(input.byPersonId), "readiness.received", { kind: "storeReadiness", id }, r.redispatchRequested ? `Received ${input.receivedQty} of ${r.plannedQty} cases; re-dispatch requested` : `Received ${input.receivedQty} cases`);
        return copyOf(r);
      }),
    recordVisit: async (id, input) =>
      s.write(["storeVisits"], (w) => {
        const v = must(w.storeVisits.find((x) => x.id === id), `Visit ${id}`);
        if (v.status === "completed") refuse("This visit is already complete.");
        Object.assign(v, { status: "completed", visitedAt: s.nowIso(), checklist: input.checklist, note: input.note ?? v.note });
        log(w, s.nowIso(), human(input.byPersonId), "visit.completed", { kind: "storeVisit", id }, "Visit completed");
        return copyOf(v);
      }),
    addEvidence: async (input, by) =>
      s.write(["evidence"], (w) => {
        must(w.promotions.find((p) => p.id === input.promotionId), `Promotion ${input.promotionId}`);
        must(w.stores.find((st) => st.id === input.storeId), `Store ${input.storeId}`);
        if (input.visitId !== null) must(w.storeVisits.find((v) => v.id === input.visitId), `Visit ${input.visitId}`);
        const { capturedAt, ...rest } = input;
        const e: Evidence = { ...rest, id: nextNumber(w.evidence.map((x) => x.id), "EV-N-"), capturedAt: capturedAt ?? s.nowIso(), override: null };
        w.evidence.push(e);
        log(w, s.nowIso(), by, "evidence.captured", { kind: "evidence", id: e.id }, "Shelf photo captured");
        return copyOf(e);
      }),
    overrideVerdict: async (evidenceId, input) =>
      s.write(["evidence"], (w) => {
        if (input.note.trim() === "") invalid("Say why the verdict is overridden.");
        const e = must(w.evidence.find((x) => x.id === evidenceId), `Evidence ${evidenceId}`);
        e.override = { byId: input.byPersonId, check: input.check, state: input.state, note: input.note, at: s.nowIso() };
        log(w, s.nowIso(), human(input.byPersonId), "evidence.overridden", { kind: "evidence", id: evidenceId }, `Overrode the ${input.check} check: ${input.state}`, input.note);
        return copyOf(e);
      })
  };
}
```

- [ ] **Step 6: Create `src/services/demo/writes-money.ts`**

`src/services/demo/writes-money.ts`:
```ts
// Demo writes for claims, disputes, settlements and claim packs (BR7, BR8, BR9, BR10).
import type { Claim, ClaimLine, Dispute, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import type { ClaimPacksApi, ClaimsApi, DisputesApi, SettlementsApi } from "../contracts";
import { undecidedAmount } from "../summary";
import { aed, copyOf, human, invalid, log, must, nextNumber, refuse } from "./support";
import type { DemoStore } from "./store";

const OPEN = new Set<Dispute["status"]>(["raised", "with_retailer", "responded"]);

function refreshClaimStatus(w: World, claimId: string): void {
  const c = must(w.claims.find((x) => x.id === claimId), `Claim ${claimId}`);
  if (c.status === "void") return;
  const lines = w.claimLines.filter((l) => l.claimId === claimId);
  c.status = lines.every((l) => undecidedAmount(l) === 0 && l.disputedAmount === 0) ? "closed" : "open";
}

export function settledAmount(w: World, lineId: string): number {
  return w.settlements.filter((st) => st.status !== "reversed").flatMap((st) => st.allocations).filter((a) => a.lineId === lineId).reduce((sum, a) => sum + a.amount, 0);
}

export function claimWrites(s: DemoStore): Pick<ClaimsApi, "ingestDocument" | "recordMatch" | "decideLine"> {
  return {
    ingestDocument: async (input, by) =>
      s.write(["claims", "claimLines"], (w) => {
        if (w.claims.some((c) => c.id === input.documentNumber)) invalid(`${input.documentNumber} has already been read.`);
        must(w.retailPartners.find((r) => r.id === input.partnerId), `Retail partner ${input.partnerId}`);
        must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        if (input.promotionId !== null) must(w.promotions.find((p) => p.id === input.promotionId), `Promotion ${input.promotionId}`);
        if (input.lines.length === 0) invalid("The document has no lines.");
        const claim: Claim = {
          id: input.documentNumber, partnerId: input.partnerId, principalId: input.principalId, promotionId: input.promotionId, format: input.format, language: input.language,
          channel: input.channel, sourceDocumentName: input.sourceDocumentName, receivedAt: s.nowIso(), documentTotal: input.documentTotal, intakeConfidence: input.intakeConfidence,
          intakeSource: input.intakeSource, status: "open"
        };
        const lines: ClaimLine[] = input.lines.map((l, i) => ({ ...l, id: `${claim.id}-L${i + 1}`, claimId: claim.id, lineNo: i + 1, promotionId: input.promotionId, acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 }));
        w.claims.push(claim);
        w.claimLines.push(...lines);
        log(w, s.nowIso(), by, "claim.received", { kind: "claim", id: claim.id }, `Read ${claim.id} into ${lines.length} lines for ${aed(claim.documentTotal)}`);
        return copyOf(claim);
      }),
    recordMatch: async (input, by) =>
      s.write(["matchResults"], (w) => {
        must(w.claimLines.find((l) => l.id === input.claimLineId), `Claim line ${input.claimLineId}`);
        const base = `MR-${input.claimLineId}`;
        const taken = new Set(w.matchResults.map((m) => m.id));
        let id = base;
        for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
        const m = { ...input, id, matchedAt: s.nowIso() };
        w.matchResults.push(m);
        log(w, s.nowIso(), by, "claim.matched", { kind: "claimLine", id: input.claimLineId }, "Line matched against plan, evidence and ERP invoices");
        return copyOf(m);
      }),
    decideLine: async (input) =>
      s.write(["claimLines", "claims", "disputes"], (w) => {
        const line = must(w.claimLines.find((l) => l.id === input.lineId), `Claim line ${input.lineId}`);
        const claim = must(w.claims.find((c) => c.id === line.claimId), `Claim ${line.claimId}`);
        if (claim.status === "void") refuse(`${claim.id} is void.`);
        const open = undecidedAmount(line);
        if (!(input.amount > 0) || input.amount > open) invalid(`The amount must be more than zero and at most the undecided ${aed(open)}.`);
        const now = s.nowIso();
        let dispute: Dispute | null = null;
        if (input.action === "accept") line.acceptedAmount += input.amount;
        else if (input.action === "write_off") line.writtenOffAmount += input.amount;
        else {
          const d = input.dispute ?? invalid("A dispute needs a reason and an SLA.");
          line.disputedAmount += input.amount;
          dispute = {
            id: nextNumber(w.disputes.map((x) => x.id), `DSP-${now.slice(0, 4)}-`, 3), claimId: claim.id, claimLineId: line.id, claimPackId: null, partnerId: claim.partnerId, principalId: null,
            amount: input.amount, storeIds: d.storeIds ?? [], reason: d.reason, status: "raised", raisedBy: input.by, raisedAt: now, slaDueAt: addDays(now, d.slaDays),
            letterId: d.letterId ?? null, thread: [{ at: now, actor: input.by, body: input.note ?? "Dispute raised.", evidenceId: null }], outcome: null, resolvedAt: null
          };
          w.disputes.push(dispute);
        }
        refreshClaimStatus(w, claim.id);
        const verb = input.action === "accept" ? "Accepted" : input.action === "write_off" ? "Wrote off" : "Disputed";
        log(w, now, input.by, `claimLine.${input.action}`, { kind: "claimLine", id: line.id }, `${verb} ${aed(input.amount)} on ${line.id}`, input.note ?? null);
        return { line: copyOf(line), dispute: dispute === null ? null : copyOf(dispute) };
      })
  };
}

export function disputeWrites(s: DemoStore): Omit<DisputesApi, "list" | "get"> {
  const open = (w: World, id: string) => {
    const d = must(w.disputes.find((x) => x.id === id), `Dispute ${id}`);
    if (!OPEN.has(d.status)) refuse(`${d.id} is already closed.`);
    return d;
  };
  return {
    move: async (id, to, by) =>
      s.write(["disputes"], (w) => {
        const d = open(w, id);
        if (!OPEN.has(to) || to === d.status) refuse("Use resolve to close a dispute, or pick a different open column.");
        d.status = to;
        log(w, s.nowIso(), by, "dispute.moved", { kind: "dispute", id }, `Moved to ${to.replace("_", " ")}`);
        return copyOf(d);
      }),
    respond: async (id, input) =>
      s.write(["disputes"], (w) => {
        const d = open(w, id);
        if (input.body.trim() === "") invalid("Write a response.");
        d.thread.push({ at: s.nowIso(), actor: input.by, body: input.body, evidenceId: input.evidenceId ?? null });
        const external = input.by.kind === "human" && w.people.find((p) => p.id === (input.by as { personId: string }).personId)?.orgKind !== "distributor";
        if (external) d.status = "responded";
        log(w, s.nowIso(), input.by, "dispute.responded", { kind: "dispute", id }, external ? "The other party responded" : "Added a note");
        return copyOf(d);
      }),
    attachLetter: async (id, aiOutputId, by) =>
      s.write(["disputes"], (w) => {
        const d = open(w, id);
        must(w.aiOutputs.find((o) => o.id === aiOutputId), `AI output ${aiOutputId}`);
        d.letterId = aiOutputId;
        log(w, s.nowIso(), by, "dispute.letter_attached", { kind: "dispute", id }, "Dispute letter attached");
        return copyOf(d);
      }),
    resolve: async (id, input) =>
      s.write(["disputes", "claimLines", "claims", "claimPacks"], (w) => {
        const d = open(w, id);
        const parts = [input.recovered, input.accepted, input.writtenOff];
        if (parts.some((x) => x < 0) || parts.reduce((a, b) => a + b, 0) !== d.amount) invalid(`Recovered, accepted and written off must add up to ${aed(d.amount)}.`);
        if (d.claimLineId !== null) {
          const line = must(w.claimLines.find((l) => l.id === d.claimLineId), `Claim line ${d.claimLineId}`);
          line.disputedAmount -= d.amount;
          line.recoveredAmount += input.recovered;
          line.acceptedAmount += input.accepted;
          line.writtenOffAmount += input.writtenOff;
          refreshClaimStatus(w, line.claimId);
        }
        if (d.claimPackId !== null) must(w.claimPacks.find((p) => p.id === d.claimPackId), `Claim pack ${d.claimPackId}`).status = "submitted";
        const now = s.nowIso();
        d.status = input.writtenOff === d.amount ? "written_off" : "resolved";
        d.outcome = { recovered: input.recovered, accepted: input.accepted, writtenOff: input.writtenOff };
        d.resolvedAt = now;
        if (input.note) d.thread.push({ at: now, actor: human(input.byPersonId), body: input.note, evidenceId: null });
        log(w, now, human(input.byPersonId), `dispute.${d.status}`, { kind: "dispute", id }, `Closed: ${aed(input.recovered)} recovered, ${aed(input.accepted)} accepted, ${aed(input.writtenOff)} written off`, input.note ?? null);
        return copyOf(d);
      })
  };
}

export function settlementWrites(s: DemoStore): Omit<SettlementsApi, "list" | "creditNotes"> {
  return {
    approve: async (input) =>
      s.write(["settlements", "creditNotes"], (w) => {
        const claim = must(w.claims.find((c) => c.id === input.claimId), `Claim ${input.claimId}`);
        if (input.allocations.length === 0) invalid("Pick at least one line to settle.");
        for (const a of input.allocations) {
          const line = must(w.claimLines.find((l) => l.id === a.lineId && l.claimId === claim.id), `Line ${a.lineId} on ${claim.id}`);
          const room = line.acceptedAmount - settledAmount(w, line.id);
          if (!(a.amount > 0) || a.amount > room) invalid(`${line.id} has ${aed(room)} accepted and not yet settled.`);
        }
        const now = s.nowIso();
        const year = now.slice(0, 4);
        const id = nextNumber(w.settlements.map((x) => x.id), `STL-${year}-`);
        const creditNoteId = nextNumber(w.creditNotes.map((x) => x.id), `CN-${year}-`);
        const amount = input.allocations.reduce((sum, a) => sum + a.amount, 0);
        const settlement = { id, claimId: claim.id, allocations: input.allocations.map((a) => ({ ...a })), amount, approvedBy: input.by, approvedAt: now, status: "approved" as const, erpPosting: "queued" as const, creditNoteId };
        const creditNote = { id: creditNoteId, settlementId: id, partnerId: claim.partnerId, amount, issuedAt: now, language: "en+ar" as const, format: "e_invoice_style" as const, status: "issued" as const };
        w.settlements.push(settlement);
        w.creditNotes.push(creditNote);
        log(w, now, input.by, "settlement.approved", { kind: "settlement", id }, `Settled ${aed(amount)} on ${claim.id}; credit note ${creditNoteId} issued`);
        return { settlement: copyOf(settlement), creditNote: copyOf(creditNote) };
      }),
    markPosted: async (id, by) =>
      s.write(["settlements"], (w) => {
        const st = must(w.settlements.find((x) => x.id === id), `Settlement ${id}`);
        if (st.status !== "approved") refuse(`${id} cannot be posted.`);
        st.status = "posted";
        st.erpPosting = "posted";
        log(w, s.nowIso(), by, "settlement.posted", { kind: "settlement", id }, "Posted to the simulated ERP");
        return copyOf(st);
      }),
    reverse: async (id, by) =>
      s.write(["settlements", "creditNotes"], (w) => {
        const st = must(w.settlements.find((x) => x.id === id), `Settlement ${id}`);
        if (st.status !== "approved" || st.erpPosting !== "queued") refuse(`${id} is already posted to the ERP; reverse it there.`);
        st.status = "reversed";
        must(w.creditNotes.find((c) => c.id === st.creditNoteId), `Credit note ${st.creditNoteId}`).status = "void";
        log(w, s.nowIso(), by, "settlement.reversed", { kind: "settlement", id }, `Reversed ${aed(st.amount)}; credit note voided`);
        return copyOf(st);
      })
  };
}

export function claimPackWrites(s: DemoStore): Omit<ClaimPacksApi, "list" | "get" | "payments"> {
  const find = (w: World, id: string) => must(w.claimPacks.find((p) => p.id === id), `Claim pack ${id}`);
  return {
    draft: async (input, by) =>
      s.write(["claimPacks"], (w) => {
        must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        for (const pid of input.promotionIds) if (must(w.promotions.find((p) => p.id === pid), `Promotion ${pid}`).principalId !== input.principalId) invalid(`${pid} belongs to another principal.`);
        const now = s.nowIso();
        const pack = { ...input, id: nextNumber(w.claimPacks.map((p) => p.id), `CP-${now.slice(0, 4)}-`, 3), amount: null, status: "draft" as const, draftedBy: by, draftedAt: now, submittedAt: null, confirmedAt: null, confirmedById: null, statementNo: null };
        w.claimPacks.push(pack);
        log(w, now, by, "claimPack.drafted", { kind: "claimPack", id: pack.id }, `Drafted claim pack ${pack.id}`);
        return copyOf(pack);
      }),
    submit: async (id, input) =>
      s.write(["claimPacks"], (w) => {
        const p = find(w, id);
        if (p.status !== "draft") refuse(`${id} has already been submitted.`);
        if (!(input.amount > 0)) invalid("The pack amount must be more than zero.");
        Object.assign(p, { status: "submitted", amount: input.amount, submittedAt: s.nowIso() });
        log(w, s.nowIso(), human(input.byPersonId), "claimPack.submitted", { kind: "claimPack", id }, `Submitted ${id} for ${aed(input.amount)}`);
        return copyOf(p);
      }),
    confirm: async (id, input) =>
      s.write(["claimPacks"], (w) => {
        const p = find(w, id);
        if (p.status !== "submitted") refuse(`${id} is not awaiting confirmation.`);
        Object.assign(p, { status: "confirmed", confirmedAt: s.nowIso(), confirmedById: input.byPersonId, statementNo: `SOA-${id.slice(3)}` });
        log(w, s.nowIso(), human(input.byPersonId), "claimPack.confirmed", { kind: "claimPack", id }, `Confirmed ${id}; statement of account issued`);
        return copyOf(p);
      }),
    dispute: async (id, input) =>
      s.write(["claimPacks", "disputes"], (w) => {
        const p = find(w, id);
        if (p.status !== "submitted") refuse(`${id} is not awaiting confirmation.`);
        if (!(input.amount > 0) || input.amount > (p.amount ?? 0)) invalid(`The disputed amount must be between zero and ${aed(p.amount ?? 0)}.`);
        const now = s.nowIso();
        const by = human(input.byPersonId);
        const d: Dispute = {
          id: nextNumber(w.disputes.map((x) => x.id), `DSP-${now.slice(0, 4)}-`, 3), claimId: null, claimLineId: null, claimPackId: id, partnerId: null, principalId: p.principalId,
          amount: input.amount, storeIds: [], reason: input.reason, status: "raised", raisedBy: by, raisedAt: now, slaDueAt: addDays(now, input.slaDays), letterId: null,
          thread: [{ at: now, actor: by, body: input.body, evidenceId: null }], outcome: null, resolvedAt: null
        };
        p.status = "disputed";
        w.disputes.push(d);
        log(w, now, by, "claimPack.disputed", { kind: "claimPack", id }, `Disputed ${aed(input.amount)} of ${id}`, input.body);
        return copyOf(d);
      }),
    recordPayment: async (id, input) =>
      s.write(["claimPacks", "paymentConfirmations"], (w) => {
        const p = find(w, id);
        if (p.status !== "confirmed") refuse(`${id} must be confirmed before payment.`);
        if (!(input.amount > 0)) invalid("The payment amount must be more than zero.");
        const pay = { id: nextNumber(w.paymentConfirmations.map((x) => x.id), `PAY-${s.nowIso().slice(0, 4)}-`, 3), claimPackId: id, amount: input.amount, reference: input.reference, paidAt: s.nowIso(), proofDocumentName: input.proofDocumentName, recordedById: input.byPersonId };
        w.paymentConfirmations.push(pay);
        p.status = "paid";
        log(w, s.nowIso(), human(input.byPersonId), "claimPack.paid", { kind: "claimPack", id }, `Payment of ${aed(input.amount)} recorded`);
        return copyOf(pay);
      })
  };
}
```

- [ ] **Step 7: Create `src/services/demo/writes-agents.ts`**

`src/services/demo/writes-agents.ts`:
```ts
// Demo writes for stored AI outputs, reviews, agent runs and policies, and the raw activity log.
import { RECORD_KIND_COLLECTION, type RecordRef, type World } from "@/domain/types";
import type { ActivityApi, AgentsApi, LearningApi } from "../contracts";
import { copyOf, human, log, must, nextNumber, refuse } from "./support";
import type { DemoStore } from "./store";

function resolves(w: World, ref: RecordRef): boolean {
  return (w[RECORD_KIND_COLLECTION[ref.kind]] as Array<{ id: string }>).some((r) => r.id === ref.id);
}

export function learningWrites(s: DemoStore): Pick<LearningApi, "saveAiOutput" | "finaliseScorecard"> {
  return {
    saveAiOutput: async (input, by) =>
      s.write(["aiOutputs"], (w) => {
        if (!resolves(w, input.recordRef)) must(undefined, `${input.recordRef.kind} ${input.recordRef.id}`);
        const o = { ...input, id: nextNumber(w.aiOutputs.map((x) => x.id), "AI-N-") };
        w.aiOutputs.push(o);
        log(w, s.nowIso(), by, "ai.saved", input.recordRef, `Stored AI ${input.kind.replace(/_/g, " ")}`);
        return copyOf(o);
      }),
    finaliseScorecard: async (id, input) =>
      s.write(["scorecards"], (w) => {
        const sc = must(w.scorecards.find((x) => x.id === id), `Scorecard ${id}`);
        if (sc.status !== "draft") refuse(`${id} is already final.`);
        Object.assign(sc, { status: "final", finalisedAt: s.nowIso(), finalisedById: input.byPersonId });
        log(w, s.nowIso(), human(input.byPersonId), "scorecard.finalised", { kind: "scorecard", id }, "Review finalised");
        return copyOf(sc);
      })
  };
}

export function agentWrites(s: DemoStore): Pick<AgentsApi, "updatePolicy" | "logRun" | "undo"> {
  return {
    updatePolicy: async (id, input) =>
      s.write(["agentPolicies"], (w) => {
        const p = must(w.agentPolicies.find((x) => x.id === id), `Agent policy ${id}`);
        if (input.enabled !== undefined) p.enabled = input.enabled;
        if (input.values !== undefined) p.values = { ...p.values, ...input.values };
        log(w, s.nowIso(), human(input.byPersonId), "agent.policy_updated", { kind: "agentPolicy", id }, `Updated the ${p.agent.replace(/_/g, " ")} policy`);
        return copyOf(p);
      }),
    logRun: async (input) => {
      const existing = s.world().agentRuns.find((r) => r.idempotencyKey === input.idempotencyKey);
      if (existing !== undefined) return copyOf(existing);
      return s.write(["agentRuns"], (w) => {
        const run = { ...input, id: nextNumber(w.agentRuns.map((r) => r.id), "AR-N-"), undoneAt: null };
        w.agentRuns.push(run);
        log(w, s.nowIso(), { kind: "agent", agent: input.agent }, `agent.${input.outcome}`, { kind: "agentRun", id: run.id }, input.note);
        return copyOf(run);
      });
    },
    undo: async (runId, input) =>
      s.write(["agentRuns", "claims", "settlements", "creditNotes", "promotions", "claimPacks"], (w) => {
        const run = must(w.agentRuns.find((r) => r.id === runId), `Agent run ${runId}`);
        if (run.undo === null) refuse("This agent action cannot be undone.");
        if (run.undoneAt !== null) refuse("This agent action has already been undone.");
        const target = run.undo.target;
        if (run.undo.kind === "void_claim") {
          const settled = w.settlements.some((st) => st.claimId === target.id && st.status !== "reversed");
          if (settled) refuse("Reverse the settlements on this claim first.");
          must(w.claims.find((c) => c.id === target.id), `Claim ${target.id}`).status = "void";
        } else if (run.undo.kind === "reverse_settlement") {
          const st = must(w.settlements.find((x) => x.id === target.id), `Settlement ${target.id}`);
          if (st.status !== "approved" || st.erpPosting !== "queued") refuse(`${st.id} is already posted to the ERP; reverse it there.`);
          st.status = "reversed";
          must(w.creditNotes.find((c) => c.id === st.creditNoteId), `Credit note ${st.creditNoteId}`).status = "void";
        } else if (run.undo.kind === "discard_draft" && target.kind === "promotion") {
          const p = must(w.promotions.find((x) => x.id === target.id), `Promotion ${target.id}`);
          if (p.status !== "draft") refuse(`${p.name} is no longer a draft.`);
          p.status = "withdrawn";
        } else if (run.undo.kind === "discard_draft" && target.kind === "claimPack") {
          const pack = must(w.claimPacks.find((x) => x.id === target.id), `Claim pack ${target.id}`);
          if (pack.status !== "draft") refuse(`${pack.id} is no longer a draft.`);
          pack.status = "withdrawn";
        }
        run.undoneAt = s.nowIso();
        log(w, s.nowIso(), human(input.byPersonId), "agent.undone", { kind: "agentRun", id: runId }, `Undid: ${run.note}`);
        return copyOf(run);
      })
  };
}

export function activityWrites(s: DemoStore): Pick<ActivityApi, "append"> {
  return {
    append: async (input) =>
      s.write(["activity"], (w) => {
        if (!resolves(w, input.recordRef)) must(undefined, `${input.recordRef.kind} ${input.recordRef.id}`);
        return copyOf(log(w, s.nowIso(), input.actor, input.action, input.recordRef, input.summary, input.note));
      })
  };
}
```

- [ ] **Step 8: Create `src/services/demo/index.ts`**

`src/services/demo/index.ts`:
```ts
// The demo implementation of Services: the seed world in memory, shifted to today, saved to localStorage.
import type { World } from "@/domain/types";
import { browserStore, type KeyValueStore } from "@/lib/storage";
import type { Services } from "../contracts";
import { summarize } from "../summary";
import { activityReads, agentReads, claimPackReads, claimReads, disputeReads, envelopeReads, executionReads, learningReads, mastersReads, performanceReads, promotionReads, settlementReads } from "./reads";
import { createDemoStore } from "./store";
import { activityWrites, agentWrites, learningWrites } from "./writes-agents";
import { executionWrites } from "./writes-field";
import { claimPackWrites, claimWrites, disputeWrites, settlementWrites } from "./writes-money";
import { envelopeWrites, promotionWrites } from "./writes-plan";

/** The two things the demo services need from the demo clock. */
export interface ServicesClock {
  now(): number;
  readonly worldOffsetMs: number;
}

export interface DemoServices extends Services {
  /** Tests and /dev/data only: a deep copy of the whole live world. */
  debugWorld(): World;
}

export function createDemoServices(opts: { clock: ServicesClock; storage?: KeyValueStore }): DemoServices {
  const store = createDemoStore({ storage: opts.storage ?? browserStore, offsetMs: opts.clock.worldOffsetMs, now: () => opts.clock.now() });
  return {
    kind: "demo",
    masters: mastersReads(store),
    envelopes: { ...envelopeReads(store), ...envelopeWrites(store) },
    promotions: { ...promotionReads(store), ...promotionWrites(store) },
    execution: { ...executionReads(store), ...executionWrites(store) },
    performance: performanceReads(store),
    claims: { ...claimReads(store), ...claimWrites(store) },
    disputes: { ...disputeReads(store), ...disputeWrites(store) },
    settlements: { ...settlementReads(store), ...settlementWrites(store) },
    claimPacks: { ...claimPackReads(store), ...claimPackWrites(store) },
    learning: { ...learningReads(store), ...learningWrites(store) },
    agents: { ...agentReads(store), ...agentWrites(store) },
    activity: { ...activityReads(store), ...activityWrites(store) },
    summary: async (scope) => summarize(store.world(), store.nowIso(), scope),
    subscribe: (listener) => store.subscribe(listener),
    reset: async () => store.reset(),
    debugWorld: () => structuredClone(store.world())
  };
}
```

- [ ] **Step 9: Verify**

Run: `npx vitest run src/services && npx vitest run && npm run typecheck`
Expected: 19 passed in `src/services` (5 store + 4 reads + 10 services); 202 in total; typecheck clean.

- [ ] **Step 10: Commit**

```bash
git add src/services/demo
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(services): demo writes for every story action, each logged, with contract tests" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 12: React integration — provider, hooks, demo-clock "now", live placeholders and `/dev/data`

**Files:**
- Modify: `package.json` (via npm), `vite.config.ts` (`optimizeDeps.include`), `src/ui/signature/AiCard.tsx`, `src/shell/PagePlaceholder.tsx` (full replacement), `src/app/App.tsx` (full replacement)
- Create: `src/services/queryKeys.ts`, `src/services/queryKeys.test.ts`, `src/services/clock-context.tsx`, `src/services/provider.tsx`, `src/services/hooks.ts`, `src/shell/placeholderStats.ts`, `src/shell/placeholderStats.test.ts`, `src/dev/DataPage.tsx`, `e2e/data.spec.ts`

**Interfaces:**
- Consumes: `Services`, `SummaryScope`, `WorldSummary`, `PromotionFilter` (Task 10); `createDemoServices` (Task 11); `createDemoClock`, `DemoClock` (Task 9); `COLLECTION_KEYS`, `CollectionKey`, `RecordRef` (Task 3); `ErrorState` (Task 1); `DataTable`, `Button`, `StatusChip`, `Skeleton`, `PageSkeleton`, `EmptyState` (2A).
- Produces:
  - `src/services/queryKeys.ts`: `type QueryRoot`, `rootsFor(collections: CollectionKey[]): QueryRoot[]` — query keys are `[root, ...params]`
  - `src/services/clock-context.tsx`: `interface NowSource { now(); fastForwardMs(); subscribe(listener) }`, `ClockContext`, `useNow(): number`, `useClock(): NowSource | null` (no demo imports, so UI may use it)
  - `src/services/provider.tsx`: `ServicesProvider({ children, services?, clock? })`, `useServices(): Services`, `useDemoClock(): DemoClock` — the only place the demo implementation is created
  - `src/services/hooks.ts`: `useWorldSummary(scope?)`, `usePromotions(filter?)`, `usePromotion(id)`, `usePromotionLines(id)`, `useEnvelopes(filter?)`, `useClaims(filter?)`, `useClaim(id)`, `useClaimLines(filter)`, `useDisputes(filter?)`, `useClaimPacks(filter?)`, `useVisits(filter?)`, `useAgentRuns(filter?)`, `useActivity(filter?)`, `usePeople(filter?)`, `useStores(filter?)`. Writes: screens call `useServices()` inside a TanStack `useMutation`; the provider invalidates the affected roots.
  - `src/shell/placeholderStats.ts`: `PLACEHOLDER_SCOPE` (principal → `pr-halden`, retail → `rp-palmgate`), `placeholderStats(role, summary): Array<{ label; value }>`
  - `AiCard` now defaults `now` to the demo clock (`useNow()`); an explicit `now` prop still wins (the gallery keeps its fixed `NOW`)
  - Route `/#/dev/data`: record counts per entity, demo time, world offset, fast-forward, Reset demo

- [ ] **Step 1: Install TanStack Query and pre-bundle it**

Run: `npm install @tanstack/react-query@^5.103.2`
Expected: `added 2 packages` (no `ERR!`); `package.json` lists `"@tanstack/react-query": "^5.103.2"` under dependencies.

In `vite.config.ts`, inside `optimizeDeps.include`, add `"@tanstack/react-query"` right after `"@radix-ui/react-tooltip"` (2A ruling: every runtime dep is pre-bundled to avoid dual-React transients).

- [ ] **Step 2: Write the failing tests `src/services/queryKeys.test.ts` and `src/shell/placeholderStats.test.ts`**

`src/services/queryKeys.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS } from "@/domain/types";
import { rootsFor } from "./queryKeys";

describe("rootsFor", () => {
  it("maps changed collections to query roots and always refreshes the summary", () => {
    expect(rootsFor(["promotions", "promotionLines", "activity"])).toEqual(["promotions", "activity", "summary"]);
    expect(rootsFor([])).toEqual(["summary"]);
  });
  it("knows every collection", () => {
    for (const k of COLLECTION_KEYS) expect(rootsFor([k]).length).toBeGreaterThan(1);
  });
});
```

`src/shell/placeholderStats.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { ROLE_ORDER } from "@/app/roles";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { PLACEHOLDER_SCOPE, placeholderStats } from "./placeholderStats";

const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });

describe("placeholderStats", () => {
  it("gives every role two to four live counts", async () => {
    for (const role of ROLE_ORDER) {
      const stats = placeholderStats(role, await svc.summary(PLACEHOLDER_SCOPE[role]));
      expect(stats.length).toBeGreaterThanOrEqual(2);
      expect(stats.length).toBeLessThanOrEqual(4);
    }
  });
  it("shows the story's counts at the design instant", async () => {
    expect(placeholderStats("claims", await svc.summary())).toEqual([
      { label: "Exceptions", value: 2 },
      { label: "Lines awaiting a decision", value: 2 },
      { label: "Open disputes", value: 3 },
      { label: "Disputes past SLA", value: 1 }
    ]);
    expect(placeholderStats("retail", await svc.summary(PLACEHOLDER_SCOPE.retail)).map((s) => s.value)).toEqual([1, 5, 1, 2]);
    expect(placeholderStats("trade", await svc.summary()).map((s) => s.value)).toEqual([4, 4, 3, 1]);
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/services/queryKeys.test.ts src/shell/placeholderStats.test.ts`
Expected: FAIL — `Failed to resolve import "./queryKeys"` and `"./placeholderStats"`.

- [ ] **Step 4: Create `src/services/queryKeys.ts`**

`src/services/queryKeys.ts`:
```ts
// Query keys are [root, ...params]. After a write, only the roots fed by the changed collections are refetched.
import type { CollectionKey } from "@/domain/types";

export type QueryRoot = "masters" | "envelopes" | "promotions" | "execution" | "performance" | "claims" | "disputes" | "settlements" | "claimPacks" | "learning" | "agents" | "activity" | "summary";

const ROOT_OF: Record<CollectionKey, QueryRoot> = {
  principals: "masters", brands: "masters", categories: "masters", skus: "masters", retailPartners: "masters", stores: "masters", mechanics: "masters",
  seasonalWindows: "masters", authorityRules: "masters", policies: "masters", people: "masters",
  agentPolicies: "agents", agentRuns: "agents",
  tradeBudgets: "envelopes", supportEnvelopes: "envelopes", envelopeRequests: "envelopes",
  promotions: "promotions", promotionLines: "promotions",
  tradeTerms: "execution", storeReadiness: "execution", storeVisits: "execution", evidence: "execution",
  sellOut: "performance", erpInvoices: "performance",
  claims: "claims", claimLines: "claims", matchResults: "claims",
  disputes: "disputes",
  settlements: "settlements", creditNotes: "settlements",
  claimPacks: "claimPacks", paymentConfirmations: "claimPacks",
  scorecards: "learning", nextCycleRecommendations: "learning", aiOutputs: "learning", aiConversations: "learning", aiSettings: "learning",
  activity: "activity"
};

/** Roots to invalidate after a write. The summary depends on almost everything, so it is always included. */
export function rootsFor(collections: CollectionKey[]): QueryRoot[] {
  return [...new Set<QueryRoot>([...collections.map((c) => ROOT_OF[c]), "summary"])];
}
```

- [ ] **Step 5: Create `src/services/clock-context.tsx`, `src/services/provider.tsx` and `src/services/hooks.ts`**

`src/services/clock-context.tsx`:
```tsx
// The demo clock as React context. Kept apart from provider.tsx so UI components (AiCard) can read "now"
// without importing the demo implementation.
import { createContext, useContext, useSyncExternalStore } from "react";

export interface NowSource {
  now(): number;
  fastForwardMs(): number;
  subscribe(listener: () => void): () => void;
}

export const ClockContext = createContext<NowSource | null>(null);

const noSubscribe = () => () => undefined;

/** Demo "now" in ms; re-renders when the presenter fast-forwards or resets. Falls back to real time outside the provider. */
export function useNow(): number {
  const clock = useContext(ClockContext);
  useSyncExternalStore(clock?.subscribe ?? noSubscribe, () => clock?.fastForwardMs() ?? 0);
  return clock === null ? Date.now() : clock.now();
}

export function useClock(): NowSource | null {
  return useContext(ClockContext);
}
```

`src/services/provider.tsx`:
```tsx
// Composition root for data: the demo clock, the demo services and TanStack Query. Phase 6 swaps in the
// Kissflow implementation here; nothing else changes.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createDemoClock, type DemoClock } from "@/demo/clock";
import { ClockContext } from "./clock-context";
import type { Services } from "./contracts";
import { createDemoServices } from "./demo";
import { rootsFor } from "./queryKeys";

const ServicesContext = createContext<Services | null>(null);
const DemoClockContext = createContext<DemoClock | null>(null);

function makeQueryClient(): QueryClient {
  // Demo data only changes through services writes, which invalidate precisely; never refetch on a timer or focus.
  return new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false, refetchOnWindowFocus: false } } });
}

export function ServicesProvider({ children, services, clock }: { children: ReactNode; services?: Services; clock?: DemoClock }) {
  const [value] = useState(() => {
    const c = clock ?? createDemoClock();
    return { clock: c, services: services ?? createDemoServices({ clock: c }), queryClient: makeQueryClient() };
  });
  useEffect(() => value.services.subscribe((change) => rootsFor(change.collections).forEach((root) => void value.queryClient.invalidateQueries({ queryKey: [root] }))), [value]);
  useEffect(() => value.clock.subscribe(() => void value.queryClient.invalidateQueries({ queryKey: ["summary"] })), [value]);
  return (
    <QueryClientProvider client={value.queryClient}>
      <ServicesContext.Provider value={value.services}>
        <DemoClockContext.Provider value={value.clock}>
          <ClockContext.Provider value={value.clock}>{children}</ClockContext.Provider>
        </DemoClockContext.Provider>
      </ServicesContext.Provider>
    </QueryClientProvider>
  );
}

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (s === null) throw new Error("useServices must be used inside <ServicesProvider>");
  return s;
}

/** Presenter controls (fast-forward, reset). */
export function useDemoClock(): DemoClock {
  const c = useContext(DemoClockContext);
  if (c === null) throw new Error("useDemoClock must be used inside <ServicesProvider>");
  return c;
}
```

`src/services/hooks.ts`:
```ts
// Typed read hooks for screens. Writes: call useServices() inside a TanStack useMutation; the provider
// invalidates the affected queries when the write lands.
import { useQuery } from "@tanstack/react-query";
import type { RecordRef } from "@/domain/types";
import type { PromotionFilter, Services, SummaryScope } from "./contracts";
import { useServices } from "./provider";

type Arg<F> = F extends (arg: infer A) => unknown ? A : never;

export function useWorldSummary(scope?: SummaryScope) {
  const s = useServices();
  return useQuery({ queryKey: ["summary", scope ?? {}], queryFn: () => s.summary(scope) });
}
export function usePromotions(filter?: PromotionFilter) {
  const s = useServices();
  return useQuery({ queryKey: ["promotions", "list", filter ?? {}], queryFn: () => s.promotions.list(filter) });
}
export function usePromotion(id: string) {
  const s = useServices();
  return useQuery({ queryKey: ["promotions", "get", id], queryFn: () => s.promotions.get(id) });
}
export function usePromotionLines(promotionId: string) {
  const s = useServices();
  return useQuery({ queryKey: ["promotions", "lines", promotionId], queryFn: () => s.promotions.lines(promotionId) });
}
export function useEnvelopes(filter?: Arg<Services["envelopes"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["envelopes", "list", filter ?? {}], queryFn: () => s.envelopes.list(filter) });
}
export function useClaims(filter?: Arg<Services["claims"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["claims", "list", filter ?? {}], queryFn: () => s.claims.list(filter) });
}
export function useClaim(id: string) {
  const s = useServices();
  return useQuery({ queryKey: ["claims", "get", id], queryFn: () => s.claims.get(id) });
}
export function useClaimLines(filter: Arg<Services["claims"]["lines"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["claims", "lines", filter], queryFn: () => s.claims.lines(filter) });
}
export function useDisputes(filter?: Arg<Services["disputes"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["disputes", "list", filter ?? {}], queryFn: () => s.disputes.list(filter) });
}
export function useClaimPacks(filter?: Arg<Services["claimPacks"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["claimPacks", "list", filter ?? {}], queryFn: () => s.claimPacks.list(filter) });
}
export function useVisits(filter?: Arg<Services["execution"]["visits"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["execution", "visits", filter ?? {}], queryFn: () => s.execution.visits(filter) });
}
export function useAgentRuns(filter?: Arg<Services["agents"]["runs"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["agents", "runs", filter ?? {}], queryFn: () => s.agents.runs(filter) });
}
export function useActivity(filter?: { recordRef?: RecordRef; limit?: number }) {
  const s = useServices();
  return useQuery({ queryKey: ["activity", "list", filter ?? {}], queryFn: () => s.activity.list(filter) });
}
export function usePeople(filter?: Arg<Services["masters"]["people"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["masters", "people", filter ?? {}], queryFn: () => s.masters.people(filter) });
}
export function useStores(filter?: Arg<Services["masters"]["stores"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["masters", "stores", filter ?? {}], queryFn: () => s.masters.stores(filter) });
}
```

- [ ] **Step 6: Create `src/shell/placeholderStats.ts`**

`src/shell/placeholderStats.ts`:
```ts
// Which live counts each role's placeholder shows until its real screens land (plans 2D/2E).
import type { RoleKey } from "@/app/roles";
import type { SummaryScope, WorldSummary } from "@/services/contracts";

export interface PlaceholderStat {
  label: string;
  value: number;
}

/** External roles see only their own organisation (Phase 6 takes it from the Kissflow identity). */
export const PLACEHOLDER_SCOPE: Partial<Record<RoleKey, SummaryScope>> = {
  principal: { principalId: "pr-halden" },
  retail: { partnerId: "rp-palmgate" }
};

export function placeholderStats(role: RoleKey, s: WorldSummary): PlaceholderStat[] {
  const st = s.promotionsByStatus;
  const stage = s.promotionsByStage;
  switch (role) {
    case "executive":
      return [{ label: "Open claims", value: s.openClaims }, { label: "Exceptions", value: s.exceptions }, { label: "Open disputes", value: s.openDisputes }, { label: "Promotions in market", value: stage.execute }];
    case "claims":
      return [{ label: "Exceptions", value: s.exceptions }, { label: "Lines awaiting a decision", value: s.claimLinesAwaitingDecision }, { label: "Open disputes", value: s.openDisputes }, { label: "Disputes past SLA", value: s.disputesPastSla }];
    case "trade":
      return [{ label: "Drafts and sent back", value: st.draft + st.sent_back }, { label: "Awaiting approval", value: st.pending_funds + st.pending_authority }, { label: "In market", value: stage.execute }, { label: "In review", value: stage.review }];
    case "finance":
      return [{ label: "Awaiting the funds step", value: st.pending_funds }, { label: "Envelope requests pending", value: s.envelopeRequestsPending }, { label: "Settlements queued for ERP", value: s.settlementsQueuedForErp }];
    case "approver":
      return [{ label: "Awaiting your decision", value: st.pending_authority }, { label: "Approved promotions", value: st.approved }];
    case "field":
      return [{ label: "Visits today", value: s.visitsToday }, { label: "Promotions in market", value: stage.execute }];
    case "principal":
      return [{ label: "Claim packs to confirm", value: s.claimPacksAwaitingPrincipal }, { label: "Claim packs being drafted", value: s.claimPacksDraft }, { label: "Open disputes", value: s.openDisputes }];
    case "retail":
      return [{ label: "Terms to accept", value: s.termsAwaitingPartner }, { label: "Store quantities to confirm", value: s.readinessAwaitingPartner }, { label: "Open disputes", value: s.openDisputes }, { label: "Open claims", value: s.openClaims }];
    case "admin":
      return [{ label: "Agent runs, last 24 h", value: s.agentRunsLast24h }, { label: "Escalations, last 24 h", value: s.escalationsLast24h }, { label: "Promotions", value: s.counts.promotions }];
  }
}
```

Run: `npx vitest run src/services/queryKeys.test.ts src/shell/placeholderStats.test.ts`
Expected: 4 passed.

- [ ] **Step 7: Replace `src/shell/PagePlaceholder.tsx`**

The placeholder keeps its honest message and adds a "Live from your records" panel labelled "Demo data". A failed read is scoped to the panel with a compact `ErrorState`.

`src/shell/PagePlaceholder.tsx`:
```tsx
import { ROLES, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import { useWorldSummary } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { PLACEHOLDER_SCOPE, placeholderStats } from "./placeholderStats";

/** Live counts from the services seam, so the data layer is visibly real before the screens are. */
function LiveCounts({ role }: { role: RoleKey }) {
  const summary = useWorldSummary(PLACEHOLDER_SCOPE[role]);
  if (summary.isPending) return <Skeleton className="h-16 w-full" />;
  if (summary.isError) return <ErrorState compact title="Live counts could not load" body="The rest of this page still works. Reload to try again." onAction={() => void summary.refetch()} actionLabel="Try again" />;
  return (
    <section aria-label="Live counts" className="rounded-panel border border-border p-4">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold">Live from your records</h2>
        <StatusChip tone="neutral">Demo data</StatusChip>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {placeholderStats(role, summary.data).map((s) => (
          <div key={s.label} className="min-w-0">
            <dt className="truncate text-xs text-muted">{s.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Honest scaffold: the shell and data are real, the screen arrives in a later Phase 2 plan. */
export function PagePlaceholder({ role, page }: { role: RoleKey; page: NavPage }) {
  return (
    <div className="space-y-4 p-6">
      <EmptyState icon={<page.icon />} title={`${page.label} is built in a later Phase 2 plan`} body={`${ROLES[role].label} · ${page.archetype} page · ${TIER_LABEL[page.tier]}. The navigation, design system, shell and data behind it are live.`} />
      <LiveCounts role={role} />
    </div>
  );
}
```

- [ ] **Step 8: Make AiCard read "now" from the demo clock**

In `src/ui/signature/AiCard.tsx`:
1. Add `import { useNow } from "@/services/clock-context";` below the `cn` import.
2. Make `const clockNow = useNow();` the first line inside `AiCard`, before `const showBody = …`.
3. In the footer call change `now: now ?? Date.now()` to `now: now ?? clockNow`.

- [ ] **Step 9: Create `src/dev/DataPage.tsx`**

`src/dev/DataPage.tsx`:
```tsx
import { useState } from "react";
import { Link } from "react-router-dom";
import { COLLECTION_KEYS } from "@/domain/types";
import { formatDateTime } from "@/lib/format";
import { DAY_MS } from "@/lib/time";
import { useNow } from "@/services/clock-context";
import { useWorldSummary } from "@/services/hooks";
import { useDemoClock, useServices } from "@/services/provider";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { ErrorState } from "@/ui/ErrorState";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";

/** Developer view of the data world: record counts per entity, the demo clock and Reset demo. */
export default function DataPage() {
  const summary = useWorldSummary();
  const services = useServices();
  const clock = useDemoClock();
  const now = useNow();
  const [resetting, setResetting] = useState(false);
  if (summary.isPending) return <PageSkeleton />;
  if (summary.isError) return <ErrorState title="The demo data could not load" body="Reload the page. If it keeps failing, clear this site's storage." onAction={() => window.location.reload()} />;
  const rows = COLLECTION_KEYS.map((key) => ({ key, count: summary.data.counts[key] }));
  const reset = async () => {
    setResetting(true);
    await services.reset();
    clock.reset();
    setResetting(false);
  };
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Demo data</h1>
        <StatusChip tone="neutral">Simulated · {services.kind} services</StatusChip>
        <Link to="/" className="ml-auto text-sm text-primary underline">
          Back to the app
        </Link>
      </header>
      <section aria-label="Demo clock" className="space-y-2 rounded-panel border border-border p-4 text-sm">
        <p>
          Demo time <span className="font-medium tabular-nums">{formatDateTime(new Date(now).toISOString())}</span> · world shifted by <span className="tabular-nums">{Math.round(clock.worldOffsetMs / DAY_MS)}</span> days · fast-forward <span className="tabular-nums">{Math.round(clock.fastForwardMs() / DAY_MS)}</span> days
        </p>
        <Button variant="danger" loading={resetting} onClick={() => void reset()}>
          Reset demo
        </Button>
      </section>
      <DataTable caption="Records per entity" columns={[{ key: "key", header: "Entity", cell: (r) => r.key }, { key: "count", header: "Records", align: "right", cell: (r) => <span className="tabular-nums">{r.count}</span> }]} rows={rows} rowKey={(r) => r.key} />
    </main>
  );
}
```

- [ ] **Step 10: Replace `src/app/App.tsx`**

This is the Task 2 file plus the `DataPage` lazy import, the `/dev/data` route and `ServicesProvider` wrapping everything inside `SessionProvider`.

`src/app/App.tsx`:
```tsx
import * as Tooltip from "@radix-ui/react-tooltip";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { PhoneShell } from "@/shell/PhoneShell";
import { NotFound } from "@/shell/NotFound";
import { PagePlaceholder } from "@/shell/PagePlaceholder";
import { RecordPlaceholder } from "@/shell/RecordPlaceholder";
import { Shell } from "@/shell/Shell";
import { ServicesProvider } from "@/services/provider";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { PageSkeleton } from "@/ui/Skeleton";
import { PAGES, RECORD_PAGES } from "./pages";
import { findPage, isRoleKey, pagePath, ROLES } from "./roles";
import { SessionProvider, useSession } from "./session";

const Gallery = lazy(() => import("@/dev/Gallery"));
const Throw = lazy(() => import("@/dev/Throw"));
const DataPage = lazy(() => import("@/dev/DataPage"));

function Home() {
  const { role } = useSession();
  return <Navigate to={pagePath(role, ROLES[role].landing)} replace />;
}

/** Dev screens get the same error boundary and loading state as product screens. */
function DevRoute({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

function RoleRoute() {
  const params = useParams();
  const location = useLocation();
  const { role, setRole } = useSession();
  const roleParam = params.role;
  useEffect(() => {
    if (isRoleKey(roleParam) && roleParam !== role) setRole(roleParam);
  }, [roleParam, role, setRole]);
  if (!isRoleKey(roleParam)) return <NotFound />;
  const page = findPage(roleParam, params.page ?? "");
  if (page === undefined) return <Navigate to={pagePath(roleParam, ROLES[roleParam].landing)} replace />;
  const key = `${roleParam}/${page.slug}`;
  const recordId = params.id;
  let content: ReactNode;
  if (recordId !== undefined) {
    const RecordScreen = RECORD_PAGES[key];
    content = RecordScreen !== undefined ? <RecordScreen id={recordId} /> : <RecordPlaceholder role={roleParam} page={page} id={recordId} />;
  } else {
    const Screen = PAGES[key];
    content = Screen !== undefined ? <Screen /> : <PagePlaceholder role={roleParam} page={page} />;
  }
  const body = (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageSkeleton />}>{content}</Suspense>
    </ErrorBoundary>
  );
  return ROLES[roleParam].device === "phone" ? (
    <PhoneShell role={roleParam} page={page}>
      {body}
    </PhoneShell>
  ) : (
    <Shell role={roleParam} page={page}>
      {body}
    </Shell>
  );
}

export function App() {
  return (
    <SessionProvider>
      <ServicesProvider>
        <Tooltip.Provider delayDuration={300}>
          <HashRouter>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/dev/gallery" element={<DevRoute><Gallery /></DevRoute>} />
              <Route path="/dev/data" element={<DevRoute><DataPage /></DevRoute>} />
              <Route path="/dev/throw" element={<DevRoute><Throw /></DevRoute>} />
              <Route path="/:role/:page" element={<RoleRoute />} />
              <Route path="/:role/:page/:id" element={<RoleRoute />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </HashRouter>
        </Tooltip.Provider>
      </ServicesProvider>
    </SessionProvider>
  );
}
```

- [ ] **Step 11: Write the Playwright test `e2e/data.spec.ts`**

The counts asserted are independent of the real date (the world is shifted by whole days, so Exceptions stays 2 and the entity counts are fixed).

`e2e/data.spec.ts`:
```ts
import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("the Claims Analyst's placeholder shows live counts from the services seam", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/");
  const live = page.getByRole("region", { name: "Live counts" });
  await expect(live).toBeVisible();
  await expect(live.getByText("Demo data")).toBeVisible();
  await expect(live.locator("div").filter({ hasText: "Exceptions" }).getByRole("definition")).toHaveText("2");
  expect(errors).toEqual([]);
});

test("/dev/data lists the seed world and Reset demo keeps it intact", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/#/dev/data");
  const table = page.getByRole("table", { name: "Records per entity" });
  await expect(table.getByRole("row", { name: /promotions\s+24/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /stores\s+28/ })).toBeVisible();
  await page.getByRole("button", { name: "Reset demo" }).click();
  await expect(table.getByRole("row", { name: /promotions\s+24/ })).toBeVisible();
  expect(errors).toEqual([]);
});
```

- [ ] **Step 12: Verify everything**

Run: `npx vitest run && npm run typecheck`
Expected: 206 passed; typecheck clean.

Run: `rm -rf node_modules/.vite && npx playwright test`
Expected: 22 passed (18 from 2A, error state, record route, 2 data tests). The nine role landings still report zero console errors with the live panels on.

Run: `npm run zip`
Expected: the build succeeds and the zip is under 5 MB (about 1.3 MB).

Then open `http://127.0.0.1:5192/?as=claims#/` in the dev server: the Desk placeholder shows Exceptions 2, Lines awaiting a decision 2, Open disputes 3, Disputes past SLA 1. Open `#/dev/data`: 38 entities with counts (promotions 24, stores 28, sellOut 3,744), the demo time and Reset demo.

- [ ] **Step 13: Commit**

```bash
git add package.json package-lock.json vite.config.ts src/services/queryKeys.ts src/services/queryKeys.test.ts src/services/clock-context.tsx src/services/provider.tsx src/services/hooks.ts src/shell/placeholderStats.ts src/shell/placeholderStats.test.ts src/shell/PagePlaceholder.tsx src/ui/signature/AiCard.tsx src/dev/DataPage.tsx src/app/App.tsx e2e/data.spec.ts
git -c user.name="Thomas" -c user.email="thomas@kissflow.com" commit -m "feat(app): services provider and query hooks; placeholders and /dev/data show live seed data" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


## Plan self-review (done while writing)

Every code block in this plan was compiled and run before it was written down: a copy of `app/` at `78f52a0` with these changes gives `npx vitest run` 206/206, `tsc -b` clean, Playwright 22/22 (on a side port) and a 1.26 MB zip.

- **Spec coverage (roadmap row 2B and the 2A carry-overs):**
  - route-level error boundary, designed ErrorState, chunk-error reload, widget-scoped ErrorState → T1
  - record route shape `/:role/:page/:id`, `RECORD_PAGES`, registry-key test → T2
  - vitest include `.test.{ts,tsx}` → T1; AiCard `now` from the demo clock → T12
  - domain types for every IR entity (checked against `app-spec.json` by name) → T3
  - deterministic seed world, story numbers exact, every lifecycle stage populated, 52 weeks of sell-out, ERP invoices, claims, disputes, settlements, packs, ~30 agent runs (37), activity, stored AI outputs → T4–T8
  - story invariants and referential integrity tests → T5–T8 (`story.test.ts`, `integrity.test.ts`)
  - demo clock (real time, fast-forward, reset) and `shiftWorld` with a gap-preserving test → T9
  - services contracts, demo implementation with localStorage snapshot, reset, subscribe, contract tests for every write → T10–T11
  - TanStack Query provider and hooks; placeholder landings with live counts; `/dev/data`; e2e asserting a live count → T12
- **Placeholder scan:** no TBD, "similar to" or undefined references. The only placeholders are the product's honest "later plan" screens.
- **Type and name consistency across tasks:**
  - `World`, `CollectionKey`, `COLLECTION_KEYS`, `RECORD_KIND_COLLECTION` (T3) are used unchanged by `integrityErrors` (T8), the store (T10) and `rootsFor` (T12).
  - `RecordKind` includes `agentRun`, `agentPolicy`, `aiOutput` from T3 on, because T11 logs activity against them.
  - `AiOutput.tag` is `"AI" | "AI + rules"` (the AiCard tags); the seed uses only those.
  - `ClaimPackStatus` includes `withdrawn` (T3) for the agent undo in T11; `PromotionStatus` includes `withdrawn`.
  - Forward references from T7 (`AR-EXC-*`, `AR-SET-*`, `AI-MX-DN-PG-2291-L4/L5`, `AI-CPN-CP-2026-014`) are created in T8 and proven by its integrity test; T5's `NCR-2026-0142` likewise.
  - `ServicesClock` (T11) is satisfied by `DemoClock` (T9); `NowSource` (T12) is satisfied by `DemoClock`.
- **Arithmetic checked:** Summer Chill 3 × 84,000 + 14 × 12,000 = 420,000 · DN-PG-2291 99,400 + 78,000 + 100,000 + 168,000 + 22,800 = 468,200 · price-off 277,400 · blocked 3 × 12,000 = 36,000 · 36,000 + 22,800 = 58,800 · recovered 24,000 + 22,800 = 46,800 · overnight settled 486,000 over 9 lines · Ramadan 252,000 + 198,000 + 160,000 = 610,000 · Halden FY27 H1 380,000 + 520,000 + 460,000 + 360,000 = 1,720,000; + 610,000 = 2,330,000 = 97.1% · Palmgate 2,513,400 / 2,130,000 = 1.18 · after moving 40,000: 2,290,000 = 95.4%.

## Notes for the controller (open risks)

- **Seasonal windows shift with the world.** The Ramadan 2027 window is marked approximate; if a demo runs months after 24 Sep 2026 the shifted window drifts from the real lunar dates until the calendar integration replaces it. Reference numbers (`PRM-2026-…`) and the name "Ramadan Hydration 2027" do not shift.
- **A demo between 00:00 and 06:00 Dubai time** sees the "overnight" agent runs (02:05–06:02) as slightly in the future, because the world moves in whole days. Relative gaps between records are always exact.
- **Seed changes need `SEED_VERSION` bumped**, or browsers keep an old snapshot until Reset demo.
- The 2C engines must use the same conventions this seed assumes: committed = `COMMITTING_STATUSES`; a week counts toward a window when its `weekStart` falls inside it; window ends are inclusive days; the authority matrix applies the most demanding matching row (the seed's approval history follows that rule).
