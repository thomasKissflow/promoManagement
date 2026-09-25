import { useMemo } from "react";
import { Link } from "react-router-dom";
import { FileSearch } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDate, formatDateTime, formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { BarList } from "@/ui/charts/BarList";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { AiCard } from "@/ui/signature/AiCard";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { LifecycleStrip } from "@/ui/signature/LifecycleStrip";
import { PACK_STATUS_LABEL } from "../packs/claimPack.logic";
import { EvidenceCard } from "../shared/EvidenceCard";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ProofMark } from "../shared/ProofMark";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { PROMOTION_KEYS, promotion360View, tabsFor, type Promotion360View, type TabKey } from "./promotion360.logic";

const TAB_LABEL: Record<TabKey, string> = { plan: "Plan", budget: "Budget", approvals: "Approvals", terms: "Terms", readiness: "Readiness", execution: "Execution", claims: "Claims", review: "Review", activity: "Activity" };
const DECISION = { approved: "Approved", approved_with_note: "Approved with note", sent_back: "Sent back", rejected: "Rejected" } as const;

function LivePack({ v }: { v: Promotion360View }) {
  const { role } = useSession();
  const pack = v.livePack;
  // A brand owner never sees a draft (Design decision 10).
  if (pack === null || (role === "principal" && pack.status === "draft")) return null;
  const href = recordHref(role, "claimPack", pack.id);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">Live claim pack</span>
      {href !== null ? (
        <Link to={href} className="font-mono text-xs text-primary hover:underline">
          {pack.id}
        </Link>
      ) : (
        <span className="font-mono text-xs">{pack.id}</span>
      )}
      <StatusChip>{PACK_STATUS_LABEL[pack.status]}</StatusChip>
    </p>
  );
}

function Ledger({ v }: { v: Promotion360View }) {
  const r = v.ledger.retailer;
  const p = v.ledger.principal;
  const row = (label: string, value: number) => (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 last:border-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium tabular-nums">{formatAed(value)}</dd>
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label={`Retailer side: ${v.partnerName}`} className="rounded-panel border border-border p-3">
          <h3 className="mb-1 text-sm font-semibold">Retailer side · {v.partnerName}</h3>
          <dl>
            {row("Deducted", r.deducted)}
            {row("In dispute", r.disputed)}
            {row("Recovered", r.recovered)}
            {row("Written off", r.writtenOff)}
            {row("Settled", r.settled)}
          </dl>
        </section>
        <section aria-label={`Brand owner side: ${v.principalName}`} className="rounded-panel border border-border p-3">
          <h3 className="mb-1 text-sm font-semibold">Brand owner side · {v.principalName}</h3>
          <dl>
            {row("Claimed", p.claimed)}
            {row("Confirmed", p.confirmed)}
            {row("Paid", p.paid)}
          </dl>
          <LivePack v={v} />
        </section>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <ProofMark verified={v.execution.verifiedStoreIds.length} total={v.execution.total} />
        <span className="text-muted">Both sides reconcile to the same store evidence.</span>
      </div>
      <Claims v={v} />
    </div>
  );
}

function Claims({ v }: { v: Promotion360View }) {
  const { role } = useSession();
  if (v.claims.length === 0) return <p className="text-sm text-muted">No claims against this promotion yet.</p>;
  return (
    <section aria-label="Claims on this promotion" className="space-y-2">
      <h3 className="text-sm font-semibold">Claims on this promotion</h3>
      <ul className="divide-y divide-border rounded-panel border border-border text-sm">
        {v.claims.map(({ claim: c, settled, disputed }) => {
          const href = recordHref(role, "claim", c.id);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              {href !== null ? (
                <Link to={href} className="font-mono text-xs text-primary hover:underline">
                  {c.id}
                </Link>
              ) : (
                <span className="font-mono text-xs">{c.id}</span>
              )}
              <span className="text-muted">received {formatDate(c.receivedAt)}</span>
              <span className="ms-auto whitespace-nowrap tabular-nums">
                {formatAed(c.documentTotal)} · {formatAed(settled)} settled{disputed > 0 ? ` · ${formatAed(disputed)} in dispute` : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Body({ v, people }: { v: Promotion360View; people: Parameters<typeof EvidenceCard>[0]["people"] }) {
  const { role } = useSession();
  const tabs = tabsFor(role);
  const p = v.promotion;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            {p.name} · <span className="font-mono text-base">{p.id}</span>
          </>
        }
        chips={<StatusChip tone={p.status === "approved" || p.status === "closed" ? "proof" : "attention"}>{p.status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</StatusChip>}
        meta={`${v.brandName} × ${v.partnerName} · ${formatDate(p.start)} to ${formatDate(p.end)} · owner ${v.ownerName}`}
      />
      <div className="rounded-panel border border-border p-4">
        <LifecycleStrip current={v.stage.current} flags={v.stage.flags} />
      </div>
      <StatStrip
        label="Promotion figures"
        stats={[
          { label: "Planned spend", value: formatAed(p.plannedSpend), note: p.requestedSpend !== null && p.requestedSpend !== p.plannedSpend ? `${formatAed(p.requestedSpend)} requested` : undefined },
          { label: "Mechanics", value: String(v.mix.length), note: v.mix.map((m) => m.name).join(", ") },
          { label: "Stores", value: String(p.storeIds.length) },
          { label: "Evidence", value: `${v.execution.verifiedStoreIds.length} of ${v.execution.total}`, note: "Stores verified" },
          { label: "Envelope with this plan", value: formatPct(v.budget.utilisationWithPreview), note: v.envelopeName }
        ]}
      />
      <Tabs defaultValue={tabs[0]}>
        <div data-scroll-x className="overflow-x-auto">
          <TabsList label="Promotion sections" className="min-w-max">
            {tabs.map((t) => (
              <TabsTrigger key={t} value={t}>
                {TAB_LABEL[t]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="claims">
          <Panel title="Two-sided ledger" actions={<RulesChip label="Computed from records" />}>
            <Ledger v={v} />
          </Panel>
        </TabsContent>
        <TabsContent value="plan">
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <Panel title="Spend by mechanic" className="xl:col-span-4">
              <BarList label="Planned spend by mechanic" data={v.mix.map((m) => ({ key: m.mechanicId, label: m.name, value: m.spend, display: formatAed(m.spend) }))} />
            </Panel>
            <Panel title="Plan lines" className="xl:col-span-8" bodyClassName="p-0">
              <DataTable
                caption="Plan lines"
                rows={v.lines}
                rowKey={(x) => x.line.id}
                columns={[
                  { key: "id", header: "Line", hideOnMobile: true, cell: (x) => <span className="font-mono text-xs">{x.line.id.replace(`${p.id}-`, "")}</span> },
                  { key: "mechanic", header: "Mechanic", cell: (x) => x.mechanicName },
                  { key: "item", header: "SKU or store", cell: (x) => x.item },
                  { key: "qty", header: "Quantity", align: "end", hideOnMobile: true, cell: (x) => x.line.plannedQty.toLocaleString("en-US") },
                  { key: "target", header: "Target", align: "end", hideOnMobile: true, cell: (x) => (x.line.targetQty === null ? <span className="text-muted">None</span> : x.line.targetQty.toLocaleString("en-US")) },
                  { key: "spend", header: "Spend", align: "end", cell: (x) => <span className="whitespace-nowrap">{formatAed(x.line.plannedSpend)}</span> }
                ]}
              />
            </Panel>
          </div>
        </TabsContent>
        <TabsContent value="budget">
          <Panel title={v.envelopeName} actions={<RulesChip label="Envelope engine" />}>
            <EnvelopeBar label="Committed, claimed and settled on the envelope" figures={{ cap: v.budget.cap, committed: v.budget.committed, claimed: v.budget.claimed, settled: v.budget.settled, preview: v.budget.preview }} />
          </Panel>
        </TabsContent>
        <TabsContent value="approvals">
          <Panel title="Approvals">
            {v.approvals.length === 0 ? (
              <p className="text-sm text-muted">Not submitted for approval yet.</p>
            ) : (
              <ol className="space-y-2 text-sm">
                {v.approvals.map((a, i) => (
                  <li key={i} className="rounded-panel border border-border p-3">
                    <span className="font-medium">{a.step === "funds" ? "Funds step" : "Authority step"}</span> · {DECISION[a.decision]} by {a.byName} · <span className="tabular-nums">{formatDateTime(a.at)}</span>
                    {a.note !== null && <p className="mt-1 text-muted">{a.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="terms">
          <Panel title="Trade terms">
            {v.terms === null ? (
              <p className="text-sm text-muted">Terms are generated once the promotion is approved.</p>
            ) : (
              <p className="text-sm">
                <span className="font-mono text-xs">{v.terms.id}</span> · {v.terms.status === "accepted" ? `Accepted ${v.terms.acceptedAt !== null ? formatDate(v.terms.acceptedAt) : ""}` : v.terms.status} · slots: {v.terms.slotsCommitted ?? "not committed yet"}
                {v.terms.erpOrderRef !== null && ` · order ${v.terms.erpOrderRef} recorded to the simulated ERP`}
              </p>
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="readiness">
          <Panel title="Stock readiness" bodyClassName="p-0">
            <DataTable
              caption="Stock readiness by store"
              rows={v.readiness}
              rowKey={(x) => x.record.id}
              empty={<p className="p-4 text-sm text-muted">Readiness is checked once the terms are accepted.</p>}
              columns={[
                { key: "store", header: "Store", cell: (x) => x.storeName },
                { key: "planned", header: "Planned", align: "end", cell: (x) => x.record.plannedQty.toLocaleString("en-US") },
                { key: "short", header: "Stock short", align: "end", cell: (x) => (x.position.stockShortfall > 0 ? <StatusChip tone="attention">{x.position.stockShortfall.toLocaleString("en-US")} cases</StatusChip> : "None") },
                { key: "receipt", header: "Receipt", align: "end", hideOnMobile: true, cell: (x) => (x.position.receiptVariance === null ? <span className="text-muted">Not received</span> : x.position.receiptVariance < 0 ? <StatusChip tone="attention">{Math.abs(x.position.receiptVariance)} short</StatusChip> : "In full") }
              ]}
            />
          </Panel>
        </TabsContent>
        <TabsContent value="execution">
          <Panel title="Execution" actions={<RulesChip label="Live status by rules" />}>
            <div className="space-y-3">
              <p className="font-medium">{v.execution.text}</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {v.photos.slice(0, 8).map((x) => (
                  <EvidenceCard key={x.evidence.id} evidence={x.evidence} storeName={x.storeName} people={people} />
                ))}
              </div>
            </div>
          </Panel>
        </TabsContent>
        <TabsContent value="review">
          <Panel title="Was the lift real?" actions={<RulesChip label="Uplift engine" />}>
            {v.review === null ? (
              <p className="text-sm text-muted">The review opens once the promotion has ended.</p>
            ) : (
              <div className="space-y-3 text-sm">
                <p>
                  <span className="font-medium tabular-nums">+{formatPct(v.review.upliftPct, 1)}</span> over a seasonal baseline of <span className="tabular-nums">{Math.round(v.review.baselineUnits).toLocaleString("en-US")}</span> cases; net of cannibalisation (<span className="tabular-nums">{Math.round(v.review.cannibalisedUnits).toLocaleString("en-US")}</span>) and the post-promotion dip (<span className="tabular-nums">{Math.round(v.review.dipUnits).toLocaleString("en-US")}</span>), <span className="font-medium tabular-nums">{Math.round(v.review.netIncrementalUnits).toLocaleString("en-US")}</span> incremental cases.
                </p>
                {v.verdict !== null && (
                  <AiCard title={`Review verdict · ${v.scorecard?.status === "final" ? "final" : "draft"}`} tag={v.verdict.tag} state={v.verdict.state} model={v.verdict.model} basis={v.verdict.basis} generatedAt={v.verdict.generatedAt}>
                    {v.verdict.text}
                  </AiCard>
                )}
              </div>
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="activity">
          <Panel title="Activity" bodyClassName="p-0">
            <ol aria-label="Activity log" className="divide-y divide-border">
              {v.activity.slice(0, 40).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                  <span className="text-xs text-muted tabular-nums">{formatDateTime(a.at)}</span>
                  {a.actor.kind === "agent" ? <AgentChip name={AGENTS[a.actor.agent].name} kind={AGENTS[a.actor.agent].tag === "Rules" ? "rules" : "ai+rules"} /> : <span className="font-medium">{people.find((x) => x.id === (a.actor as { personId: string }).personId)?.name ?? ""}</span>}
                  <span className="min-w-0 flex-1">{a.summary}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Promotion 360: the whole promotion on one record, both sides of its money and its proof. */
export default function Promotion360({ id }: { id: string }) {
  const slice = useWorldSlice(PROMOTION_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const v = promotion360View(slice.data, id, asOf);
    // The session scope: a brand owner sees only the promotions it funds, a retailer only its own.
    const scope = scopeFor(role, slice.data.people);
    const outside = v !== null && ((scope.principalId !== undefined && v.promotion.principalId !== scope.principalId) || (scope.partnerId !== undefined && v.promotion.partnerId !== scope.partnerId));
    return { v: outside ? null : v, people: slice.data.people };
  }, [slice.data, id, asOf, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This promotion" skeleton={<PageSkeleton />}>
      {({ v, people }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState icon={<FileSearch />} title={`Promotion ${id} was not found`} body="Check the reference, or open it from a claim or claim pack." action={<Link to={pagePath(role, role === "claims" ? "desk" : "promotions")} className="text-primary underline">Back</Link>} />
          </div>
        ) : (
          <Body v={v} people={people} />
        )
      }
    </Loaded>
  );
}
