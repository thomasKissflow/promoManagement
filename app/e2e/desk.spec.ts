// The Claims desk on the new spine (rebase T3.4b): the exception queue, the deductions to work, the activities at finance
// review (each opens on the finance review desk), the claim cycle from line decisions and the Settler's cleared share.
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the Claims desk ranks the exception queue by value at risk with the desk's figures", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/desk");
  await expect(page.getByRole("heading", { level: 2, name: "What's the highest-value exception?" })).toBeVisible();
  await expect(page.getByText("2 lines awaiting a decision · AED 58,800 at risk")).toBeVisible();
  const queue = page.getByRole("grid", { name: "Exception queue, ranked by value at risk" });
  await expect(queue.getByRole("row", { name: /^Open DN-PG-2291-L4, AED 36,000 at risk/ })).toBeVisible();
  await expect(queue.getByRole("row", { name: /^Open DN-PG-2291-L5, AED 22,800 at risk/ })).toBeVisible();
  for (const label of ["Deductions to work", "At finance review", "Average validation cycle", "Cleared for posting", "Open disputed value"]) await expect(page.getByRole("definition").or(page.getByRole("term")).filter({ hasText: label }).first()).toBeVisible();
  const figures = page.getByRole("region", { name: "Desk figures" });
  await expect(figures).toContainText("AED 676,800");
  await expect(figures).toContainText("6 at intake or matching");
  await expect(figures).toContainText("4.2 days");
  await expect(page.getByText(/at the time of the run/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("the activities at finance review open on the finance review desk", async ({ page }) => {
  await page.goto("/?as=claims#/claims/desk");
  const fin = page.getByRole("region", { name: "At finance review", exact: true });
  await expect(fin).toContainText("Souqline Summer Bulk");
  await expect(fin).toContainText("Finance review");
  await fin.getByRole("link", { name: /Souqline Summer Bulk/ }).click();
  await expect(page).toHaveURL(/#\/claims\/finance-review\/PRM-2026-0145$/);
});

test("keyboard: the top exception opens with Enter, and Open exception goes to the same claim", async ({ page }) => {
  await page.goto("/?as=claims#/claims/desk");
  await page.getByRole("row", { name: /^Open DN-PG-2291-L4/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("row", { name: /^Open DN-PG-2291-L5/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  await page.goBack();
  await page.getByRole("link", { name: "Open exception" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
});

for (const width of [1280, 390]) {
  test(`the Claims desk fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/desk");
    await expect(page.getByText("2 lines awaiting a decision · AED 58,800 at risk")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
