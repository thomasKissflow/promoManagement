import { useId, useMemo, useState } from "react";
import { Send } from "lucide-react";
import { ROLE_PERSON, scopeFor } from "@/app/identity";
import { useSession } from "@/app/session";
import { formatAed } from "@/lib/format";
import type { EnvelopeRequestInput } from "@/services/contracts";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { ENVELOPE_REQUESTS_KEYS, envelopeRequestsView, type EnvelopeRequestRow, type EnvelopeRequestsView } from "./envelopeRequests.logic";

const field = "h-11 w-full rounded-control border border-border bg-bg px-2.5 text-sm sm:h-9";
const ME = ROLE_PERSON.principal;
const STATUS_TONE: Record<string, "neutral" | "attention" | "proof" | "critical"> = { draft: "neutral", pending: "attention", approved: "proof", rejected: "critical" };

function Rows({ v }: { v: EnvelopeRequestsView }) {
  if (v.rows.length === 0) return <EmptyState title="No envelope requests yet" body="Requests Crescent Bay raises on your behalf appear here, with their period and status." />;
  return (
    <ul className="divide-y divide-border" aria-label="Envelope requests">
      {v.rows.map((r: EnvelopeRequestRow) => (
        <li key={r.request.id} className="space-y-1.5 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="min-w-0 truncate font-medium">{r.request.name}</span>
            <span className="shrink-0 font-semibold tabular-nums">{formatAed(r.request.amount)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span className="font-mono">{r.request.id}</span>
            <StatusChip>{r.kindLabel}</StatusChip>
            <span>{r.periodLabel}</span>
            <StatusChip tone={STATUS_TONE[r.request.status]}>{r.statusLabel}</StatusChip>
          </div>
          {r.request.note !== null && <p className="text-xs text-muted">Decided note: {r.request.note}</p>}
        </li>
      ))}
    </ul>
  );
}

function NewRequestForm({ v, onDone }: { v: EnvelopeRequestsView; onDone: () => void }) {
  const ids = { kind: useId(), envelope: useId(), name: useId(), amount: useId(), start: useId(), end: useId(), objective: useId() };
  const [kind, setKind] = useState<"new" | "top_up">(v.openEnvelopes.length > 0 ? "top_up" : "new");
  const [envelopeId, setEnvelopeId] = useState(v.openEnvelopes[0]?.id ?? "");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [objective, setObjective] = useState("");
  const [brandIds, setBrandIds] = useState<string[]>(v.brands.map((b) => b.id));
  const write = useWrite(async (s, input: EnvelopeRequestInput) => {
    const created = await s.envelopes.createRequest(input, { kind: "human", personId: ME });
    return s.envelopes.submitRequest(created.id, { kind: "human", personId: ME });
  });
  const a = Number(amount) || 0;
  const valid = name.trim() !== "" && a > 0 && start !== "" && end !== "" && end >= start && objective.trim() !== "" && brandIds.length > 0 && (kind === "new" || envelopeId !== "");
  const toggleBrand = (id: string) => setBrandIds((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const submit = async () => {
    if (!valid) return;
    const input: EnvelopeRequestInput = {
      kind,
      principalId: v.principalId,
      envelopeId: kind === "top_up" ? envelopeId : null,
      name: name.trim(),
      amount: a,
      brandIds,
      periodStart: `${start}T00:00:00+04:00`,
      periodEnd: `${end}T00:00:00+04:00`,
      objective: objective.trim(),
      requestedById: ME
    };
    await write
      .run(input)
      .then(() => {
        setName("");
        setAmount("");
        setStart("");
        setEnd("");
        setObjective("");
        onDone();
      })
      .catch(() => undefined);
  };
  return (
    <div className="space-y-3 text-sm">
      <div className="space-y-1.5">
        <label htmlFor={ids.kind} className="block font-medium">
          Kind
        </label>
        <select id={ids.kind} value={kind} onChange={(e) => setKind(e.target.value as "new" | "top_up")} className={field}>
          <option value="new">New envelope</option>
          <option value="top_up" disabled={v.openEnvelopes.length === 0}>
            Top up an existing envelope
          </option>
        </select>
      </div>
      {kind === "top_up" && (
        <div className="space-y-1.5">
          <label htmlFor={ids.envelope} className="block font-medium">
            Envelope
          </label>
          <select id={ids.envelope} value={envelopeId} onChange={(e) => setEnvelopeId(e.target.value)} className={field}>
            {v.openEnvelopes.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="space-y-1.5">
        <label htmlFor={ids.name} className="block font-medium">
          Name
        </label>
        <input id={ids.name} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "new" ? "e.g. Halden FY27 H2 Support" : "e.g. Halden FY26 H2 top-up"} className={field} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={ids.amount} className="block font-medium">
          Amount (AED)
        </label>
        <input id={ids.amount} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} className={field} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label htmlFor={ids.start} className="space-y-1">
          <span className="block text-xs text-muted">Period starts</span>
          <input id={ids.start} type="date" value={start} onChange={(e) => setStart(e.target.value)} className={field} />
        </label>
        <label htmlFor={ids.end} className="space-y-1">
          <span className="block text-xs text-muted">Period ends</span>
          <input id={ids.end} type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={field} />
        </label>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="font-medium">Brands</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {v.brands.map((b) => (
            <label key={b.id} className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={brandIds.includes(b.id)} onChange={() => toggleBrand(b.id)} className="size-4 accent-[var(--primary)]" />
              {b.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor={ids.objective} className="block font-medium">
          Objective
        </label>
        <textarea id={ids.objective} rows={2} value={objective} onChange={(e) => setObjective(e.target.value)} className="w-full rounded-control border border-border bg-bg p-2.5 text-sm" />
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button variant="primary" icon={<Send aria-hidden />} disabled={!valid} loading={write.pending} onClick={() => void submit()}>
          Send to Crescent Bay
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

/** The brand owner's envelope requests (Halden's scope, extra): what Crescent Bay has asked for, and a new request. */
export default function EnvelopeRequests() {
  const slice = useWorldSlice(ENVELOPE_REQUESTS_KEYS);
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : envelopeRequestsView(slice.data, scopeFor(role, slice.data.people).principalId ?? "")), [slice.data, role]);
  const state = { ...slice, data: view };
  const [showForm, setShowForm] = useState(false);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Envelope requests"
        meta={view === undefined ? "Loading" : `${view.principalName} · ${view.pending} awaiting a decision`}
        actions={
          <Button variant={showForm ? "secondary" : "primary"} onClick={() => setShowForm(!showForm)} aria-expanded={showForm}>
            {showForm ? "Cancel" : "New request"}
          </Button>
        }
      />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Requests on record", value: String(v.rows.length) },
              { label: "Awaiting a decision", value: String(v.pending), note: v.pending > 0 ? formatAed(v.pendingAmount, { compact: true }) : undefined },
              { label: "Approved", value: String(v.rows.filter((r) => r.request.status === "approved").length) },
              { label: "Your open envelopes", value: String(v.openEnvelopes.length) }
            ]}
          />
        )}
      </Loaded>
      {showForm && (
        <Loaded slice={state} label="New request" skeleton={<Skeleton className="h-64 w-full" />}>
          {(v) => (
            <Panel title="New envelope request">
              <NewRequestForm v={v} onDone={() => setShowForm(false)} />
            </Panel>
          )}
        </Loaded>
      )}
      <Panel title="Requests" bodyClassName="p-0">
        <Loaded slice={state} label="Envelope requests" skeleton={<div className="p-4"><Skeleton className="h-40 w-full" /></div>}>
          {(v) => <Rows v={v} />}
        </Loaded>
      </Panel>
    </div>
  );
}
