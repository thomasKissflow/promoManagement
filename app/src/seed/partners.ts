// Retail partners and their stores, with plausible UAE coordinates (fictional banners, D13).
import type { PartnerFormat, RetailPartner, Store, StoreTier } from "@/domain/types";

export const retailPartners: RetailPartner[] = [
  // Customer Account fields (§3.7): two key-account chains (one with a settlement account) and one traditional-trade account.
  {
    id: "rp-palmgate", name: "Palmgate Hypermarkets", group: "Palmgate Retail Group", format: "hypermarket", claimFormat: "pdf_deduction_note", tier: "strategic", contactId: "ps-faisal",
    legalEntityId: "le-main", salesUnitId: "su-central", customerGroup: "modern_trade", outletClass: "hypermarket", chainCode: "CH-PALMGATE", settlementAccount: "STA-2001", originCountry: "AE", engagement: "portal"
  },
  {
    id: "rp-dunefresh", name: "Dunefresh Supermarkets", group: "Dunefresh Holdings", format: "supermarket", claimFormat: "excel_claim", tier: "key", contactId: "ps-ahmed",
    legalEntityId: "le-main", salesUnitId: "su-south", customerGroup: "modern_trade", outletClass: "supermarket", chainCode: "CH-DUNEFRESH", settlementAccount: null, originCountry: "AE", engagement: "portal"
  },
  {
    id: "rp-souqline", name: "Souqline Cash & Carry", group: "Souqline Trading", format: "cash_and_carry", claimFormat: "scanned_image", tier: "standard", contactId: "ps-vikram",
    legalEntityId: "le-main", salesUnitId: "su-north", customerGroup: "traditional_trade", outletClass: "wholesale", chainCode: null, settlementAccount: null, originCountry: "AE", engagement: "offline"
  }
];

type StoreRow = [slug: string, name: string, city: string, lat: number, lng: number, tier: StoreTier];

function storesFor(partnerId: string, prefix: string, banner: string, channel: PartnerFormat, rows: StoreRow[]): Store[] {
  return rows.map(([slug, name, city, lat, lng, tier]) => ({ id: `st-${prefix}-${slug}`, partnerId, name: `${banner} ${name}`, city, lat, lng, channel, tier }));
}

export const stores: Store[] = [
  ...storesFor("rp-palmgate", "pg", "Palmgate", "hypermarket", [
    ["al-barsha", "Al Barsha", "Dubai", 25.1136, 55.2003, "A"],
    ["mirdif", "Mirdif", "Dubai", 25.218, 55.421, "A"],
    ["silicon-oasis", "Silicon Oasis", "Dubai", 25.119, 55.389, "B"],
    ["motor-city", "Motor City", "Dubai", 25.045, 55.236, "B"],
    ["al-qusais", "Al Qusais", "Dubai", 25.279, 55.378, "B"],
    ["deira", "Deira", "Dubai", 25.271, 55.307, "A"],
    ["jvc", "Jumeirah Village Circle", "Dubai", 25.059, 55.209, "B"],
    ["marina", "Dubai Marina", "Dubai", 25.08, 55.14, "A"],
    ["al-nahda", "Al Nahda", "Sharjah", 25.3, 55.373, "B"],
    ["al-majaz", "Al Majaz", "Sharjah", 25.326, 55.385, "B"],
    ["khalifa-city", "Khalifa City", "Abu Dhabi", 24.419, 54.578, "A"],
    ["al-reem", "Al Reem Island", "Abu Dhabi", 24.499, 54.406, "A"],
    ["al-ain", "Al Ain", "Al Ain", 24.2075, 55.7447, "C"],
    ["rak", "Ras Al Khaimah", "Ras Al Khaimah", 25.789, 55.943, "C"]
  ]),
  ...storesFor("rp-dunefresh", "df", "Dunefresh", "supermarket", [
    ["jumeirah", "Jumeirah", "Dubai", 25.213, 55.256, "A"],
    ["karama", "Al Karama", "Dubai", 25.245, 55.303, "B"],
    ["arabian-ranches", "Arabian Ranches", "Dubai", 25.055, 55.269, "A"],
    ["al-warqa", "Al Warqa", "Dubai", 25.192, 55.413, "B"],
    ["business-bay", "Business Bay", "Dubai", 25.186, 55.276, "A"],
    ["al-khan", "Al Khan", "Sharjah", 25.324, 55.36, "B"],
    ["ajman", "Al Nuaimiya", "Ajman", 25.392, 55.446, "C"],
    ["khalidiyah", "Al Khalidiyah", "Abu Dhabi", 24.47, 54.347, "A"],
    ["mussafah", "Mussafah", "Abu Dhabi", 24.352, 54.502, "C"]
  ]),
  ...storesFor("rp-souqline", "sq", "Souqline", "cash_and_carry", [
    ["al-quoz", "Al Quoz", "Dubai", 25.138, 55.238, "A"],
    ["ras-al-khor", "Ras Al Khor", "Dubai", 25.186, 55.357, "A"],
    ["sharjah-industrial", "Sharjah Industrial Area", "Sharjah", 25.309, 55.403, "B"],
    ["mina", "Mina Zayed", "Abu Dhabi", 24.512, 54.381, "B"],
    ["ajman-industrial", "Ajman Industrial", "Ajman", 25.395, 55.475, "C"]
  ])
];

export function storeIdsOf(partnerId: string): string[] {
  return stores.filter((s) => s.partnerId === partnerId).map((s) => s.id);
}
