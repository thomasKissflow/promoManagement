import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Send } from "lucide-react";
import { pagePath } from "@/app/roles";
import { actorFor } from "@/app/identity";
import { formatAed, formatDate } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { RulesChip } from "@/ui/signature/Chips";
import { DISPUTE_REASON_LABEL } from "../shared/labels";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { sendDispute, type DisputeDraft } from "./dispute.logic";

/**
 * Inline composer (not a modal): the lines and evidence code picked, a template letter the analyst edits, and the
 * send. The bilingual AI draft is shown as its honest preview until Phase 7.
 */
export function DisputeComposer({ draft, onClose }: { draft: DisputeDraft; onClose: () => void }) {
  const letterId = useId();
  const [included, setIncluded] = useState<Set<string>>(() => new Set(draft.items.map((x) => x.lineId)));
  const [letter, setLetter] = useState(draft.letter);
  const [sent, setSent] = useState<string[] | null>(null);
  const items = draft.items.filter((x) => included.has(x.lineId));
  const total = items.reduce((a, x) => a + x.amount, 0);
  const write = useWrite((s, _: void) => sendDispute(s, draft, items, letter, actorFor("claims")));
  const toggle = (lineId: string) => setIncluded((prev) => {
    const next = new Set(prev);
    if (next.has(lineId)) next.delete(lineId);
    else next.add(lineId);
    return next;
  });
  if (sent !== null) {
    return (
      <Panel title="Dispute sent">
        <div className="space-y-2 text-sm">
          <SavedNote saved={write.saved} error={null} />
          <p>
            {sent.length} {sent.length === 1 ? "dispute is" : "disputes are"} with {draft.partnerName}, reply due within {draft.slaDays} days:{" "}
            {sent.map((id, i) => (
              <span key={id}>
                {i > 0 && ", "}
                <Link to={recordHref("claims", "dispute", id) ?? pagePath("claims", "disputes")} className="font-mono text-xs text-primary hover:underline">
                  {id}
                </Link>
              </span>
            ))}
            .
          </p>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </Panel>
    );
  }
  return (
    <Panel title="Draft dispute" actions={<RulesChip label="Lines and evidence picked by rules" />}>
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Lines to dispute</legend>
          {draft.items.map((x) => (
            <label key={x.lineId} className="flex gap-3 rounded-panel border border-border p-3 text-sm has-[:checked]:border-primary/40">
              <input type="checkbox" checked={included.has(x.lineId)} onChange={() => toggle(x.lineId)} className="mt-1 size-4 accent-[var(--primary)]" />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    Line {x.lineNo}, {x.description}
                  </span>
                  <StatusChip tone="critical">Dispute {formatAed(x.amount, { fils: true })}</StatusChip>
                  <StatusChip>{DISPUTE_REASON_LABEL[x.reason]}</StatusChip>
                  {x.accept > 0 && <StatusChip tone="proof">Accept the proven {formatAed(x.accept, { fils: true })}</StatusChip>}
                </span>
                <ul className="list-disc space-y-0.5 ps-5 text-muted">
                  {x.facts.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={letterId} className="text-sm font-semibold">
              Letter to {draft.contactName}
            </label>
            <RulesChip label="Template, facts inserted by code" />
          </div>
          <textarea id={letterId} value={letter} onChange={(e) => setLetter(e.target.value)} rows={14} className="w-full rounded-control border border-border bg-bg p-3 text-sm leading-relaxed" />
        </div>
        <AiCard title="Bilingual dispute letter" state="preview" connectsIn="Phase 7" />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={<Send />} disabled={items.length === 0 || letter.trim() === ""} loading={write.pending} onClick={() => void write.run(undefined).then(setSent, () => undefined)}>
            Send to {draft.partnerName} · {formatAed(total, { fils: true })}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <span className="text-sm text-muted">Reply due by {formatDate(draft.replyBy)} ({draft.slaDays} days, from the dispute policy)</span>
          <SavedNote saved={null} error={write.error} />
        </div>
      </div>
    </Panel>
  );
}
