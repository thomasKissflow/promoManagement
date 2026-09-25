import { useLiveAi } from "@/ai/useLiveAi";
import type { Actor, AiOutput } from "@/domain/types";
import { plannerRationaleSpec } from "./aiFacts.logic";
import { LiveAiCard } from "./LiveAiCard";

/**
 * G5: why the Next-Cycle Planner drafted this mix, one line per mechanic line, written live from the planner's rule
 * reasons (Phase 7) and stored on the recommendation. The Workspace and the builder show the same record.
 */
export function PlannerRationale({ recommendationId, sourceName, draftName, mix, stored, by }: {
  recommendationId: string;
  sourceName: string;
  draftName: string;
  mix: ReadonlyArray<{ name: string; plannedSpend: number; reason: string }>;
  stored: AiOutput | null;
  by: Actor;
}) {
  const spec = plannerRationaleSpec({ sourceName, draftName, mix });
  const ai = useLiveAi({
    feature: "nextCycleRationale",
    kind: "next_cycle_rationale",
    recordRef: { kind: "recommendation", id: recommendationId },
    tag: "AI + rules",
    basis: "the planner's rule reasons for each line",
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => r,
    by
  });
  return (
    <LiveAiCard
      ai={ai}
      title="Why the planner drafted this mix"
      tag="AI + rules"
      basis="the planner's rule reasons for each line"
      fallback={stored !== null ? { state: "preview", basis: stored.basis, body: stored.text } : { state: "preview" }}
    />
  );
}
