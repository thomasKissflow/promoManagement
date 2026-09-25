import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the inbox lists what Claim Intake read, with the reader labelled as AI and simulated inboxes labelled", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox");
  await expect(page.getByRole("heading", { level: 2, name: "Documents read by Claim Intake" })).toBeVisible();
  const grid = page.getByRole("grid", { name: "Documents read by Claim Intake" });
  const dn = grid.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" });
  await expect(dn).toContainText("AED 468,200");
  await expect(dn).toContainText("Read by AI · 94% at intake");
  await expect(dn.getByText("Simulated")).toBeVisible();
  await page.getByRole("button", { name: "All documents" }).click();
  await expect(page.getByRole("button", { name: "All documents" })).toHaveAttribute("aria-pressed", "true");
  await expect(grid.getByRole("row", { name: /^Open DF-CLM-0588/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard: Enter on a document opens its claim record", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox");
  await page.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
});

for (const width of [1280, 390]) {
  test(`the inbox fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox");
    await expect(page.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
