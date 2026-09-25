import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardPaste, Send } from "lucide-react";
import { useLiveAi } from "@/ai/useLiveAi";
import { pagePath } from "@/app/roles";
import { actorFor } from "@/app/identity";
import { formatAed, formatDate } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { disputeLetterSpec } from "../shared/aiFacts.logic";
import { DISPUTE_REASON_LABEL } from "../shared/labels";
import { LiveAiCard, LiveText } from "../shared/LiveAiCard";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { sendDispute, type DisputeDraft } from "./dispute.logic";

/**
 * Inline composer (not a modal): the lines and evidence code picked, a template letter the analyst edits, and the
 * send. The model drafts a bilingual letter on request (F9, Phase 7) from the same picked facts; the analyst copies it
 * into the letter and edits before sending. The code template stays as the fallback.
 */
export function DisputeComposer({ draft, onClose, initialLineIds }: { draft: DisputeDraft; onClose: () => void; initialLineIds?: readonly string[] }) {
  const letterId = useId();
  // Ask (Phase 10) may pre-fill the lines to dispute; the analyst still reviews the lines and the letter and sends.
  const picked = initialLineIds === undefined ? [] : draft.items.filter((x) => initialLineIds.includes(x.lineId)).map((x) => x.lineId);
  const [included, setIncluded] = useState<Set<string>>(() => new Set(picked.length > 0 ? picked : draft.items.map((x) => x.lineId)));
  const [letter, setLetter] = useState(draft.letter);
  const [sent, setSent] = useState<string[] | null>(null);
  const items = draft.items.filter((x) => included.has(x.lineId));
  const total = items.reduce((a, x) => a + x.amount, 0);
  const write = useWrite((s, _: void) => sendDispute(s, draft, items, letter, actorFor("claims")));
  const spec = disputeLetterSpec(draft, items, draft.analyst, draft.promotionName);
  const ai = useLiveAi({
    feature: "disputeDrafter",
    kind: "dispute_letter",
    recordRef: items.length === 0 ? null : { kind: "claim", id: draft.claimId },
    tag: "AI",
    basis: "the lines and evidence picked by rules",
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => r,
    by: actorFor("claims"),
    auto: false
  });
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
        {picked.length > 0 && <p className="text-sm text-muted">Opened from Ask with {picked.length === 1 ? "this line" : "these lines"} picked. Nothing has been sent: review the lines and the letter, then send.</p>}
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
        <LiveAiCard
          ai={ai}
          title="Bilingual dispute letter"
          tag="AI"
          basis="the lines and evidence picked by rules"
          action="Draft the letter with AI"
          fallback={{ state: "preview", body: <p>The letter above is the code template with the facts inserted. Ask the model for a bilingual draft in English and Arabic; you edit it before sending.</p> }}
          render={(o) => (
            <div className="space-y-2">
              <LiveText o={o} />
              <Button size="sm" icon={<ClipboardPaste />} onClick={() => setLetter(o.textAr !== null ? `${o.text}\n\n${o.textAr}` : o.text)}>
                Use this draft in the letter
              </Button>
            </div>
          )}
        />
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
