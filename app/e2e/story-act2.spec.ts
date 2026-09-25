import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 2 · Prove this deduction is wrong: 468,200 read into 5 lines, 277,400 settled, 36,000 gated, 22,800 duplicate, dispute sent", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/");
  await expect(page).toHaveURL(/#\/claims\/desk$/);
  await page.getByRole("link", { name: "Open exception" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  // The Claim Intake agent read the PDF into 5 lines, labelled as AI.
  await expect(page.getByRole("region", { name: "AI: What the reader found" })).toContainText("AED 468,200");
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 468,200");
  // 3 price-off lines settled straight through by the agent, AED 277,400, with its reasoning.
  const settlements = page.getByRole("region", { name: "Settlements and credit notes" });
  await expect(settlements).toContainText("STL-2026-0318");
  await expect(settlements).toContainText("AED 277,400");
  await expect(settlements.getByText("Straight-Through Settler")).toBeVisible();
  // Line 4: verified photos for 11 of 14 stores; the gate blocks 3 stores, AED 36,000.
  const gate = page.getByRole("region", { name: "Evidence gate · line 4" });
  await expect(gate.getByText("11 of 14")).toBeVisible();
  await expect(gate.getByText("AED 36,000 held for 3 stores")).toBeVisible();
  // Line 5: a duplicate of an August deduction, AED 22,800, found by rules and explained by AI.
  await expect(page.getByText(/This line repeats Palmgate reference PG-PO-7731/)).toBeVisible();
  await expect(page.getByRole("button", { name: /DN-PG-2291-L5 .*AED 22,800/ })).toBeVisible();
  // Mariam opens a blocked store: no photo and a missed visit.
  await gate.getByRole("button", { name: /Palmgate Motor City/ }).click();
  await expect(gate.getByText("No shelf photo from this store inside the promotion window.")).toBeVisible();
  await expect(gate.getByText(/was missed/)).toBeVisible();
  // Draft dispute: the letter cites the photos, the visit log and the earlier deduction; she edits and sends.
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  const composer = page.getByRole("region", { name: "Draft dispute" });
  await expect(composer.getByText(/^Repeats PG-PO-7731/)).toBeVisible();
  const letter = composer.getByLabel("Letter to Faisal Qureshi");
  await letter.fill(`${await letter.inputValue()}\n\nThe store photos and the visit log are attached.`);
  await composer.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toContainText("2 disputes are with Palmgate Hypermarkets");
  // The disputes appear on the board with an SLA clock.
  await page.goto("/?as=claims#/claims/disputes");
  const withRetailer = page.getByRole("region", { name: "With retailer", exact: true });
  await expect(withRetailer.getByText("DSP-2026-031")).toBeVisible();
  await expect(withRetailer.getByText("DSP-2026-032")).toBeVisible();
  await expect(withRetailer.getByText("Due in 10 days").first()).toBeVisible();
  expect(errors).toEqual([]);
});
