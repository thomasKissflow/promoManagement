import { expect, test, type Page, type Route } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";
import { acceptRamadanTerms, approveRamadan, submitRamadan } from "./story";

// Phase 7: the live AI cards with the proxy stubbed by Playwright (never Gemini). /ai-proxy/status reports a key and
// generateContent answers from canned JSON picked by the request's response schema, the way the model would answer.
const usage = { promptTokenCount: 600, candidatesTokenCount: 90, thoughtsTokenCount: 0 };
const reply = (json: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] }, finishReason: "STOP" }], usageMetadata: usage, modelVersion: "gemini-3.8-flash" });

async function stubModel(page: Page, calls: string[]): Promise<void> {
  await page.route("**/ai-proxy/**", async (route: Route) => {
    const url = route.request().url();
    if (url.endsWith("/ai-proxy/status")) return route.fulfill({ json: { key: "present" } });
    const body = route.request().postDataJSON() as { generationConfig: { responseSchema: { properties: Record<string, unknown> } } };
    const props = Object.keys(body.generationConfig.responseSchema.properties);
    if (props.includes("displayPresent")) {
      calls.push("photo");
      return route.fulfill({ json: reply({ displayPresent: true, skusSeen: ["Halden Chill Orange 1.5L", "Halden Chill Lemon Mint 1.5L", "Halden Chill Apple 1.5L", "Halden Chill Orange 1L"], priceTagRead: 7.8, confidence: 0.97, note: "A Ramadan gondola end with an empty bottom facing." }) });
    }
    calls.push("text");
    // A tokenised answer where the facts have those tokens (the photo line); code fills the figures in.
    const gate = JSON.stringify(body).includes("{held} =");
    return route.fulfill({ json: reply({ en: gate ? "The stub model explains this line from the rules' checks: {verified} of {required} stores are proven, so the gate holds {held}." : "The stub model explains this line from the rules' checks." }) });
  });
}

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the claim record writes the line explanation live, fills the figures by code and stores it as a record", async ({ page }) => {
  const errors = trackErrors(page);
  const calls: string[] = [];
  await stubModel(page, calls);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  const why = page.getByRole("region", { name: "AI + rules: Why this line did not match" }).first();
  await expect(why).toContainText("11 of 14 stores are proven, so the gate holds AED 36,000.");
  await expect(why).toContainText("gemini-3.8-flash · basis: the rules' checks on this line");
  await expect(why).toContainText("690 tokens");
  // Stored: the activity log has the record, and a reload shows it without calling the model again.
  const before = calls.length;
  await page.reload();
  await expect(page.getByRole("region", { name: "AI + rules: Why this line did not match" }).first()).toContainText("the gate holds AED 36,000");
  expect(calls.length).toBe(before);
  expect(errors).toEqual([]);
});

test("a malformed or ungrounded answer falls back to the stored text, labelled with the reason", async ({ page }) => {
  await page.route("**/ai-proxy/**", (route) =>
    route.request().url().endsWith("/status") ? route.fulfill({ json: { key: "present" } }) : route.fulfill({ json: reply({ en: "The gate holds AED 99,999." }) })
  );
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  const why = page.getByRole("region", { name: "AI + rules: Why this line did not match" }).first();
  await expect(why).toContainText("AI not used: the model call failed (the model wrote a number not in the computed facts (99999))");
  await expect(why).toContainText("Silicon Oasis, Motor City and Al Qusais have no photo");
  await expect(why.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("Act 9 · the photo check reads the illustrative shelf; code decides the verdicts and the photo saves as AI-checked", async ({ page }) => {
  test.setTimeout(180_000);
  const calls: string[] = [];
  await stubModel(page, calls);
  await submitRamadan(page);
  await approveRamadan(page);
  await acceptRamadanTerms(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=field#/field/today");
  await page.getByRole("region", { name: "Presenter: demo clock" }).getByRole("button", { name: "Fast-forward to 4 Mar 2027" }).click();
  await page.getByRole("region", { name: "Today's visits" }).getByRole("link", { name: "Start the visit" }).click();
  const photo = page.getByRole("region", { name: "Shelf photo" });
  await photo.getByRole("button", { name: "Use illustrative photo" }).click();
  const ai = photo.getByRole("region", { name: "AI + rules: AI photo check" });
  await expect(ai.getByRole("list", { name: "AI verdicts" }).getByRole("listitem")).toHaveText(["Display present", "4 of 5 promoted SKUs visible", "Price tag shows the old price"]);
  await expect(ai).toContainText("Code: not verified");
  await expect(ai).toContainText("Tag read as AED 7.80; promo price AED 6.97, regular AED 7.80");
  await expect(photo).toContainText("Set from the AI photo check.");
  await photo.getByRole("button", { name: "Save photo" }).click();
  await expect(photo).toContainText("Checked by the AI photo check at capture");
  await expect(photo.getByRole("figure")).toContainText("Old price tag");
  expect(calls).toContain("photo");
});
