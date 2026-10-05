// The client demo video: the happy flow (Acts 1–9 and the Close) on demo data, narrated. Chrome's own screencast gives
// crisp 1920x1080 frames (the app is zoomed 1.25x so it reads like a 1536-wide screen), with a cursor and spotlights.
// Each narration beat (narration.json, voiced by narrate.mjs) runs its on-screen actions and holds until its line is
// spoken, so the picture follows the voice. Background steps (navigation, form fills, AI thinking) play as a visible
// fast-forward. Joel's voice note is fed to Chrome's microphone, so the app's real voice feature hears it.
// Run through render.sh; this writes out/manifest.tsv (frames) and out/audio.json (where each clip starts).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { goTo } from "../e2e/guided";
import { atDesignInstant } from "../e2e/helpers";
import { acceptProofAsPrincipal, approvePostingAsFinance, closeProofRework, completeErpOnCatchUp, linkCloseAndDecideAct2, recordAct2Match } from "../e2e/story";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "out");
const FRAMES = path.join(OUT, "frames");
const VOICE = path.resolve(HERE, "voice");
const DUR: Record<string, number> = JSON.parse(readFileSync(path.join(VOICE, "durations.json"), "utf8"));
const ZOOM = 1.25;
const VH = 1080;
const MAGENTA = "#cf2c91";

// The Kissflow lockup, from the app's own logo component (petals in brand colours, wordmark in white).
const LOGO_SRC = readFileSync(path.resolve(HERE, "../src/ui/KissflowLogo.tsx"), "utf8");
const PETALS = [...LOGO_SRC.matchAll(/fill: "(#[0-9a-f]{6})", d: "([^"]+)"/g)].map((m) => `<path fill="${m[1]}" d="${m[2]}"/>`).join("");
const WORDMARK = /const WORDMARK = "([^"]+)"/.exec(LOGO_SRC)?.[1] ?? "";
const LOGO = `<svg viewBox="0 0 1025 1171" xmlns="http://www.w3.org/2000/svg">${PETALS}<path fill="#ffffff" fill-rule="evenodd" d="${WORDMARK}"/></svg>`;

// ── The overlay: cursor, spotlight, fast-forward badge, dip to dark and full-screen cards, in every document ──────
function overlay({ magenta, zoom }: { magenta: string; zoom: number }) {
  const css = `
    #root { zoom: ${zoom} }
    #dv-cursor { position: fixed; left: 0; top: 0; width: 32px; height: 32px; z-index: 2147483002; pointer-events: none; transition: transform .5s cubic-bezier(.25,1,.5,1), opacity .25s; opacity: 0 }
    #dv-ripple { position: fixed; width: 54px; height: 54px; margin: -27px 0 0 -27px; border-radius: 50%; border: 3px solid ${magenta}; z-index: 2147483001; pointer-events: none; opacity: 0 }
    #dv-ripple.go { animation: dv-ripple .55s ease-out }
    @keyframes dv-ripple { from { transform: scale(.3); opacity: .9 } to { transform: scale(1.4); opacity: 0 } }
    #dv-spot { position: fixed; z-index: 2147482999; pointer-events: none; border-radius: 12px; border: 3px solid ${magenta}; box-shadow: 0 0 0 9999px rgba(12,14,22,.32), 0 0 24px rgba(207,44,145,.45);
      opacity: 0; transition: opacity .35s ease, left .45s cubic-bezier(.25,1,.5,1), top .45s cubic-bezier(.25,1,.5,1), width .45s cubic-bezier(.25,1,.5,1), height .45s cubic-bezier(.25,1,.5,1) }
    #dv-ff { position: fixed; top: 22px; right: 26px; z-index: 2147483002; pointer-events: none; display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 999px;
      background: rgba(21,23,30,.86); color: #fff; font: 600 18px/1 "IBM Plex Sans", system-ui, sans-serif; letter-spacing: .02em; opacity: 0; transition: opacity .2s ease }
    #dv-ff.on { opacity: 1 }
    #dv-ff svg { width: 22px; height: 22px }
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
  const ff = `<svg viewBox="0 0 24 24" fill="#fff"><path d="M3 5.5v13l9-6.5zM12 5.5v13l9-6.5z"/></svg><span></span>`;
  const install = () => {
    if (document.getElementById("dv-fade") !== null) return;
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
    el("dv-spot");
    el("dv-ripple");
    el("dv-cursor", cursor);
    el("dv-ff", ff);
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
    ff(label: string | null) {
      install();
      const f = document.getElementById("dv-ff") as HTMLElement;
      if (label !== null) (f.querySelector("span") as HTMLElement).textContent = label;
      f.classList.toggle("on", label !== null);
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

// ── Recording: screencast frames kept while recording; video time runs slower than the wall clock in a fast-forward ─
class Recorder {
  private frames: string[] = [];
  private n = 0;
  private acc = 0;
  private since: number | null = null;
  private speed = 1;
  constructor(private readonly page: Page) {}
  async start(): Promise<void> {
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(FRAMES, { recursive: true });
    const cdp = await this.page.context().newCDPSession(this.page);
    cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number }) => {
      void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined);
      if (this.since === null) return;
      const file = path.join(FRAMES, `${String(this.n++).padStart(6, "0")}.jpg`);
      writeFileSync(file, Buffer.from(f.data, "base64"));
      this.frames.push(`${this.seconds.toFixed(4)}\t${file}`);
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  }
  private fold(): void {
    if (this.since === null) return;
    this.acc += (performance.now() - this.since) / 1000 / this.speed;
    this.since = performance.now();
  }
  resume(): void {
    if (this.since === null) this.since = performance.now();
  }
  pause(): void {
    this.fold();
    this.since = null;
  }
  setSpeed(k: number): void {
    this.fold();
    this.speed = k;
  }
  get seconds(): number {
    return this.acc + (this.since === null ? 0 : (performance.now() - this.since) / 1000 / this.speed);
  }
  finish(): void {
    this.pause();
    const last = this.frames[this.frames.length - 1]?.split("\t")[1];
    if (last !== undefined) this.frames.push(`${(this.acc + 0.5).toFixed(4)}\t${last}`);
    writeFileSync(path.join(OUT, "manifest.tsv"), this.frames.join("\n"));
  }
}

type Dv = { cursor(x: number, y: number, show?: boolean): void; ripple(x: number, y: number): void; spot(r: { x: number; y: number; w: number; h: number } | null): void; ff(label: string | null): void; fade(on: boolean): void; card(html: string | null): void };
const dv = (page: Page) => ({
  run: <A extends unknown[]>(fn: (d: Dv, ...a: A) => void, ...a: A) => page.evaluate(([f, args]) => new Function("d", "args", `return (${f})(d, ...args)`)((window as unknown as { __dv: Dv }).__dv, args), [fn.toString(), a] as const)
});

test("record the narrated happy-flow demo video", async ({ page }) => {
  test.setTimeout(25 * 60_000);
  await atDesignInstant(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem("pg.rail.pinned", "1");
      localStorage.setItem("pg.theme", "light");
    } catch {
      /* storage blocked: the rail rests as icons */
    }
  });
  await page.addInitScript(overlay, { magenta: MAGENTA, zoom: ZOOM });

  let aiInFlight = 0;
  page.on("request", (r) => void (r.url().includes("/ai-proxy") && (aiInFlight += 1)));
  const done = (r: { url(): string }) => void (r.url().includes("/ai-proxy") && (aiInFlight = Math.max(0, aiInFlight - 1)));
  page.on("requestfinished", done);
  page.on("requestfailed", done);

  const rec = new Recorder(page);
  const d = dv(page);
  const audio: Array<{ clip: string; t: number }> = [];
  const t0 = Date.now();
  const wait = (ms: number) => page.waitForTimeout(ms);
  const settleAi = async (max = 25_000) => {
    const start = Date.now();
    await wait(500);
    while (Date.now() - start < max) {
      if (aiInFlight === 0) {
        await wait(600);
        if (aiInFlight === 0) return;
      }
      await wait(200);
    }
    console.log(`  (AI still busy after ${max / 1000}s)`);
  };
  const spot = async (loc: Locator | null, ms = 2000, pad = 8) => {
    if (loc === null) return void (await d.run((x) => x.spot(null)));
    await loc.first().scrollIntoViewIfNeeded();
    const h0 = (await loc.first().boundingBox())?.height ?? 0;
    await loc.first().evaluate((el, tall) => el.scrollIntoView({ block: tall ? "start" : "center", behavior: "smooth" }), h0 > VH * 0.8);
    await wait(520);
    const b = await loc.first().boundingBox();
    if (b !== null) {
      const top = Math.max(b.y - pad, 6);
      const bottom = Math.min(b.y + b.height + pad, VH - 6);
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
  /** One narration line: starts the clip, runs what the line talks about, and holds until the line is spoken. */
  const beat = async (id: string, actions: () => Promise<void> = async () => undefined) => {
    const dur = DUR[id];
    if (dur === undefined) throw new Error(`no narration clip ${id}`);
    const start = rec.seconds;
    audio.push({ clip: `${id}.wav`, t: start });
    console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s wall · ${start.toFixed(1)}s video] ${id} (${dur.toFixed(1)}s)`);
    await actions();
    while (rec.seconds < start + dur + 0.35) await wait(40);
  };
  /** Background steps, shown at k× with a badge in the corner (the viewer sees what happened, quickly). */
  const fast = async (setup: () => Promise<void>, k = 5) => {
    await unspot();
    await hideCursor();
    await d.run((x, l) => x.ff(l), `${k}×`);
    rec.setSpeed(k);
    await setup();
    await settleAi();
    rec.setSpeed(1);
    await d.run((x) => x.ff(null));
    await wait(250);
  };
  /** A cut, for presenter tooling the client should not see: dip to dark, set up off camera, fade back in. */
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
  const card = (html: string | null) => d.run((x, h) => x.card(h), html);

  // ── Title card ──
  await page.goto("/?as=executive#/executive/cockpit");
  await expect(region("Pilot metrics")).toBeVisible();
  await rec.start();
  await card(`<div><div class="logo">${LOGO}</div><h1>Promotion Governance</h1><p class="sub">Every dirham of trade spend: planned, proven, claimed right and recovered</p>
    <div class="steps"><span>Plan</span><span>Approve</span><span>Execute</span><span>Prove</span><span>Claim</span><span>Recover</span><span class="hot">Learn</span></div>
    <p class="small">Built on Kissflow · demo data, fictional companies</p></div>`);
  await wait(400);
  rec.resume();
  await d.run((x) => x.fade(false));
  await wait(600);
  await beat("intro");

  // ── Act 1 · The CFO's cockpit ──
  await card(null);
  await wait(500);
  await beat("a1-metrics", async () => {
    await wait(1200);
    await spot(region("Pilot metrics"), 4000);
  });
  await beat("a1-overnight", async () => {
    await spot(region("Overnight agent work"), 3000);
  });
  await unspot();

  // ── Ask · the copilot ──
  const ask = page.getByRole("complementary", { name: "Ask" });
  await beat("ask-q", async () => {
    await click(page.locator("#ask-trigger"));
    await expect(ask).toBeVisible();
    await click(ask.getByRole("button", { name: "Which retailer over-claimed most this quarter?" }));
  });
  await fast(async () => {
    await expect(ask.getByRole("list", { name: "Over-claimed by retailer, last 90 days" })).toBeVisible({ timeout: 45_000 });
  }, 4);
  await beat("ask-a", async () => {
    await spot(ask.getByRole("region", { name: /Answer/ }), 3800);
    await spot(ask.getByRole("list", { name: "Sources" }), 1600);
  });

  // ── Act 2 · The deduction ──
  await fast(async () => {
    await page.locator("#ask-trigger").click();
    await expect(ask).not.toBeVisible();
    await hash("#/claims/inbox/DN-PG-2291");
    await expect(region("Claim position")).toContainText("AED 468,200");
  });
  await beat("a2-reader", async () => {
    await wait(1500);
    await spot(region("AI: What the reader found"), 3000);
  });
  await beat("a2-gate", async () => {
    await spot(region("Evidence gate · line 4"), 3000);
  });
  await beat("a2-dup", async () => {
    await spot(page.getByRole("button", { name: /DN-PG-2291-L5 .*AED 22,800/ }), 2600);
  });
  await unspot();
  // Rebase T3.5 gate (new spine): the rules' match is recorded first (Matched, D58), as story-act2 does.
  await fast(async () => {
    await recordAct2Match(page);
  });
  await beat("a2-send", async () => {
    await click(page.getByRole("button", { name: "Draft dispute · AED 58,800" }));
    await wait(500);
    await click(page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }));
    await expect(region("Dispute sent")).toBeVisible();
    await spot(region("Dispute sent"), 800);
  });
  // Link to Summer Chill (M1, D30), close the remainder, and finance review: Insufficient proof + Send to posting (D97).
  await fast(async () => {
    await linkCloseAndDecideAct2(page);
  });

  // ── Act 3 · The retailer replies ──
  await fast(async () => {
    await hash("#/retail/disputes/DSP-2026-031");
    await expect(page.getByRole("group", { name: "Palmgate Silicon Oasis" })).toBeVisible();
  });
  await beat("a3-reply", async () => {
    await click(page.getByRole("group", { name: "Palmgate Silicon Oasis" }).getByText("Accept the deduction"));
    await click(page.getByRole("group", { name: "Palmgate Al Qusais" }).getByText("Accept the deduction"));
    await click(page.getByRole("group", { name: "Palmgate Motor City" }).getByText("Send a photo"));
    await page.getByLabel("Photo for Palmgate Motor City", { exact: true }).setInputFiles({ name: "motor-city-gondola.png", mimeType: "image/png", buffer: readFileSync(path.resolve(HERE, "../public/samples/shelf-al-barsha-illustrative.png")) });
  });
  await fast(async () => {
    await settleAi(20_000);
    await page.getByRole("group", { name: "Palmgate Motor City" }).scrollIntoViewIfNeeded();
  }, 4);
  await spot(page.getByRole("group", { name: "Palmgate Motor City" }), 1800);
  await unspot();
  await click(page.getByRole("button", { name: "Send reply to Crescent Bay" }));
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
  await fast(async () => {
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
    // The new spine (D97): the proof rework closes, Arjun approves Round 2's posting (four documents, a person, D29) and
    // the Settler's watch completes ERP posting on the next catch-up (Simulated ERP).
    await closeProofRework(page);
    await approvePostingAsFinance(page);
    await completeErpOnCatchUp(page);
    await hash("#/claims/inbox/DN-PG-2291");
    await expect(region("Posting rounds and credit notes")).toContainText("AED 421,400");
  }, 6);
  await beat("a3-settled", async () => {
    await spot(region("Claim position"), 3600);
    await spot(region("Posting rounds and credit notes"), 2600);
  });
  await unspot();

  // ── Act 4 · The claim pack ──
  await fast(async () => {
    // Halden accepts the proof at principal acceptance first (ACT.P_ACCEPT, D97); the pack is the posted rounds (444,200, D54).
    await acceptProofAsPrincipal(page);
    await hash("#/claims/claim-packs/CP-2026-014");
    await expect(region("Pack figures")).toContainText("AED 444,200");
  });
  await beat("a4-pack", async () => {
    await spot(region("Pack figures"), 4000);
    await unspot();
    await click(page.getByRole("button", { name: "Submit to Halden Beverages · AED 444,200" }));
    await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  });
  await fast(async () => {
    await hash("#/principal/overview");
    await region("Claim packs awaiting your confirmation").getByRole("link", { name: /Summer Chill/ }).click();
    await expect(page.getByRole("button", { name: "Confirm AED 444,200" })).toBeVisible();
  });
  await beat("a4-paid", async () => {
    await click(page.getByRole("button", { name: "Confirm AED 444,200" }));
    await expect(region("Statement of account")).toContainText("SOA-2026-014");
  });
  await fast(async () => {
    await page.getByLabel("Payment reference").fill("HB-PAY-90117");
    await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  }, 4);
  await spot(region("Statement of account"), 1800);
  await unspot();

  // ── Act 5 · Was the lift real? ──
  await fast(async () => {
    await hash("#/trade/reviews/PRM-2026-0142");
    await expect(region("Uplift figures")).toContainText("+33.94%");
  });
  await beat("a5-uplift", async () => {
    await wait(1500);
    await spot(region("Uplift figures"), 5000);
  });
  await beat("a5-returns", async () => {
    await spot(page.getByText("Display returned 21.35 incremental cases per AED 1,000; price-off 15.97.").locator("xpath=.."), 2600);
    const verdict = page.getByRole("region", { name: /^AI.*verdict/i });
    if ((await verdict.count()) > 0) await spot(verdict, 1800);
  });
  await unspot();
  await click(page.getByRole("link", { name: "Open next-cycle draft" }));

  // ── Act 6 · The builder ──
  await fast(async () => {
    await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007/);
    await page.getByRole("navigation", { name: "Builder steps" }).getByRole("link", { name: /Forecast & P&L/ }).click();
    await expect(page.getByRole("region", { name: "Forecast figures" })).toContainText("22,191");
  }, 4);
  const steps = page.getByRole("navigation", { name: "Builder steps" });
  await beat("a6-forecast", async () => {
    await spot(page.getByRole("region", { name: "Step 4 of 6: Forecast & P&L" }), 4500);
  });
  await unspot();
  const budget = page.getByRole("region", { name: "Step 5 of 6: Budget check" });
  await beat("a6-budget", async () => {
    await click(steps.getByRole("link", { name: /Budget check/ }));
    await expect(budget).toContainText("97% · attention");
    await spot(budget.getByRole("region", { name: "Checked now" }), 4000);
  });
  await unspot();
  const review = page.getByRole("region", { name: "Step 6 of 6: Review & submit" });
  await beat("a6-bounce", async () => {
    await click(steps.getByRole("link", { name: /Review & submit/ }));
    await spot(page.getByRole("list", { name: "Bounce checklist" }), 2600);
    await unspot();
  });
  await fast(async () => {
    await review.getByLabel("Sell-out target for Palmgate Al Ain, cases").fill("600");
    await review.getByLabel("Sell-out target for Palmgate Ras Al Khaimah, cases").fill("600");
    await review.getByRole("button", { name: "Save fixes" }).click();
    await expect(review.getByText(/Saved to the demo data/)).toBeVisible();
    await review.getByRole("button", { name: "Submit for funds approval · AED 610,000" }).scrollIntoViewIfNeeded();
  }, 4);
  await click(review.getByRole("button", { name: "Submit for funds approval · AED 610,000" }));
  await expect(review.getByRole("region", { name: "Submitted" })).toContainText("Sent to funds approval");
  await spot(review.getByRole("region", { name: "Submitted" }), 1500);

  // ── Act 7 · Approvals ──
  await fast(async () => {
    await hash("#/finance/approvals/PRM-2027-0007");
    await expect(region("Funds decision: Ramadan Hydration 2027")).toBeVisible();
  });
  const decision = region("Funds decision: Ramadan Hydration 2027");
  await beat("a7-risk", async () => {
    await wait(800);
    await spot(decision.getByRole("region", { name: "Funds risk" }), 4500);
  });
  await unspot();
  await beat("a7-route", async () => {
    await decision.getByRole("radio", { name: /Approve with note/ }).check();
    await decision.getByRole("button", { name: "Start from the facts" }).click();
    await click(decision.getByRole("button", { name: "Approve with note · AED 610,000" }));
    await expect(decision.getByRole("region", { name: "Decision recorded" })).toContainText("Funds approved");
    await spot(decision.getByRole("region", { name: "Decision recorded" }), 1800);
  });
  await fast(async () => {
    await hash("#/approver/decisions/PRM-2027-0007");
    await expect(region("Approval brief: Ramadan Hydration 2027")).toBeVisible();
  });
  const brief = region("Approval brief: Ramadan Hydration 2027");
  await beat("a7-gm", async () => {
    const aiBrief = brief.getByRole("region", { name: /^AI/ });
    if ((await aiBrief.count()) > 0) await spot(aiBrief, 2400);
    await spot(brief.getByRole("region", { name: "Rules verdict" }), 1800);
    await unspot();
    await brief.getByRole("radio", { name: /^Approve The plan/ }).check();
    await click(brief.getByRole("button", { name: "Approve · AED 610,000" }));
    await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("now at Publish");
    await spot(brief.getByRole("region", { name: "Decision recorded" }), 800);
  });

  // ── Act 8 · Terms and readiness ──
  await fast(async () => {
    await hash("#/trade/promotions/PRM-2027-0007?tab=terms");
    await expect(region("Trade terms")).toBeVisible();
  });
  const terms = region("Trade terms");
  await beat("a8-terms", async () => {
    await click(terms.getByRole("button", { name: "Generate trade terms" }));
    await settleAi(15_000);
    await spot(page.getByRole("article", { name: "Trade terms TT-2027-0007" }).getByText("شروط العرض الترويجي للمورّد").locator("xpath=.."), 1800);
  });
  await fast(async () => {
    await terms.getByRole("button", { name: "Send to Palmgate Hypermarkets" }).click();
    await expect(terms).toContainText("waiting on Faisal Qureshi at Palmgate Hypermarkets");
    await hash("#/retail/terms/TT-2027-0007");
    await page.getByLabel("Gondola-end slots you commit").fill("Gondola end in all 14 stores for the 4 weeks from 8 Feb 2027");
  });
  await beat("a8-accept", async () => {
    await click(page.getByRole("button", { name: "Accept terms and commit slots" }));
    await expect(region("Terms accepted")).toContainText("Ramadan Hydration 2027 is Scheduled");
    await spot(region("Terms accepted"), 1500);
  });
  await fast(async () => {
    await hash("#/retail/readiness/PRM-2027-0007");
    await expect(region("Stock check")).toContainText("2 stores short");
  });
  await beat("a8-stock", async () => {
    await spot(region("Stock check"), 3500);
  });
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
  await beat("a9-chaser", async () => {
    await spot(page.getByRole("status", { name: "Demo clock" }), 1600);
    await spot(region("Evidence Chaser"), 2400);
  });
  await unspot();
  const photo = region("Shelf photo");
  await beat("a9-photo", async () => {
    await click(region("Today's visits").getByRole("link", { name: "Start the visit" }));
    await expect(page).toHaveURL(/#\/field\/capture\/VS-2027-0007-al-barsha$/);
    await click(photo.getByRole("button", { name: "Use illustrative photo" }));
    rec.setSpeed(4);
    await d.run((x, l) => x.ff(l), "4×");
    await expect(photo.getByRole("list", { name: "AI verdicts" }).getByRole("listitem").first()).toBeVisible({ timeout: 45_000 });
    rec.setSpeed(1);
    await d.run((x) => x.ff(null));
    await spot(photo.getByRole("region", { name: /AI photo check/ }), 3800);
    await unspot();
  });
  await click(photo.getByRole("button", { name: "Save photo" }));
  const update = region("Update");
  const speak = update.getByRole("button", { name: "Speak" });
  const canSpeak = (await speak.count()) > 0 && (await speak.isEnabled());
  if (canSpeak) {
    await beat("a9-voice", async () => {
      await point(speak);
    });
    // Joel's voice note: Chrome's microphone plays voice/joel.wav from the moment the app opens it.
    await click(speak);
    audio.push({ clip: "joel.wav", t: rec.seconds - 0.25 });
    await wait(DUR.joel * 1000 + 700);
    await click(update.getByRole("button", { name: /^Stop/ }));
    await fast(async () => {
      await expect(update.getByRole("button", { name: /^Confirm/ })).toBeVisible({ timeout: 45_000 });
    }, 4);
    await beat("a9-heard", async () => {
      await spot(update.getByRole("button", { name: /^Confirm/ }).locator("xpath=../.."), 4200);
      await unspot();
      await click(update.getByRole("button", { name: /^Confirm/ }));
      await expect(update.getByRole("list", { name: "Updates from this visit" })).toContainText("price issue");
      await spot(update.getByRole("list", { name: "Updates from this visit" }), 1500);
    });
  } else {
    console.log("  (Speak is not available here: the typed update is shown instead)");
    await beat("a9-heard", async () => {
      await point(update.getByLabel("What did you find?"));
      await update.getByLabel("What did you find?").pressSequentially("Price tag is wrong, store manager will fix by 4 pm", { delay: 22 });
      await click(update.getByRole("button", { name: /Read the update|Log update and raise the price issue/ }));
      const confirm = update.getByRole("button", { name: /^Confirm/ });
      if ((await confirm.count()) > 0) await click(confirm);
      await expect(update.getByRole("list", { name: "Updates from this visit" })).toContainText("price issue");
      await spot(update.getByRole("list", { name: "Updates from this visit" }), 1500);
    });
  }
  await unspot();
  await beat("a9-done", async () => {
    await click(page.getByRole("button", { name: "Complete visit" }));
    await spot(region("Visit complete"), 4000);
  });

  // ── The agents ──
  await fast(async () => {
    await hash("#/admin/agents");
    await expect(page.getByRole("region", { name: "Agent figures" })).toBeVisible();
  });
  await beat("agents", async () => {
    await spot(page.getByRole("region", { name: "Agent figures" }), 2600);
    await spot(page.getByRole("region", { name: "Straight-Through Settler", exact: true }), 4500);
  });
  await unspot();

  // ── Close · back to the cockpit ──
  await cut(async () => {
    const back = page.getByRole("button", { name: "Back to real time" });
    if ((await back.count()) > 0) await back.first().click();
    await hash("#/executive/cockpit");
    await expect(region("Pilot metrics")).toBeVisible();
  });
  await beat("close", async () => {
    await spot(region("Pilot metrics"), 3500);
    await spot(region("Halden Beverages"), 3000);
  });
  await unspot();

  // ── End card ──
  await card(`<div><div class="logo">${LOGO}</div><h1>Promotion Governance on Kissflow</h1><p class="sub">One place for trade marketing, finance, field teams, brand owners and retailers</p>
    <div class="steps"><span>Workflows and approvals</span><span>Rules you can audit</span><span>Gemini that explains</span><span class="hot">Agents with a kill switch</span></div>
    <p class="small">Narration and Joel's voice note are AI-generated (Gemini text-to-speech) · demo data, fictional companies · kissflow.com</p></div>`);
  await wait(700);
  await beat("outro");
  await wait(2200);
  await d.run((x) => x.fade(true));
  await wait(500);
  rec.finish();
  writeFileSync(path.join(OUT, "audio.json"), JSON.stringify({ duration: rec.seconds + 0.5, clips: audio }, null, 1));
  console.log(`recorded ${rec.seconds.toFixed(1)}s`);
});
