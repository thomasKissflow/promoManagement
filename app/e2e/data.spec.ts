import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("a placeholder landing shows live counts from the services seam", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/finance/envelopes");
  const live = page.getByRole("region", { name: "Live counts" });
  await expect(live).toBeVisible();
  await expect(live.getByText("Demo data")).toBeVisible();
  await expect(live.locator("div").filter({ hasText: "Awaiting the funds step" }).getByRole("definition")).toHaveText("2");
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
