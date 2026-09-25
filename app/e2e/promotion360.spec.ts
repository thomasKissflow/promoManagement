import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Promotion 360 shows the lifecycle, the two-sided ledger and every section from records", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/desk/PRM-2026-0142");
  await expect(page.getByRole("heading", { level: 2, name: /Summer Chill · PRM-2026-0142/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Promotion lifecycle" })).toContainText("Claim: current stage");
  await expect(page.getByRole("region", { name: "Retailer side: Palmgate Hypermarkets" })).toContainText("AED 491,000");
  await expect(page.getByRole("region", { name: "Brand owner side: Halden Beverages" })).toBeVisible();
  await page.getByRole("tab", { name: "Plan" }).click();
  await expect(page.getByRole("table", { name: "Plan lines" }).getByRole("row")).toHaveCount(18);
  await page.getByRole("tab", { name: "Execution" }).click();
  await expect(page.getByText("11 of 14 stores verified; 3 visits missed")).toBeVisible();
  await page.getByRole("tab", { name: "Review" }).click();
  await expect(page.getByRole("region", { name: /AI \+ rules: Review verdict · draft/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard: arrow keys move between tabs; a claim opens from the ledger", async ({ page }) => {
  await page.goto("/?as=claims#/claims/desk/PRM-2026-0142");
  await page.getByRole("tab", { name: "Claims" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Plan" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Claims" }).click();
  await page.getByRole("link", { name: "DN-PG-2291" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
});

test("the brand owner sees its own promotions, without the internal approval panels", async ({ page }) => {
  await page.goto("/?as=principal#/principal/promotions/PRM-2026-0142");
  await expect(page.getByRole("tab", { name: "Approvals" })).toHaveCount(0);
  await page.goto("/?as=principal#/principal/promotions/PRM-2026-0133");
  await expect(page.getByText("Promotion PRM-2026-0133 was not found")).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`Promotion 360 fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=executive#/executive/promotions/PRM-2026-0142");
    await expect(page.getByRole("region", { name: "Retailer side: Palmgate Hypermarkets" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
