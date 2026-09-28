import { useMemo } from "react";
import { ROLES } from "@/app/roles";
import { formatPct } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { DataTable, type Column } from "@/ui/DataTable";
import { Money } from "@/ui/Money";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { MASTERS_KEYS, mastersView, type BrandRow, type MastersView, type MechanicRow, type PersonRow, type PrincipalRow, type RetailerRow, type SkuRow, type StoreRow } from "./masters.logic";

const TIER_LABEL = { A: "Tier A", B: "Tier B", C: "Tier C" } as const;
const PARTNER_TIER_LABEL = { strategic: "Strategic", key: "Key", standard: "Standard" } as const;
const FORMAT_LABEL = { hypermarket: "Hypermarket", supermarket: "Supermarket", cash_and_carry: "Cash & carry" } as const;
const CLAIM_FORMAT_LABEL = { pdf_deduction_note: "PDF deduction note", excel_claim: "Excel claim", scanned_image: "Scanned image" } as const;

const PRINCIPAL_COLUMNS: Column<PrincipalRow>[] = [
  { key: "name", header: "Principal", cell: (r) => <span className="font-medium">{r.principal.name}</span> },
  { key: "market", header: "Market", cell: (r) => r.principal.market },
  { key: "contact", header: "Contact", cell: (r) => r.contactName },
  { key: "brands", header: "Brands", align: "end", cell: (r) => r.brandCount },
  { key: "reporting", header: "Reporting expectation", hideOnMobile: true, cell: (r) => <span className="text-sm text-muted">{r.principal.reportingExpectation}</span> }
];

const RETAILER_COLUMNS: Column<RetailerRow>[] = [
  { key: "name", header: "Retail partner", cell: (r) => <span className="font-medium">{r.partner.name}</span> },
  { key: "group", header: "Group", hideOnMobile: true, cell: (r) => r.partner.group },
  { key: "format", header: "Format", cell: (r) => FORMAT_LABEL[r.partner.format] },
  { key: "tier", header: "Tier", cell: (r) => <StatusChip>{PARTNER_TIER_LABEL[r.partner.tier]}</StatusChip> },
  { key: "claimFormat", header: "Claim format", hideOnMobile: true, cell: (r) => CLAIM_FORMAT_LABEL[r.partner.claimFormat] },
  { key: "contact", header: "Contact", cell: (r) => r.contactName },
  { key: "stores", header: "Stores", align: "end", cell: (r) => r.storeCount }
];

const STORE_COLUMNS: Column<StoreRow>[] = [
  { key: "name", header: "Store", cell: (r) => <span className="font-medium">{r.store.name}</span> },
  { key: "city", header: "City", cell: (r) => r.store.city },
  { key: "partner", header: "Retail partner", cell: (r) => r.partnerName },
  { key: "channel", header: "Channel", hideOnMobile: true, cell: (r) => FORMAT_LABEL[r.store.channel] },
  { key: "tier", header: "Tier", cell: (r) => <StatusChip>{TIER_LABEL[r.store.tier]}</StatusChip> }
];

const BRAND_COLUMNS: Column<BrandRow>[] = [
  { key: "name", header: "Brand", cell: (r) => <span className="font-medium">{r.brand.name}</span> },
  { key: "principal", header: "Principal", cell: (r) => r.principalName },
  { key: "category", header: "Category", cell: (r) => r.categoryName },
  { key: "skus", header: "SKUs", align: "end", cell: (r) => r.skuCount }
];

const SKU_COLUMNS: Column<SkuRow>[] = [
  { key: "code", header: "Code", cell: (r) => <span className="font-mono text-xs">{r.sku.code}</span> },
  { key: "name", header: "SKU", cell: (r) => <span className="font-medium">{r.sku.name}</span> },
  { key: "brand", header: "Brand", cell: (r) => r.brandName },
  { key: "category", header: "Category", hideOnMobile: true, cell: (r) => r.categoryName },
  { key: "unitsPerCase", header: "Units/case", align: "end", hideOnMobile: true, cell: (r) => r.sku.unitsPerCase },
  { key: "listPrice", header: "List price", align: "end", cell: (r) => <Money value={r.sku.listPrice} /> },
  { key: "unitCost", header: "Unit cost", align: "end", hideOnMobile: true, cell: (r) => <Money value={r.sku.unitCost} /> }
];

const MECHANIC_COLUMNS: Column<MechanicRow>[] = [
  { key: "name", header: "Mechanic", cell: (r) => <span className="font-medium">{r.mechanic.name}</span> },
  { key: "formula", header: "Claim formula", cell: (r) => <span className="text-sm">{r.mechanic.claimRule.description}</span> },
  { key: "qtyUnit", header: "Quantity unit", hideOnMobile: true, cell: (r) => r.mechanic.claimRule.qtyUnit },
  { key: "tolerance", header: "Tolerance", align: "end", cell: (r) => formatPct(r.mechanic.claimRule.tolerancePct) },
  { key: "evidence", header: "Evidence", cell: (r) => <StatusChip>{r.mechanic.claimRule.evidence.replace(/_/g, " ")}</StatusChip> }
];

const PERSON_COLUMNS: Column<PersonRow>[] = [
  { key: "name", header: "Name", cell: (r) => <span className="font-medium">{r.person.name}</span> },
  { key: "title", header: "Title", cell: (r) => r.person.title },
  { key: "role", header: "Role", cell: (r) => <StatusChip>{ROLES[r.person.role].label}</StatusChip> },
  { key: "org", header: "Organisation", cell: (r) => r.org },
  { key: "level", header: "Authority level", align: "end", hideOnMobile: true, cell: (r) => (r.person.approverLevel === 0 ? "—" : r.person.approverLevel) }
];

function Body({ v }: { v: MastersView }) {
  const tabs = [
    { key: "principals", label: "Principals", count: v.principals.length },
    { key: "retailers", label: "Retailers", count: v.retailers.length },
    { key: "stores", label: "Stores", count: v.stores.length },
    { key: "skus", label: "SKUs/Brands", count: v.skus.length },
    { key: "mechanics", label: "Mechanics", count: v.mechanics.length },
    { key: "people", label: "People", count: v.people.length }
  ] as const;
  return (
    <Tabs defaultValue="principals">
      <div className="overflow-x-auto" data-scroll-x>
        <TabsList label="Master data" className="min-w-max">
          {tabs.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>
              {t.label} <span className="text-muted">({t.count})</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value="principals">
        <DataTable columns={PRINCIPAL_COLUMNS} rows={v.principals} rowKey={(r) => r.principal.id} caption="Principals" />
      </TabsContent>
      <TabsContent value="retailers">
        <DataTable columns={RETAILER_COLUMNS} rows={v.retailers} rowKey={(r) => r.partner.id} caption="Retail partners" />
      </TabsContent>
      <TabsContent value="stores">
        <DataTable columns={STORE_COLUMNS} rows={v.stores} rowKey={(r) => r.store.id} caption="Stores" />
      </TabsContent>
      <TabsContent value="skus" className="space-y-6">
        <section aria-label="Brands" className="space-y-2">
          <h3 className="text-sm font-semibold">Brands · {v.brands.length}</h3>
          <DataTable columns={BRAND_COLUMNS} rows={v.brands} rowKey={(r) => r.brand.id} caption="Brands" />
        </section>
        <section aria-label="SKUs" className="space-y-2">
          <h3 className="text-sm font-semibold">SKUs · {v.skus.length}</h3>
          <DataTable columns={SKU_COLUMNS} rows={v.skus} rowKey={(r) => r.sku.id} caption="SKUs" />
        </section>
      </TabsContent>
      <TabsContent value="mechanics">
        <DataTable columns={MECHANIC_COLUMNS} rows={v.mechanics} rowKey={(r) => r.mechanic.id} caption="Mechanics" />
      </TabsContent>
      <TabsContent value="people">
        <DataTable columns={PERSON_COLUMNS} rows={v.people} rowKey={(r) => r.person.id} caption="People" />
      </TabsContent>
    </Tabs>
  );
}

/** Admin · Masters (directory, read-only): every master collection Kissflow holds, tabbed with its count. */
export default function Masters() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(MASTERS_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : mastersView(slice.data)), [slice.data]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Masters" meta="The reference data every promotion, claim and visit is built from. Read-only here." chips={<StatusChip>{dataSource}</StatusChip>} />
      <Loaded slice={{ ...slice, data: view }} label="Master data" skeleton={<PageSkeleton />}>
        {(v) => <Body v={v} />}
      </Loaded>
    </div>
  );
}
