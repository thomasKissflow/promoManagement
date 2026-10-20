// Commercial Finance · Agreements (rebase Phase 5; design §2.8, §5): every trade agreement with its stage, terms, what it
// has accrued and what waits; the record (header, terms with bands, annexure, approvals of record, accruals by period and
// settlements; Submit for the owner, Terminate while Active); "New agreement" opens the builder.
import { useId, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FilePlus2, FileSignature, Send, Square } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath, recordPath } from "@/app/roles";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { ApprovalTimeline, PeriodTable, StageChip, TermsList } from "./AgreementParts";
import AgreementBuilder from "./AgreementBuilder";
import { AGREEMENT_KEYS, agreementRows, agreementStats, agreementView, L, REB_TONE, type AgreementRow, type AgreementView } from "./agreements.logic";

const ME = ROLE_PERSON.finance;
const field = "h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm";

function List() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const navigate = useNavigate();
  const view = useMemo(() => (slice.data === undefined ? undefined : { rows: agreementRows(slice.data), stats: agreementStats(slice.data) }), [slice.data]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Agreements" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Trade agreements"
            meta="Annual principal × customer agreements: terms and slab bands, the annexure, two approval levels and the principal; the Rebate Accruer accrues them each month."
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <AgentChip name="Rebate Accruer" kind="rules" />
              </>
            }
            actions={
              <ButtonLink to={recordPath("finance", "agreements", "new")} variant="primary" icon={<FilePlus2 aria-hidden />}>
                New agreement
              </ButtonLink>
            }
          />
          <StatStrip
            label="Agreements"
            stats={[
              { label: "Active", value: v.stats.active, note: "accruing each month" },
              { label: "In approval", value: v.stats.inApproval, note: "levels 1–2 and the principal" },
              { label: "Accrued", value: formatAed(v.stats.accrued, { compact: true }), note: "all periods, incl. VAT", to: pagePath("finance", "rebates") },
              { label: "Settlements open", value: v.stats.open, note: formatAed(v.stats.openValue, { compact: true }), to: pagePath("finance", "rebates") },
              { label: "Posted", value: formatAed(v.stats.posted, { compact: true }), note: "Simulated ERP", to: pagePath("finance", "erp") }
            ]}
          />
          <Panel title={`Agreements · ${v.rows.length}`} bodyClassName="p-0">
            <DataTable<AgreementRow>
              caption="Trade agreements"
              rows={v.rows}
              rowKey={(r) => r.id}
              onRowClick={(r) => navigate(recordPath("finance", "agreements", r.id))}
              rowLabel={(r) => `Open ${r.id}`}
              empty={<EmptyState icon={<FileSignature />} title="No agreement yet" body="Draft one with New agreement." />}
              columns={[
                {
                  key: "a", header: "Agreement",
                  cell: (r) => (
                    <span className="block min-w-0 py-1.5">
                      <span className="block font-medium">{r.title}</span>
                      <span className="block text-xs text-muted">
                        <span className="font-mono">{r.id}</span> · {r.principal} × {r.customer} · {r.unit}
                      </span>
                    </span>
                  )
                },
                { key: "p", header: "Runs", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap text-sm">{r.period}</span> },
                { key: "t", header: "Terms", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{r.terms}</span> },
                { key: "acc", header: "Accrued", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.accrued)}</span> },
                {
                  key: "s", header: "Stage", align: "end",
                  cell: (r) => (
                    <span className="block py-1">
                      <StatusChip tone={r.tone}>{r.stage}</StatusChip>
                      {r.waitingOn !== null && <span className="block text-xs text-muted">{r.waitingOn}</span>}
                      {r.nextAccrual !== null && <span className="block text-xs text-muted">next accrual {formatDate(r.nextAccrual)}</span>}
                    </span>
                  )
                }
              ]}
            />
          </Panel>
        </div>
      )}
    </Loaded>
  );
}

function Actions({ v }: { v: AgreementView }) {
  const dateId = useId();
  const reasonId = useId();
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const submit = useWrite((s, _: void) => s.agreements.submit(v.a.id, { byPersonId: ME }));
  const terminate = useWrite((s, x: { date: string; reason: string }) => s.agreements.terminate(v.a.id, { byPersonId: ME, date: `${x.date}T00:00:00+04:00`, reason: x.reason }));
  if (!v.canSubmit && !v.canTerminate) return null;
  return (
    <Panel title="Your action">
      {done !== null ? (
        <p role="status" className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">{done}</p>
      ) : v.canSubmit ? (
        <div className="space-y-3 text-sm">
          <p className="text-muted">{v.a.stageCode === "AGR.PRINCIPAL_RET" ? "The principal returned it. Resubmitting runs routing again and the full chain re-runs from level 1." : "Submitting runs routing: levels 1 and 2 from the stage map positions and the directory, then the principal when it has workspace access."}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Send aria-hidden />} loading={submit.pending} onClick={() => void submit.run(undefined).then((a) => setDone(`${a.title} is at ${L.stage[a.stageCode]}.`)).catch(() => undefined)}>
              {v.a.stageCode === "AGR.PRINCIPAL_RET" ? "Resubmit" : "Submit for approval"}
            </Button>
            <SavedNote saved={submit.saved} error={submit.error} />
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-muted">Terminate ends the agreement early: the period holding the date still accrues, then the agreement expires.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label htmlFor={dateId} className="block text-xs text-muted">
              Terminate date
              <input id={dateId} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
            </label>
            <label htmlFor={reasonId} className="block text-xs text-muted">
              Reason
              <input id={reasonId} value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" icon={<Square aria-hidden />} disabled={date === "" || reason.trim() === ""} loading={terminate.pending} onClick={() => void terminate.run({ date, reason: reason.trim() }).then((a) => setDone(`${a.title} terminated from ${formatDate(a.terminateDate ?? a.end)}.`)).catch(() => undefined)}>
              Terminate
            </Button>
            <SavedNote saved={terminate.saved} error={terminate.error} />
          </div>
        </div>
      )}
    </Panel>
  );
}

function Record({ id }: { id: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : agreementView(slice.data, id, ME)), [slice.data, id]);
  if (slice.data !== undefined && view === null) return <EmptyState title={`No agreement ${id}`} body="It may have been read before it was created. Go back to Agreements." action={<ButtonLink to={pagePath("finance", "agreements")}>Agreements</ButtonLink>} />;
  return (
    <Loaded slice={{ ...slice, data: view ?? undefined }} label="Agreement" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title={v.a.title}
            meta={
              <>
                <span className="font-mono">{v.a.id}</span> · {v.principal} × {v.customer} · {v.unit} · {v.entity}
              </>
            }
            chips={
              <>
                <StageChip code={v.a.stageCode} />
                <StatusChip>{dataSource}</StatusChip>
              </>
            }
            actions={<ButtonLink to={pagePath("finance", "agreements")}>All agreements</ButtonLink>}
          />
          <StatStrip
            label="Agreement figures"
            stats={[
              { label: "Terms", value: v.a.terms.length, note: `${v.groups.length} term group${v.groups.length === 1 ? "" : "s"}` },
              { label: "Accrued", value: formatAed(v.periods.reduce((x, p) => x + p.gross, 0), { compact: true }), note: `${v.periods.length} period${v.periods.length === 1 ? "" : "s"}` },
              { label: "Principal share", value: formatAed(v.periods.reduce((x, p) => x + p.principalShare, 0), { compact: true }), note: "of the base, before margin" },
              { label: "Settlements", value: v.settlements.length, note: `${v.settlements.filter((s) => s.stageCode === "REB.DONE").length} completed` },
              { label: "Waiting on", value: ["AGR.ACTIVE", "AGR.EXPIRED", "AGR.CLOSED"].includes(v.a.stageCode) ? "Nobody" : v.holders, note: L.stage[v.a.stageCode] }
            ]}
          />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 space-y-6 xl:col-span-8">
              <Tabs defaultValue="terms">
                <TabsList label="Agreement">
                  <TabsTrigger value="terms">Terms</TabsTrigger>
                  <TabsTrigger value="annexure">Annexure · {v.annexure.length}</TabsTrigger>
                  <TabsTrigger value="rebates">Accruals and settlements</TabsTrigger>
                </TabsList>
                <TabsContent value="terms">
                  <TermsList groups={v.groups} />
                </TabsContent>
                <TabsContent value="annexure">
                  {v.annexure.length === 0 ? (
                    <p className="text-sm text-muted">No annexure row: execution detail is optional per element.</p>
                  ) : (
                    <ul aria-label="Annexure" className="grid gap-3 md:grid-cols-2">
                      {v.annexure.map((x) => (
                        <li key={x.id} className="space-y-2 rounded-panel border border-border p-3 text-sm">
                          <p className="font-medium">{x.title}</p>
                          <p className="text-xs text-muted">{x.element}{x.term !== null ? ` · term ${x.term}` : ""}</p>
                          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                            {x.rows.map((r) => (
                              <div key={r.label} className="contents">
                                <dt className="text-muted">{r.label}</dt>
                                <dd>{r.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </li>
                      ))}
                    </ul>
                  )}
                </TabsContent>
                <TabsContent value="rebates" className="space-y-4">
                  <PeriodTable a={v.a} rows={v.periods} />
                  {v.settlements.length > 0 && (
                    <ul aria-label="Rebate settlements" className="divide-y divide-border rounded-panel border border-border">
                      {v.settlements.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                          <Link to={recordPath("finance", "rebates", s.id)} className="font-mono text-xs text-primary hover:underline">{s.id}</Link>
                          <span>{s.periodKey}</span>
                          <StatusChip tone={REB_TONE[s.stageCode]}>{L.rebateStage[s.stageCode]}</StatusChip>
                          {s.erpDocNumbers !== null && <span className="font-mono text-xs text-muted">{s.erpDocNumbers.split(" · ")[0]}</span>}
                          <span className="ms-auto font-medium tabular-nums">{formatAed(s.totalGross, { fils: true })}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </TabsContent>
              </Tabs>
            </div>
            <div className="min-w-0 space-y-6 xl:col-span-4">
              <Actions v={v} />
              <Panel title="Approvals of record" actions={<RulesChip label="Routing of record" />}>
                <ApprovalTimeline steps={v.steps} />
                {v.routing.length > 0 && (
                  <details className="mt-3 text-xs text-muted">
                    <summary className="cursor-pointer">Why these approvers</summary>
                    <ul className="mt-1 list-disc space-y-0.5 ps-4">
                      {v.routing.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </Panel>
              <Panel title="Header">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                  {v.facts.map((f) => (
                    <div key={f.label} className="contents">
                      <dt className="text-muted">{f.label}</dt>
                      <dd className="min-w-0 [overflow-wrap:anywhere]">{f.value}</dd>
                    </div>
                  ))}
                  <dt className="text-muted">Sales units</dt>
                  <dd>{v.units}</dd>
                </dl>
              </Panel>
            </div>
          </div>
        </div>
      )}
    </Loaded>
  );
}

/** finance/agreements: the list; finance/agreements/:id: the record, or the builder at "new". */
export default function Agreements({ id }: { id?: string }) {
  const asOf = useAsOf();
  if (id === "new") return <AgreementBuilder asOf={asOf} />;
  return id === undefined ? <List /> : <Record id={id} />;
}
