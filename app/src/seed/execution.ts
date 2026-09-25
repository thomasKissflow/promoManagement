// Trade terms, stock readiness, store visits and shelf evidence for the promotions that reached those stages.
import type { Evidence, EvidenceVerdict, StoreReadiness, StoreVisit, TradeTerms } from "@/domain/types";
import { hashString, mulberry32 } from "@/lib/rng";
import { addDays, shiftIso } from "@/lib/time";
import { at } from "./constants";
import { retailPartners, stores, storeIdsOf } from "./partners";
import { promotionLines, promotions } from "./promotions";

const BRAND_HUE: Record<string, number> = { "br-halden-chill": 40, "br-halden-spring": 230, "br-orchard-crisps": 75, "br-orchard-bars": 55, "br-verdalia-botanics": 150, "br-verdalia-pure": 300 };
const TIER_QTY = { A: 1_200, B: 900, C: 600 } as const;

function promo(id: string) {
  const p = promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(`unknown promotion ${id}`);
  return p;
}
function store(id: string) {
  const s = stores.find((x) => x.id === id);
  if (s === undefined) throw new Error(`unknown store ${id}`);
  return s;
}
const pg = (slug: string) => `st-pg-${slug}`;

/** Field reps by territory. */
function merchandiserFor(storeId: string): string {
  const city = store(storeId).city;
  if (city === "Dubai") return "ps-joel";
  if (city === "Abu Dhabi" || city === "Al Ain") return "ps-imran";
  return "ps-priya";
}

// ── Trade terms ────────────────────────────────────────────────────────────────
const TERMS_PENDING: Record<string, { status: TradeTerms["status"]; on: string }> = {
  "PRM-2026-0152": { status: "sent", on: "2026-09-22" },
  "PRM-2026-0158": { status: "sent", on: "2026-09-10" },
  "PRM-2026-0161": { status: "draft", on: "2026-09-09" }
};

export const tradeTerms: TradeTerms[] = promotions
  .filter((p) => p.status === "approved" || p.status === "closed")
  .map((p) => {
    const pending = TERMS_PENDING[p.id];
    const partner = retailPartners.find((r) => r.id === p.partnerId);
    const lastApproval = p.approvals[p.approvals.length - 1]?.at ?? p.createdAt;
    const generatedAt = pending !== undefined ? at(pending.on, "11:00") : addDays(lastApproval, 1);
    const accepted = pending === undefined;
    return {
      id: `TT-${p.id.slice(4)}`,
      promotionId: p.id,
      partnerId: p.partnerId,
      language: "en+ar",
      status: pending?.status ?? "accepted",
      generatedAt,
      sentAt: pending?.status === "draft" ? null : generatedAt,
      acceptedAt: accepted ? addDays(generatedAt, 3) : null,
      acceptedById: accepted ? (partner?.contactId ?? null) : null,
      slotsCommitted: accepted ? p.partnerCommitment : null,
      erpOrderRef: accepted ? `SO-${p.id.slice(4)}` : null
    };
  });

// ── Stock readiness ────────────────────────────────────────────────────────────
function readinessFor(promotionId: string, opts: { checked: string; confirmBy: string; pending: string[]; short: string[]; received: boolean; receivedShort?: { storeId: string; qty: number } }): StoreReadiness[] {
  const p = promo(promotionId);
  return storeIdsOf(p.partnerId).map((storeId) => {
    const planned = TIER_QTY[store(storeId).tier];
    const confirmed = !opts.pending.includes(storeId);
    const receivedQty = opts.received ? planned - (opts.receivedShort?.storeId === storeId ? opts.receivedShort.qty : 0) : null;
    return {
      id: `RD-${promotionId.slice(4)}-${storeId.split("-").slice(2).join("-")}`,
      promotionId,
      storeId,
      plannedQty: planned,
      erpStockQty: opts.short.includes(storeId) ? planned - 180 : planned + 400,
      checkedAt: at(opts.checked, "08:00"),
      confirmBy: at(opts.confirmBy, "18:00"),
      confirmedQty: confirmed ? planned : null,
      confirmedAt: confirmed ? at(opts.checked, "15:00") : null,
      receivedQty,
      receivedAt: receivedQty === null ? null : addDays(at(opts.confirmBy, "10:00"), 3),
      redispatchRequested: opts.receivedShort?.storeId === storeId
    };
  });
}

export const storeReadiness: StoreReadiness[] = [
  ...readinessFor("PRM-2026-0142", { checked: "2026-06-17", confirmBy: "2026-06-24", pending: [], short: [], received: true, receivedShort: { storeId: pg("deira"), qty: 40 } }),
  ...readinessFor("PRM-2026-0149", { checked: "2026-08-10", confirmBy: "2026-08-17", pending: [], short: [], received: true }),
  ...readinessFor("PRM-2026-0153", { checked: "2026-09-20", confirmBy: "2026-09-27", pending: [pg("jvc"), pg("marina"), pg("al-nahda"), pg("al-ain"), pg("rak")], short: [pg("al-nahda"), pg("al-ain")], received: false })
];

// ── Simulated ERP stock ────────────────────────────────────────────────────────
// Not a world collection: the ERP is outside Kissflow. Accepting trade terms reads it once per store and stores the
// figure on the readiness row as "ERP stock at check time" (the app-spec's Stock Readiness attribute).

/** Planned cases per store when a promotion sets no sell-out target for it (the readiness fallback, by tier). */
export const READINESS_TIER_QTY = TIER_QTY;

/** Cases of a brand's range the simulated ERP holds for a store's delivery, by store tier, unless listed below. */
const ERP_STOCK_BY_TIER = { A: 1_600, B: 1_300, C: 1_000 } as const;

/**
 * Act 8: the Halden Chill range at Palmgate, store by store. Al Ain and Ras Al Khaimah hold less than Ramadan
 * Hydration plans for them (600 cases each), so exactly 2 of the 14 stores are short when the terms are accepted.
 */
const ERP_STOCK: Record<string, number> = {
  "st-pg-al-barsha|br-halden-chill": 1_640,
  "st-pg-mirdif|br-halden-chill": 1_580,
  "st-pg-silicon-oasis|br-halden-chill": 1_240,
  "st-pg-motor-city|br-halden-chill": 1_310,
  "st-pg-al-qusais|br-halden-chill": 1_180,
  "st-pg-deira|br-halden-chill": 1_720,
  "st-pg-jvc|br-halden-chill": 1_260,
  "st-pg-marina|br-halden-chill": 1_610,
  "st-pg-al-nahda|br-halden-chill": 1_150,
  "st-pg-al-majaz|br-halden-chill": 1_090,
  "st-pg-khalifa-city|br-halden-chill": 1_530,
  "st-pg-al-reem|br-halden-chill": 1_470,
  "st-pg-al-ain|br-halden-chill": 444,
  "st-pg-rak|br-halden-chill": 468
};

/** The simulated ERP's stock of a brand's range for one store's delivery, in cases. */
export function simulatedErpStock(storeId: string, brandId: string): number {
  return ERP_STOCK[`${storeId}|${brandId}`] ?? ERP_STOCK_BY_TIER[store(storeId).tier];
}

// ── Visits and evidence ────────────────────────────────────────────────────────
interface ExecPlan {
  promotionId: string;
  storeIds: string[];
  /** First visit date; each further store is visited a day later (cycling over 5 days). */
  firstVisit: string;
  missed?: string[];
  today?: string[];
  priceIssue?: string[];
  noPhoto?: string[];
}

function skuCount(promotionId: string): number {
  return Math.max(1, new Set(promotionLines.filter((l) => l.promotionId === promotionId && l.skuId !== null).map((l) => l.skuId)).size);
}

function verdictsFor(promotionId: string, priceIssue: boolean): EvidenceVerdict[] {
  const n = skuCount(promotionId);
  return [
    { check: "display", state: "pass", label: "Display present" },
    { check: "skus", state: "pass", label: `SKUs ${n}/${n}` },
    priceIssue ? { check: "price", state: "warn", label: "Old price tag" } : { check: "price", state: "pass", label: "Promo price" }
  ];
}

export const storeVisits: StoreVisit[] = [];
export const evidence: Evidence[] = [];

const TODAY_TIMES = ["10:30", "12:30", "14:30"];

function execute(plan: ExecPlan): void {
  const p = promo(plan.promotionId);
  plan.storeIds.forEach((storeId, i) => {
    const s = store(storeId);
    const slug = storeId.split("-").slice(2).join("-");
    const visitId = `VS-${p.id.slice(4)}-${slug}`;
    const todayIdx = plan.today?.indexOf(storeId) ?? -1;
    const scheduledFor = todayIdx >= 0 ? at("2026-09-24", TODAY_TIMES[todayIdx % 3]) : addDays(at(plan.firstVisit, "10:00"), i % 5);
    const missed = plan.missed?.includes(storeId) ?? false;
    const done = !missed && todayIdx < 0;
    storeVisits.push({
      id: visitId,
      promotionId: p.id,
      storeId,
      merchandiserId: merchandiserFor(storeId),
      scheduledFor,
      status: missed ? "missed" : done ? "completed" : "scheduled",
      visitedAt: done ? scheduledFor : null,
      checklist: [
        { label: "Display built", done },
        { label: "Price tags checked", done },
        { label: "Photo captured", done }
      ],
      note: missed ? "Visit missed: store not reached on the planned day" : null
    });
    if (!done || (plan.noPhoto?.includes(storeId) ?? false)) return;
    const rnd = mulberry32(hashString(visitId));
    const priceIssue = plan.priceIssue?.includes(storeId) ?? false;
    evidence.push({
      id: `EV-${p.id.slice(4)}-${slug}`,
      visitId,
      promotionId: p.id,
      storeId,
      capturedAt: shiftIso(scheduledFor, 20 * 60_000),
      capturedBy: { kind: "field", personId: merchandiserFor(storeId) },
      lat: round6(s.lat + (rnd() - 0.5) * 0.0004),
      lng: round6(s.lng + (rnd() - 0.5) * 0.0004),
      geofence: "inside",
      photo: { kind: "illustration", seed: visitId, display: true, priceTag: priceIssue ? "old" : "promo", brandHue: BRAND_HUE[p.brandId] ?? 348 },
      verdicts: verdictsFor(p.id, priceIssue),
      source: "ai",
      aiConfidence: Math.round((0.9 + rnd() * 0.08) * 100) / 100,
      override: null
    });
  });
}

function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

const PG = storeIdsOf("rp-palmgate");
const DF = storeIdsOf("rp-dunefresh");
const storesWithLines = (promotionId: string) => [...new Set(promotionLines.filter((l) => l.promotionId === promotionId && l.storeId !== null).map((l) => l.storeId as string))];

execute({ promotionId: "PRM-2026-0131", storeIds: storesWithLines("PRM-2026-0131"), firstVisit: "2026-07-02" });
execute({ promotionId: "PRM-2026-0133", storeIds: PG, firstVisit: "2026-07-02", missed: [pg("al-majaz")] });
execute({ promotionId: "PRM-2026-0135", storeIds: storesWithLines("PRM-2026-0135"), firstVisit: "2026-07-03" });
execute({ promotionId: "PRM-2026-0137", storeIds: PG, firstVisit: "2026-07-11" });
// Summer Chill: verified evidence in 11 of 14 stores; the evidence gate blocks Silicon Oasis, Motor City and Al Qusais.
execute({ promotionId: "PRM-2026-0142", storeIds: PG, firstVisit: "2026-07-03", missed: [pg("silicon-oasis"), pg("motor-city"), pg("al-qusais")] });
execute({ promotionId: "PRM-2026-0144", storeIds: storesWithLines("PRM-2026-0144"), firstVisit: "2026-08-11" });
execute({ promotionId: "PRM-2026-0147", storeIds: DF, firstVisit: "2026-08-18" });
execute({ promotionId: "PRM-2026-0149", storeIds: PG, firstVisit: "2026-08-25", today: [pg("mirdif")], priceIssue: [pg("deira")] });
execute({ promotionId: "PRM-2026-0151", storeIds: storeIdsOf("rp-souqline"), firstVisit: "2026-09-15", today: ["st-sq-al-quoz", "st-sq-ras-al-khor"] });
