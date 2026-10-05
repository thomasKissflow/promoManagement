// The simulated ERP: the ErpAdapter over whichever services are live (demo or Kissflow) and the simulated stock table.
// It reads and writes only through the Services contract, so a posting is an ordinary services write (one activity
// entry, read back) and the Kissflow implementation serves it unchanged.
import type { CreditNote, Id, Settlement } from "@/domain/types";
import type { Services } from "@/services/contracts";
import type { ErpAdapter, ErpPosting, ErpSystem } from "./adapter";
import { stockFor } from "./stock";

export const SIMULATED_ERP: ErpSystem = { kind: "simulated", label: "Simulated ERP" };

/**
 * The simulated ERP's document number for a posted settlement, e.g. STL-2026-0318 → SIM-CM-2026-0318. The simulated
 * ERP numbers its credit memos from the settlement, so the number is the same on every read and needs no stored
 * field; a real ERP returns its own number, which the Settlement record would then store (see adapter.ts).
 */
export function erpDocumentNo(settlementId: Id): string {
  const m = /^STL-(\d{4})-(\d+)$/.exec(settlementId);
  return m === null ? `SIM-CM-${settlementId}` : `SIM-CM-${m[1]}-${m[2]}`;
}

/** The simulated ERP's sales order reference for a promotion's accepted terms, e.g. PRM-2027-0007 → SO-2027-0007. */
export function simulatedOrderRef(promotionId: Id): string {
  return `SO-${promotionId.replace(/^PRM-/, "")}`;
}

/**
 * A settlement's place in the posting queue. A PG Posting Set reads its own Park_Status (D67): reversed before posting
 * stays reversed and parked waits for posting approval, whatever the legacy projection still says (D74); only a legacy
 * settlement without a posting set reads its stored status.
 */
export function postingOf(s: Settlement, creditNotes: readonly CreditNote[]): ErpPosting {
  const set = s.postingSet;
  const state: ErpPosting["state"] =
    set !== undefined
      ? set.parkStatus === "reversed" || s.status === "reversed" ? "reversed" : set.parkStatus === "posted" ? "posted" : "parked"
      : s.status === "reversed" ? "reversed" : s.erpPosting === "posted" ? "posted" : "queued";
  // The credit memo's number (the customer credit note's ERP document); a posting set's other documents keep theirs on its lines.
  return { settlement: s, creditNote: creditNotes.find((c) => c.id === s.creditNoteId) ?? null, state, documentNo: state === "posted" ? erpDocumentNo(s.id) : null };
}

export function simulatedErp(s: Services): ErpAdapter {
  return {
    system: SIMULATED_ERP,
    invoices: (q) => s.performance.erpInvoices(q),
    stock: async (store, brandId) => stockFor(store, brandId),
    postings: async () => {
      const [settlements, creditNotes] = [await s.settlements.list(), await s.settlements.creditNotes()];
      return settlements.map((x) => postingOf(x, creditNotes)).sort((a, b) => b.settlement.approvedAt.localeCompare(a.settlement.approvedAt) || b.settlement.id.localeCompare(a.settlement.id));
    },
    postSettlement: async (settlementId, by) => {
      // The services refuse anything but an approved, queued legacy settlement (a posting set posts at posting approval,
      // D67) and write the one activity entry.
      const settlement = await s.settlements.markPosted(settlementId, by);
      return { settlementId, documentNo: erpDocumentNo(settlementId), settlement };
    },
    orderFor: async (termsId) => {
      const t = (await s.execution.terms()).find((x) => x.id === termsId);
      if (t === undefined || t.erpOrderRef === null) return null;
      return { orderRef: t.erpOrderRef, termsId: t.id, promotionId: t.promotionId, partnerId: t.partnerId, recordedAt: t.acceptedAt };
    }
  };
}
