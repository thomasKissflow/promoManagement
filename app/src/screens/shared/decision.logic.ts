// The approval decision form (funds step and authority step): which choices a step offers, what each needs, and the
// words on its button. The write itself is the services' (approveFunds, approveAuthority, sendBack, reject).
import { formatAed } from "@/lib/format";

export type DecisionKind = "approve" | "approve_with_note" | "send_back" | "reject";

export interface DecisionChoice {
  kind: DecisionKind;
  label: string;
  /** What happens next, in plain words. */
  effect: string;
  /** The confirm button's words. */
  button: string;
  noteRequired: boolean;
  tone: "primary" | "danger" | "secondary";
}

/** Approve takes no note; approving with a note, sending back and rejecting each need one (the services refuse a blank). */
export const noteRequired = (k: DecisionKind): boolean => k !== "approve";

export function decisionReady(k: DecisionKind, note: string): boolean {
  return !noteRequired(k) || note.trim() !== "";
}

export interface ChoiceContext {
  step: "funds" | "authority";
  amount: number;
  ownerName: string;
  /** Funds step: who decides next ("Tariq Al Mansoori, General Manager"), or null when the funds step is the last. */
  nextApprover: string | null;
}

/** The funds step offers approve, approve with note and send back; the authority step adds reject. */
export function decisionChoices(c: ChoiceContext): DecisionChoice[] {
  const amount = formatAed(c.amount);
  const onward = c.step === "authority" ? "The plan is approved and locked, and moves to publish" : c.nextApprover !== null ? `It goes to ${c.nextApprover} next` : "The plan is approved and locked, and moves to publish";
  const approveWord = c.step === "funds" ? "Approve funds" : "Approve";
  const choices: DecisionChoice[] = [
    { kind: "approve", label: approveWord, effect: `${onward}.`, button: `${approveWord} · ${amount}`, noteRequired: false, tone: "primary" },
    { kind: "approve_with_note", label: "Approve with note", effect: `${onward}, with your note on the record.`, button: `Approve with note · ${amount}`, noteRequired: true, tone: "primary" },
    { kind: "send_back", label: "Send back", effect: `It returns to ${c.ownerName} to change; your note says what.`, button: `Send back to ${c.ownerName}`, noteRequired: true, tone: "secondary" }
  ];
  if (c.step === "authority") choices.push({ kind: "reject", label: "Reject", effect: "It ends here and releases the envelope; your note says why.", button: "Reject this plan", noteRequired: true, tone: "danger" });
  return choices;
}
