// Rebase Phase 4 side trips (T4.2; design §2.6, §2.7 steps 3–6): cancel during the campaign (the refusal names the
// level-2 person; the step holder applies the M2 request; level 3 cancels), cancel after the end (finance controller,
// then level 3), the dates-only revise (first level of record only, back to Approved), and unclaimed → claim →
// retroactive with the close outcomes and the write-off approval. Demo data, at the design instant.
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("cancel during the campaign: only Khalid may cancel; Omar applies his M2 request; Salma cancels at level 3", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0150?tab=approvals");
  const panel = page.getByRole("region", { name: "Change requests" });
  const request = panel.getByRole("listitem", { name: "Cancel CHG-2026-0002" });
  await expect(request).toContainText("Waiting for the step holder", { timeout: 15_000 });
  await expect(request).toContainText("M2: waiting for Omar Haddad.");
  // Raising another cancel as the initiator is refused before anything is sent, naming who may cancel.
  await panel.getByRole("button", { name: "Raise a change request" }).click();
  await panel.getByRole("radio", { name: "Cancel" }).click();
  await panel.getByLabel("Raised by").selectOption({ label: "Omar Haddad · initiator" });
  const eligibility = panel.getByRole("region", { name: "Eligibility" });
  await expect(eligibility).toContainText("During the campaign only Khalid Nasser (level 2 from the directory");
  await expect(eligibility).toContainText("Not eligible yet");
  await expect(panel.getByRole("button", { name: "Raise the cancellation" })).toBeDisabled();
  // Omar holds the In execution step: he applies Khalid's request (the presenter acts as him, D30).
  await expect(request).toContainText("Acting as Omar Haddad");
  await request.getByRole("button", { name: "Apply cancel CHG-2026-0002" }).click();
  await expect(panel.getByRole("region", { name: "Change result" })).toContainText("Salma Rashed (level 3 from the directory");
  await expect(request).toContainText("In cancellation approval");

  await page.goto("/?as=approver#/approver/decisions");
  const cancels = page.getByRole("region", { name: /Cancellation approvals · 1/ });
  const card = cancels.getByRole("listitem", { name: "Cancellation of Crisps Bulk Rebate" });
  await expect(card).toContainText("During");
  await expect(card).toContainText("Acting as Salma Rashed");
  await card.getByRole("button", { name: "Approve the cancellation" }).click();
  await expect(page.getByRole("region", { name: "Decision recorded" })).toContainText("Crisps Bulk Rebate is now at Cancelled");
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0150?tab=approvals");
  await expect(page.getByRole("region", { name: "Change requests" }).getByRole("listitem", { name: "Cancel CHG-2026-0002" })).toContainText("Done");
  expect(errors).toEqual([]);
});

test("cancel after the end: the finance controller first, then level 3", async ({ page }) => {
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0144?tab=approvals");
  const panel = page.getByRole("region", { name: "Change requests" });
  await panel.getByRole("button", { name: "Apply cancel CHG-2026-0003" }).click({ timeout: 15_000 });
  await expect(panel.getByRole("region", { name: "Change result" })).toContainText("the finance controller decides first, then Salma Rashed");
  await page.goto("/?as=approver#/approver/decisions");
  const card = page.getByRole("region", { name: /Cancellation approvals/ }).getByRole("listitem", { name: "Cancellation of Bars Back to School" });
  await expect(card).toContainText("After end");
  await expect(card).toContainText("Acting as Hessa Al Suwaidi");
  await card.getByRole("button", { name: "Approve the cancellation" }).click();
  await expect(page.getByRole("region", { name: "Decision recorded" })).toContainText("now at the next cancellation approval");
  await page.reload();
  const next = page.getByRole("region", { name: /Cancellation approvals/ }).getByRole("listitem", { name: "Cancellation of Bars Back to School" });
  await expect(next).toContainText("Acting as Salma Rashed");
  await next.getByRole("button", { name: "Approve the cancellation" }).click();
  await expect(page.getByRole("region", { name: "Decision recorded" })).toContainText("Bars Back to School is now at Cancelled");
});

test("revise within the window: dates only, re-approved by level 4 alone, back at Approved on the new dates", async ({ page }) => {
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0161?tab=approvals");
  const panel = page.getByRole("region", { name: "Change requests" });
  const draft = panel.getByRole("listitem", { name: "Revise CHG-2026-0004" });
  await expect(draft).toContainText("Draft", { timeout: 15_000 });
  await expect(draft).toContainText("Dates 2027-04-08 to 2027-05-07");
  await draft.getByRole("button", { name: "Submit revise CHG-2026-0004" }).click();
  await expect(panel.getByRole("region", { name: "Change result" })).toContainText("Applied now: you hold the activity's step.");
  await expect(panel.getByRole("region", { name: "Change result" })).toContainText("level 4 (Tariq Al Mansoori)");
  await expect(draft).toContainText("Back in approval");

  await page.goto("/?as=approver#/approver/decisions/PRM-2026-0161");
  await page.getByRole("button", { name: /^Approve/ }).first().click();
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0161?tab=approvals");
  await expect(page.getByRole("heading", { level: 1 }).locator("xpath=../..")).toContainText("8 Apr 2027");
  await expect(page.getByRole("region", { name: "Change requests" }).getByRole("listitem", { name: "Revise CHG-2026-0004" })).toContainText("Done");
});

test("unclaimed → claim → retroactive: Meera's claim creates the activity at finance review; SQ-DN-3296 is written off and Arjun approves", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await page.goto("/?as=approver#/approver/decisions");
  const claims = page.getByRole("region", { name: /Sales unit claims · 1/ });
  const card = claims.getByRole("listitem", { name: "Claim DF-CLM-0607" });
  await expect(card).toContainText("Unclaimed AED 9,800", { timeout: 15_000 });
  await expect(card).toContainText("Acting as Meera Iyer");
  // The over-claim guard, before anything is sent.
  await card.getByLabel(/Amount claimed/).fill("9900");
  await expect(card.getByRole("region", { name: "Claim check" })).toContainText("Over-claim: AED 9,900 is more than the AED 9,800 left to claim");
  await card.getByLabel(/Amount claimed/).fill("9800");
  const check = card.getByRole("region", { name: "Claim check" });
  await expect(check).toContainText("Ready to claim");
  await expect(check).toContainText("The retroactive activity this creates (straight to finance review)");
  await card.getByRole("button", { name: "Claim AED 9,800" }).click();
  await expect(page.getByRole("region", { name: "Decision recorded" })).toContainText("is at finance review; DF-CLM-0607 is closed, matched.");

  await page.goto("/?as=claims#/claims/inbox/DF-CLM-0607");
  const loop = page.getByRole("region", { name: "Deduction", exact: true });
  await expect(loop).toContainText("Propose a retroactive activity");
  await expect(loop.getByRole("list", { name: "Deduction steps" })).toContainText("Closed: done");

  await page.goto("/?as=claims#/claims/inbox/SQ-DN-3296");
  const sq = page.getByRole("region", { name: "Deduction", exact: true });
  await expect(sq).toContainText("Link an activity");
  await expect(sq).toContainText("Soap Bulk Deal");
  await sq.getByRole("radio", { name: /Write-off/ }).click();
  await sq.getByRole("button", { name: "Close with write-off" }).click();
  await expect(sq).toContainText("Write-off of AED 6,600 waits for Commercial Finance.");

  await page.goto("/?as=finance#/finance/approvals");
  const wo = page.getByRole("region", { name: /Write-off approvals · 1/ });
  await wo.getByLabel(/Approval note/).fill("Below the recovery threshold");
  await wo.getByRole("button", { name: "Approve the write-off" }).click();
  await expect(page.getByRole("region", { name: "Write-off recorded" })).toContainText("Approved: SQ-DN-3296 is closed, AED 6,600 written off.");
  expect(errors).toEqual([]);
});

test("the change request panel and the Phase 4 decisions fit at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0150?tab=approvals");
  await expect(page.getByRole("region", { name: "Change requests" })).toBeVisible({ timeout: 15_000 });
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  await page.goto("/?as=approver#/approver/decisions");
  await expect(page.getByRole("region", { name: /Sales unit claims/ })).toBeVisible();
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
});
