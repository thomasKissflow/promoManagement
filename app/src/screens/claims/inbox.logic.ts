// The Claims inbox: every document the Claim Intake agent read, newest first. Read confidence is the reader's
// stored figure at intake (a record); what is still undecided is computed from the lines now.
import type { AgentRun, Claim, World } from "@/domain/types";
import { undecidedAmount } from "./desk.logic";

export const INBOX_KEYS = ["claims", "claimLines", "retailPartners", "promotions", "agentRuns"] as const;
export type InboxSlice = Pick<World, (typeof INBOX_KEYS)[number]>;
export type InboxFilter = "open" | "all";

export interface InboxRow {
  claim: Claim;
  partnerName: string;
  promotionName: string | null;
  lines: number;
  undecided: number;
  intakeRun: AgentRun | null;
}

export function inboxRows(w: InboxSlice, filter: InboxFilter): InboxRow[] {
  return w.claims
    .filter((c) => filter === "all" || c.status === "open")
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id))
    .map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      return {
        claim: c,
        partnerName: w.retailPartners.find((p) => p.id === c.partnerId)?.name ?? c.partnerId,
        promotionName: w.promotions.find((p) => p.id === c.promotionId)?.name ?? null,
        lines: lines.length,
        undecided: lines.reduce((a, l) => a + undecidedAmount(l), 0),
        intakeRun: w.agentRuns.find((r) => r.agent === "claim_intake" && r.recordsTouched.some((t) => t.kind === "claim" && t.id === c.id)) ?? null
      };
    });
}
