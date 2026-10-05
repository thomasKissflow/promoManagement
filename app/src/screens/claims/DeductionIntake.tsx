// "Read a new deduction" (rebase T3.4, design v2 §2.7 Intake, D36): one waiting document per channel. No model reads these
// fictional samples, so a statement, the Retail Partner's portal claim (in the analyst's session), an email or a WhatsApp
// message is a simulated read (the lines filled in, Claim Intake's rules check them), labelled so; a paper claim is typed
// by hand (F7). Each lands at Intake; matching is next.
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileInput } from "lucide-react";
import { useAgentRuntime } from "@/agents/useAgentRuntime";
import { ROLE_PERSON } from "@/app/identity";
import { cn } from "@/lib/cn";
import { formatAed } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { INTAKE_KEYS, intakeInputOf, intakeOptions, type IntakeOption } from "./deductionIntake.logic";

const ME = ROLE_PERSON.claims;

export function DeductionIntake() {
  const slice = useWorldSlice(INTAKE_KEYS);
  const options = useMemo(() => (slice.data === undefined ? [] : intakeOptions(slice.data)), [slice.data]);
  const [picked, setPicked] = useState(0);
  const [result, setResult] = useState<{ text: string; claimId: string | null } | null>(null);
  const runtime = useAgentRuntime();
  const read = useWrite((_s, o: IntakeOption) => runtime.readDeduction(intakeInputOf(o.sample, ME)));
  const typed = useWrite((s, o: IntakeOption) => s.claims.intakeDeduction(intakeInputOf(o.sample, ME), { kind: "human", personId: ME }));
  const name = useId();
  const o = options[picked];
  if (o === undefined) return null;
  const href = result?.claimId === null || result === null ? null : recordHref("claims", "claim", result.claimId);
  const go = () => {
    setResult(null);
    if (o.sample.channel === "manual")
      void typed.run(o).then((c) => setResult({ text: `Recorded ${c.id} by hand: ${formatAed(o.total)} at Intake. Matching is next, on its record.`, claimId: c.id }), () => undefined);
    else void read.run(o).then((r) => setResult({ text: r.report.summary, claimId: r.claimId }), () => undefined);
  };
  return (
    <Panel title="Read a new deduction" actions={<span className="text-xs text-muted">One document waiting in each channel</span>}>
      <div className="space-y-4">
        <fieldset>
          <legend className="sr-only">Channel</legend>
          <div className="flex flex-wrap gap-1.5">
            {options.map((x, i) => (
              <label key={x.sample.channel} className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-control border px-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary", i === picked ? "border-primary bg-primary-soft font-medium text-primary" : "border-border hover:bg-surface")}>
                <input type="radio" name={name} className="sr-only" checked={i === picked} onChange={() => (setPicked(i), setResult(null))} />
                {x.channelLabel}
                {x.readAlready && <span className="text-xs text-muted">· read</span>}
              </label>
            ))}
          </div>
        </fieldset>
        <section aria-label={`Waiting: ${o.sample.documentNumber}`} className="grid gap-3 rounded-panel border border-border p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0 space-y-1 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs">{o.sample.documentNumber}</span>
              <span className="font-medium">{o.partnerName}</span>
              {o.simulated && <StatusChip>Simulated</StatusChip>}
              {o.sample.channel === "portal_claim" && <StatusChip>Retail Partner upload</StatusChip>}
            </p>
            <p className="text-muted">
              {o.sample.arrived}
              {o.uploadedBy !== null && ` by ${o.uploadedBy}`} · {o.sample.description} · {o.sample.lines.length} {o.sample.lines.length === 1 ? "line" : "lines"}
            </p>
            <p className="text-muted">{o.sample.expect} Fictional sample document.</p>
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {o.sample.channel === "manual" ? <StatusChip>Typed by hand</StatusChip> : <><StatusChip>Simulated read</StatusChip><AgentChip name="Claim Intake" kind="rules" /></>}
              {o.reader}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <span className="text-md font-semibold tabular-nums">{formatAed(o.total)}</span>
            {o.readAlready ? (
              <span className="text-sm text-muted">Read already</span>
            ) : (
              <Button variant="primary" icon={<FileInput aria-hidden />} loading={read.pending || typed.pending} onClick={go}>
                {o.sample.channel === "manual" ? `Record ${o.sample.documentNumber} by hand` : `Read ${o.sample.documentNumber} (simulated)`}
              </Button>
            )}
          </div>
        </section>
        <SavedNote saved={null} error={read.error ?? typed.error} />
        {result !== null && (
          <section aria-label="Deduction read" className="space-y-1 rounded-panel border border-border bg-surface p-3 text-sm">
            <p>{result.text}</p>
            {href !== null && (
              <Link to={href} className="text-primary hover:underline">
                Open {result.claimId} to match it
              </Link>
            )}
          </section>
        )}
      </div>
    </Panel>
  );
}
