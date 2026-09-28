import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Landmark } from "lucide-react";
import { pagePath } from "@/app/roles";
import { formatAed, formatDate, formatPct } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { EnvelopeMeter, ENVELOPE_LEGEND } from "./EnvelopeMeter";
import { ENVELOPES_KEYS, envelopeRecordView, type EnvelopePromotionRow, type EnvelopeRecordView, type EnvelopeRequestRow } from "./envelopes.logic";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";

/** "under_review" → "Under review". */
const statusText = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/_/g, " ");

const STATUS_TONE: Record<EnvelopeRecordView["envelope"]["status"], Tone> = { requested: "attention", approved: "proof", closed: "neutral" };
const REQUEST_TONE: Record<EnvelopeRequestRow["status"], Tone> = { draft: "neutral", pending: "attention", approved: "proof", rejected: "critical" };
const promotionLink = (id: string) => recordHref("finance", "promotion", id) ?? pagePath("finance", "funds");

function PromotionsList({ promotions }: { promotions: EnvelopePromotionRow[] }) {
  if (promotions.length === 0) return <EmptyState title="No promotions on this envelope" body="Promotions built against it appear here once they exist." />;
  return (
    <ul className="divide-y divide-border rounded-panel border border-border">
      {promotions.map((p) => (
        <li key={p.id}>
          <Link to={promotionLink(p.id)} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5 hover:bg-surface">
            <span className="min-w-0">
              <span className="block truncate font-medium">{p.name}</span>
              <span className="block truncate text-xs text-muted">
                <span className="font-mono">{p.id}</span> · {p.partnerName} · {p.status}
                {p.committing ? "" : " · not committed yet"}
              </span>
            </span>
            <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(p.spend)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RequestsList({ requests }: { requests: EnvelopeRequestRow[] }) {
  if (requests.length === 0) return <EmptyState title="No requests on record" body="A new envelope or top-up request appears here once the brand owner submits one." />;
  return (
    <ul className="divide-y divide-border rounded-panel border border-border">
      {requests.map((r) => (
        <li key={r.id} className="space-y-1 px-3 py-2.5 text-sm">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="min-w-0 truncate font-medium">{r.kind === "new" ? "New envelope" : "Top-up"} · {r.name}</span>
            <span className="shrink-0 font-medium tabular-nums">{formatAed(r.amount)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <StatusChip tone={REQUEST_TONE[r.status]}>{statusText(r.status)}</StatusChip>
            {r.submittedAt !== null && <span>Submitted {formatDate(r.submittedAt)}</span>}
            {r.decidedAt !== null && <span>· Decided {formatDate(r.decidedAt)}</span>}
          </span>
          {r.note !== null && <p className="text-muted">{r.note}</p>}
        </li>
      ))}
    </ul>
  );
}

function Body({ v }: { v: EnvelopeRecordView }) {
  const e = v.envelope;
  const r = v.row;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={r.shortName}
        meta={`${r.principalName} · ${r.periodText} · ${formatAed(r.cap)} amount`}
        chips={
          <>
            <StatusChip tone={STATUS_TONE[e.status]}>{statusText(e.status)}</StatusChip>
            <RulesChip label="Envelope engine" />
          </>
        }
      />
      <StatStrip
        label="Envelope position"
        stats={[
          { label: "Amount", value: formatAed(r.cap, { compact: true }) },
          { label: "Committed", value: formatAed(r.committed, { compact: true }) },
          { label: "Spent", value: formatAed(r.spent, { compact: true }), note: "Settled, paid out" },
          { label: "Available", value: formatAed(r.available, { compact: true }) },
          { label: "Utilisation", value: r.utilisationPct }
        ]}
      />
      <Panel title="Utilisation" actions={<RulesChip label="Envelope engine" />}>
        <div className="space-y-2">
          <ul aria-label="Envelope bar key" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {ENVELOPE_LEGEND.map(([k, label]) => (
              <li key={k}>{label}</li>
            ))}
          </ul>
          <EnvelopeMeter cap={r.cap} settled={r.spent} claimed={r.position.claimed} committed={r.committed} label={r.shortName} className="h-3" />
          <p className="text-xs text-muted">
            {formatPct(r.position.utilisation)} committed of {formatAed(r.cap)}. {formatAed(r.available)} still available.
          </p>
        </div>
      </Panel>
      <Panel title="Promotions on this envelope">
        <PromotionsList promotions={v.promotions} />
      </Panel>
      <Panel title="Envelope requests">
        <RequestsList requests={v.requests} />
      </Panel>
    </div>
  );
}

/** Commercial Finance · the envelope record opened from Envelopes: its position, its promotions and its requests. */
export default function EnvelopeRecord({ id }: { id: string }) {
  const slice = useWorldSlice(ENVELOPES_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : envelopeRecordView(slice.data, id)), [slice.data, id]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This envelope" skeleton={<PageSkeleton />}>
      {(v) =>
        v === null ? (
          <div className="p-6">
            <EmptyState
              icon={<Landmark />}
              title="Envelope not found"
              body={`No envelope with the id ${id} is on record.`}
              action={
                <Link to={pagePath("finance", "envelopes")} className="text-primary underline">
                  Back to Envelopes
                </Link>
              }
            />
          </div>
        ) : (
          <Body v={v} />
        )
      }
    </Loaded>
  );
}
