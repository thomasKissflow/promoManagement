// The decision at an approval step: pick approve, approve with note, send back (or reject at the authority step), write
// the note where one is needed, confirm. The parent runs the services write; this form only collects the decision.
import { useId, useState, type ReactNode } from "react";
import { Check, CornerUpLeft, NotebookPen, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/Button";
import { decisionReady, type DecisionChoice, type DecisionKind } from "./decision.logic";
import { SavedNote } from "./SavedNote";

const ICON: Record<DecisionKind, ReactNode> = { approve: <Check aria-hidden />, approve_with_note: <NotebookPen aria-hidden />, send_back: <CornerUpLeft aria-hidden />, reject: <X aria-hidden /> };

export function DecisionForm({
  choices,
  suggestedNote,
  onDecide,
  pending,
  error,
  label = "Your decision"
}: {
  choices: DecisionChoice[];
  /** A note built by code from the computed facts that the approver can start from (never AI). */
  suggestedNote?: string;
  onDecide: (kind: DecisionKind, note: string) => void;
  pending: boolean;
  error: unknown;
  label?: string;
}) {
  const [kind, setKind] = useState<DecisionKind>(choices[0]?.kind ?? "approve");
  const [note, setNote] = useState("");
  const name = useId();
  const noteId = useId();
  const choice = choices.find((c) => c.kind === kind) ?? choices[0];
  const ready = decisionReady(kind, note);
  return (
    <div className="space-y-3">
      <fieldset className="space-y-2">
        <legend className="sr-only">{label}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {choices.map((c) => (
            <label
              key={c.kind}
              className={cn(
                "flex cursor-pointer gap-2.5 rounded-panel border border-border p-2.5 text-sm transition-colors hover:bg-surface",
                "has-[:checked]:border-primary has-[:checked]:bg-primary-soft",
                c.tone === "danger" && "has-[:checked]:border-critical has-[:checked]:bg-critical-soft"
              )}
            >
              <input type="radio" name={name} value={c.kind} checked={kind === c.kind} onChange={() => setKind(c.kind)} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
              <span className="min-w-0">
                <span className="block font-medium">{c.label}</span>
                <span className="block text-xs text-muted">{c.effect}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {choice.noteRequired ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <label htmlFor={noteId} className="text-sm font-medium">
              Note <span className="font-normal text-muted">· required{choice.kind === "approve_with_note" ? ", it goes on the record with your approval" : ", it tells them why"}</span>
            </label>
            {suggestedNote !== undefined && choice.kind === "approve_with_note" && (
              <Button size="sm" variant="ghost" onClick={() => setNote(suggestedNote)}>
                Start from the facts
              </Button>
            )}
          </div>
          <textarea
            id={noteId}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            className="block w-full rounded-control border border-border bg-bg px-3 py-2 text-base"
            placeholder={choice.kind === "approve_with_note" ? "What the next approver and Trade Marketing should know" : "What needs to change, or why it ends here"}
          />
        </div>
      ) : (
        <p className="text-sm text-muted">No note goes with a plain approval. Choose Approve with note to add one.</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={choice.tone === "danger" ? "danger" : choice.tone === "secondary" ? "secondary" : "primary"} icon={ICON[choice.kind]} loading={pending} disabled={!ready} onClick={() => onDecide(choice.kind, note.trim())}>
          {choice.button}
        </Button>
        {!ready && <span className="text-xs text-muted">Write the note first.</span>}
        <SavedNote saved={null} error={error} />
      </div>
    </div>
  );
}
