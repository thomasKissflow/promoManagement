import { expect, test } from "@playwright/test";
import { ROLES } from "../src/app/roles";
import { atDesignInstant, expectFits, mainOverflows, overflowingElements, trackErrors } from "./helpers";
import { fastForwardDemoClock } from "./story";

test.use({ viewport: { width: 390, height: 844 } });

test("the field merchandiser's phone shell fits a 390px screen", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=field#/");
  await expect(page).toHaveURL(/#\/field\/today$/);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(5);
  expect(await overflowingElements(page)).toEqual([]);
  expect(await mainOverflows(page)).toBe(false);
  expect(errors).toEqual([]);
});

test("desktop roles collapse the rail on a phone and the top bar fits", async ({ page }) => {
  await page.goto("/?as=principal#/");
  await expect(page.getByRole("button", { name: /navigation/ })).toHaveCount(0);
  // Eight principal pages: the rebase added Approvals (Phase 2), Proof acceptance (Phase 3) and the rebate statement (Phase 5).
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(8);
  // The shell clips overflow by design, so the page-level walk alone would pass vacuously (master.md §9.3):
  // assert the top bar itself doesn't overflow its own box.
  const header = page.locator("header").first();
  expect(await header.evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true);
  expect(await overflowingElements(page)).toEqual([]);
  expect(await mainOverflows(page)).toBe(false);
});

test("Ask opens as a modal dialog on a phone and Escape closes it", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=principal#/");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Ask" });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeFocused();
  expect(errors).toEqual([]);
});

test("the overflow helpers catch a too-wide element", async ({ page }) => {
  await page.goto("/?as=field#/");
  await expect(page).toHaveURL(/#\/field\/today$/);
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.style.width = "600px";
    el.style.height = "10px";
    document.querySelector("main")?.appendChild(el);
  });
  expect(await overflowingElements(page)).not.toEqual([]);
  expect(await mainOverflows(page)).toBe(true);
});

// Gate (c): the Field role's phone shell at 390, tab by tab, and with the demo clock label showing.
test("the field phone shell at 390: full-width phone, header, a 5-tab bottom nav that switches every page, no desktop chrome", async ({ page }) => {
  await atDesignInstant(page);
  const errors = trackErrors(page);
  await page.goto("/?as=field#/");
  await expect(page).toHaveURL(/#\/field\/today$/);
  await expect(page.locator("nav.rail")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Viewing as/ })).toBeHidden();
  const header = page.locator("header").first();
  await expect(header.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await expect(header).toContainText("Joel Fernandes");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveCount(5);
  const navBox = await nav.boundingBox();
  const mainBox = await page.locator("main").boundingBox();
  expect(navBox !== null && Math.round(navBox.y + navBox.height) === 844 && Math.round(navBox.width) === 390).toBe(true);
  expect(mainBox !== null && Math.round(mainBox.width) === 390).toBe(true);
  for (const pg of ROLES.field.nav) {
    await nav.getByRole("link", { name: pg.label }).click();
    await expect(page).toHaveURL(new RegExp(`#/field/${pg.slug}$`));
    await expect(header.getByRole("heading", { level: 1, name: pg.label })).toBeVisible();
    await expect(nav.getByRole("link", { name: pg.label })).toHaveClass(/text-primary/);
    expect({ page: pg.slug, ...(await expectFits(page)) }).toEqual({ page: pg.slug, overflowing: [], mainOverflows: false });
  }
  // Fast-forwarded, the phone carries the demo clock label and its way back, and still fits.
  await fastForwardDemoClock(page, 3 * 86_400_000);
  await expect(page.getByRole("status", { name: "Demo clock" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to real time" })).toBeVisible();
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  expect(errors).toEqual([]);
});
