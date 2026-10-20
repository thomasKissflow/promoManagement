import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { actorFor } from "@/app/identity";
import { AGENTS, type RoleKey } from "@/domain/types";
import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { useLiveAi } from "@/ai/useLiveAi";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { MatchRow } from "@/ui/signature/MatchRow";
import { matchExplanationSpec } from "../shared/aiFacts.logic";
import { LiveAiCard } from "../shared/LiveAiCard";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import type { ClaimRecordView, LineView } from "./claimRecord.logic";

/** A line the rules found nothing wrong with: every check passes and no anomaly. Only these can be accepted in one click. */
export const isClean = (l: LineView) => Object.values(l.match.checks).every((c) => c === "pass") && l.anomalies.length === 0;

const MATCH_TONE = { matched: "proof", duplicate: "critical", unmatched: "attention" } as const;
const MATCH_LABEL = { matched: "Matched", duplicate: "Duplicate", unmatched: "Unmatched" } as const;

/** The line's match of record (D58) and its decision of record (D55: the Settler clears for posting, a person accepts). */
function MatchOfRecord({ l }: { l: LineView }) {
  const r = l.recorded;
  return (
    <div className="space-y-1 text-sm">
      {r !== null && (
        <p className="flex flex-wrap items-center gap-1.5">
          <StatusChip tone={MATCH_TONE[r.matchStatus]}>{MATCH_LABEL[r.matchStatus]}</StatusChip>
          {l.activityLines.length > 0 && r.matchStatus === "matched" && <span className="font-mono text-xs text-muted">{l.activityLines.length === 1 ? l.activityLines[0] : `${l.activityLines.length} activity lines`}</span>}
          <span className="text-xs text-muted">invoice no. {r.invoiceNo}</span>
        </p>
      )}
      {l.decision !== null && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {l.decision.byAgent ? <AgentChip name={l.decision.byName} kind="rules" /> : <span>{l.decision.byName}</span>}
          {l.decision.byAgent ? "cleared it for posting" : "decided it"} · {formatDateTime(l.decision.at)}
        </p>
      )}
    </div>
  );
}

/** The matching engine's trail now (hard filters, then the score), while the deduction is at intake or matching. */
function MatchTrail({ l }: { l: LineView }) {
  const m = l.live;
  if (m === null) return l.recorded !== null && l.recorded.matchReason !== "" ? <p className="text-sm text-muted">Match of record: {l.recorded.matchReason}</p> : null;
  return (
    <div className="space-y-1 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <RulesChip label="Matching · computed now" />
        <span>{m.reason}</span>
      </p>
      {m.candidates.length > 0 && (
        <ul aria-label={`Candidates for ${l.line.id}`} className="list-disc space-y-0.5 ps-5 text-xs text-muted">
          {m.candidates.map((c) => (
            <li key={c.activityId}>
              {c.activityId}: {c.rejected === null ? `passed account, stage, period and brand${c.confidence !== null ? `; confidence ${c.confidence.toFixed(2)}` : ""}` : `failed: ${c.rejected}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Amounts({ l, role, claimLoop }: { l: LineView; role: RoleKey; claimLoop: boolean }) {
  const a = l.amounts;
  return (
    <div className="flex flex-wrap gap-1.5">
      {a.settled > 0 && <StatusChip tone="proof">Posted {formatAed(a.settled)}</StatusChip>}
      {a.accepted - a.settled > 0 && <StatusChip tone="attention">Accepted, not yet posted {formatAed(a.accepted - a.settled)}</StatusChip>}
      {a.disputed > 0 && <StatusChip tone="critical">Disputed {formatAed(a.disputed)}</StatusChip>}
      {a.recovered > 0 && <StatusChip tone="proof">Recovered {formatAed(a.recovered)}</StatusChip>}
      {a.writtenOff > 0 && <StatusChip>Written off {formatAed(a.writtenOff)}</StatusChip>}
      {a.undecided > 0 && !claimLoop && <StatusChip tone="attention">Undecided {formatAed(a.undecided)}</StatusChip>}
      {l.disputes.map((d) => {
        const href = recordHref(role, "dispute", d.id);
        return href === null ? (
          <span key={d.id} className="font-mono text-xs text-muted">
            {d.id}
          </span>
        ) : (
          <Link key={d.id} to={href} className="font-mono text-xs text-primary hover:underline">
            {d.id}
          </Link>
        );
      })}
    </div>
  );
}

function AcceptLine({ l }: { l: LineView }) {
  const write = useWrite((s, amount: number) => s.claims.decideLine({ lineId: l.line.id, action: "accept", amount, by: actorFor("claims") }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" loading={write.pending} onClick={() => void write.run(l.amounts.undecided).catch(() => undefined)}>
        Accept {formatAed(l.amounts.undecided, { fils: true })}
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

/**
 * F8: the model explains a line the rules did not pass, from the computed checks (live, saved as a record). With AI off
 * the stored explanation shows, labelled; a line with neither shows the rules' reasons only.
 */
function WhyNotMatched({ l, claimId, role }: { l: LineView; claimId: string; role: RoleKey }) {
  const spec = matchExplanationSpec(l, claimId);
  const ai = useLiveAi({
    feature: "matchExplainer",
    kind: "match_explanation",
    recordRef: { kind: "claimLine", id: l.line.id },
    tag: "AI + rules",
    basis: "the rules' checks on this line",
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => r,
    by: actorFor(role)
  });
  const stored = l.stored.explanation;
  if (ai.live === null && !ai.pending && ai.reason !== null && stored === null) return null;
  return (
    <LiveAiCard
      ai={ai}
      title="Why this line did not match"
      tag="AI + rules"
      basis="the rules' checks on this line"
      fallback={stored !== null ? { state: stored.state, model: stored.model, basis: stored.basis, generatedAt: stored.generatedAt, body: stored.text } : { state: "preview" }}
    />
  );
}

function Explanation({ l, claimId, role }: { l: LineView; claimId: string; role: RoleKey }) {
  const run = l.stored.run;
  return (
    <div className="space-y-2">
      <MatchTrail l={l} />
      {l.match.reasons.length + l.anomalies.length > 0 ? (
        <div className="space-y-1 text-sm">
          <RulesChip label="Rules · computed now" />
          <ul className="list-disc space-y-0.5 ps-5">
            {l.match.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
            {l.anomalies.map((a) => (
              <li key={a.kind}>{a.message}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <RulesChip label="Rules · computed now" /> Plan, evidence, ERP invoice and amount all pass.
        </p>
      )}
      {(l.match.reasons.length + l.anomalies.length > 0 || l.stored.explanation !== null) && <WhyNotMatched l={l} claimId={claimId} role={role} />}
      {run !== null && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <AgentChip name={AGENTS[run.agent].name} kind={AGENTS[run.agent].tag === "Rules" ? "rules" : "ai+rules"} />
          {run.note} · {formatDateTime(run.at)}
          {run.confidence !== null && ` · confidence ${formatPct(run.confidence)} at the time of the run`}
          {run.undoneAt !== null && " · undone"}
        </p>
      )}
    </div>
  );
}

/** Right side of the deduction record: one row per line, its match of record and the evidence, confidence computed now (F8). */
export function MatchRows({ v, role, disputeAction }: { v: ClaimRecordView; role: RoleKey; disputeAction?: (l: LineView) => ReactNode }) {
  return (
    <Panel title="Match evidence per line" bodyClassName="p-0">
      <div data-scroll-x className="overflow-x-auto">
        <div className="min-w-[36rem] px-4">
          {v.lines.map((l) => (
            <MatchRow
              key={l.line.id}
              reference={l.line.id}
              description={l.line.description}
              amount={l.line.claimedAmount}
              checks={{ plan: l.match.checks.plan, evidence: l.match.checks.evidence, erp: l.match.checks.erp }}
              confidence={l.match.confidence}
              defaultOpen={!isClean(l) && l.amounts.undecided > 0}
              decision={
                <div className="space-y-2">
                  <MatchOfRecord l={l} />
                  <Amounts l={l} role={role} claimLoop={v.claim.deduction?.claimRoute != null} />
                  {role === "claims" && l.amounts.undecided > 0 && (isClean(l) && l.recorded?.matchStatus !== "unmatched" && l.recorded?.matchStatus !== "duplicate" ? <AcceptLine l={l} /> : disputeAction?.(l))}
                </div>
              }
              explanation={<Explanation l={l} claimId={v.claim.id} role={role} />}
            />
          ))}
        </div>
      </div>
    </Panel>
  );
}
