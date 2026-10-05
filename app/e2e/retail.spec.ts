import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the partner desk shows what needs Faisal's response, with deadlines, and only Palmgate's records", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=retail#/retail/desk");
  await expect(page.getByRole("heading", { level: 2, name: "What needs your response" })).toBeVisible();
  const disputes = page.getByRole("region", { name: "Disputes awaiting your reply" });
  await expect(disputes.getByText("DSP-2026-027")).toBeVisible();
  await expect(page.getByRole("region", { name: "Store quantities to confirm" })).toContainText("Autumn Crisps Display");
  await expect(page.getByRole("region", { name: "Store quantities to confirm" })).toContainText("Closes in 3 days");
  await expect(page.getByRole("region", { name: "Terms to accept" })).toContainText("National Day Hydration");
  await expect(page.getByText("DF-CLM-0612")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("keyboard: open a dispute, accept the deduction and send the reply", async ({ page }) => {
  await page.goto("/?as=retail#/retail/desk");
  await page.getByRole("region", { name: "Disputes awaiting your reply" }).getByRole("link", { name: /DSP-2026-027/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/retail\/disputes\/DSP-2026-027$/);
  await expect(page.getByText("We accept the deduction of AED 2,200.")).toBeVisible();
  await page.getByRole("button", { name: "Send reply to Crescent Bay" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
});

test("a dispute on another retailer's deduction stays hidden from Palmgate", async ({ page }) => {
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-030");
  await expect(page.getByText("Dispute DSP-2026-030 was not found")).toBeVisible();
});

test.describe("on a 390px phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the desk and a dispute reply fit, with 44px touch targets", async ({ page }) => {
    await page.goto("/?as=retail#/retail/desk");
    await expect(page.getByRole("region", { name: "Disputes awaiting your reply" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
    await page.getByRole("link", { name: /DSP-2026-027/ }).first().click();
    await expect(page.getByRole("link", { name: "All disputes" })).toBeVisible();
    for (const target of [page.getByText("Accept the deduction", { exact: true }), page.getByText("Reply with a note", { exact: true }), page.getByRole("button", { name: "Send reply to Crescent Bay" })]) {
      expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
});

test("the desk fits a 1280px screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-027");
  await expect(page.getByRole("list", { name: "Your disputes" })).toBeVisible();
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
});

// ── On the new spine (rebase T3.4-12, fix-1 spec-07): Palmgate's claims with their channel, stage and credit notes ────
test("Palmgate's claims: the statement deduction still being checked has no credit note; August's closed claim links the credit note of its posted round", async ({ page }) => {
  await page.goto("/?as=retail#/retail/claims");
  const dn = page.getByRole("row").filter({ hasText: "DN-PG-2291" });
  await expect(dn).toContainText("Statement deduction");
  await expect(dn).toContainText("Being checked");
  await expect(dn.getByRole("link")).toHaveCount(0);
  const aug = page.getByRole("row").filter({ hasText: "DN-PG-2244" });
  await expect(aug).toContainText("Closed");
  await expect(aug.getByRole("link")).toHaveCount(1);
  // Nothing of another retailer's.
  await expect(page.getByText("DF-CLM-0612")).toHaveCount(0);
});
