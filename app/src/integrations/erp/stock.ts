// The simulated ERP's stock table (D22: it stays in the UI bundle, labelled simulated; storing it in Kissflow would need
// a new flow). Pure data, no I/O: the seed and the demo services read it through simulatedErpStock.
import type { Store, StoreTier } from "@/domain/types";

/** Cases of a brand's range the simulated ERP holds for a store's delivery, by store tier, unless listed below. */
export const ERP_STOCK_BY_TIER: Record<StoreTier, number> = { A: 1_600, B: 1_300, C: 1_000 };

/**
 * Act 8: the Halden Chill range at Palmgate, store by store. Al Ain and Ras Al Khaimah hold less than Ramadan
 * Hydration plans for them (600 cases each), so exactly 2 of the 14 stores are short when the terms are accepted.
 */
export const ERP_STOCK: Readonly<Record<string, number>> = {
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
export function stockFor(store: Pick<Store, "id" | "tier">, brandId: string): number {
  return ERP_STOCK[`${store.id}|${brandId}`] ?? ERP_STOCK_BY_TIER[store.tier];
}
