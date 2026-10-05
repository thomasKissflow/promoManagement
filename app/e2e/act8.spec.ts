import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { approveRamadan, fastForwardDemoClock, submitRamadan } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

const HOUR = 3_600_000;
/** Accepted at the design instant (24 Sep, 09:00), the window closes 27 Sep at 18:00: 81 hours on. */
const TO_REMINDER = 80 * HOUR;
const TO_LOCK = 81 * HOUR;

// Act 8 on the new spine · "Agreement and readiness", on Ramadan Hydration 2027 (carry R-3): approved through the four
// levels and Halden, Rania generates and sends the terms in Palmgate's format, which issues the agreement and moves the
// activity to the customer's acceptance (Palmgate is a portal account); Faisal accepts and commits the gondola ends, and
// readiness runs because the seasonal type requires it: the ERP stock check flags 2 stores short, a receipt 24 cases
// short triggers a re-dispatch, and the Deadline Shepherd reminds at T−1h and locks at the deadline.
test("Act 8 · the agreement issues with the terms, Faisal accepts on the portal, readiness flags 2 stores short, and the Shepherd reminds then locks", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await submitRamadan(page);
  await approveRamadan(page);

  // Trade Marketing: the approved plan waits for its terms; generate, check the bilingual document, send.
  await page.goto("/?as=trade#/trade/workspace");
  await page.getByRole("region", { name: "Trade terms to send" }).getByRole("link", { name: /Ramadan Hydration 2027/ }).click();
  await expect(page).toHaveURL(/#\/trade\/promotions\/PRM-2027-0007\?tab=terms$/);
  const panel = page.getByRole("region", { name: "Trade terms" });
  await expect(panel.getByRole("article", { name: "Trade terms TT-2027-0007" })).toContainText("Preview from the approved plan");
  await panel.getByRole("button", { name: "Generate trade terms" }).click();
  const doc = panel.getByRole("article", { name: "Trade terms TT-2027-0007" });
  await expect(doc).toContainText("Draft");
  await expect(doc).toContainText("Supplier promotion terms");
  await expect(doc).toContainText("شروط العرض الترويجي للمورّد");
  await expect(doc).toContainText("AED 610,000");
  await expect(doc).toContainText("A gondola end in each of the 14 stores for 4 weeks from 8 Feb 2027");
  await expect(doc.locator('[lang="ar"][dir="rtl"]').first()).toBeVisible();
  await expect(doc).toContainText("من 8 فبراير 2027 إلى 9 مارس 2027");
  await expect(doc).toContainText("Arabic from the template · machine translation on request");
  await expect(panel).toContainText("Sending issues the agreement: the activity moves on to the customer's acceptance on its portal.");
  await panel.getByRole("button", { name: "Send to Palmgate Hypermarkets" }).click();
  await expect(panel).toContainText("waiting on Faisal Qureshi at Palmgate Hypermarkets");
  // Rebase T3.4b: Activity 360 draws the spine from PG Stage Map (D62); the current spine stage names its step.
  await expect(page.getByRole("list", { name: "Activity spine and flags" })).toContainText("Approved: current stage");
  await expect(page.getByRole("list", { name: "Activity spine and flags" })).toContainText("Customer acceptance");
  await page.getByRole("tab", { name: "Approvals" }).click();
  await expect(page.getByRole("region", { name: "On the activity spine" })).toContainText("Customer acceptance");
  await expect(page.getByRole("region", { name: "On the activity spine" })).toContainText("With Faisal Qureshi · customer account");

  // Faisal: the terms on his desk, then accept and commit the gondola ends.
  await page.goto("/?as=retail#/retail/desk");
  await page.getByRole("region", { name: "Terms to accept" }).getByRole("link", { name: /Ramadan Hydration 2027/ }).click();
  await expect(page).toHaveURL(/#\/retail\/terms\/TT-2027-0007$/);
  await expect(page.getByRole("article", { name: "Trade terms TT-2027-0007" })).toContainText("Sent");
  await page.getByLabel("Gondola-end slots you commit").fill("Gondola end in all 14 stores for the 4 weeks from 8 Feb 2027");
  await page.getByRole("button", { name: "Accept terms and commit slots" }).click();
  const accepted = page.getByRole("region", { name: "Terms accepted" });
  await expect(accepted).toContainText("Ramadan Hydration 2027 is Scheduled");
  await expect(accepted).toContainText("Order SO-2027-0007 recorded to the simulated ERP");
  await expect(accepted).toContainText("Store quantities for 14 stores are open until 27 Sep 2026, 18:00 Dubai time");
  await expect(page.getByRole("article", { name: "Trade terms TT-2027-0007" })).toContainText("Committed by Palmgate: Gondola end in all 14 stores for the 4 weeks from 8 Feb 2027");

  // Readiness: planned cases against ERP stock, exactly 2 stores short and flagged.
  await accepted.getByRole("link", { name: /Confirm store quantities/ }).click();
  await expect(page).toHaveURL(/#\/retail\/readiness\/PRM-2027-0007$/);
  const onSpine = page.getByRole("region", { name: "On the activity spine" });
  await expect(onSpine).toContainText("Readiness");
  await expect(onSpine.getByRole("button", { name: "Confirm ready: on to execution" })).toBeVisible();
  const stock = page.getByRole("region", { name: "Stock check" });
  await expect(stock).toContainText("2 stores short");
  await expect(stock.getByRole("listitem")).toHaveCount(2);
  await expect(stock).toContainText("Palmgate Al Ain");
  await expect(stock).toContainText("Palmgate Ras Al Khaimah");
  await expect(stock).toContainText("Simulated ERP");
  const shepherd = page.getByRole("region", { name: "Deadline Shepherd" });
  await expect(shepherd).toContainText("3 days 9 h left");
  await expect(shepherd).toContainText("14 stores have not confirmed quantities.");

  // Faisal confirms 13 stores and leaves Dubai Marina blank; a quantity is never blank and never below zero.
  const quantities = page.getByRole("region", { name: "Store quantities" });
  await quantities.getByLabel("Cases for Palmgate Deira").fill("-4");
  await expect(quantities.getByRole("button", { name: /Confirm quantities for/ })).toBeDisabled();
  await quantities.getByLabel("Cases for Palmgate Deira").fill("1200");
  await quantities.getByLabel("Cases for Palmgate Dubai Marina").fill("");
  await expect(quantities).toContainText("Palmgate Dubai Marina is left blank and stays open.");
  await quantities.getByRole("button", { name: "Confirm quantities for 13 stores" }).click();
  await expect(quantities.getByText(/Saved to the demo data/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Readiness figures" })).toContainText("13 of 14");
  await expect(shepherd).toContainText("1 store has not confirmed quantities.");

  // Receipt: Deira receives 24 cases short, which requests a re-dispatch.
  await quantities.getByRole("tab", { name: "2 · Confirm receipt" }).click();
  await quantities.getByLabel("Cases received at Palmgate Deira").fill("1176");
  await quantities.getByRole("button", { name: "Confirm receipt for 13 stores" }).click();
  const redispatch = page.getByRole("region", { name: "Re-dispatch" });
  await expect(redispatch).toContainText("Palmgate Deira received 1,176 of 1,200 cases: 24 cases short. Re-dispatch requested from Crescent Bay.");

  // Trade Marketing sees the plan Scheduled at readiness on the spine, with the Shepherd on the readiness tab.
  await page.goto("/?as=trade#/trade/promotions/PRM-2027-0007?tab=approvals");
  await expect(page.getByRole("region", { name: "On the activity spine" })).toContainText("Readiness");
  await expect(page.getByRole("region", { name: "Status moves" })).toContainText("Acting as Rania Aziz");
  await page.goto("/?as=trade#/trade/promotions/PRM-2027-0007?tab=readiness");
  await expect(page.getByRole("heading", { level: 2, name: /Ramadan Hydration 2027/ })).toBeVisible();
  await expect(page.getByText("Scheduled", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Activity spine and flags" })).toContainText("Approved: current stage");
  await expect(page.getByRole("list", { name: "Activity spine and flags" })).toContainText("(Readiness");

  // The demo clock fast-forwards to T−1h: the Shepherd reminds, on the desk and on Readiness.
  await fastForwardDemoClock(page, TO_REMINDER);
  await page.goto("/?as=retail#/retail/desk");
  const toConfirm = page.getByRole("region", { name: "Store quantities to confirm" });
  await expect(toConfirm).toContainText("Reminder · closes in 1 h");
  await expect(toConfirm).toContainText("Reminder: the window for Ramadan Hydration 2027 closes within the hour");
  await toConfirm.getByRole("link", { name: /Ramadan Hydration 2027/ }).click();
  await expect(page.getByRole("region", { name: "Deadline Shepherd" })).toContainText("Reminder: The window closes within 1 hour. 1 store has not confirmed quantities.");
  await expect(page.getByRole("region", { name: "Deadline Shepherd" })).toContainText("Demo clock fast-forwarded 3 days 8 h");

  // At 18:00 on 27 Sep the Shepherd locks the window and escalates Dubai Marina (tier A) to Trade Marketing, by name.
  await fastForwardDemoClock(page, TO_LOCK);
  const locked = page.getByRole("region", { name: "Deadline Shepherd" });
  await expect(locked).toContainText("Window locked");
  await expect(locked).toContainText("Window locked. 1 store has not confirmed quantities.");
  await expect(locked).toContainText("Palmgate Dubai Marina is a tier A store.");
  await expect(locked).toContainText("Escalated to Trade Marketing (Rania Aziz): Palmgate Dubai Marina is a tier A store and has not confirmed.");
  await expect(locked).not.toContainText("st-pg-");
  await page.getByRole("region", { name: "Store quantities" }).getByRole("tab", { name: "1 · Confirm quantities" }).click();
  await expect(page.getByRole("region", { name: "Store quantities" })).toContainText("Locked, not confirmed");
  await expect(page.getByLabel("Cases for Palmgate Dubai Marina")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Confirm quantities for/ })).toHaveCount(0);

  // Faisal's screens on Ramadan work on a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/?as=retail#/retail/readiness/PRM-2027-0007", "/?as=retail#/retail/terms/TT-2027-0007"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
    expect({ path, ...(await expectFits(page)) }).toEqual({ path, overflowing: [], mainOverflows: false });
  }
  expect(errors).toEqual([]);
});

test("the customer hold: an approved activity goes on hold with a reason, and a held one resumes into execution", async ({ page }) => {
  const errors = trackErrors(page);
  // Spring Water Multipack is approved and waits for its terms: Rania records the customer's hold.
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0161?tab=approvals");
  const moves = page.getByRole("region", { name: "Status moves" });
  await moves.getByLabel("Why the customer holds it").fill("Palmgate moves the multipack bay in March");
  await moves.getByRole("button", { name: "Put on customer hold" }).click();
  await expect(moves).toContainText("On hold by the customer. Palmgate moves the multipack bay in March");
  await expect(moves.getByRole("button", { name: "Put on customer hold" })).toHaveCount(0);
  // New Year Juice Stack waits at the hold step: resuming sends it on to execution (as Omar, its initiator, in the one-account demo).
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0158?tab=approvals");
  const held = page.getByRole("region", { name: "On the activity spine" });
  await expect(held).toContainText("On hold");
  await expect(held).toContainText("Acting as Omar Haddad");
  await expect(held).toContainText("Applied now because you are also the current assignee");
  await held.getByRole("button", { name: "Resume: on to execution" }).click();
  await expect(held).toContainText("In execution");
  expect(errors).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`Terms, Readiness and the trade Terms tab fit a ${width}px screen`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = trackErrors(page);
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/?as=retail#/retail/terms", "/?as=retail#/retail/terms/TT-2026-0152", "/?as=retail#/retail/readiness", "/?as=retail#/retail/readiness/PRM-2026-0142", "/?as=trade#/trade/promotions/PRM-2026-0161?tab=terms", "/?as=trade#/trade/promotions/PRM-2026-0153?tab=readiness", "/?as=trade#/trade/promotions/PRM-2026-0158?tab=approvals", "/?as=retail#/retail/desk"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
      expect({ path, ...(await expectFits(page)) }).toEqual({ path, overflowing: [], mainOverflows: false });
    }
    expect(errors).toEqual([]);
  });
}
