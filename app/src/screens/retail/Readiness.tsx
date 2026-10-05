import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ClipboardCheck, Truck } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { partnerWindows, READINESS_KEYS, readinessWindow, redispatchText, type PartnerWindow, type ReadinessWindow } from "../shared/readiness.logic";
import { ScreenHeader } from "../shared/ScreenHeader";
import { SpineNote } from "../shared/SpineNote";
import { ShepherdCard } from "../shared/ShepherdCard";
import { StatStrip } from "../shared/StatStrip";
import { QuantitiesStep, ReceiptStep } from "./ReadinessSteps";

const n = (x: number) => x.toLocaleString("en-US");

function WindowPicker({ windows, selectedId }: { windows: PartnerWindow[]; selectedId: string }) {
  if (windows.length < 2) return null;
  return (
    <nav aria-label="Readiness windows" data-scroll-x className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:overflow-visible sm:px-0">
      <ul className="flex min-w-max gap-2 sm:min-w-0 sm:flex-wrap">
        {windows.map((x) => (
          <li key={x.promotionId}>
            <Link
              to={recordPath("retail", "readiness", x.promotionId)}
              aria-current={x.promotionId === selectedId ? "page" : undefined}
              className={cn("flex min-h-11 items-center gap-2 rounded-control border px-3 py-1.5 text-sm hover:bg-surface", x.promotionId === selectedId ? "border-primary bg-primary-soft" : "border-border")}
            >
              <span className="font-medium">{x.promotionName}</span>
              <StatusChip tone={x.open ? x.countdown.tone : "neutral"}>{x.open ? x.countdown.label : x.unconfirmed > 0 ? "Locked" : "Closed"}</StatusChip>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function StockCheck({ v }: { v: ReadinessWindow }) {
  return (
    <section aria-label="Stock check" className="space-y-3 rounded-panel border border-border bg-bg p-4">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Planned cases against ERP stock</h3>
        <StatusChip>Simulated ERP</StatusChip>
        <RulesChip />
      </header>
      <div>
        <p className="text-lg font-semibold">{v.short.length === 0 ? "Every store covered" : `${v.short.length} ${v.short.length === 1 ? "store" : "stores"} short`}</p>
        <p className="text-sm text-muted">
          {v.short.length === 0 ? "ERP stock covers every store's planned cases." : `${n(v.shortCases)} planned cases the ERP stock cannot cover.`} Checked {formatDateTime(v.checkedAt)}.
        </p>
      </div>
      {v.short.length > 0 && (
        <ul className="divide-y divide-border rounded-control border border-attention/40 bg-attention-soft/40 text-sm">
          {v.short.map((r) => (
            <li key={r.record.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block font-medium">{r.storeName}</span>
                <span className="block text-xs text-muted tabular-nums">
                  Planned {n(r.record.plannedQty)} · ERP stock {n(r.record.erpStockQty)}
                </span>
              </span>
              <StatusChip tone="attention">{n(r.position.stockShortfall)} short</StatusChip>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">Shortfall is planned cases less ERP stock, worked out now from the stock recorded at the check.</p>
    </section>
  );
}

function Redispatch({ v }: { v: ReadinessWindow }) {
  if (v.redispatch.length === 0) return null;
  return (
    <section aria-label="Re-dispatch" className="space-y-2 rounded-panel border border-attention/50 bg-attention-soft p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-attention-ink">
        <Truck className="size-4" aria-hidden /> Re-dispatch requested
      </h3>
      <ul className="space-y-1.5 text-sm">
        {v.redispatch.map((r) => (
          <li key={r.readinessId}>{redispatchText(r)}</li>
        ))}
      </ul>
    </section>
  );
}

function Body({ v, windows }: { v: ReadinessWindow; windows: PartnerWindow[] }) {
  const open = v.rows.some((r) => r.state === "open");
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={`Stock readiness · ${v.promotion.name}`}
        chips={<StatusChip tone={v.shepherd.countdown.tone}>{v.shepherd.countdown.label}</StatusChip>}
        meta={`${v.partnerName} · ${v.rows.length} stores · planned cases checked against the simulated ERP ${formatDateTime(v.checkedAt)} · confirm by ${formatDateTime(v.confirmBy)} Dubai time`}
      />
      <WindowPicker windows={windows} selectedId={v.promotion.id} />
      <StatStrip
        label="Readiness figures"
        stats={[
          { label: "Stores", value: String(v.rows.length), note: v.promotion.id },
          { label: "Quantities confirmed", value: `${v.confirmed} of ${v.rows.length}`, note: v.locked ? "Window locked" : v.shepherd.countdown.label },
          { label: "Short of ERP stock", value: String(v.short.length), note: v.short.length > 0 ? `${n(v.shortCases)} cases` : "Every store covered" },
          { label: "Receipt confirmed", value: `${v.received} of ${v.rows.length}` },
          { label: "Re-dispatch", value: String(v.redispatch.length), note: v.redispatch.length > 0 ? v.redispatch.map((r) => r.storeName).join(", ") : "None requested" }
        ]}
      />
      <SpineNote promotionId={v.promotion.id} role="retail" />
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <Panel title="Store quantities" className="lg:col-span-8">
          <Tabs defaultValue={open && !v.locked ? "quantities" : "receipt"}>
            <div data-scroll-x className="overflow-x-auto">
              <TabsList label="Readiness steps" className="min-w-max">
                <TabsTrigger value="quantities">1 · Confirm quantities</TabsTrigger>
                <TabsTrigger value="receipt">2 · Confirm receipt</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="quantities">
              <QuantitiesStep v={v} />
            </TabsContent>
            <TabsContent value="receipt">
              <ReceiptStep v={v} />
            </TabsContent>
          </Tabs>
        </Panel>
        <div className="min-w-0 space-y-4 lg:col-span-4">
          <ShepherdCard s={v.shepherd} />
          <Redispatch v={v} />
          <StockCheck v={v} />
        </div>
      </div>
    </div>
  );
}

/** Faisal's Readiness (Act 8): planned store quantities against ERP stock, his confirmations and receipts, before the Shepherd locks. */
export default function Readiness({ id }: { id?: string }) {
  const slice = useWorldSlice(READINESS_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const partnerId = scopeFor(role, slice.data.people).partnerId ?? "";
    const windows = partnerWindows(slice.data, partnerId, asOf);
    const selectedId = id ?? windows[0]?.promotionId;
    const mine = windows.some((x) => x.promotionId === selectedId);
    return { windows, id: selectedId, v: mine && selectedId !== undefined ? readinessWindow(slice.data, selectedId, asOf) : null };
  }, [slice.data, asOf, role, id]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Stock readiness" skeleton={<PageSkeleton />}>
      {({ windows, v, id: selected }) =>
        v === null ? (
          <div className="p-4 sm:p-6">
            <EmptyState
              icon={<ClipboardCheck />}
              title={selected === undefined ? "No readiness windows yet" : `No readiness window for ${selected}`}
              body="When you accept trade terms, each store's planned cases are checked against ERP stock and open here for you to confirm."
            />
          </div>
        ) : (
          <Body key={v.promotion.id} v={v} windows={windows} />
        )
      }
    </Loaded>
  );
}
