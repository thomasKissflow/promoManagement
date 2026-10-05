import { describe, expect, it } from "vitest";
import { DEV_PATHS, PAGES, RECORD_PAGES } from "@/app/pages";
import { findPage } from "@/app/roles";
import type { Promotion } from "@/domain/types";
import { act9Message, flattenScenes, GUIDED_STEPS, guidedKey, isAt, landsOn, neighbour, progressOf, SIDE_STEPS, STORY_STEPS, stepIndex, targetPath } from "./guided.logic";
import { GUIDED_SCENES, type GuidedTarget } from "./guidedSteps";

const step = (id: string) => {
  const s = GUIDED_STEPS.find((x) => x.id === id);
  if (s === undefined) throw new Error(`no step ${id}`);
  return s;
};

/** A target is registered when it lands on a real screen: a nav page's story screen, a record screen, or a dev route. */
function registered(t: GuidedTarget): boolean {
  if (t.kind === "dev") return (DEV_PATHS as readonly string[]).includes(t.path);
  if (findPage(t.role, t.page) === undefined) return false;
  const key = `${t.role}/${t.page}`;
  return t.record === undefined ? PAGES[key] !== undefined : RECORD_PAGES[key] !== undefined;
}

describe("guided demo steps", () => {
  it("land every Go on a registered screen, never a placeholder", () => {
    expect(GUIDED_STEPS.filter((s) => !registered(s.target)).map((s) => s.id)).toEqual([]);
  });
  it("tell a stray target from a registered one", () => {
    expect(registered({ kind: "page", role: "claims", page: "inbox", record: "DN-PG-2291" })).toBe(true);
    expect(registered({ kind: "page", role: "trade", page: "workspace", record: "X" })).toBe(false); // no record screen
    expect(registered({ kind: "page", role: "retail", page: "nowhere" })).toBe(false);
  });
  it("walk Acts 1 to 9 in order, then the Close, then the side trips", () => {
    const labels = [...new Set(STORY_STEPS.map((s) => s.scene.label))];
    expect(labels).toEqual(["Act 1", "Act 2", "Act 3", "Act 4", "Act 5", "Act 6", "Act 7", "Act 8", "Act 9", "Close"]);
    expect(GUIDED_STEPS.slice(0, STORY_STEPS.length)).toEqual(STORY_STEPS);
    expect(SIDE_STEPS.length).toBeGreaterThanOrEqual(5);
    expect(SIDE_STEPS.every((s) => s.scene.kind === "side")).toBe(true);
    expect(new Set(GUIDED_STEPS.map((s) => s.id)).size).toBe(GUIDED_STEPS.length);
  });
  it("switch to the role each beat of the story needs", () => {
    expect(STORY_STEPS.map((s) => (s.target.kind === "page" ? s.target.role : "dev"))).toEqual([
      "executive", "claims", "claims", "retail", "claims", "trade", "finance", "finance", "principal", "claims", "principal", "trade", "trade", "finance", "approver", "principal", "trade", "retail", "retail", "field", "trade", "trade", "executive"
    ]);
  });
  it("keep each talking point to one or two sentences, with the act's shows line (Act 8 has none in the storyline)", () => {
    const sentences = (t: string) => t.split(/[.!?](?:\s|$)/).filter((x) => x.trim() !== "").length;
    expect(GUIDED_STEPS.filter((s) => sentences(s.talkingPoint) > 2).map((s) => s.id)).toEqual([]);
    expect(GUIDED_SCENES.filter((s) => s.shows === null).map((s) => s.id)).toEqual(["act-8"]);
  });
  it("carry the story numbers in the talking points", () => {
    expect(step("act-1").talkingPoint).toContain("9 lines cleared for posting for AED 486K");
    expect(step("act-2").talkingPoint).toMatch(/468,200.*420,000.*277,400.*36,000.*22,800/);
    expect(step("act-2-finance").talkingPoint).toContain("Insufficient proof + Send to posting");
    expect(step("act-3-posting").talkingPoint).toMatch(/421,400.*four documents.*Simulated ERP/);
    expect(step("act-4-mariam").talkingPoint).toContain("AED 444,200");
    expect(step("act-3-mariam").talkingPoint).toContain("AED 58,800 disputed, 46,800 recovered, 12,000 accepted");
    expect(step("act-5").talkingPoint).toMatch(/\+33\.94%.*7,610\.96.*21\.35.*15\.97/);
    expect(step("act-6").talkingPoint).toMatch(/97%.*AED 40,000.*Al Ain and Ras Al Khaimah/);
    expect(step("act-7-arjun").talkingPoint).toMatch(/97%.*medium.*18%.*610K/);
    expect(step("act-7-levels").talkingPoint).toMatch(/co-author.*fast-forward.*60%.*500K/);
    expect(step("act-9-rania").talkingPoint).toContain("12 of 14 stores verified; 1 price issue; 1 store not yet visited");
    expect(step("close").scene.shows).toBe("The loop closed: Summer Chill's proof and lessons became Ramadan's plan.");
  });
  it("carry the presenter notes for Acts 8 and 9", () => {
    expect(step("act-8-readiness").note).toMatch(/starts at the confirmed cases.*1,176 at Palmgate Deira.*24-case shortfall/);
    expect(step("act-9-joel").note).toMatch(/demo location/);
  });
  it("say the Settler clears lines and never settles or posts them (D55, D29)", () => {
    const copy = GUIDED_SCENES.flatMap((s) => s.beats.flatMap((b) => [b.talkingPoint, b.note ?? ""]));
    expect(copy.filter((t) => /\bsettled\b|\bsettles\b/i.test(t))).toEqual([]);
    expect(copy.filter((t) => /Settler (posted|posts)/.test(t))).toEqual([]);
  });
  it("land Acts 2 to 5 and 9 on the activity spine's pages", () => {
    expect(["act-2-finance", "act-3-rework", "act-3-posting", "act-3-erp", "act-4-accept", "act-9-proof"].map((id) => targetPath(step(id).target))).toEqual([
      "/claims/finance-review/PRM-2026-0142", "/trade/execution/PRM-2026-0142", "/finance/posting/PRM-2026-0142", "/finance/erp", "/principal/proof/PRM-2026-0142", "/trade/execution/PRM-2027-0007"
    ]);
    expect(step("act-5").note).toContain("Accept as Halden (fast-forward, recorded)");
    expect(step("act-3-rework").note).toContain("recorded for Rania Aziz");
  });
  it("only fast-forward on Act 9, and never run all agents", () => {
    expect(GUIDED_STEPS.filter((s) => s.action !== undefined).map((s) => [s.id, s.action])).toEqual([["act-9-joel", "act9-fast-forward"], ["side-kam", "side-kam-fast-forward"]]);
  });
  it("use plain, sentence-case copy", () => {
    const copy = GUIDED_SCENES.flatMap((s) => [s.title, s.shows ?? "", ...s.beats.flatMap((b) => [b.name, b.talkingPoint, b.note ?? ""])]);
    expect(copy.filter((t) => /\b(successfully|seamless|unlock|please)\b/i.test(t))).toEqual([]);
    expect(copy.filter((t) => t !== "" && t[0] !== t[0].toUpperCase())).toEqual([]);
  });
});

describe("guided demo navigation", () => {
  it("builds each Go's route, with the record and the tab", () => {
    expect(targetPath(step("act-1").target)).toBe("/executive/cockpit");
    expect(targetPath(step("act-2").target)).toBe("/claims/inbox/DN-PG-2291");
    expect(targetPath(step("act-8-terms").target)).toBe("/trade/promotions/PRM-2027-0007?tab=terms");
    expect(targetPath(step("side-data").target)).toBe("/dev/data");
  });
  it("says who the presenter becomes and where they land", () => {
    expect(landsOn(step("act-2").target)).toEqual({ who: "Claims Analyst · Mariam Saleh", where: "Deductions · DN-PG-2291" });
    expect(landsOn(step("act-8-terms").target)).toEqual({ who: "Trade Marketing · Rania Aziz", where: "Promotions · PRM-2027-0007 · Terms tab" });
    expect(landsOn(step("act-9-joel").target)).toEqual({ who: "Field Merchandiser · Joel Fernandes", where: "Today" });
    expect(landsOn(step("side-data").target)).toEqual({ who: "Presenter", where: "Demo data" });
  });
  it("heads a single-beat act with its title and a multi-beat act with the beat", () => {
    expect(step("act-1").heading).toBe("Act 1 · Where's the money?");
    expect(step("act-3-faisal").heading).toBe("Act 3 · Faisal replies");
    expect(step("side-agents").heading).toBe("The agent console");
  });
  it("restores a stored position, and starts at Act 1 otherwise", () => {
    expect(stepIndex("act-7-levels")).toBe(step("act-7-levels").index);
    expect(stepIndex(null)).toBe(0);
    expect(stepIndex("act-99")).toBe(0);
  });
  it("steps forward and back, and stops at either end", () => {
    expect(neighbour(0, -1)).toBeNull();
    expect(neighbour(0, 1)).toBe(1);
    expect(neighbour(GUIDED_STEPS.length - 1, 1)).toBeNull();
    expect(GUIDED_STEPS[neighbour(step("close").index, 1) ?? -1]?.scene.kind).toBe("side");
  });
  it("shows the step indicator on and off the story path", () => {
    expect(progressOf(step("act-1"))).toEqual({ label: "Step 1 of 23", value: 1, max: 23 });
    expect(progressOf(step("close")).label).toBe("Step 23 of 23");
    expect(progressOf(SIDE_STEPS[1]).label).toBe(`Side trip 2 of ${SIDE_STEPS.length}`);
  });
  it("knows when the app is showing a step's page", () => {
    expect(isAt(step("act-8-terms").target, "/trade/promotions/PRM-2027-0007", "?tab=terms")).toBe(true);
    expect(isAt(step("act-8-terms").target, "/trade/promotions/PRM-2027-0007", "")).toBe(false);
    expect(isAt(step("act-1").target, "/executive/cockpit", "")).toBe(true);
  });
  it("flattens scenes in order, whatever their size", () => {
    const flat = flattenScenes(GUIDED_SCENES.slice(3, 5));
    expect(flat.map((s) => [s.index, s.id])).toEqual([[0, "act-4-accept"], [1, "act-4-mariam"], [2, "act-4-daniel"], [3, "act-5"]]);
  });
});

describe("guided demo keys", () => {
  const key = (k: string, over: Partial<{ altKey: boolean; ctrlKey: boolean; metaKey: boolean; typing: boolean }> = {}) => guidedKey({ key: k, altKey: false, ctrlKey: false, metaKey: false, typing: false, ...over });
  it("G shows or hides the guide; ] and [ step", () => {
    expect([key("g"), key("G"), key("]"), key("[")]).toEqual(["toggle", "toggle", "next", "previous"]);
  });
  it("leave typing, modifiers and other keys alone", () => {
    expect([key("g", { typing: true }), key("g", { metaKey: true }), key("k", { ctrlKey: true }), key("]", { altKey: true }), key("Enter")]).toEqual([null, null, null, null, null]);
  });
});

describe("what Act 9's Go did", () => {
  const promotion = { id: "PRM-2027-0007", name: "Ramadan Hydration 2027" } as Promotion;
  it("says where the clock went and what was written", () => {
    expect(act9Message({ kind: "ran", promotion, target: "2027-03-04T10:40:00+04:00", result: { photos: 12, visitsPlanned: 14, visitsCompleted: 12, advanced: true, moves: ["Readiness confirmed for Rania Aziz on the start date (presenter fast-forward)"] } })).toEqual({
      tone: "proof",
      text: "Demo clock moved to 4 Mar 2027, 10:40. Into execution on the activity's own steps: Readiness confirmed for Rania Aziz on the start date (presenter fast-forward). Simulated field activity written: 12 verified shelf photos, 14 visits planned."
    });
    expect(act9Message({ kind: "ran", promotion, target: "2027-03-04T10:40:00+04:00", result: { photos: 0, visitsPlanned: 0, visitsCompleted: 0, advanced: false, moves: [] } }).text).toBe("Demo clock moved to 4 Mar 2027, 10:40. Simulated field activity written: 0 verified shelf photos, 0 visits planned.");
  });
  it("explains why nothing moved", () => {
    expect(act9Message({ kind: "not_approved", promotion })).toEqual({ tone: "attention", text: "Ramadan Hydration 2027 is not approved yet, so the clock did not move. Walk Acts 6 to 8 first." });
    expect(act9Message({ kind: "done", promotion, target: "2027-03-04T10:40:00+04:00" }).tone).toBe("proof");
    expect(act9Message({ kind: "ended", promotion }).text).toContain("Back to real time");
    expect(act9Message({ kind: "missing" }).text).toContain("Reset demo");
  });
});
