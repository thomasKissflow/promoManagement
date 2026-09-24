# Phase 2A — UI Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Promotion Governance React app with Kissflow Custom UI build conventions, the confirmed design system (tokens, type, primitives, the signature components), role-aware navigation, shell B and the phone shell, a component gallery, a Kissflow-ready zip, and a Playwright smoke suite.

**Architecture:** A Vite + React + TypeScript app in `app/`. Design tokens are CSS custom properties in OKLCH (three blocks: light, dark-by-preference, dark-forced), mapped into Tailwind v4 with `@theme inline`. Pure logic (formatting, contrast, component geometry, role config, filtering) lives in small TypeScript modules with Vitest tests. Components are thin renderers over that logic. HashRouter routes `/:role/:page` through a page registry that later plans fill in; until then a page shows an honest placeholder inside the real shell.

**Tech Stack:** Node 22 · Vite 5.4 · React 19.3 · TypeScript 7 (strict) · Tailwind CSS 4.3 (`@tailwindcss/vite`) · Radix (dialog, dropdown-menu, tabs, tooltip) · lucide-react 1.47 · IBM Plex via @fontsource 5.3 · Vitest 2.1 · Playwright 1.63 · archiver 8. These versions are the ones proven inside Kissflow by the CAFM project on this machine.

**Spec:** `docs/superpowers/specs/2026-09-24-promotion-governance-design.md`. Visual source of truth: `product/DESIGN-DIRECTION.md` (confirmed) and `PRODUCT.md`. Screens and navigation: `product/EXPERIENCE.md`. Roadmap: `docs/superpowers/plans/2026-09-24-phase-2-roadmap.md`.

## Global Constraints

- Project root: `/Users/thomas/Documents/Kissflow Projects/POC/Promotion Management`. The app lives in `app/`; run npm commands from `app/`. Git branch `phase-2-ui`.
- Dev server: `http://127.0.0.1:5192`, `strictPort: true` (5173, 5188 and 5390 belong to other projects).
- Kissflow build conventions (master.md §6.12): Vite `base: ""`, `resolve.dedupe: ["react","react-dom","react-router-dom"]`, `dist/manifest.json` = `{"Category":"Application","Framework":"React"}`, strip `crossorigin` from built HTML, zip < 5 MB.
- Colours are OKLCH CSS variables only. **No hex in components**, except inside the copied Kissflow logo (a brand asset).
- Fonts: IBM Plex Sans, IBM Plex Sans Arabic and IBM Plex Mono, self-hosted via `@fontsource`. No external font hosts.
- Accessibility: WCAG 2.2 AA; status is never conveyed by colour alone (every chip has a text label); `tabular-nums` on numbers; `prefers-reduced-motion` respected; visible focus ring.
- Impeccable bans: no side-stripe borders (`border-left/right` > 1px as an accent), no gradient text, no glassmorphism, no big-number-small-label stat cards, no identical card grids, no uppercase tracked eyebrows above sections.
- **AI teal (`--ai`) is only for AI output and the controls that call AI.** Rules output uses a neutral "Rules" chip; agents use neutral chips with the `Bot` glyph.
- No dead controls: anything not yet functional is disabled or labelled with a visible reason ("connects in Phase 7").
- Money is formatted in code by `formatAed`. Dates are shown in `Asia/Dubai`.
- `localStorage` access is always wrapped in try/catch (it can throw in the Kissflow iframe or a private window).
- Routing uses `HashRouter`; never read `window.location.pathname` for routing.
- Copy: sentence case, plain and specific; never "successfully", "seamless", "unlock", "please".
- Fictional names only (DECISIONS.md D13). No client names anywhere.
- Every commit message ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

## File map (what this plan creates)

```
.claude/launch.json                      dev-server preview config (project root)
app/
  package.json  vite.config.ts  tsconfig.json  index.html  playwright.config.ts
  public/favicon.svg                     Kissflow petal mark (copied)
  scripts/zip.mjs                        build → strip crossorigin → zip → size check
  e2e/helpers.ts  e2e/smoke.spec.ts  e2e/gallery.spec.ts  e2e/mobile.spec.ts
  src/
    main.tsx                             theme before first paint, render App
    styles/tokens.css                    OKLCH tokens (light, dark ×2)
    styles/index.css                     Tailwind, fonts, @theme mapping, base
    styles/tokens.test.ts                contrast + dark-block parity guard
    lib/cn.ts (+test)                    class merge with our custom font sizes
    lib/contrast.ts (+test)              OKLCH → WCAG contrast
    lib/format.ts (+test)                formatAed, formatPct, formatDate(Time), relativeTime
    lib/rng.ts (+test)                   mulberry32 + hashString
    lib/storage.ts                       safe localStorage + usePersistentFlag
    lib/useMediaQuery.ts                 media query hook
    app/theme.ts                         theme preference read/apply
    app/roles.ts (+test)                 the 9 personas: labels, nav, archetypes, tiers
    app/session.tsx (+test via session.logic.ts)  current role, presenter mode
    app/pages.ts                         (role/slug) → lazy screen registry (empty now)
    app/App.tsx                          providers + routes
    ui/Button.tsx  ui/StatusChip.tsx  ui/Panel.tsx  ui/DataTable.tsx  ui/Tabs.tsx
    ui/Skeleton.tsx  ui/EmptyState.tsx  ui/Money.tsx  ui/KissflowLogo.tsx (copied)  ui/ThemeToggle.tsx
    ui/signature/ProofRing.tsx  EnvelopeBar.tsx  LifecycleStrip.tsx  InstrumentRow.tsx
    ui/signature/MatchRow.tsx  EvidenceTile.tsx  ShelfIllustration.tsx  AiCard.tsx  Chips.tsx
    ui/signature/geometry.ts (+test)     pure models behind the signature components
    shell/Shell.tsx  Rail.tsx  TopBar.tsx  CommandPalette.tsx (+palette.ts test)  AskPanel.tsx
    shell/AgentsIndicator.tsx  PhoneShell.tsx  PresenterMenu.tsx  PagePlaceholder.tsx  NotFound.tsx
    dev/Gallery.tsx                      every component, every state, both themes
```

---

### Task 1: Scaffold the app with Kissflow build conventions

**Files:**
- Create: `app/package.json`, `app/vite.config.ts`, `app/tsconfig.json`, `app/index.html`, `app/public/favicon.svg`, `app/src/main.tsx`, `app/src/app/App.tsx`, `app/src/styles/index.css`, `app/scripts/zip.mjs`, `.claude/launch.json`

**Interfaces:**
- Consumes: nothing.
- Produces: `npm run dev|build|typecheck|test|e2e|zip` scripts; the `@/` import alias to `app/src`; `dist/manifest.json` on build.

- [ ] **Step 1: Create `app/package.json` with scripts only**

```json
{
  "name": "promotion-governance",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview --port 5193",
    "typecheck": "tsc -b",
    "test": "vitest run",
    "e2e": "playwright test",
    "zip": "node scripts/zip.mjs"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run from `app/`:
```bash
npm install react@^19.3.0 react-dom@^19.3.0 react-router-dom@^6.30.6 @radix-ui/react-dialog@^1.1.23 @radix-ui/react-dropdown-menu@^2.1.24 @radix-ui/react-tabs@^1.1.21 @radix-ui/react-tooltip@^1.2.16 lucide-react@^1.47.0 clsx@^2.1.1 tailwind-merge@^3.7.0 @fontsource/ibm-plex-sans@^5.3.0 @fontsource/ibm-plex-sans-arabic@^5.3.0 @fontsource/ibm-plex-mono@^5.3.0
npm install -D vite@^5.4.21 @vitejs/plugin-react@^4.7.0 typescript@^7.0.2 tailwindcss@^4.3.3 @tailwindcss/vite@^4.3.3 @types/react@^19.3.0 @types/react-dom@^19.3.0 @types/node@^26.6.2 vitest@^2.1.9 @playwright/test@^1.63.0 archiver@^8.0.0
```
Expected: both commands finish without `ERR!`. If a macOS "library load disallowed by system policy" error appears for a native binary (rollup, esbuild, lightningcss, @tailwindcss/oxide), run `rm -rf node_modules/<that-package> && npm install <that-package> --no-save` (master.md §1.2).

- [ ] **Step 3: Create `app/vite.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { writeFileSync } from "node:fs";

// Kissflow Custom UI hosting conventions (master.md §6.12): relative base, a single React copy,
// and manifest.json at the root of the zip.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "emit-kf-manifest",
      writeBundle() {
        writeFileSync(
          path.resolve(__dirname, "dist/manifest.json"),
          JSON.stringify({ Category: "Application", Framework: "React" }, null, 2)
        );
      }
    }
  ],
  base: "",
  resolve: {
    dedupe: ["react", "react-dom", "react-router-dom"],
    alias: { "@": path.resolve(__dirname, "src") }
  },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  server: { port: 5192, host: "127.0.0.1", strictPort: true },
  test: { environment: "node", include: ["src/**/*.test.ts"] }
});
```

- [ ] **Step 4: Create `app/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "noEmit": true,
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "node"]
  },
  "include": ["src"]
}
```

- [ ] **Step 5: Create `index.html` and the favicon from the CAFM project (Kissflow petal boot spread)**

Run from `app/`:
```bash
mkdir -p public && cp "../../CAFM/app/public/kissflow-mark.svg" public/favicon.svg
cp "../../CAFM/app/index.html" index.html
sed -i '' -e 's#<title>.*</title>#<title>Promotion Governance · Kissflow</title>#' -e 's#content="\#E6E8E6"#content="\#ffffff"#' -e 's#background:\#E6E8E6#background:\#ffffff#' -e 's#\./kissflow-mark\.svg#./favicon.svg#' index.html
grep -c "Promotion Governance" index.html && grep -c 'id="boot"' index.html && grep -c 'src="/src/main.tsx"' index.html
```
Expected: each `grep -c` prints `1`. The `#boot` petals live inside `#root`, so React's first render replaces them (the loader can never outlive a working app; master.md §7.4). The hex values in `index.html` are the only hex allowed outside the logo: they paint before any CSS loads.

- [ ] **Step 6: Create `app/src/styles/index.css` (temporary), `app/src/app/App.tsx` (temporary) and `app/src/main.tsx`**

`app/src/styles/index.css`:
```css
@import "tailwindcss";
```

`app/src/app/App.tsx`:
```tsx
export function App() {
  return (
    <main className="p-6">
      <h1 className="text-2xl font-semibold">Promotion Governance</h1>
      <p>Scaffold ready.</p>
    </main>
  );
}
```

`app/src/main.tsx`:
```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import { App } from "./app/App";

const root = document.getElementById("root");
if (root === null) throw new Error("#root is missing from index.html");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

- [ ] **Step 7: Create `app/scripts/zip.mjs`**

```js
// Build and package dist/ as a Kissflow Custom UI zip (Settings → Custom UI → Zip).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ZipArchive } from "archiver"; // archiver 8 exposes named classes, no default export

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { name } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const dist = path.join(root, "dist");
const zipPath = path.join(root, `${name}.zip`);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

execSync("npm run build", { cwd: root, stdio: "inherit" });

// Kissflow's proxied hosting fails the CORS stylesheet check when Vite stamps crossorigin (master.md §6.12).
for (const f of fs.readdirSync(dist)) {
  if (!f.endsWith(".html")) continue;
  const p = path.join(dist, f);
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace(/\s+crossorigin(="[^"]*")?/g, ""));
}
if (!fs.existsSync(path.join(dist, "manifest.json"))) throw new Error("dist/manifest.json is missing");

const out = fs.createWriteStream(zipPath);
const archive = new ZipArchive({ zlib: { level: 9 } });
const closed = new Promise((resolve, reject) => {
  out.on("close", resolve);
  archive.on("error", reject);
});
archive.pipe(out);
archive.directory(dist, false);
await archive.finalize();
await closed;

const mb = fs.statSync(zipPath).size / 1024 / 1024;
if (mb >= 5) throw new Error(`The zip is ${mb.toFixed(2)} MB; Kissflow's ceiling is 5 MB`);
console.log(`Packaged ${zipPath} (${mb.toFixed(2)} MB)`);
```

- [ ] **Step 8: Create `.claude/launch.json` at the project root (not in `app/`)**

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "pg-web",
      "runtimeExecutable": "npm",
      "runtimeArgs": ["--prefix", "app", "run", "dev"],
      "port": 5192
    }
  ]
}
```

- [ ] **Step 9: Verify build conventions**

Run from `app/`:
```bash
npm run typecheck && npm run zip && node -e "const m=require('./dist/manifest.json'); if(m.Category!=='Application'||m.Framework!=='React') process.exit(1); console.log('manifest ok')" && ! grep -q crossorigin dist/index.html && echo "crossorigin stripped"
```
Expected: `Packaged …/promotion-governance.zip (0.0x MB)`, then `manifest ok`, then `crossorigin stripped`.

- [ ] **Step 10: Commit**

```bash
git add app/package.json app/package-lock.json app/vite.config.ts app/tsconfig.json app/index.html app/public app/src app/scripts .claude/launch.json
git commit -m "feat(app): scaffold Promotion Governance with Kissflow Custom UI build conventions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Design tokens, fonts and theme, with a contrast guard

**Files:**
- Create: `app/src/lib/contrast.ts`, `app/src/lib/contrast.test.ts`, `app/src/styles/tokens.css`, `app/src/styles/tokens.test.ts`, `app/src/app/theme.ts`
- Modify: `app/src/styles/index.css` (replace), `app/src/main.tsx` (apply theme before render)

**Interfaces:**
- Consumes: Task 1 scaffold.
- Produces: CSS variables `--bg --surface --rail-light --border --ink --muted --rail --rail-ink --rail-muted --rail-active --rail-accent --primary --primary-hover --on-primary --primary-soft --proof --proof-soft --attention --attention-ink --on-attention --attention-soft --critical --critical-ink --critical-soft --ai --on-ai --ai-soft --ai-border --chart-1..5`. Tailwind classes built from them (`bg-primary`, `text-on-primary`, `border-ai-border`, `text-rail-muted`, `bg-chart-3`…), plus `rounded-control` (6px), `rounded-panel` (8px), `shadow-popover`, `ease-out-quart`, font sizes `text-xs 12 · text-sm 13 · text-base 14 · text-md 16 · text-lg 19 · text-xl 23 · text-2xl 28`. `contrastRatio(a,b)`, `parseOklch(s)`. `type ThemePref = "light"|"dark"|"system"`, `readThemePref()`, `applyThemePref(pref)`.

- [ ] **Step 1: Write the failing contrast test `app/src/lib/contrast.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { contrastRatio, parseOklch } from "./contrast";

describe("contrast", () => {
  it("parses oklch() values", () => {
    expect(parseOklch("oklch(0.47 0.19 348)")).toEqual({ l: 0.47, c: 0.19, h: 348 });
    expect(parseOklch("oklch(1 0 0)")).toEqual({ l: 1, c: 0, h: 0 });
  });
  it("rejects non-oklch values", () => {
    expect(() => parseOklch("#ffffff")).toThrow(/oklch/);
  });
  it("returns 21 for white on black and 1 for identical colours", () => {
    expect(contrastRatio(parseOklch("oklch(1 0 0)"), parseOklch("oklch(0 0 0)"))).toBeCloseTo(21, 0);
    expect(contrastRatio(parseOklch("oklch(0.5 0.1 200)"), parseOklch("oklch(0.5 0.1 200)"))).toBeCloseTo(1, 5);
  });
  it("matches the verified ink-on-white ratio", () => {
    expect(contrastRatio(parseOklch("oklch(0.22 0.018 262)"), parseOklch("oklch(1 0 0)"))).toBeCloseTo(17.3, 0);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/contrast.test.ts`
Expected: FAIL, "Failed to resolve import ./contrast".

- [ ] **Step 3: Implement `app/src/lib/contrast.ts`**

```ts
// OKLCH → WCAG 2.x contrast. Used by tokens.test.ts to guard every text/background pair.
export interface Oklch {
  l: number;
  c: number;
  h: number;
}

export function parseOklch(value: string): Oklch {
  const m = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(value);
  if (m === null) throw new Error(`Not an oklch() colour: ${value}`);
  return { l: Number(m[1]), c: Number(m[2]), h: Number(m[3]) };
}

/** Linear-light sRGB channels, clamped to the sRGB gamut. */
export function toLinearSrgb({ l, c, h }: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3;
  const M = m_ ** 3;
  const S = s_ ** 3;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  return [
    clamp(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S),
    clamp(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S),
    clamp(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S)
  ];
}

export function relativeLuminance(colour: Oklch): number {
  const [r, g, b] = toLinearSrgb(colour);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: Oklch, b: Oklch): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
```

- [ ] **Step 4: Run the contrast test to see it pass**

Run: `npx vitest run src/lib/contrast.test.ts`
Expected: 4 passed.

- [ ] **Step 5: Write the failing token test `app/src/styles/tokens.test.ts`**

```ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseOklch } from "@/lib/contrast";

const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");

/** The oklch() custom properties declared inside the first block that follows `selector`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`Selector not found in tokens.css: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const vars: Record<string, string> = {};
  for (const m of css.slice(open + 1, close).matchAll(/--([\w-]+):\s*(oklch\([^)]*\))/g)) vars[m[1]!] = m[2]!;
  return vars;
}

const light = block(":root {");
const darkByPreference = block(':root:not([data-theme="light"])');
const darkForced = block(':root[data-theme="dark"]');

// [foreground, background, minimum ratio]. 7:1 for body ink, 4.5:1 for all other text, 3:1 for icons.
const PAIRS: Array<[string, string, number]> = [
  ["ink", "bg", 7],
  ["ink", "surface", 7],
  ["muted", "bg", 4.5],
  ["muted", "surface", 4.5],
  ["muted", "rail-light", 4.5],
  ["on-primary", "primary", 4.5],
  ["primary", "primary-soft", 4.5],
  ["primary", "bg", 4.5],
  ["proof", "proof-soft", 4.5],
  ["proof", "bg", 4.5],
  ["attention-ink", "attention-soft", 4.5],
  ["on-attention", "attention", 4.5],
  ["critical-ink", "critical-soft", 4.5],
  ["critical-ink", "bg", 4.5],
  ["ai", "ai-soft", 4.5],
  ["ai", "bg", 4.5],
  ["on-ai", "ai", 4.5],
  ["rail-ink", "rail", 7],
  ["rail-muted", "rail", 4.5],
  ["rail-ink", "rail-active", 7],
  ["rail-accent", "rail-active", 3]
];

describe("design tokens", () => {
  it("keeps the two dark blocks identical", () => {
    expect(darkByPreference).toEqual(darkForced);
  });
  it("defines the same tokens in light and dark", () => {
    expect(Object.keys(darkForced).sort()).toEqual(Object.keys(light).sort());
  });
  for (const [mode, vars] of [["light", light], ["dark", darkForced]] as const) {
    for (const [fg, bg, min] of PAIRS) {
      it(`${mode}: ${fg} on ${bg} is at least ${min}:1`, () => {
        const f = vars[fg];
        const b = vars[bg];
        if (f === undefined || b === undefined) throw new Error(`Missing token ${fg} or ${bg} in ${mode}`);
        expect(contrastRatio(parseOklch(f), parseOklch(b))).toBeGreaterThanOrEqual(min);
      });
    }
  }
});
```

- [ ] **Step 6: Run it to see it fail**

Run: `npx vitest run src/styles/tokens.test.ts`
Expected: FAIL, "ENOENT … tokens.css".

- [ ] **Step 7: Create `app/src/styles/tokens.css`**

```css
/* Promotion Governance design tokens — product/DESIGN-DIRECTION.md §4. OKLCH only.
   Light on the bare root selector; dark under prefers-color-scheme (unless light is forced) and
   again under data-theme="dark". tokens.test.ts keeps both dark blocks identical and checks
   every text/background pair against WCAG AA. The rail is graphite in both themes (shell B). */
:root {
  color-scheme: light;
  --bg: oklch(1 0 0);
  --surface: oklch(0.978 0.003 262);
  --rail-light: oklch(0.962 0.005 262);
  --border: oklch(0.915 0.006 262);
  --ink: oklch(0.22 0.018 262);
  --muted: oklch(0.53 0.018 262);
  --rail: oklch(0.25 0.015 262);
  --rail-ink: oklch(0.97 0.004 262);
  --rail-muted: oklch(0.74 0.014 262);
  --rail-active: oklch(0.33 0.016 262);
  --rail-accent: oklch(0.76 0.14 348);
  --primary: oklch(0.47 0.19 348);
  --primary-hover: oklch(0.42 0.18 348);
  --on-primary: oklch(1 0 0);
  --primary-soft: oklch(0.965 0.022 348);
  --proof: oklch(0.52 0.125 152);
  --proof-soft: oklch(0.968 0.03 152);
  --attention: oklch(0.74 0.15 75);
  --attention-ink: oklch(0.48 0.1 62);
  --on-attention: oklch(0.22 0.018 262);
  --attention-soft: oklch(0.972 0.04 88);
  --critical: oklch(0.555 0.19 30);
  --critical-ink: oklch(0.5 0.18 30);
  --critical-soft: oklch(0.968 0.025 30);
  --ai: oklch(0.52 0.095 212);
  --on-ai: oklch(1 0 0);
  --ai-soft: oklch(0.972 0.018 212);
  --ai-border: oklch(0.85 0.05 212);
  --chart-1: oklch(0.58 0.16 255);
  --chart-2: oklch(0.52 0.18 348);
  --chart-3: oklch(0.7 0.15 55);
  --chart-4: oklch(0.58 0.13 150);
  --chart-5: oklch(0.56 0.02 262);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --bg: oklch(0.17 0.012 262);
    --surface: oklch(0.205 0.012 262);
    --rail-light: oklch(0.23 0.012 262);
    --border: oklch(0.31 0.012 262);
    --ink: oklch(0.94 0.006 262);
    --muted: oklch(0.73 0.012 262);
    --rail: oklch(0.13 0.01 262);
    --rail-ink: oklch(0.96 0.004 262);
    --rail-muted: oklch(0.72 0.014 262);
    --rail-active: oklch(0.24 0.014 262);
    --rail-accent: oklch(0.76 0.14 348);
    --primary: oklch(0.68 0.18 348);
    --primary-hover: oklch(0.73 0.16 348);
    --on-primary: oklch(0.17 0.012 262);
    --primary-soft: oklch(0.28 0.06 348);
    --proof: oklch(0.74 0.14 152);
    --proof-soft: oklch(0.27 0.05 152);
    --attention: oklch(0.78 0.14 75);
    --attention-ink: oklch(0.83 0.12 80);
    --on-attention: oklch(0.17 0.012 262);
    --attention-soft: oklch(0.29 0.05 75);
    --critical: oklch(0.68 0.18 30);
    --critical-ink: oklch(0.76 0.15 32);
    --critical-soft: oklch(0.29 0.06 30);
    --ai: oklch(0.76 0.1 212);
    --on-ai: oklch(0.17 0.012 262);
    --ai-soft: oklch(0.27 0.04 212);
    --ai-border: oklch(0.42 0.06 212);
    --chart-1: oklch(0.7 0.14 255);
    --chart-2: oklch(0.7 0.16 348);
    --chart-3: oklch(0.78 0.13 55);
    --chart-4: oklch(0.72 0.13 150);
    --chart-5: oklch(0.7 0.02 262);
  }
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: oklch(0.17 0.012 262);
  --surface: oklch(0.205 0.012 262);
  --rail-light: oklch(0.23 0.012 262);
  --border: oklch(0.31 0.012 262);
  --ink: oklch(0.94 0.006 262);
  --muted: oklch(0.73 0.012 262);
  --rail: oklch(0.13 0.01 262);
  --rail-ink: oklch(0.96 0.004 262);
  --rail-muted: oklch(0.72 0.014 262);
  --rail-active: oklch(0.24 0.014 262);
  --rail-accent: oklch(0.76 0.14 348);
  --primary: oklch(0.68 0.18 348);
  --primary-hover: oklch(0.73 0.16 348);
  --on-primary: oklch(0.17 0.012 262);
  --primary-soft: oklch(0.28 0.06 348);
  --proof: oklch(0.74 0.14 152);
  --proof-soft: oklch(0.27 0.05 152);
  --attention: oklch(0.78 0.14 75);
  --attention-ink: oklch(0.83 0.12 80);
  --on-attention: oklch(0.17 0.012 262);
  --attention-soft: oklch(0.29 0.05 75);
  --critical: oklch(0.68 0.18 30);
  --critical-ink: oklch(0.76 0.15 32);
  --critical-soft: oklch(0.29 0.06 30);
  --ai: oklch(0.76 0.1 212);
  --on-ai: oklch(0.17 0.012 262);
  --ai-soft: oklch(0.27 0.04 212);
  --ai-border: oklch(0.42 0.06 212);
  --chart-1: oklch(0.7 0.14 255);
  --chart-2: oklch(0.7 0.16 348);
  --chart-3: oklch(0.78 0.13 55);
  --chart-4: oklch(0.72 0.13 150);
  --chart-5: oklch(0.7 0.02 262);
}
```

- [ ] **Step 8: Run the token test to see it pass**

Run: `npx vitest run src/styles/tokens.test.ts`
Expected: 44 passed (2 structural + 21 pairs × 2 modes).

- [ ] **Step 9: Replace `app/src/styles/index.css`**

```css
@import "tailwindcss";
@import "./tokens.css";
@import "@fontsource/ibm-plex-sans/400.css";
@import "@fontsource/ibm-plex-sans/500.css";
@import "@fontsource/ibm-plex-sans/600.css";
@import "@fontsource/ibm-plex-sans-arabic/400.css";
@import "@fontsource/ibm-plex-sans-arabic/500.css";
@import "@fontsource/ibm-plex-sans-arabic/600.css";
@import "@fontsource/ibm-plex-mono/400.css";
@import "@fontsource/ibm-plex-mono/500.css";

@custom-variant rtl (&:where([dir="rtl"], [dir="rtl"] *));

@theme inline {
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-rail-light: var(--rail-light);
  --color-border: var(--border);
  --color-ink: var(--ink);
  --color-muted: var(--muted);
  --color-rail: var(--rail);
  --color-rail-ink: var(--rail-ink);
  --color-rail-muted: var(--rail-muted);
  --color-rail-active: var(--rail-active);
  --color-rail-accent: var(--rail-accent);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-on-primary: var(--on-primary);
  --color-primary-soft: var(--primary-soft);
  --color-proof: var(--proof);
  --color-proof-soft: var(--proof-soft);
  --color-attention: var(--attention);
  --color-attention-ink: var(--attention-ink);
  --color-on-attention: var(--on-attention);
  --color-attention-soft: var(--attention-soft);
  --color-critical: var(--critical);
  --color-critical-ink: var(--critical-ink);
  --color-critical-soft: var(--critical-soft);
  --color-ai: var(--ai);
  --color-on-ai: var(--on-ai);
  --color-ai-soft: var(--ai-soft);
  --color-ai-border: var(--ai-border);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
}

@theme {
  --font-sans: "IBM Plex Sans", "IBM Plex Sans Arabic", system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", monospace;
  --text-xs: 12px;
  --text-sm: 13px;
  --text-base: 14px;
  --text-md: 16px;
  --text-lg: 19px;
  --text-xl: 23px;
  --text-2xl: 28px;
  --radius-control: 6px;
  --radius-panel: 8px;
  --shadow-popover: 0 8px 24px oklch(0 0 0 / 0.12), 0 2px 6px oklch(0 0 0 / 0.08);
  --ease-out-quart: cubic-bezier(0.25, 1, 0.5, 1);
}

@layer base {
  html {
    -webkit-text-size-adjust: 100%;
  }
  body {
    background: var(--bg);
    color: var(--ink);
    font-family: var(--font-sans);
    font-size: 14px;
    line-height: 1.5;
  }
  h1,
  h2,
  h3 {
    text-wrap: balance;
  }
  :focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
  }
}
```

- [ ] **Step 10: Create `app/src/app/theme.ts`**

```ts
// Theme preference: light first (DESIGN-DIRECTION §3). "system" follows prefers-color-scheme.
export type ThemePref = "light" | "dark" | "system";
const KEY = "pg.theme";

export function readThemePref(): ThemePref {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "light" || v === "dark" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
}

export function applyThemePref(pref: ThemePref): void {
  const el = document.documentElement;
  if (pref === "system") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", pref);
  try {
    window.localStorage.setItem(KEY, pref);
  } catch {
    // Storage can be blocked (private window, Kissflow iframe); the choice then lasts for this page only.
  }
}

export function nextThemePref(pref: ThemePref): ThemePref {
  return pref === "light" ? "dark" : pref === "dark" ? "system" : "light";
}
```

- [ ] **Step 11: Apply the theme before first paint in `app/src/main.tsx`**

Replace the file with:
```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import { App } from "./app/App";
import { applyThemePref, readThemePref } from "./app/theme";

applyThemePref(readThemePref());

const root = document.getElementById("root");
if (root === null) throw new Error("#root is missing from index.html");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

- [ ] **Step 12: Verify and commit**

Run: `npx vitest run && npm run typecheck && npm run build`
Expected: all tests pass, typecheck clean, build succeeds.

```bash
git add app/src
git commit -m "feat(design): OKLCH tokens with AA contrast guard, IBM Plex, light/dark theme

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Base primitives and formatting

**Files:**
- Create: `app/src/lib/cn.ts`, `app/src/lib/cn.test.ts`, `app/src/lib/format.ts`, `app/src/lib/format.test.ts`, `app/src/lib/rng.ts`, `app/src/lib/rng.test.ts`, `app/src/lib/storage.ts`, `app/src/lib/useMediaQuery.ts`, `app/src/ui/Button.tsx`, `app/src/ui/StatusChip.tsx`, `app/src/ui/Panel.tsx`, `app/src/ui/DataTable.tsx`, `app/src/ui/Tabs.tsx`, `app/src/ui/Skeleton.tsx`, `app/src/ui/EmptyState.tsx`, `app/src/ui/Money.tsx`, `app/src/ui/ThemeToggle.tsx`

**Interfaces:**
- Consumes: Task 2 tokens, Tailwind classes and `theme.ts`.
- Produces:
  - `cn(...classes): string`
  - `formatAed(value, { compact?, sign? }): string`, `formatPct(ratio, digits?): string`, `formatDate(iso): string` ("24 Sep 2026"), `formatDateTime(iso): string` ("24 Sep 2026, 14:05"), `relativeTime(iso, nowMs): string`
  - `mulberry32(seed): () => number`, `hashString(s): number`
  - `readStored(key)`, `writeStored(key, value)`, `usePersistentFlag(key, initial): [boolean, (v:boolean)=>void]`, `useMediaQuery(query): boolean`
  - `<Button variant="primary|secondary|ghost|danger" size="sm|md" loading icon>`; `type Tone = "neutral"|"proof"|"attention"|"critical"|"ai"|"primary"`; `<StatusChip tone icon>label</StatusChip>`; `<Panel title actions>`; `DataTable<T>` with `Column<T> {key, header, cell, align?, width?}`; `Tabs, TabsList, TabsTrigger, TabsContent`; `<Skeleton>`, `<PageSkeleton>`; `<EmptyState icon title body action>`; `<Money value compact? sign?>`; `<ThemeToggle variant="rail|plain">`

- [ ] **Step 1: Write the failing tests**

`app/src/lib/cn.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("keeps a custom font size next to a colour", () => {
    expect(cn("text-md", "text-ink")).toBe("text-md text-ink");
  });
  it("lets the later font size win", () => {
    expect(cn("text-sm", "text-base")).toBe("text-base");
  });
  it("drops falsy values", () => {
    expect(cn("a", false, undefined, "b")).toBe("a b");
  });
});
```

`app/src/lib/format.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { formatAed, formatDate, formatDateTime, formatPct, relativeTime } from "./format";

describe("formatAed", () => {
  it("groups thousands", () => expect(formatAed(468200)).toBe("AED 468,200"));
  it("compacts thousands with one decimal under 100K", () => expect(formatAed(58800, { compact: true })).toBe("AED 58.8K"));
  it("compacts without a decimal at or above 100K", () => expect(formatAed(186200, { compact: true })).toBe("AED 186K"));
  it("compacts millions", () => expect(formatAed(2400000, { compact: true })).toBe("AED 2.4M"));
  it("rolls 999,999 up to 1M instead of 1000K", () => expect(formatAed(999999, { compact: true })).toBe("AED 1M"));
  it("drops a trailing .0", () => expect(formatAed(12000, { compact: true })).toBe("AED 12K"));
  it("signs when asked", () => {
    expect(formatAed(58800, { compact: true, sign: true })).toBe("+AED 58.8K");
    expect(formatAed(-36000)).toBe("−AED 36,000");
  });
});

describe("formatPct", () => {
  it("rounds to whole percent by default", () => expect(formatPct(0.9708)).toBe("97%"));
  it("supports decimals", () => expect(formatPct(0.9708, 1)).toBe("97.1%"));
});

describe("dates (Asia/Dubai)", () => {
  it("formats a date", () => expect(formatDate("2026-09-24T05:00:00Z")).toBe("24 Sep 2026"));
  it("shifts to Dubai time across midnight UTC", () => expect(formatDate("2026-09-23T21:30:00Z")).toBe("24 Sep 2026"));
  it("formats date and time", () => expect(formatDateTime("2026-09-24T10:05:00Z")).toBe("24 Sep 2026, 14:05"));
});

describe("relativeTime", () => {
  const now = Date.parse("2026-09-24T10:00:00Z");
  it("says just now under a minute", () => expect(relativeTime("2026-09-24T09:59:30Z", now)).toBe("just now"));
  it("uses minutes", () => expect(relativeTime("2026-09-24T09:58:00Z", now)).toBe("2 min ago"));
  it("uses hours", () => expect(relativeTime("2026-09-24T07:00:00Z", now)).toBe("3 h ago"));
  it("uses a singular day", () => expect(relativeTime("2026-09-23T09:00:00Z", now)).toBe("1 day ago"));
  it("uses plural days", () => expect(relativeTime("2026-09-21T10:00:00Z", now)).toBe("3 days ago"));
  it("falls back to a date after 30 days", () => expect(relativeTime("2026-07-01T10:00:00Z", now)).toBe("1 Jul 2026"));
  it("handles the future", () => expect(relativeTime("2026-09-24T12:00:00Z", now)).toBe("in 2 h"));
});
```

`app/src/lib/rng.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { hashString, mulberry32 } from "./rng";

describe("mulberry32", () => {
  it("repeats the same sequence for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a(), a(), a()]).toEqual([b(), b(), b(), b(), b()]);
  });
  it("stays in [0, 1)", () => {
    const r = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("differs for different seeds", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe("hashString", () => {
  it("is stable and unsigned", () => {
    expect(hashString("PRM-2026-0142")).toBe(hashString("PRM-2026-0142"));
    expect(hashString("a")).toBeGreaterThanOrEqual(0);
    expect(hashString("a")).not.toBe(hashString("b"));
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib`
Expected: FAIL for cn, format and rng (modules not found). contrast still passes.

- [ ] **Step 3: Implement `app/src/lib/cn.ts`**

```ts
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge our custom font-size scale so `text-md` is a size, not a colour.
const merge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["xs", "sm", "base", "md", "lg", "xl", "2xl"] }] } }
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
```

- [ ] **Step 4: Implement `app/src/lib/format.ts`**

```ts
// Every money and date string on screen comes from here, never from a model (AI-CATALOGUE §0).
const TZ = "Asia/Dubai";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

function trimZero(s: string): string {
  return s.replace(/\.0$/, "");
}

export function formatAed(value: number, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const abs = Math.abs(value);
  let body: string;
  if (opts.compact === true && abs >= 999_500) body = `${trimZero((abs / 1_000_000).toFixed(abs >= 99_950_000 ? 0 : 1))}M`;
  else if (opts.compact === true && abs >= 1_000) body = `${trimZero((abs / 1_000).toFixed(abs >= 99_950 ? 0 : 1))}K`;
  else body = grouped.format(Math.round(abs));
  const sign = value < 0 ? "−" : opts.sign === true && value > 0 ? "+" : "";
  return `${sign}AED ${body}`;
}

export function formatPct(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

function dubaiParts(iso: string): { y: number; mo: number; d: number; h: string; mi: string } {
  const parts = Object.fromEntries(partsFmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return { y: Number(parts.year), mo: Number(parts.month), d: Number(parts.day), h: String(parts.hour), mi: String(parts.minute) };
}

export function formatDate(iso: string): string {
  const p = dubaiParts(iso);
  return `${p.d} ${MONTHS[p.mo - 1]} ${p.y}`;
}

export function formatDateTime(iso: string): string {
  const p = dubaiParts(iso);
  return `${p.d} ${MONTHS[p.mo - 1]} ${p.y}, ${p.h}:${p.mi}`;
}

export function relativeTime(iso: string, nowMs: number): string {
  const diffS = Math.round((nowMs - Date.parse(iso)) / 1000);
  const future = diffS < 0;
  const s = Math.abs(diffS);
  const wrap = (t: string) => (future ? `in ${t}` : `${t} ago`);
  if (s < 60) return future ? "in under a minute" : "just now";
  if (s < 3600) return wrap(`${Math.floor(s / 60)} min`);
  if (s < 86400) return wrap(`${Math.floor(s / 3600)} h`);
  const days = Math.floor(s / 86400);
  if (days <= 30) return wrap(days === 1 ? "1 day" : `${days} days`);
  return formatDate(iso);
}
```

- [ ] **Step 5: Implement `app/src/lib/rng.ts`**

```ts
/** Deterministic PRNG (mulberry32): the same seed gives the same sequence on every machine. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32-bit hash, for turning ids into seeds. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `npx vitest run src/lib`
Expected: cn 3, format 19, rng 4, contrast 4 → all pass.

- [ ] **Step 7: Implement `app/src/lib/storage.ts` and `app/src/lib/useMediaQuery.ts`**

`app/src/lib/storage.ts`:
```ts
import { useCallback, useState } from "react";

// localStorage can throw (private window, blocked site data, the Kissflow iframe). Never let it break a screen.
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep the value in memory only.
  }
}

export function usePersistentFlag(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    const stored = readStored(key);
    return stored === null ? initial : stored === "1";
  });
  const set = useCallback(
    (v: boolean) => {
      setValue(v);
      writeStored(key, v ? "1" : "0");
    },
    [key]
  );
  return [value, set];
}
```

`app/src/lib/useMediaQuery.ts`:
```ts
import { useEffect, useState } from "react";

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window === "undefined" ? false : window.matchMedia(query).matches));
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
```

- [ ] **Step 8: Implement the UI primitives**

`app/src/ui/Button.tsx`:
```tsx
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANT: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "border border-border bg-bg text-ink hover:bg-surface",
  ghost: "text-ink hover:bg-surface",
  danger: "border border-critical/30 bg-critical-soft text-critical-ink hover:border-critical/60"
};

const SIZE: Record<Size, string> = {
  sm: "h-7 gap-1.5 px-2.5 text-sm [&_svg]:size-3.5",
  md: "h-8 gap-2 px-3 text-base [&_svg]:size-4"
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading = false, icon, className, children, disabled, type = "button", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap rounded-control font-medium transition-colors duration-150 ease-out-quart",
        "disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT[variant],
        SIZE[size],
        className
      )}
      {...rest}
    >
      {loading ? <LoaderCircle className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});
```

`app/src/ui/StatusChip.tsx`:
```tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Tone = "neutral" | "proof" | "attention" | "critical" | "ai" | "primary";

const TONE: Record<Tone, string> = {
  neutral: "border-border bg-surface text-ink",
  proof: "border-proof/25 bg-proof-soft text-proof",
  attention: "border-attention/40 bg-attention-soft text-attention-ink",
  critical: "border-critical/25 bg-critical-soft text-critical-ink",
  ai: "border-ai-border bg-ai-soft text-ai",
  primary: "border-primary/25 bg-primary-soft text-primary"
};

/** A status label. Always carries text: colour is never the only signal (WCAG 1.4.1). */
export function StatusChip({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-[4px] border px-1.5 text-xs font-medium [&_svg]:size-3", TONE[tone], className)}>
      {icon}
      {children}
    </span>
  );
}
```

`app/src/ui/Panel.tsx`:
```tsx
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Panel({ title, actions, children, className, bodyClassName }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  const headingId = useId();
  const hasHeader = title !== undefined || actions !== undefined;
  return (
    <section aria-labelledby={title !== undefined ? headingId : undefined} className={cn("rounded-panel border border-border bg-bg", className)}>
      {hasHeader && (
        <header className="flex h-11 items-center justify-between gap-3 border-b border-border px-4">
          {title !== undefined && (
            <h2 id={headingId} className="text-md font-semibold">
              {title}
            </h2>
          )}
          {actions !== undefined && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
```

`app/src/ui/DataTable.tsx`:
```tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
  width?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  selectedKey?: string;
  empty?: ReactNode;
  caption?: string;
}

/** Dense bordered rows (not cards). Clickable rows are keyboard reachable. */
export function DataTable<T>({ columns, rows, rowKey, onRowClick, selectedKey, empty, caption }: DataTableProps<T>) {
  if (rows.length === 0) return <>{empty ?? null}</>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-base">
        {caption !== undefined && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border">
            {columns.map((c) => (
              <th key={c.key} scope="col" style={c.width !== undefined ? { width: c.width } : undefined} className={cn("h-9 px-3 text-left text-xs font-medium text-muted", c.align === "right" && "text-right")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = rowKey(r);
            const click = onRowClick;
            return (
              <tr
                key={k}
                data-selected={selectedKey === k || undefined}
                tabIndex={click !== undefined ? 0 : undefined}
                onClick={click !== undefined ? () => click(r) : undefined}
                onKeyDown={
                  click !== undefined
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          click(r);
                        }
                      }
                    : undefined
                }
                className={cn("h-9 border-b border-border last:border-0", click !== undefined && "cursor-pointer hover:bg-surface focus-visible:bg-surface", selectedKey === k && "bg-primary-soft")}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 tabular-nums", c.align === "right" && "text-right")}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
```

`app/src/ui/Tabs.tsx`:
```tsx
import * as T from "@radix-ui/react-tabs";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const Tabs = T.Root;

export function TabsList({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  return (
    <T.List aria-label={label} className={cn("flex gap-5 border-b border-border", className)}>
      {children}
    </T.List>
  );
}

export function TabsTrigger({ value, children }: { value: string; children: ReactNode }) {
  return (
    <T.Trigger value={value} className="-mb-px h-9 border-b-2 border-transparent text-sm font-medium text-muted transition-colors duration-150 hover:text-ink data-[state=active]:border-primary data-[state=active]:text-ink">
      {children}
    </T.Trigger>
  );
}

export function TabsContent({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  return (
    <T.Content value={value} className={cn("pt-4 focus-visible:outline-none", className)}>
      {children}
    </T.Content>
  );
}
```

`app/src/ui/Skeleton.tsx`:
```tsx
import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-control bg-surface", className)} />;
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="space-y-3 p-6">
      <Skeleton className="h-6 w-56" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
```

`app/src/ui/EmptyState.tsx`:
```tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Empty states teach the next action (impeccable product register). */
export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 rounded-panel border border-dashed border-border px-6 py-10 text-center", className)}>
      {icon !== undefined && (
        <div className="text-muted [&_svg]:size-6" aria-hidden>
          {icon}
        </div>
      )}
      <p className="text-md font-semibold">{title}</p>
      {body !== undefined && <p className="max-w-prose text-sm text-muted">{body}</p>}
      {action !== undefined && <div className="mt-2">{action}</div>}
    </div>
  );
}
```

`app/src/ui/Money.tsx`:
```tsx
import { formatAed } from "@/lib/format";
import { cn } from "@/lib/cn";

export function Money({ value, compact, sign, className }: { value: number; compact?: boolean; sign?: boolean; className?: string }) {
  return <span className={cn("tabular-nums", className)}>{formatAed(value, { compact, sign })}</span>;
}
```

`app/src/ui/ThemeToggle.tsx`:
```tsx
import { useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyThemePref, nextThemePref, readThemePref, type ThemePref } from "@/app/theme";
import { cn } from "@/lib/cn";

const ICON = { light: Sun, dark: Moon, system: Monitor } as const;
const LABEL: Record<ThemePref, string> = { light: "Light", dark: "Dark", system: "System" };

export function ThemeToggle({ variant = "plain", className }: { variant?: "rail" | "plain"; className?: string }) {
  const [pref, setPref] = useState<ThemePref>(readThemePref);
  const Icon = ICON[pref];
  return (
    <button
      type="button"
      onClick={() => {
        const next = nextThemePref(pref);
        applyThemePref(next);
        setPref(next);
      }}
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[nextThemePref(pref)]}`}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-control px-2 text-sm",
        variant === "rail" ? "text-rail-muted hover:bg-rail-active hover:text-rail-ink" : "border border-border text-ink hover:bg-surface",
        className
      )}
    >
      <Icon className="size-4" aria-hidden />
      <span>{LABEL[pref]}</span>
    </button>
  );
}
```

- [ ] **Step 9: Verify and commit**

Run: `npx vitest run && npm run typecheck`
Expected: all pass, typecheck clean.

```bash
git add app/src
git commit -m "feat(ui): base primitives, formatting, deterministic rng and safe storage

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Signature components, part 1 (proof ring, envelope bar, lifecycle strip, instrument row)

**Files:**
- Create: `app/src/ui/signature/geometry.ts`, `app/src/ui/signature/geometry.test.ts`, `app/src/ui/signature/ProofRing.tsx`, `app/src/ui/signature/EnvelopeBar.tsx`, `app/src/ui/signature/LifecycleStrip.tsx`, `app/src/ui/signature/InstrumentRow.tsx`

**Interfaces:**
- Consumes: `cn`, `formatAed`, `formatPct`, `StatusChip`.
- Produces:
  - `proofRingModel(verified, total, blocked?) → { fraction, blockedFraction, complete, label }`; `<ProofRing verified total blocked? size? />`
  - `interface EnvelopeFigures { cap; settled; claimed; committed; preview? }`; `envelopeSegments(f) → { segments: {key,value,share}[], usedShare, tone: "normal"|"attention"|"critical" }`; `<EnvelopeBar figures label? />`
  - `PROMOTION_STAGES` (10 stages), `type StageKey`, `type StageFlag = "ok"|"warn"|"blocked"`, `lifecycleView(current, flags?) → StageView[]`; `<LifecycleStrip current flags? compact? />`
  - `bulletGeometry(progress, target?) → { fill, tick? }` (percent 0–100); `<InstrumentRow label value progress target? tone? note? onClick? />`

- [ ] **Step 1: Write the failing geometry test `app/src/ui/signature/geometry.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { bulletGeometry, envelopeSegments, lifecycleView, proofRingModel, PROMOTION_STAGES } from "./geometry";

describe("proofRingModel", () => {
  it("describes partial coverage with blocked stores", () => {
    expect(proofRingModel(11, 14, 3)).toEqual({ fraction: 11 / 14, blockedFraction: 3 / 14, complete: false, label: "Evidence 11 of 14 stores, 3 blocked" });
  });
  it("marks full coverage as complete", () => {
    expect(proofRingModel(14, 14)).toMatchObject({ complete: true, label: "Evidence complete: 14 of 14 stores" });
  });
  it("clamps blocked so verified + blocked never exceeds total", () => {
    expect(proofRingModel(12, 14, 5).blockedFraction).toBeCloseTo(2 / 14);
  });
  it("handles an empty scope", () => {
    expect(proofRingModel(0, 0)).toMatchObject({ fraction: 0, complete: false, label: "No stores in scope" });
  });
});

describe("envelopeSegments", () => {
  it("turns cumulative figures into disjoint segments that fill the bar", () => {
    const r = envelopeSegments({ cap: 2_400_000, settled: 600_000, claimed: 900_000, committed: 1_720_000, preview: 610_000 });
    expect(r.segments.map((s) => [s.key, s.value])).toEqual([
      ["settled", 600_000],
      ["claimed", 300_000],
      ["committed", 820_000],
      ["preview", 610_000],
      ["available", 70_000]
    ]);
    expect(r.segments.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 10);
    expect(r.usedShare).toBeCloseTo(2_330_000 / 2_400_000);
    expect(r.tone).toBe("attention");
  });
  it("goes critical past the cap and scales to the overrun", () => {
    const r = envelopeSegments({ cap: 100, settled: 0, claimed: 0, committed: 90, preview: 20 });
    expect(r.tone).toBe("critical");
    expect(r.segments.find((s) => s.key === "available")?.value).toBe(0);
    expect(r.segments.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 10);
  });
  it("stays normal under 90%", () => {
    expect(envelopeSegments({ cap: 100, settled: 10, claimed: 20, committed: 50 }).tone).toBe("normal");
  });
});

describe("lifecycleView", () => {
  it("has ten stages", () => expect(PROMOTION_STAGES).toHaveLength(10));
  it("marks done, current and future around the current stage", () => {
    const v = lifecycleView("claim");
    expect(v.filter((s) => s.status === "done")).toHaveLength(7);
    expect(v.find((s) => s.key === "claim")?.status).toBe("current");
    expect(v.filter((s) => s.status === "future").map((s) => s.key)).toEqual(["settle", "review"]);
  });
  it("carries gate flags and notes", () => {
    const v = lifecycleView("claim", { budget: { flag: "ok", note: "Within envelope" }, execute: { flag: "warn", note: "Evidence 11/14" } });
    expect(v.find((s) => s.key === "execute")).toMatchObject({ flag: "warn", note: "Evidence 11/14" });
  });
});

describe("bulletGeometry", () => {
  it("converts ratios to percentages", () => expect(bulletGeometry(0.62, 0.5)).toEqual({ fill: 62, tick: 50 }));
  it("clamps overflow", () => expect(bulletGeometry(1.4, 1.2)).toEqual({ fill: 100, tick: 100 }));
  it("omits the tick without a target", () => expect(bulletGeometry(0.3)).toEqual({ fill: 30, tick: undefined }));
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/ui/signature`
Expected: FAIL, "Failed to resolve import ./geometry".

- [ ] **Step 3: Implement `app/src/ui/signature/geometry.ts` (part 1)**

```ts
// Pure models behind the signature components. Components render; these decide.
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface ProofRingModel {
  fraction: number;
  blockedFraction: number;
  complete: boolean;
  label: string;
}

export function proofRingModel(verified: number, total: number, blocked = 0): ProofRingModel {
  if (total <= 0) return { fraction: 0, blockedFraction: 0, complete: false, label: "No stores in scope" };
  const v = Math.max(0, Math.min(verified, total));
  const b = Math.max(0, Math.min(blocked, total - v));
  const complete = v === total;
  const label = complete ? `Evidence complete: ${total} of ${total} stores` : `Evidence ${v} of ${total} stores${b > 0 ? `, ${b} blocked` : ""}`;
  return { fraction: v / total, blockedFraction: b / total, complete, label };
}

export interface EnvelopeFigures {
  cap: number;
  /** Cumulative: settled ≤ claimed ≤ committed. */
  settled: number;
  claimed: number;
  committed: number;
  /** A plan being built, not yet committed. */
  preview?: number;
}
export type EnvelopeSegmentKey = "settled" | "claimed" | "committed" | "preview" | "available";
export interface EnvelopeSegment {
  key: EnvelopeSegmentKey;
  value: number;
  share: number;
}
export type EnvelopeTone = "normal" | "attention" | "critical";

export function envelopeSegments(f: EnvelopeFigures): { segments: EnvelopeSegment[]; usedShare: number; tone: EnvelopeTone } {
  const preview = f.preview ?? 0;
  const used = f.committed + preview;
  const denom = Math.max(f.cap, used);
  const raw: Array<[EnvelopeSegmentKey, number]> = [
    ["settled", f.settled],
    ["claimed", Math.max(0, f.claimed - f.settled)],
    ["committed", Math.max(0, f.committed - f.claimed)],
    ["preview", preview],
    ["available", Math.max(0, f.cap - used)]
  ];
  const usedShare = f.cap > 0 ? used / f.cap : 0;
  const tone: EnvelopeTone = usedShare > 1 ? "critical" : usedShare >= 0.9 ? "attention" : "normal";
  return { segments: raw.map(([key, value]) => ({ key, value, share: denom > 0 ? value / denom : 0 })), usedShare, tone };
}

export const PROMOTION_STAGES = [
  { key: "proposal", label: "Proposal" },
  { key: "budget", label: "Budget" },
  { key: "build", label: "Build" },
  { key: "approve", label: "Approve" },
  { key: "publish", label: "Publish" },
  { key: "readiness", label: "Readiness" },
  { key: "execute", label: "Execute" },
  { key: "claim", label: "Claim" },
  { key: "settle", label: "Settle" },
  { key: "review", label: "Review" }
] as const;
export type StageKey = (typeof PROMOTION_STAGES)[number]["key"];
export type StageFlag = "ok" | "warn" | "blocked";
export interface StageView {
  key: StageKey;
  label: string;
  status: "done" | "current" | "future";
  flag?: StageFlag;
  note?: string;
}

export function lifecycleView(current: StageKey, flags: Partial<Record<StageKey, { flag: StageFlag; note?: string }>> = {}): StageView[] {
  const at = PROMOTION_STAGES.findIndex((s) => s.key === current);
  return PROMOTION_STAGES.map((s, i) => {
    const mark = flags[s.key];
    const status: StageView["status"] = i < at ? "done" : i === at ? "current" : "future";
    return { key: s.key, label: s.label, status, ...(mark !== undefined ? { flag: mark.flag, note: mark.note } : {}) };
  });
}

export function bulletGeometry(progress: number, target?: number): { fill: number; tick: number | undefined } {
  return { fill: clamp01(progress) * 100, tick: target === undefined ? undefined : clamp01(target) * 100 };
}
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npx vitest run src/ui/signature`
Expected: 13 passed.

- [ ] **Step 5: Implement the four components**

`app/src/ui/signature/ProofRing.tsx`:
```tsx
import { proofRingModel } from "./geometry";

/** The product's signature (DESIGN-DIRECTION §7): coverage ring, becoming a hallmark seal when proof is complete. */
export function ProofRing({ verified, total, blocked = 0, size = 24 }: { verified: number; total: number; blocked?: number; size?: number }) {
  const m = proofRingModel(verified, total, blocked);
  const cx = size / 2;
  if (m.complete) {
    const s = size;
    return (
      <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} role="img" aria-label={m.label} className="shrink-0">
        <circle cx={cx} cy={cx} r={cx - 1} fill="var(--proof)" />
        <circle cx={cx} cy={cx} r={cx - 3.5} fill="none" stroke="var(--bg)" strokeWidth={1} opacity={0.7} />
        <path d={`M ${s * 0.3} ${s * 0.52} L ${s * 0.45} ${s * 0.66} L ${s * 0.72} ${s * 0.38}`} fill="none" stroke="var(--bg)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  const r = cx - 2.5;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={m.label} className="shrink-0">
      <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--border)" strokeWidth={3} />
      {m.fraction > 0 && (
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--proof)" strokeWidth={3} strokeLinecap="round" strokeDasharray={`${c * m.fraction} ${c}`} transform={`rotate(-90 ${cx} ${cx})`} />
      )}
      {m.blockedFraction > 0 && (
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--critical)" strokeWidth={3} strokeDasharray={`${c * m.blockedFraction} ${c}`} strokeDashoffset={-c * m.fraction} transform={`rotate(-90 ${cx} ${cx})`} />
      )}
    </svg>
  );
}
```

`app/src/ui/signature/EnvelopeBar.tsx`:
```tsx
import { formatAed, formatPct } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { envelopeSegments, type EnvelopeFigures, type EnvelopeSegmentKey } from "./geometry";

const FILL: Record<EnvelopeSegmentKey, string> = {
  settled: "bg-ink",
  claimed: "bg-ink/55",
  committed: "bg-primary",
  preview: "bg-[repeating-linear-gradient(135deg,var(--primary)_0_4px,var(--primary-soft)_4px_8px)]",
  available: "bg-surface"
};
const LABEL: Record<EnvelopeSegmentKey, string> = { settled: "Settled", claimed: "Claimed", committed: "Committed", preview: "This plan", available: "Available" };

export function EnvelopeBar({ figures, label = "Envelope" }: { figures: EnvelopeFigures; label?: string }) {
  const { segments, usedShare, tone } = envelopeSegments(figures);
  const toneChip = tone === "critical" ? "critical" : tone === "attention" ? "attention" : "neutral";
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <StatusChip tone={toneChip}>
          {formatPct(usedShare)} of {formatAed(figures.cap, { compact: true })}
        </StatusChip>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full border border-border" role="img" aria-label={`${label}: ${segments.filter((s) => s.value > 0).map((s) => `${LABEL[s.key]} ${formatAed(s.value, { compact: true })}`).join(", ")}`}>
        {segments.map((s) => (s.share > 0 ? <span key={s.key} className={FILL[s.key]} style={{ width: `${s.share * 100}%` }} /> : null))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className={`inline-block size-2 rounded-[2px] border border-border ${FILL[s.key]}`} aria-hidden />
              {LABEL[s.key]} <span className="tabular-nums text-ink">{formatAed(s.value, { compact: true })}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}
```

`app/src/ui/signature/LifecycleStrip.tsx`:
```tsx
import { Ban, Check, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { lifecycleView, type StageFlag, type StageKey } from "./geometry";

const FLAG_ICON: Record<StageFlag, typeof Check> = { ok: Check, warn: TriangleAlert, blocked: Ban };
const FLAG_CLASS: Record<StageFlag, string> = { ok: "text-proof", warn: "text-attention-ink", blocked: "text-critical-ink" };
const FLAG_WORD: Record<StageFlag, string> = { ok: "passed", warn: "needs attention", blocked: "blocked" };

export function LifecycleStrip({ current, flags, compact = false }: { current: StageKey; flags?: Partial<Record<StageKey, { flag: StageFlag; note?: string }>>; compact?: boolean }) {
  const stages = lifecycleView(current, flags);
  return (
    <ol className="flex w-full gap-1" aria-label="Promotion lifecycle">
      {stages.map((s) => {
        const Icon = s.flag !== undefined ? FLAG_ICON[s.flag] : null;
        const sr = `${s.label}: ${s.status === "current" ? "current stage" : s.status}${s.flag !== undefined ? `, ${FLAG_WORD[s.flag]}` : ""}${s.note !== undefined ? ` (${s.note})` : ""}`;
        return (
          <li key={s.key} className="min-w-0 flex-1" title={s.note}>
            <span className="sr-only">{sr}</span>
            <span aria-hidden className={cn("block h-1.5 rounded-full", s.status === "done" && "bg-ink", s.status === "current" && "bg-primary", s.status === "future" && "bg-border")} />
            {!compact && (
              <span aria-hidden className={cn("mt-1.5 flex items-center gap-1 truncate text-xs", s.status === "future" ? "text-muted" : "text-ink", s.status === "current" && "font-semibold text-primary")}>
                {Icon !== null && s.flag !== undefined && <Icon className={cn("size-3 shrink-0", FLAG_CLASS[s.flag])} />}
                {s.label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
```

`app/src/ui/signature/InstrumentRow.tsx`:
```tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { bulletGeometry } from "./geometry";

type InstrumentTone = "proof" | "attention" | "critical" | "primary";
const FILL: Record<InstrumentTone, string> = { proof: "bg-proof", attention: "bg-attention", critical: "bg-critical", primary: "bg-primary" };

/** A cockpit metric as a controller's instrument row, not a big-number card (DESIGN-DIRECTION §7). */
export function InstrumentRow({ label, value, progress, target, tone = "proof", note, onClick }: { label: string; value: string; progress: number; target?: number; tone?: InstrumentTone; note?: ReactNode; onClick?: () => void }) {
  const g = bulletGeometry(progress, target);
  const body = (
    <>
      <span className="text-sm text-muted">{label}</span>
      <span className="text-md font-semibold tabular-nums">{value}</span>
      <span className="relative h-1.5 rounded-full bg-surface" role="img" aria-label={`${Math.round(g.fill)}% ${g.tick !== undefined ? `against a target at ${Math.round(g.tick)}%` : ""}`}>
        <span className={cn("absolute inset-y-0 left-0 rounded-full", FILL[tone])} style={{ width: `${g.fill}%` }} />
        {g.tick !== undefined && <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink" style={{ left: `calc(${g.tick}% - 1px)` }} />}
      </span>
      <span className="text-right text-sm text-muted">{note}</span>
    </>
  );
  const grid = "grid w-full grid-cols-[minmax(0,10rem)_6rem_minmax(0,1fr)_minmax(0,8rem)] items-center gap-3 border-b border-border py-2.5 text-left last:border-0";
  return onClick !== undefined ? (
    <button type="button" onClick={onClick} className={cn(grid, "hover:bg-surface")}>
      {body}
    </button>
  ) : (
    <div className={grid}>{body}</div>
  );
}
```

- [ ] **Step 6: Verify and commit**

Run: `npx vitest run && npm run typecheck`
Expected: all pass.

```bash
git add app/src/ui/signature
git commit -m "feat(ui): proof ring, envelope bar, lifecycle strip and instrument row

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Signature components, part 2 (match row, evidence tile, shelf illustration, AI card, chips)

**Files:**
- Modify: `app/src/ui/signature/geometry.ts` (append), `app/src/ui/signature/geometry.test.ts` (append)
- Create: `app/src/ui/signature/MatchRow.tsx`, `app/src/ui/signature/EvidenceTile.tsx`, `app/src/ui/signature/ShelfIllustration.tsx`, `app/src/ui/signature/AiCard.tsx`, `app/src/ui/signature/Chips.tsx`

**Interfaces:**
- Consumes: `mulberry32`, `hashString`, `relativeTime`, `formatAed`, `formatDateTime`, `StatusChip`, `cn`.
- Produces:
  - `type CheckState = "pass"|"warn"|"fail"`; `confidenceTone(c) → "proof"|"attention"|"critical"`; `<MatchRow reference description amount checks={{plan,evidence,erp}} confidence decision? explanation? defaultOpen? />`
  - `shelfScene(seed, { display, priceTag: "promo"|"old"|"none", brandHue }) → { products: {x,y,w,h,hue,light}[], banner, priceTag }`; `<ShelfIllustration seed display priceTag brandHue />`
  - `<EvidenceTile storeName capturedAt geofence="inside"|"outside"|"unknown" verdicts photo source="ai"|"rules"|"pending" overriddenBy? />`
  - `type AiState = "ready"|"preview"|"stale"|"unavailable"`; `aiFooter({state, model?, basis?, generatedAt?, now}) → string`; `<AiCard title tag="AI"|"AI + rules" state children? basis? model? generatedAt? rulesVerdict? sources? now? />`
  - `<RulesChip />`, `<AgentChip name kind="rules"|"ai+rules" />`

- [ ] **Step 1: Append the failing tests to `app/src/ui/signature/geometry.test.ts`**

```ts
import { aiFooter, confidenceTone, shelfScene } from "./geometry";

describe("confidenceTone", () => {
  it("bands confidence", () => {
    expect(confidenceTone(0.96)).toBe("proof");
    expect(confidenceTone(0.9)).toBe("proof");
    expect(confidenceTone(0.78)).toBe("attention");
    expect(confidenceTone(0.4)).toBe("critical");
  });
});

describe("shelfScene", () => {
  const opts = { display: true, priceTag: "promo" as const, brandHue: 30 };
  it("is deterministic for a seed", () => expect(shelfScene("store-7", opts)).toEqual(shelfScene("store-7", opts)));
  it("differs between seeds", () => expect(shelfScene("store-7", opts).products).not.toEqual(shelfScene("store-8", opts).products));
  it("fills three shelves inside the frame", () => {
    const s = shelfScene("store-7", opts);
    expect(s.products.length).toBeGreaterThan(12);
    for (const p of s.products) {
      expect(p.x).toBeGreaterThanOrEqual(20);
      expect(p.x + p.w).toBeLessThanOrEqual(180);
    }
  });
  it("shows the promo banner only when the display is up", () => {
    expect(shelfScene("s", opts).banner).toBe(true);
    expect(shelfScene("s", { ...opts, display: false }).banner).toBe(false);
  });
});

describe("aiFooter", () => {
  const now = Date.parse("2026-09-24T10:00:00Z");
  it("labels previews honestly", () => expect(aiFooter({ state: "preview", now })).toBe("AI preview · connects in Phase 7"));
  it("labels unavailability", () => expect(aiFooter({ state: "unavailable", now })).toBe("AI unavailable · showing computed facts only"));
  it("shows model, basis and age when ready", () => expect(aiFooter({ state: "ready", model: "Gemini", basis: "2 claims, 3 visits", generatedAt: "2026-09-24T09:58:00Z", now })).toBe("Gemini · basis: 2 claims, 3 visits · 2 min ago"));
  it("marks stale output", () => expect(aiFooter({ state: "stale", generatedAt: "2026-09-21T10:00:00Z", now })).toBe("Gemini · last generated 3 days ago"));
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/ui/signature`
Expected: FAIL, "aiFooter is not exported" (or similar) for the new cases.

- [ ] **Step 3: Append to `app/src/ui/signature/geometry.ts`**

```ts
import { hashString, mulberry32 } from "@/lib/rng";
import { relativeTime } from "@/lib/format";

export type CheckState = "pass" | "warn" | "fail";

export function confidenceTone(c: number): "proof" | "attention" | "critical" {
  return c >= 0.9 ? "proof" : c >= 0.7 ? "attention" : "critical";
}

export interface ShelfOptions {
  display: boolean;
  priceTag: "promo" | "old" | "none";
  brandHue: number;
}
export interface ShelfScene {
  products: Array<{ x: number; y: number; w: number; h: number; hue: number; light: number }>;
  banner: boolean;
  priceTag: ShelfOptions["priceTag"];
}

/** A deterministic, clearly illustrative gondola end (viewBox 200×150). Real photos arrive with the camera flow. */
export function shelfScene(seed: string, opts: ShelfOptions): ShelfScene {
  const rnd = mulberry32(hashString(seed));
  const products: ShelfScene["products"] = [];
  for (const shelfY of [62, 100, 138]) {
    let x = 22;
    for (;;) {
      const w = 11 + Math.floor(rnd() * 9);
      const h = 20 + Math.floor(rnd() * 10);
      if (x + w > 178) break;
      products.push({ x, y: shelfY - h, w, h, hue: rnd() < 0.72 ? opts.brandHue : Math.floor(rnd() * 360), light: 0.55 + rnd() * 0.2 });
      x += w + 2;
    }
  }
  return { products, banner: opts.display, priceTag: opts.priceTag };
}

export type AiState = "ready" | "preview" | "stale" | "unavailable";

export function aiFooter(p: { state: AiState; model?: string; basis?: string; generatedAt?: string; now: number }): string {
  if (p.state === "preview") return "AI preview · connects in Phase 7";
  if (p.state === "unavailable") return "AI unavailable · showing computed facts only";
  const parts = [p.model ?? "Gemini"];
  if (p.basis !== undefined) parts.push(`basis: ${p.basis}`);
  if (p.generatedAt !== undefined) parts.push(p.state === "stale" ? `last generated ${relativeTime(p.generatedAt, p.now)}` : relativeTime(p.generatedAt, p.now));
  return parts.join(" · ");
}
```
Move the two new `import` lines to the top of the file, below the header comment (imports must precede other statements).

- [ ] **Step 4: Run to see it pass**

Run: `npx vitest run src/ui/signature`
Expected: 22 passed.

- [ ] **Step 5: Implement the components**

`app/src/ui/signature/Chips.tsx`:
```tsx
import { Bot, Sigma } from "lucide-react";
import { StatusChip } from "@/ui/StatusChip";

/** Deterministic output: neutral, never AI teal (AI-CATALOGUE §0). */
export function RulesChip({ label = "Rules" }: { label?: string }) {
  return (
    <StatusChip tone="neutral" icon={<Sigma aria-hidden />}>
      {label}
    </StatusChip>
  );
}

/** An agent actor. Agents that are pure rules must not wear AI colour. */
export function AgentChip({ name, kind }: { name: string; kind: "rules" | "ai+rules" }) {
  return (
    <StatusChip tone="neutral" icon={<Bot aria-hidden />}>
      {name}
      <span className="font-normal text-muted">· {kind === "rules" ? "Rules" : "AI + rules"}</span>
    </StatusChip>
  );
}
```

`app/src/ui/signature/AiCard.tsx`:
```tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { aiFooter, type AiState } from "./geometry";

export interface AiCardProps {
  title: string;
  tag?: "AI" | "AI + rules";
  state: AiState;
  children?: ReactNode;
  basis?: string;
  model?: string;
  generatedAt?: string;
  rulesVerdict?: ReactNode;
  sources?: ReactNode;
  now?: number;
  className?: string;
}

/** AI output only (teal is reserved for it). Full hairline border, no side stripe. */
export function AiCard({ title, tag = "AI", state, children, basis, model, generatedAt, rulesVerdict, sources, now, className }: AiCardProps) {
  const showBody = state === "ready" || state === "stale";
  return (
    <section className={cn("rounded-panel border border-ai-border bg-ai-soft p-3 text-sm", className)} aria-label={`${tag}: ${title}`}>
      <header className="mb-1.5 flex flex-wrap items-center gap-2">
        <span className="rounded-[4px] bg-ai px-1.5 py-px text-xs font-semibold text-on-ai">{tag}</span>
        <span className="font-medium text-ai">{title}</span>
        {rulesVerdict !== undefined && <span className="ml-auto">{rulesVerdict}</span>}
      </header>
      {showBody && children !== undefined && <div className="leading-relaxed text-ink">{children}</div>}
      {state === "preview" && <p className="leading-relaxed text-ink">This is where the model&apos;s explanation appears once AI is connected. Nothing shown here is AI output yet.</p>}
      {state === "unavailable" && <p className="leading-relaxed text-ink">The model can&apos;t be reached. The computed facts on this screen are unaffected.</p>}
      <footer className="mt-2 flex flex-wrap items-center gap-x-3 text-xs text-muted">
        <span>{aiFooter({ state, model, basis, generatedAt, now: now ?? Date.now() })}</span>
        {sources !== undefined && showBody && (
          <details className="group">
            <summary className="cursor-pointer text-ai hover:underline">Sources</summary>
            <div className="mt-1 text-ink">{sources}</div>
          </details>
        )}
      </footer>
    </section>
  );
}
```

`app/src/ui/signature/MatchRow.tsx`:
```tsx
import { useState, type ReactNode } from "react";
import { Ban, Check, ChevronDown, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatAed, formatPct } from "@/lib/format";
import { confidenceTone, type CheckState } from "./geometry";

const ICON: Record<CheckState, typeof Check> = { pass: Check, warn: TriangleAlert, fail: Ban };
const COLOR: Record<CheckState, string> = { pass: "text-proof", warn: "text-attention-ink", fail: "text-critical-ink" };
const BAR: Record<"proof" | "attention" | "critical", string> = { proof: "bg-proof", attention: "bg-attention", critical: "bg-critical" };
const CHECK_LABEL = { plan: "Plan", evidence: "Evidence", erp: "ERP invoice" } as const;

export interface MatchRowProps {
  reference: string;
  description: string;
  amount: number;
  checks: { plan: CheckState; evidence: CheckState; erp: CheckState };
  /** Computed by code (AI-CATALOGUE F8), never by the model. */
  confidence: number;
  decision?: ReactNode;
  explanation?: ReactNode;
  defaultOpen?: boolean;
}

export function MatchRow({ reference, description, amount, checks, confidence, decision, explanation, defaultOpen = false }: MatchRowProps) {
  const [open, setOpen] = useState(defaultOpen);
  const tone = confidenceTone(confidence);
  return (
    <div className="border-b border-border last:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="grid w-full grid-cols-[6.5rem_minmax(0,1fr)_auto_7rem_7rem_1.25rem] items-center gap-3 py-2.5 text-left hover:bg-surface">
        <span className="font-mono text-xs text-muted">{reference}</span>
        <span className="truncate">{description}</span>
        <span className="flex items-center gap-1.5">
          {(Object.keys(CHECK_LABEL) as Array<keyof typeof CHECK_LABEL>).map((k) => {
            const Icon = ICON[checks[k]];
            return (
              <span key={k} title={`${CHECK_LABEL[k]}: ${checks[k]}`} className={cn("inline-flex", COLOR[checks[k]])}>
                <Icon className="size-3.5" aria-hidden />
                <span className="sr-only">
                  {CHECK_LABEL[k]}: {checks[k]}
                </span>
              </span>
            );
          })}
        </span>
        <span className="flex items-center gap-2">
          <span className="w-9 text-right text-sm tabular-nums">{formatPct(confidence)}</span>
          <span className="h-1 flex-1 rounded-full bg-surface" aria-hidden>
            <span className={cn("block h-1 rounded-full", BAR[tone])} style={{ width: `${Math.round(confidence * 100)}%` }} />
          </span>
        </span>
        <span className="text-right tabular-nums">{formatAed(amount)}</span>
        <ChevronDown className={cn("size-4 text-muted transition-transform duration-150", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-2 pb-3 pl-[7.25rem] pr-8">
          {decision}
          {explanation}
        </div>
      )}
    </div>
  );
}
```

`app/src/ui/signature/ShelfIllustration.tsx`:
```tsx
import { shelfScene, type ShelfOptions } from "./geometry";

/** Clearly illustrative shelf "photo" for seeded evidence (no real imagery, no brands). */
export function ShelfIllustration({ seed, display, priceTag, brandHue }: { seed: string } & ShelfOptions) {
  const s = shelfScene(seed, { display, priceTag, brandHue });
  return (
    <svg viewBox="0 0 200 150" className="h-full w-full" role="img" aria-label="Illustrative shelf photo">
      <rect x="0" y="0" width="200" height="150" fill="oklch(0.93 0.01 80)" />
      <rect x="14" y="10" width="172" height="136" rx="3" fill="oklch(0.97 0.004 262)" stroke="oklch(0.8 0.01 262)" />
      {s.banner && (
        <g>
          <rect x="14" y="10" width="172" height="20" rx="3" fill="oklch(0.47 0.19 348)" />
          <text x="100" y="24" textAnchor="middle" fontSize="10" fontWeight="600" fill="oklch(1 0 0)">
            PROMOTION
          </text>
        </g>
      )}
      {[62, 100, 138].map((y) => (
        <rect key={y} x="16" y={y} width="168" height="4" fill="oklch(0.7 0.01 262)" />
      ))}
      {s.products.map((p, i) => (
        <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx="1.5" fill={`oklch(${p.light.toFixed(2)} 0.12 ${p.hue})`} />
      ))}
      {s.priceTag !== "none" && (
        <g>
          <rect x="120" y="66" width="30" height="14" rx="2" fill={s.priceTag === "promo" ? "oklch(0.74 0.15 75)" : "oklch(1 0 0)"} stroke="oklch(0.6 0.01 262)" />
          <text x="135" y="76" textAnchor="middle" fontSize="8" fontWeight="600" fill="oklch(0.22 0.018 262)">
            {s.priceTag === "promo" ? "−15%" : "7.95"}
          </text>
        </g>
      )}
      <text x="8" y="146" fontSize="7" fill="oklch(0.45 0.01 262)">
        Illustrative
      </text>
    </svg>
  );
}
```

`app/src/ui/signature/EvidenceTile.tsx`:
```tsx
import type { ReactNode } from "react";
import { Ban, Check, MapPin, MapPinOff, TriangleAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import type { CheckState } from "./geometry";

const TONE: Record<CheckState, Tone> = { pass: "proof", warn: "attention", fail: "critical" };
const ICON: Record<CheckState, typeof Check> = { pass: Check, warn: TriangleAlert, fail: Ban };

export interface EvidenceTileProps {
  storeName: string;
  capturedAt: string;
  geofence: "inside" | "outside" | "unknown";
  verdicts: Array<{ label: string; state: CheckState }>;
  photo: ReactNode;
  source: "ai" | "rules" | "pending";
  overriddenBy?: string;
}

export function EvidenceTile({ storeName, capturedAt, geofence, verdicts, photo, source, overriddenBy }: EvidenceTileProps) {
  return (
    <figure className="overflow-hidden rounded-panel border border-border bg-bg">
      <div className="aspect-[4/3] bg-surface">{photo}</div>
      <figcaption className="space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-medium">{storeName}</span>
          <span className="shrink-0 text-xs text-muted">{formatDateTime(capturedAt)}</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {verdicts.map((v) => {
            const Icon = ICON[v.state];
            return (
              <StatusChip key={v.label} tone={TONE[v.state]} icon={<Icon aria-hidden />}>
                {v.label}
              </StatusChip>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {geofence === "inside" && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" aria-hidden /> At the store
            </span>
          )}
          {geofence === "outside" && (
            <span className="inline-flex items-center gap-1 text-critical-ink">
              <MapPinOff className="size-3" aria-hidden /> Taken away from the store
            </span>
          )}
          {geofence === "unknown" && (
            <span className="inline-flex items-center gap-1">
              <MapPinOff className="size-3" aria-hidden /> No location
            </span>
          )}
          <span aria-hidden>·</span>
          {source === "ai" && <StatusChip tone="ai">AI photo check</StatusChip>}
          {source === "rules" && <span>Checked by rules</span>}
          {source === "pending" && <span>Awaiting photo check</span>}
          {overriddenBy !== undefined && <span>Overridden by {overriddenBy}</span>}
        </div>
      </figcaption>
    </figure>
  );
}
```

- [ ] **Step 6: Verify and commit**

Run: `npx vitest run && npm run typecheck`
Expected: all pass.

```bash
git add app/src/ui/signature
git commit -m "feat(ui): match row, evidence tile, shelf illustration, AI card and actor chips

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Roles, navigation and session

**Files:**
- Create: `app/src/app/roles.ts`, `app/src/app/roles.test.ts`, `app/src/app/session.logic.ts`, `app/src/app/session.logic.test.ts`, `app/src/app/session.tsx`, `app/src/app/pages.ts`

**Interfaces:**
- Consumes: `readStored`, `writeStored`, lucide icons.
- Produces:
  - `type RoleKey = "executive"|"claims"|"trade"|"finance"|"approver"|"field"|"principal"|"retail"|"admin"`; `type Archetype`, `type Tier = "story"|"depth"|"extra"`; `interface NavPage {slug,label,icon,archetype,tier}`; `interface RoleMeta {key,label,person,title,org,side,device,landing,nav}`
  - `ROLES`, `ROLE_ORDER`, `isRoleKey(v)`, `pagePath(role, slug)`, `findPage(role, slug)`, `TIER_LABEL`
  - `initialRole(search, stored): RoleKey`, `presenterMode(inIframe, search): boolean`
  - `<SessionProvider>`, `useSession() → { role, setRole, presenter }`
  - `PAGES: Record<string, LazyExoticComponent<ComponentType>>`, keyed `"role/slug"` (empty in this plan)

- [ ] **Step 1: Write the failing tests**

`app/src/app/roles.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { findPage, isRoleKey, pagePath, ROLE_ORDER, ROLES } from "./roles";

describe("roles", () => {
  it("covers the 8 agreed roles plus Admin (DECISIONS D6)", () => {
    expect(ROLE_ORDER).toEqual(["executive", "claims", "trade", "finance", "approver", "field", "principal", "retail", "admin"]);
  });
  it("lands every role on one of its own nav pages", () => {
    for (const k of ROLE_ORDER) expect(findPage(k, ROLES[k].landing)).toBeDefined();
  });
  it("keeps slugs unique within a role", () => {
    for (const k of ROLE_ORDER) {
      const slugs = ROLES[k].nav.map((p) => p.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });
  it("gives the field merchandiser a phone shell with at most five tabs", () => {
    expect(ROLES.field.device).toBe("phone");
    expect(ROLES.field.nav.length).toBeLessThanOrEqual(5);
  });
  it("marks the principal and retail partner as external", () => {
    expect(ROLES.principal.side).toBe("external");
    expect(ROLES.retail.side).toBe("external");
  });
  it("builds paths and validates keys", () => {
    expect(pagePath("claims", "desk")).toBe("/claims/desk");
    expect(isRoleKey("trade")).toBe(true);
    expect(isRoleKey("hacker")).toBe(false);
  });
});
```

`app/src/app/session.logic.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { initialRole, presenterMode } from "./session.logic";

describe("initialRole", () => {
  it("prefers ?as= from the URL", () => expect(initialRole("?as=claims", "trade")).toBe("claims"));
  it("falls back to the stored role", () => expect(initialRole("", "trade")).toBe("trade"));
  it("ignores unknown values", () => expect(initialRole("?as=nobody", "nope")).toBe("executive"));
});

describe("presenterMode", () => {
  it("is on outside Kissflow (standalone dev)", () => expect(presenterMode(false, "")).toBe(true));
  it("is off inside an iframe by default (real users never see the switcher)", () => expect(presenterMode(true, "")).toBe(false));
  it("can be forced on with ?dev=1 and off with ?dev=0", () => {
    expect(presenterMode(true, "?dev=1")).toBe(true);
    expect(presenterMode(false, "?dev=0")).toBe(false);
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/app`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `app/src/app/roles.ts`**

```ts
// The 9 personas and their navigation, straight from product/EXPERIENCE.md §4.
import type { LucideIcon } from "lucide-react";
import {
  Bot, Building2, Camera, CalendarRange, ChartColumn, ChartNoAxesCombined, CircleDollarSign, CircleUser, ClipboardCheck, Database,
  FileText, Gavel, HandCoins, History, Inbox, Kanban, Landmark, Layers, LayoutDashboard, ListChecks, Package, Plug, Plus, Receipt,
  Route, Scale, Settings, SlidersHorizontal, Stamp, Store, Tags, TriangleAlert, Wallet
} from "lucide-react";

export type RoleKey = "executive" | "claims" | "trade" | "finance" | "approver" | "field" | "principal" | "retail" | "admin";
export type Archetype = "command" | "queue" | "intake" | "analytics" | "operations" | "board" | "directory" | "master-detail" | "calendar" | "record";
export type Tier = "story" | "depth" | "extra";

export interface NavPage {
  slug: string;
  label: string;
  icon: LucideIcon;
  archetype: Archetype;
  tier: Tier;
}

export interface RoleMeta {
  key: RoleKey;
  label: string;
  person: string;
  title: string;
  org: string;
  side: "internal" | "external" | "setup";
  device: "desktop" | "phone";
  landing: string;
  nav: NavPage[];
}

const p = (slug: string, label: string, icon: LucideIcon, archetype: Archetype, tier: Tier): NavPage => ({ slug, label, icon, archetype, tier });
const DISTRIBUTOR = "Crescent Bay Distribution";

export const ROLES: Record<RoleKey, RoleMeta> = {
  executive: {
    key: "executive", label: "Executive", person: "Hessa Al Suwaidi", title: "Chief Financial Officer", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "cockpit",
    nav: [
      p("cockpit", "Cockpit", LayoutDashboard, "command", "story"),
      p("money-trail", "Money trail", Scale, "analytics", "depth"),
      p("performance", "Performance", ChartColumn, "analytics", "depth"),
      p("promotions", "Promotions", CalendarRange, "calendar", "extra"),
      p("agents", "Agents", Bot, "operations", "depth")
    ]
  },
  claims: {
    key: "claims", label: "Claims Analyst", person: "Mariam Saleh", title: "Trade Finance Analyst", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "desk",
    nav: [
      p("desk", "Desk", ListChecks, "queue", "story"),
      p("inbox", "Inbox", Inbox, "queue", "story"),
      p("disputes", "Disputes", Gavel, "board", "story"),
      p("claim-packs", "Claim packs", Package, "queue", "depth"),
      p("settlements", "Settlements", Receipt, "directory", "depth")
    ]
  },
  trade: {
    key: "trade", label: "Trade Marketing", person: "Rania Aziz", title: "Trade Marketing Manager", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "workspace",
    nav: [
      p("workspace", "Workspace", LayoutDashboard, "operations", "story"),
      p("calendar", "Calendar", CalendarRange, "calendar", "story"),
      p("promotions", "Promotions", Kanban, "board", "depth"),
      p("new", "New promotion", Plus, "intake", "story"),
      p("execution", "Execution", Store, "operations", "story"),
      p("reviews", "Reviews", ChartNoAxesCombined, "analytics", "story"),
      p("accounts", "Accounts", Building2, "directory", "extra"),
      p("mechanics", "Mechanics", Tags, "directory", "extra")
    ]
  },
  finance: {
    key: "finance", label: "Commercial Finance", person: "Arjun Menon", title: "Commercial Finance Controller", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "funds",
    nav: [
      p("funds", "Funds control", Wallet, "command", "story"),
      p("approvals", "Approvals", ClipboardCheck, "queue", "story"),
      p("envelopes", "Envelopes", Landmark, "directory", "depth"),
      p("budgets", "Budgets", CircleDollarSign, "analytics", "extra")
    ]
  },
  approver: {
    key: "approver", label: "Approver", person: "Tariq Al Mansoori", title: "General Manager", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "decisions",
    nav: [
      p("decisions", "Decisions", Stamp, "queue", "story"),
      p("history", "History", History, "directory", "depth"),
      p("portfolio", "Portfolio", CalendarRange, "calendar", "extra")
    ]
  },
  field: {
    key: "field", label: "Field Merchandiser", person: "Joel Fernandes", title: "Field Merchandiser", org: DISTRIBUTOR, side: "internal", device: "phone", landing: "today",
    nav: [
      p("today", "Today", Route, "operations", "story"),
      p("stores", "Stores", Store, "directory", "depth"),
      p("capture", "Capture", Camera, "intake", "story"),
      p("issues", "Issues", TriangleAlert, "queue", "depth"),
      p("me", "Me", CircleUser, "record", "extra")
    ]
  },
  principal: {
    key: "principal", label: "Principal", person: "Daniel Brooks", title: "Regional Trade Lead", org: "Halden Beverages", side: "external", device: "desktop", landing: "overview",
    nav: [
      p("overview", "Overview", HandCoins, "command", "story"),
      p("claim-packs", "Claim packs", Package, "queue", "story"),
      p("envelope-requests", "Envelope requests", Landmark, "queue", "depth"),
      p("promotions", "Promotions", CalendarRange, "calendar", "depth"),
      p("statements", "Statements", FileText, "directory", "depth")
    ]
  },
  retail: {
    key: "retail", label: "Retail Partner", person: "Faisal Qureshi", title: "Claims Desk Lead", org: "Palmgate Hypermarkets", side: "external", device: "desktop", landing: "desk",
    nav: [
      p("desk", "Desk", Inbox, "queue", "story"),
      p("disputes", "Disputes", Gavel, "master-detail", "story"),
      p("terms", "Terms", FileText, "queue", "depth"),
      p("readiness", "Readiness", ClipboardCheck, "queue", "depth"),
      p("claims", "Claims", Receipt, "queue", "depth"),
      p("credit-notes", "Credit notes", CircleDollarSign, "directory", "extra")
    ]
  },
  admin: {
    key: "admin", label: "Admin", person: "Leena Varghese", title: "Platform Admin", org: DISTRIBUTOR, side: "setup", device: "desktop", landing: "agents",
    nav: [
      p("agents", "Agent console", Bot, "operations", "story"),
      p("authority", "Authority matrix", Scale, "directory", "depth"),
      p("masters", "Masters", Database, "directory", "depth"),
      p("policies", "Policies", SlidersHorizontal, "record", "depth"),
      p("ai", "AI settings", Settings, "record", "depth"),
      p("integrations", "Integrations", Plug, "operations", "depth"),
      p("data", "Data", Layers, "directory", "extra")
    ]
  }
};

export const ROLE_ORDER: RoleKey[] = ["executive", "claims", "trade", "finance", "approver", "field", "principal", "retail", "admin"];
export const TIER_LABEL: Record<Tier, string> = { story: "storyline screen", depth: "depth screen", extra: "extra screen" };

export function isRoleKey(v: unknown): v is RoleKey {
  return typeof v === "string" && (ROLE_ORDER as string[]).includes(v);
}

export function pagePath(role: RoleKey, slug: string): string {
  return `/${role}/${slug}`;
}

export function findPage(role: RoleKey, slug: string): NavPage | undefined {
  return ROLES[role].nav.find((pg) => pg.slug === slug);
}
```

- [ ] **Step 4: Implement `app/src/app/session.logic.ts`**

```ts
import { isRoleKey, type RoleKey } from "./roles";

/** ?as=<role> wins (deep links, tests), then the stored role, then the Executive cockpit. */
export function initialRole(search: string, stored: string | null): RoleKey {
  const fromUrl = new URLSearchParams(search).get("as");
  if (isRoleKey(fromUrl)) return fromUrl;
  if (isRoleKey(stored)) return stored;
  return "executive";
}

/**
 * Presenter mode shows the role switcher, guided demo and gallery. Standalone dev: on. Inside the Kissflow
 * iframe: off, until Phase 6 adds the kf.app.getRoles() dev-runtime probe (master.md §6.7). ?dev=1/0 overrides.
 */
export function presenterMode(inIframe: boolean, search: string): boolean {
  const dev = new URLSearchParams(search).get("dev");
  if (dev === "1") return true;
  if (dev === "0") return false;
  return !inIframe;
}
```

- [ ] **Step 5: Implement `app/src/app/session.tsx` and `app/src/app/pages.ts`**

`app/src/app/session.tsx`:
```tsx
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { readStored, writeStored } from "@/lib/storage";
import type { RoleKey } from "./roles";
import { initialRole, presenterMode } from "./session.logic";

const ROLE_KEY = "pg.role";

interface Session {
  role: RoleKey;
  setRole: (r: RoleKey) => void;
  presenter: boolean;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<RoleKey>(() => initialRole(window.location.search, readStored(ROLE_KEY)));
  const presenter = useMemo(() => presenterMode(window.self !== window.top, window.location.search), []);
  const setRole = useCallback((r: RoleKey) => {
    setRoleState(r);
    writeStored(ROLE_KEY, r);
  }, []);
  const value = useMemo(() => ({ role, setRole, presenter }), [role, setRole, presenter]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (s === null) throw new Error("useSession must be used inside <SessionProvider>");
  return s;
}
```

`app/src/app/pages.ts`:
```ts
import type { ComponentType, LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". Plans 2D–2G add entries, e.g.
 *   "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit"))
 * A missing entry renders the honest placeholder inside the real shell.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {};
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `npx vitest run src/app && npm run typecheck`
Expected: roles 6 and session logic 6 pass; typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add app/src/app
git commit -m "feat(app): nine personas with their navigation, session and presenter mode

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Shell B, phone shell, command palette, Ask panel, agents indicator, routes

**Files:**
- Create: `app/src/ui/KissflowLogo.tsx` (copied), `app/src/shell/palette.ts`, `app/src/shell/palette.test.ts`, `app/src/shell/CommandPalette.tsx`, `app/src/shell/PresenterMenu.tsx`, `app/src/shell/Rail.tsx`, `app/src/shell/TopBar.tsx`, `app/src/shell/AgentsIndicator.tsx`, `app/src/shell/AskPanel.tsx`, `app/src/shell/Shell.tsx`, `app/src/shell/PhoneShell.tsx`, `app/src/shell/PagePlaceholder.tsx`, `app/src/shell/NotFound.tsx`
- Modify: `app/src/app/App.tsx` (replace)

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `interface PaletteItem { id; label; hint?; group: "Pages"|"Roles"|"Developer"; run: () => void }`; `filterItems(items, query): PaletteItem[]`
  - `<Shell role page>{children}</Shell>`, `<PhoneShell role page>{children}</PhoneShell>`
  - Routes: `/` → role landing, `/:role/:page`, `/dev/gallery` (Task 8), `*` → NotFound

- [ ] **Step 1: Copy the Kissflow logo component from CAFM**

Run from `app/`:
```bash
cp "../../CAFM/app/src/ui/KissflowLogo.tsx" src/ui/KissflowLogo.tsx
sed -i '' 's#from "./cn"#from "@/lib/cn"#' src/ui/KissflowLogo.tsx
grep -c "export function KissflowLogo" src/ui/KissflowLogo.tsx
```
Expected: prints `1`. The file keeps the petals in their brand colours and draws the wordmark in `currentColor`, which is white on the graphite rail (master.md §7.3).

- [ ] **Step 2: Write the failing palette test `app/src/shell/palette.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { filterItems, type PaletteItem } from "./palette";

const noop = () => undefined;
const items: PaletteItem[] = [
  { id: "a", label: "Cockpit", group: "Pages", run: noop },
  { id: "b", label: "Money trail", hint: "retailer vs principal", group: "Pages", run: noop },
  { id: "c", label: "Claims Analyst", hint: "Mariam Saleh", group: "Roles", run: noop }
];

describe("filterItems", () => {
  it("returns everything for an empty query", () => expect(filterItems(items, "  ")).toHaveLength(3));
  it("matches labels case-insensitively", () => expect(filterItems(items, "cock").map((i) => i.id)).toEqual(["a"]));
  it("matches hints", () => expect(filterItems(items, "mariam").map((i) => i.id)).toEqual(["c"]));
  it("requires every word to match", () => expect(filterItems(items, "money principal").map((i) => i.id)).toEqual(["b"]));
});
```

- [ ] **Step 3: Run to see it fail, then implement `app/src/shell/palette.ts`**

Run: `npx vitest run src/shell` → FAIL (module not found).

```ts
export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  group: "Pages" | "Roles" | "Developer";
  run: () => void;
}

export function filterItems(items: PaletteItem[], query: string): PaletteItem[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return items;
  return items.filter((i) => {
    const hay = `${i.label} ${i.hint ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
```

Run: `npx vitest run src/shell` → 4 passed.

- [ ] **Step 4: Implement `app/src/shell/CommandPalette.tsx`**

```tsx
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { filterItems, type PaletteItem } from "./palette";

export function CommandPalette({ open, onOpenChange, items }: { open: boolean; onOpenChange: (v: boolean) => void; items: PaletteItem[] }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const results = useMemo(() => filterItems(items, query), [items, query]);
  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);
  const run = (item: PaletteItem | undefined) => {
    if (item === undefined) return;
    onOpenChange(false);
    item.run();
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
        <Dialog.Content className="fixed left-1/2 top-[14vh] z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-panel border border-border bg-bg shadow-popover" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 text-muted" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, results.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  run(results[active]);
                }
              }}
              placeholder="Go to a page or switch role"
              aria-label="Search pages and roles"
              aria-controls="palette-results"
              aria-activedescendant={results[active] !== undefined ? `palette-${results[active].id}` : undefined}
              className="h-11 flex-1 bg-transparent text-md outline-none placeholder:text-muted"
            />
          </div>
          <ul id="palette-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
            {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No page or role matches that search.</li>}
            {results.map((item, i) => (
              <li
                key={item.id}
                id={`palette-${item.id}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(item)}
                className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-control px-3 py-2 text-sm", i === active && "bg-surface")}
              >
                <span>{item.label}</span>
                <span className="text-xs text-muted">{item.hint ?? item.group}</span>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
```

- [ ] **Step 5: Implement `app/src/shell/PresenterMenu.tsx`**

```tsx
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useNavigate } from "react-router-dom";
import { ChevronDown, LayoutDashboard } from "lucide-react";
import { pagePath, ROLE_ORDER, ROLES, type RoleKey } from "@/app/roles";
import { cn } from "@/lib/cn";

/** Presenter-only role switcher (never shown to real users; master.md §6.7). */
export function PresenterMenu({ role, collapsed = false, tone = "rail" }: { role: RoleKey; collapsed?: boolean; tone?: "rail" | "plain" }) {
  const navigate = useNavigate();
  const meta = ROLES[role];
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Viewing as ${meta.person}, ${meta.label}. Switch role`}
        className={cn(
          "flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm",
          tone === "rail" ? "text-rail-ink hover:bg-rail-active" : "border border-border text-ink hover:bg-surface",
          collapsed && "justify-center"
        )}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-on-primary">
          {meta.person
            .split(" ")
            .map((w) => w[0])
            .slice(0, 2)
            .join("")}
        </span>
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-xs", tone === "rail" ? "text-rail-muted" : "text-muted")}>Viewing as</span>
            <span className="block truncate font-medium">{meta.label}</span>
          </span>
        )}
        {!collapsed && <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" align="start" sideOffset={6} className="z-50 min-w-64 rounded-panel border border-border bg-bg p-1 text-ink shadow-popover">
          <Menu.Label className="px-2 py-1.5 text-xs text-muted">Presenter · switch role</Menu.Label>
          {ROLE_ORDER.map((k) => (
            <Menu.Item key={k} onSelect={() => navigate(pagePath(k, ROLES[k].landing))} className={cn("flex cursor-pointer items-center justify-between gap-4 rounded-control px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-surface", k === role && "font-semibold")}>
              <span>{ROLES[k].label}</span>
              <span className="text-xs text-muted">{ROLES[k].person}</span>
            </Menu.Item>
          ))}
          <Menu.Separator className="my-1 h-px bg-border" />
          <Menu.Item onSelect={() => navigate("/dev/gallery")} className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-surface">
            <LayoutDashboard className="size-4" aria-hidden /> Component gallery
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
```

- [ ] **Step 6: Implement `app/src/shell/Rail.tsx`**

```tsx
import { NavLink } from "react-router-dom";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { pagePath, ROLES, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { KissflowLogo } from "@/ui/KissflowLogo";
import { ThemeToggle } from "@/ui/ThemeToggle";
import { PresenterMenu } from "./PresenterMenu";

export function Rail({ role, collapsed, onToggle }: { role: RoleKey; collapsed: boolean; onToggle: () => void }) {
  const meta = ROLES[role];
  const { presenter } = useSession();
  return (
    <nav aria-label="Main" className={cn("flex h-full shrink-0 flex-col bg-rail text-rail-ink transition-[width] duration-200 ease-out-quart", collapsed ? "w-16" : "w-58")}>
      <div className={cn("flex items-center gap-3 border-b border-rail-active px-4 py-4", collapsed && "justify-center px-0")}>
        <KissflowLogo width={collapsed ? 30 : 40} className="shrink-0 text-rail-ink" />
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold">Promotion Governance</div>
            <div className="truncate text-xs text-rail-muted">Crescent Bay Distribution</div>
          </div>
        )}
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {meta.nav.map((pg) => (
          <li key={pg.slug}>
            <NavLink
              to={pagePath(role, pg.slug)}
              title={collapsed ? pg.label : undefined}
              className={({ isActive }) =>
                cn("flex h-9 items-center gap-3 rounded-control px-3 text-sm text-rail-muted transition-colors duration-150 hover:bg-rail-active hover:text-rail-ink", isActive && "bg-rail-active font-medium text-rail-ink", collapsed && "justify-center px-0")
              }
            >
              {({ isActive }) => (
                <>
                  <pg.icon className={cn("size-4 shrink-0", isActive && "text-rail-accent")} aria-hidden />
                  {collapsed ? <span className="sr-only">{pg.label}</span> : <span className="truncate">{pg.label}</span>}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="space-y-1 border-t border-rail-active p-2">
        {presenter ? (
          <PresenterMenu role={role} collapsed={collapsed} />
        ) : (
          !collapsed && (
            <div className="px-2 py-1.5 text-sm">
              <div className="truncate font-medium">{meta.person}</div>
              <div className="truncate text-xs text-rail-muted">{meta.label}</div>
            </div>
          )
        )}
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <ThemeToggle variant="rail" className={cn(collapsed && "[&_span]:sr-only")} />
          <button type="button" onClick={onToggle} aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} className="ml-auto inline-flex size-8 items-center justify-center rounded-control text-rail-muted hover:bg-rail-active hover:text-rail-ink">
            {collapsed ? <ChevronsRight className="size-4" aria-hidden /> : <ChevronsLeft className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
    </nav>
  );
}
```

- [ ] **Step 7: Implement `app/src/shell/AgentsIndicator.tsx` and `app/src/shell/AskPanel.tsx`**

`app/src/shell/AgentsIndicator.tsx`:
```tsx
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Bot } from "lucide-react";
import { StatusChip } from "@/ui/StatusChip";

/** Honest placeholder: agents run on demo data from plan 2F and live against Kissflow in Phase 8. */
export function AgentsIndicator() {
  return (
    <Menu.Root>
      <Menu.Trigger className="inline-flex h-7 items-center gap-1.5 rounded-control border border-border px-2 text-sm hover:bg-surface" aria-label="Agents: preview">
        <Bot className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">Agents</span>
        <StatusChip tone="neutral" className="hidden sm:inline-flex">Preview</StatusChip>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className="z-50 w-80 rounded-panel border border-border bg-bg p-3 text-sm text-ink shadow-popover">
          <p className="font-medium">Eight agents, not running yet</p>
          <p className="mt-1 text-muted">Their rules run on demo data in plan 2F and against Kissflow in Phase 8. Every action they take will appear here with its reason, confidence and an undo.</p>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
```

`app/src/shell/AskPanel.tsx`:
```tsx
import { X } from "lucide-react";
import { AiCard } from "@/ui/signature/AiCard";

/** Docked copilot panel (never a floating bubble). The copilot connects in Phase 10. */
export function AskPanel({ onClose }: { onClose: () => void }) {
  return (
    <aside aria-label="Ask" className="flex h-full w-[380px] shrink-0 flex-col border-l border-border bg-bg">
      <header className="flex h-12 items-center gap-2 border-b border-border px-4">
        <span className="rounded-[4px] bg-ai px-1.5 py-px text-xs font-semibold text-on-ai">AI</span>
        <h2 className="text-md font-semibold">Ask</h2>
        <button type="button" onClick={onClose} aria-label="Close Ask" className="ml-auto inline-flex size-8 items-center justify-center rounded-control hover:bg-surface">
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        <AiCard title="Copilot" state="preview" />
        <p className="text-sm text-muted">Ask questions like "Which retailer over-claimed most this quarter?" and get an answer with a chart built from your records. Actions such as drafting a dispute always ask you to confirm first.</p>
      </div>
      <div className="border-t border-border p-3">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question
        </label>
        <textarea id="ask-input" disabled rows={2} placeholder="Which retailer over-claimed most this quarter?" className="w-full resize-none rounded-control border border-border bg-surface p-2 text-sm text-muted" />
        <p className="mt-1 text-xs text-muted">The copilot connects in Phase 10.</p>
      </div>
    </aside>
  );
}
```

- [ ] **Step 8: Implement `app/src/shell/TopBar.tsx`**

```tsx
import { Search } from "lucide-react";
import type { NavPage, RoleMeta } from "@/app/roles";
import { cn } from "@/lib/cn";
import { StatusChip } from "@/ui/StatusChip";
import { AgentsIndicator } from "./AgentsIndicator";

export function TopBar({ meta, page, askOpen, onToggleAsk, onOpenSearch }: { meta: RoleMeta; page: NavPage; askOpen: boolean; onToggleAsk: () => void; onOpenSearch: () => void }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-bg px-4">
      <h1 className="min-w-0 truncate text-md font-semibold">{page.label}</h1>
      {meta.side === "external" && <StatusChip tone="neutral" className="hidden md:inline-flex">External · {meta.org}</StatusChip>}
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={onOpenSearch} aria-keyshortcuts="Meta+K Control+K" className="inline-flex h-7 items-center gap-2 rounded-control border border-border px-2 text-sm text-muted hover:bg-surface">
          <Search className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Search</span>
          <span className="sr-only sm:hidden">Search</span>
          <kbd className="hidden rounded-[4px] border border-border px-1 font-mono text-[11px] sm:inline">⌘K</kbd>
        </button>
        <AgentsIndicator />
        <button type="button" onClick={onToggleAsk} aria-pressed={askOpen} className={cn("inline-flex h-7 items-center gap-1.5 rounded-control border border-ai-border px-2.5 text-sm font-medium text-ai hover:bg-ai-soft", askOpen && "bg-ai-soft")}>
          Ask
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 9: Implement `app/src/shell/Shell.tsx`**

```tsx
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { pagePath, ROLE_ORDER, ROLES, type NavPage, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { usePersistentFlag } from "@/lib/storage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { AskPanel } from "./AskPanel";
import { CommandPalette } from "./CommandPalette";
import type { PaletteItem } from "./palette";
import { Rail } from "./Rail";
import { TopBar } from "./TopBar";

export function usePaletteItems(role: RoleKey): PaletteItem[] {
  const navigate = useNavigate();
  const { presenter } = useSession();
  return useMemo(() => {
    const pages: PaletteItem[] = ROLES[role].nav.map((pg) => ({ id: `page-${pg.slug}`, label: pg.label, group: "Pages", run: () => navigate(pagePath(role, pg.slug)) }));
    if (!presenter) return pages;
    const roles: PaletteItem[] = ROLE_ORDER.filter((k) => k !== role).map((k) => ({ id: `role-${k}`, label: `View as ${ROLES[k].label}`, hint: ROLES[k].person, group: "Roles", run: () => navigate(pagePath(k, ROLES[k].landing)) }));
    return [...pages, ...roles, { id: "dev-gallery", label: "Component gallery", group: "Developer", run: () => navigate("/dev/gallery") }];
  }, [role, presenter, navigate]);
}

export function useCommandK(open: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}

export function Shell({ role, page, children }: { role: RoleKey; page: NavPage; children: ReactNode }) {
  const narrow = useMediaQuery("(max-width: 767px)");
  const [collapsedPref, setCollapsedPref] = usePersistentFlag("pg.rail.collapsed", false);
  const [askOpen, setAskOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const items = usePaletteItems(role);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useCommandK(openSearch);
  const collapsed = narrow || collapsedPref;
  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-control focus:bg-bg focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Rail role={role} collapsed={collapsed} onToggle={() => setCollapsedPref(!collapsedPref)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar meta={ROLES[role]} page={page} askOpen={askOpen} onToggleAsk={() => setAskOpen(!askOpen)} onOpenSearch={openSearch} />
        <main id="main" className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
      {askOpen && !narrow && <AskPanel onClose={() => setAskOpen(false)} />}
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} items={items} />
    </div>
  );
}
```

- [ ] **Step 10: Implement `app/src/shell/PhoneShell.tsx`**

```tsx
import { useCallback, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { pagePath, ROLES, type NavPage, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "@/ui/ThemeToggle";
import { CommandPalette } from "./CommandPalette";
import { PresenterMenu } from "./PresenterMenu";
import { useCommandK, usePaletteItems } from "./Shell";

/** Field merchandiser: phone-first. On a desktop screen the phone is framed and a presenter bar sits above it. */
export function PhoneShell({ role, page, children }: { role: RoleKey; page: NavPage; children: ReactNode }) {
  const { presenter } = useSession();
  const [searchOpen, setSearchOpen] = useState(false);
  const items = usePaletteItems(role);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useCommandK(openSearch);
  return (
    <div className="min-h-dvh bg-surface sm:py-6">
      {presenter && (
        <div className="mx-auto mb-4 hidden max-w-[390px] items-center gap-2 sm:flex">
          <div className="flex-1">
            <PresenterMenu role={role} tone="plain" />
          </div>
          <ThemeToggle />
        </div>
      )}
      <div className="mx-auto flex h-dvh w-full max-w-[390px] flex-col overflow-hidden bg-bg sm:h-[844px] sm:rounded-[28px] sm:border sm:border-border">
        <header className="flex h-12 shrink-0 items-center border-b border-border px-4">
          <h1 className="text-md font-semibold">{page.label}</h1>
          <span className="ml-auto text-xs text-muted">{ROLES[role].person}</span>
        </header>
        <main id="main" className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </main>
        <nav aria-label="Main" className="grid shrink-0 grid-cols-5 border-t border-border bg-bg pb-[env(safe-area-inset-bottom)]">
          {ROLES[role].nav.map((pg) => (
            <NavLink key={pg.slug} to={pagePath(role, pg.slug)} className={({ isActive }) => cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-muted", isActive && "font-semibold text-primary")}>
              <pg.icon className="size-5" aria-hidden />
              {pg.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} items={items} />
    </div>
  );
}
```

- [ ] **Step 11: Implement `app/src/shell/PagePlaceholder.tsx` and `app/src/shell/NotFound.tsx`**

`app/src/shell/PagePlaceholder.tsx`:
```tsx
import { ROLES, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import { EmptyState } from "@/ui/EmptyState";

/** Honest scaffold: the shell is real, the screen arrives in a later Phase 2 plan. */
export function PagePlaceholder({ role, page }: { role: RoleKey; page: NavPage }) {
  return (
    <div className="p-6">
      <EmptyState icon={<page.icon />} title={`${page.label} is built in a later Phase 2 plan`} body={`${ROLES[role].label} · ${page.archetype} page · ${TIER_LABEL[page.tier]}. The navigation, design system and shell around it are live.`} />
    </div>
  );
}
```

`app/src/shell/NotFound.tsx`:
```tsx
import { Link } from "react-router-dom";
import { EmptyState } from "@/ui/EmptyState";

export function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <EmptyState title="That page doesn't exist" body="The link may be from an older build." action={<Link to="/" className="text-primary underline">Go to your home screen</Link>} />
    </div>
  );
}
```

- [ ] **Step 12: Replace `app/src/app/App.tsx`**

```tsx
import * as Tooltip from "@radix-ui/react-tooltip";
import { lazy, Suspense, useEffect } from "react";
import { HashRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { PhoneShell } from "@/shell/PhoneShell";
import { NotFound } from "@/shell/NotFound";
import { PagePlaceholder } from "@/shell/PagePlaceholder";
import { Shell } from "@/shell/Shell";
import { PageSkeleton } from "@/ui/Skeleton";
import { PAGES } from "./pages";
import { findPage, isRoleKey, pagePath, ROLES } from "./roles";
import { SessionProvider, useSession } from "./session";

const Gallery = lazy(() => import("@/dev/Gallery"));

function Home() {
  const { role } = useSession();
  return <Navigate to={pagePath(role, ROLES[role].landing)} replace />;
}

function RoleRoute() {
  const params = useParams();
  const { role, setRole } = useSession();
  const roleParam = params.role;
  useEffect(() => {
    if (isRoleKey(roleParam) && roleParam !== role) setRole(roleParam);
  }, [roleParam, role, setRole]);
  if (!isRoleKey(roleParam)) return <NotFound />;
  const page = findPage(roleParam, params.page ?? "");
  if (page === undefined) return <Navigate to={pagePath(roleParam, ROLES[roleParam].landing)} replace />;
  const Screen = PAGES[`${roleParam}/${page.slug}`];
  const body =
    Screen !== undefined ? (
      <Suspense fallback={<PageSkeleton />}>
        <Screen />
      </Suspense>
    ) : (
      <PagePlaceholder role={roleParam} page={page} />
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
            <Route
              path="/dev/gallery"
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <Gallery />
                </Suspense>
              }
            />
            <Route path="/:role/:page" element={<RoleRoute />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </HashRouter>
      </Tooltip.Provider>
    </SessionProvider>
  );
}
```

- [ ] **Step 13: Create a temporary `app/src/dev/Gallery.tsx` so the build resolves (Task 8 replaces it)**

```tsx
export default function Gallery() {
  return <main className="p-6">Gallery arrives in the next task.</main>;
}
```

- [ ] **Step 14: Verify in the browser and commit**

Run: `npx vitest run && npm run typecheck && npm run build`
Expected: all pass.

Then start the dev server (`npm run dev`, or the `pg-web` launch config) and open `http://127.0.0.1:5192/?as=claims#/`. Expected:
- the URL becomes `#/claims/desk`
- a graphite rail with the Kissflow lockup, "Promotion Governance" and five nav items
- the top bar reads "Desk", with Search ⌘K, Agents · Preview and Ask
- Ask opens the docked panel with an "AI preview" card
- ⌘K opens the palette
- "Viewing as" switches roles

Open `?as=field#/`: a framed phone with five bottom tabs.

```bash
git add app/src
git commit -m "feat(shell): graphite-rail shell, phone shell, command palette, Ask panel and routes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Component gallery

**Files:**
- Modify: `app/src/dev/Gallery.tsx` (replace)

**Interfaces:**
- Consumes: every component from Tasks 3–5.
- Produces: route `/#/dev/gallery` with one `<h2>` per section: "Buttons", "Status chips", "Panel and table", "Tabs", "Loading and empty states", "Proof ring", "Envelope bar", "Lifecycle strip", "Instrument rows", "Match rows", "Evidence tiles", "AI cards", "Actor chips". The e2e test relies on these headings.

- [ ] **Step 1: Replace `app/src/dev/Gallery.tsx`**

```tsx
import { Link } from "react-router-dom";
import { Inbox, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Money } from "@/ui/Money";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { ThemeToggle } from "@/ui/ThemeToggle";
import { AiCard } from "@/ui/signature/AiCard";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { EvidenceTile } from "@/ui/signature/EvidenceTile";
import { InstrumentRow } from "@/ui/signature/InstrumentRow";
import { LifecycleStrip } from "@/ui/signature/LifecycleStrip";
import { MatchRow } from "@/ui/signature/MatchRow";
import { ProofRing } from "@/ui/signature/ProofRing";
import { ShelfIllustration } from "@/ui/signature/ShelfIllustration";

const NOW = Date.parse("2026-09-24T10:00:00Z");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const ROWS = [
  { ref: "PRM-2026-0142", name: "Summer Chill", partner: "Palmgate Hypermarkets", spend: 420000, stage: "Claim" },
  { ref: "PRM-2027-0007", name: "Ramadan Hydration 2027", partner: "Palmgate Hypermarkets", spend: 610000, stage: "Build" },
  { ref: "PRM-2026-0131", name: "Back to School Lunchbox", partner: "Dunefresh Supermarkets", spend: 186200, stage: "Review" }
];

export default function Gallery() {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-3 border-b border-border bg-bg px-6">
        <h1 className="text-md font-semibold">Component gallery</h1>
        <span className="text-sm text-muted">Promotion Governance design system</span>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Link to="/" className="text-sm text-primary underline">
            Back to the app
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-10 p-6">
        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Plus />}>New promotion</Button>
            <Button>Send back</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger">Write off</Button>
            <Button variant="primary" loading>Saving</Button>
            <Button disabled>Unavailable</Button>
            <Button size="sm">Small</Button>
          </div>
        </Section>

        <Section title="Status chips">
          <div className="flex flex-wrap gap-2">
            <StatusChip>Draft</StatusChip>
            <StatusChip tone="proof">Settled</StatusChip>
            <StatusChip tone="attention">Pending funds</StatusChip>
            <StatusChip tone="critical">Blocked by evidence gate</StatusChip>
            <StatusChip tone="ai">AI photo check</StatusChip>
            <StatusChip tone="primary">Current stage</StatusChip>
          </div>
        </Section>

        <Section title="Panel and table">
          <Panel title="Promotions" actions={<Button size="sm" variant="primary" icon={<Plus />}>New</Button>} bodyClassName="p-0">
            <DataTable
              caption="Promotions"
              rows={ROWS}
              rowKey={(r) => r.ref}
              onRowClick={() => undefined}
              selectedKey="PRM-2026-0142"
              columns={[
                { key: "ref", header: "Reference", cell: (r) => <span className="font-mono text-xs">{r.ref}</span>, width: "9rem" },
                { key: "name", header: "Promotion", cell: (r) => r.name },
                { key: "partner", header: "Retail partner", cell: (r) => r.partner },
                { key: "stage", header: "Stage", cell: (r) => <StatusChip tone="primary">{r.stage}</StatusChip> },
                { key: "spend", header: "Planned spend", align: "right", cell: (r) => <Money value={r.spend} /> }
              ]}
            />
          </Panel>
        </Section>

        <Section title="Tabs">
          <Tabs defaultValue="plan">
            <TabsList label="Promotion sections">
              <TabsTrigger value="plan">Plan</TabsTrigger>
              <TabsTrigger value="execution">Execution</TabsTrigger>
              <TabsTrigger value="claims">Claims</TabsTrigger>
            </TabsList>
            <TabsContent value="plan">Plan lines appear here.</TabsContent>
            <TabsContent value="execution">Store evidence appears here.</TabsContent>
            <TabsContent value="claims">The two-sided ledger appears here.</TabsContent>
          </Tabs>
        </Section>

        <Section title="Loading and empty states">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-panel border border-border p-4">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
            <EmptyState icon={<Inbox />} title="No exceptions right now" body="The agents cleared 9 lines overnight. New deductions land here as they arrive." />
          </div>
        </Section>

        <Section title="Proof ring">
          <div className="flex items-center gap-6 text-sm">
            <span className="flex items-center gap-2"><ProofRing verified={0} total={14} /> None yet</span>
            <span className="flex items-center gap-2"><ProofRing verified={11} total={14} blocked={3} /> 11 of 14, 3 blocked</span>
            <span className="flex items-center gap-2"><ProofRing verified={14} total={14} /> Complete</span>
            <span className="flex items-center gap-2"><ProofRing verified={9} total={14} size={40} /> Large</span>
          </div>
        </Section>

        <Section title="Envelope bar">
          <div className="grid gap-6 md:grid-cols-3">
            <EnvelopeBar label="Halden FY26 H2" figures={{ cap: 1_800_000, settled: 900_000, claimed: 1_100_000, committed: 1_350_000 }} />
            <EnvelopeBar label="Halden FY27 H1 with this plan" figures={{ cap: 2_400_000, settled: 0, claimed: 0, committed: 1_720_000, preview: 610_000 }} />
            <EnvelopeBar label="Orchardline FY27 H1 overrun" figures={{ cap: 900_000, settled: 0, claimed: 0, committed: 820_000, preview: 150_000 }} />
          </div>
        </Section>

        <Section title="Lifecycle strip">
          <LifecycleStrip current="claim" flags={{ budget: { flag: "ok", note: "Within envelope" }, publish: { flag: "ok", note: "Terms accepted" }, execute: { flag: "warn", note: "Evidence 11 of 14" } }} />
          <div className="w-60">
            <LifecycleStrip current="build" compact />
          </div>
        </Section>

        <Section title="Instrument rows">
          <div className="rounded-panel border border-border px-4">
            <InstrumentRow label="Claim cycle" value="6.2 d" progress={0.62} target={0.5} tone="attention" note="target 5 d" />
            <InstrumentRow label="Spend with evidence" value="94%" progress={0.94} target={1} note="target 100%" />
            <InstrumentRow label="Caught before payment" value="AED 186K" progress={0.7} target={0.6} note="+AED 58.8K today" onClick={() => undefined} />
            <InstrumentRow label="Reviewed before next" value="81%" progress={0.81} target={0.8} note="target 80%" />
          </div>
        </Section>

        <Section title="Match rows">
          <div className="rounded-panel border border-border px-4">
            <MatchRow reference="DN-PG-2291/1" description="Price-off 15%, 1.5L juice range" amount={112400} checks={{ plan: "pass", evidence: "pass", erp: "pass" }} confidence={0.97} decision={<StatusChip tone="proof">Settled by agent</StatusChip>} />
            <MatchRow
              reference="DN-PG-2291/4"
              description="Display support, gondola ends (14 stores)"
              amount={168000}
              checks={{ plan: "pass", evidence: "fail", erp: "pass" }}
              confidence={0.62}
              defaultOpen
              decision={<StatusChip tone="critical">Evidence gate: 3 stores blocked</StatusChip>}
              explanation={
                <AiCard title="Why this line didn't match" tag="AI + rules" state="ready" basis="plan, 14 visits, ERP invoice" generatedAt="2026-09-24T09:58:00Z" now={NOW} rulesVerdict={<RulesChip label="Gate: blocked" />}>
                  Verified photos exist for 11 of the 14 stores. Al Barsha, Mirdif and Silicon Oasis have no visit on record inside the promotion window, so AED 36,000 of this line is held.
                </AiCard>
              }
            />
          </div>
        </Section>

        <Section title="Evidence tiles">
          <div className="grid gap-4 sm:grid-cols-3">
            <EvidenceTile storeName="Palmgate Al Barsha" capturedAt="2026-08-12T08:40:00Z" geofence="inside" source="ai" verdicts={[{ label: "Display", state: "pass" }, { label: "SKUs 4/5", state: "warn" }, { label: "Price tag", state: "fail" }]} photo={<ShelfIllustration seed="barsha" display priceTag="old" brandHue={30} />} />
            <EvidenceTile storeName="Palmgate Mirdif" capturedAt="2026-08-13T11:05:00Z" geofence="inside" source="ai" verdicts={[{ label: "Display", state: "pass" }, { label: "SKUs 5/5", state: "pass" }, { label: "Price tag", state: "pass" }]} photo={<ShelfIllustration seed="mirdif" display priceTag="promo" brandHue={30} />} />
            <EvidenceTile storeName="Palmgate Silicon Oasis" capturedAt="2026-08-14T15:20:00Z" geofence="outside" source="pending" overriddenBy="Mariam Saleh" verdicts={[{ label: "Display", state: "fail" }]} photo={<ShelfIllustration seed="oasis" display={false} priceTag="none" brandHue={30} />} />
          </div>
        </Section>

        <Section title="AI cards">
          <div className="grid gap-4 md:grid-cols-2">
            <AiCard title="Why claim cycle slipped" state="ready" basis="2 claims, 3 visits" generatedAt="2026-09-24T09:58:00Z" now={NOW} sources={<ul className="list-disc pl-4"><li>DN-PG-2291</li><li>Visits V-8812, V-8813</li></ul>}>
              Two Palmgate deductions waited on missing store photos. Both stores are now with the Evidence Chaser.
            </AiCard>
            <AiCard title="Approval brief" tag="AI + rules" state="ready" basis="plan, envelope, forecast" generatedAt="2026-09-24T09:40:00Z" now={NOW} rulesVerdict={<RulesChip label="Rules: approve with note" />}>
              Within the Halden FY27 H1 envelope (97% after this plan). Forecast uplift 18–26%. Palmgate requests have run 18% above approved.
            </AiCard>
            <AiCard title="Scorecard narrative" state="stale" generatedAt="2026-09-21T10:00:00Z" now={NOW}>
              Display support outperformed price-off at hypermarkets.
            </AiCard>
            <AiCard title="Forecast drivers" state="preview" />
            <AiCard title="Dispute letter" state="unavailable" />
          </div>
        </Section>

        <Section title="Actor chips">
          <div className="flex flex-wrap gap-2">
            <RulesChip />
            <AgentChip name="Straight-Through Settler" kind="rules" />
            <AgentChip name="Claim Intake" kind="ai+rules" />
          </div>
        </Section>
      </main>
    </div>
  );
}
```

- [ ] **Step 2: Verify visually in both themes**

Run: `npm run typecheck`, then open `http://127.0.0.1:5192/#/dev/gallery`. Click the theme toggle through Light → Dark → System.
Expected in both themes:
- every section renders with readable text
- the AI cards are teal while Rules chips are neutral
- the envelope bars show neutral, attention (97%) and critical states
- the match row's AI card is expanded
- no side stripes anywhere

- [ ] **Step 3: Commit**

```bash
git add app/src/dev/Gallery.tsx
git commit -m "feat(dev): component gallery covering every primitive and state in both themes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Playwright smoke, gallery and mobile checks

**Files:**
- Create: `app/playwright.config.ts`, `app/e2e/helpers.ts`, `app/e2e/smoke.spec.ts`, `app/e2e/gallery.spec.ts`, `app/e2e/mobile.spec.ts`

**Interfaces:**
- Consumes: routes, `ROLES`/`ROLE_ORDER` from `src/app/roles.ts`, the gallery headings.
- Produces: `npm run e2e`, green on the desktop project.

- [ ] **Step 1: Create `app/playwright.config.ts`**

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:5192", trace: "retain-on-failure" },
  webServer: { command: "npm run dev", url: "http://127.0.0.1:5192", reuseExistingServer: true, timeout: 60_000 },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }]
});
```

- [ ] **Step 2: Create `app/e2e/helpers.ts`**

```ts
import type { Page } from "@playwright/test";

/** Collects console errors and uncaught page errors for the whole test. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/** Elements painting past the right edge, skipping those inside their own scroll container (master.md §7.5). */
export async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad: string[] = [];
    document.querySelectorAll("*").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) return;
      let p: Element | null = el.parentElement;
      let contained = false;
      while (p !== null && p !== document.body) {
        if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) {
          contained = true;
          break;
        }
        p = p.parentElement;
      }
      if (!contained) bad.push(`${el.tagName}.${String((el as HTMLElement).className)} → ${Math.round(r.right)}`);
    });
    return bad;
  });
}
```

- [ ] **Step 3: Create `app/e2e/smoke.spec.ts`**

```ts
import { expect, test } from "@playwright/test";
import { ROLE_ORDER, ROLES } from "../src/app/roles";
import { trackErrors } from "./helpers";

for (const key of ROLE_ORDER) {
  const meta = ROLES[key];
  const landing = meta.nav.find((p) => p.slug === meta.landing);
  test(`${meta.label} lands on ${landing?.label ?? meta.landing}`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`/?as=${key}#/`);
    await expect(page).toHaveURL(new RegExp(`#/${key}/${meta.landing}$`));
    await expect(page.locator("#boot")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: landing?.label ?? "" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("the presenter can switch role from the rail", async ({ page }) => {
  await page.goto("/?as=executive#/");
  await page.getByRole("button", { name: /Viewing as/ }).click();
  await page.getByRole("menuitem", { name: /Claims Analyst/ }).click();
  await expect(page).toHaveURL(/#\/claims\/desk$/);
});

test("⌘K opens the palette and navigates", async ({ page }) => {
  await page.goto("/?as=claims#/");
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search pages and roles" }).or(page.getByLabel("Search pages and roles")).fill("disputes");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/disputes$/);
});

test("Ask opens a docked panel with an honest AI preview", async ({ page }) => {
  await page.goto("/?as=executive#/");
  await page.getByRole("button", { name: "Ask" }).click();
  const panel = page.getByRole("complementary", { name: "Ask" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("AI preview · connects in Phase 7")).toBeVisible();
});
```

- [ ] **Step 4: Create `app/e2e/gallery.spec.ts`**

```ts
import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

const SECTIONS = ["Buttons", "Status chips", "Panel and table", "Tabs", "Loading and empty states", "Proof ring", "Envelope bar", "Lifecycle strip", "Instrument rows", "Match rows", "Evidence tiles", "AI cards", "Actor chips"];

test("the gallery renders every section in light and dark", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/#/dev/gallery");
  for (const s of SECTIONS) await expect(page.getByRole("heading", { level: 2, name: s })).toBeVisible();
  const toggle = page.getByRole("button", { name: /^Theme:/ });
  for (let i = 0; i < 3 && (await page.locator("html").getAttribute("data-theme")) !== "dark"; i++) await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const s of SECTIONS) await expect(page.getByRole("heading", { level: 2, name: s })).toBeVisible();
  expect(errors).toEqual([]);
});
```

- [ ] **Step 5: Create `app/e2e/mobile.spec.ts`**

```ts
import { expect, test } from "@playwright/test";
import { overflowingElements, trackErrors } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

test("the field merchandiser's phone shell fits a 390px screen", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=field#/");
  await expect(page).toHaveURL(/#\/field\/today$/);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(5);
  expect(await overflowingElements(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("desktop roles collapse the rail on a phone and the top bar fits", async ({ page }) => {
  await page.goto("/?as=principal#/");
  await expect(page.getByRole("button", { name: "Expand navigation" })).toBeVisible();
  // The shell clips overflow by design, so the page-level walk alone would pass vacuously (master.md §9.3):
  // assert the top bar itself doesn't overflow its own box.
  const header = page.locator("header").first();
  expect(await header.evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true);
  expect(await overflowingElements(page)).toEqual([]);
});
```

- [ ] **Step 6: Run the suite**

Run from `app/`: `npx playwright test`
Expected: 15 passed (9 role landings, 2 shell interactions, 1 Ask, 1 gallery, 2 mobile). Browsers are already cached in `~/Library/Caches/ms-playwright` (chromium-1243). If Playwright reports a missing browser, run `npx playwright install chromium` once.

If the ⌘K test fails on the `combobox` role, the `.or(getByLabel(...))` fallback covers it. If both fail, check that the input carries `aria-label="Search pages and roles"`.

- [ ] **Step 7: Final verification and commit**

Run from `app/`:
```bash
npx vitest run && npm run typecheck && npx playwright test && npm run zip
```
Expected: unit tests pass, typecheck clean, e2e 15/15, zip under 5 MB.

```bash
git add app/playwright.config.ts app/e2e
git commit -m "test(e2e): role landings, shell interactions, gallery themes and mobile overflow

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Plan self-review (done while writing)

- **Spec coverage for 2A** (roadmap row 2A):
  - scaffold and Kissflow conventions → T1
  - tokens, contrast and themes → T2
  - IBM Plex → T2
  - base primitives → T3
  - 9 signature components (proof ring, envelope bar, lifecycle strip, instrument row, match row, evidence tile, AI card, rules/agent chips; the shelf illustration supports the evidence tile) → T4–T5
  - roles and navigation from EXPERIENCE.md → T6
  - shell B, command palette, Ask panel, agents indicator, phone shell → T7
  - gallery → T8
  - zip → T1/T9
  - Playwright smoke and mobile check → T9
  - Promo calendar and two-sided ledger are data-bound compositions: built in 2D/2E with real data, not here.
- **Placeholders:** no TBD or "similar to". The only intentional placeholders are the product's own honest "later plan" screens, stated as such.
- **Type consistency:**
  - `StageKey`, `StageFlag`, `EnvelopeFigures`, `CheckState` and `AiState` are defined once in `geometry.ts` and imported everywhere.
  - `Tone` is exported from `StatusChip.tsx` and used by `EvidenceTile`.
  - `RoleKey`, `NavPage` and `RoleMeta` come from `roles.ts`.
  - `PaletteItem` comes from `palette.ts`.
  - `usePaletteItems` and `useCommandK` are exported from `Shell.tsx` and reused by `PhoneShell.tsx`.
