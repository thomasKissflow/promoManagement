// The brand owner's statement (Halden's scope, depth): every claim pack raised against it, what it paid and what is
// still outstanding — derived from claimPacks and paymentConfirmations (Act 4). The 2C claim-pack engine's PackRow
// already carries the pack's live or fixed amount and evidence coverage; this adds the payment side.
import type { World } from "@/domain/types";
import { formatDate } from "@/lib/format";
import type { SummaryScope } from "@/services/contracts";
import { PACK_KEYS, PACK_STATUS_LABEL, packRows, type PackRow } from "../packs/claimPack.logic";

export const STATEMENTS_KEYS = PACK_KEYS;
export type StatementsSlice = Pick<World, (typeof STATEMENTS_KEYS)[number]>;

const ORDER: Record<string, number> = { disputed: 0, confirmed: 1, submitted: 2, paid: 3 };

export interface StatementRow {
  row: PackRow;
  periodLabel: string;
  statusLabel: string;
  paid: number;
  outstanding: number;
  paidAt: string | null;
  reference: string | null;
}

export interface StatementsView {
  rows: StatementRow[];
  claimed: number;
  confirmed: number;
  disputed: number;
  paid: number;
  outstanding: number;
}

export function statementsView(w: StatementsSlice, scope: SummaryScope): StatementsView {
  const packs = packRows(w, scope);
  const rows: StatementRow[] = packs
    .map((row) => {
      const payments = w.paymentConfirmations.filter((p) => p.claimPackId === row.pack.id);
      const paid = payments.reduce((a, p) => a + p.amount, 0);
      const last = [...payments].sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0] ?? null;
      return {
        row,
        periodLabel: `${formatDate(row.pack.periodStart)} – ${formatDate(row.pack.periodEnd)}`,
        statusLabel: PACK_STATUS_LABEL[row.pack.status],
        paid,
        outstanding: Math.max(0, Math.round((row.amount - paid) * 100) / 100),
        paidAt: last?.paidAt ?? null,
        reference: last?.reference ?? null
      };
    })
    .sort((a, b) => (ORDER[a.row.pack.status] ?? 9) - (ORDER[b.row.pack.status] ?? 9) || b.row.pack.periodStart.localeCompare(a.row.pack.periodStart) || a.row.pack.id.localeCompare(b.row.pack.id));
  return {
    rows,
    claimed: rows.reduce((a, r) => a + r.row.amount, 0),
    confirmed: rows.filter((r) => r.row.pack.status === "confirmed").reduce((a, r) => a + r.row.amount, 0),
    disputed: rows.filter((r) => r.row.pack.status === "disputed").reduce((a, r) => a + r.row.amount, 0),
    paid: rows.reduce((a, r) => a + r.paid, 0),
    outstanding: rows.reduce((a, r) => a + r.outstanding, 0)
  };
}
