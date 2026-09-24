import { expect, test } from "@playwright/test";
import { mainOverflows, overflowingElements, trackErrors } from "./helpers";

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
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(5);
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
