// The deduction record (rebase T3.4b, design v2 §2.7; was "Reconcile"): the document and the reader, the deduction's
// steps and channel, the match evidence per line, the evidence gate, and the posting rounds that carry its lines. The
// Settler's overnight work reads as lines cleared for posting (D55); the old overnight settlement shows as a round
// reversed before posting (D54, D76), so there is no "Reverse this settlement" any more: posting is a person's step (D29).
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the deduction record shows the document, five lines with their match evidence and live confidence, and the evidence gate", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Deductions" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /DN-PG-2291 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "AI: What the reader found" })).toBeVisible();
  await expect(page.getByText("Lines add up to the document total")).toBeVisible();
  const evidence = page.getByRole("region", { name: "Match evidence per line" });
  await expect(evidence.getByRole("button", { expanded: true }).or(evidence.getByRole("button", { expanded: false }))).toHaveCount(5);
  await expect(page.getByText("AED 36,000 held for 3 stores")).toBeVisible();
  await expect(page.getByText(/confidence 62% at the time of the run/)).toBeVisible();
  const deduction = page.getByRole("region", { name: "Deduction", exact: true });
  await expect(deduction.getByRole("list", { name: "Deduction steps" })).toContainText("Matching: current step");
  await expect(deduction).toContainText("Statement deduction");
  await expect(deduction).toContainText("Read by Claim Intake (AI + rules) · 94% at intake");
  expect(errors).toEqual([]);
});

test("a blocked store shows what the gate saw: no photo and a missed visit", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: /Palmgate Silicon Oasis/ }).click();
  await expect(page.getByText("What the gate saw")).toBeVisible();
  await expect(page.getByText("No shelf photo from this store inside the promotion window.")).toBeVisible();
  await expect(page.getByText(/was missed: store not reached on the planned day\./)).toBeVisible();
});

test("keyboard: a line opens with Enter and shows the hard-filter trail; the Settler cleared lines for posting and the old settlement was reversed before posting", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  const first = page.getByRole("button", { name: /DN-PG-2291-L1/ });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("list", { name: "Candidates for DN-PG-2291-L1" })).toContainText("PRM-2026-0142: passed account, stage, period and brand; confidence 1.00");
  await expect(page.getByRole("list", { name: "Candidates for DN-PG-2291-L1" })).toContainText("PRM-2027-0007: failed: activity not yet approved");
  const rounds = page.getByRole("region", { name: "Posting rounds and credit notes" });
  await expect(rounds).toContainText("Cleared 3 lines for posting · AED 277,400");
  await expect(rounds.getByRole("listitem").filter({ hasText: "STL-2026-0318" })).toContainText("Reversed before posting");
  await expect(rounds).toContainText("Superseded by the rebase: cleared lines post at posting approval.");
  await expect(page.getByRole("button", { name: "Reverse this settlement" })).toHaveCount(0);
});

test("the Executive reads the same deduction from Money trail, view only", async ({ page }) => {
  await page.goto("/?as=executive#/executive/money-trail/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Money trail" })).toBeVisible();
  await expect(page.getByText("View only")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Link DN-PG-2291/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Record the match/ })).toHaveCount(0);
  // story-06: the M1/M2 sentence addresses the person who can link; a view-only reader is told who links it.
  const link = page.getByRole("region", { name: "Link to the activity" });
  await expect(link).toContainText("The Claims Analyst links it (M1 in the one-account demo, D30).");
  await expect(link).not.toContainText("because you are also the current assignee");
});

test("an encoded record id round-trips through the hash route to the record screen", async ({ page }) => {
  await page.goto("/?as=claims#/claims/inbox/DN%2FNOPE");
  await expect(page.getByText("Deduction DN/NOPE was not found")).toBeVisible();
  await page.getByRole("link", { name: "Back to Deductions" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox$/);
});

for (const width of [1280, 390]) {
  test(`the deduction record fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
    await expect(page.getByText("AED 36,000 held for 3 stores")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
    // story-03: the header's action takes its own row on a narrow screen; it never covers the heading.
    const heading = await page.getByRole("heading", { level: 2, name: /DN-PG-2291 · Palmgate Hypermarkets/ }).boundingBox();
    const action = await page.locator("header").filter({ has: page.getByRole("heading", { level: 2 }) }).getByRole("button", { name: /^Draft dispute/ }).boundingBox();
    if (heading === null || action === null) throw new Error("heading or action not laid out");
    const overlaps = heading.x < action.x + action.width && action.x < heading.x + heading.width && heading.y < action.y + action.height && action.y < heading.y + heading.height;
    expect(overlaps).toBe(false);
    expect(heading.height).toBeLessThan(60);
  });
}
