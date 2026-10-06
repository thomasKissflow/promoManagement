// Act 1 on the new spine (rebase T3.4c; design v2 §8.2): the cockpit's overnight strip says what the agents did in D55's
// words (the Settler clears lines for posting; a person approves the posting, D29), and the over-claim drill lands on
// Palmgate's Summer Chill deduction, its cleared lines and the money trail's postings by round (pre-rebase rounds labelled).
import { expect, test } from "@playwright/test";
import { formatAed } from "../src/lib/format";
import { atDesignInstant, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 1 · Where's the money? Hessa's cockpit, 9 lines cleared for posting overnight (AED 486K), and the drill to Palmgate's 468,200 deduction and the postings by round", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/");
  await expect(page).toHaveURL(/#\/executive\/cockpit$/);
  // The four deck metrics, live from records.
  const metrics = page.getByRole("region", { name: "Pilot metrics" });
  for (const label of ["Claim validation cycle", "Spend with evidence", "Caught before payment", "Reviewed before next cycle"]) await expect(metrics.getByText(label, { exact: true })).toBeVisible();
  // Below them: envelope burn by brand owner, leakage, ROI by mechanic.
  await expect(page.getByRole("region", { name: "Envelope burn by brand owner" }).getByRole("region", { name: "Halden Beverages" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Leakage caught per month" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Return by mechanic" }).getByText(/incremental cases per AED 1,000/)).toBeVisible();
  // The overnight agent strip, word for word.
  await expect(page.getByText("Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue")).toBeVisible();
  // "Which retailer over-claimed most?" Palmgate, drilling to its Summer Chill deduction.
  const overClaims = page.getByRole("list", { name: "Over-claimed by retailer, last 90 days" });
  await expect(overClaims.getByRole("listitem").first()).toContainText("Palmgate Hypermarkets");
  await overClaims.getByRole("link", { name: /Palmgate Hypermarkets/ }).click();
  await expect(page).toHaveURL(/#\/executive\/money-trail\/DN-PG-2291$/);
  await expect(page.getByRole("heading", { level: 2, name: /DN-PG-2291 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 468,200");
  await expect(page.getByRole("link", { name: "Summer Chill" })).toBeVisible();
  // The deduction drill: the Settler cleared the 3 price-off lines for posting overnight; the old settlement was reversed before posting.
  const rounds = page.getByRole("region", { name: "Posting rounds and credit notes" });
  await expect(rounds).toContainText("Cleared 3 lines for posting · AED 277,400");
  await expect(rounds).toContainText("Cleared lines post in a round at posting approval, by a person in Commercial Finance (D29).");
  await expect(rounds.getByRole("listitem").filter({ hasText: "STL-2026-0318" })).toContainText("Reversed before posting");
  await expect(rounds).not.toContainText("settled");
  // The money trail's postings by round: Summer Chill's August round (the 22,800 from DN-PG-2244) posted before the rebase.
  await page.goto("/?as=executive#/executive/money-trail");
  const posted = page.getByRole("list", { name: "Posting rounds" }).getByRole("listitem").filter({ hasText: "Summer Chill · Round 1" });
  await expect(posted).toContainText("Pre-rebase");
  await expect(posted).toContainText("Posted (Simulated ERP)");
  await expect(posted).toContainText("AED 22,800");
  // story-01: the trail's last stage is what credit notes posted, the postings panel's posted total (734,650), not the
  // 1.2M that counted the six overnight sets reversed before posting.
  const figures = page.getByRole("region", { name: "Money trail figures" });
  await expect(figures).toContainText("Posted");
  await expect(figures).toContainText(formatAed(734_650, { compact: true }));
  await expect(figures).toContainText("Credit note posted (Simulated ERP)");
  await expect(page.getByText(`${formatAed(734_650, { fils: true })} posted`)).toBeVisible();
  expect(errors).toEqual([]);
});
