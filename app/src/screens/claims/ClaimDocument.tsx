import { useState } from "react";
import { FileText } from "lucide-react";
import { checkReading, type ClaimReading } from "@/ai/features";
import { fetchInline, SAMPLE_DOCUMENTS } from "@/ai/files";
import { useLiveAi } from "@/ai/useLiveAi";
import { actorFor } from "@/app/identity";
import type { RoleKey } from "@/domain/types";
import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { claimReaderSpec, readingNote } from "../shared/aiFacts.logic";
import { CLAIM_FORMAT_LABEL } from "../shared/labels";
import { LiveAiCard } from "../shared/LiveAiCard";
import type { ClaimRecordView } from "./claimRecord.logic";

const CHANNEL = { email_inbox: "Email inbox (simulated)", whatsapp_inbox: "WhatsApp inbox (simulated)", partner_upload: "Partner upload" } as const;
const LANGUAGE = { en: "English", ar: "Arabic", "en+ar": "English and Arabic" } as const;

/** The model's reading this session, line by line, with the rules' check against the stored claim (F7: code checks totals). */
function ReadingTable({ r, v }: { r: ClaimReading; v: ClaimRecordView }) {
  const check = checkReading(r, v.lines.map((l) => l.line));
  return (
    <div className="space-y-2">
      <table className="w-full text-sm">
        <caption className="sr-only">Lines the model read from the source document</caption>
        <thead>
          <tr className="border-b border-ai-border text-xs text-muted">
            <th scope="col" className="py-1 text-start font-medium">Read reference</th>
            <th scope="col" className="py-1 text-end font-medium">Read amount</th>
            <th scope="col" className="py-1 text-end font-medium">Model confidence</th>
          </tr>
        </thead>
        <tbody>
          {r.lines.map((l) => (
            <tr key={`${l.lineNo}-${l.retailerRef}`} className="border-b border-ai-border last:border-0">
              <td className="py-1 font-mono text-xs">{l.retailerRef}</td>
              <td className="whitespace-nowrap py-1 text-end tabular-nums">{formatAed(l.amount, { fils: true })}</td>
              <td className="py-1 text-end tabular-nums">{formatPct(l.confidence)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex flex-wrap items-center gap-2">
        <RulesChip label="Check on the reading" />
        <StatusChip tone={check.totalsAgree ? "proof" : "critical"}>{check.totalsAgree ? "Read lines add up to the printed total" : `Read lines add up to ${formatAed(check.linesTotal, { fils: true })}, not ${formatAed(r.documentTotal, { fils: true })}`}</StatusChip>
        <StatusChip tone={check.agreeing === v.lines.length && check.extra === 0 ? "proof" : "attention"}>
          {check.agreeing} of {v.lines.length} stored lines agree
        </StatusChip>
      </p>
    </div>
  );
}

/** F7 live: the model reads the illustrative source PDF; code checks the totals and compares with the stored claim. */
function ReaderCard({ v, role }: { v: ClaimRecordView; role: RoleKey }) {
  const c = v.claim;
  const doc = SAMPLE_DOCUMENTS[c.id];
  const [reading, setReading] = useState<ClaimReading | null>(null);
  const ai = useLiveAi<ClaimReading>({
    feature: "claimReader",
    kind: "claim_extraction_note",
    recordRef: doc === undefined ? null : { kind: "claim", id: c.id },
    tag: "AI",
    basis: `${doc?.name ?? c.sourceDocumentName}, read live; totals checked by code`,
    factsKey: `doc:${doc?.path ?? ""}`,
    prompt: async () => (doc === undefined ? null : claimReaderSpec({ ...(await fetchInline(doc.path, doc.mimeType)), name: doc.name })),
    toText: (r) => ({ text: readingNote(r, checkReading(r, v.lines.map((l) => l.line)), v.lines.length), textAr: null }),
    onValue: setReading,
    by: actorFor(role),
    auto: false
  });
  const stored = v.extraction;
  if (doc === undefined) {
    return stored !== null ? (
      <LiveAiCard ai={{ ...ai, reason: "no source document is stored for this claim" }} title="What the reader found" tag={stored.tag} basis={stored.basis} fallback={{ state: stored.state, model: stored.model, basis: stored.basis, generatedAt: stored.generatedAt, body: stored.text }} />
    ) : (
      <p className="text-sm text-muted">No reader note is stored for this document.</p>
    );
  }
  return (
    <div className="space-y-2">
      <LiveAiCard
        ai={ai}
        title="What the reader found"
        tag="AI"
        basis="the source document, read live; totals checked by code"
        action={role === "claims" ? "Read the document with AI" : undefined}
        fallback={stored !== null ? { state: stored.state, model: stored.model, basis: stored.basis, generatedAt: stored.generatedAt, body: stored.text } : { state: "preview" }}
        render={(o) => (
          <div className="space-y-2">
            <p>{o.text}</p>
            {reading !== null && <ReadingTable r={reading} v={v} />}
          </div>
        )}
      />
      <a href={doc.path} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
        <FileText className="size-3.5" aria-hidden /> Open the source document (illustrative sample, fictional data)
      </a>
    </div>
  );
}

/** Left side of Reconcile: what the reader extracted from the source document, and the rules check on its totals. */
export function ClaimDocument({ v, role = "claims" }: { v: ClaimRecordView; role?: RoleKey }) {
  const c = v.claim;
  return (
    <Panel title="Source document" actions={<span className="font-mono text-xs text-muted">{c.sourceDocumentName}</span>}>
      <div className="space-y-4">
        <ReaderCard v={v} role={role} />
        <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted">Document number</dt>
          <dd className="font-mono text-xs leading-5">{c.id}</dd>
          <dt className="text-muted">Customer</dt>
          <dd>{v.partnerName}</dd>
          <dt className="text-muted">Received</dt>
          <dd className="tabular-nums">{formatDateTime(c.receivedAt)}</dd>
          <dt className="text-muted">Format</dt>
          <dd>
            {CLAIM_FORMAT_LABEL[c.format]} · {LANGUAGE[c.language]}
          </dd>
          <dt className="text-muted">Channel</dt>
          <dd>{v.deduction !== null ? `${v.deduction.channel}${v.deduction.uploadedBy !== null ? `, uploaded by ${v.deduction.uploadedBy}` : ""}` : CHANNEL[c.channel]}</dd>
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
