// Admin · Authority matrix (directory, read-only): the amount × mechanic × tier bands the 2C authority engine routes
// on (BR3), who holds each approval level, and which real promotions the same engine actually puts in each band.
import { authorityForPromotion } from "@/domain/engines";
import type { AuthorityRule, Id, World } from "@/domain/types";

export const AUTHORITY_KEYS = ["authorityRules", "promotions", "retailPartners", "people"] as const;
export type AuthoritySlice = Pick<World, (typeof AUTHORITY_KEYS)[number]>;

const APPROVER_TITLE: Record<0 | 1 | 2, string> = { 0: "Funds step only, no authority approval needed", 1: "Head of Sales", 2: "General Manager" };

export interface Holder {
  name: string | null;
  title: string;
}

export interface AuthorityExample {
  promotionId: Id;
  name: string;
  amount: number;
}

export interface AuthorityRow {
  rule: AuthorityRule;
  holder: Holder;
  /** Real promotions the engine's own routing puts in this band, largest spend first. */
  examples: AuthorityExample[];
}

export interface AuthorityView {
  /** Every promotion goes through the funds step first, whichever band it lands in. */
  fundsHolder: Holder;
  rows: AuthorityRow[];
}

function holderFor(w: Pick<World, "people">, level: 0 | 1 | 2): Holder {
  if (level === 0) return { name: w.people.find((p) => p.role === "finance")?.name ?? null, title: APPROVER_TITLE[0] };
  return { name: w.people.find((p) => p.role === "approver" && p.approverLevel === level)?.name ?? null, title: APPROVER_TITLE[level] };
}

export const EXAMPLES_PER_ROW = 3;

export function authorityView(w: AuthoritySlice): AuthorityView {
  const decisions = w.promotions.map((p) => ({ p, d: authorityForPromotion(p, w) }));
  const rows: AuthorityRow[] = w.authorityRules.map((rule) => ({
    rule,
    holder: holderFor(w, rule.approverLevel),
    examples: decisions
      .filter(({ d }) => d.matchedRuleIds.includes(rule.id))
      .sort((a, b) => b.p.plannedSpend - a.p.plannedSpend || a.p.id.localeCompare(b.p.id))
      .slice(0, EXAMPLES_PER_ROW)
      .map(({ p }) => ({ promotionId: p.id, name: p.name, amount: p.plannedSpend }))
  }));
  return { fundsHolder: holderFor(w, 0), rows };
}
