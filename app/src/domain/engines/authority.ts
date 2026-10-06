// Authority routing (BR3): amount × mechanic × account tier → steps and approver level.
// The most demanding matching row wins (2B seed convention). No matching row fails safe to the General Manager.
import type { ApprovalStep, AuthorityRule, Id, PartnerTier, Promotion, World } from "@/domain/types";

export interface AuthorityInput {
  amount: number;
  mechanicIds: readonly Id[];
  partnerTier: PartnerTier;
}

export interface AuthorityDecision {
  requiredLevel: 0 | 1 | 2;
  steps: ApprovalStep[];
  /** The Number 0/1 the Kissflow condition `Authority_Required = 1` reads (never blank). */
  authorityRequired: 0 | 1;
  /** Whether an authority step follows the funds step (the legacy matrix; on the spine the routing of record decides). */
  next: "authority" | "none";
  matchedRuleIds: Id[];
  label: string;
  approverTitle: "Head of Sales" | "General Manager" | null;
  /** True when no row matched and the safe default applied. */
  fallback: boolean;
}

const TITLE = { 1: "Head of Sales", 2: "General Manager" } as const;

export function ruleMatches(r: AuthorityRule, input: AuthorityInput): boolean {
  const inBand = input.amount >= r.minAmount && (r.maxAmount === null || input.amount <= r.maxAmount);
  const mechanicOk = r.mechanicIds.length === 0 || r.mechanicIds.some((m) => input.mechanicIds.includes(m));
  const tierOk = r.partnerTiers.length === 0 || r.partnerTiers.includes(input.partnerTier);
  return inBand && mechanicOk && tierOk;
}

export function routeAuthority(input: AuthorityInput, rules: readonly AuthorityRule[]): AuthorityDecision {
  const matched = rules.filter((r) => ruleMatches(r, input));
  if (matched.length === 0) {
    return { requiredLevel: 2, steps: ["funds", "authority"], authorityRequired: 1, next: "authority", matchedRuleIds: [], label: "No authority rule matched: General Manager", approverTitle: TITLE[2], fallback: true };
  }
  const strictest = matched.reduce((a, b) => (b.approverLevel > a.approverLevel ? b : a));
  const steps: ApprovalStep[] = matched.some((r) => r.steps.includes("authority")) || strictest.approverLevel > 0 ? ["funds", "authority"] : ["funds"];
  const level = strictest.approverLevel;
  const required = steps.includes("authority");
  return {
    requiredLevel: level,
    steps,
    authorityRequired: required ? 1 : 0,
    next: required ? "authority" : "none",
    matchedRuleIds: matched.map((r) => r.id),
    label: strictest.label,
    approverTitle: level === 0 ? null : TITLE[level],
    fallback: false
  };
}

export function authorityForPromotion(p: Pick<Promotion, "plannedSpend" | "mechanicIds" | "partnerId">, w: Pick<World, "retailPartners" | "authorityRules">): AuthorityDecision {
  const partner = w.retailPartners.find((r) => r.id === p.partnerId);
  if (partner === undefined) throw new Error(`retail partner ${p.partnerId} not found`);
  return routeAuthority({ amount: p.plannedSpend, mechanicIds: p.mechanicIds, partnerTier: partner.tier }, w.authorityRules);
}
