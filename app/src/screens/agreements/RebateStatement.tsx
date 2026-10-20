// The principal's rebate statement (rebase Phase 5; design §8.2 act 4, "the agreement's rebate statement is added"):
// per agreement, what each period accrued, the principal's share of the base, and where its settlement stands, with the
// simulated ERP document once posted. Read-only; the principal sees its own agreements only.
import { useMemo } from "react";
import { FileText } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { useSession } from "@/app/session";
import { formatAed } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { SIMULATED_ERP } from "../shared/postingDocs.logic";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { StageChip, TermsList } from "./AgreementParts";
import { AGREEMENT_KEYS, L, periodText, principalName, REB_TONE, statementView } from "./agreements.logic";

export default function RebateStatement() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(AGREEMENT_KEYS);
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const principalId = scopeFor(role, slice.data.people).principalId ?? null;
    return { v: statementView(slice.data, principalId), name: principalId === null ? "" : principalName(slice.data, principalId) };
  }, [slice.data, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Rebate statement" skeleton={<PageSkeleton />}>
      {({ v, name }) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Rebate statement"
            meta={`${name}: what your agreements accrued each period, your share of the base, and where each settlement stands.`}
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <StatusChip>{SIMULATED_ERP}</StatusChip>
              </>
            }
          />
          <StatStrip
            label="Rebate statement"
            stats={[
              { label: "Agreements", value: v.agreements.length, note: v.agreements.filter((a) => a.a.stageCode === "AGR.ACTIVE").length + " active" },
              { label: "Accrued", value: formatAed(v.totals.gross, { compact: true }), note: "incl. VAT, all periods" },
              { label: "Your share", value: formatAed(v.totals.share, { compact: true }), note: "of the base, before margin" },
              { label: "Settled", value: formatAed(v.totals.settled, { compact: true }), note: "posted and completed" },
              { label: "In progress", value: formatAed(v.totals.pending, { compact: true }), note: "review, posting or ERP" }
            ]}
          />
          {v.agreements.length === 0 ? (
            <EmptyState icon={<FileText />} title="No agreement yet" body="An agreement shows here once the distributor submits it." />
          ) : (
            v.agreements.map((g) => (
              <Panel key={g.a.id} title={g.a.title} actions={<StageChip code={g.a.stageCode} />} bodyClassName="space-y-4 p-4">
                <p className="text-sm text-muted">
                  <span className="font-mono">{g.a.id}</span> · {g.customer} · {periodText(g.a)} · {L.rebateBase[g.a.rebateBase]} · {L.vatBasis[g.a.vatBasis]}
                </p>
                <div className="grid items-start gap-4 lg:grid-cols-5">
                  <div className="min-w-0 lg:col-span-3">
                    {g.periods.length === 0 ? (
                      <p className="text-sm text-muted">Nothing accrued yet{g.a.stageCode === "AGR.PRINCIPAL" ? ": it waits for your approval." : "."}</p>
                    ) : (
                      <DataTable
                        caption={`Rebate statement for ${g.a.id}`}
                        rows={g.periods}
                        rowKey={(p) => p.periodKey}
                        columns={[
                          { key: "p", header: "Period", cell: (p) => <span className="font-medium">{p.label}</span> },
                          { key: "g", header: "Accrued", align: "end", cell: (p) => <span className="tabular-nums">{formatAed(p.gross, { fils: true })}</span> },
                          { key: "s", header: "Your share", align: "end", cell: (p) => <span className="tabular-nums">{formatAed(p.principalShare, { fils: true })}</span> },
                          {
                            key: "st", header: "Settlement", align: "end",
                            cell: (p) =>
                              p.settlement === null ? <span className="text-muted">None</span> : (
                                <span className="block py-1">
                                  <StatusChip tone={REB_TONE[p.settlement.stageCode]}>{L.rebateStage[p.settlement.stageCode]}</StatusChip>
                                  {p.settlement.erpDocNumbers !== null && <span className="block font-mono text-xs text-muted">{p.settlement.erpDocNumbers.split(" · ")[1] ?? p.settlement.erpDocNumbers.split(" · ")[0]}</span>}
                                </span>
                              )
                          }
                        ]}
                      />
                    )}
                  </div>
                  <div className="min-w-0 lg:col-span-2">
                    <TermsList groups={g.groups} label={`Terms of ${g.a.id}`} />
                  </div>
                </div>
              </Panel>
            ))
          )}
        </div>
      )}
    </Loaded>
  );
}
