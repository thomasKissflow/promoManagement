// Commercial Finance's Budgets (analytics, extra): budget position by brand owner and by period, from the same 2C
// envelope engine every other finance screen uses. Only approved envelopes hold real money (BR1); requested and
// closed ones are left out of the position, as FundsControl's totals are.
import { envelopePosition } from "@/domain/engines";
import type { Id, World } from "@/domain/types";
import { formatPct } from "@/lib/format";
import { periodText } from "./funds.logic";

export const BUDGETS_KEYS = ["supportEnvelopes", "promotions", "claims", "claimLines", "settlements", "principals"] as const;
export type BudgetsSlice = Pick<World, (typeof BUDGETS_KEYS)[number]>;

export interface BudgetPosition {
  cap: number;
  committed: number;
  spent: number;
  available: number;
  utilisationPct: string;
  utilisation: number;
}

export interface ByPrincipalRow extends BudgetPosition {
  principalId: Id;
  name: string;
  envelopes: number;
}

export interface ByPeriodRow extends BudgetPosition {
  periodKey: string;
  label: string;
  envelopes: number;
}

export interface BudgetsView {
  totals: BudgetPosition;
  byPrincipal: ByPrincipalRow[];
  byPeriod: ByPeriodRow[];
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

function positionOf(cap: number, committed: number, spent: number): BudgetPosition {
  const available = cap - committed;
  const utilisation = cap > 0 ? committed / cap : 0;
  return { cap, committed, spent, available, utilisation, utilisationPct: formatPct(utilisation) };
}

export function budgetsView(w: BudgetsSlice): BudgetsView {
  const envelopes = w.supportEnvelopes.filter((e) => e.status === "approved");
  const positions = envelopes.map((e) => ({ e, p: envelopePosition(e, w) }));

  const byPrincipal: ByPrincipalRow[] = w.principals
    .map((pr) => {
      const mine = positions.filter((x) => x.e.principalId === pr.id);
      return {
        principalId: pr.id,
        name: pr.name,
        envelopes: mine.length,
        ...positionOf(sum(mine.map((x) => x.p.cap)), sum(mine.map((x) => x.p.committed)), sum(mine.map((x) => x.p.settled)))
      };
    })
    .filter((r) => r.envelopes > 0)
    .sort((a, b) => b.cap - a.cap || a.name.localeCompare(b.name));

  // The join character must not appear inside an IsoDateTime (which itself contains colons), so "|" separates the pair.
  const periodKeys = [...new Set(envelopes.map((e) => `${e.periodStart}|${e.periodEnd}`))].sort();
  const byPeriod: ByPeriodRow[] = periodKeys.map((key) => {
    const [start, end] = key.split("|");
    const e0 = envelopes.find((e) => e.periodStart === start && e.periodEnd === end);
    const mine = positions.filter((x) => x.e.periodStart === start && x.e.periodEnd === end);
    return {
      periodKey: key,
      label: e0 === undefined ? key : periodText(e0),
      envelopes: mine.length,
      ...positionOf(sum(mine.map((x) => x.p.cap)), sum(mine.map((x) => x.p.committed)), sum(mine.map((x) => x.p.settled)))
    };
  });

  const totals = positionOf(sum(positions.map((x) => x.p.cap)), sum(positions.map((x) => x.p.committed)), sum(positions.map((x) => x.p.settled)));
  return { totals, byPrincipal, byPeriod };
}
