// Deduction intake and matching on the new spine (rebase T3.4b; design v2 §2.7, D36, D58, D63, D30): the Retail Partner's
// portal claim read by Claim Intake in the analyst's session, matched by the rules with the trail each line passed and
// its confidence, classified, linked to the activity with the M1 hand-off said before and after, and closed; a duplicate
// and an unmatched remainder closed with a dispute routed by PG Dispute Route. Charge-back and write-off are Phase 4.
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import type { Locator } from "@playwright/test";

/** A line's match row opens on its own when the line needs a decision; open it only if it is closed. */
async function openRow(row: Locator): Promise<void> {
  if ((await row.getAttribute("aria-expanded")) === "false") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
}

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the portal claim PC-PG-3001 (AED 51,800): read by Claim Intake, matched at 0.80 to Back to School Hair Care, classified Matched, linked (M1) to finance review, closed; Faisal sees it", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  // Before it is read, the portal claim is not on Palmgate's list.
  await page.goto("/?as=retail#/retail/claims");
  await expect(page.getByText("PC-PG-3001")).toHaveCount(0);

  // Mariam reads it from the portal channel: Claim Intake (AI + rules) in her session (D36).
  await page.goto("/?as=claims#/claims/inbox");
  const intake = page.getByRole("region", { name: "Read a new deduction" });
  await intake.getByText("Portal claim", { exact: true }).click();
  const waiting = intake.getByRole("region", { name: "Waiting: PC-PG-3001" });
  await expect(waiting).toContainText("Uploaded on the Palmgate portal at 08:40 by Faisal Qureshi");
  // No model reads the sample (F7): it is a simulated read, labelled so, with Claim Intake's rules checking it.
  await expect(waiting).toContainText("Simulated read: the sample's lines are filled in (no model call) and Claim Intake's rules check them, in your session");
  await intake.getByRole("button", { name: "Read PC-PG-3001 (simulated)" }).click();
  await expect(intake.getByRole("region", { name: "Deduction read" })).toContainText("Read PC-PG-3001 into 1 line (AED 51,800): it waits at Intake for matching.");
  await intake.getByRole("link", { name: "Open PC-PG-3001 to match it" }).click();

  // At Intake: channel and reader said honestly; the rules' match with the trail and the confidence.
  const deduction = page.getByRole("region", { name: "Deduction", exact: true });
  await expect(deduction.getByRole("list", { name: "Deduction steps" })).toContainText("Intake: current step");
  await expect(deduction).toContainText("Portal claim");
  await expect(deduction).toContainText("uploaded by Faisal Qureshi");
  await expect(deduction).toContainText("Simulated read: the sample's lines filled in, no model call");
  await expect(deduction).not.toContainText("% at intake");
  await expect(deduction.getByRole("region", { name: "Match", exact: true })).toContainText("AED 51,800 matched, AED 0 duplicate, AED 0 unmatched: Matched.");
  await expect(deduction.getByRole("region", { name: "Link to the activity" })).toContainText("Match the lines first: matching proposes the activity.");
  await openRow(page.getByRole("button", { name: /PC-PG-3001-L1/ }));
  await expect(page.getByText("Matched to PRM-2026-0149 (PRM-2026-0149-L1) at confidence 0.80.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Candidates for PC-PG-3001-L1" })).toContainText("PRM-2026-0149: passed account, stage, period and brand; confidence 0.80");
  await expect(page.getByText("Amount: AED 51,800 claimed; AED 46,928 calculated (1,676 cases sold × AED 28).").first()).toBeVisible();

  // Record the match: Matching, classified Matched, the link proposed with the hand-off it will take.
  await deduction.getByRole("button", { name: "Record the match: Matched" }).click();
  await expect(deduction.getByRole("list", { name: "Deduction steps" })).toContainText("Matching: current step");
  await expect(page.getByRole("heading", { level: 2, name: /PC-PG-3001/ }).locator("xpath=../..")).toContainText("Matched");
  const link = deduction.getByRole("region", { name: "Link to the activity" });
  await expect(link).toContainText("Back to School Hair Care");
  await expect(link).toContainText("M1 · applied now because you are also the current assignee (one-account demo, D30).");
  await link.getByRole("button", { name: "Link PC-PG-3001 to Back to School Hair Care" }).click();
  await expect(link.getByRole("region", { name: "Link recorded" })).toContainText("PC-PG-3001 → PRM-2026-0149: M1 · Link applied now because you are also the current assignee (one-account demo, D30).");
  await expect(link).toContainText("Finance review");

  // Close: nothing left to dispute; the deduction is completed (charge-back and write-off come after a sales unit claim, Phase 4).
  const close = deduction.getByRole("region", { name: "Close the remainder" });
  await expect(close).toContainText("after the claim, Close also offers Charge-back and Write-off.");
  await expect(close.getByRole("button", { name: /Charge-back|Write-off/ })).toHaveCount(0);
  await close.getByRole("button", { name: "Close: nothing left to dispute" }).click();
  await expect(close).toContainText("Closed PC-PG-3001: nothing left to dispute.");
  await expect(deduction.getByRole("list", { name: "Deduction steps" })).toContainText("Closed: done");

  // The activity is at finance review, with the portal claim's line.
  await link.getByRole("link", { name: "Open Back to School Hair Care at finance review" }).click();
  await expect(page.getByRole("region", { name: "Finance review: Back to School Hair Care" })).toContainText("AED 51,800");

  // Faisal sees his portal claim, closed, with its activity.
  await page.goto("/?as=retail#/retail/claims");
  const row = page.getByRole("row").filter({ hasText: "PC-PG-3001" });
  await expect(row).toContainText("Portal claim (you uploaded it)");
  await expect(row).toContainText("Closed");
  expect(errors).toEqual([]);
});

test("a duplicate email claim and an unmatched WhatsApp debit note close with disputes routed by PG Dispute Route", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox");
  const intake = page.getByRole("region", { name: "Read a new deduction" });
  // DF-CLM-0640 (email, simulated): the same line as DF-CLM-0612 last night.
  await intake.getByText("Email (simulated)", { exact: true }).click();
  await intake.getByRole("button", { name: "Read DF-CLM-0640 (simulated)" }).click();
  await intake.getByRole("link", { name: "Open DF-CLM-0640 to match it" }).click();
  const deduction = page.getByRole("region", { name: "Deduction", exact: true });
  await expect(deduction.getByText("Simulated", { exact: true })).toBeVisible();
  await expect(deduction).toContainText("Simulated read: the sample's lines filled in, no model call");
  await openRow(page.getByRole("button", { name: /DF-CLM-0640-L1/ }));
  await expect(page.getByText("Duplicate of DF-CLM-0612-L1 (DF-0612-1): the same invoice no., SKU, quantity 4,025, amount and period on DF-CLM-0612.").first()).toBeVisible();
  await deduction.getByRole("button", { name: /^Record the match/ }).click();
  await expect(deduction).toContainText("duplicate AED 48,300");
  await expect(deduction.getByRole("region", { name: "Link to the activity" })).toContainText("No line matched an activity: there is nothing to link.");
  const close = deduction.getByRole("region", { name: "Close the remainder" });
  await expect(close.getByRole("list", { name: "Remainder lines" })).toContainText("route: Duplicate Deduction → the Commercial Finance queue, reply in 10 days");
  await close.getByLabel("Close note (optional)").fill("Already deducted on DF-CLM-0612.");
  await close.getByRole("button", { name: "Close with a dispute · AED 48,300" }).click();
  await expect(close).toContainText(/Closed DF-CLM-0640 with a dispute: DSP-2026-\d{3}\./);

  // SQ-DN-3330 (WhatsApp, simulated): a June period, before any activity of the account ran: Unmatched.
  await page.goto("/?as=claims#/claims/inbox");
  await intake.getByText("WhatsApp (simulated)", { exact: true }).click();
  await intake.getByRole("button", { name: "Read SQ-DN-3330 (simulated)" }).click();
  await intake.getByRole("link", { name: "Open SQ-DN-3330 to match it" }).click();
  await expect(deduction.getByRole("region", { name: "Match", exact: true })).toContainText("AED 0 matched, AED 0 duplicate, AED 9,600 unmatched: Unmatched.");
  await openRow(page.getByRole("button", { name: /SQ-DN-3330-L1/ }));
  await expect(page.getByRole("list", { name: "Candidates for SQ-DN-3330-L1" })).toContainText("PRM-2026-0151: failed: period outside the activity window");
  await deduction.getByRole("button", { name: "Record the match: Unmatched" }).click();
  await deduction.getByRole("region", { name: "Close the remainder" }).getByRole("button", { name: "Close with a dispute · AED 9,600" }).click();
  await expect(deduction.getByRole("region", { name: "Close the remainder" })).toContainText(/Closed SQ-DN-3330 with a dispute: DSP-2026-\d{3}\./);

  // Both disputes are on the board, with their route and SLA.
  await page.goto("/?as=claims#/claims/disputes");
  const raised = page.getByRole("region", { name: "Raised", exact: true });
  await expect(raised).toContainText("DF-CLM-0640-L1");
  await expect(raised).toContainText("SQ-DN-3330-L1");
  await expect(raised).toContainText("Route: Finance");
  expect(errors).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`a deduction at intake and its record fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox");
    const intake = page.getByRole("region", { name: "Read a new deduction" });
    await intake.getByText("Manual", { exact: true }).click();
    await expect(intake.getByRole("region", { name: "Waiting: PG-MAN-0007" })).toContainText("You type it in: no AI reads it");
    await intake.getByRole("button", { name: "Record PG-MAN-0007 by hand" }).click();
    await expect(intake.getByRole("region", { name: "Deduction read" })).toContainText("Recorded PG-MAN-0007 by hand: AED 33,600 at Intake.");
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
    await intake.getByRole("link", { name: "Open PG-MAN-0007 to match it" }).click();
    await expect(page.getByRole("region", { name: "Deduction", exact: true })).toContainText("Typed by hand");
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
