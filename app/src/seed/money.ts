// Trade budgets, the six support envelopes (2 per principal) and the envelope requests behind them.
import type { EnvelopeRequest, SupportEnvelope, TradeBudget } from "@/domain/types";
import { at } from "./constants";

export const tradeBudgets: TradeBudget[] = [
  { id: "tb-halden-fy26", principalId: "pr-halden", fiscalYear: "FY26", amount: 3_600_000 },
  { id: "tb-halden-fy27", principalId: "pr-halden", fiscalYear: "FY27", amount: 5_200_000 },
  { id: "tb-orchardline-fy26", principalId: "pr-orchardline", fiscalYear: "FY26", amount: 2_400_000 },
  { id: "tb-orchardline-fy27", principalId: "pr-orchardline", fiscalYear: "FY27", amount: 2_800_000 },
  { id: "tb-verdalia-fy26", principalId: "pr-verdalia", fiscalYear: "FY26", amount: 1_800_000 },
  { id: "tb-verdalia-fy27", principalId: "pr-verdalia", fiscalYear: "FY27", amount: 2_000_000 }
];

type EnvRow = [id: string, name: string, principalId: string, brandIds: string[], categoryIds: string[], budgetId: string, half: "H2-26" | "H1-27", cap: number, approvedBy: string, approvedOn: string, cadence: SupportEnvelope["reportingCadence"]];
const PERIOD = { "H2-26": ["2026-07-01", "2026-12-31"], "H1-27": ["2027-01-01", "2027-06-30"] } as const;
const HALDEN = [["br-halden-chill", "br-halden-spring"], ["cat-juices", "cat-water"]];
const ORCHARD = [["br-orchard-crisps", "br-orchard-bars"], ["cat-crisps", "cat-bars"]];
const VERDALIA = [["br-verdalia-botanics", "br-verdalia-pure"], ["cat-hair", "cat-body"]];

const ENV_ROWS: EnvRow[] = [
  ["env-hal-fy26h2", "Halden FY26 H2 Support", "pr-halden", HALDEN[0], HALDEN[1], "tb-halden-fy26", "H2-26", 1_800_000, "ps-daniel", "2026-04-15", "per_promotion"],
  ["env-hal-fy27h1", "Halden FY27 H1 Support", "pr-halden", HALDEN[0], HALDEN[1], "tb-halden-fy27", "H1-27", 2_400_000, "ps-daniel", "2026-08-20", "per_promotion"],
  ["env-orc-fy26h2", "Orchardline FY26 H2 Support", "pr-orchardline", ORCHARD[0], ORCHARD[1], "tb-orchardline-fy26", "H2-26", 1_200_000, "ps-claire", "2026-04-16", "monthly"],
  ["env-orc-fy27h1", "Orchardline FY27 H1 Support", "pr-orchardline", ORCHARD[0], ORCHARD[1], "tb-orchardline-fy27", "H1-27", 1_400_000, "ps-claire", "2026-09-02", "monthly"],
  ["env-ver-fy26h2", "Verdalia FY26 H2 Support", "pr-verdalia", VERDALIA[0], VERDALIA[1], "tb-verdalia-fy26", "H2-26", 900_000, "ps-lina", "2026-04-17", "per_promotion"],
  ["env-ver-fy27h1", "Verdalia FY27 H1 Support", "pr-verdalia", VERDALIA[0], VERDALIA[1], "tb-verdalia-fy27", "H1-27", 1_000_000, "ps-lina", "2026-09-08", "per_promotion"]
];

export const supportEnvelopes: SupportEnvelope[] = ENV_ROWS.map(([id, name, principalId, brandIds, categoryIds, tradeBudgetId, half, cap, approvedById, approvedOn, reportingCadence]) => ({
  id,
  name,
  principalId,
  brandIds,
  categoryIds,
  tradeBudgetId,
  periodStart: at(PERIOD[half][0]),
  periodEnd: at(PERIOD[half][1]),
  supportRatePct: 0.06,
  cap,
  status: "approved",
  approvedById,
  approvedAt: at(approvedOn, "11:00"),
  reportingCadence
}));

const OBJECTIVE = "Fund in-store execution and price support for the half, with evidence per store";

function approvedRequest(id: string, envelopeId: string, submitted: string): EnvelopeRequest {
  const env = supportEnvelopes.find((e) => e.id === envelopeId);
  if (env === undefined) throw new Error(`unknown envelope ${envelopeId}`);
  return {
    id,
    kind: "new",
    principalId: env.principalId,
    envelopeId,
    name: env.name,
    amount: env.cap,
    brandIds: env.brandIds,
    periodStart: env.periodStart,
    periodEnd: env.periodEnd,
    objective: OBJECTIVE,
    status: "approved",
    requestedById: "ps-arjun",
    submittedAt: at(submitted, "10:00"),
    decidedById: env.approvedById,
    decidedAt: env.approvedAt,
    note: null
  };
}

export const envelopeRequests: EnvelopeRequest[] = [
  approvedRequest("ER-2026-004", "env-hal-fy26h2", "2026-04-01"),
  approvedRequest("ER-2026-005", "env-orc-fy26h2", "2026-04-02"),
  approvedRequest("ER-2026-006", "env-ver-fy26h2", "2026-04-03"),
  approvedRequest("ER-2026-011", "env-hal-fy27h1", "2026-08-06"),
  approvedRequest("ER-2026-013", "env-orc-fy27h1", "2026-08-19"),
  approvedRequest("ER-2026-014", "env-ver-fy27h1", "2026-08-26"),
  {
    id: "ER-2026-017",
    kind: "new",
    principalId: "pr-halden",
    envelopeId: null,
    name: "Halden FY27 H2 Support",
    amount: 2_600_000,
    brandIds: HALDEN[0],
    periodStart: at("2027-07-01"),
    periodEnd: at("2027-12-31"),
    objective: "Summer and back-to-school support across all three banners",
    status: "pending",
    requestedById: "ps-arjun",
    submittedAt: at("2026-09-21", "15:30"),
    decidedById: null,
    decidedAt: null,
    note: null
  },
  {
    id: "ER-2026-018",
    kind: "top_up",
    principalId: "pr-orchardline",
    envelopeId: "env-orc-fy26h2",
    name: "Orchardline FY26 H2 top-up",
    amount: 150_000,
    brandIds: ORCHARD[0],
    periodStart: at("2026-07-01"),
    periodEnd: at("2026-12-31"),
    objective: "Winter festival display at Dunefresh",
    status: "draft",
    requestedById: "ps-arjun",
    submittedAt: null,
    decidedById: null,
    decidedAt: null,
    note: null
  }
];
