// The Terms tab of Promotion 360 (Act 8). Trade Marketing generates the terms from the locked plan in the retail
// partner's format, English and Arabic, checks the document and sends it; every role reads the same document.
import { FilePlus2, Hourglass, Send, CalendarCheck, TriangleAlert } from "lucide-react";
import type { TermsClauseText } from "@/ai/features";
import { useLiveAi } from "@/ai/useLiveAi";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import type { RoleKey } from "@/domain/types";
import { useSession } from "@/app/session";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { termsTranslationSpec } from "../shared/aiFacts.logic";
import { promotionStatusLabel } from "../shared/labels";
import { LiveAiCard } from "../shared/LiveAiCard";
import { SavedNote } from "../shared/SavedNote";
import { TermsDocument } from "../shared/TermsDocument";
import { TERMS_STATUS_LABEL, type TermsDocument as Doc, type TermsStep } from "../shared/terms.logic";
import { useWrite } from "../shared/useWrite";

const MT_FLAG = "Machine translation; check before sending";

/** Stored as one clause per line: "key\ttitle\ttext\titem|item". */
const packClauses = (cs: readonly TermsClauseText[]) => cs.map((c) => [c.key, c.title, c.text ?? "", c.items.join("|")].join("\t")).join("\n");
const unpackClauses = (t: string) => t.split("\n").map((l) => l.split("\t")).filter((x) => x.length === 4).map(([key, title, text, items]) => ({ key, title, text, items: items === "" ? [] : items.split("|") }));

/** F5: the model translates the English clauses into Arabic on request (Phase 7), flagged for a person to check. */
function TermsTranslation({ doc, role }: { doc: Doc; role: RoleKey }) {
  const spec = termsTranslationSpec(doc);
  const ai = useLiveAi({
    feature: "termsTranslator",
    kind: "terms_text",
    recordRef: doc.terms !== null ? { kind: "tradeTerms", id: doc.terms.id } : null,
    tag: "AI",
    basis: "the English clauses of this document",
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => ({ text: `${MT_FLAG}.`, textAr: packClauses(r) }),
    by: actorFor(role),
    auto: false
  });
  if (doc.terms === null) return null;
  return (
    <LiveAiCard
      ai={ai}
      title="Arabic translation"
      tag="AI"
      basis="the English clauses of this document"
      action={role === "trade" ? "Translate to Arabic with AI" : undefined}
      rulesVerdict={<StatusChip tone="attention" icon={<TriangleAlert aria-hidden />}>{MT_FLAG}</StatusChip>}
      fallback={{ state: "preview", body: <p>The Arabic column above is the bilingual template, filled by code. The model can translate the English clauses as a check; a person reviews the translation before it is sent.</p> }}
      render={(o) => (
        <div lang="ar" dir="rtl" className="space-y-2">
          {unpackClauses(o.textAr ?? "").map((c) => (
            <section key={c.key} className="space-y-0.5">
              <h4 className="font-semibold">{c.title}</h4>
              {c.text !== "" && <p>{c.text}</p>}
              {c.items.length > 0 && (
                <ul className="list-disc space-y-0.5 ps-5">
                  {c.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    />
  );
}

const TONE = { not_generated: "neutral", draft: "neutral", sent: "attention", accepted: "proof", declined: "critical" } as const;

export function TermsPanel({ doc, step }: { doc: Doc; step: TermsStep }) {
  const { role } = useSession();
  const canAct = role === "trade";
  const generate = useWrite((s, id: string) => s.execution.generateTerms(id, actorFor(role)));
  // On the new spine, sending the terms to a portal customer is the agreement being issued (design §2.4 ACT.APPROVED):
  // the activity moves on to the customer's acceptance, as the initiator or level 1 of record (D30 in the one-account
  // demo). The customer's acceptance of the terms on the portal is then that step (execution.acceptTerms moves it, D62).
  // A notify-only customer has no acceptance step: the terms are sent, no acceptance is recorded, and the initiator
  // confirms on the activity (regress-01, D115). Sending and confirming are two writes: if the confirm is refused, the
  // terms stay sent at Approved and "Issue the agreement" below confirms again (the customer accepts only after it).
  const p = doc.promotion;
  const issues = p.tradeActivity?.stageCode === "ACT.APPROVED" && p.tradeActivity.customerEngagement === "portal";
  const issuer = p.tradeActivity === undefined ? p.ownerId : [p.ownerId, ...(p.tradeActivity.levels[0]?.approverIds ?? [])].includes(ROLE_PERSON[role]) ? ROLE_PERSON[role] : p.ownerId;
  const send = useWrite(async (s, id: string) => {
    const t = await s.execution.sendTerms(id, actorFor(role));
    if (issues) await s.tradeActivities.confirm(p.id, { byPersonId: issuer });
    return t;
  });
  const confirm = useWrite((s, id: string) => s.tradeActivities.confirm(id, { byPersonId: issuer }));
  const icon = step.kind === "accepted" ? <CalendarCheck aria-hidden /> : step.kind === "awaiting" ? <Hourglass aria-hidden /> : null;
  return (
    <Panel title="Trade terms" actions={<StatusChip tone={TONE[doc.status]}>{doc.status === "accepted" && promotionStatusLabel(doc.promotion) === "Scheduled" ? "Accepted · Scheduled" : TERMS_STATUS_LABEL[doc.status]}</StatusChip>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-panel border border-border bg-surface p-3">
          {icon !== null && <span className="text-muted [&_svg]:size-4">{icon}</span>}
          <p className="min-w-0 flex-1 text-sm">
            {step.note}
            {canAct && step.kind === "send" && issues && <span className="block text-xs text-muted">Sending issues the agreement: the activity moves on to the customer&apos;s acceptance on its portal.</span>}
          </p>
          {canAct && step.kind === "generate" && (
            <Button variant="primary" icon={<FilePlus2 aria-hidden />} loading={generate.pending} onClick={() => void generate.run(doc.promotion.id).catch(() => undefined)}>
              Generate trade terms
            </Button>
          )}
          {canAct && step.kind === "send" && doc.terms !== null && (
            <Button variant="primary" icon={<Send aria-hidden />} loading={send.pending} onClick={() => void send.run(doc.terms?.id ?? "").catch(() => undefined)}>
              Send to {doc.partnerName}
            </Button>
          )}
          {canAct && step.kind === "awaiting" && issues && doc.terms?.status === "sent" && (
            <Button variant="primary" icon={<Send aria-hidden />} loading={confirm.pending} onClick={() => void confirm.run(p.id).catch(() => undefined)}>
              Issue the agreement
            </Button>
          )}
          <SavedNote saved={send.saved ?? generate.saved ?? confirm.saved} error={send.error ?? generate.error ?? confirm.error} />
        </div>
        {step.kind !== "not_ready" && <TermsDocument doc={doc} />}
        {step.kind !== "not_ready" && role !== "retail" && <TermsTranslation doc={doc} role={role} />}
      </div>
    </Panel>
  );
}
