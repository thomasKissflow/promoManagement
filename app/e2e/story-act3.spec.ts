import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";
import { act2OnTheSpine, replyAsRetailer, settleAsAnalyst } from "./story";

// Act 3 on the new spine (rebase T3.4b; checklist T3.4-09): Faisal replies on his phone, Mariam accepts the photo and
// resolves both disputes, the proof rework closes once the Worker's re-check passes, and Round 2 posts at 421,400 at
// posting approval (a person, D29; Simulated ERP): 58,800 disputed, 46,800 recovered, 12,000 accepted.

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 3 · Settle it without a fight: Faisal replies on his phone; 58,800 disputed, 46,800 recovered, 12,000 accepted; Round 2 posts 421,400; the cockpit moves", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/executive/cockpit");
  const caught = page.getByRole("region", { name: "Pilot metrics" }).getByText("Caught before payment", { exact: true }).locator("xpath=..");
  const before = await caught.innerText();
  await act2OnTheSpine(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  // 58,800 disputed: the gate's 36,000 and the 22,800 duplicate.
  await expect(page.getByRole("region", { name: "Claim position" }).getByText("AED 58,800", { exact: true })).toBeVisible();

  // Faisal, in the partner view on a phone, sees the dispute with the evidence already attached.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=retail#/retail/desk");
  const awaiting = page.getByRole("region", { name: "Disputes awaiting your reply" });
  await expect(awaiting.getByText("DSP-2026-031")).toBeVisible();
  await expect(awaiting.getByText("DSP-2026-032")).toBeVisible();
  await awaiting.getByRole("link", { name: /DSP-2026-031/ }).click();
  await expect(page.getByRole("region", { name: "Crescent Bay's evidence" })).toContainText("Planned visit on");
  await replyAsRetailer(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Mariam checks Faisal's photo (the model is stubbed here, so no AI reading was stored with it; ai-final.spec.ts has the
  // live one), accepts it and resolves; the proof rework closes; Arjun posts Round 2.
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await expect(page.getByRole("region", { name: "Check the partner's photo" })).toContainText("AI not used: no AI reading was stored with this photo");
  await expect(page.getByText("Taken inside the promotion window.")).toBeVisible();
  await settleAsAnalyst(page);

  // The result: 58,800 disputed, 46,800 recovered, 12,000 accepted on the retailer's new evidence.
  const position = page.getByRole("region", { name: "Claim position" });
  await expect(position).toContainText("AED 46,800");
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await expect(page.getByRole("region", { name: "Outcome" })).toContainText("Accepted AED 12,000");
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  const round2 = page.getByRole("region", { name: "Posting rounds and credit notes" }).getByRole("listitem").filter({ hasText: "Round 2 · attempt 2" });
  await expect(round2).toContainText("AED 421,400");
  await expect(round2).toContainText("Posted (Simulated ERP)");
  await expect(round2).toContainText("e-invoice style");
  await page.goto("/?as=claims#/claims/disputes");
  const resolved = page.getByRole("region", { name: "Resolved", exact: true });
  await expect(resolved.getByText("DSP-2026-031")).toBeVisible();
  await expect(resolved.getByText("DSP-2026-032")).toBeVisible();
  await expect(resolved.getByText("Recovered AED 24,000")).toBeVisible();
  await expect(resolved.getByText("Recovered AED 22,800")).toBeVisible();

  // Caught before payment, and the cockpit number moves.
  await page.goto("/?as=executive#/executive/cockpit");
  await expect(caught).not.toHaveText(before);
  expect(errors).toEqual([]);
});
