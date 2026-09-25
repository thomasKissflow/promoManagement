import { expect, test, type Page, type Route } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

// Phase 10: the copilot in the Ask panel. Playwright never calls Gemini: /ai-proxy is fulfilled here with canned
// function-calling turns (a tool call, then the final text), the way the model answers; the app runs the real tools.
const usage = { promptTokenCount: 900, candidatesTokenCount: 40, thoughtsTokenCount: 10 };
const turn = (parts: unknown[]) => ({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }], usageMetadata: usage, modelVersion: "gemini-3.8-flash" });
const ACT1 = "Palmgate Hypermarkets over-claimed most in the last 90 days, AED 69,000. Souqline Cash & Carry follows with AED 6,000, then Dunefresh Supermarkets with AED 3,400.";

async function stubCopilot(page: Page, finalText: string, bodies: unknown[] = []): Promise<void> {
  await page.route("**/ai-proxy/**", async (route: Route) => {
    if (route.request().url().endsWith("/ai-proxy/status")) return route.fulfill({ json: { key: "present" } });
    const body = route.request().postDataJSON() as { contents: Array<{ parts: Array<Record<string, unknown>> }> };
    bodies.push(body);
    const last = body.contents[body.contents.length - 1];
    if (last.parts.some((p) => "functionResponse" in p)) return route.fulfill({ json: turn([{ text: finalText }]) });
    return route.fulfill({ json: turn([{ functionCall: { name: "over_claims_by_partner", args: { period: "last_90_days" } }, thoughtSignature: "stub-signature" }]) });
  });
}

async function openAsk(page: Page, as: string) {
  await page.goto(`/?as=${as}#/`);
  await page.locator("#ask-trigger").click();
  const panel = page.getByRole("complementary", { name: "Ask" });
  await expect(panel).toBeVisible();
  return panel;
}

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 1 · the copilot answers 'which retailer over-claimed most' from the tool: AI text, the chart, the three amounts and the sources", async ({ page }) => {
  const errors = trackErrors(page);
  const bodies: unknown[] = [];
  await stubCopilot(page, ACT1, bodies);
  const panel = await openAsk(page, "executive");
  await panel.getByRole("button", { name: "Which retailer over-claimed most this quarter?" }).click();

  const answer = panel.getByRole("region", { name: "AI + rules: Answer" });
  await expect(answer).toContainText(ACT1);
  await expect(answer).toContainText("gemini-3.8-flash · basis: tool results computed by code from the records");
  await expect(answer).toContainText("1,900 tokens");

  const chart = panel.getByRole("list", { name: "Over-claimed by retailer, last 90 days" });
  await expect(chart.getByRole("listitem")).toHaveCount(3);
  await expect(chart.getByRole("listitem").nth(0)).toContainText("Palmgate HypermarketsAED 69,000");
  await expect(chart.getByRole("listitem").nth(1)).toContainText("Souqline Cash & CarryAED 6,000");
  await expect(chart.getByRole("listitem").nth(2)).toContainText("Dunefresh SupermarketsAED 3,400");
  await expect(panel.getByText("Rules").first()).toBeVisible();

  const sources = panel.getByRole("list", { name: "Sources" });
  await expect(sources.getByRole("link", { name: "DN-PG-2291 · Palmgate Hypermarkets" })).toHaveAttribute("href", "#/executive/money-trail/DN-PG-2291");
  await expect(sources.getByRole("link")).toHaveCount(3);
  await expect(panel.getByLabel("This session's AI use")).toContainText("This session: 1 AI answer · 1,900 tokens");
  // The model got the declarations, then its own call back with the signature and the tool's figures.
  expect(bodies).toHaveLength(2);
  expect(JSON.stringify(bodies[1])).toContain('"overClaimed":"AED 69,000"');
  expect(JSON.stringify(bodies[1])).toContain("stub-signature");

  // Drill: the source opens Palmgate's Summer Chill deduction.
  await sources.getByRole("link", { name: "DN-PG-2291 · Palmgate Hypermarkets" }).click();
  await expect(page).toHaveURL(/#\/executive\/money-trail\/DN-PG-2291$/);
  expect(errors).toEqual([]);
});

test("the numeric guard strips a sentence with a figure no tool returned, and says so", async ({ page }) => {
  await stubCopilot(page, `${ACT1} That is roughly AED 70,000 across the three.`);
  const panel = await openAsk(page, "executive");
  await panel.getByRole("button", { name: "Which retailer over-claimed most this quarter?" }).click();
  const answer = panel.getByRole("region", { name: "AI + rules: Answer" });
  await expect(answer).toContainText(ACT1);
  await expect(answer).not.toContainText("70,000");
  await expect(answer).toContainText("One sentence was removed: it carried a number the tools did not return (70000).");
});

test("with AI stubbed off, the suggested question is answered straight from the tool with a Rules chip and no AI text", async ({ page }) => {
  const errors = trackErrors(page);
  const panel = await openAsk(page, "executive");
  await expect(panel).toContainText("AI is off: AI calls are stubbed in this test run. The suggested questions are answered straight from the records (Rules), with no AI text.");
  await panel.getByRole("button", { name: "Which retailer over-claimed most this quarter?" }).click();
  const rules = panel.getByRole("region", { name: "Rules answer" });
  await expect(rules).toContainText("AI is off: AI calls are stubbed in this test run. This answer comes straight from the records, with no AI text.");
  await expect(rules).toContainText("Palmgate Hypermarkets over-claimed most in the last 90 days: AED 69,000, then Souqline Cash & Carry AED 6,000 and Dunefresh Supermarkets AED 3,400.");
  await expect(panel.getByRole("region", { name: /^AI/ })).toHaveCount(0);
  const chart = panel.getByRole("list", { name: "Over-claimed by retailer, last 90 days" });
  for (const amount of ["AED 69,000", "AED 6,000", "AED 3,400"]) await expect(chart).toContainText(amount);
  await expect(panel.getByRole("list", { name: "Sources" }).getByRole("link", { name: "DN-PG-2291 · Palmgate Hypermarkets" })).toBeVisible();

  // A free question needs the model: the panel says so plainly instead of guessing.
  await panel.getByLabel("Ask a question").fill("Why did Palmgate over-claim?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByRole("region", { name: "Not answered" })).toContainText("Without AI, Ask answers the suggested questions only, straight from the records.");
  await expect(panel.getByLabel("This session's AI use")).toContainText("No AI calls yet this session.");
  expect(errors).toEqual([]);
});

test("Claims Analyst · 'draft a dispute' confirms, then opens Draft dispute pre-filled for a person to review and send", async ({ page }) => {
  const errors = trackErrors(page);
  const panel = await openAsk(page, "claims");
  await panel.getByRole("button", { name: "What is in the exception queue?" }).click();
  const chart = panel.getByRole("list", { name: "Exception queue by value at risk" });
  await expect(chart).toContainText("AED 36,000");
  await expect(chart).toContainText("AED 22,800");
  await panel.getByRole("button", { name: "Draft a dispute for lines 4 and 5" }).click();
  const confirm = panel.getByRole("group", { name: "Confirm: Draft a dispute for lines 4 and 5" });
  await expect(confirm).toContainText("Open Draft dispute on DN-PG-2291 with lines 4 and 5 picked (AED 58,800)? Nothing is sent: you review the letter and send it yourself.");
  await confirm.getByRole("button", { name: "Open the draft" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  const composer = page.locator("#dispute-composer");
  await expect(composer).toContainText("Opened from Ask with these lines picked. Nothing has been sent");
  await expect(composer.getByRole("checkbox")).toHaveCount(2);
  for (const box of await composer.getByRole("checkbox").all()) await expect(box).toBeChecked();
  await expect(composer.getByRole("button", { name: /Send/ })).toBeVisible();
  expect(errors).toEqual([]);
});
