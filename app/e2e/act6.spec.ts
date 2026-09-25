import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

const step = (page: Page, title: string) => page.getByRole("region", { name: title });
async function next(page: Page, label: string): Promise<void> {
  await page.getByRole("navigation", { name: "Step navigation" }).getByRole("link", { name: `Next: ${label}` }).click();
}

// Act 6 · "Build it right the first time": Rania opens the Next-Cycle Planner's draft from the review, walks the builder,
// fixes what the bounce predictor flags and submits; the authority matrix routes 610K to funds, then the General Manager.
test("Act 6 · Trade Marketing builds Ramadan Hydration 2027 from the agent draft, fixes the bounce flags and submits it to funds approval", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/reviews");
  await page.getByRole("link", { name: "Open next-cycle draft" }).click();
  await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007$/);

  // 1 · Proposal: the three parties, the agreement not yet recorded, the planner's stored run.
  const proposal = step(page, "Step 1 of 6: Proposal");
  await expect(proposal.getByRole("list", { name: "The three parties to the proposal" })).toContainText("Faisal Qureshi");
  await expect(proposal).toContainText("Not agreed yet");
  await expect(proposal).toContainText("confidence 81% at the time of the run");
  await next(page, "Scope");

  // 2 · Scope: 14 Palmgate stores; the two without a target stand out.
  const scope = step(page, "Step 2 of 6: Scope");
  await expect(scope).toContainText("Stores in scope · 14");
  await expect(scope.getByRole("region", { name: "Al Ain, 1 store" })).toContainText("No sell-out target");
  await expect(scope.getByRole("region", { name: "Ras Al Khaimah, 1 store" })).toContainText("No sell-out target");
  await next(page, "Mechanics & lines");

  // 3 · Mechanics & lines: the planner's mix, each with its reason, ≈ AED 610,000.
  const lines = step(page, "Step 3 of 6: Mechanics & lines");
  await expect(lines).toContainText("at the time of the run");
  const mix = lines.getByRole("list", { name: "Mechanic mix, each with its reason" });
  for (const literal of ["Display support outperformed price-off at hypermarkets", "AED 252,000", "A lighter price-off protects margin", "AED 198,000", "An iftar bundle targets the evening basket", "AED 160,000", "AED 610,000"]) {
    await expect(mix).toContainText(literal);
  }
  await expect(lines.getByRole("region", { name: "Display lines" }).getByLabel("Sell-out target in cases for Al Ain")).toHaveValue("");
  await next(page, "Forecast & P&L");

  // 4 · Forecast & P&L: a range with its drivers; weather is a demo value; ROI shown honestly.
  const forecast = step(page, "Step 4 of 6: Forecast & P&L");
  const figures = forecast.getByRole("region", { name: "Forecast figures" });
  for (const literal of ["22,191", "From the same 5 weeks last year", "8,059–12,526", "Point 10,293 cases", "−72.41%"]) await expect(figures).toContainText(literal);
  const drivers = forecast.getByRole("region", { name: "What moves the range" });
  await expect(drivers).toContainText("Season");
  await expect(drivers).toContainText("+14.69%");
  await expect(drivers).toContainText("Last cycle");
  await expect(drivers.getByRole("listitem").filter({ hasText: "Weather" })).toContainText("Demo value");
  await expect(forecast.getByRole("figure", { name: "Forecast margin return on a diverging axis" })).toContainText("−72.41%");
  await next(page, "Budget check");

  // 5 · Budget check: the live envelope bar goes to 97%; the Guardian proposes AED 40,000 from the Dunefresh flyer.
  const budget = step(page, "Step 5 of 6: Budget check");
  await expect(budget).toContainText("AED 1,720,000 → AED 2,330,000");
  await expect(budget).toContainText("97% · attention");
  const live = budget.getByRole("region", { name: "Checked now" });
  await expect(live).toContainText("Move AED 40,000 from PRM-2026-0158-L12");
  await expect(live).toContainText("95.4%, below 96%");
  const record = budget.getByRole("region", { name: "Agent record" });
  await expect(record).toContainText("at the time of the run");
  await expect(record).toContainText("AR-BG-PRM-2027-0007");
  await expect(record).toContainText("Live check agrees");
  await next(page, "Review & submit");

  // 6 · Review & submit: the bounce predictor (Rules) blocks on Al Ain, Ras Al Khaimah and the agreement.
  const review = step(page, "Step 6 of 6: Review & submit");
  const checklist = review.getByRole("list", { name: "Bounce checklist" });
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate Al Ain has no sell-out target" })).toContainText("Blocking");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate Ras Al Khaimah has no sell-out target" })).toContainText("Blocking");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Three-party agreement not recorded" })).toContainText("Blocking");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate's slots not committed" })).toContainText("Advisory");
  const submit = review.getByRole("button", { name: "Submit for funds approval · AED 610,000" });
  await expect(submit).toBeDisabled();

  // Fixed in place: the two targets and the agreement date (today, through dubaiDayStart), one save.
  await review.getByLabel("Sell-out target for Palmgate Al Ain, cases").fill("600");
  await review.getByLabel("Sell-out target for Palmgate Ras Al Khaimah, cases").fill("600");
  await expect(review.getByLabel("Three-party agreement date")).toHaveValue("2026-09-24");
  await review.getByRole("button", { name: "Save fixes" }).click();
  await expect(review.getByText(/Saved to the demo data/)).toBeVisible();
  await expect(checklist).not.toContainText("Blocking");
  await expect(checklist).toContainText("Every display store has a sell-out target");
  await expect(checklist).toContainText("Three-party agreement recorded");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate's slots not committed" })).toContainText("Advisory");

  // Submit: to funds approval; 610K is above AED 500,000, so authority level 2, the General Manager, follows.
  await submit.click();
  const sent = review.getByRole("region", { name: "Submitted" });
  await expect(sent).toContainText("Sent to funds approval");
  await expect(sent).toContainText("Arjun Menon decides the funds step, then Tariq Al Mansoori at authority level 2, General Manager");
  const route = review.getByRole("list", { name: "Approval route" });
  await expect(route.getByRole("listitem").filter({ hasText: "Funds approval" })).toContainText("Now");
  await expect(route.getByRole("listitem").filter({ hasText: "Authority approval · level 2" })).toContainText("Tariq Al Mansoori · General Manager");
  await expect(route).toContainText("AED 610,000 is above AED 500,000, so the General Manager decides");
  await expect(page.getByRole("complementary", { name: "Plan summary" })).toContainText("97%");

  // With the agent draft submitted, New promotion lists the drafts still in progress.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "New promotion" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Drafts in progress" })).toBeVisible();
  await expect(page.getByRole("grid", { name: "Drafts in progress" })).toContainText("Ramadan Wellness 2027");
  await expect(page.getByRole("grid", { name: "Drafts in progress" })).not.toContainText("Ramadan Hydration 2027");
  expect(errors).toEqual([]);
});

test("a line edit saves through updateDraft and the live figures follow", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=lines");
  await page.getByLabel("cases for Orange 1.5L").fill("16800");
  const bar = page.getByRole("region", { name: "Unsaved line changes" });
  await expect(bar).toContainText("1 line changed · AED 628,000 (+AED 18,000)");
  await expect(bar).toContainText("Envelope with this change: 97.8% of AED 2.4M");
  await bar.getByRole("button", { name: "Save lines" }).click();
  await expect(bar.getByText(/Saved to the demo data/)).toBeVisible();
  const summary = page.getByRole("complementary", { name: "Plan summary" });
  await expect(summary).toContainText("AED 628,000");
  await expect(summary).toContainText("98%");
  await expect(page.getByRole("list", { name: "Mechanic mix, each with its reason" })).toContainText("planner: AED 198,000");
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
