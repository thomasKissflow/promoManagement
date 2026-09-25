// The ERP adapter: the one seam between Promotion Governance and the distributor's ERP, which stays the system of
// record (research/08). Screens, agents and services call this interface; they never know which ERP answers.
//
// Today one implementation exists: `simulatedErp` (./simulated.ts), over the demo or Kissflow services and the
// simulated stock table, labelled "Simulated ERP" everywhere it shows.
//
// Where a real SAP S/4HANA connector plugs in: the Kissflow account subscribes to the SAP S/4HANA connector
// (research/12: "Create a purchase requisition", "Make an API request", "Fetch vendor list", "Fetch material master
// data"). A production adapter implements this same interface by calling those actions from a Kissflow integration
// (or a server-side service), never from the browser:
//   - invoices()        → "Make an API request" against the ERP's billing documents (sell-in invoices)
//   - stock()           → "Make an API request" against the ERP's stock for the delivering plant
//   - postSettlement()  → "Make an API request" that posts the credit note; the ERP's document number comes back and
//                         is stored on the Settlement record (a new field, "ERP document number")
//   - orderFor()        → the sales order the ERP created when the partner accepted the terms
//   - masters (not here yet) → "Fetch material master data" for SKUs
// Nothing in this POC calls SAP: there is no SAP tenant, and the connector is not switched on.
import type { Actor, CreditNote, ErpInvoice, Id, IsoDateTime, Settlement, Store } from "@/domain/types";

export type ErpSystemKind = "simulated" | "sap_s4hana";

export interface ErpSystem {
  kind: ErpSystemKind;
  /** Shown wherever ERP data appears, e.g. "Simulated ERP". */
  label: string;
}

/** A settlement as the ERP posting queue sees it. */
export interface ErpPosting {
  settlement: Settlement;
  creditNote: CreditNote | null;
  /** queued: waiting for the ERP; posted: the ERP holds it; reversed: voided before posting, never sent. */
  state: "queued" | "posted" | "reversed";
  /** The ERP's document number once posted; null while queued or reversed. */
  documentNo: string | null;
}

export interface ErpPostingResult {
  settlementId: Id;
  documentNo: string;
  settlement: Settlement;
}

/** The sales order recorded in the ERP when a retail partner accepted trade terms. */
export interface ErpOrder {
  orderRef: string;
  termsId: Id;
  promotionId: Id;
  partnerId: Id;
  recordedAt: IsoDateTime | null;
}

export interface ErpAdapter {
  readonly system: ErpSystem;
  /** Sell-in invoices, distributor to retail partner: the matcher's third check (plan, evidence, ERP invoice). */
  invoices(q?: { partnerId?: string; principalId?: string; from?: string; to?: string }): Promise<ErpInvoice[]>;
  /** Cases of a brand's range the ERP holds for one store's delivery, read when trade terms are accepted. */
  stock(store: Pick<Store, "id" | "tier">, brandId: string): Promise<number>;
  /** Every settlement with its posting state, newest first. */
  postings(): Promise<ErpPosting[]>;
  /** Posts one queued settlement's credit note and returns the ERP's document number. Refused unless queued. */
  postSettlement(settlementId: Id, by: Actor): Promise<ErpPostingResult>;
  /** The order recorded for accepted terms, or null before acceptance. */
  orderFor(termsId: Id): Promise<ErpOrder | null>;
}
