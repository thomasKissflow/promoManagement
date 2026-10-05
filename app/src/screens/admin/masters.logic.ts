// Admin · Masters (directory): every master collection, joined for display. Nothing here is computed from rules, only
// looked up and formatted, so a person can check the catalogue Kissflow itself holds. The configuration-facing fields of
// principals, customer accounts and people are editable (design v2 §5, rebase T1.4); the rest stays as seeded.
import type { Brand, Mechanic, Person, Principal, RetailPartner, Sku, Store, World } from "@/domain/types";

export const MASTERS_KEYS = ["principals", "brands", "categories", "skus", "retailPartners", "stores", "mechanics", "people", "legalEntities", "salesUnits"] as const;
export type MastersSlice = Pick<World, (typeof MASTERS_KEYS)[number]>;

export interface PrincipalRow {
  principal: Principal;
  contactName: string;
  brandCount: number;
}

export interface RetailerRow {
  partner: RetailPartner;
  contactName: string;
  storeCount: number;
  unitName: string | null;
}

export interface StoreRow {
  store: Store;
  partnerName: string;
}

export interface BrandRow {
  brand: Brand;
  principalName: string;
  categoryName: string;
  skuCount: number;
}

export interface SkuRow {
  sku: Sku;
  brandName: string;
  categoryName: string;
}

export interface MechanicRow {
  mechanic: Mechanic;
}

export interface PersonRow {
  person: Person;
  org: string;
}

export interface MastersView {
  principals: PrincipalRow[];
  retailers: RetailerRow[];
  stores: StoreRow[];
  brands: BrandRow[];
  skus: SkuRow[];
  mechanics: MechanicRow[];
  people: PersonRow[];
}

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

export function mastersView(w: MastersSlice): MastersView {
  const personName = (id: string) => w.people.find((p) => p.id === id)?.name ?? id;
  const categoryName = (id: string) => w.categories.find((c) => c.id === id)?.name ?? id;
  const brand = (id: string) => w.brands.find((b) => b.id === id);
  const org = (p: Person): string => {
    if (p.orgKind === "distributor" || p.orgId === null) return "Distributor";
    if (p.orgKind === "principal") return w.principals.find((x) => x.id === p.orgId)?.name ?? p.orgId;
    return w.retailPartners.find((x) => x.id === p.orgId)?.name ?? p.orgId;
  };
  return {
    principals: [...w.principals].sort(byName).map((principal) => ({ principal, contactName: personName(principal.contactId), brandCount: w.brands.filter((b) => b.principalId === principal.id).length })),
    retailers: [...w.retailPartners].sort(byName).map((partner) => ({
      partner, contactName: personName(partner.contactId), storeCount: w.stores.filter((s) => s.partnerId === partner.id).length,
      unitName: partner.salesUnitId === undefined ? null : (w.salesUnits.find((u) => u.id === partner.salesUnitId)?.name ?? partner.salesUnitId)
    })),
    stores: [...w.stores].sort(byName).map((store) => ({ store, partnerName: w.retailPartners.find((r) => r.id === store.partnerId)?.name ?? store.partnerId })),
    brands: [...w.brands].sort(byName).map((b) => ({ brand: b, principalName: w.principals.find((p) => p.id === b.principalId)?.name ?? b.principalId, categoryName: categoryName(b.categoryId), skuCount: w.skus.filter((s) => s.brandId === b.id).length })),
    skus: [...w.skus].sort(byName).map((sku) => ({ sku, brandName: brand(sku.brandId)?.name ?? sku.brandId, categoryName: categoryName(sku.categoryId) })),
    mechanics: [...w.mechanics].sort(byName).map((mechanic) => ({ mechanic })),
    people: [...w.people].sort(byName).map((person) => ({ person, org: org(person) }))
  };
}
