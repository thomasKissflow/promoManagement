import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { acceptRamadanTerms, approveRamadan, expectProofOnTheLine, submitRamadan } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

const SENTENCE = "12 of 14 stores verified; 1 price issue; 1 store not yet visited";

// Act 9 · "Proof at the shelf", on Ramadan Hydration 2027 (carry R-3): the presenter fast-forwards into the window,
// which writes the field activity that would have happened by then (labelled simulated). Joel's Today pins the
// Evidence Chaser's nudges; at Palmgate Al Barsha he photographs the gondola end (geofence computed at capture, AI photo
// check as a preview), logs "price tag is wrong" as an update and an exception, and completes the visit. Rania's
// Execution then reads the storyline sentence, and the cockpit shows Ramadan committed inside its envelope.
test("Act 9 · fast-forward into Ramadan, Joel captures Al Barsha on his phone, and Rania's live status reads the storyline sentence", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  await submitRamadan(page);
  await approveRamadan(page);
  await acceptRamadanTerms(page);

  // Joel's phone. The presenter control sits on Today; the demo clock is labelled once it moves.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=field#/field/today");
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveCount(0);
  const presenter = page.getByRole("region", { name: "Presenter: demo clock" });
  await expect(presenter).toContainText("Palmgate Al Barsha stays as today's visit; Palmgate Mirdif has no visit yet.");
  await presenter.getByRole("button", { name: "Fast-forward to 4 Mar 2027" }).click();
  // Into execution on the activity's own steps (rebase T3.4-09): readiness confirmed on the start date for its holder of
  // record, labelled, never a legacy advance; then the simulated field activity.
  await expect(presenter).toContainText("Into execution on the activity's own steps: Readiness confirmed for Faisal Qureshi on the start date (presenter fast-forward).");
  await expect(presenter).toContainText("Simulated field activity written: 12 verified shelf photos, 14 visits planned.");
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveText("Demo clock: fast-forwarded to 4 Mar 2027");

  // Today: the Chaser's nudges pinned on top, by store name; then the route, Deira done this morning, Al Barsha to do.
  const chaser = page.getByRole("region", { name: "Evidence Chaser" });
  await expect(chaser).toContainText("Evidence Chaser· Rules");
  const nudges = chaser.getByRole("list", { name: "Nudges" }).getByRole("listitem");
  await expect(nudges).toHaveCount(2);
  await expect(nudges.nth(0)).toContainText("Palmgate Al Barsha");
  await expect(nudges.nth(0)).toContainText("Visit due today and no photo yet.");
  await expect(nudges.nth(1)).toContainText("Palmgate Mirdif");
  await expect(nudges.nth(1)).toContainText("The window closes in 5 days.");
  await expect(nudges.nth(1)).toContainText("Visit planned 5 Mar 2027, 10:00");
  await expect(chaser).not.toContainText("st-pg-");
  const route = page.getByRole("region", { name: "Today's visits" });
  await expect(route.getByRole("listitem").filter({ hasText: "Palmgate Deira" }).first()).toContainText("Done");
  await expect(route).toContainText("Simulated field activity");
  await expect(route.getByRole("list", { name: "Tasks at Palmgate Al Barsha" })).toContainText("Promo price on the tags: Orange 1.5L, Lemon Mint 1.5L, Apple 1.5L");
  await expect(page.getByRole("region", { name: "Coming up" })).toContainText("Palmgate Mirdif");
  expect({ at: "today", ...(await expectFits(page)) }).toEqual({ at: "today", overflowing: [], mainOverflows: false });

  // The visit at Palmgate Al Barsha.
  await route.getByRole("link", { name: "Start the visit" }).click();
  await expect(page).toHaveURL(/#\/field\/capture\/VS-2027-0007-al-barsha$/);
  await expect(page.getByRole("heading", { level: 2, name: "Palmgate Al Barsha" })).toBeVisible();
  const checklist = page.getByRole("region", { name: "Checklist" });
  await checklist.getByLabel("Gondola end built with the Halden Chill range").check();
  await checklist.getByLabel("Promo price on the tags: Orange 1.5L, Lemon Mint 1.5L, Apple 1.5L").check();
  await checklist.getByLabel("Free goods on display: Mango 1L").check();
  await expect(page.getByRole("button", { name: "Complete visit" })).toBeDisabled();

  // The photo: geofence computed at capture from the demo location (the browser has not shared one), AI check as a preview.
  const photo = page.getByRole("region", { name: "Shelf photo" });
  await expect(photo.getByLabel("Take a shelf photo")).toHaveAttribute("capture", "environment");
  await photo.getByRole("button", { name: "Use illustrative photo" }).click();
  await expect(photo).toContainText(/At Palmgate Al Barsha: \d+ m from the store, inside the 150 m geofence \(demo location\)/);
  const ai = photo.getByRole("region", { name: "AI: AI photo check" });
  await expect(ai.getByRole("list", { name: "AI verdicts" }).getByRole("listitem")).toHaveText(["Display present", "4 of 5 promoted SKUs visible", "Price tag shows the old price"]);
  await expect(ai).toContainText("AI not used: AI calls are stubbed in this test run");
  await photo.getByRole("button", { name: "Save photo" }).click();
  await expect(photo).toContainText("Saved to the demo data");
  await expect(photo.getByRole("figure")).toContainText("Old price tag");
  await expect(photo.getByRole("figure")).toContainText("SKUs 4/5");
  await expect(photo.getByRole("figure")).toContainText("At the store");
  await expect(checklist.getByLabel(/Shelf photo taken at the store/)).toBeChecked();

  // The update, typed: with the model stubbed, voice is off and rules read the typed words (the voice update with the model
  // is ai-final.spec.ts): it becomes an execution update and an exception, the price issue.
  const update = page.getByRole("region", { name: "Update" });
  await expect(update.getByRole("button", { name: "Speak" })).toBeDisabled();
  await expect(update).toContainText("AI · voice update");
  await expect(update).toContainText("Voice needs the model (AI calls are stubbed in this test run). Type the update: rules read it.");
  await update.getByLabel("What did you find?").fill("Price tag is wrong, store manager will fix by 4 pm");
  await expect(update.getByLabel("What this update becomes")).toContainText("An exception: price issue at Palmgate Al Barsha, store manager to fix by 16:00 today");
  await update.getByRole("button", { name: "Log update and raise the price issue" }).click();
  const logged = update.getByRole("list", { name: "Updates from this visit" });
  await expect(logged).toContainText("Price tag is wrong, store manager will fix by 4 pm");
  await expect(logged).toContainText("Execution update");
  await expect(logged).toContainText("Exception: price issue · fix by 16:00");
  expect({ at: "capture", ...(await expectFits(page)) }).toEqual({ at: "capture", overflowing: [], mainOverflows: false });

  // Complete: the phone shows the live status Rania now sees.
  await page.getByRole("button", { name: "Complete visit" }).click();
  const done = page.getByRole("region", { name: "Visit complete" });
  await expect(done).toContainText(SENTENCE);
  expect({ at: "complete", ...(await expectFits(page)) }).toEqual({ at: "complete", overflowing: [], mainOverflows: false });

  // Rania's Execution, on a desktop: the exact sentence from the rules engine, Joel's words on the issue, the Chaser's nudge.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?as=trade#/trade/execution");
  const rh = page.getByRole("article", { name: "Execution: Ramadan Hydration 2027" });
  await expect(rh.getByTestId("live-status")).toHaveText(SENTENCE);
  await expect(rh).toContainText("12 of 14 stores verified");
  await expect(rh).toContainText("12 simulated photos");
  const shelfPhotos = rh.getByRole("region", { name: "Latest shelf photos" });
  await expect(shelfPhotos).toContainText("Simulated field activity");
  // Simulated field activity is a rules check, never faked AI: no "AI photo check" chip on these photos (Fix 2).
  await expect(shelfPhotos).not.toContainText("AI photo check");
  await expect(shelfPhotos.getByText("Rules check").first()).toBeVisible();
  const issues = rh.getByRole("list", { name: "Open issues on Ramadan Hydration 2027" });
  await expect(issues.getByRole("listitem").nth(0)).toContainText("Palmgate Al Barsha");
  await expect(issues.getByRole("listitem").nth(0)).toContainText("Price tag wrong");
  await expect(issues.getByRole("listitem").nth(0)).toContainText("Price tag is wrong, store manager will fix by 4 pm");
  await expect(issues.getByRole("listitem").nth(0)).toContainText("Joel Fernandes · 4 Mar 2027, 10:40 · exception raised, store manager to fix by 16:00");
  await expect(issues.getByRole("listitem").nth(1)).toContainText("Palmgate Mirdif");
  await expect(issues.getByRole("listitem").nth(1)).toContainText("Visit planned 5 Mar 2027, 10:00");
  const chase = rh.getByRole("list", { name: "Evidence Chaser nudges" });
  await expect(chase).toContainText("Palmgate Mirdif: The window closes in 5 days.");
  await expect(chase).not.toContainText("st-pg-");
  await expect(rh.getByLabel("Stores for Ramadan Hydration 2027: 12 verified, 1 issue, 1 not yet visited")).toBeVisible();
  // The in-house store map (Phase 9 lite): shape and colour per state, and the legend in words.
  const map = rh.getByRole("figure", { name: "Store map: Ramadan Hydration 2027" });
  await expect(map.getByRole("img", { name: /Store map: Ramadan Hydration 2027/ })).toBeVisible();
  await expect(map.getByRole("list", { name: /^Stores for Ramadan Hydration 2027/ }).getByRole("listitem")).toHaveText(["12 verified", "1 issue", "1 not yet visited"]);
  await expect(rh.getByRole("region", { name: "Dubai: 6 of 8 verified" })).toContainText("Al Barsha");
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveText("Demo clock: fast-forwarded to 4 Mar 2027");
  expect({ at: "execution", ...(await expectFits(page)) }).toEqual({ at: "execution", overflowing: [], mainOverflows: false });
  // The proof lands on the activity line in Execution & proof (design v2 §8.2 Act 9): Ramadan is in execution on the spine.
  await page.goto("/?as=trade#/trade/execution/PRM-2027-0007");
  await expectProofOnTheLine(page);
  await expect(page.locator("main")).toContainText("Execution: current stage");
  expect({ at: "proof-record", ...(await expectFits(page)) }).toEqual({ at: "proof-record", overflowing: [], mainOverflows: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await expectProofOnTheLine(page);
  expect({ at: "proof-record-390", ...(await expectFits(page)) }).toEqual({ at: "proof-record-390", overflowing: [], mainOverflows: false });
  await page.goto("/?as=trade#/trade/execution");
  await expect(rh.getByTestId("live-status")).toHaveText(SENTENCE);
  expect({ at: "execution-390", ...(await expectFits(page)) }).toEqual({ at: "execution-390", overflowing: [], mainOverflows: false });
  await page.setViewportSize({ width: 1280, height: 900 });

  // Close: the cockpit shows the new promotion committed inside the Halden FY27 H1 envelope (72% before the demo).
  await page.goto("/?as=executive#/executive/cockpit");
  const halden = page.getByRole("region", { name: "Halden Beverages" });
  await expect(halden.getByRole("img", { name: /^Halden FY27 H1 Support: .*Committed/ })).toBeVisible();
  await expect(halden).toContainText("97% of AED 2.4M");

  // Fix 1 regression: panels keyed off real time, not the fast-forwarded clock, must not go blank after Act 9.
  const overnight = page.getByRole("region", { name: "Overnight agent work" });
  await expect(overnight).toContainText("Claim Intake read 6 deductions");
  await expect(overnight).toContainText("Straight-Through Settler cleared 9 lines for posting (AED 486K)");
  const overClaimed = page.getByRole("region", { name: "Over-claimed by retailer, last 90 days" });
  await expect(overClaimed).not.toContainText("No over-claims in the last 90 days");
  await expect(overClaimed).toContainText("Palmgate Hypermarkets");
  await expect(overClaimed).toContainText("AED 69,000");
  const leakage = page.getByRole("region", { name: "Leakage caught per month" });
  await expect(leakage.getByText(/^AED [1-9]/).first()).toBeVisible();

  // The demo-clock label carries its own reset, so the presenter can get back to real time from any screen.
  const clockBar = page.getByRole("status", { name: "Demo clock" });
  await expect(clockBar).toHaveText("Demo clock: fast-forwarded to 4 Mar 2027");
  await page.getByRole("button", { name: "Back to real time" }).click();
  await expect(clockBar).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("Today and Capture fit a 390px phone and Execution fits 1280 and 390 on the seed", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/?as=field#/field/today", "/?as=field#/field/capture", "/?as=field#/field/capture/VS-2026-0149-deira", "/?as=trade#/trade/execution"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
    await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
    expect({ path, ...(await expectFits(page)) }).toEqual({ path, overflowing: [], mainOverflows: false });
  }
  await page.goto("/?as=field#/field/today");
  await expect(page.getByRole("region", { name: "Evidence Chaser" }).getByRole("listitem").filter({ hasText: "Palmgate Mirdif" })).toContainText("Visit due today and no photo yet.");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?as=trade#/trade/execution");
  await expect(page.getByRole("article", { name: "Execution: Back to School Hair Care" }).getByTestId("live-status")).toHaveText(SENTENCE);
  await expect(page.getByRole("region", { name: "Presenter: demo clock" })).toContainText("is not approved yet");
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  expect(errors).toEqual([]);
});
