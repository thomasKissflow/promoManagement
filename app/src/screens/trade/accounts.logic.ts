// Trade Marketing's account directory (extra): one row per retail account, read only. Every figure is derived from
// the promotions, claims and disputes on record — nothing here is stored.
import { isCommitting } from "@/domain/engines";
import type { PartnerFormat, PartnerTier, World } from "@/domain/types";
import { OPEN_DISPUTE } from "../claims/desk.logic";
import { PHASE_OF_STAGE } from "./calendar.logic";

export const ACCOUNTS_KEYS = ["retailPartners", "stores", "promotions", "claims", "disputes"] as const;
export type AccountsSlice = Pick<World, (typeof ACCOUNTS_KEYS)[number]>;

export const PARTNER_FORMAT_LABEL: Record<PartnerFormat, string> = {
  hypermarket: "Hypermarket",
  supermarket: "Supermarket",
  cash_and_carry: "Cash & carry"
};

export const PARTNER_TIER_LABEL: Record<PartnerTier, string> = {
  strategic: "Strategic",
  key: "Key",
  standard: "Standard"
};

export interface AccountStore {
  id: string;
  name: string;
  city: string;
  tier: string;
}

export interface AccountRow {
  id: string;
  name: string;
  group: string;
  format: PartnerFormat;
  formatLabel: string;
  tier: PartnerTier;
  tierLabel: string;
  stores: AccountStore[];
  /** Promotions currently in the execute stage, approved and running now (the calendar's "in market" phase). */
  inMarket: number;
  /** Every promotion still open with this account: pending approval, approved or closed (BR2's committing statuses). */
  activePromotions: number;
  /** Sum of plannedSpend across the committing promotions (BR2: what the account has drawn on the envelopes). */
  committedSpend: number;
  openClaims: number;
  openDisputes: number;
}

export function accountRows(w: AccountsSlice): AccountRow[] {
  return [...w.retailPartners]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => {
      const stores = w.stores.filter((s) => s.partnerId === r.id).map((s) => ({ id: s.id, name: s.name, city: s.city, tier: s.tier }));
      const promos = w.promotions.filter((p) => p.partnerId === r.id);
      const committing = promos.filter(isCommitting);
      return {
        id: r.id,
        name: r.name,
        group: r.group,
        format: r.format,
        formatLabel: PARTNER_FORMAT_LABEL[r.format],
        tier: r.tier,
        tierLabel: PARTNER_TIER_LABEL[r.tier],
        stores: stores.sort((a, b) => a.name.localeCompare(b.name)),
        inMarket: promos.filter((p) => p.status === "approved" && PHASE_OF_STAGE[p.stage] === "in_market").length,
        activePromotions: committing.length,
        committedSpend: committing.reduce((a, p) => a + p.plannedSpend, 0),
        openClaims: w.claims.filter((c) => c.partnerId === r.id && c.status === "open").length,
        openDisputes: w.disputes.filter((d) => d.partnerId === r.id && OPEN_DISPUTE.has(d.status)).length
      };
    });
}
