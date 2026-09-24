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

test("Ask opens as an overlay on a phone and Escape closes it", async ({ page }) => {
  await page.goto("/?as=principal#/");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Ask" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("complementary", { name: "Ask" })).toHaveCount(0);
});
