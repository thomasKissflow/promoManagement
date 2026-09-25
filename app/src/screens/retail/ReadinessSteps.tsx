// Faisal's two readiness steps on one window: confirm each store's quantity (a whole number of 0 or more, never
// blank), then confirm what each store received. The services refuse a confirmation at the deadline.
import { useState, type ReactNode } from "react";
import { CircleCheck, Lock, PackageCheck } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/Button";
import { StatusChip } from "@/ui/StatusChip";
import { confirmQuantities, entryPlan, initialEntries, parseQty, QTY_HINT, recordReceipts, type EntryPlan, type ReadinessRow, type ReadinessWindow } from "../shared/readiness.logic";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";

const n = (x: number) => x.toLocaleString("en-US");
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_5rem_6rem_10rem]";

function StoreCell({ r }: { r: ReadinessRow }) {
  return (
    <span className="min-w-0">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{r.storeName}</span>
        <span className="text-xs text-muted">Tier {r.tier}</span>
        {r.position.stockShortfall > 0 && <StatusChip tone="attention">{n(r.position.stockShortfall)} short of stock</StatusChip>}
      </span>
      <span className="block text-xs text-muted tabular-nums sm:hidden">
        Planned {n(r.record.plannedQty)} · ERP stock {n(r.record.erpStockQty)}
      </span>
    </span>
  );
}

function Rows({ rows, control, controlHeader }: { rows: ReadinessRow[]; control: (r: ReadinessRow) => ReactNode; controlHeader: string }) {
  return (
    <div className="rounded-panel border border-border">
      <div aria-hidden className={cn(ROW, "hidden border-b border-border bg-surface py-2 text-xs font-medium text-muted sm:grid")}>
        <span>Store</span>
        <span className="text-end">Planned</span>
        <span className="text-end">ERP stock</span>
        <span className="text-end">{controlHeader}</span>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.record.id} className={cn(ROW, r.position.stockShortfall > 0 && "bg-attention-soft/40")}>
            <StoreCell r={r} />
            <span className="hidden text-end tabular-nums sm:block">{n(r.record.plannedQty)}</span>
            <span className="hidden text-end tabular-nums sm:block">{n(r.record.erpStockQty)}</span>
            <span className="flex justify-end">{control(r)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QtyField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const bad = parseQty(value).state === "invalid";
  return (
    <span className="flex flex-col items-end gap-0.5">
      <input
        aria-label={label}
        aria-invalid={bad || undefined}
        inputMode="numeric"
        value={value}
        placeholder="Cases"
        onChange={(e) => onChange(e.target.value)}
        className={cn("h-11 w-28 rounded-control border bg-bg px-2 text-end tabular-nums sm:h-9", bad ? "border-critical text-critical-ink" : "border-border")}
      />
      {bad && <span className="text-xs text-critical-ink">{QTY_HINT}</span>}
    </span>
  );
}

function PlanNote({ plan, noun }: { plan: EntryPlan; noun: string }) {
  if (plan.invalid.length > 0) return <p className="text-sm text-critical-ink">Fix {plan.invalid.join(", ")}: {QTY_HINT.toLowerCase()}.</p>;
  if (plan.blank.length === 1) return <p className="text-sm text-muted">{plan.blank[0]} is left blank and stays {noun}.</p>;
  if (plan.blank.length > 1) return <p className="text-sm text-muted">{plan.blank.length} stores are left blank and stay {noun}.</p>;
  return null;
}

const stores = (k: number) => `${k} ${k === 1 ? "store" : "stores"}`;

/** Step 1: confirm quantities. Each open store starts at its planned cases; a blank store stays open for the Shepherd. */
export function QuantitiesStep({ v }: { v: ReadinessWindow }) {
  const [edits, setEntries] = useState<Record<string, string>>({});
  const open = v.rows.filter((r) => r.state === "open");
  const entries = { ...initialEntries(v.rows, "quantities"), ...edits };
  const plan = entryPlan(open, entries);
  const write = useWrite((s, p: EntryPlan) => confirmQuantities(s, p, ROLE_PERSON.retail));
  const control = (r: ReadinessRow) => {
    if (r.state === "open") return <QtyField label={`Cases for ${r.storeName}`} value={entries[r.record.id] ?? ""} onChange={(x) => setEntries((e) => ({ ...e, [r.record.id]: x }))} />;
    if (r.state === "locked") return <StatusChip tone="critical" icon={<Lock aria-hidden />}>Locked, not confirmed</StatusChip>;
    return <StatusChip tone="proof" icon={<CircleCheck aria-hidden />}>Confirmed {n(r.record.confirmedQty ?? 0)}</StatusChip>;
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Confirm the cases each store will take: a whole number of 0 or more. Leave a store blank if you can&apos;t confirm it yet; the Deadline Shepherd reminds you an hour before the window locks.
      </p>
      <Rows rows={v.rows} control={control} controlHeader="Confirm cases" />
      {v.locked ? (
        <p className="flex items-center gap-2 text-sm text-critical-ink">
          <Lock className="size-4" aria-hidden /> The confirmation window is locked. Stores not confirmed stay open with Crescent Bay.
        </p>
      ) : open.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-proof">
          <CircleCheck className="size-4" aria-hidden /> Every store is confirmed. Confirm receipt when the stock arrives.
        </p>
      ) : (
        <div className="space-y-2">
          <PlanNote plan={plan} noun="open" />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={<CircleCheck aria-hidden />} className="min-h-11 w-full sm:w-auto" disabled={plan.ready.length === 0 || plan.invalid.length > 0} loading={write.pending} onClick={() => void write.run(plan).catch(() => undefined)}>
              Confirm quantities for {stores(plan.ready.length)}
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Step 2: confirm receipt. Each confirmed store starts at its confirmed cases; less than planned requests a re-dispatch. */
export function ReceiptStep({ v }: { v: ReadinessWindow }) {
  const [edits, setEntries] = useState<Record<string, string>>({});
  const waiting = v.rows.filter((r) => r.state === "confirmed");
  const entries = { ...initialEntries(v.rows, "receipt"), ...edits };
  const ready = entryPlan(waiting, entries);
  const write = useWrite((s, p: EntryPlan) => recordReceipts(s, p, ROLE_PERSON.retail));
  const control = (r: ReadinessRow) => {
    if (r.state === "confirmed") {
      return <QtyField label={`Cases received at ${r.storeName}`} value={entries[r.record.id] ?? ""} onChange={(x) => setEntries((e) => ({ ...e, [r.record.id]: x }))} />;
    }
    if (r.state === "received") {
      const variance = r.position.receiptVariance ?? 0;
      return variance < 0 ? <StatusChip tone="attention">Received {n(r.record.receivedQty ?? 0)} · {n(-variance)} short</StatusChip> : <StatusChip tone="proof" icon={<PackageCheck aria-hidden />}>Received {n(r.record.receivedQty ?? 0)}</StatusChip>;
    }
    return <span className="text-xs text-muted">{r.state === "locked" ? "Locked, not confirmed" : "Confirm the quantity first"}</span>;
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Enter the cases each store received. Fewer than planned requests a re-dispatch from Crescent Bay.</p>
      <Rows rows={v.rows} control={control} controlHeader="Cases received" />
      {waiting.length === 0 ? (
        <p className="text-sm text-muted">{v.received > 0 ? `Receipt recorded for ${stores(v.received)}.` : "Nothing to receive yet: confirm quantities first."}</p>
      ) : (
        <div className="space-y-2">
          <PlanNote plan={ready} noun="waiting for receipt" />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={<PackageCheck aria-hidden />} className="min-h-11 w-full sm:w-auto" disabled={ready.ready.length === 0 || ready.invalid.length > 0} loading={write.pending} onClick={() => void write.run(ready).catch(() => undefined)}>
              Confirm receipt for {stores(ready.ready.length)}
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </div>
      )}
    </div>
  );
}
