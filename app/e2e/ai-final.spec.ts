import { expect, test, type Page, type Route } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";
import { raiseAct2Disputes } from "./story";

// The final pass: F1, G6, F2, the photo check on a partner's photo and the voice update, with the AI proxy stubbed by
// Playwright (never Gemini). Headless Chromium has no real microphone, so the voice flow runs on the typed fallback:
// the model reads the typed words into the same structure a recorded clip gives.
const STORY = "Price tag is wrong, store manager will fix by 4 pm";
const usage = { promptTokenCount: 600, candidatesTokenCount: 90, thoughtsTokenCount: 0 };
const reply = (json: unknown) => ({ candidates: [{ content: { parts: [{ text: typeof json === "string" ? json : JSON.stringify(json) }] }, finishReason: "STOP" }], usageMetadata: usage, modelVersion: "gemini-3.8-flash" });

async function stubModel(page: Page, calls: string[], opts: { voice?: unknown } = {}): Promise<void> {
  await page.route("**/ai-proxy/**", async (route: Route) => {
    if (route.request().url().endsWith("/ai-proxy/status")) return route.fulfill({ json: { key: "present" } });
    const body = route.request().postDataJSON() as { generationConfig: { responseSchema: { properties: Record<string, unknown> } } };
    const props = Object.keys(body.generationConfig.responseSchema.properties);
    const text = JSON.stringify(body);
    if (props.includes("fixBy")) {
      calls.push("voice");
      return route.fulfill({ json: reply(opts.voice ?? { transcript: STORY, issue: "price", note: "The price tag is wrong; the store manager will fix it by 4 pm.", fixBy: "16:00" }) });
    }
    if (props.includes("displayPresent")) {
      calls.push("display");
      return route.fulfill({ json: reply({ displayPresent: true, skusSeen: ["Halden Chill Orange 1.5L", "Halden Chill Lemon Mint 1.5L", "Halden Chill Apple 1.5L", "Halden Chill Orange 1L"], confidence: 0.93, note: "A branded gondola end with the promoted bottles faced." }) });
    }
    if (text.includes("{incLow} =")) return calls.push("forecast"), route.fulfill({ json: reply({ en: "The range runs {incLow} to {incHigh} cases: {mech1} returns {mech1Rate} per AED 1,000." }) });
    if (text.includes("{move} =")) return calls.push("guardian"), route.fulfill({ json: reply({ en: "The Guardian proposes moving {move} from {line}, taking the envelope from {pctWithPlan} to {afterPct}; Commercial Finance decides." }) });
    if (text.includes("{score} =")) return calls.push("risk"), route.fulfill({ json: reply({ en: "{partner}'s score is {score} ({band}): envelope headroom weighs most at {headroomPts} points." }) });
    calls.push("text");
    return route.fulfill({ json: reply({ en: "The stub model explains this from the rules." }) });
  });
}

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("F1 and G6 · the builder explains the forecast range and the Guardian's line live, fills the figures by code and reuses the stored text", async ({ page }) => {
  const errors = trackErrors(page);
  const calls: string[] = [];
  await stubModel(page, calls);
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=forecast");
  const range = page.getByRole("region", { name: "AI + rules: Why this range" });
  await expect(range).toContainText("The range runs 8,059 to 12,526 cases: Display returns 21.35 per AED 1,000.");
  await expect(range).toContainText("gemini-3.8-flash · basis: the forecast engine's drivers and learned returns");
  await expect(range).toContainText("690 tokens");
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=budget");
  const line = page.getByRole("region", { name: "AI + rules: Why this line" });
  await expect(line).toContainText("The Guardian proposes moving AED 40,000 from PRM-2026-0158-L12, taking the envelope from 97% to 95.4%; Commercial Finance decides.");
  // Stored: the same facts on the funds step reuse the builder's note, and a reload calls the model again for neither.
  const before = calls.length;
  await page.reload();
  await expect(page.getByRole("region", { name: "AI + rules: Why this line" })).toContainText("AED 40,000 from PRM-2026-0158-L12");
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=forecast");
  await expect(page.getByRole("region", { name: "AI + rules: Why this range" })).toContainText("8,059 to 12,526");
  expect(calls.length).toBe(before);
  expect(calls.filter((c) => c === "forecast" || c === "guardian")).toEqual(["forecast", "guardian"]);
  expect(errors).toEqual([]);
});

test("F2 · switched off, the funds step shows the illustrative text with the reason; switched on, it explains the risk score live", async ({ page }) => {
  const errors = trackErrors(page);
  const calls: string[] = [];
  await stubModel(page, calls);
  // Admin · AI settings: each final-pass feature has its own switch.
  await page.goto("/?as=admin#/admin/ai");
  for (const label of ["Why this forecast range", "Budget Guardian's explanation", "Funds risk explanation", "Photo check on partner photos", "Voice update"]) await expect(page.getByRole("switch", { name: label })).toBeVisible();
  await page.getByRole("switch", { name: "Funds risk explanation" }).click();
  await expect(page.getByRole("switch", { name: "Funds risk explanation" })).toHaveAttribute("aria-checked", "false");
  await page.goto("/?as=finance#/finance/approvals");
  const decision = page.getByRole("region", { name: "Funds decision: Summer Prep Water" });
  const off = decision.getByRole("region", { name: "AI + rules: Why this score" });
  await expect(off).toContainText("AI not used: switched off in AI settings");
  await expect(off).toContainText("illustrative text written from the computed facts, not model output");
  await expect(off).toContainText("The largest part of the");
  expect(calls).not.toContain("risk");
  await page.goto("/?as=admin#/admin/ai");
  await page.getByRole("switch", { name: "Funds risk explanation" }).click();
  await page.goto("/?as=finance#/finance/approvals");
  const why = page.getByRole("region", { name: "Funds decision: Summer Prep Water" }).getByRole("region", { name: "AI + rules: Why this score" });
  await expect(why).toContainText(/\w+'s score is \d+ \((low|medium|high)\): envelope headroom weighs most at [\d.]+ points\./);
  expect(calls).toContain("risk");
  expect(errors).toEqual([]);
});

test("Act 3 · the photo check reads Faisal's photo when he attaches it; the reading is stored and Mariam sees it beside the photo", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const calls: string[] = [];
  await stubModel(page, calls);
  await raiseAct2Disputes(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-031");
  await page.getByRole("group", { name: "Palmgate Silicon Oasis" }).getByText("Accept the deduction").click();
  await page.getByRole("group", { name: "Palmgate Al Qusais" }).getByText("Accept the deduction").click();
  await page.getByRole("group", { name: "Palmgate Motor City" }).getByText("Send a photo").click();
  await page.getByLabel("Photo for Palmgate Motor City", { exact: true }).setInputFiles({ name: "motor-city-gondola.jpg", mimeType: "image/jpeg", buffer: Buffer.from("demo") });
  const check = page.getByRole("region", { name: "AI + rules: AI photo check · Palmgate Motor City" });
  await expect(check.getByRole("list", { name: "What the model sees" })).toContainText("Display present");
  await expect(check).toContainText("4 of 5 promoted SKUs visible");
  await expect(check).toContainText("Taken inside the promotion window");
  await expect(check).toContainText("Crescent Bay's claims analyst confirms the display");
  await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  const stored = page.getByRole("region", { name: "Check the partner's photo" }).getByRole("region", { name: "AI + rules: AI photo check" });
  await expect(stored).toContainText("Display present. 4 of 5 promoted SKUs visible. Taken inside the promotion window (rules).");
  await expect(stored).toContainText("gemini-3.8-flash");
  await expect(stored).toContainText("you confirm the display below");
  expect(calls.filter((c) => c === "display")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("Act 9 · voice update on the typed fallback: the model reads the story sentence, the presenter confirms, code logs the price exception", async ({ page }) => {
  const errors = trackErrors(page);
  const calls: string[] = [];
  await stubModel(page, calls);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=field#/field/capture/VS-2026-0149-mirdif");
  const update = page.getByRole("region", { name: "Update", exact: true });
  await expect(update).toContainText("AI · voice update");
  await expect(update.getByRole("button", { name: "Speak" })).toBeVisible();
  await update.getByLabel("What did you find?").fill(STORY);
  await update.getByRole("button", { name: "Read the update" }).click();
  const card = update.getByRole("region", { name: "AI: Voice update" });
  await expect(card).toContainText(`“${STORY}”`);
  const read = card.getByLabel("What the model read");
  await expect(read).toContainText("Price tag");
  await expect(read).toContainText("16:00 today");
  await expect(card.getByLabel("What this update becomes")).toContainText("An exception: price issue at Palmgate Mirdif, store manager to fix by 16:00 today");
  // Nothing is written until the presenter confirms: discard, read again, then confirm.
  await card.getByRole("button", { name: "Discard" }).click();
  await expect(update.getByRole("list", { name: "Updates from this visit" })).toHaveCount(0);
  await update.getByLabel("What did you find?").fill(STORY);
  await update.getByRole("button", { name: "Read the update" }).click();
  await update.getByRole("region", { name: "AI: Voice update" }).getByRole("button", { name: "Confirm: log and raise the price issue" }).click();
  const logged = update.getByRole("list", { name: "Updates from this visit" });
  await expect(logged).toContainText(STORY);
  await expect(logged).toContainText("Exception: price issue · fix by 16:00");
  expect(calls.filter((c) => c === "voice")).toHaveLength(2);
  expect(errors).toEqual([]);
});

test("Act 9 · a malformed voice answer falls back to the rules, labelled with the reason", async ({ page }) => {
  const calls: string[] = [];
  await stubModel(page, calls, { voice: "Price tag is wrong {not json" });
  await page.goto("/?as=field#/field/capture/VS-2026-0149-mirdif");
  const update = page.getByRole("region", { name: "Update", exact: true });
  await update.getByLabel("What did you find?").fill(STORY);
  await update.getByRole("button", { name: "Read the update" }).click();
  const rules = update.getByLabel("What this update becomes");
  await expect(rules).toContainText("AI not used: the model call failed (The model's answer is not valid JSON)");
  await expect(rules).toContainText("An exception: price issue at Palmgate Mirdif, store manager to fix by 16:00 today");
  await update.getByRole("button", { name: "Log update and raise the price issue" }).click();
  await expect(update.getByRole("list", { name: "Updates from this visit" })).toContainText("Exception: price issue · fix by 16:00");
});
