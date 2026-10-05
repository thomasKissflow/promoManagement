// The guided demo's pure half: the flat step order, where each Go lands, the step indicator, the keyboard map and the
// copy for what Act 9's Go did. GuidedDemo.tsx stays a thin shell over this.
import { findPage, pagePath, recordPath, ROLES } from "@/app/roles";
import { formatDateTime } from "@/lib/format";
import { startMovesText, type Act9Outcome } from "@/screens/shared/fieldActivity.logic";
import { GUIDED_SCENES, type GuidedBeat, type GuidedScene, type GuidedTarget } from "./guidedSteps";

export interface GuidedStep extends GuidedBeat {
  scene: GuidedScene;
  /** Position in GUIDED_STEPS. */
  index: number;
  /** On the storyline (an act or the Close), not a side trip. */
  story: boolean;
  /** "Act 3 · Faisal replies"; a single-beat act reads "Act 1 · Where's the money?". */
  heading: string;
}

export function flattenScenes(scenes: readonly GuidedScene[]): GuidedStep[] {
  const steps: GuidedStep[] = [];
  for (const scene of scenes) {
    for (const beat of scene.beats) {
      const heading = scene.kind === "side" ? scene.title : `${scene.label} · ${scene.beats.length === 1 ? scene.title : beat.name}`;
      steps.push({ ...beat, scene, index: steps.length, story: scene.kind !== "side", heading });
    }
  }
  return steps;
}

export const GUIDED_STEPS: GuidedStep[] = flattenScenes(GUIDED_SCENES);
export const STORY_STEPS = GUIDED_STEPS.filter((s) => s.story);
export const SIDE_STEPS = GUIDED_STEPS.filter((s) => !s.story);

/** The hash route a Go button navigates to, e.g. "/trade/promotions/PRM-2027-0007?tab=terms". */
export function targetPath(t: GuidedTarget): string {
  if (t.kind === "dev") return t.path;
  const path = t.record === undefined ? pagePath(t.role, t.page) : recordPath(t.role, t.page, t.record);
  return t.query === undefined ? path : `${path}?${t.query}`;
}

/** Who the presenter becomes and where they land: "Claims Analyst · Mariam Saleh" and "Deductions · DN-PG-2291". */
export function landsOn(t: GuidedTarget): { who: string; where: string } {
  if (t.kind === "dev") return { who: "Presenter", where: t.label };
  const role = ROLES[t.role];
  const page = findPage(t.role, t.page)?.label ?? t.page;
  return { who: `${role.label} · ${role.person}`, where: [page, t.record, t.detail].filter((x) => x !== undefined).join(" · ") };
}

/** A stored step id back to a position; anything unknown starts at Act 1. */
export function stepIndex(id: string | null, steps: readonly GuidedStep[] = GUIDED_STEPS): number {
  const i = steps.findIndex((s) => s.id === id);
  return i < 0 ? 0 : i;
}

/** The step before or after, or null at either end. Side trips follow the Close. */
export function neighbour(index: number, dir: 1 | -1, count: number = GUIDED_STEPS.length): number | null {
  const next = index + dir;
  return next < 0 || next >= count ? null : next;
}

/** The step indicator: "Step 4 of 16" on the storyline, "Side trip 2 of 7" off it. */
export function progressOf(step: GuidedStep): { label: string; value: number; max: number } {
  if (step.story) {
    const n = STORY_STEPS.indexOf(step) + 1;
    return { label: `Step ${n} of ${STORY_STEPS.length}`, value: n, max: STORY_STEPS.length };
  }
  const n = SIDE_STEPS.indexOf(step) + 1;
  return { label: `Side trip ${n} of ${SIDE_STEPS.length}`, value: n, max: SIDE_STEPS.length };
}

/** True when the app is showing the step's target (the hash route's path and search). */
export function isAt(t: GuidedTarget, pathname: string, search: string): boolean {
  return targetPath(t) === `${pathname}${search}`;
}

export type GuidedKey = "toggle" | "next" | "previous";

/**
 * The presenter's keys: G shows or hides the guide, ] and [ step forward and back. Never while typing, inside a menu or
 * list, or with a modifier held (⌘K and the browser's own shortcuts stay theirs).
 */
export function guidedKey(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; typing: boolean }): GuidedKey | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.typing) return null;
  if (e.key === "g" || e.key === "G") return "toggle";
  if (e.key === "]") return "next";
  if (e.key === "[") return "previous";
  return null;
}

/** What Act 9's Go did, for the step in the panel. */
export function act9Message(outcome: Act9Outcome): { tone: "proof" | "attention"; text: string } {
  switch (outcome.kind) {
    case "ran":
      return {
        tone: "proof",
        text: `Demo clock moved to ${formatDateTime(outcome.target)}. ${startMovesText(outcome.result.moves)}Simulated field activity written: ${outcome.result.photos} verified shelf photos, ${outcome.result.visitsPlanned} visits planned.`
      };
    case "done":
      return { tone: "proof", text: `Already in the window of ${outcome.promotion.name}, with the simulated field activity written.` };
    case "not_approved":
      return { tone: "attention", text: `${outcome.promotion.name} is not approved yet, so the clock did not move. Walk Acts 6 to 8 first.` };
    case "ended":
      return { tone: "attention", text: `The demo clock is past the window of ${outcome.promotion.name}. Use Back to real time, or Reset demo.` };
    case "missing":
      return { tone: "attention", text: "Ramadan Hydration 2027 is not in the demo data. Reset demo to bring it back." };
  }
}
