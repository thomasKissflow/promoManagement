// Trade Marketing's promotions board (EXPERIENCE §4.3 extra): every promotion grouped by where it sits in the
// pipeline. The column is derived from the promotion's status and, for an approved plan, its stage (domain/types
// promotion.ts) — nothing is stored, so a card moves the moment a write changes the underlying record.
import { activityGroup, isInPlanning, pendingStep, planStanding } from "@/domain/engines";
import type { Promotion, World } from "@/domain/types";

export const PROMOTIONS_BOARD_KEYS = ["promotions", "retailPartners"] as const;
export type PromotionsBoardSlice = Pick<World, (typeof PROMOTIONS_BOARD_KEYS)[number]>;

export type BoardColumnKey = "draft" | "funds" | "authority" | "scheduled" | "in_market" | "closed";

export const BOARD_COLUMN_KEYS: readonly BoardColumnKey[] = ["draft", "funds", "authority", "scheduled", "in_market", "closed"];

export const BOARD_COLUMN_LABEL: Record<BoardColumnKey, string> = {
  draft: "Draft",
  funds: "Submitted · funds",
  authority: "Authority",
  scheduled: "Scheduled",
  in_market: "In market",
  closed: "Closed / reviewed"
};

/**
 * Where a trade activity sits on the board, from its stage code (D62): being built or sent back, funds review, an
 * approval level or the principal, scheduled (approved to readiness), in market (execution, proof overdue), and the
 * rest (finance review on, completed, cancelled or retired) off the active pipeline.
 */
export function boardColumnOf(p: Promotion): BoardColumnKey {
  if (isInPlanning(p)) return "draft";
  const step = pendingStep(p);
  if (step === "funds") return "funds";
  if (step === "authority") return "authority";
  const group = activityGroup(p);
  if (group === "scheduled") return "scheduled";
  if (group === "in_market") return "in_market";
  return "closed";
}

export interface BoardFlag {
  label: string;
  tone: "attention" | "critical" | "neutral";
}

export interface BoardCard {
  promotion: Promotion;
  partnerName: string;
  /** What Trade Marketing needs to notice or act on: a Budget Guardian hold, a send-back, or a dead end. */
  flag: BoardFlag | null;
}

export interface BoardColumn {
  key: BoardColumnKey;
  label: string;
  cards: BoardCard[];
  total: number;
}

function flagOf(p: Promotion): BoardFlag | null {
  if (p.hold) return { label: "Held", tone: "critical" };
  const standing = planStanding(p);
  if (standing === "sent_back") return { label: "Sent back", tone: "attention" };
  if (standing === "cancelled") return { label: "Cancelled", tone: "neutral" };
  if (standing === "retired") return { label: "Retired", tone: "neutral" };
  return null;
}

export function promotionsBoard(w: PromotionsBoardSlice): BoardColumn[] {
  const partner = (id: string) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  return BOARD_COLUMN_KEYS.map((key) => {
    const cards = w.promotions
      .filter((p) => boardColumnOf(p) === key)
      .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
      .map((p) => ({ promotion: p, partnerName: partner(p.partnerId), flag: flagOf(p) }));
    return { key, label: BOARD_COLUMN_LABEL[key], cards, total: cards.reduce((a, c) => a + c.promotion.plannedSpend, 0) };
  });
}
