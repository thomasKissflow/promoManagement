import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("the envelopes page lists every support envelope from the services seam", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/finance/envelopes");
  await expect(page.getByRole("heading", { level: 1, name: "Envelopes" })).toBeVisible();
  await expect(page.locator("main").getByText("Halden FY27 H1").first()).toBeVisible();
  await expect(page.locator("main").getByText("Demo data").first()).toBeVisible();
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

test("/dev/data is hidden from real users", async ({ page }) => {
  await page.goto("/?dev=0#/dev/data");
  await expect(page.getByText("That page doesn't exist")).toBeVisible();
});
