import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the analyst submits the Principal Reporter's draft; the brand owner confirms it and records the payment", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Draft/ }).click();
  await expect(page.getByRole("region", { name: /What the support bought · written at the time of drafting/ })).toBeVisible();
  await page.getByRole("button", { name: /^Submit to Halden Beverages · AED/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();

  await page.goto("/?as=principal#/principal/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Awaiting confirmation/ }).click();
  await expect(page).toHaveURL(/#\/principal\/claim-packs\/CP-2026-014$/);
  await page.getByRole("button", { name: /^Confirm AED/ }).click();
  await expect(page.getByRole("region", { name: "Statement of account" })).toContainText("SOA-2026-014");
  await page.getByLabel("Payment reference").fill("HB-PAY-90117");
  await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/reference HB-PAY-90117/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("the brand owner never sees a draft pack", async ({ page }) => {
  await page.goto("/?as=principal#/principal/claim-packs/CP-2026-014");
  await expect(page.getByText("Claim pack CP-2026-014 was not found")).toBeVisible();
  await page.goto("/?as=principal#/principal/claim-packs");
  await expect(page.getByRole("row", { name: /CP-2026-014/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /^Open CP-2026-011, Paid/ })).toBeVisible();
});

test("keyboard: the brand owner opens a pack from the list with Enter and can dispute part of it", async ({ page }) => {
  await page.goto("/?as=claims#/claims/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: /^Submit to Halden Beverages/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await page.goto("/?as=principal#/principal/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Dispute part of it" }).click();
  await page.getByLabel("Amount you dispute (AED)").fill("12000");
  await page.getByLabel("What is wrong").fill("Motor City has no display photo in the pack.");
  await page.getByRole("button", { name: "Send the dispute" }).click();
  await expect(page.getByText(/Halden Beverages disputed part of this pack/)).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`claim packs fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ["/?as=claims#/claims/claim-packs", "/?as=claims#/claims/claim-packs/CP-2026-014", "/?as=principal#/principal/claim-packs"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(page.getByRole("status")).toHaveCount(0);
      expect(await expectFits(page), url).toEqual({ overflowing: [], mainOverflows: false });
    }
  });
}
