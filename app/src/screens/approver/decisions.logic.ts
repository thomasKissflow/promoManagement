// The Approver's Decisions (EXPERIENCE §4.5, Act 7): the authority queue, and beside the promotion open the rules verdict
// with its reasons and the approval brief. The verdict and every figure are computed by the 2C engines; the brief's text is
// an illustrative text written by code from those facts, the fallback when the model is not used (Phase 7 writes it live) (F4: the model may only
// recommend a verdict consistent with the rules verdict, and both are shown).
import { authorityDecisionsBy, authorityForPromotion, pendingStep, planStanding } from "@/domain/engines";
import type { Id, Promotion, World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { approvalFacts, atApproval, briefForecast, inProgress, meanDays, routeView, waitingSince, type ApprovalFacts, type ApprovalSlice, type BriefForecast } from "../shared/approval.logic";
import { personName } from "../shared/people";
import { listText } from "../trade/builder.logic";
import { statusLabelOf } from "../trade/calendar.logic";
import { formatCases, signedPct } from "../trade/reviews.logic";

export type QueueGroup = "mine" | "coming" | "other";

export interface DecisionItem {
  id: Id;
  name: string;
  partnerName: string;
  amount: number;
  /** The matrix row that routed it, short: "Above AED 500K". */
  why: string;
  group: QueueGroup;
  /** Where it stands for this approver: "Awaiting you", "At the funds step", "Being drafted", "With Nadia Khoury". */
  where: string;
  waitingSince: string | null;
  start: string;
}

export interface DecisionQueue {
  mine: DecisionItem[];
  coming: DecisionItem[];
  other: DecisionItem[];
}

export interface BriefSection {
  key: "what" | "why" | "cost" | "forecast" | "risks" | "recommendation";
  label: string;
  text: string;
}

export interface DecisionsView {
  me: { id: Id; name: string; title: string; level: number };
  queue: DecisionQueue;
  selectedId: Id | null;
  selected: {
    facts: ApprovalFacts;
    group: QueueGroup | null;
    forecast: BriefForecast | null;
    brief: BriefSection[];
    /** Why this approver cannot act yet, in plain words; null when it awaits them. */
    notYours: string | null;
    fundsNote: { byName: string; at: string; decision: string; note: string | null } | null;
  } | null;
  stats: { awaiting: number; value: number; avgDays: number | null; decided: number; coming: number; comingValue: number; other: number; otherWith: string | null };
}

/** The authority queue for an approver at `level`: theirs, what is coming to them, and what the matrix routed to another level. */
export function decisionQueue(w: ApprovalSlice, level: number): DecisionQueue {
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const out: DecisionQueue = { mine: [], coming: [], other: [] };
  const open = w.promotions.filter((p) => atApproval(p) || inProgress(p));
  for (const p of open) {
    const a = authorityForPromotion(p, w);
    if (a.next !== "authority") continue;
    const route = routeView(w, p, a);
    const item = (group: QueueGroup, where: string): DecisionItem => ({ id: p.id, name: p.name, partnerName: partner(p.partnerId), amount: p.plannedSpend, why: route.why, group, where, waitingSince: waitingSince(p), start: p.start });
    if (a.requiredLevel === level) {
      const standing = planStanding(p);
      if (standing === "pending_authority") out.mine.push(item("mine", "Awaiting you"));
      else out.coming.push(item("coming", standing === "pending_funds" ? "At the funds step" : standing === "sent_back" ? "Sent back, being reworked" : "Being drafted"));
    } else if (pendingStep(p) === "authority") {
      out.other.push(item("other", `With ${route.approverName ?? route.approverTitle ?? "another approver"}`));
    }
  }
  const byValue = (a: DecisionItem, b: DecisionItem) => b.amount - a.amount || a.id.localeCompare(b.id);
  // Coming to you: the funds step first (it is next), then plans still being drafted.
  const stage = (i: DecisionItem) => (i.where === "At the funds step" ? 0 : 1);
  return { mine: out.mine.sort(byValue), coming: out.coming.sort((a, b) => stage(a) - stage(b) || byValue(a, b)), other: out.other.sort(byValue) };
}

/**
 * How long this person's authority decisions took (days, one decimal), over every one they made: from the step reaching
 * them to their decision. On the spine that is each level they approved, from the decision before it in the chain
 * (funds review for the first level, the level below for the next); off the spine, the legacy authority step from the
 * funds approval (engines/decisionRecord.ts, D113). A decision with no start on record (no funds review ran and no
 * level below) is counted as decided but not timed.
 */
export function averageAuthorityDecisionDays(w: Pick<World, "promotions" | "activity">, personId: Id): { days: number | null; count: number } {
  const decided = w.promotions.flatMap((p) => authorityDecisionsBy(p, personId, w));
  const pairs = decided.flatMap((x) => (x.since === null ? [] : [[x.since, x.decision.at] as const]));
  return { days: meanDays(pairs), count: decided.length };
}

/**
 * The one-screen brief, written by code from the computed facts as an illustrative preview of what the model will write
 * (F4). Its recommendation is always the rules verdict; it never adds a number the engines did not compute.
 */
export function illustrativeBrief(f: ApprovalFacts, fc: BriefForecast | null): BriefSection[] {
  const p = f.promotion;
  const e = f.envelope;
  const out: BriefSection[] = [
    { key: "what", label: "What", text: `${p.name}: ${formatAed(p.plannedSpend)} of ${f.brandName} support at ${f.partnerName}, ${f.storeCount} stores, with ${listText(f.mechanicNames.map((m) => m.toLowerCase()))}.` },
    { key: "why", label: "Why", text: `${p.objective.replace(/\.$/, "")}.${p.origin === "agent" ? " Drafted by the Next-Cycle Planner from the last cycle's review and built by " + f.ownerName + "." : ` Built by ${f.ownerName}.`}` },
    {
      key: "cost",
      label: "Cost",
      text:
        `It takes ${e.shortName} to ${e.pct} of its ${formatAed(e.cap)} cap, leaving ${formatAed(e.availableAfter)}.` +
        (f.guardian.proposal !== null ? ` The Budget Guardian proposes moving ${formatAed(f.guardian.proposal.amount)} from ${f.guardian.proposal.lineId}, which would bring it to ${f.guardian.proposal.afterPct}.` : "")
    }
  ];
  if (fc !== null) {
    out.push({
      key: "forecast",
      label: "Forecast",
      text: `${formatCases(fc.incLow)} to ${formatCases(fc.incHigh)} incremental cases over a ${formatCases(fc.baseline)}-case baseline. The margin return is ${signedPct(fc.roi)}${fc.roi < 0 ? ", so the case rests on volume and share, not on margin" : ""}.`
    });
  }
  const risks = [`Funds risk is ${f.risk.bandLabel.toLowerCase()} (${f.risk.score}/100)${f.risk.sentence !== null ? `: ${f.risk.sentence}` : ""}.`];
  if (f.bounce.blocking.length > 0) risks.push(`${f.bounce.blocking.length} ${f.bounce.blocking.length === 1 ? "issue" : "issues"} would get it sent back: ${listText(f.bounce.blocking.map(lower))}.`);
  if (f.bounce.advisory.length > 0) risks.push(`Advisory: ${listText(f.bounce.advisory.map(lower))}.`);
  out.push({ key: "risks", label: "Risks", text: risks.join(" ") });
  const asks: string[] = [];
  if (f.guardian.proposal !== null) asks.push(`record the ${formatAed(f.guardian.proposal.amount)} reallocation`);
  if (f.bounce.advisory.some((a) => a.includes("slots"))) asks.push(`ask for ${f.banner}'s slot commitment before terms go out`);
  if (f.risk.band !== "low") asks.push("hold claims to the approved amount");
  const rec =
    f.verdict.verdict === "hold"
      ? `Hold: ${listText(f.verdict.holds.map((h) => lower(h.replace(/\.$/, ""))))}.`
      : f.verdict.verdict === "approve_with_note"
        ? `Approve with note${asks.length > 0 ? `: ${listText(asks)}` : ""}.`
        : "Approve.";
  out.push({ key: "recommendation", label: "Recommendation", text: rec });
  return out;
}

const lower = (s: string): string => (s.length > 0 && !/^[A-Z][A-Z]/.test(s) && !/^(Palmgate|Dunefresh|Souqline|AED)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

export function decisionsView(w: ApprovalSlice, id: Id | undefined, personId: Id, asOf: string): DecisionsView {
  const person = w.people.find((x) => x.id === personId);
  const level = person?.approverLevel ?? 0;
  const queue = decisionQueue(w, level);
  const selectedId = id ?? queue.mine[0]?.id ?? queue.coming[0]?.id ?? queue.other[0]?.id ?? null;
  const facts = selectedId === null ? null : approvalFacts(w, selectedId, asOf);
  let selected: DecisionsView["selected"] = null;
  if (facts !== null) {
    const all = [...queue.mine, ...queue.coming, ...queue.other];
    const group = all.find((i) => i.id === facts.promotion.id)?.group ?? null;
    const forecast = briefForecast(w, facts.promotion.id, asOf);
    const funds = [...facts.promotion.approvals].reverse().find((a) => a.step === "funds");
    selected = {
      facts,
      group,
      forecast,
      brief: illustrativeBrief(facts, forecast),
      notYours: notYours(facts.promotion, group, facts, w),
      fundsNote: funds === undefined ? null : { byName: personName(w.people, funds.byId), at: funds.at, decision: funds.decision, note: funds.note }
    };
  }
  const avg = averageAuthorityDecisionDays(w, personId);
  const otherWith = queue.other[0]?.where.replace(/^With /, "") ?? null;
  return {
    me: { id: personId, name: person?.name ?? personId, title: person?.title ?? "Approver", level },
    queue,
    selectedId,
    selected,
    stats: {
      awaiting: queue.mine.length,
      value: queue.mine.reduce((a, i) => a + i.amount, 0),
      avgDays: avg.days,
      decided: avg.count,
      coming: queue.coming.length,
      comingValue: queue.coming.reduce((a, i) => a + i.amount, 0),
      other: queue.other.length,
      otherWith
    }
  };
}

function notYours(p: Promotion, group: QueueGroup | null, f: ApprovalFacts, w: Pick<World, "people">): string | null {
  const step = pendingStep(p);
  if (step === "authority" && group === "mine") return null;
  if (step === "funds") return `${w.people.find((x) => x.role === "finance")?.name ?? "Commercial Finance"} decides the funds step first; it reaches you after that.`;
  if (inProgress(p)) return `${f.ownerName} is still building this plan (${statusLabelOf(p).toLowerCase()}); it reaches you after submission and the funds step.`;
  if (step === "authority") return `The authority matrix routes this to ${f.route.approverName ?? f.route.approverTitle ?? "another approver"} (${f.route.approverTitle ?? "authority"}): ${lower(f.route.why)}.`;
  return `${statusLabelOf(p)}: there is no decision to make here.`;
}
