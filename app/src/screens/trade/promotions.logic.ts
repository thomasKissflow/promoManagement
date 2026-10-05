// Trade Marketing's promotions board (EXPERIENCE §4.3 extra): every promotion grouped by where it sits in the
// pipeline. The column is derived from the promotion's status and, for an approved plan, its stage (domain/types
// promotion.ts) — nothing is stored, so a card moves the moment a write changes the underlying record.
import { isRetiredActivity } from "@/domain/engines/activity";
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
 * Where a promotion sits on the board. Status decides the pipeline step; for an approved plan, the stage splits it
 * further (publish/readiness = scheduled, execute = in market, claim/settle/review = closed & reviewed alongside
 * anything actually closed, rejected or withdrawn — all off the active pipeline).
 */
export function boardColumnOf(p: Pick<Promotion, "status" | "stage">): BoardColumnKey {
  if (p.status === "draft" || p.status === "sent_back") return "draft";
  if (p.status === "pending_funds") return "funds";
  if (p.status === "pending_authority") return "authority";
  if (p.status === "approved") {
    if (p.stage === "publish" || p.stage === "readiness") return "scheduled";
    if (p.stage === "execute") return "in_market";
    return "closed"; // claim, settle, review
  }
  return "closed"; // status closed, rejected or withdrawn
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
  if (p.status === "sent_back") return { label: "Sent back", tone: "attention" };
  if (p.status === "rejected") return { label: "Rejected", tone: "critical" };
  if (p.status === "withdrawn") return { label: isRetiredActivity(p) ? "Retired" : "Withdrawn", tone: "neutral" };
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
