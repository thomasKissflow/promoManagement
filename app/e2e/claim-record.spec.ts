import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Reconcile shows the document, five match rows with live confidence and the evidence gate", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /DN-PG-2291 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "AI: What the reader found" })).toBeVisible();
  await expect(page.getByText("Lines add up to the document total")).toBeVisible();
  const rows = page.getByRole("region", { name: "Lines matched against plan, evidence and ERP" }).getByRole("button", { expanded: true }).or(page.getByRole("region", { name: "Lines matched against plan, evidence and ERP" }).getByRole("button", { expanded: false }));
  await expect(rows).toHaveCount(5);
  await expect(page.getByText("AED 36,000 held for 3 stores")).toBeVisible();
  await expect(page.getByText(/confidence 62% at the time of the run/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("a blocked store shows what the gate saw: no photo and a missed visit", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: /Palmgate Silicon Oasis/ }).click();
  await expect(page.getByText("What the gate saw")).toBeVisible();
  await expect(page.getByText("No shelf photo from this store inside the promotion window.")).toBeVisible();
  await expect(page.getByText(/was missed: store not reached on the planned day\./)).toBeVisible();
});

test("keyboard: a match row opens with Enter; the Settler's settlement can be reversed after an inline confirm", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  const first = page.getByRole("button", { name: /DN-PG-2291-L1/ });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Reverse this settlement" }).click();
  await expect(page.getByRole("group", { name: "Confirm the reversal" })).toContainText("Reverse STL-2026-0318 for AED 277,400?");
  await page.getByRole("button", { name: "Reverse", exact: true }).click();
  await expect(page.getByText("Reversed", { exact: true })).toBeVisible();
  await expect(page.getByText(/Approve settlement of AED 277,400/)).toBeVisible();
});

test("the Executive reads the same claim from Money trail, view only", async ({ page }) => {
  await page.goto("/?as=executive#/executive/money-trail/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Money trail" })).toBeVisible();
  await expect(page.getByText("View only")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reverse this settlement" })).toHaveCount(0);
});

test("an encoded record id round-trips through the hash route to the record screen", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN%2FNOPE");
  await expect(page.getByText("Claim DN/NOPE was not found")).toBeVisible();
  await page.getByRole("link", { name: "Back to the inbox" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox$/);
});

for (const width of [1280, 390]) {
  test(`Reconcile fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
    await expect(page.getByText("AED 36,000 held for 3 stores")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
