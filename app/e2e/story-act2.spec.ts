// Act 2 on the new spine (rebase T3.4b; checklist T3.4-09, T3.4-12): the deduction is read, matched and classified
// (Matched, D58), the Settler's overnight 277,400 reads as cleared for posting (D55: it clears, it never posts), the
// evidence gate holds 36,000 for three stores, the 22,800 duplicate is caught; Mariam sends the dispute, links the
// deduction to Summer Chill (M1, D30), closes the remainder, and records Insufficient proof + Send to posting.
import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";
import { linkCloseAndDecideAct2, recordAct2Match } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 2 · Prove this deduction is wrong: 468,200 read into 5 lines, 277,400 cleared, 36,000 gated, 22,800 duplicate, dispute sent, linked to finance review", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/");
  await expect(page).toHaveURL(/#\/claims\/desk$/);
  await page.getByRole("link", { name: "Open exception" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  // The Claim Intake agent read the statement into 5 lines, labelled as AI.
  await expect(page.getByRole("region", { name: "AI: What the reader found" })).toContainText("AED 468,200");
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 468,200");
  // The 3 price-off lines cleared for posting by the Settler overnight, AED 277,400; the old settlement reversed before posting.
  const rounds = page.getByRole("region", { name: "Posting rounds and credit notes" });
  await expect(rounds).toContainText("Cleared 3 lines for posting · AED 277,400");
  await expect(rounds.getByText("Straight-Through Settler")).toBeVisible();
  await expect(rounds.getByRole("listitem").filter({ hasText: "STL-2026-0318" })).toContainText("Reversed before posting");
  // The match evidence: the rules match L1–L4 to Summer Chill and L5 is a duplicate; the classification is Matched.
  await expect(page.getByRole("region", { name: "Match", exact: true })).toContainText("AED 445,400 matched, AED 22,800 duplicate, AED 0 unmatched: Matched.");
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
  // She records the match the rules found (Matched, D58).
  await recordAct2Match(page);
  // Draft dispute: the letter cites the photos, the visit log and the earlier deduction; she edits and sends.
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  const composer = page.getByRole("region", { name: "Draft dispute" });
  await expect(composer.getByText(/^Repeats PG-PO-7731/)).toBeVisible();
  const letter = composer.getByLabel("Letter to Faisal Qureshi");
  await letter.fill(`${await letter.inputValue()}\n\nThe store photos and the visit log are attached.`);
  await composer.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toContainText("2 disputes are with Palmgate Hypermarkets");
  // Link (M1), close the remainder (already disputed), and the finance decision: Insufficient proof + Send to posting.
  await linkCloseAndDecideAct2(page);
  // The disputes appear on the board with an SLA clock and their route.
  await page.goto("/?as=claims#/claims/disputes");
  const withRetailer = page.getByRole("region", { name: "With retailer", exact: true });
  await expect(withRetailer.getByText("DSP-2026-031")).toBeVisible();
  await expect(withRetailer.getByText("DSP-2026-032")).toBeVisible();
  await expect(withRetailer.getByText("Due in 10 days").first()).toBeVisible();
  // DN-PG-2291 is closed; Summer Chill is out in the proof rework.
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("region", { name: "Deduction", exact: true }).getByRole("list", { name: "Deduction steps" })).toContainText("Closed: done");
  expect(errors).toEqual([]);
});
