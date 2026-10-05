import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

const step = (page: Page, title: string) => page.getByRole("region", { name: title });
async function next(page: Page, label: string): Promise<void> {
  await page.getByRole("navigation", { name: "Step navigation" }).getByRole("link", { name: `Next: ${label}` }).click();
}

// Act 6 on the new spine · "Build it right the first time": Rania opens the Next-Cycle Planner's draft as a trade
// activity (seasonal festival, Palmgate at chain level, Halden co-funding 60%), walks the builder, fixes what the bounce
// predictor flags (two stores without targets and a line tagged with another principal's brand), reads who will approve
// by name and why, and submits: under Governed it routes to funds review, then levels 1 to 4, then Halden.
test("Act 6 · Trade Marketing builds Ramadan Hydration 2027 as a trade activity, fixes the bounce flags and submits it to funds review with a named route", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/reviews");
  await page.getByRole("link", { name: "Open next-cycle draft" }).click();
  await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007$/);

  // 1 · Activity: the PG Trade Activity fields, the three parties, the planner's stored run.
  const activity = step(page, "Step 1 of 6: Activity");
  const panel = activity.getByRole("region", { name: "Trade activity" });
  await expect(panel.getByLabel("Activity type")).toHaveValue("at-seasonal");
  await expect(panel.getByLabel("Principal co-funding, %")).toHaveValue("60");
  await expect(panel.getByRole("radio", { name: "Chain level" })).toBeChecked();
  await expect(panel.getByLabel("Principal reference")).toHaveValue("HAL-2027-0007");
  const facts = panel.locator('dl[aria-label="Activity facts"]');
  for (const literal of ["Post-approval", "Portal", "AED 640,500", "Readiness and Review"]) await expect(facts).toContainText(literal);
  await expect(activity.getByRole("list", { name: "The three parties to the proposal" })).toContainText("Faisal Qureshi");
  await expect(activity).toContainText("Principal approves after the levels");
  await expect(activity).toContainText("confidence 81% at the time of the run");
  await next(page, "Scope");

  // 2 · Scope: 14 Palmgate stores; the two without a target stand out.
  const scope = step(page, "Step 2 of 6: Scope");
  await expect(scope).toContainText("Stores in scope · 14");
  await expect(scope.getByRole("region", { name: "Al Ain, 1 store" })).toContainText("No sell-out target");
  await expect(scope.getByRole("region", { name: "Ras Al Khaimah, 1 store" })).toContainText("No sell-out target");
  await next(page, "Mechanics & lines");

  // 3 · Mechanics & lines: the planner's mix, ≈ AED 610,000; lines carry their type and tax; L1 carries the crisps brand.
  const lines = step(page, "Step 3 of 6: Mechanics & lines");
  const mix = lines.getByRole("list", { name: "Mechanic mix, each with its reason" });
  for (const literal of ["Display support outperformed price-off at hypermarkets", "AED 252,000", "AED 198,000", "AED 160,000", "AED 610,000"]) await expect(mix).toContainText(literal);
  const display = lines.getByRole("region", { name: "Display lines" });
  await expect(display).toContainText("Brand: Orchardline Crisps, another principal's");
  await expect(display).toContainText("Quantity");
  await expect(display).toContainText("5% tax");
  await next(page, "Forecast & P&L");

  // 4 · Forecast & P&L and 5 · Budget check: unchanged numbers (envelope at 97%, the Guardian's AED 40,000).
  const figures = step(page, "Step 4 of 6: Forecast & P&L").getByRole("region", { name: "Forecast figures" });
  for (const literal of ["22,191", "8,059–12,526", "−72.41%"]) await expect(figures).toContainText(literal);
  await next(page, "Budget check");
  const budget = step(page, "Step 5 of 6: Budget check");
  await expect(budget).toContainText("97% · attention");
  await expect(budget.getByRole("region", { name: "Checked now" })).toContainText("Move AED 40,000 from PRM-2026-0158-L12");
  await expect(budget.getByRole("region", { name: "Checked now" })).toContainText("95.4%, below 96%");
  await next(page, "Review & submit");

  // 6 · Review & submit: the bounce predictor blocks on the two stores and the crisps line; no pre-plan agreement for Halden.
  const review = step(page, "Step 6 of 6: Review & submit");
  const checklist = review.getByRole("list", { name: "Bounce checklist" });
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate Al Ain has no sell-out target" })).toContainText("Blocking");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate Ras Al Khaimah has no sell-out target" })).toContainText("Blocking");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Line L1: Orchardline Crisps is not a brand of this activity's principal." })).toContainText("Blocking");
  await expect(checklist.getByRole("listitem").filter({ hasText: "No pre-plan agreement needed" })).toContainText("Passes");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Co-funding 60% by Halden Beverages" })).toContainText("Passes");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Routing resolved: 4 levels named, segregation of duties clean" })).toContainText("Passes");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate's slots not committed" })).toContainText("Advisory");

  // Who will approve, live, with names and why.
  const route = review.getByRole("list", { name: "Approval route" });
  await expect(route.getByRole("listitem").filter({ hasText: "Funds review" })).toContainText("the envelope is at 97.1% with this plan");
  await expect(route.getByRole("listitem").filter({ hasText: "Level 1" })).toContainText("Farah Mansour · Key Account Lead");
  await expect(route.getByRole("listitem").filter({ hasText: "Level 2" })).toContainText("Khalid Nasser · Sales Manager");
  await expect(route.getByRole("listitem").filter({ hasText: "Level 3" })).toContainText("Nadia Khoury · Sales Unit Head");
  const l4 = route.getByRole("listitem").filter({ hasText: "Level 4" });
  await expect(l4).toContainText("Tariq Al Mansoori · Commercial Director");
  await expect(l4).toContainText("Level 4 required below full principal funding; Level 4 required above 500,000");
  await expect(route.getByRole("listitem").filter({ hasText: "Principal approval" })).toContainText("Daniel Brooks · Halden Beverages");
  const submit = review.getByRole("button", { name: "Submit · AED 610,000" });
  await expect(submit).toBeDisabled();

  // Fixed in place: the two targets; the same save re-tags L1 with Halden Chill.
  await expect(review.getByRole("region", { name: "Brands on the lines" })).toContainText("Line L1 carries Orchardline Crisps, another principal's brand. Saving the fixes re-tags it with Halden Chill.");
  await review.getByLabel("Sell-out target for Palmgate Al Ain, cases").fill("600");
  await review.getByLabel("Sell-out target for Palmgate Ras Al Khaimah, cases").fill("600");
  await review.getByRole("button", { name: "Save fixes" }).click();
  await expect(review.getByText(/Saved to the demo data/).first()).toBeVisible();
  await expect(checklist).not.toContainText("Blocking");
  await expect(checklist).toContainText("Every line's brand belongs to Halden Beverages");
  await expect(checklist).toContainText("Every display store has a sell-out target");

  // Submit: routing runs in this session and freezes the routing of record.
  await expect(review.getByRole("region", { name: "Submit" })).toContainText("Acting as Rania Aziz");
  await submit.click();
  const sent = review.getByRole("region", { name: "Submitted" });
  await expect(sent).toContainText("Sent to funds review");
  await expect(sent).toContainText("Arjun Menon decides funds review, then Farah Mansour (Key Account Lead), Khalid Nasser (Sales Manager), Nadia Khoury (Sales Unit Head), Tariq Al Mansoori (Commercial Director), Daniel Brooks (principal approval for Halden Beverages)");
  await expect(review.getByRole("region", { name: "Where it is now" }).getByRole("listitem").filter({ hasText: "Funds review" })).toContainText("Now");
  await expect(page.getByRole("complementary", { name: "Plan summary" })).toContainText("97%");

  // With the agent draft submitted, New promotion lists the drafts still in progress.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "New promotion" }).click();
  await expect(page.getByRole("grid", { name: "Drafts in progress" })).toContainText("Ramadan Wellness 2027");
  await expect(page.getByRole("grid", { name: "Drafts in progress" })).not.toContainText("Ramadan Hydration 2027");
  expect(errors).toEqual([]);
});

test("the activity fields save through the services and the live route follows: no co-funding, no principal step", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007");
  const panel = page.getByRole("region", { name: "Trade activity" });
  await panel.getByLabel("Principal co-funding, %").fill("0");
  await panel.getByRole("button", { name: "Save activity" }).click();
  await expect(panel.getByText(/Saved to the demo data/)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Builder steps" })).toContainText("Seasonal festival · co-funding 0%");
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=review");
  const route = page.getByRole("list", { name: "Approval route" });
  await expect(route.getByRole("listitem").filter({ hasText: "Level 4" })).toContainText("Level 4 required above 500,000");
  await expect(route).not.toContainText("Principal approval");
  await expect(page.getByRole("complementary", { name: "Plan summary" })).toContainText("Funds · 4 levels");
  expect(errors).toEqual([]);
});

test("a lump-sum line adds one amount with its tax, and a line edit saves and the live figures follow", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=lines");
  await page.getByLabel("cases for Orange 1.5L").fill("16800");
  const bar = page.getByRole("region", { name: "Unsaved line changes" });
  await expect(bar).toContainText("1 line changed · AED 628,000 (+AED 18,000)");
  await expect(bar).toContainText("Envelope with this change: 97.8% of AED 2.4M");
  await bar.getByRole("button", { name: "Save lines" }).click();
  await expect(bar.getByText(/Saved to the demo data/)).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Plan summary" })).toContainText("AED 628,000");

  const lump = page.getByRole("region", { name: "Add a lump-sum line" });
  await lump.getByLabel("Mechanic").selectOption({ label: "Sampling" });
  await lump.getByLabel("Description").fill("Iftar tent at the flagship store");
  await lump.getByLabel("Amount, AED").fill("20000");
  await lump.getByRole("button", { name: "Add line · AED 20,000" }).click();
  await expect(lump.getByText(/Saved to the demo data/)).toBeVisible();
  const sampling = page.getByRole("region", { name: "Sampling lines" });
  await expect(sampling).toContainText("Iftar tent at the flagship store");
  await expect(sampling).toContainText("Lump-sum");
  await expect(page.getByRole("complementary", { name: "Plan summary" })).toContainText("AED 648,000");
  expect(errors).toEqual([]);
});

test("New promotion and the workspace's Review draft open the builder on the agent draft", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/workspace");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "New promotion" }).click();
  await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007$/);
  await expect(page.getByRole("heading", { level: 2, name: /Ramadan Hydration 2027 · PRM-2027-0007/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Workspace" }).click();
  await page.getByRole("article", { name: "Agent draft: Ramadan Hydration 2027" }).getByRole("link", { name: "Review draft" }).click();
  await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007$/);
  expect(errors).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`every builder step fits a ${width}px screen`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width, height: 900 });
    for (const key of ["proposal", "scope", "lines", "forecast", "budget", "review"]) {
      await page.goto(`/?as=trade#/trade/new/PRM-2027-0007?step=${key}`);
      await expect(page.getByRole("region", { name: /^Step \d of 6: / })).toBeVisible();
      await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
      expect({ key, ...(await expectFits(page)) }).toEqual({ key, overflowing: [], mainOverflows: false });
    }
    expect(errors).toEqual([]);
  });
}
