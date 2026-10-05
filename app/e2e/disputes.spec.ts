import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the disputes board shows five columns with SLA clocks, and a card moves by keyboard", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/disputes");
  for (const col of ["Raised", "With retailer", "Responded", "Resolved", "Written off"]) await expect(page.getByRole("region", { name: col, exact: true })).toBeVisible();
  const withRetailer = page.getByRole("region", { name: "With retailer", exact: true });
  await expect(withRetailer.getByText("Overdue by 4 days")).toBeVisible();
  await page.getByRole("button", { name: "Move DSP-2026-030" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Move to With retailer" }).focus();
  await page.keyboard.press("Enter");
  await expect(withRetailer.getByText("DSP-2026-030")).toBeVisible();
  await expect(page.getByRole("region", { name: "Raised", exact: true }).getByText("No disputes here.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a dispute record proposes a resolution from the evidence, and resolving it closes the card", async ({ page }) => {
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-027");
  await expect(page.getByRole("heading", { level: 2, name: /DSP-2026-027 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Dispute thread" })).toContainText("30 sessions claimed; 28 were planned and evidenced.");
  await page.getByRole("button", { name: "Resolve: AED 2,200 recovered, AED 0 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toContainText("Recovered AED 2,200");
  await page.goto("/?as=claims#/claims/disputes");
  await expect(page.getByRole("region", { name: "Resolved", exact: true }).getByText("DSP-2026-027")).toBeVisible();
});

test("a claim-pack dispute points to its claim pack instead of resolving here", async ({ page }) => {
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-029");
  await expect(page.getByRole("link", { name: "Claim pack CP-2026-013" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resolve" })).toHaveCount(0);
});

for (const width of [1280, 390]) {
  test(`the board and a dispute record fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/disputes");
    await expect(page.getByText("DSP-2026-030")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
    await page.goto("/?as=claims#/claims/disputes/DSP-2026-027");
    await expect(page.getByRole("region", { name: "Resolve" })).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}

// ── On the new spine (rebase D59, fix-1 spec-07): each card shows its route's owner and SLA ─────────────────────────
test("each dispute card shows where its route goes, who owns it and its SLA (PG Dispute Route)", async ({ page }) => {
  await page.goto("/?as=claims#/claims/disputes");
  await expect(page.getByRole("listitem").filter({ hasText: "DSP-2026-028" })).toContainText("Route: Initiator · The activity's initiator · 10-day SLA");
  await expect(page.getByRole("listitem").filter({ hasText: "DSP-2026-030" })).toContainText("Route: Finance + extra approval · The Commercial Finance queue · 10-day SLA");
});
