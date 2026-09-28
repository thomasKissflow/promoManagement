// The client demo video: the happy flow (Acts 1–9 and the Close) on demo data, recorded from Chrome's own screencast
// as crisp 1920x1080 frames, with a Kissflow caption band, a visible cursor and spotlights. encode.swift turns the
// frames into the MP4. Setup steps (reloads, form fills nobody needs to watch) are cut with a quick dip to dark, so
// the video stays about two and a half minutes. Run: npx playwright test -c demo-video/pw.config.ts
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { goTo } from "../e2e/guided";
import { atDesignInstant } from "../e2e/helpers";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "out");
const FRAMES = path.join(OUT, "frames");
const BAND = 132;
const ZOOM = 1.25;
const VH = 1080;
const MAGENTA = "#cf2c91";

// The Kissflow lockup, from the app's own logo component (petals in brand colours, wordmark in white).
const LOGO_SRC = readFileSync(path.resolve(HERE, "../src/ui/KissflowLogo.tsx"), "utf8");
const PETALS = [...LOGO_SRC.matchAll(/fill: "(#[0-9a-f]{6})", d: "([^"]+)"/g)].map((m) => `<path fill="${m[1]}" d="${m[2]}"/>`).join("");
const WORDMARK = /const WORDMARK = "([^"]+)"/.exec(LOGO_SRC)?.[1] ?? "";
const LOGO = `<svg viewBox="0 0 1025 1171" xmlns="http://www.w3.org/2000/svg">${PETALS}<path fill="#ffffff" fill-rule="evenodd" d="${WORDMARK}"/></svg>`;

// ── The overlay: caption band, cursor, spotlight, dip to dark and full-screen cards, installed in every document ──
function overlay({ band, logo, magenta, zoom, vh }: { band: number; logo: string; magenta: string; zoom: number; vh: number }) {
  const css = `
    #root { zoom: ${zoom} }
    :root { --app-vh: ${(vh - band) / zoom}px !important; }
    #dv-band { position: fixed; inset: auto 0 0 0; height: ${band}px; z-index: 2147483000; box-sizing: border-box; display: flex; align-items: center; gap: 30px;
      padding: 0 44px; background: #15171e; color: #fff; font-family: "IBM Plex Sans", system-ui, sans-serif; border-top: 1px solid #262a35; }
    #dv-band .logo { width: 54px; flex: none; opacity: .95 } #dv-band .logo svg { width: 100%; height: auto; display: block }
    #dv-band .rule { width: 1px; align-self: stretch; margin: 30px 0; background: #2d3140 }
    #dv-band .txt { flex: 1; min-width: 0; transition: opacity .3s ease, transform .3s ease }
    #dv-band .txt.out { opacity: 0; transform: translateY(6px) }
    #dv-band .chip { display: inline-block; font-size: 15px; font-weight: 600; letter-spacing: .02em; color: #fff; background: ${magenta}; border-radius: 999px; padding: 3px 13px; vertical-align: 3px; margin-right: 14px }
    #dv-band .title { font-size: 27px; font-weight: 600; line-height: 1.25 }
    #dv-band .body { font-size: 19px; color: #c3c7d3; line-height: 1.4; margin-top: 6px; max-width: 1480px }
    #dv-band .tag { font-size: 15px; color: #8a8fa0; white-space: nowrap; text-align: right; line-height: 1.5 }
    #dv-cursor { position: fixed; left: 0; top: 0; width: 32px; height: 32px; z-index: 2147483002; pointer-events: none; transition: transform .5s cubic-bezier(.25,1,.5,1), opacity .25s; opacity: 0 }
    #dv-ripple { position: fixed; width: 54px; height: 54px; margin: -27px 0 0 -27px; border-radius: 50%; border: 3px solid ${magenta}; z-index: 2147483001; pointer-events: none; opacity: 0 }
    #dv-ripple.go { animation: dv-ripple .55s ease-out }
    @keyframes dv-ripple { from { transform: scale(.3); opacity: .9 } to { transform: scale(1.4); opacity: 0 } }
    #dv-spot { position: fixed; z-index: 2147482999; pointer-events: none; border-radius: 12px; border: 3px solid ${magenta}; box-shadow: 0 0 0 9999px rgba(12,14,22,.32), 0 0 24px rgba(207,44,145,.45);
      opacity: 0; transition: opacity .35s ease, left .45s cubic-bezier(.25,1,.5,1), top .45s cubic-bezier(.25,1,.5,1), width .45s cubic-bezier(.25,1,.5,1), height .45s cubic-bezier(.25,1,.5,1) }
    #dv-fade { position: fixed; inset: 0; background: #0e1016; z-index: 2147483003; opacity: 1; transition: opacity .35s ease; pointer-events: none }
    #dv-card { position: fixed; inset: 0; z-index: 2147483002; background: #15171e; color: #fff; display: flex; align-items: center; justify-content: center; text-align: center;
      font-family: "IBM Plex Sans", system-ui, sans-serif; opacity: 0; transition: opacity .45s ease; pointer-events: none }
    #dv-card.on { opacity: 1 }
    #dv-card .logo { width: 150px; margin: 0 auto 36px } #dv-card .logo svg { width: 100%; height: auto; display: block }
    #dv-card h1 { font-size: 66px; font-weight: 600; letter-spacing: -0.01em; margin: 0 }
    #dv-card p.sub { font-size: 30px; color: #c9ccd6; margin: 16px 0 0 }
    #dv-card p.small { font-size: 19px; color: #8a8fa0; margin: 40px 0 0 }
    #dv-card .steps { display: flex; gap: 16px; justify-content: center; margin-top: 38px; font-size: 22px; color: #e6e8ef }
    #dv-card .steps span { border: 1px solid #343949; border-radius: 999px; padding: 8px 20px }
    #dv-card .steps span.hot { border-color: ${magenta}; color: #fff }
  `;
  const cursor = `<svg width="32" height="32" viewBox="0 0 26 26" xmlns="http://www.w3.org/2000/svg"><path d="M3 2 L3 21 L8.2 16.4 L11.6 24 L15 22.5 L11.7 15 L18.6 15 Z" fill="#fff" stroke="#15171e" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  const install = () => {
    if (document.getElementById("dv-band") !== null) return;
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    const el = (id: string, html = "") => {
      const d = document.createElement("div");
      d.id = id;
      d.innerHTML = html;
      document.body.appendChild(d);
      return d;
    };
    el("dv-band", `<div class="logo">${logo}</div><div class="rule"></div><div class="txt"><div class="title"></div><div class="body"></div></div><div class="tag">Promotion Governance<br/>Demo data · fictional companies</div>`);
    el("dv-spot");
    el("dv-ripple");
    el("dv-cursor", cursor);
    el("dv-card");
    el("dv-fade");
    // Presenter-only controls stay out of the client video.
    const hide = () => document.querySelectorAll("button").forEach((b) => {
      if (b.textContent?.trim() === "Guided demo") (b as HTMLElement).style.display = "none";
    });
    hide();
    new MutationObserver(hide).observe(document.body, { childList: true, subtree: true });
  };
  const w = window as unknown as Record<string, unknown>;
  w.__dv = {
    caption(chip: string, title: string, body: string) {
      install();
      const txt = document.querySelector("#dv-band .txt") as HTMLElement;
      txt.classList.add("out");
      setTimeout(() => {
        (txt.querySelector(".title") as HTMLElement).innerHTML = `<span class="chip">${chip}</span>${title}`;
        (txt.querySelector(".body") as HTMLElement).textContent = body;
        txt.classList.remove("out");
      }, 300);
    },
    cursor(x: number, y: number, show = true) {
      install();
      const c = document.getElementById("dv-cursor") as HTMLElement;
      c.style.opacity = show ? "1" : "0";
      c.style.transform = `translate(${x - 3}px, ${y - 2}px)`;
    },
    ripple(x: number, y: number) {
      const r = document.getElementById("dv-ripple") as HTMLElement;
      r.style.left = `${x}px`;
      r.style.top = `${y}px`;
      r.classList.remove("go");
      void r.offsetWidth;
      r.classList.add("go");
    },
    spot(rect: { x: number; y: number; w: number; h: number } | null) {
      install();
      const s = document.getElementById("dv-spot") as HTMLElement;
      if (rect === null) return void (s.style.opacity = "0");
      Object.assign(s.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px`, opacity: "1" });
    },
    fade(on: boolean) {
      install();
      (document.getElementById("dv-fade") as HTMLElement).style.opacity = on ? "1" : "0";
    },
    card(html: string | null) {
      install();
      const c = document.getElementById("dv-card") as HTMLElement;
      if (html !== null) c.innerHTML = html;
      c.classList.toggle("on", html !== null);
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
}

// ── Recording: Chrome's screencast frames, kept only while recording; output time skips the cuts ─────────────────
class Recorder {
  private frames: string[] = [];
  private n = 0;
  private acc = 0;
  private since: number | null = null;
  constructor(private readonly page: Page) {}
  async start(): Promise<void> {
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(FRAMES, { recursive: true });
    const cdp = await this.page.context().newCDPSession(this.page);
    cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number }) => {
      void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined);
      if (this.since === null) return;
      const t = this.acc + (performance.now() - this.since) / 1000;
      const file = path.join(FRAMES, `${String(this.n++).padStart(6, "0")}.jpg`);
      writeFileSync(file, Buffer.from(f.data, "base64"));
      this.frames.push(`${t.toFixed(4)}\t${file}`);
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  }
  resume(): void {
    if (this.since === null) this.since = performance.now();
  }
  pause(): void {
    if (this.since === null) return;
    this.acc += (performance.now() - this.since) / 1000;
    this.since = null;
  }
  get seconds(): number {
    return this.acc + (this.since === null ? 0 : (performance.now() - this.since) / 1000);
  }
  finish(): void {
    this.pause();
    // Hold the last frame half a second so the end card does not cut off.
    const last = this.frames[this.frames.length - 1]?.split("\t")[1];
    if (last !== undefined) this.frames.push(`${(this.acc + 0.5).toFixed(4)}\t${last}`);
    writeFileSync(path.join(OUT, "manifest.tsv"), this.frames.join("\n"));
  }
}

// ── Scene helpers ────────────────────────────────────────────────────────────────────────────────────────────────
type Dv = { caption(c: string, t: string, b: string): void; cursor(x: number, y: number, show?: boolean): void; ripple(x: number, y: number): void; spot(r: { x: number; y: number; w: number; h: number } | null): void; fade(on: boolean): void; card(html: string | null): void };
const dv = (page: Page) => ({
  run: <A extends unknown[]>(fn: (d: Dv, ...a: A) => void, ...a: A) => page.evaluate(([f, args]) => new Function("d", "args", `return (${f})(d, ...args)`)((window as unknown as { __dv: Dv }).__dv, args), [fn.toString(), a] as const)
});

test("record the happy-flow demo video", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await atDesignInstant(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem("pg.rail.pinned", "1");
      localStorage.setItem("pg.theme", "light");
    } catch {
      /* storage blocked: the rail rests as icons */
    }
  });
  await page.addInitScript(overlay, { band: BAND, logo: LOGO, magenta: MAGENTA, zoom: ZOOM, vh: VH });

  // Live Gemini calls in flight: the recorder waits for them (off camera) before showing an AI card.
  let aiInFlight = 0;
  page.on("request", (r) => void (r.url().includes("/ai-proxy") && (aiInFlight += 1)));
  const done = (r: { url(): string }) => void (r.url().includes("/ai-proxy") && (aiInFlight = Math.max(0, aiInFlight - 1)));
  page.on("requestfinished", done);
  page.on("requestfailed", done);

  const rec = new Recorder(page);
  const d = dv(page);
  const wait = (ms: number) => page.waitForTimeout(ms);
  const settleAi = async (max = 20_000) => {
    const t0 = Date.now();
    await wait(600);
    while (Date.now() - t0 < max) {
      if (aiInFlight === 0) {
        await wait(700);
        if (aiInFlight === 0) return;
      }
      await wait(250);
    }
    console.log(`  (AI still busy after ${max / 1000}s: ${aiInFlight} in flight)`);
  };
  const t0 = Date.now();
  const caption = (chip: string, title: string, body: string) => {
    console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s wall · ${rec.seconds.toFixed(1)}s video] ${chip}`);
    return d.run((x, c, t, b) => x.caption(c, t, b), chip, title, body);
  };
  const spot = async (loc: Locator | null, ms = 2200, pad = 8) => {
    if (loc === null) return void (await d.run((x) => x.spot(null)));
    const room = VH - BAND;
    await loc.first().scrollIntoViewIfNeeded();
    const h0 = (await loc.first().boundingBox())?.height ?? 0;
    // A tall block is shown from its top; anything else is centred.
    await loc.first().evaluate((el, tall) => el.scrollIntoView({ block: tall ? "start" : "center", behavior: "smooth" }), h0 > room * 0.8);
    await wait(520);
    const b = await loc.first().boundingBox();
    if (b !== null) {
      const top = Math.max(b.y - pad, 6);
      const bottom = Math.min(b.y + b.height + pad, room - 6);
      await d.run((x, r) => x.spot(r), { x: b.x - pad, y: top, w: b.width + pad * 2, h: Math.max(bottom - top, 24) });
    }
    await wait(ms);
  };
  const unspot = () => d.run((x) => x.spot(null));
  const point = async (loc: Locator) => {
    await loc.first().evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
    await wait(320);
    const b = await loc.first().boundingBox();
    if (b === null) return null;
    const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await d.run((x, q) => x.cursor(q.x, q.y), p);
    await wait(560);
    return p;
  };
  const click = async (loc: Locator) => {
    const p = await point(loc);
    if (p !== null) await d.run((x, q) => x.ripple(q.x, q.y), p);
    await wait(110);
    await loc.first().click();
    await wait(380);
  };
  const hideCursor = () => d.run((x) => x.cursor(-100, -100, false));
  /** A cut: dip to dark, stop recording, do the setup off camera, then fade back in on the new screen. */
  const cut = async (setup: () => Promise<void>) => {
    await unspot();
    await d.run((x) => x.fade(true));
    await wait(380);
    rec.pause();
    await setup();
    await settleAi();
    await hideCursor();
    rec.resume();
    await d.run((x) => x.fade(false));
    await wait(450);
  };
  const hash = async (h: string) => {
    await page.evaluate((v) => {
      window.location.hash = v;
    }, h);
    await wait(900);
  };
  const region = (name: string | RegExp) => page.getByRole("region", { name });

  // ── Title card ──
  await page.goto("/?as=executive#/executive/cockpit");
  await expect(region("Pilot metrics")).toBeVisible();
  await rec.start();
  const card = (html: string | null) => d.run((x, h) => x.card(h), html);
  await card(`<div><div class="logo">${LOGO}</div><h1>Promotion Governance</h1><p class="sub">Every dirham of trade spend: planned, proven, claimed right and recovered</p>
    <div class="steps"><span>Plan</span><span>Approve</span><span>Execute</span><span>Prove</span><span>Claim</span><span>Recover</span><span class="hot">Learn</span></div>
    <p class="small">Built on Kissflow · low-code workflows, a custom UI, Gemini AI and eight agents · demo data, fictional companies</p></div>`);
  await wait(500);
  rec.resume();
  await d.run((x) => x.fade(false));
  await wait(4300);

  // ── Act 1 · The CFO's cockpit ──
  await caption("Act 1 · CFO", "Is trade spend under control, and proven?", "Four pilot metrics, computed live from the records, and what the agents did overnight while everyone slept.");
  await card(null);
  await wait(700);
  await spot(region("Pilot metrics"), 2700);
  await spot(region("Overnight agent work"), 2400);
  await spot(page.getByRole("list", { name: "Over-claimed by retailer, last 90 days" }), 1900);
  await unspot();

  // ── Ask · the copilot ──
  await caption("Ask", "Ask the data a question", "Gemini answers through the app's own tools: every figure is computed by code, and every answer lists its sources.");
  await click(page.locator("#ask-trigger"));
  const ask = page.getByRole("complementary", { name: "Ask" });
  await expect(ask).toBeVisible();
  await wait(400);
  await click(ask.getByRole("button", { name: "Which retailer over-claimed most this quarter?" }));
  await wait(900);
  await cut(async () => {
    await expect(ask.getByRole("list", { name: "Over-claimed by retailer, last 90 days" })).toBeVisible({ timeout: 45_000 });
  });
  await spot(ask.getByRole("region", { name: /Answer/ }), 3400);
  await spot(ask.getByRole("list", { name: "Sources" }), 1400);

  // ── Act 2 · The deduction ──
  await cut(async () => {
    await page.locator("#ask-trigger").click();
    await expect(ask).not.toBeVisible();
    await hash("#/claims/inbox/DN-PG-2291");
    await expect(region("Claim position")).toContainText("AED 468,200");
  });
  await caption("Act 2 · Claims analyst", "A AED 468,200 deduction, checked line by line", "AI reads the retailer's document. Rules match every line: AED 277,400 settled straight through, AED 36,000 held by the evidence gate, AED 22,800 caught as a duplicate.");
  await spot(region("AI: What the reader found"), 2500);
  await spot(region("Evidence gate · line 4"), 2600);
  await spot(page.getByRole("button", { name: /DN-PG-2291-L5 .*AED 22,800/ }), 2000);
  await unspot();
  await click(page.getByRole("button", { name: "Draft dispute · AED 58,800" }));
  await wait(800);
  await click(page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }));
  await expect(region("Dispute sent")).toBeVisible();
  await spot(region("Dispute sent"), 1500);

  // ── Act 3 · The retailer replies ──
  await cut(async () => {
    await hash("#/retail/disputes/DSP-2026-031");
    await page.getByRole("group", { name: "Palmgate Al Qusais" }).getByText("Accept the deduction").click();
    await page.getByRole("group", { name: "Palmgate Motor City" }).getByText("Send a photo").click();
    await page.getByLabel("Photo for Palmgate Motor City", { exact: true }).setInputFiles({ name: "motor-city-gondola.png", mimeType: "image/png", buffer: readFileSync(path.resolve(HERE, "../public/samples/shelf-al-barsha-illustrative.png")) });
  });
  await caption("Act 3 · Retail partner", "The retailer answers in its own portal", "Palmgate accepts two stores and sends a photo for the third. Crescent Bay checks it and settles: AED 46,800 recovered, AED 12,000 accepted on new proof.");
  await click(page.getByRole("group", { name: "Palmgate Silicon Oasis" }).getByText("Accept the deduction"));
  await spot(page.getByRole("group", { name: "Palmgate Motor City" }), 1800);
  await unspot();
  await click(page.getByRole("button", { name: "Send reply to Crescent Bay" }));
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
  await wait(600);
  await cut(async () => {
    await hash("#/retail/disputes/DSP-2026-032");
    await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
    await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
    await hash("#/claims/disputes/DSP-2026-031");
    await page.getByLabel("What you checked").fill("Gondola end with the promotion banner and the 1.5L range visible");
    await page.getByRole("button", { name: "Display is present" }).click();
    await page.getByRole("button", { name: "Resolve: AED 24,000 recovered, AED 12,000 accepted" }).click();
    await expect(region("Outcome")).toBeVisible();
    await hash("#/claims/disputes/DSP-2026-032");
    await page.getByRole("button", { name: "Resolve: AED 22,800 recovered, AED 0 accepted" }).click();
    await expect(region("Outcome")).toBeVisible();
    await hash("#/claims/inbox/DN-PG-2291");
    await page.getByRole("button", { name: "Approve settlement of AED 144,000" }).click();
    await expect(page.getByText(/Saved to the demo data/).first()).toBeVisible();
  });
  await spot(region("Claim position"), 2400);
  await spot(region("Settlements and credit notes"), 2200);
  await unspot();

  // ── Act 4 · The claim pack ──
  await cut(async () => {
    await hash("#/claims/claim-packs/CP-2026-014");
    await expect(region("Pack figures")).toContainText("AED 444,200");
  });
  await caption("Act 4 · Brand owner", "Recover the money from the brand owner", "The Principal Reporter agent drafts the claim pack: AED 444,200, every dirham backed by evidence. Halden Beverages confirms it and records the payment.");
  await spot(region("Pack figures"), 2400);
  await unspot();
  await click(page.getByRole("button", { name: "Submit to Halden Beverages · AED 444,200" }));
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await wait(500);
  await cut(async () => {
    await hash("#/principal/overview");
    await region("Claim packs awaiting your confirmation").getByRole("link", { name: /Summer Chill/ }).click();
    await expect(page.getByRole("button", { name: "Confirm AED 444,200" })).toBeVisible();
  });
  await click(page.getByRole("button", { name: "Confirm AED 444,200" }));
  await expect(region("Statement of account")).toContainText("SOA-2026-014");
  await cut(async () => {
    await page.getByLabel("Payment reference").fill("HB-PAY-90117");
    await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  });
  await spot(region("Statement of account"), 2300);
  await unspot();

  // ── Act 5 · Was the lift real? ──
  await cut(async () => {
    await hash("#/trade/reviews/PRM-2026-0142");
    await expect(region("Uplift figures")).toContainText("+33.94%");
  });
  await caption("Act 5 · Trade marketing", "Was the lift real?", "The uplift engine: +33.94% gross, minus cannibalisation and the post-promotion dip, leaves 7,611 net cases. Displays returned 21.35 cases per AED 1,000, against 15.97 for price-offs.");
  await spot(region("Uplift figures"), 2700);
  await spot(page.getByText("Display returned 21.35 incremental cases per AED 1,000; price-off 15.97.").locator("xpath=.."), 2300);
  const verdict = page.getByRole("region", { name: /^AI.*verdict/i });
  if ((await verdict.count()) > 0) await spot(verdict, 2300);
  await unspot();
  await click(page.getByRole("link", { name: "Open next-cycle draft" }));

  // ── Act 6 · The builder ──
  await cut(async () => {
    await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007/);
    await page.getByRole("navigation", { name: "Builder steps" }).getByRole("link", { name: /Forecast & P&L/ }).click();
    await expect(page.getByRole("region", { name: "Forecast figures" })).toContainText("22,191");
  });
  await caption("Act 6 · Trade marketing", "Next cycle, drafted by an agent and checked before it's sent", "The Next-Cycle Planner drafts Ramadan 2027 from the review. The forecast gives a range, the Budget Guardian flags the envelope at 97% and proposes moving AED 40,000, and the bounce check blocks gaps.");
  await spot(page.getByRole("region", { name: "Step 4 of 6: Forecast & P&L" }), 2900);
  await unspot();
  const steps = page.getByRole("navigation", { name: "Builder steps" });
  await click(steps.getByRole("link", { name: /Budget check/ }));
  const budget = page.getByRole("region", { name: "Step 5 of 6: Budget check" });
  await expect(budget).toContainText("97% · attention");
  await settleAi(20_000);
  await spot(budget.getByRole("region", { name: "Checked now" }), 2800);
  await unspot();
  await click(steps.getByRole("link", { name: /Review & submit/ }));
  await spot(page.getByRole("list", { name: "Bounce checklist" }), 2300);
  const review = page.getByRole("region", { name: "Step 6 of 6: Review & submit" });
  await cut(async () => {
    await review.getByLabel("Sell-out target for Palmgate Al Ain, cases").fill("600");
    await review.getByLabel("Sell-out target for Palmgate Ras Al Khaimah, cases").fill("600");
    await review.getByRole("button", { name: "Save fixes" }).click();
    await expect(review.getByText(/Saved to the demo data/)).toBeVisible();
    await review.getByRole("button", { name: "Submit for funds approval · AED 610,000" }).scrollIntoViewIfNeeded();
  });
  await click(review.getByRole("button", { name: "Submit for funds approval · AED 610,000" }));
  await expect(review.getByRole("region", { name: "Submitted" })).toContainText("Sent to funds approval");
  await spot(review.getByRole("region", { name: "Submitted" }), 1700);

  // ── Act 7 · Approvals ──
  await cut(async () => {
    await hash("#/finance/approvals/PRM-2027-0007");
    await expect(region("Funds decision: Ramadan Hydration 2027")).toBeVisible();
  });
  await caption("Act 7 · Finance and the GM", "Two keys, the right authority", "Rules score the funds risk. Above AED 500,000 the plan routes to the General Manager automatically, and the AI brief must start with the rules verdict.");
  const decision = region("Funds decision: Ramadan Hydration 2027");
  await spot(decision.getByRole("region", { name: "Funds risk" }), 2700);
  await unspot();
  await decision.getByRole("radio", { name: /Approve with note/ }).check();
  await decision.getByRole("button", { name: "Start from the facts" }).click();
  await click(decision.getByRole("button", { name: "Approve with note · AED 610,000" }));
  await expect(decision.getByRole("region", { name: "Decision recorded" })).toContainText("Funds approved");
  await spot(decision.getByRole("region", { name: "Decision recorded" }), 1500);
  await cut(async () => {
    await hash("#/approver/decisions/PRM-2027-0007");
    await expect(region("Approval brief: Ramadan Hydration 2027")).toBeVisible();
  });
  const brief = region("Approval brief: Ramadan Hydration 2027");
  await spot(brief.getByRole("region", { name: "Rules verdict" }), 2300);
  const aiBrief = brief.getByRole("region", { name: /^AI/ });
  if ((await aiBrief.count()) > 0) await spot(aiBrief, 2400);
  await unspot();
  await brief.getByRole("radio", { name: /^Approve The plan/ }).check();
  await click(brief.getByRole("button", { name: "Approve · AED 610,000" }));
  await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("now at Publish");
  await spot(brief.getByRole("region", { name: "Decision recorded" }), 1500);

  // ── Act 8 · Terms and readiness ──
  await cut(async () => {
    await hash("#/trade/promotions/PRM-2027-0007?tab=terms");
    await expect(region("Trade terms")).toBeVisible();
  });
  await caption("Act 8 · Terms and readiness", "Bilingual terms, then a stock check before launch", "Trade terms go out in English and Arabic. The retailer commits the gondola ends, and the readiness check flags 2 stores short on stock.");
  const terms = region("Trade terms");
  await click(terms.getByRole("button", { name: "Generate trade terms" }));
  await settleAi(20_000);
  await spot(page.getByRole("article", { name: "Trade terms TT-2027-0007" }).getByText("شروط العرض الترويجي للمورّد").locator("xpath=.."), 2700);
  await cut(async () => {
    await terms.getByRole("button", { name: "Send to Palmgate Hypermarkets" }).click();
    await expect(terms).toContainText("waiting on Faisal Qureshi at Palmgate Hypermarkets");
    await hash("#/retail/terms/TT-2027-0007");
    await page.getByLabel("Gondola-end slots you commit").fill("Gondola end in all 14 stores for the 4 weeks from 8 Feb 2027");
  });
  await click(page.getByRole("button", { name: "Accept terms and commit slots" }));
  await expect(region("Terms accepted")).toContainText("Ramadan Hydration 2027 is Scheduled");
  await spot(region("Terms accepted"), 1800);
  await cut(async () => {
    await hash("#/retail/readiness/PRM-2027-0007");
    await expect(region("Stock check")).toContainText("2 stores short");
  });
  await spot(region("Stock check"), 2500);
  await unspot();

  // ── Act 9 · Proof at the shelf, on Joel's phone ──
  await cut(async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("g");
    await goTo(page, "Act 9 · Joel at the shelf", /#\/field\/today$/);
    await expect(page.getByRole("status", { name: "Demo clock" })).toContainText("fast-forwarded", { timeout: 30_000 });
    for (const b of await page.getByRole("button", { name: "Close the guided demo" }).all()) if (await b.isVisible()) await b.click();
    await expect(region("Evidence Chaser")).toBeVisible();
  });
  await caption("Act 9 · Field merchandiser", "Proof at the shelf, from a phone", "The demo clock jumps into Ramadan. Joel's photo is geofenced and checked by AI: display present, 4 of 5 products, and an old price tag. His update becomes an exception with a fix-by time.");
  await spot(region("Evidence Chaser"), 2000);
  await unspot();
  await click(region("Today's visits").getByRole("link", { name: "Start the visit" }));
  await expect(page).toHaveURL(/#\/field\/capture\/VS-2027-0007-al-barsha$/);
  const photo = region("Shelf photo");
  await click(photo.getByRole("button", { name: "Use illustrative photo" }));
  await cut(async () => {
    await expect(photo.getByRole("list", { name: "AI verdicts" }).getByRole("listitem").first()).toBeVisible({ timeout: 45_000 });
  });
  await spot(photo.getByRole("region", { name: /AI photo check/ }), 3000);
  await unspot();
  await click(photo.getByRole("button", { name: "Save photo" }));
  const update = region("Update");
  await point(update.getByLabel("What did you find?"));
  await update.getByLabel("What did you find?").pressSequentially("Price tag is wrong, store manager will fix by 4 pm", { delay: 22 });
  await wait(300);
  const readIt = update.getByRole("button", { name: "Read the update" });
  if ((await readIt.count()) > 0 && (await readIt.isEnabled())) {
    await click(readIt);
    await cut(async () => {
      await expect(update.getByRole("button", { name: /^Confirm/ })).toBeVisible({ timeout: 45_000 });
    });
    await click(update.getByRole("button", { name: /^Confirm/ }));
  } else {
    await click(update.getByRole("button", { name: "Log update and raise the price issue" }));
  }
  await expect(update.getByRole("list", { name: "Updates from this visit" })).toContainText("price issue");
  await spot(update.getByRole("list", { name: "Updates from this visit" }), 1800);
  await unspot();
  await click(page.getByRole("button", { name: "Complete visit" }));
  await spot(region("Visit complete"), 2800);

  // ── The agents ──
  await cut(async () => {
    await hash("#/admin/agents");
    await expect(page.getByRole("region", { name: "Agent figures" })).toBeVisible();
  });
  await caption("Agent console", "Eight agents, each on a short leash", "Every agent has a kill switch, value limits, a receipt for each action and an undo where it applies. No agent uses AI to decide anything that moves money.");
  await spot(page.getByRole("region", { name: "Agent figures" }), 1900);
  await spot(page.getByRole("region", { name: "Straight-Through Settler", exact: true }), 2800);
  await unspot();

  // ── Close · back to the cockpit ──
  await cut(async () => {
    const back = page.getByRole("button", { name: "Back to real time" });
    if ((await back.count()) > 0) await back.first().click();
    await hash("#/executive/cockpit");
    await expect(region("Pilot metrics")).toBeVisible();
  });
  await caption("Close · CFO", "The loop, closed", "Money caught before payment has moved, and Ramadan 2027 is committed inside its envelope at 97%, ready for its own review next year.");
  await spot(region("Pilot metrics"), 2500);
  await spot(region("Halden Beverages"), 2400);
  await unspot();

  // ── End card ──
  await card(`<div><div class="logo">${LOGO}</div><h1>Promotion Governance on Kissflow</h1><p class="sub">One place for trade marketing, finance, field teams, brand owners and retailers</p>
    <div class="steps"><span>Workflows and approvals</span><span>Rules you can audit</span><span>Gemini that explains</span><span class="hot">Agents with a kill switch</span></div>
    <p class="small">kissflow.com</p></div>`);
  await wait(4500);
  await d.run((x) => x.fade(true));
  await wait(500);
  rec.finish();
  console.log(`recorded ${rec.seconds.toFixed(1)}s`);
});
