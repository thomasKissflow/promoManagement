// Rebates (rebase Phase 5; design §2.9): what has accrued by agreement × period (zero rows kept), the settlements by
// stage, and the Rebate Accruer (Rules): it runs on the first catch-up of a month and on Run now, accruing every ended
// period once and opening one settlement per agreement × period at Finance review. The Claims Analyst reviews a
// settlement here (the split per accrual row is parked on entry to posting approval); Commercial Finance posts it in
// Posting approval (a person, never an agent, D29) and the simulated ERP completes it on the ERP monitor.
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Bot, ClipboardCheck } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath, recordPath, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { POSTING_LABELS } from "@/domain/types";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { DataTable } from "@/ui/DataTable";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { DocumentsList } from "../shared/PostingParts";
import { PARK_TONE, parkLabel, SIMULATED_ERP } from "../shared/postingDocs.logic";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { AGREEMENT_KEYS, L, REB_TONE, rebatesView, type RebatesView, type SettlementDetail } from "./agreements.logic";

function RunAccruer({ role, plan, onDone }: { role: RoleKey; plan: string; onDone: (s: string) => void }) {
  const run = useWrite((s, _: void) => s.agreements.runAccruer({ byPersonId: ROLE_PERSON[role], trigger: "run_now" }));
  const [result, setResult] = useState<string | null>(null);
  return (
    <section aria-label="Rebate Accruer" className="flex flex-wrap items-center gap-3 rounded-panel border border-border bg-surface px-4 py-3 text-sm">
      <AgentChip name="Rebate Accruer" kind="rules" />
      <span className="min-w-0 flex-1 basis-64">
        <span className="block">{result ?? plan}</span>
        <span className="block text-xs text-muted">Runs on the first catch-up of each month; fixed terms accrue annual ÷ 12 × months, sales terms the whole amount at the band the period's sales fall in.</span>
      </span>
      <Button
        icon={<Bot aria-hidden />}
        loading={run.pending}
        onClick={() => void run.run(undefined).then((r) => { const t = r.ran ? r.summary : `Nothing was due: ${r.summary}`; setResult(t); onDone(t); }).catch(() => undefined)}
      >
        Run the Accruer now
      </Button>
      <SavedNote saved={run.saved} error={run.error} />
    </section>
  );
}

function Review({ d, role }: { d: SettlementDetail; role: RoleKey }) {
  const [comments, setComments] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const write = useWrite((s, c: string) => s.agreements.reviewSettlement(d.s.id, { byPersonId: ROLE_PERSON[role], comments: c.trim() === "" ? null : c.trim() }));
  if (done !== null) return <p role="status" className="rounded-control border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">{done}</p>;
  if (d.s.stageCode !== "REB.FIN") return null;
  if (role !== "claims") return <p className="text-sm text-muted">The Claims Analyst reviews it at Finance review.</p>;
  return (
    <div className="space-y-2 text-sm">
      <label className="block space-y-1 text-xs text-muted">
        Finance comments (stay on the settlement)
        <input aria-label="Finance comments" value={comments} onChange={(e) => setComments(e.target.value)} className="h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<ClipboardCheck aria-hidden />} disabled={d.preview?.status !== "ready"} loading={write.pending} onClick={() => void write.run(comments).then((x) => setDone(`${x.id} is at ${L.rebateStage[x.stageCode]}: ${x.postingSets.at(-1)?.lines.length ?? 0} documents parked (${SIMULATED_ERP}).`)).catch(() => undefined)}>
          Send to posting approval
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

function Detail({ d, role }: { d: SettlementDetail; role: RoleKey }) {
  const set = d.sets.at(-1);
  return (
    <section aria-label={`Rebate settlement ${d.s.id}`} className="space-y-4">
      <Panel
        title={`${d.s.id} · ${d.label}`}
        actions={<StatusChip tone={REB_TONE[d.s.stageCode]}>{L.rebateStage[d.s.stageCode]}</StatusChip>}
      >
        <div className="space-y-3 text-sm">
          <p>
            {role === "finance" ? <Link to={recordPath("finance", "agreements", d.s.agreementId)} className="font-medium text-primary hover:underline">{d.title}</Link> : <span className="font-medium">{d.title}</span>}
            <span className="text-muted"> · {formatDate(d.s.periodStart)} – {formatDate(d.s.periodEnd)} · key <span className="font-mono">{d.s.settlementKey}</span></span>
          </p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
            <div><dt className="text-xs text-muted">Gross</dt><dd className="font-semibold tabular-nums">{formatAed(d.s.totalGross, { fils: true })}</dd></div>
            <div><dt className="text-xs text-muted">Base · VAT</dt><dd className="tabular-nums">{formatAed(d.s.totalBase, { fils: true })} · {formatAed(d.s.totalTax, { fils: true })}</dd></div>
            <div><dt className="text-xs text-muted">Principal share</dt><dd className="tabular-nums">{formatAed(d.s.principalShare, { fils: true })}</dd></div>
            <div><dt className="text-xs text-muted">Distributor share</dt><dd className="tabular-nums">{formatAed(d.s.distributorShare, { fils: true })}</dd></div>
          </dl>
          <div data-scroll-x className="overflow-x-auto">
            <table aria-label="Accrual rows" className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  <th scope="col" className="h-8 px-2 text-start font-medium">Term</th>
                  <th scope="col" className="h-8 px-2 text-end font-medium">Sales</th>
                  <th scope="col" className="h-8 px-2 text-end font-medium">Base</th>
                  <th scope="col" className="h-8 px-2 text-end font-medium">Gross</th>
                  <th scope="col" className="h-8 px-2 text-end font-medium">Funded</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.id} className="border-b border-border last:border-0" title={r.note}>
                    <th scope="row" className="px-2 py-1.5 text-start font-normal">
                      <span className="block font-medium">{r.termTitle}{r.ratePct !== null ? ` · ${r.ratePct}%` : ""}</span>
                      <span className="block text-xs text-muted">{r.note}</span>
                    </th>
                    <td className="px-2 text-end tabular-nums">{r.salesAmount === null ? "–" : formatAed(r.salesAmount, { compact: true })}</td>
                    <td className={`px-2 text-end tabular-nums ${r.amountBase === 0 ? "text-muted" : ""}`}>{r.amountBase === 0 ? "0 · kept" : formatAed(r.amountBase, { fils: true })}</td>
                    <td className="px-2 text-end tabular-nums">{formatAed(r.amountGross, { fils: true })}</td>
                    <td className="px-2 text-end text-xs">{L.fundedBy[r.fundedBy]} {r.cofundingPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Panel>
      <Panel title={set === undefined ? "Posting split (preview)" : `Posting set ${set.id}`} actions={set === undefined ? <RulesChip label="Split per accrual row" /> : <StatusChip tone={PARK_TONE[set.parkStatus]}>{parkLabel(set.parkStatus)}</StatusChip>}>
        <div className="space-y-3 text-sm">
          {d.preview !== null && set === undefined && d.preview.issues.length > 0 && <p className="text-critical-ink">{d.preview.issues[0]}</p>}
          <DocumentsList docs={d.docs} omitted={d.omitted} label="Rebate posting documents" />
          {d.preview !== null && <p className="text-xs text-muted">{d.preview.explanation[0]}</p>}
          {d.sets.length > 1 && <p className="text-xs text-muted">Earlier attempts: {d.sets.slice(0, -1).map((x) => `${x.id} ${POSTING_LABELS.parkStatus[x.parkStatus].toLowerCase()}${x.reversalReason !== null ? ` (${x.reversalReason})` : ""}`).join("; ")}</p>}
          {d.reviewedBy !== null && <p className="text-xs text-muted">Reviewed by {d.reviewedBy}{d.s.reviewedAt !== null ? `, ${formatDateTime(d.s.reviewedAt)}` : ""}{d.s.financeComments !== null ? `: ${d.s.financeComments}` : ""}{d.postedBy !== null ? ` · posted by ${d.postedBy}` : ""}</p>}
          <Review d={d} role={role} />
          {d.s.stageCode === "REB.POST_APPR" && <ButtonLink to={pagePath("finance", "posting")} icon={<ArrowRight aria-hidden />}>Decide in Posting approval</ButtonLink>}
          {d.s.stageCode === "REB.ERP" && <ButtonLink to={pagePath("finance", "erp")} icon={<ArrowRight aria-hidden />}>ERP monitor</ButtonLink>}
        </div>
      </Panel>
    </section>
  );
}

function Board({ v, role, onOpen }: { v: RebatesView; role: RoleKey; onOpen: (id: string) => void }) {
  return (
    <section aria-label="Settlements by stage" className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {v.stages.map((col) => (
        <div key={col.code} className="min-w-0 rounded-panel border border-border">
          <h3 className="flex items-center justify-between border-b border-border px-3 py-2 text-sm font-semibold">
            {col.label}
            <span className="text-xs font-normal text-muted tabular-nums">{col.cards.length} · {formatAed(col.cards.reduce((x, c) => x + c.s.totalGross, 0), { compact: true })}</span>
          </h3>
          <ul className="space-y-2 p-2">
            {col.cards.length === 0 && <li className="px-1 py-2 text-xs text-muted">None</li>}
            {col.cards.map((c) => (
              <li key={c.s.id}>
                <button type="button" aria-label={`Open ${c.s.id}`} onClick={() => onOpen(c.s.id)} className={`w-full rounded-control border border-border bg-bg px-2.5 py-2 text-start text-sm hover:border-primary/40 ${v.selected?.s.id === c.s.id ? "border-primary/50 bg-primary-soft" : ""}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-xs">{c.s.id}</span>
                    <span className="font-medium tabular-nums">{formatAed(c.s.totalGross)}</span>
                  </span>
                  <span className="block truncate text-xs text-muted">{c.title}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <StatusChip>{c.label}</StatusChip>
                    <span className="text-muted">{c.rows} rows{c.zero > 0 ? ` · ${c.zero} at 0` : ""}</span>
                    {c.setStatus !== null && <StatusChip tone={PARK_TONE[c.setStatus]}>{POSTING_LABELS.parkStatus[c.setStatus]}</StatusChip>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {role === "claims" && v.stages[0]?.cards.length === 0 && <p className="text-xs text-muted md:col-span-2 xl:col-span-4">Nothing waits at Finance review.</p>}
    </section>
  );
}

export default function Rebates({ id }: { id?: string }) {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const navigate = useNavigate();
  const [note, setNote] = useState<string | null>(null);
  const base = role === "claims" ? "claims" : "finance";
  const view = useMemo(() => (slice.data === undefined ? undefined : rebatesView(slice.data, asOf, id ?? undefined)), [slice.data, asOf, id]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Rebates" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Rebates: accruals and settlements"
            meta="Every ended period of an Active agreement is accrued once (the key carries the year); one settlement per agreement × period goes through finance review, posting approval by a person and the simulated ERP."
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <StatusChip>{SIMULATED_ERP}</StatusChip>
              </>
            }
            actions={role === "finance" ? <ButtonLink to={pagePath("finance", "agreements")}>Agreements</ButtonLink> : undefined}
          />
          <StatStrip
            label="Rebates"
            stats={[
              { label: "Accrued", value: formatAed(v.stats.accrued, { compact: true }), note: `${v.stats.rows} rows · ${v.stats.zeroRows} kept at 0` },
              { label: "Finance review", value: v.stats.byStage["REB.FIN"].n, note: formatAed(v.stats.byStage["REB.FIN"].value, { compact: true }) },
              { label: "Posting approval", value: v.stats.byStage["REB.POST_APPR"].n, note: formatAed(v.stats.byStage["REB.POST_APPR"].value, { compact: true }), to: pagePath("finance", "posting") },
              { label: "Completed", value: v.stats.byStage["REB.DONE"].n, note: formatAed(v.stats.byStage["REB.DONE"].value, { compact: true }) },
              { label: "Next accrual", value: v.stats.nextDue === null ? "None" : formatDate(v.stats.nextDue), note: v.stats.dueNow > 0 ? `${v.stats.dueNow} settlement${v.stats.dueNow === 1 ? "" : "s"} due now` : "nothing due now" }
            ]}
          />
          <RunAccruer role={role} plan={v.plan} onDone={setNote} />
          {note !== null && (
            <section aria-label="Accruer result" className="rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">{note}</section>
          )}
          <Board v={v} role={role} onOpen={(x) => navigate(recordPath(base, "rebates", x))} />
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-7">
              {v.selected !== null ? (
                <Detail d={v.selected} role={role} />
              ) : (
                <Panel title="Settlement">
                  <p className="text-sm text-muted">Open a settlement on the board to see its accrual rows and the posting split.</p>
                </Panel>
              )}
            </div>
            <div className="min-w-0 xl:col-span-5">
              <Panel title="Accruals by period" bodyClassName="p-0">
                <DataTable
                  caption="Accruals by agreement and period"
                  rows={v.periods}
                  rowKey={(p) => `${p.agreementId}:${p.periodKey}`}
                  columns={[
                    { key: "p", header: "Period", cell: (p) => <span className="block py-1"><span className="block font-medium">{p.label}</span><span className="block truncate text-xs text-muted">{p.agreementId}</span></span> },
                    { key: "r", header: "Rows", align: "end", hideOnMobile: true, cell: (p) => <span className="tabular-nums">{p.rows}{p.zero > 0 ? <span className="text-muted"> ({p.zero} at 0)</span> : null}</span> },
                    { key: "g", header: "Gross", align: "end", cell: (p) => <span className="whitespace-nowrap tabular-nums">{formatAed(p.gross)}</span> },
                    { key: "s", header: "Settlement", align: "end", cell: (p) => (p.settlement === null ? <span className="text-muted">None</span> : <StatusChip tone={REB_TONE[p.settlement.stageCode]}>{L.rebateStage[p.settlement.stageCode]}</StatusChip>) }
                  ]}
                />
              </Panel>
            </div>
          </div>
        </div>
      )}
    </Loaded>
  );
}
