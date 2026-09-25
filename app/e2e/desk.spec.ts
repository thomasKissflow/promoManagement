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
  for (const label of ["Open claim value", "Average validation cycle", "Straight-through rate", "Open disputed value", "SLAs at risk"]) await expect(page.getByRole("definition").or(page.getByRole("term")).filter({ hasText: label }).first()).toBeVisible();
  await expect(page.getByText(/at the time of the run/).first()).toBeVisible();
  expect(errors).toEqual([]);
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
