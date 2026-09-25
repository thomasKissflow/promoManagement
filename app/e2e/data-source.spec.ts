import { expect, test, type Page } from "@playwright/test";

// The presenter's data switch (overnight hardening, 26 Sep): inside Kissflow the app reads live data by default, and
// Rehearsal runs it on the local demo seed. None of these tests reaches Kissflow: "inside Kissflow" is the app in an
// iframe (the SDK never answers there), and the one live-mode test answers /kf-proxy itself with an empty app.

/** Answers every /kf-proxy call in the page with an empty Kissflow app: the Kissflow services load, nothing is read live. */
async function emptyKissflow(page: Page): Promise<string[]> {
  const writes: string[] = [];
  await page.route("**/kf-proxy/**", async (route) => {
    const req = route.request();
    if (req.url().includes("/__status")) return route.fulfill({ json: { configured: true, host: "tenant.test", accountId: "AcTest", appId: "App_Test", writes: false } });
    const read = req.method() === "GET" || /\/(allitems\/list|myitems\/[a-z]+|list)(\?|$)/.test(req.url());
    if (!read) writes.push(`${req.method()} ${req.url()}`);
    return route.fulfill({ json: { Data: [] } });
  });
  return writes;
}

async function inFrame(page: Page, baseURL: string, path: string): Promise<void> {
  await page.setContent(`<iframe title="Kissflow Custom UI" src="${baseURL}${path}" style="border:0;width:1280px;height:860px"></iframe>`);
}

test("inside Kissflow, Rehearsal runs on local demo data and every screen says so", async ({ page, baseURL }) => {
  await page.goto("/#/dev/gallery");
  await page.evaluate(() => localStorage.setItem("pg.dataSource", "rehearsal"));
  await page.setViewportSize({ width: 1300, height: 900 });
  await inFrame(page, baseURL ?? "", "/?dev=1&as=executive#/executive/cockpit");
  const app = page.frameLocator("iframe");
  await expect(app.getByRole("heading", { level: 1, name: "Cockpit", exact: true })).toBeVisible();
  await expect(app.getByText("Rehearsal: local demo data")).toBeVisible();
  await expect(app.getByText("Demo data", { exact: true }).first()).toBeVisible();
  // The guide's switch shows Rehearsal, and Reset is the real one (the local seed can be restored).
  await app.getByRole("button", { name: /Guided demo/ }).first().click();
  await expect(app.getByRole("radio", { name: "Rehearsal (local demo data)" })).toHaveAttribute("aria-checked", "true");
  await app.getByRole("button", { name: "Reset demo…" }).click();
  await expect(app.getByRole("region", { name: "Reset the demo?" })).toBeVisible();
});

test("inside Kissflow, live Kissflow data is the default", async ({ page, baseURL }) => {
  await page.goto("/#/dev/gallery");
  await page.evaluate(() => localStorage.removeItem("pg.dataSource"));
  await inFrame(page, baseURL ?? "", "/?dev=1#/executive/cockpit");
  // The SDK path: the loading screen reads Kissflow (here nothing answers, so it ends by saying Kissflow could not be read).
  await expect(page.frameLocator("iframe").getByRole("heading", { level: 1, name: /Kissflow/ })).toBeVisible();
});

test("on live Kissflow data, Reset says the data cannot be reset and switches to Rehearsal instead", async ({ page }) => {
  const writes = await emptyKissflow(page);
  await page.goto("/?data=kf#/dev/kf");
  await expect(page.getByText("Kissflow services", { exact: true })).toBeVisible();
  const source = page.getByRole("region", { name: "Data source" });
  await expect(source.getByRole("radio", { name: "Kissflow (live)" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("g");
  const guide = page.getByRole("complementary", { name: "Guided demo" });
  await guide.getByRole("button", { name: "Reset demo…" }).click();
  const note = guide.getByRole("region", { name: "Live Kissflow data can't be reset" });
  await expect(note).toContainText("Nothing in Kissflow is ever deleted");
  await expect(note.getByRole("button", { name: "Restart the guide only" })).toBeVisible();
  await note.getByRole("button", { name: "Switch to rehearsal" }).click();
  // Outside Kissflow the address decides: ?data=kf goes, the demo services load, and the choice is kept for Kissflow.
  await expect(page).not.toHaveURL(/data=kf/);
  await expect(page.getByText("Demo services", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("pg.dataSource"))).toBe("rehearsal");
  expect(writes).toEqual([]);
});

test("/dev/kf's switch moves a dev page onto live data through ?data=kf", async ({ page }) => {
  const writes = await emptyKissflow(page);
  await page.goto("/#/dev/kf");
  await expect(page.getByText("Demo services", { exact: true })).toBeVisible();
  await page.getByRole("region", { name: "Data source" }).getByRole("radio", { name: "Kissflow (live)" }).click();
  await expect(page).toHaveURL(/data=kf/);
  await expect(page.getByText("Kissflow services", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("pg.dataSource"))).toBe("kissflow");
  expect(writes).toEqual([]);
});

test("on live Kissflow data, /dev/data offers no Reset, only the honest note", async ({ page }) => {
  await emptyKissflow(page);
  await page.goto("/?data=kf#/dev/data");
  await expect(page.getByText("Live Kissflow data can't be reset.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset demo" })).toHaveCount(0);
});
