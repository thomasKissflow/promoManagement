import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { MechanicReturns } from "../shared/MechanicReturns";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { OVERVIEW_KEYS, overviewView, type OverviewView } from "./overview.logic";
import { PhotoMosaic } from "./PhotoMosaic";

function Awaiting({ v }: { v: OverviewView }) {
  if (v.awaiting.length === 0) return <EmptyState icon={<CircleCheck />} title="Nothing to confirm" body="When Crescent Bay submits a claim pack, it waits here with its evidence." />;
  return (
    <ul className="divide-y divide-border rounded-panel border border-border">
      {v.awaiting.map((r) => (
        <li key={r.pack.id}>
          <Link to={recordHref("principal", "claimPack", r.pack.id) ?? pagePath("principal", "claim-packs")} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 hover:bg-surface">
            <span className="min-w-0">
              <span className="block font-medium">{r.promotionNames.join(", ")}</span>
              <span className="block font-mono text-xs text-muted">{r.pack.id}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-semibold tabular-nums">{formatAed(r.amount)}</span>
              <StatusChip tone="proof">{formatPct(r.evidenceCoverage)} evidenced</StatusChip>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The brand owner's landing (Daniel, Halden): what the support bought, and the packs awaiting confirmation (Act 4). */
export default function Overview() {
  const slice = useWorldSlice(OVERVIEW_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : overviewView(slice.data, asOf, scopeFor(role, slice.data.people).principalId ?? "")), [slice.data, asOf, role]);
  const state = { ...slice, data: view };
  const sk = <Skeleton className="h-40 w-full" />;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="What your support bought" meta={view === undefined ? "Loading" : `${view.principalName} · computed from Crescent Bay's records`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Support granted", value: formatAed(v.granted, { compact: true }), note: `${v.envelopes.length} envelopes` },
              { label: "Committed to promotions", value: formatAed(v.committed, { compact: true }) },
              { label: "Claimed from you", value: formatAed(v.claimedFromYou, { compact: true }), to: pagePath("principal", "claim-packs") },
              { label: "Paid", value: formatAed(v.paid, { compact: true }) },
              { label: "Spend with evidence", value: formatPct(v.evidenceShare, 1), note: `${formatAed(v.evidenceHeld, { compact: true })} held for missing proof` }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Your envelopes">
            <Loaded slice={state} label="Your envelopes" skeleton={sk}>
              {(v) => (
                <div className="space-y-5">
                  {v.envelopes.map((e) => (
                    <EnvelopeBar key={e.id} label={e.name} figures={e.figures} labels={{ settled: "Paid", claimed: "Claimed from you" }} />
                  ))}
                </div>
              )}
            </Loaded>
          </Panel>
          <Panel title="Return by mechanic">
            <Loaded slice={state} label="Return by mechanic" skeleton={sk}>
              {(v) => <MechanicReturns rows={v.returns} />}
            </Loaded>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="Claim packs awaiting your confirmation">
            <Loaded slice={state} label="Claim packs awaiting your confirmation" skeleton={sk}>
              {(v) => <Awaiting v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Proof from the shelf">
            <Loaded slice={state} label="Proof from the shelf" skeleton={sk}>
              {(v) =>
                v.mosaic.length === 0 ? (
                  <EmptyState title="No verified photos yet" body="Verified shelf photos from your promotions appear here." />
                ) : (
                  <div className="space-y-2">
                    <PhotoMosaic items={v.mosaic} />
                    <p className="text-xs text-muted">Every photo passed the display, SKU and price checks and was taken at the store inside the promotion window.</p>
                  </div>
                )
              }
            </Loaded>
          </Panel>
        </div>
      </div>
    </div>
  );
}
