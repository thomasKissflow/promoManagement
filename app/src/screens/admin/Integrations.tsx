// Admin · Integrations (EXPERIENCE §4.9, Phase 9 lite): the simulated ERP with its posting queue, and an honest tile
// for every other outside system. Nothing on this page calls an outside system; the presenter's Post to ERP
// (simulated) is a services write through the simulated ERP adapter.
import { useMemo, type ReactNode } from "react";
import { CalendarRange, CloudSun, Coins, Database, MapPinned, Plug } from "lucide-react";
import { useSession } from "@/app/session";
import { formatAed, formatDate, formatDateTime, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { DataTable, type Column } from "@/ui/DataTable";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { StoreMap, type LegendItem } from "@/ui/map/StoreMap";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { SettlementTable } from "../settlements/SettlementTable";
import { calendarTile, erpTile, INTEGRATIONS_KEYS, mapTile, NATIVE_CONNECTORS, STATUS_LABEL, WEATHER_FACTOR, type ConnectorRow, type IntegrationsSlice, type TileStatus } from "./integrations.logic";

function Tile({ title, icon, status, children, className }: { title: string; icon: ReactNode; status: TileStatus; children: ReactNode; className?: string }) {
  return (
    <Panel
      className={className}
      title={
        <span className="inline-flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-muted">
          {icon}
          {title}
        </span>
      }
      actions={<StatusChip>{STATUS_LABEL[status]}</StatusChip>}
    >
      <div className="space-y-3 text-sm">{children}</div>
    </Panel>
  );
}

function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const PARTNER_LEGEND: LegendItem[] = [
  { key: "rp-palmgate", label: "Palmgate Hypermarkets", shape: "circle", color: "chart-1" },
  { key: "rp-dunefresh", label: "Dunefresh Supermarkets", shape: "diamond", color: "chart-3" },
  { key: "rp-souqline", label: "Souqline Cash & Carry", shape: "triangle", color: "chart-2" }
];

function MapsTile({ w, className }: { w: IntegrationsSlice; className?: string }) {
  const m = mapTile(w);
  const points = w.stores.map((s) => ({ id: s.id, label: s.name, city: s.city, lat: s.lat, lng: s.lng, kind: s.partnerId }));
  const legend = PARTNER_LEGEND.filter((l) => points.some((p) => p.kind === l.key));
  const cities = [...new Set(w.stores.map((s) => s.city))].sort();
  return (
    <Tile title="Maps" icon={<MapPinned />} status="in_house" className={className}>
      <p>
        The store map is drawn in this app from the store masters&apos; latitude and longitude: {m.stores} stores in {m.cities} cities for {m.partners} retail partners. No Google Maps key is in this
        build and no map service is called.
      </p>
      <StoreMap points={points} legend={legend} title="All stores by retail partner" legendLabel="Stores by retail partner" />
      <details className="rounded-control border border-border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">Stores as a list</summary>
        <ul aria-label="Stores by city" className="mt-2 space-y-1.5 text-sm">
          {cities.map((c) => (
            <li key={c}>
              <span className="font-medium">{c}</span>:{" "}
              <span className="text-muted">
                {w.stores
                  .filter((s) => s.city === c)
                  .map((s) => s.name)
                  .join(", ")}
              </span>
            </li>
          ))}
        </ul>
      </details>
      <p className="text-xs text-muted">
        Used on Trade Marketing&apos;s Execution, where each store is drawn by its evidence state. The shelf-photo geofence is a rules check on the same coordinates.
      </p>
    </Tile>
  );
}

const CONNECTOR_COLUMNS: Column<ConnectorRow>[] = [
  { key: "name", header: "Connector", cell: (r) => <span className="font-medium">{r.name}</span> },
  { key: "actions", header: "What it can do", hideOnMobile: true, cell: (r) => <span className="text-muted">{r.actions}</span> },
  { key: "status", header: "Status", cell: (r) => <StatusChip>{STATUS_LABEL[r.status]}</StatusChip> },
  { key: "use", header: "In this demo", cell: (r) => r.use }
];

function Page({ w }: { w: IntegrationsSlice }) {
  const asOf = useAsOf();
  const now = useNow();
  const { presenter } = useSession();
  const erp = useMemo(() => erpTile(w, asOf), [w, asOf]);
  const cal = useMemo(() => calendarTile(w, asOf), [w, asOf]);
  return (
    <div className="space-y-6">
      <StatStrip
        label="Integration figures"
        stats={[
          { label: "Queued for the ERP", value: String(erp.summary.queued), note: `${formatAed(erp.summary.queuedAmount)} over ${erp.summary.queuedLines} lines` },
          { label: "Posted to the ERP", value: String(erp.summary.posted), note: formatAed(erp.summary.postedAmount) },
          { label: "Last ERP exchange", value: erp.lastSync === null ? "None yet" : relativeTime(erp.lastSync.at, now), note: erp.lastSync?.what ?? "No stock read, order or posting" },
          { label: "Relevant connectors", value: String(NATIVE_CONNECTORS.length), note: "on the account; none switched on" },
          { label: "Stores on the map", value: String(w.stores.length), note: "drawn in-house" }
        ]}
      />
      <Tile title="ERP" icon={<Database />} status="simulated">
        <p>
          The ERP stays the system of record. This demo has no ERP tenant, so a simulated ERP answers behind the same adapter a real connector would use: sell-in invoices for matching, stock for
          readiness, orders for accepted terms, and the posting of settlements and their credit notes.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          <Facts
            rows={[
              [
                "Sell-in invoices",
                `${erp.invoices.count.toLocaleString("en-US")} from ${erp.invoices.partners} retail partners${erp.invoices.latest === null ? "" : `, latest dated ${formatDate(erp.invoices.latest)}`}`
              ],
              [
                "Stock reads",
                erp.stock.latest === null ? "None yet" : `${erp.stock.reads} store rows; latest ${formatDateTime(erp.stock.latest.at)}, ${erp.stock.latest.what.replace(/^Stock read/, "read")}`
              ],
              ["Orders recorded", erp.orders.latest === null ? "None yet" : `${erp.orders.count}; latest ${erp.orders.latest.ref}, ${formatDateTime(erp.orders.latest.at)}`],
              ["Postings", `${erp.summary.queued} queued, ${erp.summary.posted} posted, ${erp.summary.reversed} reversed before posting`],
              ["Last posting", erp.lastPosting === null ? "None in the activity log yet" : `${erp.lastPosting.what}, ${formatDateTime(erp.lastPosting.at)}`],
              ["Last exchange", erp.lastSync === null ? "None yet" : `${formatDateTime(erp.lastSync.at)} · ${erp.lastSync.what}`]
            ]}
          />
          <p className="text-xs text-muted lg:border-s lg:border-border lg:ps-4">
            Where the real ERP plugs in: the SAP S/4HANA connector on this Kissflow account (make an API request, fetch material master data) would answer the same adapter calls from a Kissflow
            integration, and the ERP&apos;s own document number would be stored on the settlement. It is not switched on.
          </p>
        </div>
        <section aria-label="ERP posting queue" className="space-y-2">
          <h3 className="text-sm font-semibold">Posting queue</h3>
          {presenter && erp.queue.length > 0 && (
            <p className="rounded-control border border-dashed border-primary/40 bg-primary-soft/40 px-3 py-2 text-sm">
              <StatusChip tone="primary">Presenter only</StatusChip> Post to ERP (simulated) stands in for the ERP accepting a posting and returning its document number.
            </p>
          )}
          {erp.queue.length === 0 ? (
            <p className="text-muted">Nothing waiting: every settlement is posted or was reversed before posting. A posting set posts when Commercial Finance approves posting (Posting approval, then the ERP monitor).</p>
          ) : (
            <div className="rounded-control border border-border">
              <SettlementTable rows={erp.queue} role="admin" showPartner caption="Settlements waiting for the simulated ERP, oldest first" />
            </div>
          )}
        </section>
      </Tile>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Tile title="Currency (FX)" icon={<Coins />} status="available">
          <p>The XE.com connector (convert currency) is on the account. It is not used: every envelope, claim and settlement in this demo is in AED, so the rate is fixed at 1 AED = 1 AED.</p>
        </Tile>
        <Tile title="Calendar" icon={<CalendarRange />} status="not_connected">
          <p>
            Seasonal windows are stored records: {cal.windows} windows, {cal.approximate} with estimated lunar dates marked as estimates. No calendar feed confirms them yet.
          </p>
          {cal.next !== null && (
            <p className="text-muted">
              Next: {cal.next.name}, from {formatDate(cal.next.start)}
              {cal.next.approximate ? " (estimated)" : ""}.
            </p>
          )}
        </Tile>
        <Tile title="Weather" icon={<CloudSun />} status="demo_value">
          <p>
            The forecast&apos;s weather factor is <span className="font-medium tabular-nums">×{WEATHER_FACTOR.toFixed(2)}</span>, a fixed demo value: no weather feed is connected, so forecasts make no
            weather adjustment. The promotion builder labels the same value.
          </p>
        </Tile>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <MapsTile w={w} className="xl:col-span-5" />
        <div className="min-w-0 xl:col-span-7">
          <Panel
            title={
              <span className="inline-flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-muted">
                <Plug />
                Kissflow connectors on the account
              </span>
            }
            bodyClassName="p-0"
          >
            <DataTable columns={CONNECTOR_COLUMNS} rows={[...NATIVE_CONNECTORS]} rowKey={(r) => r.name} caption="Kissflow connectors on the account and what this demo does with each" />
            <p className="px-4 py-3 text-xs text-muted">From the account&apos;s connector list. Kissflow integrations are switched on by a person in the Kissflow builder; none is on for this demo.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** Admin · Integrations: the simulated ERP and its posting queue, and what every other outside system is in this demo. */
export default function Integrations() {
  const slice = useWorldSlice(INTEGRATIONS_KEYS);
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <ScreenHeader
        title="Integrations"
        meta="What each outside system is in this demo, and its last exchange. Nothing on this page calls an outside system."
        chips={<StatusChip>Simulated ERP</StatusChip>}
      />
      <Loaded slice={slice} label="Integrations" skeleton={<Skeleton className="h-96 w-full" />}>
        {(w) => <Page w={w} />}
      </Loaded>
    </div>
  );
}
