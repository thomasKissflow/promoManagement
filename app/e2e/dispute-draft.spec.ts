import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { raiseAct2Disputes } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Draft dispute picks the gate hold and the duplicate, cites the evidence and sends a template letter", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  const composer = page.getByRole("region", { name: "Draft dispute" });
  await expect(composer.getByText("11 of 14 stores have a verified shelf photo inside the promotion window.")).toBeVisible();
  await expect(composer.getByText(/^Repeats PG-PO-7731/)).toBeVisible();
  await expect(composer.getByLabel("Letter to Faisal Qureshi")).toHaveValue(/^Dear Faisal Qureshi,/);
  await expect(composer.getByText(/AI not used: AI calls are stubbed in this test run/)).toBeVisible();
  await composer.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toContainText("2 disputes are with Palmgate Hypermarkets");
  await expect(page.getByRole("link", { name: "DSP-2026-031" }).first()).toBeVisible();
  await expect(page.getByText("Disputed AED 36,000")).toBeVisible();
  await expect(page.getByText("Disputed AED 22,800")).toBeVisible();
  await expect(page.getByRole("button", { name: /Draft dispute/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("keyboard: Space leaves a line out and the send total follows", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  const box = page.getByRole("checkbox", { name: /Line 5/ });
  await box.focus();
  await page.keyboard.press("Space");
  await expect(box).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 36,000" })).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`the dispute composer fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
    await page.getByRole("button", { name: /Draft dispute/ }).first().click();
    await expect(page.getByRole("region", { name: "Draft dispute" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}

// ── On the new spine (rebase D59, fix-1 spec-07): the disputes the composer sends carry their route ───────────────────
test("the two disputes sent from DN-PG-2291 reach the board with their route owner and SLA", async ({ page }) => {
  const errors = trackErrors(page);
  await raiseAct2Disputes(page);
  await page.goto("/?as=claims#/claims/disputes");
  // Sent to Palmgate: the cards are with the retailer.
  const sent = page.getByRole("region", { name: "With retailer" }).getByRole("listitem").filter({ hasText: "DN-PG-2291" });
  await expect(sent).toHaveCount(2);
  for (const card of await sent.all()) await expect(card).toContainText(/Route: .+ · \d+-day SLA/);
  expect(errors).toEqual([]);
});
