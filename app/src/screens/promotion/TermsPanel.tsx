// The Terms tab of Promotion 360 (Act 8). Trade Marketing generates the terms from the locked plan in the retail
// partner's format, English and Arabic, checks the document and sends it; every role reads the same document.
import { FilePlus2, Hourglass, Send, CalendarCheck } from "lucide-react";
import { actorFor } from "@/app/identity";
import { useSession } from "@/app/session";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { promotionStatusLabel } from "../shared/labels";
import { SavedNote } from "../shared/SavedNote";
import { TermsDocument } from "../shared/TermsDocument";
import { TERMS_STATUS_LABEL, type TermsDocument as Doc, type TermsStep } from "../shared/terms.logic";
import { useWrite } from "../shared/useWrite";

const TONE = { not_generated: "neutral", draft: "neutral", sent: "attention", accepted: "proof", declined: "critical" } as const;

export function TermsPanel({ doc, step }: { doc: Doc; step: TermsStep }) {
  const { role } = useSession();
  const canAct = role === "trade";
  const generate = useWrite((s, id: string) => s.execution.generateTerms(id, actorFor(role)));
  const send = useWrite((s, id: string) => s.execution.sendTerms(id, actorFor(role)));
  const icon = step.kind === "accepted" ? <CalendarCheck aria-hidden /> : step.kind === "awaiting" ? <Hourglass aria-hidden /> : null;
  return (
    <Panel title="Trade terms" actions={<StatusChip tone={TONE[doc.status]}>{doc.status === "accepted" && promotionStatusLabel(doc.promotion) === "Scheduled" ? "Accepted · Scheduled" : TERMS_STATUS_LABEL[doc.status]}</StatusChip>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-panel border border-border bg-surface p-3">
          {icon !== null && <span className="text-muted [&_svg]:size-4">{icon}</span>}
          <p className="min-w-0 flex-1 text-sm">{step.note}</p>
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
          <SavedNote saved={send.saved ?? generate.saved} error={send.error ?? generate.error} />
        </div>
        {step.kind !== "not_ready" && <TermsDocument doc={doc} />}
      </div>
    </Panel>
  );
}
