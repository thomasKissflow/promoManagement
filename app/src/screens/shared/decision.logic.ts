// The approval decision form (funds review, the levels, the principal): which choices a step offers, what each needs,
// and the words on its button. The write itself is the services' on the activity spine (tradeActivities.approve,
// sendBack, principalDecide); the legacy approveFunds / approveAuthority / reject writes are gone (D101).
import { formatAed } from "@/lib/format";

export type DecisionKind = "approve" | "approve_with_note" | "send_back";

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

/** Approve takes no note; approving with a note and sending back each need one (the services refuse a blank). */
export const noteRequired = (k: DecisionKind): boolean => k !== "approve";

export function decisionReady(k: DecisionKind, note: string): boolean {
  return !noteRequired(k) || note.trim() !== "";
}

export interface ChoiceContext {
  amount: number;
  ownerName: string;
  /** Who decides after funds review ("Farah Mansour, Key Account Lead"), or null when the activity is approved next. */
  nextApprover: string | null;
}

/** Funds review offers approve, approve with note and send back (a trade activity is never rejected: D101). */
export function decisionChoices(c: ChoiceContext): DecisionChoice[] {
  const amount = formatAed(c.amount);
  const onward = c.nextApprover !== null ? `It goes to ${c.nextApprover} next` : "It is approved next and the agreement is issued";
  return [
    { kind: "approve", label: "Approve funds", effect: `${onward}.`, button: `Approve funds · ${amount}`, noteRequired: false, tone: "primary" },
    { kind: "approve_with_note", label: "Approve with note", effect: `${onward}, with your note on the record.`, button: `Approve with note · ${amount}`, noteRequired: true, tone: "primary" },
    { kind: "send_back", label: "Send back", effect: `It returns to ${c.ownerName} to change; your note says what.`, button: `Send back to ${c.ownerName}`, noteRequired: true, tone: "secondary" }
  ];
}

/** The services' write a decision kind takes on the activity spine: approve (with or without a note) or send back. Exhaustive. */
export function decisionWrite(kind: DecisionKind): "approve" | "send_back" {
  switch (kind) {
    case "approve":
    case "approve_with_note":
      return "approve";
    case "send_back":
      return "send_back";
    default: {
      const unknown: never = kind;
      throw new Error(`Unknown decision ${String(unknown)}: nothing was written.`);
    }
  }
}
