// Admin · Integrations (EXPERIENCE §4.9, Phase 9 lite): what each outside system is in this demo, said honestly.
// The ERP is simulated (its posting queue, invoices, stock reads and orders come from the records); the other tiles
// state whether a connector is available on the Kissflow account, used, or stands in as a demo value.
// Connector facts come from the account inventory (research/12); nothing here calls an outside system.
import { DEFAULT_WEATHER_FACTOR } from "@/domain/engines";
import type { Id, World } from "@/domain/types";
import { erpDocumentNo, SIMULATED_ERP } from "@/integrations/erp";
import { postingSummary, SETTLEMENT_KEYS, settlementRows, type PostingSummary, type SettlementRow } from "../settlements/settlements.logic";

export const INTEGRATIONS_KEYS = [...SETTLEMENT_KEYS, "erpInvoices", "tradeTerms", "storeReadiness", "stores", "seasonalWindows", "activity"] as const;
export type IntegrationsSlice = Pick<World, (typeof INTEGRATIONS_KEYS)[number]>;

export type TileStatus = "simulated" | "available" | "in_house" | "demo_value" | "integration_ready" | "not_connected";
export const STATUS_LABEL: Record<TileStatus, string> = {
  simulated: "Simulated",
  available: "Available · not used",
  in_house: "Built in-house",
  demo_value: "Demo value",
  integration_ready: "Integration-ready",
  not_connected: "Not connected"
};

export interface Exchange {
  at: string;
  what: string;
}

export interface ErpTile {
  label: string;
  summary: PostingSummary;
  /** Settlements waiting for the ERP, oldest first (the order the ERP would take them). */
  queue: SettlementRow[];
  invoices: { count: number; partners: number; latest: string | null };
  stock: { reads: number; latest: Exchange | null };
  orders: { count: number; latest: { ref: string; at: string } | null };
  lastPosting: Exchange | null;
  /** The latest exchange with the simulated ERP up to now: a stock read, an order recorded or a posting. */
  lastSync: Exchange | null;
}

const maxBy = <T,>(xs: readonly T[], key: (x: T) => string): T | null => xs.reduce<T | null>((best, x) => (best === null || key(x) > key(best) ? x : best), null);

export function erpTile(w: IntegrationsSlice, asOf: string): ErpTile {
  const rows = settlementRows(w);
  const queue = rows.filter((r) => r.posting.state === "queued").reverse();
  const past = <T,>(xs: readonly T[], at: (x: T) => string | null) => xs.filter((x) => {
    const t = at(x);
    return t !== null && t <= asOf;
  });
  const reads = past(w.storeReadiness, (r) => r.checkedAt);
  const latestRead = maxBy(reads, (r) => r.checkedAt);
  const readsThen = latestRead === null ? [] : reads.filter((r) => r.promotionId === latestRead.promotionId && r.checkedAt === latestRead.checkedAt);
  const promotionName = (id: Id) => w.promotions.find((p) => p.id === id)?.name ?? id;
  const orders = past(w.tradeTerms.filter((t) => t.erpOrderRef !== null), (t) => t.acceptedAt);
  const latestOrder = maxBy(orders, (t) => t.acceptedAt ?? "");
  const posted = past(w.activity.filter((a) => a.action === "settlement.posted"), (a) => a.at);
  const latestPost = maxBy(posted, (a) => a.at);
  const invoices = past(w.erpInvoices, (i) => i.invoiceDate);
  const exchanges: Exchange[] = [
    ...(latestRead === null ? [] : [{ at: latestRead.checkedAt, what: `Stock read for ${readsThen.length} ${readsThen.length === 1 ? "store" : "stores"} of ${promotionName(latestRead.promotionId)}` }]),
    ...(latestOrder === null || latestOrder.acceptedAt === null ? [] : [{ at: latestOrder.acceptedAt, what: `Order ${latestOrder.erpOrderRef ?? ""} recorded for ${promotionName(latestOrder.promotionId)}` }]),
    ...(latestPost === null ? [] : [{ at: latestPost.at, what: `Settlement ${latestPost.recordRef.id} posted as ${erpDocumentNo(latestPost.recordRef.id)}` }])
  ];
  return {
    label: SIMULATED_ERP.label,
    summary: postingSummary(rows),
    queue,
    invoices: { count: invoices.length, partners: new Set(invoices.map((i) => i.partnerId)).size, latest: maxBy(invoices, (i) => i.invoiceDate)?.invoiceDate ?? null },
    stock: { reads: reads.length, latest: exchanges.find((e) => e.what.startsWith("Stock read")) ?? null },
    orders: { count: orders.length, latest: latestOrder === null || latestOrder.acceptedAt === null ? null : { ref: latestOrder.erpOrderRef ?? "", at: latestOrder.acceptedAt } },
    lastPosting: latestPost === null ? null : { at: latestPost.at, what: `Settlement ${latestPost.recordRef.id} posted as ${erpDocumentNo(latestPost.recordRef.id)}` },
    lastSync: maxBy(exchanges, (e) => e.at)
  };
}

export interface CalendarTile {
  windows: number;
  approximate: number;
  /** The next window that has not ended, for a concrete example. */
  next: { name: string; start: string; approximate: boolean } | null;
}

export function calendarTile(w: Pick<World, "seasonalWindows">, asOf: string): CalendarTile {
  const upcoming = w.seasonalWindows.filter((s) => s.end >= asOf.slice(0, 10)).sort((a, b) => a.start.localeCompare(b.start));
  const next = upcoming[0];
  return {
    windows: w.seasonalWindows.length,
    approximate: w.seasonalWindows.filter((s) => s.approximate).length,
    next: next === undefined ? null : { name: next.name, start: next.start, approximate: next.approximate }
  };
}

/** The forecast's weather factor while no weather feed is connected (the builder shows the same value as a demo value). */
export const WEATHER_FACTOR = DEFAULT_WEATHER_FACTOR;

/** Kissflow connectors subscribed on the account (research/12), and what this demo does with each. */
export interface ConnectorRow {
  name: string;
  actions: string;
  status: TileStatus;
  use: string;
}

export const NATIVE_CONNECTORS: readonly ConnectorRow[] = [
  { name: "SAP S/4HANA", actions: "Create a purchase requisition, make an API request, fetch vendor list, fetch material master data", status: "available", use: "The production path for the ERP adapter; this demo simulates the ERP (no SAP tenant)." },
  { name: "Kissflow IDP", actions: "Autofill a process, board or dataform; map data to a custom JSON schema", status: "available", use: "Not used (D21): claim documents are read with the Gemini API." },
  { name: "Gemini connector", actions: "Generate content, summarize or compare documents, analyze an image, translate", status: "available", use: "Not used (D21): the AI features call the Gemini API directly; see AI settings." },
  { name: "XE.com", actions: "Convert currency", status: "available", use: "Not used: every amount in this demo is AED." },
  { name: "Twilio", actions: "Send an SMS, send a WhatsApp message", status: "integration_ready", use: "The Evidence Chaser's nudges are simulated messages pinned on the merchandiser's Today; a Kissflow integration can send them." },
  { name: "Microsoft Teams", actions: "Send a channel or chat message", status: "integration_ready", use: "Approvals wait in each approver's queue in the app; a Kissflow integration can post them to a channel." }
];

/** Stores and cities on the map (drawn from the store masters' latitude and longitude). */
export function mapTile(w: Pick<World, "stores">): { stores: number; cities: number; partners: number } {
  return { stores: w.stores.length, cities: new Set(w.stores.map((s) => s.city)).size, partners: new Set(w.stores.map((s) => s.partnerId)).size };
}
