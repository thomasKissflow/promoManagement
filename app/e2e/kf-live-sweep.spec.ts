import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ROLE_ORDER, ROLES } from "../src/app/roles";
import { atDesignInstant, expectFits } from "./helpers";

// The read-only sweep on LIVE Kissflow data (overnight hardening, 26 Sep). Skipped unless KF_LIVE=1, so the normal
// suite never touches Kissflow. It needs a dev server started WITHOUT KF_PROXY_WRITES (the proxy then refuses every
// write), and it adds its own guard on top: any request to /kf-proxy that is not a read is aborted and fails the run.
// It never clicks anything: every screen is reached by changing the URL hash (one hydration per mode).
//
// Each page is walked twice, on demo data and on Kissflow data, at the design instant (world offset 0), and the
// visible text of <main> is saved per page under test-results/kf-live-sweep/<mode>/ so the story numbers can be
// diffed (scripts: `diff -r test-results/kf-live-sweep/demo test-results/kf-live-sweep/kf`).
//
//   KF_LIVE=1 PG_PORT=5194 npx playwright test e2e/kf-live-sweep.spec.ts

test.skip(process.env.KF_LIVE !== "1", "Live Kissflow sweep: runs only with KF_LIVE=1");


/** KF_LIVE_REALTIME=1 walks at the real time instead (what the presenter sees tomorrow), into its own folder. */
const REALTIME = process.env.KF_LIVE_REALTIME === "1";
const OUT = path.resolve(process.cwd(), "test-results", REALTIME ? "kf-live-sweep-realtime" : "kf-live-sweep");

/** The list endpoints that read with a POST (the same allowlist as vite/kf-proxy.ts). */
const READ_POSTS = [/\/form\/2\/[^/]+\/[^/]+\/allitems\/list$/, /\/process\/2\/[^/]+\/[^/]+\/myitems\/[a-z]+$/, /\/case\/2\/[^/]+\/[^/]+\/list$/];

/** Story records opened read-only (the four the brief names first, then the other story records that exist before any write). */
const RECORDS: Array<{ role: string; page: string; id: string; expect: RegExp }> = [
  { role: "claims", page: "inbox", id: "DN-PG-2291", expect: /DN-PG-2291/ },
  { role: "trade", page: "promotions", id: "PRM-2026-0142", expect: /Summer Chill/ },
  { role: "trade", page: "promotions", id: "PRM-2027-0007", expect: /Ramadan Hydration 2027/ },
  { role: "claims", page: "claim-packs", id: "CP-2026-014", expect: /CP-2026-014/ },
  { role: "trade", page: "reviews", id: "PRM-2026-0142", expect: /Summer Chill/ },
  { role: "trade", page: "new", id: "PRM-2027-0007", expect: /Ramadan Hydration 2027/ },
  { role: "finance", page: "approvals", id: "PRM-2027-0007", expect: /Ramadan Hydration 2027/ },
  { role: "approver", page: "decisions", id: "PRM-2027-0007", expect: /Ramadan Hydration 2027/ },
  { role: "claims", page: "disputes", id: "DSP-2026-028", expect: /DSP-2026-028/ },
  { role: "retail", page: "terms", id: "TT-2026-0153", expect: /TT-2026-0153/ },
  { role: "claims", page: "inbox", id: "DF-CLM-0612", expect: /DF-CLM-0612/ },
  { role: "principal", page: "claim-packs", id: "CP-2026-014", expect: /CP-2026-014/ },
  // The builder's steps, read only (step links change the address; nothing is saved or submitted).
  ...["scope", "lines", "forecast", "budget", "review"].map((step) => ({ role: "trade", page: "new", id: `PRM-2027-0007?step=${step}`, expect: /Ramadan Hydration 2027/ }))
];

/** The story numbers the demo guide quotes, per page (the same on demo and Kissflow data, at the design instant). */
const STORY: Record<string, string[]> = {
  "1280/executive/cockpit": ["4.2 days", "96.9%", "AED 19.6K", "AED 58.8K still at risk", "75%", "AED 58,800 at risk", "cleared 9 lines for posting (AED 486K)", "2 sent to the exception queue"],
  "1280/claims/inbox/DN-PG-2291": ["AED 468,200", "Cleared 3 lines for posting · AED 277,400", "AED 36,000", "AED 22,800", "Draft dispute · AED 58,800"],
  "1280/trade/new/PRM-2027-0007?step=budget": ["97%", "AED 40,000"],
  "1280/finance/approvals/PRM-2027-0007": ["51/100", "Medium", "18% above what was approved"],
  "1280/trade/reviews/PRM-2026-0142": ["+33.94%", "7,610.96", "21.35", "15.97", "−72.7%"]
};

interface Finding {
  mode: string;
  where: string;
  problem: string;
}

type Mode = "demo" | "kf";

async function openApp(page: Page, mode: Mode, writes: string[]): Promise<void> {
  await page.route("**/kf-proxy/**", async (route) => {
    const req = route.request();
    const url = req.url().split("?")[0] ?? "";
    const isRead = req.method() === "GET" || (req.method() === "POST" && READ_POSTS.some((r) => r.test(url)));
    if (isRead) return route.continue();
    writes.push(`${req.method()} ${url}`);
    return route.abort();
  });
  if (!REALTIME) await atDesignInstant(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/?data=${mode}&as=executive#/executive/cockpit`);
  if (mode === "kf") {
    // The loading screen must finish: every flow read, none failed, the cockpit mounted.
    await expect(page.getByRole("heading", { level: 1, name: "Cockpit", exact: true })).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText("Kissflow could not be read")).toHaveCount(0);
    await expect(page.getByText("Some Kissflow data did not load")).toHaveCount(0);
  }
}

async function settle(page: Page): Promise<void> {
  await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0, { timeout: 20_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await page.waitForTimeout(150);
}

async function check(page: Page, mode: Mode, where: string, errors: string[], findings: Finding[]): Promise<void> {
  await settle(page);
  const alerts = await page.locator('main [role="alert"]').allInnerTexts();
  for (const a of alerts) findings.push({ mode, where, problem: `error state: ${a.replace(/\s+/g, " ").slice(0, 160)}` });
  const text = await page.locator("main").first().innerText().catch(() => "");
  // innerText breaks a line between elements ("Cleared 3 lines for posting ·" / "AED 277,400"): match on collapsed whitespace.
  const flat = text.replace(/\s+/g, " ");
  for (const n of STORY[where] ?? []) if (!flat.includes(n)) findings.push({ mode, where, problem: `story number missing: ${n}` });
  if (/could not load|couldn't load/i.test(text)) findings.push({ mode, where, problem: "a 'could not load' state" });
  if (/That page doesn't exist/.test(text)) findings.push({ mode, where, problem: "not found" });
  const fit = await expectFits(page);
  if (fit.overflowing.length > 0 || fit.mainOverflows) findings.push({ mode, where, problem: `overflow: ${fit.mainOverflows ? "main scrolls sideways; " : ""}${fit.overflowing.slice(0, 3).join(" | ")}` });
  for (const e of errors.splice(0)) findings.push({ mode, where, problem: `console: ${e.slice(0, 200)}` });
  const empties = await page.locator("main .border-dashed").allInnerTexts();
  const file = path.join(OUT, mode, `${where.replaceAll("/", "__").replace("?", "_")}.txt`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${text}\n\n--- empty states ---\n${empties.map((e) => e.replace(/\s+/g, " ")).join("\n")}\n`);
}

async function go(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => {
    window.location.hash = h;
  }, hash);
}

function walk(mode: Mode) {
  test(`${mode}: every nav page of the 9 roles at 1280, the phone roles at 390, and the story records`, async ({ page }) => {
    test.setTimeout(900_000);
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    const writes: string[] = [];
    const findings: Finding[] = [];
    await openApp(page, mode, writes);
    let pages = 0;

    for (const role of ROLE_ORDER) {
      for (const pg of ROLES[role].nav) {
        await go(page, `/${role}/${pg.slug}`);
        await expect(page.getByRole("heading", { level: 1, name: pg.label, exact: true })).toBeVisible({ timeout: 20_000 });
        await check(page, mode, `1280/${role}/${pg.slug}`, errors, findings);
        pages += 1;
      }
    }
    for (const r of RECORDS) {
      const [id, query] = r.id.split("?");
      await go(page, `/${r.role}/${r.page}/${encodeURIComponent(id ?? "")}${query === undefined ? "" : `?${query}`}`);
      await expect(page.locator("main").first()).toContainText(r.expect, { timeout: 20_000 });
      await check(page, mode, `1280/${r.role}/${r.page}/${r.id}`, errors, findings);
      pages += 1;
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const role of ROLE_ORDER.filter((k) => ROLES[k].device === "phone")) {
      for (const pg of ROLES[role].nav) {
        await go(page, `/${role}/${pg.slug}`);
        await expect(page.getByRole("heading", { level: 1, name: pg.label, exact: true })).toBeVisible({ timeout: 20_000 });
        await check(page, mode, `390/${role}/${pg.slug}`, errors, findings);
        pages += 1;
      }
    }

    mkdirSync(OUT, { recursive: true });
    writeFileSync(path.join(OUT, `${mode}-findings.json`), JSON.stringify({ pages, writes, findings }, null, 2));
    console.log(`${mode}: ${pages} pages checked, ${findings.length} findings, ${writes.length} write attempts`);
    expect(writes, "no write may leave the page").toEqual([]);
    expect(findings).toEqual([]);
  });
}

walk("demo");
walk("kf");
