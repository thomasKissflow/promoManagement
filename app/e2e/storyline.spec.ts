import { expect, test } from "@playwright/test";
import { formatAed } from "../src/lib/format";
import { goTo, guideBar, guideDock, guidePanel, showAllSteps } from "./guided";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import {
  acceptProofAsPrincipal, acceptTermsAsRetailer, approveAsPrincipal, approveFundsStep, approveLevels, approvePostingAsFinance, closeProofRework, completeErpOnCatchUp, decideAct2AtFinance, linkAndCloseAct2,
  expectProofOnTheLine, raiseAct2Disputes, recordAct2Match, replyAsRetailer, resolveAsAnalyst, sendRamadanTerms, submitRamadan
} from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

const SENTENCE = "12 of 14 stores verified; 1 price issue; 1 store not yet visited";
/** Summer Chill's claim pack from its posted rounds (D54, N8): Round 1 22,800 (pre-rebase) + Round 2 421,400 posted in Act 3. */
const PACK = formatAed(22_800 + 421_400);
const FITS = { overflowing: [], mainOverflows: false };

// Gate (a): the whole storyline in one browser session, as the presenter runs it. Every act is reached from the
// guided demo's Go (or Next), which switches the role and deep-links to the page; the act's story numbers are asserted
// as literals, and each act's writes carry into the next, through to the Close on the cockpit.
test("the storyline: Acts 1 to 9 and the Close, in order, from the guided demo", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/");
  await expect(page).toHaveURL(/#\/executive\/cockpit$/);
  // G opens the full guide docked beside the page; below 1600px each Go folds it into the bar under the page.
  await page.keyboard.press("g");
  await expect(guideDock(page)).toContainText("Step 1 of 23");
  const bar = guideBar(page);

  // Act 1 · Where's the money? Hessa's cockpit, the overnight agents, the drill to Palmgate's deduction.
  await goTo(page, "Act 1 · Where's the money?", /#\/executive\/cockpit$/);
  const metrics = page.getByRole("region", { name: "Pilot metrics" });
  for (const label of ["Claim validation cycle", "Spend with evidence", "Caught before payment", "Reviewed before next cycle"]) await expect(metrics.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByText("Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue")).toBeVisible();
  const caught = metrics.getByText("Caught before payment", { exact: true }).locator("xpath=..");
  const caughtBefore = await caught.innerText();
  const overClaims = page.getByRole("list", { name: "Over-claimed by retailer, last 90 days" });
  await expect(overClaims.getByRole("listitem").first()).toContainText("Palmgate Hypermarkets");
  await overClaims.getByRole("link", { name: /Palmgate Hypermarkets/ }).click();
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 468,200");
  expect(await expectFits(page)).toEqual(FITS);

  // Act 2 · Prove this deduction is wrong (reached with Next): 277,400 cleared for posting, 36,000 gated, 22,800 duplicate,
  // the match recorded, the dispute sent, the link (M1) to finance review: Insufficient proof + Send to posting (rebase T3.4b).
  await expect(bar).toContainText("Step 1 of 23 · Executive · Hessa Al Suwaidi · Cockpit");
  await bar.getByRole("button", { name: "Next: Act 2 · Mariam's deduction" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  await expect(bar).toContainText("Step 2 of 23 · Claims Analyst · Mariam Saleh · Deductions · DN-PG-2291");
  await expect(page.getByRole("region", { name: "AI: What the reader found" })).toContainText("AED 468,200");
  await expect(page.getByRole("region", { name: "Posting rounds and credit notes" })).toContainText("Cleared 3 lines for posting · AED 277,400");
  const gate = page.getByRole("region", { name: "Evidence gate · line 4" });
  await expect(gate.getByText("11 of 14")).toBeVisible();
  await expect(gate.getByText("AED 36,000 held for 3 stores")).toBeVisible();
  await expect(page.getByRole("button", { name: /DN-PG-2291-L5 .*AED 22,800/ })).toBeVisible();
  expect(await expectFits(page)).toEqual(FITS);
  await recordAct2Match(page);
  await raiseAct2Disputes(page, { navigate: false });
  await expect(page.getByRole("region", { name: "Claim position" }).getByText("AED 58,800", { exact: true })).toBeVisible();
  await linkAndCloseAct2(page);
  // Act 2 · Finance review (Go): outside the Settler's limits (3 stores held), Insufficient proof + Send to posting.
  await goTo(page, "Act 2 · Finance review", /#\/claims\/finance-review\/PRM-2026-0142$/);
  await expect(bar).toContainText("Step 3 of 23 · Claims Analyst · Mariam Saleh · Finance review · PRM-2026-0142");
  expect(await expectFits(page)).toEqual(FITS);
  await decideAct2AtFinance(page, { navigate: false });

  // Act 3 · Settle it without a fight: Faisal replies with the evidence attached, Mariam resolves; 46,800 recovered, 12,000
  // accepted; the proof rework closes and Arjun posts Round 2 at 421,400 (Simulated ERP).
  await goTo(page, "Act 3 · Faisal replies", /#\/retail\/desk$/);
  const awaiting = page.getByRole("region", { name: "Disputes awaiting your reply" });
  await expect(awaiting.getByText("DSP-2026-032")).toBeVisible();
  await awaiting.getByRole("link", { name: /DSP-2026-031/ }).click();
  await expect(page.getByRole("region", { name: "Crescent Bay's evidence" })).toContainText("Planned visit on");
  await replyAsRetailer(page, { navigate: false });
  await goTo(page, "Act 3 · Mariam resolves", /#\/claims\/disputes\/DSP-2026-031$/);
  await expect(page.getByRole("region", { name: "Check the partner's photo" })).toContainText("AI not used: no AI reading was stored with this photo");
  await resolveAsAnalyst(page, { navigate: false });
  await expect(page.getByRole("region", { name: "Outcome" })).toContainText("Recovered AED 22,800");
  // The proof rework closes once the Worker's re-check passes (the initiator's slot, labelled).
  await goTo(page, "Act 3 · The proof rework closes", /#\/trade\/execution\/PRM-2026-0142$/);
  await expect(bar).toContainText("Presenter note: The presenter holds the initiator's slot: the return is recorded for Rania Aziz, and the screen says so.");
  await closeProofRework(page, { navigate: false });
  // Posting approval: Round 2 as four documents, approved by a person (D29), posted to the Simulated ERP.
  await goTo(page, "Act 3 · Arjun approves the posting", /#\/finance\/posting\/PRM-2026-0142$/);
  expect(await expectFits(page)).toEqual(FITS);
  await approvePostingAsFinance(page, { navigate: false });
  // ERP on the next catch-up: the Settler's watch completes ERP posting.
  await goTo(page, "Act 3 · ERP on the next catch-up", /#\/finance\/erp$/);
  await completeErpOnCatchUp(page, { navigate: false });
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 46,800");
  const round2 = page.getByRole("region", { name: "Posting rounds and credit notes" }).getByRole("listitem").filter({ hasText: "Round 2 · attempt 2" });
  await expect(round2).toContainText("AED 421,400");
  await expect(round2).toContainText("Posted (Simulated ERP)");

  // Act 4 · Show me what my support bought: Daniel accepts the proof at principal acceptance, the Principal Reporter's pack
  // from the posted rounds (444,200) is submitted, and Daniel confirms and pays.
  await goTo(page, "Act 4 · Daniel accepts the proof", /#\/principal\/proof\/PRM-2026-0142$/);
  await acceptProofAsPrincipal(page, { navigate: false });
  await goTo(page, "Act 4 · The claim pack", /#\/claims\/claim-packs\/CP-2026-014$/);
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText(PACK);
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText("100%");
  await page.getByRole("button", { name: `Submit to Halden Beverages · ${PACK}` }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await goTo(page, "Act 4 · Daniel confirms", /#\/principal\/overview$/);
  await page.getByRole("region", { name: "Claim packs awaiting your confirmation" }).getByRole("link", { name: /Summer Chill/ }).click();
  await page.getByRole("button", { name: `Confirm ${PACK}` }).click();
  await expect(page.getByRole("region", { name: "Statement of account" })).toContainText("SOA-2026-014");
  await page.getByLabel("Payment reference").fill("HB-PAY-90117");
  await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  // Act 5 · Was the lift real? Summer Chill's review, computed by the uplift engine, and the next-cycle draft.
  await goTo(page, "Act 5 · Was the lift real?", /#\/trade\/reviews\/PRM-2026-0142$/);
  const figures = page.getByRole("region", { name: "Uplift figures" });
  for (const literal of ["+33.94%", "2,551.27", "860.3", "7,610.96"]) await expect(figures).toContainText(literal);
  await expect(page.getByText("Display returned 21.35 incremental cases per AED 1,000; price-off 15.97.")).toBeVisible();
  // The review closes on the activity spine (D61): Summer Chill reached Review after Halden's acceptance.
  const spine = page.getByRole("region", { name: "Review on the activity spine" });
  await expect(spine).toContainText("Review");
  await spine.getByRole("button", { name: "Close review" }).click();
  await expect(spine).toContainText("Review closed: the activity is completed");
  await expect(page.getByRole("link", { name: "Open next-cycle draft" })).toBeVisible();
  expect(await expectFits(page)).toEqual(FITS);

  // Act 6 · Build it right the first time: the forecast, the envelope at 97%, the Guardian's 40,000, the bounce fixes, submit.
  await goTo(page, "Act 6 · Build it right the first time", /#\/trade\/new\/PRM-2027-0007$/);
  const steps = page.getByRole("navigation", { name: "Builder steps" });
  await steps.getByRole("link", { name: /Forecast & P&L/ }).click();
  const forecast = page.getByRole("region", { name: "Step 4 of 6: Forecast & P&L" }).getByRole("region", { name: "Forecast figures" });
  for (const literal of ["22,191", "8,059–12,526", "−72.41%"]) await expect(forecast).toContainText(literal);
  await steps.getByRole("link", { name: /Budget check/ }).click();
  const budget = page.getByRole("region", { name: "Step 5 of 6: Budget check" });
  await expect(budget).toContainText("97% · attention");
  await expect(budget.getByRole("region", { name: "Checked now" })).toContainText("Move AED 40,000 from PRM-2026-0158-L12");
  expect(await expectFits(page)).toEqual(FITS);
  await steps.getByRole("link", { name: /Review & submit/ }).click();
  const checklist = page.getByRole("list", { name: "Bounce checklist" });
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate Al Ain has no sell-out target" })).toContainText("Blocking");
  await expect(checklist.getByRole("listitem").filter({ hasText: "Palmgate Ras Al Khaimah has no sell-out target" })).toContainText("Blocking");
  await submitRamadan(page, { navigate: false });

  // Act 7 · The right keys, the right people: funds review (risk medium, Palmgate's 18%), the four levels, then Halden.
  // Jumped to on its own (act7.spec.ts) the score is 51; on the full walk Act 2's AED 58,800 dispute has raised
  // Palmgate's dispute rate to 8% of claimed value, so the same rules give 65. Still medium, still the 18%.
  await goTo(page, "Act 7 · Arjun's funds review", /#\/finance\/approvals\/PRM-2027-0007$/);
  const risk = page.getByRole("region", { name: "Funds decision: Ramadan Hydration 2027" }).getByRole("region", { name: "Funds risk" });
  await expect(risk.getByLabel("Funds risk 65 out of 100, medium")).toBeVisible();
  await expect(risk.getByRole("list", { name: "What makes up the score" })).toContainText("8% of Palmgate's claimed value disputed");
  await expect(risk).toContainText("Palmgate requests have historically run 18% above what was approved");
  expect(await expectFits(page)).toEqual(FITS);
  await approveFundsStep(page, { navigate: false });
  await goTo(page, "Act 7 · The levels decide", /#\/approver\/decisions\/PRM-2027-0007$/);
  await expect(page.getByRole("region", { name: "Level decision: Ramadan Hydration 2027" }).getByRole("region", { name: "Rules verdict" })).toContainText("Approve with note");
  await approveLevels(page, { navigate: false });
  await goTo(page, "Act 7 · Halden approves", /#\/principal\/approvals\/PRM-2027-0007$/);
  await approveAsPrincipal(page, { navigate: false });

  // Act 8 · Agreement and readiness: bilingual terms issue the agreement, Faisal accepts (Scheduled), 2 stores short, Deira 24 cases short.
  await goTo(page, "Act 8 · Rania issues the agreement", /#\/trade\/promotions\/PRM-2027-0007\?tab=terms$/);
  await sendRamadanTerms(page, { navigate: false });
  await expect(page.getByRole("article", { name: "Trade terms TT-2027-0007" })).toContainText("شروط العرض الترويجي للمورّد");
  await goTo(page, "Act 8 · Faisal accepts", /#\/retail\/terms\/TT-2027-0007$/);
  await acceptTermsAsRetailer(page, { navigate: false });
  await expect(page.getByRole("region", { name: "Terms accepted" })).toContainText("Order SO-2027-0007 recorded to the simulated ERP");
  await goTo(page, "Act 8 · Stock readiness", /#\/retail\/readiness\/PRM-2027-0007$/);
  await expect(bar).toContainText("Presenter note: The receipt form starts at the confirmed cases: type 1,176 at Palmgate Deira to show the 24-case shortfall.");
  await expect(page.getByRole("region", { name: "Stock check" })).toContainText("2 stores short");
  const quantities = page.getByRole("region", { name: "Store quantities" });
  await quantities.getByLabel("Cases for Palmgate Deira").fill("1200");
  await quantities.getByRole("button", { name: "Confirm quantities for 14 stores" }).click();
  await expect(quantities).toContainText("Every store is confirmed. Confirm receipt when the stock arrives.");
  await quantities.getByRole("tab", { name: "2 · Confirm receipt" }).click();
  await quantities.getByLabel("Cases received at Palmgate Deira").fill("1176");
  await quantities.getByRole("button", { name: "Confirm receipt for 14 stores" }).click();
  await expect(page.getByRole("region", { name: "Re-dispatch" })).toContainText("Palmgate Deira received 1,176 of 1,200 cases: 24 cases short. Re-dispatch requested from Crescent Bay.");

  // Act 9 · Proof at the shelf, on Joel's phone: the guide is a bottom bar; its Go fast-forwards into Ramadan.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(bar).toBeVisible();
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveCount(0);
  await goTo(page, "Act 9 · Joel at the shelf", /#\/field\/today$/);
  await expect(guidePanel(page)).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveText("Demo clock: fast-forwarded to 4 Mar 2027");
  const nudges = page.getByRole("region", { name: "Evidence Chaser" }).getByRole("list", { name: "Nudges" }).getByRole("listitem");
  await expect(nudges.nth(0)).toContainText("Palmgate Al Barsha");
  await expect(nudges.nth(1)).toContainText("Palmgate Mirdif");
  await expect(page.getByRole("region", { name: "Today's visits" })).toContainText("Simulated field activity");
  expect(await expectFits(page)).toEqual(FITS);
  await page.getByRole("region", { name: "Today's visits" }).getByRole("link", { name: "Start the visit" }).click();
  await expect(page).toHaveURL(/#\/field\/capture\/VS-2027-0007-al-barsha$/);
  const photo = page.getByRole("region", { name: "Shelf photo" });
  await photo.getByRole("button", { name: "Use illustrative photo" }).click();
  await expect(photo).toContainText(/At Palmgate Al Barsha: \d+ m from the store, inside the 150 m geofence \(demo location\)/);
  await expect(photo.getByRole("region", { name: "AI: AI photo check" }).getByRole("list", { name: "AI verdicts" }).getByRole("listitem")).toHaveText(["Display present", "4 of 5 promoted SKUs visible", "Price tag shows the old price"]);
  await photo.getByRole("button", { name: "Save photo" }).click();
  await expect(photo.getByRole("figure")).toContainText("Old price tag");
  const update = page.getByRole("region", { name: "Update" });
  await update.getByLabel("What did you find?").fill("Price tag is wrong, store manager will fix by 4 pm");
  await update.getByRole("button", { name: "Log update and raise the price issue" }).click();
  await expect(update.getByRole("list", { name: "Updates from this visit" })).toContainText("Exception: price issue · fix by 16:00");
  await page.getByRole("button", { name: "Complete visit" }).click();
  await expect(page.getByRole("region", { name: "Visit complete" })).toContainText(SENTENCE);
  expect(await expectFits(page)).toEqual(FITS);

  // Act 9 · Rania's live status (Next from the bar), back on a desktop.
  await bar.getByRole("button", { name: "Next: Act 9 · Rania's live status" }).click();
  await expect(page).toHaveURL(/#\/trade\/execution$/);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("article", { name: "Execution: Ramadan Hydration 2027" }).getByTestId("live-status")).toHaveText(SENTENCE);
  expect(await expectFits(page)).toEqual(FITS);

  // Act 9 · Proof on the activity line (Next): Joel's photo counts on Ramadan's display line in Execution & proof.
  await bar.getByRole("button", { name: "Next: Act 9 · Proof on the activity line" }).click();
  await expect(page).toHaveURL(/#\/trade\/execution\/PRM-2027-0007$/);
  await expectProofOnTheLine(page);
  expect(await expectFits(page)).toEqual(FITS);

  // Close · back to the cockpit: the numbers moved, and Ramadan is committed inside its envelope at 97%.
  await goTo(page, "Close · Back to the cockpit", /#\/executive\/cockpit$/);
  await expect(bar).toContainText("Step 23 of 23");
  await showAllSteps(page);
  await expect(guidePanel(page)).toContainText("Shows: The loop closed: Summer Chill's proof and lessons became Ramadan's plan.");
  await expect(page.getByRole("region", { name: "Halden Beverages" })).toContainText("97% of AED 2.4M");
  // story-01: settled counts only what settles money (the six overnight sets reversed before posting never do), so it
  // stays within what retailers claimed.
  const spend = page.getByRole("list", { name: "Trade spend, planned to recovered" });
  const compactAed = async (label: string): Promise<number> => {
    const text = (await spend.getByRole("listitem").filter({ hasText: label }).innerText()).replace(label, "");
    const m = /AED\s*([\d.]+)([KM]?)/.exec(text);
    if (m === null) throw new Error(`no amount for ${label}: ${text}`);
    return Number(m[1]) * (m[2] === "M" ? 1e6 : m[2] === "K" ? 1e3 : 1);
  };
  expect(await compactAed("Settled")).toBeLessThanOrEqual(await compactAed("Claimed by retailers"));
  await expect(caught).not.toHaveText(caughtBefore);
  await expect(page.getByRole("region", { name: "Overnight agent work" })).toContainText("Claim Intake read 6 deductions");
  expect(await expectFits(page)).toEqual(FITS);
  expect(errors).toEqual([]);
});
