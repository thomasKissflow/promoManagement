// Pieces the funds step, Funds control and the authority step share: the envelope impact, the funds risk score with its
// parts, the Budget Guardian's live proposal beside its stored run, the rules verdict and the approval trail.
import { Link } from "react-router-dom";
import { Check, CircleAlert, CircleCheck, CircleDot, TriangleAlert } from "lucide-react";
import type { Actor, RoleKey } from "@/domain/types";
import { formatAed, formatDateTime, formatPct, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useNow } from "@/services/clock-context";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { RulesChip } from "@/ui/signature/Chips";
import type { EnvelopeImpact, GuardianView, RiskView, TrailEntry } from "./approval.logic";
import { recordHref } from "./links";
import { GuardianNote } from "./LiveNotes";
import type { RulesVerdictResult } from "@/domain/engines";

export const BAND_TONE: Record<RiskView["band"], Tone> = { low: "proof", medium: "attention", high: "critical" };
export const ENVELOPE_TONE = { normal: "neutral", attention: "attention", critical: "critical" } as const satisfies Record<EnvelopeImpact["tone"], Tone>;

/** A promotion id that opens the role's Promotion 360 when it has one, plain text otherwise. */
export function PromotionRef({ role, id, className }: { role: RoleKey; id: string; className?: string }) {
  const href = recordHref(role, "promotion", id);
  return href === null ? (
    <span className={cn("font-mono text-xs", className)}>{id}</span>
  ) : (
    <Link to={href} className={cn("font-mono text-xs text-primary hover:underline", className)}>
      {id}
    </Link>
  );
}

/** Bold the percentage inside a code-written sentence, e.g. the **18%** in the funds risk line. */
export function Emphasised({ text }: { text: string }) {
  const parts = text.split(/(\d+(?:\.\d+)?%)/);
  return (
    <>
      {parts.map((p, i) =>
        /^\d+(?:\.\d+)?%$/.test(p) ? (
          <strong key={i} className="font-semibold tabular-nums">
            {p}
          </strong>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

export function EnvelopeImpactBlock({ e, planAmount }: { e: EnvelopeImpact; planAmount: number }) {
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-md font-semibold tabular-nums">
          {formatAed(e.before)} → {formatAed(e.after)}
        </span>
        <span className="text-sm text-muted tabular-nums">committed of {formatAed(e.cap)}</span>
      </p>
      <EnvelopeBar label={`${e.shortName} with this plan`} figures={{ cap: e.cap, settled: e.position.settled, claimed: e.position.claimed, committed: e.before, preview: planAmount }} />
      <p className="text-sm text-muted">
        {e.committedByPlan ? `Submitted, so its ${formatAed(planAmount)} already counts as committed.` : `Not submitted yet: its ${formatAed(planAmount)} is shown in preview.`} {formatAed(e.availableAfter)} stays available.
      </p>
    </div>
  );
}

/** Where the score sits on 0–100, with the band floors (low below 34, medium from 34, high from 67). */
function RiskMeter({ score }: { score: number }) {
  return (
    <div aria-hidden className="space-y-1">
      <div className="relative flex h-2 overflow-hidden rounded-full">
        <span className="h-full bg-proof/35" style={{ width: "34%" }} />
        <span className="h-full bg-attention/45" style={{ width: "33%" }} />
        <span className="h-full bg-critical/35" style={{ width: "33%" }} />
        <span className="absolute inset-y-[-3px] w-1 rounded-full bg-ink" style={{ insetInlineStart: `calc(${score}% - 2px)` }} />
      </div>
      <div className="flex justify-between text-xs text-muted">
        <span>Low</span>
        <span>Medium from 34</span>
        <span>High from 67</span>
      </div>
    </div>
  );
}

export function FundsRiskBlock({ risk, role, banner }: { risk: RiskView; role: RoleKey; banner: string }) {
  const growth = risk.history.approved > 0 ? risk.history.requested / risk.history.approved - 1 : 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="flex items-baseline gap-1" aria-label={`Funds risk ${risk.score} out of 100, ${risk.bandLabel.toLowerCase()}`}>
          <span className="text-2xl font-semibold tabular-nums">{risk.score}</span>
          <span className="text-sm text-muted">/100</span>
        </p>
        <StatusChip tone={BAND_TONE[risk.band]}>{risk.bandLabel}</StatusChip>
      </div>
      <RiskMeter score={risk.score} />
      {risk.sentence !== null && (
        <p className="rounded-panel border border-border bg-surface px-3 py-2 text-sm">
          <Emphasised text={`${risk.sentence}.`} />
        </p>
      )}
      <ul aria-label="What makes up the score" className="space-y-2.5">
        {risk.parts.map((p) => (
          <li key={p.key} className="text-sm">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="font-medium">{p.label}</span> <span className="text-muted">· {p.fact}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                {p.points.toFixed(1)} <span className="text-muted">of {p.max} pts</span>
              </span>
            </span>
            <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-surface">
              <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(p.points / p.max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <details className="group rounded-panel border border-border">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
          Where the {formatPct(growth)} comes from · {risk.history.promotions.length} decided {banner} promotions
        </summary>
        <div data-scroll-x className="overflow-x-auto border-t border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">{banner} promotions: requested against approved</caption>
            <thead>
              <tr className="border-b border-border text-xs text-muted">
                <th scope="col" className="px-3 py-1.5 text-start font-medium">
                  Promotion
                </th>
                <th scope="col" className="px-3 py-1.5 text-end font-medium">
                  Requested
                </th>
                <th scope="col" className="px-3 py-1.5 text-end font-medium">
                  Approved
                </th>
              </tr>
            </thead>
            <tbody>
              {risk.history.promotions.map((h) => (
                <tr key={h.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-1.5">
                    <span className="block truncate">{h.name}</span>
                    <PromotionRef role={role} id={h.id} />
                  </td>
                  <td className="px-3 py-1.5 text-end tabular-nums">{formatAed(h.requested)}</td>
                  <td className="px-3 py-1.5 text-end tabular-nums">{formatAed(h.approved)}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className="px-3 py-1.5">Together</td>
                <td className="px-3 py-1.5 text-end tabular-nums">{formatAed(risk.history.requested)}</td>
                <td className="px-3 py-1.5 text-end tabular-nums">{formatAed(risk.history.approved)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
      <p className="text-xs text-muted">
        Weights: request inflation 40%, envelope headroom 40%, dispute rate 20% ({formatAed(risk.dispute.disputed)} disputed of {formatAed(risk.dispute.claimed)} claimed).
      </p>
    </div>
  );
}

export function VerdictBlock({ verdict }: { verdict: RulesVerdictResult }) {
  const tone: Tone = verdict.verdict === "hold" ? "critical" : verdict.verdict === "approve_with_note" ? "attention" : "proof";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted">Rules verdict</span>
        <StatusChip tone={tone} className="h-6 px-2 text-sm">
          {verdict.label}
        </StatusChip>
      </div>
      <ul aria-label="Why the rules say so" className="space-y-1.5 text-sm">
        {verdict.holds.map((h) => (
          <li key={h} className="flex gap-2">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-critical-ink" aria-hidden />
            <span className="min-w-0">
              <Emphasised text={h} />
            </span>
          </li>
        ))}
        {verdict.notes.map((n) => (
          <li key={n} className="flex gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-attention-ink" aria-hidden />
            <span className="min-w-0">
              <Emphasised text={n} />
            </span>
          </li>
        ))}
        {verdict.holds.length === 0 && verdict.notes.length === 0 && (
          <li className="flex gap-2">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-proof" aria-hidden />
            Within the envelope, low funds risk and nothing the bounce check flags.
          </li>
        )}
      </ul>
    </div>
  );
}

/** The Guardian's live check (Rules) beside its stored run ("at the time of the run"), and its live explanation (G6). */
export function GuardianCompare({ g, role, planName, promotionId, by }: { g: GuardianView; role: RoleKey; planName: string; promotionId: string; by: Actor }) {
  const now = useNow();
  const p = g.proposal;
  const d = g.decision;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section aria-label={`Checked now: ${planName}`} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Checked now</h3>
          <RulesChip label="Guardian rules, live" />
        </div>
        <div className={cn("flex gap-2 rounded-panel border p-3 text-sm", d.action === "none" ? "border-border" : d.action === "hold" ? "border-critical/40 bg-critical-soft" : "border-attention/50 bg-attention-soft")}>
          {d.action === "none" ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-proof" aria-hidden /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-attention-ink" aria-hidden />}
          <span>
            <span className="block font-medium">{d.action === "hold" ? "Held" : d.action === "warn" ? "Warning" : "No action"}</span>
            {d.reasons.map((r) => (
              <span key={r} className="block">
                {r}
              </span>
            ))}
          </span>
        </div>
        {p !== null && (
          <div className="space-y-1.5 rounded-panel border border-border p-3 text-sm">
            <span className="block text-xs text-muted">Proposed reallocation</span>
            <span className="block text-md font-semibold tabular-nums">
              Move {formatAed(p.amount)} from <span className="font-mono text-sm">{p.lineId}</span>
            </span>
            <span className="block text-muted">
              {p.lineNote ?? p.mechanicName} · {p.partnerName} · {p.promotionName} · <PromotionRef role={role} id={p.promotionId} />
            </span>
            <span className="block text-xs text-muted">
              {p.unproven ? `Ranked first: ${p.mechanicName.toLowerCase()} was never measured for this brand owner there, and the line is unspent and not started.` : "Ranked first: the lowest measured return of the unspent lines on this envelope."}{" "}
              {formatAed(p.lineSpend)} on the line; at most {formatPct(Number(d.policyApplied.maxLineCutShare ?? 0.6))} of a line moves.
            </span>
            <span className="block pt-1 font-medium tabular-nums">
              After the move: {formatAed(p.committedAfter)} committed, {p.afterPct}, {p.below}.
            </span>
          </div>
        )}
      </section>
      <section aria-label={`Agent record: ${planName}`} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Agent record · at the time of the run</h3>
          {g.stored !== null && p !== null && (
            <StatusChip tone={g.stored.agrees ? "proof" : "attention"} icon={g.stored.agrees ? <Check aria-hidden /> : <CircleAlert aria-hidden />}>
              {g.stored.agrees ? "Live check agrees" : "Plan changed since the run"}
            </StatusChip>
          )}
        </div>
        {g.stored === null ? (
          <p className="rounded-panel border border-dashed border-border p-3 text-sm text-muted">The Budget Guardian has not run on this plan yet. The live check beside this is the rules on today&apos;s records.</p>
        ) : (
          <div className="space-y-2 rounded-panel border border-border p-3 text-sm">
            <p className="flex flex-wrap items-center gap-x-2 text-muted tabular-nums">
              <span className="font-mono text-xs text-ink">{g.stored.run.id}</span>
              <span>
                {formatDateTime(g.stored.run.at)} · {relativeTime(g.stored.run.at, now)}
              </span>
            </p>
            <ul className="space-y-1" aria-label="What the Guardian did">
              {g.stored.run.actions.map((a) => (
                <li key={a} className="flex gap-2">
                  <CircleDot className="mt-1 size-3 shrink-0 text-muted" aria-hidden />
                  {a}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">
              {g.stored.run.escalatedTo === "finance" ? "Escalated to Commercial Finance. " : ""}Policy at the time: warn at {formatPct(Number(g.stored.run.policyApplied.warnPct ?? 0.9))}, hold above {formatPct(Number(g.stored.run.policyApplied.holdPct ?? 1))}.
            </p>
          </div>
        )}
        <GuardianNote
          promotionId={promotionId}
          stored={g.note}
          by={by}
          facts={p === null ? null : { planName, pctWithPlan: g.pctWithPlan, reasons: d.reasons, maxLineCutShare: Number(d.policyApplied.maxLineCutShare ?? 0.6), proposal: p }}
        />
      </section>
    </div>
  );
}

export function Trail({ trail, empty }: { trail: TrailEntry[]; empty: string }) {
  const now = useNow();
  if (trail.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ol aria-label="Approval trail" className="space-y-2">
      {trail.map((t, i) => (
        <li key={`${t.step}-${t.at}-${i}`} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-sm">
          {!["Sent back", "Rejected", "Disputed"].includes(t.decision) ? <CircleCheck className="mt-0.5 size-4 text-proof" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 text-critical-ink" aria-hidden />}
          <span className="min-w-0">
            <span className="font-medium">
              {t.step} · {t.decision}
            </span>{" "}
            <span className="text-muted">
              by {t.byName} · {formatDateTime(t.at)} · {relativeTime(t.at, now)}
            </span>
            {t.note !== null && <span className="mt-0.5 block text-ink">&ldquo;{t.note}&rdquo;</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
