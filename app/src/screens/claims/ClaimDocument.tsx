import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { CLAIM_FORMAT_LABEL } from "../shared/labels";
import type { ClaimRecordView } from "./claimRecord.logic";

const CHANNEL = { email_inbox: "Email inbox (simulated)", whatsapp_inbox: "WhatsApp inbox (simulated)", partner_upload: "Partner upload" } as const;
const LANGUAGE = { en: "English", ar: "Arabic", "en+ar": "English and Arabic" } as const;

/** Left side of Reconcile: what the reader extracted from the source document, and the rules check on its totals. */
export function ClaimDocument({ v }: { v: ClaimRecordView }) {
  const c = v.claim;
  return (
    <Panel title="Source document" actions={<span className="font-mono text-xs text-muted">{c.sourceDocumentName}</span>}>
      <div className="space-y-4">
        {v.extraction !== null ? (
          <AiCard title="What the reader found" tag={v.extraction.tag} state={v.extraction.state} model={v.extraction.model} basis={v.extraction.basis} generatedAt={v.extraction.generatedAt}>
            {v.extraction.text}
          </AiCard>
        ) : (
          <p className="text-sm text-muted">No reader note is stored for this document.</p>
        )}
        <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted">Document number</dt>
          <dd className="font-mono text-xs leading-5">{c.id}</dd>
          <dt className="text-muted">Retailer</dt>
          <dd>{v.partnerName}</dd>
          <dt className="text-muted">Received</dt>
          <dd className="tabular-nums">{formatDateTime(c.receivedAt)}</dd>
          <dt className="text-muted">Format</dt>
          <dd>
            {CLAIM_FORMAT_LABEL[c.format]} · {LANGUAGE[c.language]}
          </dd>
          <dt className="text-muted">Channel</dt>
          <dd>{CHANNEL[c.channel]}</dd>
          <dt className="text-muted">Document total</dt>
          <dd className="font-medium tabular-nums">{formatAed(c.documentTotal)}</dd>
        </dl>
        <table className="w-full text-sm">
          <caption className="sr-only">Lines extracted from {c.sourceDocumentName}</caption>
          <thead>
            <tr className="border-b border-border text-xs text-muted">
              <th scope="col" className="py-1.5 text-start font-medium">
                Line
              </th>
              <th scope="col" className="py-1.5 text-start font-medium">
                Retailer reference
              </th>
              <th scope="col" className="py-1.5 text-end font-medium">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {v.lines.map((l) => (
              <tr key={l.line.id} className="border-b border-border last:border-0">
                <td className="py-1.5 tabular-nums">{l.line.lineNo}</td>
                <td className="py-1.5 font-mono text-xs">{l.line.retailerRef}</td>
                <td className="py-1.5 text-end tabular-nums">{formatAed(l.line.claimedAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <RulesChip label="Totals check" />
          {v.totalsAgree ? (
            <StatusChip tone="proof">Lines add up to the document total</StatusChip>
          ) : (
            <StatusChip tone="critical">
              Lines add up to {formatAed(v.linesTotal)}, not {formatAed(c.documentTotal)}
            </StatusChip>
          )}
        </p>
        {v.intakeRun !== null && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <AgentChip name="Claim Intake" kind="ai+rules" />
            {v.intakeRun.note}
            {v.intakeRun.confidence !== null && ` · read confidence ${formatPct(v.intakeRun.confidence)} at the time of the run`}
          </p>
        )}
      </div>
    </Panel>
  );
}
