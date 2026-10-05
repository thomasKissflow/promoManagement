// Deductions (rebase T3.4b, design v2 §2.7, §5 Claims Analyst): the inbox became Deductions on the new spine. It lists
// every deduction by stage and channel with the reader said honestly (AI + rules only where Claim Intake read it; the
// email and WhatsApp inboxes simulated), the activity proposed, and reads a new one from any channel.
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Deductions lists the six overnight deductions at matching, by stage and channel, the reader labelled and simulated inboxes labelled", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox");
  await expect(page.getByRole("heading", { level: 2, name: "Deductions" })).toBeVisible();
  await expect(page.getByText("12 deductions · 6 need work (AED 676,800)")).toBeVisible();
  const channels = page.getByRole("region", { name: "Deductions by channel" });
  await expect(channels).toContainText("Statement deduction · 1 · AED 468,200");
  await expect(channels).toContainText("Email (simulated) · 9");
  const grid = page.getByRole("grid", { name: "Deductions by stage and channel" });
  const dn = grid.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" });
  await expect(dn).toContainText("AED 468,200");
  await expect(dn).toContainText("Matching");
  await expect(dn).toContainText("Read by Claim Intake (AI + rules) · 94% at intake");
  await expect(dn).toContainText("Summer Chill");
  await expect(dn).toContainText("Proposed");
  await expect(grid.getByRole("row", { name: /^Open DF-CLM-0612/ }).getByText("Simulated", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^All deductions/ }).click();
  await expect(page.getByRole("button", { name: /^All deductions/ })).toHaveAttribute("aria-pressed", "true");
  await expect(grid.getByRole("row", { name: /^Open DF-CLM-0588/ })).toContainText("Closed");
  expect(errors).toEqual([]);
});

test("a statement deduction is read by Claim Intake into a deduction at Intake, then opens to be matched", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox");
  const intake = page.getByRole("region", { name: "Read a new deduction" });
  await expect(intake.getByRole("region", { name: "Waiting: SQ-ST-3320" })).toContainText("Souqline Cash & Carry");
  await intake.getByRole("button", { name: "Read SQ-ST-3320 with Claim Intake" }).click();
  await expect(intake.getByRole("region", { name: "Deduction read" })).toContainText("Read SQ-ST-3320 into 1 line (AED 18,000): it waits at Intake for matching.");
  await page.getByRole("button", { name: /^Intake/ }).click();
  await expect(page.getByRole("row", { name: "Open SQ-ST-3320 from Souqline Cash & Carry" })).toContainText("Not matched yet");
  await intake.getByRole("link", { name: "Open SQ-ST-3320 to match it" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/SQ-ST-3320$/);
  expect(errors).toEqual([]);
});

test("keyboard: Enter on a deduction opens its record", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox");
  await page.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
});

for (const width of [1280, 390]) {
  test(`Deductions fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox");
    await expect(page.getByRole("row", { name: "Open DN-PG-2291 from Palmgate Hypermarkets" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
