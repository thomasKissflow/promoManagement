// Rules verdict for the approval brief (F4): Approve / Approve with note / Hold, with the reasons that decided it.
// The AI brief may only recommend a verdict consistent with this one, and both are shown.
import type { AuthorityDecision } from "./authority";
import type { BounceReport } from "./bounce";
import { pct } from "./common";
import { DEFAULT_ENVELOPE_THRESHOLDS, type EnvelopePosition, type EnvelopeThresholds } from "./envelope";
import type { FundsRisk } from "./fundsRisk";

export type RulesVerdict = "approve" | "approve_with_note" | "hold";

export interface RulesVerdictInput {
  envelope: EnvelopePosition;
  risk: FundsRisk;
  bounce: BounceReport;
  authority: AuthorityDecision;
  partnerName: string;
  thresholds?: EnvelopeThresholds;
}

export interface RulesVerdictResult {
  verdict: RulesVerdict;
  holds: string[];
  notes: string[];
  label: "Approve" | "Approve with note" | "Hold";
}

export function rulesVerdict(i: RulesVerdictInput): RulesVerdictResult {
  const t = i.thresholds ?? DEFAULT_ENVELOPE_THRESHOLDS;
  const used = i.envelope.utilisationWithPreview;
  const holds: string[] = [];
  const notes: string[] = [];
  if (used > t.holdPct) holds.push(`The envelope would be at ${pct(used)}% of its cap.`);
  const blocking = i.bounce.flags.filter((f) => f.severity === "blocking").length;
  const advisory = i.bounce.flags.length - blocking;
  if (blocking > 0) holds.push(`${blocking} ${blocking === 1 ? "issue" : "issues"} would get it sent back.`);
  if (i.risk.band === "high") holds.push(`Funds risk is high (${i.risk.score}/100).`);
  if (used >= t.warnPct && used <= t.holdPct) notes.push(`This plan takes the envelope to ${pct(used)}% of its cap.`);
  // The partner sentence only when requests did run above approved; a medium score from headroom or disputes says so plainly.
  if (i.risk.band === "medium") notes.push(i.risk.facts.requestInflationPct > 0 ? `${i.partnerName} requests have historically run ${i.risk.facts.requestInflationPct}% above what was approved.` : `Funds risk is medium (${i.risk.score}/100).`);
  if (advisory > 0) notes.push(`${advisory} advisory ${advisory === 1 ? "flag" : "flags"} from the bounce check.`);
  if (i.authority.fallback) notes.push("No authority rule matched; routed to the General Manager.");
  const verdict: RulesVerdict = holds.length > 0 ? "hold" : notes.length > 0 ? "approve_with_note" : "approve";
  return { verdict, holds, notes, label: verdict === "hold" ? "Hold" : verdict === "approve_with_note" ? "Approve with note" : "Approve" };
}
