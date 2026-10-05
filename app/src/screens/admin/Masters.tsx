import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { pagePath, ROLES } from "@/app/roles";
import { CONFIG_LABELS } from "@/domain/types";
import { formatPct } from "@/lib/format";
import { MASTER_EDITABLE_FIELDS, type EditableMasterKey } from "@/services/contracts";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { DataTable, type Column } from "@/ui/DataTable";
import { Money } from "@/ui/Money";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { Loaded } from "../shared/Loaded";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { RowActions, RowDialog, useConfigWrite } from "./config/parts";
import { masterFields } from "./configFields";
import { MASTERS_KEYS, mastersView, type BrandRow, type MastersSlice, type MastersView, type MechanicRow, type PersonRow, type PrincipalRow, type RetailerRow, type SkuRow, type StoreRow } from "./masters.logic";

const L = CONFIG_LABELS;
const CADENCE_LABEL = { per_activity: "Per activity", monthly: "Monthly", both: "Both" } as const;
type Editing = { collection: EditableMasterKey; row: Record<string, unknown>; name: string } | null;

const TIER_LABEL = { A: "Tier A", B: "Tier B", C: "Tier C" } as const;
const PARTNER_TIER_LABEL = { strategic: "Strategic", key: "Key", standard: "Standard" } as const;
const FORMAT_LABEL = { hypermarket: "Hypermarket", supermarket: "Supermarket", cash_and_carry: "Cash & carry" } as const;
const CLAIM_FORMAT_LABEL = { pdf_deduction_note: "PDF deduction note", excel_claim: "Excel claim", scanned_image: "Scanned image" } as const;

const principalColumns = (edit: (r: PrincipalRow) => void): Column<PrincipalRow>[] => [
  { key: "name", header: "Principal", cell: (r) => <span className="font-medium">{r.principal.name}</span> },
  { key: "market", header: "Market", hideOnMobile: true, cell: (r) => r.principal.market },
  { key: "contact", header: "Contact", hideOnMobile: true, cell: (r) => r.contactName },
  { key: "brands", header: "Brands", align: "end", cell: (r) => r.brandCount },
  { key: "origin", header: "Origin", cell: (r) => r.principal.originCountry ?? "—" },
  { key: "workspace", header: "Workspace", hideOnMobile: true, cell: (r) => (r.principal.workspaceAccess === false ? "No" : "Yes") },
  { key: "fund", header: "Fund account", hideOnMobile: true, cell: (r) => <span className="font-mono text-xs">{r.principal.fundAccount ?? "—"}</span> },
  { key: "cadence", header: "Claim packs", hideOnMobile: true, cell: (r) => (r.principal.claimPackCadence === undefined ? "—" : CADENCE_LABEL[r.principal.claimPackCadence]) },
  { key: "actions", header: <span className="sr-only">Actions</span>, align: "end", cell: (r) => <RowActions name={r.principal.name} retired={false} onEdit={() => edit(r)} /> }
];

const retailerColumns = (edit: (r: RetailerRow) => void): Column<RetailerRow>[] => [
  { key: "name", header: "Customer account", cell: (r) => <span className="font-medium">{r.partner.name}</span> },
  { key: "format", header: "Format", hideOnMobile: true, cell: (r) => FORMAT_LABEL[r.partner.format] },
  { key: "tier", header: "Tier", cell: (r) => <StatusChip>{PARTNER_TIER_LABEL[r.partner.tier]}</StatusChip> },
  { key: "unit", header: "Sales unit", cell: (r) => r.unitName ?? "—" },
  { key: "group", header: "Customer group", hideOnMobile: true, cell: (r) => (r.partner.customerGroup === undefined ? "—" : L.customerGroup[r.partner.customerGroup]) },
  { key: "class", header: "Outlet class", hideOnMobile: true, cell: (r) => (r.partner.outletClass === undefined ? "—" : L.outletClass[r.partner.outletClass]) },
  { key: "chain", header: "Chain", hideOnMobile: true, cell: (r) => <span className="font-mono text-xs">{r.partner.chainCode ?? "—"}</span> },
  { key: "claimFormat", header: "Claim format", hideOnMobile: true, cell: (r) => CLAIM_FORMAT_LABEL[r.partner.claimFormat] },
  { key: "contact", header: "Contact", hideOnMobile: true, cell: (r) => r.contactName },
  { key: "stores", header: "Stores", align: "end", hideOnMobile: true, cell: (r) => r.storeCount },
  { key: "actions", header: <span className="sr-only">Actions</span>, align: "end", cell: (r) => <RowActions name={r.partner.name} retired={false} onEdit={() => edit(r)} /> }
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

const personColumns = (edit: (r: PersonRow) => void): Column<PersonRow>[] => [
  { key: "name", header: "Name", cell: (r) => <span className="font-medium">{r.person.name}</span> },
  { key: "title", header: "Title", hideOnMobile: true, cell: (r) => r.person.title },
  { key: "role", header: "Role", cell: (r) => <StatusChip>{ROLES[r.person.role].label}</StatusChip> },
  { key: "org", header: "Organisation", hideOnMobile: true, cell: (r) => r.org },
  {
    key: "status", header: "Status",
    cell: (r) => {
      const s = r.person.status ?? "active";
      return <StatusChip tone={s === "active" ? "proof" : "attention"}>{L.personStatus[s]}</StatusChip>;
    }
  },
  { key: "level", header: "Authority level", align: "end", hideOnMobile: true, cell: (r) => (r.person.approverLevel === 0 ? "—" : r.person.approverLevel) },
  { key: "actions", header: <span className="sr-only">Actions</span>, align: "end", cell: (r) => <RowActions name={r.person.name} retired={false} onEdit={() => edit(r)} /> }
];

/** The patch a master edit sends: only the editable fields whose value changed. */
function patchOf(collection: EditableMasterKey, before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of MASTER_EDITABLE_FIELDS[collection] as readonly string[]) if (JSON.stringify(before[f] ?? null) !== JSON.stringify(after[f] ?? null)) out[f] = after[f];
  return out;
}

const NOUN: Record<EditableMasterKey, string> = { principals: "principal", retailPartners: "customer account", people: "person" };

function Body({ v, w }: { v: MastersView; w: MastersSlice }) {
  const write = useConfigWrite();
  const [editing, setEditing] = useState<Editing>(null);
  const edit = (collection: EditableMasterKey, row: object, name: string) => {
    write.reset();
    setEditing({ collection, row: row as Record<string, unknown>, name });
  };
  const tabs = [
    { key: "principals", label: "Principals", count: v.principals.length },
    { key: "retailers", label: "Customer accounts", count: v.retailers.length },
    { key: "stores", label: "Stores", count: v.stores.length },
    { key: "skus", label: "SKUs/Brands", count: v.skus.length },
    { key: "mechanics", label: "Mechanics", count: v.mechanics.length },
    { key: "people", label: "People", count: v.people.length }
  ] as const;
  return (
    <>
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <p className="min-w-0 flex-1 text-sm text-muted">
        Edit a principal's posting and workspace fields, a customer account's scope, or a person's status. Names and codes stay as Kissflow holds them. Every edit is logged in the{" "}
        <Link to={`${pagePath("admin", "configuration")}?tab=log`} className="text-primary hover:underline">
          configuration change log
        </Link>
        .
      </p>
      <SavedNote saved={write.saved} error={editing === null ? write.error : null} />
    </div>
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
        <DataTable columns={principalColumns((r) => edit("principals", r.principal, r.principal.name))} rows={v.principals} rowKey={(r) => r.principal.id} caption="Principals" />
      </TabsContent>
      <TabsContent value="retailers">
        <DataTable columns={retailerColumns((r) => edit("retailPartners", r.partner, r.partner.name))} rows={v.retailers} rowKey={(r) => r.partner.id} caption="Customer accounts" />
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
        <DataTable columns={personColumns((r) => edit("people", r.person, r.person.name))} rows={v.people} rowKey={(r) => r.person.id} caption="People" />
      </TabsContent>
    </Tabs>
    <RowDialog
      open={editing !== null}
      onOpenChange={(o) => !o && setEditing(null)}
      title={editing === null ? "Edit" : `Edit ${editing.name}`}
      description={editing === null ? undefined : `The ${NOUN[editing.collection]}'s configuration fields. Saved with an activity entry.`}
      sections={editing === null ? [] : [{ fields: masterFields(editing.collection, w, editing.row) }]}
      row={editing?.row ?? {}}
      onSave={async (row) => {
        if (editing === null) return;
        const patch = patchOf(editing.collection, editing.row, row);
        if (Object.keys(patch).length === 0) return;
        await write.run({ op: "master", collection: editing.collection, id: String(editing.row.id), patch: patch as never });
      }}
      pending={write.pending}
      error={write.error}
    />
    </>
  );
}

/** Admin · Masters (directory): every master collection Kissflow holds, tabbed with its count; configuration fields editable. */
export default function Masters() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(MASTERS_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : mastersView(slice.data)), [slice.data]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Masters" meta="The reference data every promotion, claim and visit is built from." chips={<StatusChip>{dataSource}</StatusChip>} />
      <Loaded slice={{ ...slice, data: view }} label="Master data" skeleton={<PageSkeleton />}>
        {(v) => (slice.data === undefined ? null : <Body v={v} w={slice.data} />)}
      </Loaded>
    </div>
  );
}
