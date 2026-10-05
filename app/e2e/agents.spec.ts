import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

const AGENTS = ["Claim Intake", "Exception Queue Worker", "Straight-Through Settler", "Principal Reporter", "Next-Cycle Planner", "Budget Guardian", "Evidence Chaser", "Deadline Shepherd"];
const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const runs = (page: Page, name: string) => card(page, name).locator("ol > li");

async function openConsole(page: Page): Promise<void> {
  await page.goto("/?as=admin#/admin/agents");
  await expect(page.getByRole("heading", { level: 3, name: "Deadline Shepherd" })).toBeVisible();
}

// The Admin's Agent console (★ side trip, EXPERIENCE §4.9): the eight agents on the demo data, each with its policy,
// its runs as stored records and Run now; the kill switch; Undo only where the services will do it.
test("Agent console · eight agents, the kill switch, Run now on the Evidence Chaser and Undo on a supported run", async ({ page }) => {
  const errors = trackErrors(page);
  await openConsole(page);
  for (const name of AGENTS) await expect(card(page, name).getByRole("heading", { level: 3, name })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(8);
  // Honest tags: the Settler is Rules and only clears lines for posting (D29, D55: it never posts); Claim Intake is AI + rules
  // and never moves money.
  await expect(card(page, "Straight-Through Settler")).toContainText("Rules");
  await expect(card(page, "Straight-Through Settler")).toContainText("Clears lines for posting, by rules only; never posts");
  await expect(card(page, "Straight-Through Settler")).not.toContainText(/settled \d|Drafted credit note|Queued the ERP/i);
  await expect(card(page, "Claim Intake")).toContainText("AI + rules");
  await expect(card(page, "Claim Intake")).toContainText("Never moves money");
  await expect(page.getByRole("region", { name: "Agent figures" })).toContainText("8 of 8");

  // The kill switch: off, Run now disabled, then back on.
  const settler = card(page, "Straight-Through Settler");
  const power = settler.getByRole("switch", { name: "Straight-Through Settler", exact: true });
  await expect(power).toHaveAttribute("aria-checked", "true");
  await power.click();
  await expect(power).toHaveAttribute("aria-checked", "false");
  await expect(settler).toContainText("Switched off");
  await expect(settler.getByRole("button", { name: "Run now" })).toBeDisabled();
  await expect(page.getByRole("region", { name: "Agent figures" })).toContainText("7 of 8");
  await power.click();
  await expect(power).toHaveAttribute("aria-checked", "true");
  await expect(settler.getByRole("button", { name: "Run now" })).toBeEnabled();
  await expect(page.getByRole("region", { name: "Agent figures" })).toContainText("8 of 8");

  // Run now on the Evidence Chaser: a new run appears on top, naming the store it acted on.
  const chaser = card(page, "Evidence Chaser");
  await expect(runs(page, "Evidence Chaser")).toHaveCount(2);
  await chaser.getByRole("button", { name: "Run now" }).click();
  await expect(chaser.getByRole("status")).toHaveText("Checked 2 activities in market: planned 1 visit. 1 run logged.");
  await expect(runs(page, "Evidence Chaser")).toHaveCount(3);
  const newest = runs(page, "Evidence Chaser").first();
  await expect(newest).toContainText("Run now");
  await expect(newest).toContainText("Palmgate Deira: The visit is done but its photo is not proof yet.");
  await expect(newest).not.toContainText("st-pg-");
  await expect(newest.getByRole("button", { name: /^Undo/ })).toHaveCount(0);

  // Undo on a supported run: the Principal Reporter drafts packs from posted rounds (rebase T3.4b, D54: 0137 and 0145 have
  // pre-rebase rounds posted and no pack; 0144 and 0147's overnight sets were reversed before posting); discarding one marks the run undone.
  const reporter = card(page, "Principal Reporter");
  await reporter.getByRole("button", { name: "Run now" }).click();
  await expect(reporter.getByRole("status")).toHaveText("Checked 2 ended activities with a posted round: drafted 2 claim packs. 2 runs logged.");
  const drafted = runs(page, "Principal Reporter").first();
  await expect(drafted).toContainText("Souqline Summer Bulk has ended with AED 90,000 posted in 1 round.");
  await drafted.getByRole("button", { name: "Undo: discard the draft" }).click();
  await expect(drafted).toContainText("Undone");
  await expect(drafted.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  await expect(reporter.getByRole("definition").filter({ hasText: "1 of 6 actions" })).toBeVisible();
  // A seeded intake whose claim already has decisions offers no Undo (the services would refuse it).
  await expect(runs(page, "Claim Intake").first().getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  await expect(runs(page, "Claim Intake").first()).toContainText("Its lines already have decisions.");
  expect(errors).toEqual([]);
});

// D55 at the gate (T3.5): the Settler's overnight runs cleared lines for posting and posted nothing (no credit note, no
// ERP queue); Undo on the newest (DF-CLM-0615, unlinked at matching) reopens its line.
test("Agent console · the Settler's overnight runs cleared lines for posting, and Undo reopens them", async ({ page }) => {
  const errors = trackErrors(page);
  await openConsole(page);
  const settlerRuns = runs(page, "Straight-Through Settler");
  await expect(settlerRuns.first()).toContainText("Cleared AED 40,800 for posting straight through");
  await expect(card(page, "Straight-Through Settler").locator("ol")).not.toContainText(/Settled|credit note|Queued the ERP/);
  await settlerRuns.first().getByRole("button", { name: "Undo: reopen the cleared lines" }).click();
  await expect(settlerRuns.first()).toContainText("Undone");
  await expect(settlerRuns.first().getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Agent console · a policy edit is saved through the services and read back", async ({ page }) => {
  await openConsole(page);
  const settler = card(page, "Straight-Through Settler");
  const limit = settler.getByLabel("Value limit per line");
  await expect(limit).toHaveValue("150000");
  await limit.fill("120000");
  await settler.getByRole("button", { name: "Save policy" }).click();
  await expect(settler).toContainText("Saved to the demo data");
  await page.reload();
  await expect(card(page, "Straight-Through Settler").getByLabel("Value limit per line")).toHaveValue("120000");
  // The Guardian's warn share is the envelope threshold every screen reads (one source): a warn above the hold is refused in the form.
  const guardian = card(page, "Budget Guardian");
  await guardian.getByLabel("Warns from").fill("120");
  await expect(guardian).toContainText("The warning must come at or before the hold.");
  await expect(guardian.getByRole("button", { name: "Save policy" })).toBeDisabled();
});

for (const width of [1280, 390]) {
  test(`the Agent console fits a ${width}px screen with no console errors`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width, height: 900 });
    await openConsole(page);
    await card(page, "Evidence Chaser").getByRole("button", { name: "Run now" }).click();
    await expect(card(page, "Evidence Chaser").getByRole("status")).toBeVisible();
    await runs(page, "Evidence Chaser").first().getByText("What it did").click();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
    expect(errors).toEqual([]);
  });
}
