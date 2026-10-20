// Shared pieces of the agreement screens: the stage chip, the terms with their slab bands drawn to scale, the approvals
// of record as a vertical timeline, and the accruals by period × term. Money via formatAed; Rules output stays neutral.
import { Check, Circle, CircleDashed, CircleSlash, Undo2 } from "lucide-react";
import type { Agreement, AgreementStageCode } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { L, REB_TONE, STAGE_TONE, termSummary, type ApprovalStep, type PeriodRow, type TermGroup } from "./agreements.logic";

export function StageChip({ code }: { code: AgreementStageCode }) {
  return <StatusChip tone={STAGE_TONE[code]}>{L.stage[code]}</StatusChip>;
}

/** Slab bands drawn on one scale: each band's share of the range up to the highest From, the open top band as a tail. */
function BandBar({ g }: { g: TermGroup }) {
  const top = Math.max(...g.bands.map((b) => b.to ?? b.from), 1);
  const span = top * 1.25;
  return (
    <div className="space-y-1">
      <div className="flex h-6 overflow-hidden rounded-control border border-border" role="img" aria-label={`Bands: ${termSummary(g)}`}>
        {g.bands.map((b, i) => {
          const width = (((b.to ?? span) - b.from) / span) * 100;
          return (
            <div key={b.id} style={{ width: `${width}%` }} className={cn("flex min-w-0 items-center justify-center border-e border-border text-xs font-medium tabular-nums last:border-e-0", i % 2 === 0 ? "bg-primary-soft text-primary" : "bg-surface text-ink")}>
              {b.ratePct}%
            </div>
          );
        })}
      </div>
      <ol className="grid gap-x-3 text-xs text-muted tabular-nums sm:grid-cols-3">
        {g.bands.map((b, i) => (
          <li key={b.id}>
            Band {i + 1}: {formatAed(b.from, { compact: true })} ≤ sales {b.to === null ? "(no upper limit)" : `< ${formatAed(b.to, { compact: true })}`}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function TermsList({ groups, label = "Terms" }: { groups: readonly TermGroup[]; label?: string }) {
  return (
    <ul aria-label={label} className="divide-y divide-border rounded-panel border border-border">
      {groups.map((g) => (
        <li key={g.key} aria-label={`Term ${g.title}`} className="space-y-2 px-3 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{g.title}</span>
            <StatusChip>{g.calc}</StatusChip>
            <StatusChip tone={g.funded.startsWith("Principal") ? "primary" : "neutral"}>{g.funded}</StatusChip>
            <span className="ms-auto text-xs text-muted">
              {g.element} · {g.family} · {g.frequency}
            </span>
          </div>
          {g.bands.length > 0 ? <BandBar g={g} /> : <p className="tabular-nums">{termSummary(g)}</p>}
          {(g.nextAccrual !== null || g.remarks !== null) && (
            <p className="text-xs text-muted">
              {g.nextAccrual !== null ? `Next accrual ${formatDate(g.nextAccrual)}` : ""}
              {g.nextAccrual !== null && g.remarks !== null ? " · " : ""}
              {g.remarks ?? ""}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

const STEP_ICON: Record<ApprovalStep["state"], typeof Check> = { done: Check, current: Circle, waiting: CircleDashed, skipped: CircleSlash, disputed: Undo2 };
const STEP_TONE: Record<ApprovalStep["state"], string> = {
  done: "border-proof/30 bg-proof-soft text-proof", current: "border-attention/40 bg-attention-soft text-attention-ink", waiting: "border-border bg-surface text-muted", skipped: "border-border bg-surface text-muted",
  disputed: "border-critical/30 bg-critical-soft text-critical-ink"
};
const STEP_WORD: Record<ApprovalStep["state"], string> = { done: "Done", current: "Now", waiting: "Waiting", skipped: "Skipped", disputed: "Returned" };

export function ApprovalTimeline({ steps }: { steps: readonly ApprovalStep[] }) {
  return (
    <ol aria-label="Approvals of record" className="space-y-0">
      {steps.map((s, i) => {
        const Icon = STEP_ICON[s.state];
        return (
          <li key={s.key} aria-label={`${s.label}: ${STEP_WORD[s.state]}`} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className="absolute start-3 top-7 h-[calc(100%-1.5rem)] w-px bg-border" />}
            <span className={cn("relative z-[1] mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border", STEP_TONE[s.state])}>
              <Icon className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{s.label}</span>
                <span className="text-xs text-muted">{STEP_WORD[s.state]}</span>
                {s.at !== null && <span className="ms-auto text-xs text-muted tabular-nums">{formatDateTime(s.at)}</span>}
              </div>
              <p className="text-muted">{s.who}</p>
              {s.note !== null && s.note !== "" && <p className="text-xs">{s.note}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Accruals by period × term: each cell the row's gross, a zero row shown as a kept zero. */
export function PeriodTable({ a, rows }: { a: Agreement; rows: readonly PeriodRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted">Nothing accrued yet: the Rebate Accruer accrues each period once it has ended.</p>;
  const terms = [...a.terms].sort((x, y) => x.order - y.order);
  return (
    <div data-scroll-x className="overflow-x-auto">
      <table aria-label="Accruals by period" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted">
            <th scope="col" className="h-9 px-2 text-start font-medium">Period</th>
            {terms.map((t) => (
              <th key={t.id} scope="col" className="h-9 px-2 text-end font-medium">
                <span className="block">{t.title}</span>
                {t.calcType === "slab" && <span className="block font-normal">{t.ratePct}% · from {formatAed(t.slabFrom ?? 0, { compact: true })}</span>}
              </th>
            ))}
            <th scope="col" className="h-9 px-2 text-end font-medium">Gross</th>
            <th scope="col" className="h-9 px-2 text-end font-medium">Settlement</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.periodKey} className="border-b border-border last:border-0">
              <th scope="row" className="h-9 px-2 text-start font-medium">{r.label}</th>
              {terms.map((t) => {
                const c = r.cells.find((x) => x.termId === t.id);
                return (
                  <td key={t.id} title={c?.note} className={cn("px-2 text-end tabular-nums", c !== undefined && !c.inBand && "text-muted")}>
                    {c === undefined ? "–" : c.inBand ? formatAed(c.amount, { fils: true }) : "0 · kept"}
                  </td>
                );
              })}
              <td className="px-2 text-end font-medium tabular-nums">{formatAed(r.gross, { fils: true })}</td>
              <td className="px-2 text-end">{r.settlement === null ? <span className="text-muted">None</span> : <StatusChip tone={REB_TONE[r.settlement.stageCode]}>{r.settlement.id} · {L.rebateStage[r.settlement.stageCode]}</StatusChip>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
