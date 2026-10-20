// Suggested questions per role (Phase 10). Each names the tool and arguments that answer it, so the panel can answer
// it straight from the tools, labelled Rules, when AI is off, has no key or fails. Record names come from the data
// the role may see (the scoped world), never from a hard-coded id.
import { exceptionQueue, isInMarket, pendingStep, reviewablePromotionIds } from "@/domain/engines";
import type { RoleKey } from "@/domain/types";
import { runTool, scopeWorld, type CopilotSlice, type ToolContext, type ToolName, type ToolResult } from "./tools";

export interface Suggestion {
  id: string;
  question: string;
  tool: ToolName;
  args: Record<string, string | number>;
}

/** Act 1's beat, word for word (STORYLINE Act 1). */
export const ACT1_QUESTION = "Which retailer over-claimed most this quarter?";

const s = (id: string, question: string, tool: ToolName, args: Suggestion["args"] = {}): Suggestion => ({ id, question, tool, args });

export function suggestionsFor(role: RoleKey, world: CopilotSlice, ctx: ToolContext): Suggestion[] {
  const w = scopeWorld(world, ctx.scope);
  const overClaims = s("over-claims", ACT1_QUESTION, "over_claims_by_partner", { period: "last_90_days" });
  const queue = s("queue", "What is in the exception queue?", "exception_queue");
  const disputes = s("disputes", "Which disputes are due soonest?", "disputes_due");
  const overnight = s("overnight", "What did the agents do overnight?", "agent_runs", { window: "overnight" });
  const week = s("agents-week", "Which agents ran in the last 7 days?", "agent_runs", { window: "last_7_days" });
  const mechanics = s("mechanics", "Which mechanics return most per dirham?", "top_mechanics_by_return", { limit: 5 });
  const envelopes = s("envelopes", role === "principal" ? "Where do my envelopes stand?" : "Where do the envelopes stand?", "envelope_position");
  // The claim with the most value at risk, else the latest open claim the role can see.
  const atRisk = exceptionQueue(w)[0]?.claimId ?? [...w.claims].filter((c) => c.status === "open" && c.deduction?.claimRoute == null).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0]?.id;
  const claim = atRisk === undefined ? [] : [s("claim", `Where does claim ${atRisk} stand?`, "claim_status", { claim: atRisk })];
  // The latest reviewed promotion (Act 5), and the first plan waiting for a decision (Act 7).
  const reviewed = reviewablePromotionIds(w, ctx.asOf).map((id) => w.promotions.find((p) => p.id === id)).filter((p) => p !== undefined).sort((a, b) => b.end.localeCompare(a.end) || a.id.localeCompare(b.id))[0];
  const perform = reviewed === undefined ? [] : [s("review", `How did ${reviewed.name} perform?`, "promotion_summary", { promotion: reviewed.id })];
  const waiting = w.promotions.find((p) => pendingStep(p) === "authority") ?? w.promotions.find((p) => pendingStep(p) === "funds");
  const decide = waiting === undefined ? [] : [s("decision", `Summarise ${waiting.name}`, "promotion_summary", { promotion: waiting.id })];
  const inMarket = w.promotions.find(isInMarket);
  const market = inMarket === undefined ? [] : [s("in-market", `How is ${inMarket.name} going?`, "promotion_summary", { promotion: inMarket.id })];
  const owner = w.principals.find((p) => w.supportEnvelopes.some((e) => e.principalId === p.id));
  const ownerEnv = owner === undefined ? [] : [s("owner-envelopes", `How full are the ${owner.name} envelopes?`, "envelope_position", { brandOwner: owner.name })];

  const byRole: Record<RoleKey, Suggestion[]> = {
    executive: [overClaims, overnight, queue, mechanics],
    claims: [queue, disputes, ...claim, overClaims],
    trade: [mechanics, ...perform, envelopes, ...market],
    finance: [envelopes, ...ownerEnv, queue, overClaims],
    approver: [...decide, envelopes, mechanics],
    field: [...market, ...perform],
    principal: [envelopes, mechanics, ...perform],
    retail: [...claim, disputes],
    admin: [overnight, week, queue]
  };
  return byRole[role];
}

/** A typed question that is one of the suggestions (case and punctuation aside), for the Rules fallback. */
export function matchSuggestion(question: string, list: readonly Suggestion[]): Suggestion | null {
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return list.find((x) => norm(x.question) === norm(question)) ?? null;
}

/** The Rules answer to a suggestion: its tool run directly, no model. */
export function rulesAnswer(sug: Suggestion, world: CopilotSlice, ctx: ToolContext): ToolResult {
  return runTool(sug.tool, sug.args, world, ctx);
}
