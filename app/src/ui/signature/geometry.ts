// Pure models behind the signature components. Components render; these decide.
import { hashString, mulberry32 } from "@/lib/rng";
import { relativeTime } from "@/lib/format";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface ProofRingModel {
  fraction: number;
  blockedFraction: number;
  complete: boolean;
  label: string;
}

export function proofRingModel(verified: number, total: number, blocked = 0): ProofRingModel {
  if (total <= 0) return { fraction: 0, blockedFraction: 0, complete: false, label: "No stores in scope" };
  const v = Math.max(0, Math.min(verified, total));
  const b = Math.max(0, Math.min(blocked, total - v));
  const complete = v === total;
  const label = complete ? `Evidence complete: ${total} of ${total} stores` : `Evidence ${v} of ${total} stores${b > 0 ? `, ${b} blocked` : ""}`;
  return { fraction: v / total, blockedFraction: b / total, complete, label };
}

export interface EnvelopeFigures {
  cap: number;
  /** Cumulative: settled ≤ claimed ≤ committed. */
  settled: number;
  claimed: number;
  committed: number;
  /** A plan being built, not yet committed. */
  preview?: number;
}
export type EnvelopeSegmentKey = "settled" | "claimed" | "committed" | "preview" | "available";
export interface EnvelopeSegment {
  key: EnvelopeSegmentKey;
  value: number;
  share: number;
}
export type EnvelopeTone = "normal" | "attention" | "critical";

export function envelopeSegments(f: EnvelopeFigures): { segments: EnvelopeSegment[]; usedShare: number; tone: EnvelopeTone } {
  const preview = f.preview ?? 0;
  const used = f.committed + preview;
  const denom = Math.max(f.cap, used);
  const raw: Array<[EnvelopeSegmentKey, number]> = [
    ["settled", f.settled],
    ["claimed", Math.max(0, f.claimed - f.settled)],
    ["committed", Math.max(0, f.committed - f.claimed)],
    ["preview", preview],
    ["available", Math.max(0, f.cap - used)]
  ];
  const usedShare = f.cap > 0 ? used / f.cap : 0;
  const tone: EnvelopeTone = usedShare > 1 ? "critical" : usedShare >= 0.9 ? "attention" : "normal";
  return { segments: raw.map(([key, value]) => ({ key, value, share: denom > 0 ? value / denom : 0 })), usedShare, tone };
}

export const PROMOTION_STAGES = [
  { key: "proposal", label: "Proposal" },
  { key: "budget", label: "Budget" },
  { key: "build", label: "Build" },
  { key: "approve", label: "Approve" },
  { key: "publish", label: "Publish" },
  { key: "readiness", label: "Readiness" },
  { key: "execute", label: "Execute" },
  { key: "claim", label: "Claim" },
  { key: "settle", label: "Settle" },
  { key: "review", label: "Review" }
] as const;
export type StageKey = (typeof PROMOTION_STAGES)[number]["key"];
export type StageFlag = "ok" | "warn" | "blocked";
export interface StageView {
  key: StageKey;
  label: string;
  status: "done" | "current" | "future";
  flag?: StageFlag;
  note?: string;
}

export function lifecycleView(current: StageKey, flags: Partial<Record<StageKey, { flag: StageFlag; note?: string }>> = {}): StageView[] {
  const at = PROMOTION_STAGES.findIndex((s) => s.key === current);
  return PROMOTION_STAGES.map((s, i) => {
    const mark = flags[s.key];
    const status: StageView["status"] = i < at ? "done" : i === at ? "current" : "future";
    return { key: s.key, label: s.label, status, ...(mark !== undefined ? { flag: mark.flag, note: mark.note } : {}) };
  });
}

export function bulletGeometry(progress: number, target?: number): { fill: number; tick: number | undefined } {
  return { fill: clamp01(progress) * 100, tick: target === undefined ? undefined : clamp01(target) * 100 };
}

export type CheckState = "pass" | "warn" | "fail";

export function confidenceTone(c: number): "proof" | "attention" | "critical" {
  return c >= 0.9 ? "proof" : c >= 0.7 ? "attention" : "critical";
}

export interface ShelfOptions {
  display: boolean;
  priceTag: "promo" | "old" | "none";
  brandHue: number;
}
export interface ShelfScene {
  products: Array<{ x: number; y: number; w: number; h: number; hue: number; light: number }>;
  banner: boolean;
  priceTag: ShelfOptions["priceTag"];
}

/** A deterministic, clearly illustrative gondola end (viewBox 200×150). Real photos arrive with the camera flow. */
export function shelfScene(seed: string, opts: ShelfOptions): ShelfScene {
  const rnd = mulberry32(hashString(seed));
  const products: ShelfScene["products"] = [];
  for (const shelfY of [62, 100, 138]) {
    let x = 22;
    for (;;) {
      const w = 11 + Math.floor(rnd() * 9);
      const h = 20 + Math.floor(rnd() * 10);
      if (x + w > 178) break;
      products.push({ x, y: shelfY - h, w, h, hue: rnd() < 0.72 ? opts.brandHue : Math.floor(rnd() * 360), light: 0.55 + rnd() * 0.2 });
      x += w + 2;
    }
  }
  return { products, banner: opts.display, priceTag: opts.priceTag };
}

export type AiState = "ready" | "preview" | "stale" | "unavailable";

export function aiFooter(p: { state: AiState; model?: string; basis?: string; generatedAt?: string; now: number; connectsIn?: string }): string {
  if (p.state === "preview") return `AI preview · connects in ${p.connectsIn ?? "Phase 7"}`;
  if (p.state === "unavailable") return "AI unavailable · showing computed facts only";
  const parts = [p.model ?? "Gemini"];
  if (p.basis !== undefined) parts.push(`basis: ${p.basis}`);
  if (p.generatedAt !== undefined) parts.push(p.state === "stale" ? `last generated ${relativeTime(p.generatedAt, p.now)}` : relativeTime(p.generatedAt, p.now));
  return parts.join(" · ");
}
