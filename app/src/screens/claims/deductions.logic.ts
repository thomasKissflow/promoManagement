// Deductions (rebase T3.4, design v2 §2.7, §5 Claims Analyst: "Inbox becomes Deductions"): every deduction by stage and
// channel, newest first, with who read it said honestly (F7: AI only where Claim Intake's model read the document; the
// email and WhatsApp inboxes are simulated), its classification (D58) and the activity it is linked or proposed to. What
// is still undecided is computed from the lines now. A claim from before the rebase with no deduction fields shows as such.
import { DEDUCTION_LABELS, type AgentRun, type Claim, type DeductionChannel, type DeductionStageCode, type World } from "@/domain/types";
import { readByLabel } from "./claimRecord.logic";
import { undecidedAmount } from "./desk.logic";

export const DEDUCTIONS_KEYS = ["claims", "claimLines", "retailPartners", "promotions", "agentRuns", "people"] as const;
export type DeductionsSlice = Pick<World, (typeof DEDUCTIONS_KEYS)[number]>;

/** The list's tabs: what still needs work (intake, matching, close), each stage, and everything. */
export type DeductionFilter = "open" | "claim" | "intake" | "matching" | "closed" | "all";
export const FILTER_LABEL: Record<DeductionFilter, string> = { open: "Needs work", claim: "Sales unit claim", intake: "Intake", matching: "Matching", closed: "Closed", all: "All deductions" };
const OF_FILTER: Record<Exclude<DeductionFilter, "open" | "all" | "claim">, readonly DeductionStageCode[]> = { intake: ["DED.INTAKE"], matching: ["DED.MATCH", "DED.CLASSIFY", "DED.CLOSE", "DED.UNIT_CLAIM"], closed: ["DED.DONE", "DED.WRITEOFF"] };

export interface DeductionRow {
  claim: Claim;
  partnerName: string;
  stageCode: DeductionStageCode | null;
  stageLabel: string;
  channel: DeductionChannel | null;
  channelLabel: string;
  simulated: boolean;
  readBy: { label: string; ai: boolean };
  classification: string | null;
  /** The activity linked, requested (M2) or proposed, and which. */
  activity: { name: string; state: "linked" | "requested" | "proposed" } | null;
  lines: number;
  amount: number;
  undecided: number;
  intakeRun: AgentRun | null;
}

/** Phase 4: routed to the sales unit claim and not yet completed (the claim, Close or the write-off approval, D131). */
export const inClaimLoopOpen = (c: Claim): boolean => c.status !== "void" && c.deduction?.claimRoute != null && c.deduction.stageCode !== "DED.DONE";
const isOpen = (c: Claim) => c.status !== "void" && c.deduction !== undefined && c.deduction.stageCode !== "DED.DONE" && c.deduction.stageCode !== "DED.WRITEOFF" && !inClaimLoopOpen(c);

function matches(c: Claim, f: DeductionFilter): boolean {
  if (f === "all") return true;
  if (f === "open") return isOpen(c);
  if (f === "claim") return inClaimLoopOpen(c);
  return c.status !== "void" && c.deduction !== undefined && OF_FILTER[f].includes(c.deduction.stageCode) && !inClaimLoopOpen(c);
}

export function deductionRows(w: DeductionsSlice, filter: DeductionFilter): DeductionRow[] {
  const name = (id: string) => w.promotions.find((p) => p.id === id)?.name ?? id;
  return w.claims
    .filter((c) => matches(c, filter))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id))
    .map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      const d = c.deduction;
      const linked = d?.linkedActivityIds[0];
      const requested = d?.pendingLink?.activityId;
      const proposed = d?.proposedActivityId ?? null;
      return {
        claim: c,
        partnerName: w.retailPartners.find((p) => p.id === c.partnerId)?.name ?? c.partnerId,
        stageCode: d?.stageCode ?? null,
        stageLabel: c.status === "void" ? "Void" : d === undefined ? "From before the rebase" : DEDUCTION_LABELS.stage[d.stageCode],
        channel: d?.channel ?? null,
        channelLabel: d === undefined ? "Not recorded" : DEDUCTION_LABELS.channel[d.channel],
        simulated: d !== undefined && (d.channel === "email" || d.channel === "whatsapp"),
        readBy: readByLabel(c),
        classification: d?.classification === null || d?.classification === undefined ? null : DEDUCTION_LABELS.classification[d.classification],
        activity: linked !== undefined ? { name: name(linked), state: "linked" } : requested !== undefined ? { name: name(requested), state: "requested" } : proposed !== null ? { name: name(proposed), state: "proposed" } : c.promotionId !== null ? { name: name(c.promotionId), state: "linked" } : null,
        lines: lines.length,
        amount: d?.statementAmount ?? c.documentTotal,
        undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0),
        intakeRun: w.agentRuns.find((r) => r.agent === "claim_intake" && r.recordsTouched.some((t) => t.kind === "claim" && t.id === c.id)) ?? null
      };
    });
}

export interface DeductionCounts {
  byFilter: Record<DeductionFilter, number>;
  /** Live deductions per channel (void left out), in the channel list's order. */
  byChannel: Array<{ channel: DeductionChannel; label: string; count: number; amount: number }>;
  openAmount: number;
}

export function deductionCounts(w: DeductionsSlice): DeductionCounts {
  const filters: DeductionFilter[] = ["open", "claim", "intake", "matching", "closed", "all"];
  const live = w.claims.filter((c) => c.status !== "void" && c.deduction !== undefined);
  const channels = Object.keys(DEDUCTION_LABELS.channel) as DeductionChannel[];
  return {
    byFilter: Object.fromEntries(filters.map((f) => [f, w.claims.filter((c) => matches(c, f)).length])) as Record<DeductionFilter, number>,
    byChannel: channels.map((ch) => {
      const xs = live.filter((c) => c.deduction?.channel === ch);
      return { channel: ch, label: DEDUCTION_LABELS.channel[ch], count: xs.length, amount: xs.reduce((a, c) => a + (c.deduction?.statementAmount ?? 0), 0) };
    }),
    openAmount: w.claims.filter(isOpen).reduce((a, c) => a + (c.deduction?.statementAmount ?? 0), 0)
  };
}
