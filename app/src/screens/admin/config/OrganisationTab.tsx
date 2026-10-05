import { CONFIG_LABELS, type LegalEntity, type SalesUnit } from "@/domain/types";
import type { HubSlice } from "../config.logic";
import { CrudPanel } from "./CrudPanel";

const L = CONFIG_LABELS;

/** Legal entities and sales units (design v2 §3.1, §3.7): one entity by default, several allowed; units by region, branch or channel. */
export function OrganisationTab({ w, asOf }: { w: HubSlice; asOf: string }) {
  const entity = (id: string) => w.legalEntities.find((e) => e.id === id)?.name ?? id;
  return (
    <div className="space-y-6">
      <CrudPanel
        collection="legalEntities"
        w={w}
        asOf={asOf}
        title="Legal entities"
        noun="legal entity"
        nameOf={(e: LegalEntity) => e.name}
        retired={(e: LegalEntity) => e.status === "retired"}
        columns={[
          { key: "code", header: "Code", cell: (e) => <span className="font-mono text-xs">{e.code}</span> },
          { key: "name", header: "Entity", cell: (e) => <span className="font-medium">{e.name}</span> },
          { key: "country", header: "Country", cell: (e) => e.country },
          { key: "currency", header: "Currency", hideOnMobile: true, cell: (e) => e.currency },
          { key: "tax", header: "Default tax class", hideOnMobile: true, cell: (e) => w.taxClasses.find((t) => t.classCode === e.defaultTaxClass && t.country === e.country)?.name ?? e.defaultTaxClass }
        ]}
        empty={{ title: "No legal entity", body: "Add the company that books the trade spend: its country, currency and default tax class." }}
        footnote="Tax is set per line from the tax class for the entity's country; the default class applies when a line has none."
      />
      <CrudPanel
        collection="salesUnits"
        w={w}
        asOf={asOf}
        title="Sales units"
        noun="sales unit"
        nameOf={(u: SalesUnit) => u.name}
        retired={(u: SalesUnit) => u.status === "retired"}
        columns={[
          { key: "code", header: "Code", cell: (u) => <span className="font-mono text-xs">{u.code}</span> },
          { key: "name", header: "Unit", cell: (u) => <span className="font-medium">{u.name}</span> },
          { key: "type", header: "Type", cell: (u) => (u.unitType === null ? "—" : L.unitType[u.unitType]) },
          { key: "entity", header: "Legal entity", hideOnMobile: true, cell: (u) => entity(u.legalEntityId) },
          { key: "accounts", header: "Accounts", align: "end", hideOnMobile: true, cell: (u) => w.retailPartners.filter((r) => r.salesUnitId === u.id).length },
          { key: "rows", header: "Directory rows", align: "end", hideOnMobile: true, cell: (u) => w.approverDirectory.filter((r) => r.salesUnitId === u.id && r.status === "active").length }
        ]}
        empty={{ title: "No sales units", body: "Add the regions, branches or channels your directory and accounts are scoped by." }}
        footnote="Directory rows and customer accounts are scoped by unit. A retired unit stays on the rows that name it; the coverage report checks active units only."
      />
    </div>
  );
}
