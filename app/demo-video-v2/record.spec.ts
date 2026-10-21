// The v2 client demo video (STORYBOARD.md): plan to paid on demo data, then changes and rebates, the agents and the
// configuration hub, closed by a "today vs with Promotion Governance" card. Chrome's own screencast gives crisp
// 1920x1080 frames (the app is zoomed 1.25x so it reads like a 1536-wide screen), with a cursor and spotlights.
// Each narration beat (narration.json, voiced by narrate.mjs) runs its on-screen actions and holds until its line is
// spoken, so the picture follows the voice. Form filling, navigation and waiting play as a labelled fast-forward.
// Full-screen cards only for the title, today, the comparison and the close; no caption band.
// Run through render.sh; this writes out/manifest.tsv (frames) and out/audio.json (where each clip starts).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { goTo } from "../e2e/guided";
import { atDesignInstant } from "../e2e/helpers";
import { closeProofRework, completeErpOnCatchUp, decideAct2AtFinance, recordAct2Match, resolveAsAnalyst } from "../e2e/story";

/**
 * e2e/story.ts linkCloseAndDecideAct2, with the link check made code-blind: the recorder's presenter view takes the
 * apply-mode and decision codes out of the words on screen ("M1 · … (one-account demo, D30)"), which that helper reads exactly.
 */
async function linkCloseAndDecideAct2(page: Page): Promise<void> {
  const deduction = page.getByRole("region", { name: "Deduction", exact: true });
  await deduction.getByRole("button", { name: "Link DN-PG-2291 to Summer Chill" }).click();
  await expect(deduction.getByRole("region", { name: "Link recorded" })).toContainText("Link applied now because you are also the current assignee");
  await deduction.getByRole("button", { name: "Close with a dispute · AED 22,800" }).click();
  await expect(deduction).toContainText("Closed DN-PG-2291: the remainder was already disputed.");
  await deduction.getByRole("link", { name: "Open Summer Chill at finance review" }).click();
  await decideAct2AtFinance(page, { navigate: false });
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "out");
const FRAMES = path.join(OUT, "frames");
const VOICE = path.resolve(HERE, "voice");
const DUR: Record<string, number> = JSON.parse(readFileSync(path.join(VOICE, "durations.json"), "utf8"));
const LINES: Record<string, string> = Object.fromEntries((JSON.parse(readFileSync(path.join(HERE, "narration.json"), "utf8")) as { beats: Array<{ id: string; text: string }> }).beats.map((b) => [b.id, b.text]));
const ZOOM = 1.25;
const MAGENTA = "#cf2c91";
/** Breath after each spoken line, seconds. */
const PAD = 0.25;

// The Kissflow lockup, from the app's own logo component (petals in brand colours, wordmark in white).
const LOGO_SRC = readFileSync(path.resolve(HERE, "../src/ui/KissflowLogo.tsx"), "utf8");
const PETALS = [...LOGO_SRC.matchAll(/fill: "(#[0-9a-f]{6})", d: "([^"]+)"/g)].map((m) => `<path fill="${m[1]}" d="${m[2]}"/>`).join("");
const WORDMARK = /const WORDMARK = "([^"]+)"/.exec(LOGO_SRC)?.[1] ?? "";
const LOGO = `<svg viewBox="0 0 1025 1171" xmlns="http://www.w3.org/2000/svg">${PETALS}<path fill="#ffffff" fill-rule="evenodd" d="${WORDMARK}"/></svg>`;

/** Seconds into a beat's line where a phrase is spoken (by its share of the characters), so a card's rows appear with the words. */
function said(id: string, phrase: string): number {
  const text = LINES[id] ?? "";
  const i = text.indexOf(phrase);
  if (i < 0) throw new Error(`"${phrase}" is not in the ${id} line`);
  return Math.max(0, (DUR[id] ?? 0) * (i / text.length) - 0.15);
}
const reveal = (s: number) => `class="reveal" style="animation-delay:${s.toFixed(2)}s"`;

// ── The cards ────────────────────────────────────────────────────────────────────────────────────────────────────
const TITLE = `<div><div class="logo">${LOGO}</div><h1>Promotion Governance</h1><p class="sub">Trade promotions from plan to paid, in one place</p>
  <div class="steps"><span>Plan</span><span>Approve</span><span>Prove</span><span>Claim</span><span>Post</span><span>Recover</span><span class="hot">Learn</span></div>
  <p class="small">Built on Kissflow · Demo data, fictional companies</p></div>`;

const PAINS: Array<[string, string]> = [
  ["Store proof is patchy", "Proof is patchy"],
  ["Retailer deductions are matched by hand", "deductions are matched"],
  ["Duplicate claims get paid", "duplicates get paid"],
  ["Brand owners wait for reports", "brand owners wait"],
  ["Finance has no single trail", "finance has no single trail"]
];
const TODAY = () => `<div class="today"><h2>How promotions usually run today</h2>
  <div class="blocks">
    <div ${reveal(said("today", "approved in a basic workflow"))}><div class="block"><span class="k">Approval</span><span class="v">A basic approval workflow</span></div></div>
    <div ${reveal(said("today", "spreadsheets and email"))}><div class="arrow">→</div></div>
    <div ${reveal(said("today", "spreadsheets and email"))}><div class="block warm"><span class="k">After approval</span><span class="v">Spreadsheets and email</span></div></div>
  </div>
  <ul class="pains">${PAINS.map(([t, p]) => `<li ${reveal(said("today", p))}><span class="x">✕</span>${t}</li>`).join("")}</ul>
  <p class="small">A typical picture across the industry, not any one company</p></div>`;

const ROWS: Array<[string, string, string]> = [
  ["Plan and approve", "Approvers chased by hand; budget checked late", "Approvers named by your rules before you submit, with a live budget check"],
  ["Store proof", "Photos scattered across chats and email", "Shelf photos checked against the store's location and read by AI; unproven stores held"],
  ["Retailer deductions", "Matched by hand in spreadsheets", "Every line matched to the plan by rules; duplicates caught before payment"],
  ["Finance", "Postings keyed by hand; no single trail", "A person approves; rules split each posting into ERP documents; every step on record"],
  ["Brand owner", "Waits for reports, then questions the claim", "Approves, accepts the proof and confirms the claim pack in their own view"],
  ["Changes and rebates", "Emails and side spreadsheets", "Change requests checked against rules; rebates accrued monthly into settlements"]
];
const COMPARE = `<div class="compare"><h2>Today vs with Promotion Governance</h2>
  <table><thead><tr><th></th><th>Today</th><th class="hot">With Promotion Governance</th></tr></thead>
  <tbody>${ROWS.map(([k, a, b], i) => `<tr ${reveal(0.5 + i * 0.95)}><th>${k}</th><td class="was">${a}</td><td class="now">${b}</td></tr>`).join("")}</tbody></table></div>`;

const CLOSE = `<div><div class="logo">${LOGO}</div><h1>Promotion Governance on Kissflow</h1><p class="sub">One trail for trade marketing, finance, field teams, retailers and brand owners</p>
  <div class="steps"><span>Rules decide</span><span>AI reads and explains</span><span class="hot">People approve money</span></div>
  <p class="small">Demo data, fictional companies · ERP simulated · Narration voiced by AI (Gemini text-to-speech) · kissflow.com</p></div>`;

// ── The overlay: cursor, spotlight, fast-forward badge, dip to dark and full-screen cards, in every document ──────
function overlay({ magenta, zoom }: { magenta: string; zoom: number }) {
  // The shells size themselves to 100dvh, which the zoom would scale past the screen (1350 px): the window would then
  // scroll too and slice the top bar. --app-vh gives the shells the screen's height before the zoom, and the window
  // never scrolls, so only the app's own main pane does.
  const css = `
    html, body { overflow: hidden !important }
    #root { zoom: ${zoom}; --app-vh: calc(100dvh / ${zoom}) }
    #dv-cursor { position: fixed; left: 0; top: 0; width: 32px; height: 32px; z-index: 2147483002; pointer-events: none; transition: transform .5s cubic-bezier(.25,1,.5,1), opacity .25s; opacity: 0 }
    #dv-ripple { position: fixed; width: 54px; height: 54px; margin: -27px 0 0 -27px; border-radius: 50%; border: 3px solid ${magenta}; z-index: 2147483001; pointer-events: none; opacity: 0 }
    #dv-ripple.go { animation: dv-ripple .55s ease-out }
    @keyframes dv-ripple { from { transform: scale(.3); opacity: .9 } to { transform: scale(1.4); opacity: 0 } }
    #dv-spot { position: fixed; z-index: 2147482999; pointer-events: none; border-radius: 12px; border: 3px solid ${magenta}; box-shadow: 0 0 0 9999px rgba(12,14,22,.32), 0 0 24px rgba(207,44,145,.45);
      opacity: 0; transition: opacity .35s ease }
    #dv-ff { position: fixed; top: 22px; right: 26px; z-index: 2147483002; pointer-events: none; display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 999px;
      background: rgba(21,23,30,.86); color: #fff; font: 600 18px/1 "IBM Plex Sans", system-ui, sans-serif; letter-spacing: .02em; opacity: 0; transition: opacity .2s ease }
    #dv-ff.on { opacity: 1 }
    #dv-ff svg { width: 22px; height: 22px }
    #dv-fade { position: fixed; inset: 0; background: #0e1016; z-index: 2147483003; opacity: 0; transition: opacity .35s ease; pointer-events: none }
    #dv-card { position: fixed; inset: 0; z-index: 2147483002; background: #15171e; color: #fff; display: flex; align-items: center; justify-content: center; text-align: center;
      font-family: "IBM Plex Sans", system-ui, sans-serif; opacity: 0; transition: opacity .45s ease; pointer-events: none }
    #dv-card.on { opacity: 1 }
    #dv-card .logo { width: 150px; margin: 0 auto 36px } #dv-card .logo svg { width: 100%; height: auto; display: block }
    #dv-card h1 { font-size: 66px; font-weight: 600; letter-spacing: -0.01em; margin: 0 }
    #dv-card h2 { font-size: 50px; font-weight: 600; letter-spacing: -0.01em; margin: 0 0 44px }
    #dv-card p.sub { font-size: 30px; color: #c9ccd6; margin: 16px 0 0 }
    #dv-card p.small { font-size: 19px; color: #8a8fa0; margin: 40px 0 0 }
    #dv-card .steps { display: flex; gap: 16px; justify-content: center; margin-top: 38px; font-size: 22px; color: #e6e8ef }
    #dv-card .steps span { border: 1px solid #343949; border-radius: 999px; padding: 8px 20px }
    #dv-card .steps span.hot { border-color: ${magenta}; color: #fff }
    #dv-card .reveal { opacity: 0; animation: dv-in .5s ease forwards }
    @keyframes dv-in { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
    #dv-card .blocks { display: flex; align-items: center; justify-content: center; gap: 28px }
    #dv-card .block { display: flex; flex-direction: column; gap: 8px; min-width: 400px; padding: 26px 34px; border: 1px solid #343949; border-radius: 16px; background: #1c1f28; text-align: left }
    #dv-card .block.warm { border-color: #6b4a2a }
    #dv-card .block .k { font-size: 19px; text-transform: uppercase; letter-spacing: .08em; color: #8a8fa0 }
    #dv-card .block .v { font-size: 32px; font-weight: 600; color: #fff }
    #dv-card .arrow { font-size: 44px; color: #8a8fa0 }
    #dv-card ul.pains { list-style: none; padding: 0; margin: 46px auto 0; display: inline-flex; flex-direction: column; gap: 14px; text-align: left; font-size: 30px; color: #e6e8ef }
    #dv-card ul.pains li { display: flex; align-items: center; gap: 16px }
    #dv-card ul.pains .x { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; background: rgba(229,90,79,.16); color: #f08a80; font-size: 18px; font-weight: 700 }
    #dv-card .compare { width: 1640px }
    #dv-card .compare h2 { margin-bottom: 34px }
    #dv-card table { width: 100%; border-collapse: collapse; text-align: left; font-size: 23px; line-height: 1.35 }
    #dv-card thead th { font-size: 19px; text-transform: uppercase; letter-spacing: .08em; color: #8a8fa0; font-weight: 600; padding: 0 22px 14px }
    #dv-card thead th.hot { color: ${magenta} }
    #dv-card tbody th { width: 300px; font-weight: 600; color: #fff; padding: 18px 22px; vertical-align: top }
    #dv-card tbody td { padding: 18px 22px; vertical-align: top; border-top: 1px solid #2a2e3b }
    #dv-card tbody th { border-top: 1px solid #2a2e3b }
    #dv-card td.was { width: 520px; color: #9aa0b2 }
    #dv-card td.now { color: #fff; background: rgba(207,44,145,.09) }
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
    // The presenter view of the text: internal decision ids ("(D29)", "one-account demo, D30") and the apply-mode codes
    // ("M1", "(M2)") are reference marks for the project team, not for a client. Only those marks are taken out of the
    // words on screen; the sentences and every figure stay as the app wrote them.
    const CODES: Array<[RegExp, string]> = [
      [/\s*\((?:M[12]|D\d{1,3}(?:\s*[,–-]\s*D?\d{1,3})*)\)/g, ""],
      [/,\s*D\d{1,3}\)/g, ")"],
      [/\bM[12] · /g, ""],
      [/\(M[12], /g, "("],
      [/\bM[12]: waiting/g, "Waiting"]
    ];
    const clean = (n: Node) => {
      if (n.nodeType !== 3) return;
      const v = n.nodeValue ?? "";
      const p = n.parentElement;
      if (p === null || p.closest("script, style, textarea, #dv-card") !== null) return;
      if (/^\s*M[12]\s*$/.test(v)) return void (p.style.display = "none");
      let o = v;
      for (const [re, s] of CODES) o = o.replace(re, s);
      if (o !== v) n.nodeValue = o;
    };
    const sweep = (root: Node) => {
      if (root.nodeType === 3) return clean(root);
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n !== null; n = tw.nextNode()) clean(n);
    };
    hide();
    sweep(document.body);
    new MutationObserver((list) => {
      hide();
      for (const m of list) {
        if (m.type === "characterData") clean(m.target);
        else m.addedNodes.forEach(sweep);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  // The spotlight follows its target on every frame (so a scroll or content loading above it never leaves the box on
  // something else) and is clamped to the pane the target scrolls in. Targets carry data-dv-spot="<id>"; `from` frames
  // only the text from that phrase to the end of its text node.
  const union = (id: string, from: string | null) => {
    const els = Array.from(document.querySelectorAll(`[data-dv-spot="${id}"]`)) as HTMLElement[];
    let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
    for (const el of els) {
      let r: DOMRect = el.getBoundingClientRect();
      if (from !== null) {
        const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n !== null; n = tw.nextNode()) {
          const text = n.nodeValue ?? "";
          const i = text.indexOf(from);
          if (i < 0) continue;
          const rg = document.createRange();
          rg.setStart(n, i);
          rg.setEnd(n, text.length);
          r = rg.getBoundingClientRect();
          break;
        }
      }
      if (r.width === 0 && r.height === 0) continue;
      L = Math.min(L, r.left);
      T = Math.min(T, r.top);
      R = Math.max(R, r.right);
      B = Math.max(B, r.bottom);
    }
    if (L === Infinity) return null;
    return { els, x: L, y: T, w: R - L, h: B - T };
  };
  const scroller = (el: HTMLElement) => {
    let sc = el.parentElement;
    while (sc !== null && sc !== document.body) {
      const o = getComputedStyle(sc).overflowY;
      if ((o === "auto" || o === "scroll") && sc.scrollHeight > sc.clientHeight + 1) return sc;
      sc = sc.parentElement;
    }
    return null;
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
    spot(rect: null) {
      install();
      const s = document.getElementById("dv-spot") as HTMLElement;
      if (w.__dvRaf !== undefined) cancelAnimationFrame(w.__dvRaf as number);
      w.__dvRaf = undefined;
      if (rect === null) s.style.opacity = "0";
    },
    rect(id: string, from: string | null) {
      const u = union(id, from);
      return u === null ? null : { x: u.x, y: u.y, w: u.w, h: u.h };
    },
    /** Scrolls the target's pane so the target sits in view (centred, or from its top when taller than the pane). Returns whether it had to move; `dry` only asks. */
    reveal(id: string, margin: number, dry = false) {
      const u = union(id, null);
      if (u === null) return false;
      const sc = scroller(u.els[0]);
      if (sc === null) return false;
      const b = sc.getBoundingClientRect();
      const top = Math.max(b.top, 0);
      const bottom = Math.min(b.bottom, innerHeight);
      const h = bottom - top;
      const fits = u.h <= h - 2 * margin;
      if (fits && u.y >= top + margin && u.y + u.h <= bottom - margin) return false;
      const delta = fits ? u.y + u.h / 2 - (top + h / 2) : u.y - (top + margin);
      if (Math.abs(delta) < 2) return false;
      if (dry) return true;
      const z = sc.clientHeight > 0 ? b.height / sc.clientHeight : 1;
      sc.scrollBy({ top: delta / z, behavior: "smooth" });
      return true;
    },
    follow(id: string, from: string | null, pad: number) {
      install();
      const s = document.getElementById("dv-spot") as HTMLElement;
      if (w.__dvRaf !== undefined) cancelAnimationFrame(w.__dvRaf as number);
      const measure = () => {
        const u = union(id, from);
        if (u === null) return null;
        let top = 6;
        let bottom = innerHeight - 6;
        const pane = u.els[0].closest("main") ?? scroller(u.els[0]);
        if (pane !== null) {
          const m = pane.getBoundingClientRect();
          top = Math.max(top, m.top + 4);
          bottom = Math.min(bottom, m.bottom - 4);
        }
        const y0 = Math.max(u.y - pad, top);
        const y1 = Math.min(u.y + u.h + pad, bottom);
        return { x: u.x - pad, y: y0, w: u.w + pad * 2, h: Math.max(y1 - y0, 24) };
      };
      let last = "";
      const place = (r: { x: number; y: number; w: number; h: number }) => {
        const k = `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}`;
        if (k === last) return;
        last = k;
        Object.assign(s.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      };
      // Appear in place (no slide from the last target), then track.
      s.style.transition = "none";
      s.style.opacity = "0";
      const r0 = measure();
      if (r0 !== null) place(r0);
      void s.offsetWidth;
      s.style.transition = "opacity .35s ease";
      s.style.opacity = r0 === null ? "0" : "1";
      const tick = () => {
        const r = measure();
        if (r !== null) {
          place(r);
          s.style.opacity = "1";
        }
        w.__dvRaf = requestAnimationFrame(tick);
      };
      w.__dvRaf = requestAnimationFrame(tick);
    },
    ff(label: string | null) {
      install();
      const f = document.getElementById("dv-ff") as HTMLElement;
      if (label !== null) (f.querySelector("span") as HTMLElement).textContent = label;
      f.classList.toggle("on", label !== null);
    },
    fade(on: boolean, instant = false) {
      install();
      const f = document.getElementById("dv-fade") as HTMLElement;
      if (instant) f.style.transition = "none";
      f.style.opacity = on ? "1" : "0";
      void f.offsetWidth;
      f.style.transition = "";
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

type Box = { x: number; y: number; w: number; h: number };
type Dv = {
  cursor(x: number, y: number, show?: boolean): void;
  ripple(x: number, y: number): void;
  spot(r: null): void;
  rect(id: string, from: string | null): Box | null;
  reveal(id: string, margin: number, dry?: boolean): boolean;
  follow(id: string, from: string | null, pad: number): void;
  ff(label: string | null): void;
  fade(on: boolean, instant?: boolean): void;
  card(html: string | null): void;
};
const dv = (page: Page) => ({
  /** Runs fn against the overlay; a role switch can reload the document under it, so a lost context waits for the new page and tries again. */
  run: async <A extends unknown[], R>(fn: (d: Dv, ...a: A) => R, ...a: A): Promise<R> => {
    for (let i = 0; ; i += 1) {
      try {
        return (await page.evaluate(([f, args]) => new Function("d", "args", `return (${f})(d, ...args)`)((window as unknown as { __dv: Dv }).__dv, args), [fn.toString(), a] as const)) as R;
      } catch (e) {
        if (i >= 4 || !/Execution context was destroyed|Cannot find context|navigation/i.test(String(e))) throw e;
        await page.waitForLoadState("domcontentloaded").catch(() => undefined);
        await page.waitForTimeout(300);
      }
    }
  }
});

test("record the v2 narrated demo video", async ({ page }) => {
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
  // Demo data only: nothing reaches Kissflow.
  let kfBlocked = 0;
  await page.route("**/kf-proxy/**", (r) => {
    kfBlocked += 1;
    return r.abort();
  });

  let aiInFlight = 0;
  let aiCalls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/ai-proxy")) {
      aiInFlight += 1;
      aiCalls += 1;
    }
  });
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
    await wait(400);
    while (Date.now() - start < max) {
      if (aiInFlight === 0) {
        await wait(500);
        if (aiInFlight === 0) return;
      }
      await wait(200);
    }
    console.log(`  (AI still busy after ${max / 1000}s)`);
  };
  // ── Spotlight and pointer. Targets are tagged in the page; the box is taken down before anything scrolls, drawn once
  // the target has stopped moving, and then follows it on every frame until the next spot or unspot. ──
  let tagN = 0;
  const tag = async (locs: Locator[]) => {
    const id = `t${(tagN += 1)}`;
    for (const l of locs) await l.first().evaluate((el, v) => el.setAttribute("data-dv-spot", v), id);
    return id;
  };
  /** Waits until the target's box holds still (smooth scrolls, panels and AI text settling above it). */
  const still = async (id: string, from: string | null = null, max = 3000) => {
    const start = Date.now();
    let b: Box | null = null;
    let calm = 0;
    while (Date.now() - start < max && calm < 2) {
      await wait(60);
      const n = await d.run((x, a) => x.rect(a[0], a[1]), [id, from] as [string, string | null]);
      const same = n !== null && b !== null && Math.abs(n.x - b.x) < 0.5 && Math.abs(n.y - b.y) < 0.5 && Math.abs(n.h - b.h) < 0.5 && Math.abs(n.w - b.w) < 0.5;
      calm = same ? calm + 1 : 0;
      b = n;
    }
  };
  const unspot = () => d.run((x) => x.spot(null));
  const reveal = async (id: string, margin: number) => {
    for (let i = 0; i < 3; i += 1) {
      if (!(await d.run((x, a) => x.reveal(a[0], a[1]), [id, margin] as [string, number]))) return;
      await wait(250);
      await still(id);
    }
  };
  type SpotOpts = { pad?: number; scroll?: boolean; ai?: boolean; from?: string };
  const spot = async (target: Locator | Locator[] | null, ms = 2000, o: SpotOpts = {}) => {
    await unspot();
    if (target === null) return;
    if (o.ai === true) await settleAi();
    const locs = Array.isArray(target) ? target : [target];
    await locs[0].first().waitFor({ state: "visible" });
    const id = await tag(locs);
    if (o.scroll !== false) await reveal(id, 16);
    await still(id, o.from ?? null);
    await d.run((x, a) => x.follow(a[0], a[1], a[2]), [id, o.from ?? null, o.pad ?? 8] as [string, string | null, number]);
    await wait(ms);
  };
  const point = async (loc: Locator) => {
    const id = await tag([loc]);
    // Only a target out of view scrolls, and the spotlight comes down first so it never sits over something else.
    if (await d.run((x, a) => x.reveal(a, 12, true), id)) {
      await unspot();
      await reveal(id, 40);
    }
    const b = await d.run((x, a) => x.rect(a, null), id);
    if (b === null) return null;
    const p = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    await d.run((x, q) => x.cursor(q.x, q.y), p);
    await wait(520);
    return p;
  };
  /** Holds until `phrase` of line `id` (which started at `start`) is spoken. */
  const until = async (start: number, id: string, phrase: string) => {
    while (rec.seconds < start + said(id, phrase)) await wait(40);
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
    const over = rec.seconds - (start + dur + PAD);
    if (over > 0.3) console.log(`  (${id} ran ${over.toFixed(1)}s past its line)`);
    while (rec.seconds < start + dur + PAD) await wait(40);
  };
  /** A fast-forward inside or between beats: shown at k× with a badge in the corner (the viewer sees what happened, quickly). */
  const quick = async (setup: () => Promise<void>, k = 6, settle = false) => {
    await unspot();
    await hideCursor();
    await d.run((x, l) => x.ff(l), `${k}×`);
    rec.setSpeed(k);
    await setup();
    if (settle) await settleAi();
    rec.setSpeed(1);
    await d.run((x) => x.ff(null));
    await wait(200);
  };
  /** Background steps between beats (navigation, form fills, AI thinking), waiting for AI to settle. */
  const fast = (setup: () => Promise<void>, k = 10) => quick(setup, k, true);
  /** A cut, for presenter tooling the client should not see: dip to dark, set up off camera, fade back in. */
  const cut = async (setup: () => Promise<void>) => {
    await unspot();
    await d.run((x) => x.fade(true));
    await wait(380);
    rec.pause();
    await setup();
    await settleAi();
    await hideCursor();
    // A new document (or one that moved on) is already dark when the recording resumes, then fades in.
    await d.run((x) => x.fade(true, true));
    await wait(120);
    rec.resume();
    await wait(60);
    await d.run((x) => x.fade(false));
    await wait(420);
  };
  const hash = async (h: string) => {
    await page.evaluate((v) => {
      window.location.hash = v;
    }, h);
    await wait(700);
  };
  const region = (name: string | RegExp, exact = false) => page.getByRole("region", { name, exact });
  const card = (html: string | null) => d.run((x, h) => x.card(h), html);

  // ═══ 1 · Title, over the Ramadan builder (preloaded under the card) ═══
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007");
  await expect(region("Trade activity")).toBeVisible({ timeout: 30_000 });
  await settleAi();
  await rec.start();
  // The screencast sends a frame only when the page repaints: the title fades up from dark once recording runs, so
  // the video opens on it (a card already on screen would send nothing until the next card).
  await d.run((x) => x.fade(true));
  await wait(450);
  await card(TITLE);
  await wait(600);
  rec.resume();
  await d.run((x) => x.fade(false));
  await wait(300);
  await beat("title");

  // ═══ 2 · Today ═══
  await beat("today", async () => {
    await card(TODAY());
  });
  await wait(600);
  await card(null);
  await wait(450);

  // ═══ 3 · Plan: the builder, the budget check, who will approve ═══
  const steps = page.getByRole("navigation", { name: "Builder steps" });
  await beat("plan", async () => {
    await wait(300);
    await spot(page.getByRole("list", { name: "The three parties to the proposal" }), 4200);
    await spot(page.getByRole("complementary", { name: "Plan summary" }), 2200);
  });
  await unspot();
  const budget = region("Step 5 of 6: Budget check");
  await beat("plan-budget", async () => {
    await click(steps.getByRole("link", { name: /Budget check/ }));
    // The step's AI notes ("Why this line") load as a fast-forward, so no half-written card is on screen.
    await quick(async () => {
      await expect(budget).toContainText("97% · attention");
      await settleAi();
    }, 6);
    await spot(budget.getByRole("region", { name: "Checked now" }), 3000);
  });
  await unspot();
  const review = region("Step 6 of 6: Review & submit");
  await beat("plan-route", async () => {
    await click(steps.getByRole("link", { name: /Review & submit/ }));
    await spot(review.getByRole("list", { name: "Approval route" }), 1600);
    await spot(review.getByRole("list", { name: "Bounce checklist" }), 700);
    await quick(async () => {
      await review.getByLabel("Sell-out target for Palmgate Al Ain, cases").fill("600");
      await review.getByLabel("Sell-out target for Palmgate Ras Al Khaimah, cases").fill("600");
      await review.getByRole("button", { name: "Save fixes" }).click();
      await expect(review.getByText(/Saved to the demo data/).first()).toBeVisible();
      await review.getByRole("button", { name: "Submit · AED 610,000" }).scrollIntoViewIfNeeded();
    }, 10);
    await click(review.getByRole("button", { name: "Submit · AED 610,000" }));
    await expect(review.getByRole("region", { name: "Submitted" })).toContainText("Sent to funds review");
    await spot(review.getByRole("region", { name: "Submitted" }), 700);
  });

  // ═══ Approvals: funds, the levels by name, the brand owner ═══
  await fast(async () => {
    await hash("#/finance/approvals/PRM-2027-0007");
    await expect(region("Funds decision: Ramadan Hydration 2027")).toBeVisible();
  });
  const decision = region("Funds decision: Ramadan Hydration 2027");
  await beat("approve-funds", async () => {
    await spot(decision.getByRole("region", { name: "Funds risk" }), 2600);
    await unspot();
    await decision.getByRole("radio", { name: /Approve with note/ }).check();
    await decision.getByRole("button", { name: "Start from the facts" }).click();
    await click(decision.getByRole("button", { name: "Approve with note · AED 610,000" }));
    await expect(decision.getByRole("region", { name: "Decision recorded" })).toContainText("Funds approved");
    await spot(decision.getByRole("region", { name: "Decision recorded" }), 900);
  });
  await fast(async () => {
    await hash("#/approver/decisions/PRM-2027-0007");
    await expect(region("Level decision: Ramadan Hydration 2027")).toBeVisible();
  });
  const brief = region("Level decision: Ramadan Hydration 2027");
  await beat("approve-levels", async () => {
    await click(brief.getByRole("button", { name: "Approve level 1 · AED 610,000" }));
    await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("Level 1 approved");
    const ff = brief.getByRole("region", { name: "Presenter: fast-forward" });
    await spot(ff, 400);
    await click(ff.getByRole("button", { name: "Fast-forward levels 2 and 3" }));
    await expect(brief.getByRole("region", { name: "Level 4 · Commercial Director" })).toBeVisible();
    const route = brief.getByRole("list", { name: "Approval route" });
    await spot(route.getByRole("listitem").filter({ hasText: "Principal approval" }), 500);
    await spot(route.getByRole("listitem").filter({ hasText: "Level 4" }), 1300);
    await unspot();
    await click(brief.getByRole("button", { name: "Approve level 4 · AED 610,000" }));
    await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("Level 4 approved");
  });
  // Daniel approves for Halden; trade terms generated and sent; Faisal accepts and commits the slots: Ramadan is Scheduled.
  await fast(async () => {
    await hash("#/principal/approvals/PRM-2027-0007");
    const principal = region("Principal approval: Ramadan Hydration 2027");
    await principal.getByRole("button", { name: "Approve · AED 610,000" }).click();
    await expect(principal.getByRole("region", { name: "Decision recorded" })).toContainText("agreement issued");
    await hash("#/trade/promotions/PRM-2027-0007?tab=terms");
    const terms = region("Trade terms");
    await terms.getByRole("button", { name: "Generate trade terms" }).click();
    await settleAi(20_000);
    await terms.getByRole("button", { name: "Send to Palmgate Hypermarkets" }).click();
    await expect(terms).toContainText("waiting on Faisal Qureshi at Palmgate Hypermarkets");
    await hash("#/retail/terms/TT-2027-0007");
    await page.getByLabel("Gondola-end slots you commit").fill("Gondola end in all 14 stores for the 4 weeks from 8 Feb 2027");
    await page.getByRole("button", { name: "Accept terms and commit slots" }).click();
    await expect(region("Terms accepted")).toContainText("Ramadan Hydration 2027 is Scheduled");
  }, 8);

  // ═══ Proof in the field: Joel's phone, the AI shelf-photo check, the live status ═══
  await cut(async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("g");
    await goTo(page, "Act 9 · Joel at the shelf", /#\/field\/today$/);
    await expect(page.getByRole("status", { name: "Demo clock" })).toContainText("fast-forwarded", { timeout: 30_000 });
    for (const b of await page.getByRole("button", { name: "Close the guided demo" }).all()) if (await b.isVisible()) await b.click();
    await expect(region("Today's visits")).toBeVisible();
  });
  const photo = region("Shelf photo");
  await beat("field-photo", async () => {
    // The clock bar is fixed above the page: spotlit where it is, never scrolled to.
    await spot(page.getByRole("status", { name: "Demo clock" }), 1200, { scroll: false });
    await unspot();
    await click(region("Today's visits").getByRole("link", { name: "Start the visit" }));
    // The capture page renders, and later the AI photo check runs, inside fast-forwards: no skeleton or half-written card.
    await quick(async () => {
      await expect(page).toHaveURL(/#\/field\/capture\/VS-2027-0007-al-barsha$/);
      await expect(photo.getByRole("button", { name: "Use illustrative photo" })).toBeVisible();
      await wait(300);
    }, 6);
    await click(photo.getByRole("button", { name: "Use illustrative photo" }));
    await quick(async () => {
      await expect(photo.getByRole("list", { name: "AI verdicts" }).getByRole("listitem").first()).toBeVisible({ timeout: 60_000 });
      await settleAi(30_000);
      await expect(photo).not.toContainText("The model is writing", { timeout: 30_000 });
    }, 8);
    const geo = photo.getByText(/geofence/).first();
    if ((await geo.count()) > 0) await spot(geo, 600);
  });
  await beat("field-ai", async () => {
    await spot(photo.getByRole("region", { name: /AI photo check/ }), 4200);
  });
  // The saved visit card shows the stock illustrative shelf, not the photo just read: it plays inside the fast-forward.
  await quick(async () => {
    await photo.getByRole("button", { name: "Save photo" }).click();
    const update = region("Update");
    await update.getByLabel("What did you find?").fill("Price tag is wrong, store manager will fix by 4 pm");
    await update.getByRole("button", { name: /Read the update|Log update and raise the price issue/ }).click();
    // With the model live, it reads the typed words and the code decides what is written once Joel confirms.
    const confirm = update.getByRole("button", { name: /^Confirm/ });
    const logged = update.getByRole("list", { name: "Updates from this visit" });
    await expect(confirm.or(logged).first()).toBeVisible({ timeout: 45_000 });
    if ((await confirm.count()) > 0) await confirm.first().click();
    await expect(update.getByRole("list", { name: "Updates from this visit" })).toContainText("price issue", { timeout: 30_000 });
    await page.getByRole("button", { name: "Complete visit" }).click();
    await expect(region("Visit complete")).toBeVisible();
    await hash("#/trade/execution");
    await expect(page.getByRole("article", { name: "Execution: Ramadan Hydration 2027" }).getByTestId("live-status")).toContainText("12 of 14 stores verified");
  }, 8, true);
  await beat("field-status", async () => {
    const rh = page.getByRole("article", { name: "Execution: Ramadan Hydration 2027" });
    await spot(rh.getByTestId("live-status"), 2600, { pad: 12 });
    const ring = rh.getByLabel("Stores for Ramadan Hydration 2027: 12 verified, 1 issue, 1 not yet visited");
    if ((await ring.count()) > 0) await spot(ring, 1800, { pad: 12 });
    await spot(page.getByRole("status", { name: "Demo clock" }), 800, { scroll: false });
  });

  // ═══ The claim: Summer Chill's deduction read, matched, the hold, the duplicate, the recovery ═══
  await cut(async () => {
    const back = page.getByRole("button", { name: "Back to real time" });
    if ((await back.count()) > 0) await back.first().click();
    await expect(page.getByRole("status", { name: "Demo clock" })).toHaveCount(0);
    await hash("#/claims/inbox/DN-PG-2291");
    await expect(region("Claim position")).toContainText("AED 468,200");
    // The reader runs live (off camera), so the AI card the line talks about shows a live read, not "AI not used".
    const reader = region("AI: What the reader found");
    await reader.getByRole("button", { name: "Read the document with AI" }).click();
    // "read live" is in the waiting line too: wait for the reading itself (it names the printed total). A live read can
    // misread a line, and the code's check on the reading then flags it ("4 of 5 stored lines agree"); that is the
    // wrong take for this line, so the presenter reads again (Regenerate) until the check passes, at most four times.
    for (let attempt = 1; ; attempt += 1) {
      await expect(reader).not.toHaveAttribute("aria-busy", "true", { timeout: 90_000 });
      await expect(reader).toContainText("AED 468,200", { timeout: 90_000 });
      await expect(reader).toContainText("read live");
      if ((await reader.innerText()).includes("5 of 5 stored lines agree")) break;
      if (attempt >= 4) throw new Error("the live read did not pass the code's check in four tries");
      console.log(`  (live read ${attempt} did not pass the code's check; reading again)`);
      await reader.getByRole("button", { name: "Regenerate" }).click();
      await wait(800);
    }
    await settleAi();
    await page.getByRole("main").evaluate((m) => m.scrollTo({ top: 0 }));
  });
  await beat("claim-read", async () => {
    await wait(300);
    await spot(region("Claim position"), 3600);
    await spot(region("AI: What the reader found"), 3000);
  });
  await beat("claim-hold", async () => {
    await spot(region("Evidence gate · line 4"), 3000);
  });
  await beat("claim-dup", async () => {
    // The line's header and the rules' finding under it ("… already claimed on DN-PG-2244"), which the line says.
    const dup = page.getByRole("button", { name: /DN-PG-2291-L5 .*AED 22,800/ });
    await spot([dup, page.getByText(/^Repeats DN-PG-2244-L1 /).first()], 2600);
  });
  // Mariam records the match and sends the dispute, the deduction moves on, and Faisal's reply is written in Palmgate's
  // portal, all before the line, so the recovery is on screen before "46,800" is spoken.
  const motorCity = page.getByRole("group", { name: "Palmgate Motor City" });
  await quick(async () => {
    await recordAct2Match(page);
    await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
    await page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
    await expect(region("Dispute sent")).toBeVisible();
    await wait(500);
    await linkCloseAndDecideAct2(page);
    await hash("#/retail/disputes/DSP-2026-032");
    await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
    await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
    await hash("#/retail/disputes/DSP-2026-031");
    await page.getByRole("group", { name: "Palmgate Silicon Oasis" }).getByText("Accept the deduction").click();
    await page.getByRole("group", { name: "Palmgate Al Qusais" }).getByText("Accept the deduction").click();
    await motorCity.getByText("Send a photo").click();
    await page.getByLabel("Photo for Palmgate Motor City", { exact: true }).setInputFiles({ name: "motor-city-gondola.png", mimeType: "image/png", buffer: readFileSync(path.resolve(HERE, "../public/samples/shelf-al-barsha-illustrative.png")) });
    await settleAi(20_000);
    await expect(page.getByText(/^We accept the deduction for Palmgate Silicon Oasis and Palmgate Al Qusais/).first()).toBeVisible();
  }, 10);
  const reply = page.getByText(/^We accept the deduction for Palmgate Silicon Oasis and Palmgate Al Qusais/).first();
  await spot(reply, 0);
  await beat("claim-recovered", async () => {
    await wait(2200);
    await quick(async () => {
      await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
      await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
      await hash("#/claims/disputes/DSP-2026-031");
      await resolveAsAnalyst(page, { navigate: false });
      await hash("#/claims/inbox/DN-PG-2291");
      await expect(region("Claim position")).toContainText("AED 46,800");
      await wait(300);
    }, 12);
    await spot(region("Claim position"), 1800);
  });

  // ═══ Finance: a person approves the posting, four documents, the simulated ERP ═══
  await fast(async () => {
    await closeProofRework(page);
    await hash("#/finance/posting/PRM-2026-0142");
    await expect(region("Posting approval: Summer Chill").getByRole("list", { name: "Documents to post" }).getByRole("listitem")).toHaveCount(4);
  }, 8);
  const post = region("Posting approval: Summer Chill");
  // The four documents are spotlit before the line starts (it opens on "421,400") and stay up through "simulated ERP";
  // the approval follows on "A person approves it".
  await spot(post.getByRole("list", { name: "Documents to post" }), 0);
  await beat("posting", async () => {
    const start = rec.seconds;
    await until(start, "posting", "A person approves");
    await click(post.getByRole("button", { name: "Approve posting · AED 421,400" }));
    await expect(post.getByRole("region", { name: "Decision recorded" })).toContainText("Posted to the Simulated ERP");
    await spot(post.getByRole("region", { name: "Decision recorded" }), 1500);
  });
  await fast(async () => {
    await hash("#/finance/erp");
    await completeErpOnCatchUp(page, { navigate: false });
    await hash("#/principal/proof/PRM-2026-0142");
    await expect(page.getByRole("list", { name: "Verified shelf photos" })).toBeVisible();
  }, 8);

  // ═══ The brand owner: proof accepted, the claim pack confirmed and paid ═══
  const proof = region("Proof acceptance: Summer Chill");
  await beat("principal-proof", async () => {
    await spot(page.getByRole("list", { name: "Verified shelf photos" }), 2000);
    await unspot();
    await click(proof.getByRole("button", { name: "Accept the proof" }));
    await expect(proof.getByRole("region", { name: "Decision recorded" })).toContainText("Accepted");
    await spot(proof.getByRole("region", { name: "Decision recorded" }), 700);
  });
  await fast(async () => {
    await hash("#/claims/claim-packs/CP-2026-014");
    await expect(region("Pack figures")).toContainText("AED 444,200");
  });
  await beat("claim-pack", async () => {
    await spot(region("Pack figures"), 2400);
    await unspot();
    await click(page.getByRole("button", { name: "Submit to Halden Beverages · AED 444,200" }));
    await expect(page.getByText("Amount fixed at submission")).toBeVisible();
    await quick(async () => {
      await hash("#/principal/overview");
      await region("Claim packs awaiting your confirmation").getByRole("link", { name: /Summer Chill/ }).click();
      await page.getByRole("button", { name: "Confirm AED 444,200" }).click();
      await expect(region("Statement of account")).toContainText("SOA-2026-014");
      await page.getByLabel("Payment reference").fill("HB-PAY-90117");
      await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
      await page.getByRole("button", { name: "Record payment" }).click();
      await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
      // Halden's page has AI cards ("What the support bought"): they finish inside the fast-forward, before the box is drawn.
      await settleAi();
    }, 8);
    await spot(region("Statement of account"), 1500, { ai: true });
  });

  // ═══ The review, and the next plan it drafted ═══
  await fast(async () => {
    await hash("#/trade/reviews/PRM-2026-0142");
    await expect(region("Uplift figures")).toBeVisible();
  });
  await beat("review", async () => {
    await spot(region("Uplift figures"), 2400, { ai: true });
    await spot(page.getByText("Display returned 21.35 incremental cases per AED 1,000; price-off 15.97.").locator("xpath=.."), 2200);
  });
  await beat("next-plan", async () => {
    await spot(region("What the next cycle learns"), 2600);
    await unspot();
    const open = page.getByRole("link", { name: "Open next-cycle draft" });
    if ((await open.count()) > 0) {
      await click(open);
      // The builder renders, and its planner note is written, inside a fast-forward: no skeleton page on screen.
      const from = region("Where this draft came from");
      await quick(async () => {
        await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007/);
        await expect(from).toBeVisible({ timeout: 15_000 });
        await settleAi();
      }, 6);
      await spot(from, 1500, { pad: 10 });
    }
  });
  await unspot();

  // ═══ Second pass: changes, rebates, the agents and configuration start again from a fresh Rehearsal seed at the
  // design instant. The field scenes fast-forwarded the demo clock to March 2027 and the agents caught up to it (the
  // Rebate Accruer opened settlements for months that have not happened on 24 Sep 2026); "Back to real time" does
  // not undo records. Off camera: clear this origin's local storage (the demo snapshot, the clock, the catch-up marks)
  // and load the app again, exactly as the recording started. ═══
  await cut(async () => {
    const origin = new URL(page.url()).origin;
    await page.goto("about:blank");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "local_storage" });
    await cdp.detach();
    await page.goto("/?as=trade#/trade/promotions/PRM-2026-0150?tab=approvals");
    await expect(page.getByRole("status", { name: "Demo clock" })).toHaveCount(0);
    await expect(region("Change requests").getByRole("listitem", { name: "Cancel CHG-2026-0002" })).toContainText("Waiting for the step holder", { timeout: 30_000 });
  });
  const changes = region("Change requests");
  await beat("change", async () => {
    await click(changes.getByRole("button", { name: "Raise a change request" }));
    await click(changes.getByRole("radio", { name: "Cancel" }));
    await changes.getByLabel("Raised by").selectOption({ label: "Omar Haddad · initiator" });
    const eligibility = changes.getByRole("region", { name: "Eligibility" });
    await expect(eligibility).toContainText("Not eligible yet");
    // Only the rule: "Who may cancel now: during the campaign only Khalid Nasser … may cancel."
    await spot(eligibility.locator("p", { hasText: "Who may cancel now" }), 2600);
    // The raise form closes (the page is opened again) before Khalid's valid request is applied.
    await quick(async () => {
      await hash("#/trade/promotions");
      await hash("#/trade/promotions/PRM-2026-0150?tab=approvals");
      await expect(changes.getByRole("region", { name: "Raise a change" })).toHaveCount(0);
      await expect(changes.getByRole("button", { name: "Apply cancel CHG-2026-0002" })).toBeVisible();
    }, 8);
    await click(changes.getByRole("listitem", { name: "Cancel CHG-2026-0002" }).getByRole("button", { name: "Apply cancel CHG-2026-0002" }));
    await expect(changes.getByRole("region", { name: "Change result" })).toContainText("Salma Rashed");
    await hideCursor();
    // The stage it moved to and who decides, not the sentence about how it was applied.
    await spot(changes.getByRole("region", { name: "Change result" }), 1800, { from: "Crisps Bulk Rebate moved to" });
  });

  // ═══ Rebates: an agreement accrues a monthly rebate into a settlement ═══
  await fast(async () => {
    await hash("#/approver/decisions");
    const card = region("Agreement approvals · 1").getByRole("listitem", { name: "Agreement Halden × Dunefresh trade agreement 2026–27" });
    await card.getByRole("button", { name: "Approve at level 2" }).click({ timeout: 15_000 });
    await expect(region("Agreement decision recorded")).toContainText("is now at Principal approval");
    await hash("#/principal/approvals");
    await region("Agreements awaiting you · 1").getByRole("button", { name: "Approve the agreement" }).click({ timeout: 15_000 });
    await expect(region("Agreement decision recorded")).toContainText("Active: the Rebate Accruer accrues it from here");
  }, 8);
  await beat("rebate-accrue", async () => {
    await spot(region("Agreement decision recorded"), 1600);
    await quick(async () => {
      await hash("#/finance/rebates");
      await expect(region("Rebate Accruer")).toContainText("AGR-HAL-DUN-001", { timeout: 15_000 });
    }, 6);
    await spot(region("Rebate Accruer"), 1600);
    await unspot();
    await click(region("Rebate Accruer").getByRole("button", { name: "Run the Accruer now" }));
    await expect(region("Accruer result")).toContainText("REB-2026-0005");
    await spot(region("Accruer result"), 1500);
  });
  await quick(async () => {
    await hash("#/claims/rebates/REB-2026-0005");
    await expect(region("Rebate settlement REB-2026-0005").getByRole("table", { name: "Accrual rows" })).toContainText("Volume rebate · 2%", { timeout: 15_000 });
  }, 6);
  const settlement = region("Rebate settlement REB-2026-0005");
  await beat("rebate-settle", async () => {
    await spot(settlement.getByRole("table", { name: "Accrual rows" }), 1300);
    await unspot();
    await click(settlement.getByRole("button", { name: "Send to posting approval" }));
    await quick(async () => {
      await expect(settlement.getByRole("status")).toContainText("REB-2026-0005 is at Posting approval");
      await hash("#/finance/posting");
      await page.getByRole("listitem", { name: "Rebate posting REB-2026-0005" }).getByRole("button", { name: "Approve and post" }).click({ timeout: 15_000 });
      await expect(region("Rebate posting recorded")).toContainText("REB-2026-0005 posted to the Simulated ERP");
      await hash("#/finance/erp");
      await page.getByRole("listitem", { name: "Rebate awaiting ERP references: REB-2026-0005" }).getByRole("button", { name: "Complete ERP posting" }).click({ timeout: 15_000 });
      await expect(region("Rebate ERP update")).toContainText("completed");
      await hash("#/principal/rebates");
      await expect(page.getByRole("table", { name: "Rebate statement for AGR-HAL-DUN-001" }).getByRole("row", { name: /Aug 2026/ })).toContainText("Completed", { timeout: 15_000 });
    }, 10);
    await spot(page.getByRole("table", { name: "Rebate statement for AGR-HAL-DUN-001" }), 1300);
  });

  // ═══ The agents overnight, and who decides what ═══
  await fast(async () => {
    await hash("#/admin/agents");
    await expect(region("Agent figures")).toContainText("8 of 8");
  });
  await beat("agents", async () => {
    await spot(region("Agent figures"), 2200);
    const settler = region("Straight-Through Settler", true);
    await spot(settler, 1200);
    await point(settler.getByRole("switch", { name: "Straight-Through Settler", exact: true }));
    await wait(1400);
    await hideCursor();
  });
  await beat("honesty", async () => {
    await spot(region("Straight-Through Settler", true), 1900);
    await spot(region("Claim Intake", true), 2000);
  });
  await unspot();

  // ═══ The configuration hub: approval rules without code ═══
  await fast(async () => {
    await hash("#/admin/configuration");
    await expect(page.getByRole("main").getByText("Governed preset", { exact: true })).toBeVisible();
  });
  await beat("config", async () => {
    await spot(page.getByRole("radio", { name: "Lean", exact: true }).locator("xpath=ancestor::*[@role='radiogroup'][1]"), 1800);
    await unspot();
    await click(page.getByRole("radio", { name: "Lean", exact: true }));
    await spot(region("What switching to Lean changes"), 3000);
  });
  await unspot();

  // ═══ Today vs with Promotion Governance, and the close ═══
  await beat("compare", async () => {
    await card(COMPARE);
  });
  await wait(3800);
  await beat("close", async () => {
    await card(CLOSE);
  });
  await wait(1600);
  await d.run((x) => x.fade(true));
  await wait(500);
  rec.finish();
  writeFileSync(path.join(OUT, "audio.json"), JSON.stringify({ duration: rec.seconds + 0.5, clips: audio }, null, 1));
  console.log(`recorded ${rec.seconds.toFixed(1)}s · AI calls ${aiCalls} · Kissflow requests blocked ${kfBlocked}`);
});
