// The 24 promotions, spread across every lifecycle stage so each role has live data.
import type { ApprovalEntry, Promotion, PromotionLine, PromotionStage, PromotionStatus } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { addDays } from "@/lib/time";
import { tradeActivityFor, tradeLineFor } from "./activities";
import { at } from "./constants";
import { buildLines } from "./lines";
import { brands, skus } from "./masters";
import { storeIdsOf } from "./partners";

/** One promotion. `authority` is the authority-step approver the matrix required (Tariq level 2, Nadia level 1). */
type Row = {
  id: string;
  name: string;
  brand: string;
  partner: string;
  env: string;
  owner: string;
  window: [string, string];
  sw: string | null;
  stage: PromotionStage;
  status: PromotionStatus;
  planned: number;
  requested: number | null;
  created: string;
  submitted: string | null;
  /** Authority approver; null = funds step only. */
  authority: "ps-tariq" | "ps-nadia" | null;
  objective: string;
  commitment: string | null;
};

const ROWS: Row[] = [
  { id: "PRM-2026-0131", name: "Spring Water Summer Stack", brand: "br-halden-spring", partner: "rp-dunefresh", env: "env-hal-fy26h2", owner: "ps-omar", window: ["2026-07-01", "2026-07-31"], sw: "sw-summer-2026", stage: "closed", status: "closed", planned: 180_000, requested: 190_000, created: "2026-04-20", submitted: "2026-05-04", authority: "ps-nadia", objective: "Grow multipack water share in Dunefresh during peak heat", commitment: "End-cap in 6 stores" },
  { id: "PRM-2026-0133", name: "Crisps Summer Snack Pack", brand: "br-orchard-crisps", partner: "rp-palmgate", env: "env-orc-fy26h2", owner: "ps-rania", window: ["2026-07-01", "2026-07-31"], sw: "sw-summer-2026", stage: "closed", status: "closed", planned: 240_000, requested: 290_000, created: "2026-04-22", submitted: "2026-05-06", authority: "ps-tariq", objective: "Lift 150g crisps velocity at Palmgate over summer", commitment: "Display in all 14 stores and a flyer slot" },
  { id: "PRM-2026-0135", name: "Summer Body Care", brand: "br-verdalia-pure", partner: "rp-dunefresh", env: "env-ver-fy26h2", owner: "ps-omar", window: ["2026-07-01", "2026-08-15"], sw: "sw-summer-2026", stage: "closed", status: "closed", planned: 150_000, requested: 160_000, created: "2026-04-27", submitted: "2026-05-11", authority: "ps-nadia", objective: "Recruit loyalty members to the body wash range", commitment: "Display in 5 stores and loyalty points" },
  { id: "PRM-2026-0137", name: "Summer Bars Sampling", brand: "br-orchard-bars", partner: "rp-palmgate", env: "env-orc-fy26h2", owner: "ps-rania", window: ["2026-07-10", "2026-08-10"], sw: "sw-summer-2026", stage: "review", status: "approved", planned: 110_000, requested: 125_000, created: "2026-05-04", submitted: "2026-05-18", authority: null, objective: "Trial of the bars range through sampling", commitment: "Sampling space on weekends" },
  { id: "PRM-2026-0142", name: "Summer Chill", brand: "br-halden-chill", partner: "rp-palmgate", env: "env-hal-fy26h2", owner: "ps-rania", window: ["2026-07-01", "2026-08-31"], sw: "sw-summer-2026", stage: "claim", status: "approved", planned: 420_000, requested: 495_000, created: "2026-04-28", submitted: "2026-05-12", authority: "ps-tariq", objective: "15% price-off on the 1.5L juice range with gondola-end display support", commitment: "Gondola end in all 14 stores for the full window" },
  { id: "PRM-2026-0144", name: "Bars Back to School", brand: "br-orchard-bars", partner: "rp-dunefresh", env: "env-orc-fy26h2", owner: "ps-omar", window: ["2026-08-10", "2026-09-10"], sw: "sw-bts-2026", stage: "settle", status: "approved", planned: 160_000, requested: 170_000, created: "2026-06-01", submitted: "2026-06-15", authority: "ps-nadia", objective: "Lunchbox occasion for snack bars", commitment: "Display in 5 stores and a leaflet" },
  { id: "PRM-2026-0145", name: "Souqline Summer Bulk", brand: "br-halden-chill", partner: "rp-souqline", env: "env-hal-fy26h2", owner: "ps-omar", window: ["2026-07-15", "2026-08-31"], sw: "sw-summer-2026", stage: "settle", status: "approved", planned: 150_000, requested: 150_000, created: "2026-05-18", submitted: "2026-06-01", authority: "ps-nadia", objective: "Volume rebate for trade buyers on juice", commitment: "Rebate on cases above threshold" },
  { id: "PRM-2026-0147", name: "Chill Back to School", brand: "br-halden-chill", partner: "rp-dunefresh", env: "env-hal-fy26h2", owner: "ps-omar", window: ["2026-08-17", "2026-09-13"], sw: "sw-bts-2026", stage: "settle", status: "approved", planned: 210_000, requested: 225_000, created: "2026-06-03", submitted: "2026-06-17", authority: "ps-nadia", objective: "Lunchbox juice with sampling", commitment: "Display in all 9 stores" },
  { id: "PRM-2026-0149", name: "Back to School Hair Care", brand: "br-verdalia-botanics", partner: "rp-palmgate", env: "env-ver-fy26h2", owner: "ps-rania", window: ["2026-08-24", "2026-09-29"], sw: "sw-bts-2026", stage: "execute", status: "approved", planned: 280_000, requested: 330_000, created: "2026-06-10", submitted: "2026-06-24", authority: "ps-tariq", objective: "Family hair care price support with display", commitment: "Display in all 14 stores" },
  { id: "PRM-2026-0150", name: "Crisps Bulk Rebate", brand: "br-orchard-crisps", partner: "rp-souqline", env: "env-orc-fy26h2", owner: "ps-omar", window: ["2026-09-01", "2026-10-31"], sw: null, stage: "execute", status: "approved", planned: 140_000, requested: 140_000, created: "2026-07-06", submitted: "2026-07-20", authority: null, objective: "Volume rebate for cash and carry buyers", commitment: "Rebate on cases above threshold" },
  { id: "PRM-2026-0151", name: "Soap Bulk Deal", brand: "br-verdalia-pure", partner: "rp-souqline", env: "env-ver-fy26h2", owner: "ps-omar", window: ["2026-09-10", "2026-10-20"], sw: null, stage: "execute", status: "approved", planned: 90_000, requested: 95_000, created: "2026-07-13", submitted: "2026-07-27", authority: null, objective: "Free goods on soap and hand wash bulk packs", commitment: "Pallet display in 5 stores" },
  { id: "PRM-2026-0152", name: "National Day Hydration", brand: "br-halden-spring", partner: "rp-palmgate", env: "env-hal-fy26h2", owner: "ps-rania", window: ["2026-11-25", "2026-12-06"], sw: "sw-national-day-2026", stage: "publish", status: "approved", planned: 260_000, requested: 300_000, created: "2026-08-03", submitted: "2026-08-17", authority: "ps-tariq", objective: "Water and sparkling for National Day gatherings", commitment: null },
  { id: "PRM-2026-0153", name: "Autumn Crisps Display", brand: "br-orchard-crisps", partner: "rp-palmgate", env: "env-orc-fy26h2", owner: "ps-rania", window: ["2026-10-05", "2026-10-31"], sw: null, stage: "readiness", status: "approved", planned: 300_000, requested: 355_000, created: "2026-07-27", submitted: "2026-08-10", authority: "ps-tariq", objective: "Display-led crisps push after the summer", commitment: "Gondola end in all 14 stores" },
  { id: "PRM-2026-0156", name: "Winter Festival Crisps", brand: "br-orchard-crisps", partner: "rp-dunefresh", env: "env-orc-fy26h2", owner: "ps-omar", window: ["2026-12-10", "2026-12-31"], sw: "sw-festival-2026", stage: "build", status: "sent_back", planned: 190_000, requested: 230_000, created: "2026-08-24", submitted: "2026-09-07", authority: null, objective: "Festival crisps display at Dunefresh", commitment: null },
  { id: "PRM-2026-0157", name: "Winter Hair Rituals", brand: "br-verdalia-botanics", partner: "rp-dunefresh", env: "env-ver-fy26h2", owner: "ps-omar", window: ["2026-11-01", "2026-12-15"], sw: null, stage: "approve", status: "pending_authority", planned: 240_000, requested: 240_000, created: "2026-08-31", submitted: "2026-09-14", authority: null, objective: "Winter hair care price support", commitment: null },
  { id: "PRM-2026-0158", name: "New Year Juice Stack", brand: "br-halden-chill", partner: "rp-dunefresh", env: "env-hal-fy27h1", owner: "ps-omar", window: ["2027-01-05", "2027-02-01"], sw: "sw-festival-2026", stage: "publish", status: "approved", planned: 380_000, requested: 410_000, created: "2026-08-24", submitted: "2026-09-01", authority: "ps-nadia", objective: "Festival juice stacks at Dunefresh", commitment: null },
  { id: "PRM-2026-0161", name: "Spring Water Multipack", brand: "br-halden-spring", partner: "rp-palmgate", env: "env-hal-fy27h1", owner: "ps-rania", window: ["2027-04-01", "2027-04-30"], sw: null, stage: "publish", status: "approved", planned: 520_000, requested: 618_400, created: "2026-08-25", submitted: "2026-09-02", authority: "ps-tariq", objective: "Multipack water ahead of the heat", commitment: null },
  { id: "PRM-2026-0163", name: "Q1 Bars Listing", brand: "br-orchard-bars", partner: "rp-souqline", env: "env-orc-fy27h1", owner: "ps-omar", window: ["2027-01-10", "2027-03-31"], sw: null, stage: "approve", status: "pending_funds", planned: 120_000, requested: 120_000, created: "2026-09-14", submitted: "2026-09-21", authority: null, objective: "List two new bars at Souqline", commitment: null },
  { id: "PRM-2026-0166", name: "Cash & Carry Ramadan Bulk", brand: "br-halden-chill", partner: "rp-souqline", env: "env-hal-fy27h1", owner: "ps-omar", window: ["2027-01-25", "2027-03-10"], sw: "sw-ramadan-2027", stage: "approve", status: "pending_authority", planned: 460_000, requested: 460_000, created: "2026-09-07", submitted: "2026-09-15", authority: null, objective: "Pre-Ramadan bulk buying for trade customers", commitment: null },
  { id: "PRM-2026-0168", name: "Eid Hair Care Bulk", brand: "br-verdalia-botanics", partner: "rp-souqline", env: "env-ver-fy27h1", owner: "ps-omar", window: ["2027-03-01", "2027-03-20"], sw: "sw-eid-fitr-2027", stage: "approve", status: "rejected", planned: 130_000, requested: 130_000, created: "2026-09-10", submitted: "2026-09-16", authority: null, objective: "Eid bulk rebate on hair care", commitment: null },
  { id: "PRM-2026-0170", name: "Summer Prep Water", brand: "br-halden-spring", partner: "rp-dunefresh", env: "env-hal-fy27h1", owner: "ps-omar", window: ["2027-05-15", "2027-06-30"], sw: null, stage: "approve", status: "pending_funds", planned: 360_000, requested: 360_000, created: "2026-09-15", submitted: "2026-09-22", authority: null, objective: "Early summer water stacks", commitment: null },
  { id: "PRM-2026-0172", name: "Ramadan Suhoor Bars", brand: "br-orchard-bars", partner: "rp-palmgate", env: "env-orc-fy27h1", owner: "ps-rania", window: ["2027-02-08", "2027-03-09"], sw: "sw-ramadan-2027", stage: "budget", status: "draft", planned: 230_000, requested: null, created: "2026-09-16", submitted: null, authority: null, objective: "Suhoor snacking with bars", commitment: null },
  { id: "PRM-2026-0174", name: "Ramadan Wellness 2027", brand: "br-verdalia-pure", partner: "rp-palmgate", env: "env-ver-fy27h1", owner: "ps-rania", window: ["2027-02-08", "2027-03-09"], sw: "sw-ramadan-2027", stage: "proposal", status: "draft", planned: 200_000, requested: null, created: "2026-09-18", submitted: null, authority: null, objective: "Body care gifting for Ramadan", commitment: null },
  { id: "PRM-2027-0007", name: "Ramadan Hydration 2027", brand: "br-halden-chill", partner: "rp-palmgate", env: "env-hal-fy27h1", owner: "ps-rania", window: ["2027-02-08", "2027-03-09"], sw: "sw-ramadan-2027", stage: "proposal", status: "draft", planned: 610_000, requested: null, created: "2026-09-24", submitted: null, authority: null, objective: "Hydration through iftar: display-led, a lighter price-off and an iftar bundle", commitment: null }
];

const SEND_BACK_NOTE = "Display fee is above the Dunefresh rate card. Resubmit at AED 190,000 or below.";
const REJECT_NOTE = "An Eid rebate on the same range is already funded at Souqline. Not approved.";

function approvals(r: Row): ApprovalEntry[] {
  if (r.submitted === null) return [];
  const fundsAt = at(addDays(at(r.submitted), 3).slice(0, 10), "10:30");
  if (r.status === "pending_funds") return [];
  if (r.status === "sent_back") return [{ step: "funds", decision: "sent_back", byId: "ps-arjun", at: fundsAt, note: SEND_BACK_NOTE }];
  if (r.status === "rejected") return [{ step: "funds", decision: "rejected", byId: "ps-arjun", at: fundsAt, note: REJECT_NOTE }];
  const reduced = r.requested !== null && r.requested !== r.planned;
  const funds: ApprovalEntry = {
    step: "funds",
    decision: reduced ? "approved_with_note" : "approved",
    byId: "ps-arjun",
    at: fundsAt,
    note: reduced ? `Reduced from ${formatAed(r.requested ?? 0)} to ${formatAed(r.planned)} to pace the envelope.` : null
  };
  if (r.status === "pending_authority" || r.authority === null) return [funds];
  return [funds, { step: "authority", decision: "approved", byId: r.authority, at: at(addDays(at(r.submitted), 5).slice(0, 10), "16:00"), note: null }];
}

function brandPrincipal(brandId: string): string {
  const b = brands.find((x) => x.id === brandId);
  if (b === undefined) throw new Error(`unknown brand ${brandId}`);
  return b.principalId;
}

const baseLines: PromotionLine[] = ROWS.flatMap((r) => buildLines(r.id));

const basePromotions: Promotion[] = ROWS.map((r) => {
  const lines = baseLines.filter((l) => l.promotionId === r.id);
  const agentDrafted = r.id === "PRM-2027-0007";
  return {
    id: r.id,
    name: r.name,
    principalId: brandPrincipal(r.brand),
    brandId: r.brand,
    partnerId: r.partner,
    envelopeId: r.env,
    ownerId: r.owner,
    seasonalWindowId: r.sw,
    start: at(r.window[0]),
    end: at(r.window[1]),
    stage: r.stage,
    status: r.status,
    origin: agentDrafted ? "agent" : "manual",
    sourceRecommendationId: agentDrafted ? "NCR-2026-0142" : null,
    objective: r.objective,
    successMetric: agentDrafted ? "Incremental cases over the Ramadan baseline" : "Incremental cases over baseline",
    partnerCommitment: r.commitment,
    proposalAgreedAt: r.submitted === null ? null : at(addDays(at(r.created), 7).slice(0, 10), "12:00"),
    storeIds: storeIdsOf(r.partner),
    mechanicIds: [...new Set(lines.map((l) => l.mechanicId))],
    plannedSpend: r.planned,
    requestedSpend: r.requested,
    submittedAt: r.submitted === null ? null : at(r.submitted, "09:30"),
    approvals: approvals(r),
    revision: 0,
    createdAt: agentDrafted ? at("2026-09-24", "02:40") : at(r.created, "09:00")
  };
});

const skuBrand = (skuId: string): string => skus.find((x) => x.id === skuId)?.brandId ?? "";
const headerOf = (promotionId: string): Promotion => basePromotions.find((p) => p.id === promotionId) as Promotion;

/** The lines with their PG Activity Line fields (seed slice S2). */
export const promotionLines: PromotionLine[] = baseLines.map((l) => ({ ...l, tradeLine: tradeLineFor(l, headerOf(l.promotionId), skuBrand) }));

/** The promotions with their PG Trade Activity fields (seed slice S2); legacy fields unchanged. */
export const promotions: Promotion[] = basePromotions.map((p) => ({ ...p, tradeActivity: tradeActivityFor(p, promotionLines, basePromotions) }));
