import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck, FileText, Handshake } from "lucide-react";
import { ROLE_PERSON, scopeFor } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { World } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { promotionStatusLabel } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { partnerWindows, type PartnerWindow } from "../shared/readiness.logic";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { SpineNote } from "../shared/SpineNote";
import { TermsDocument } from "../shared/TermsDocument";
import { acceptableNow, partnerTermsView, TERMS_KEYS, type PartnerTermsView, type TermsDocument as Doc } from "../shared/terms.logic";
import { useWrite } from "../shared/useWrite";

const KEYS = [...TERMS_KEYS, "storeReadiness", "agentPolicies"] as const;
type Slice = Pick<World, (typeof KEYS)[number]>;

function TermsList({ v }: { v: PartnerTermsView }) {
  return (
    <ul aria-label="Your trade terms" className="divide-y divide-border">
      {v.items.map((i) => {
        const current = i.terms.id === v.selectedId;
        return (
          <li key={i.terms.id}>
            <Link
              to={recordPath("retail", "terms", i.terms.id)}
              aria-current={current ? "page" : undefined}
              className={cn("grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 hover:bg-surface", current && "bg-primary-soft")}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.promotionName}</span>
                <span className="block text-xs text-muted">
                  <span className="font-mono">{i.terms.id}</span> · {i.when}
                </span>
              </span>
              <StatusChip tone={i.acceptable ? "attention" : i.status === "sent" ? "neutral" : "proof"}>{i.acceptable ? "To accept" : i.status === "sent" ? "Sent" : "Accepted"}</StatusChip>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function AcceptForm({ doc }: { doc: Doc }) {
  const fieldId = useId();
  const [slots, setSlots] = useState(doc.proposedSlots);
  const terms = doc.terms;
  const write = useWrite((s, value: string) => s.execution.acceptTerms(terms?.id ?? "", { byPersonId: ROLE_PERSON.retail, slotsCommitted: value }));
  const ready = slots.trim() !== "";
  return (
    <section aria-label="Accept these terms" className="space-y-3 rounded-panel border border-primary/30 bg-primary-soft/40 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-md font-semibold">Accept and commit your slots</h3>
        <span className="text-sm text-muted">
          <span className="font-medium tabular-nums text-ink">{formatAed(doc.total)}</span> of support · {formatDate(doc.promotion.start)} to {formatDate(doc.promotion.end)}
        </span>
      </div>
      <div className="space-y-1">
        <label htmlFor={fieldId} className="text-sm font-medium">
          Gondola-end slots you commit
        </label>
        <textarea id={fieldId} rows={2} value={slots} onChange={(e) => setSlots(e.target.value)} className="block w-full rounded-control border border-border bg-bg px-3 py-2 text-base" />
        <p className="text-xs text-muted">In your words: which slots, in which stores, from when. It goes on the terms and on the plan as your commitment.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={<Handshake aria-hidden />} className="min-h-11 w-full sm:w-auto" disabled={!ready} loading={write.pending} onClick={() => void write.run(slots.trim()).catch(() => undefined)}>
          Accept terms and commit slots
        </Button>
        {!ready && <span className="text-xs text-muted">Say which slots you commit first.</span>}
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </section>
  );
}

function Accepted({ doc, window }: { doc: Doc; window: PartnerWindow | undefined }) {
  const t = doc.terms;
  if (t === null) return null;
  const scheduled = promotionStatusLabel(doc.promotion) === "Scheduled";
  return (
    <section aria-label="Terms accepted" className="space-y-3 rounded-panel border border-proof/30 bg-proof-soft p-4">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarCheck className="size-5 text-proof" aria-hidden />
        <h3 className="text-md font-semibold">
          {doc.promotion.name} is {scheduled ? "Scheduled" : promotionStatusLabel(doc.promotion).toLowerCase()}
        </h3>
        {scheduled && <StatusChip tone="proof">Scheduled</StatusChip>}
      </div>
      <ul className="space-y-1 text-sm">
        <li>
          Accepted {t.acceptedAt !== null ? formatDateTime(t.acceptedAt) : ""} · slots committed: {t.slotsCommitted}
        </li>
        <li>
          Order <span className="font-mono">{t.erpOrderRef}</span> recorded to the simulated ERP.
        </li>
        {window !== undefined && (
          <li>
            Store quantities for {window.stores} stores {window.open ? `are open until ${formatDateTime(window.confirmBy)} Dubai time (${window.countdown.label.toLowerCase()})` : `closed ${formatDateTime(window.confirmBy)}`}.
          </li>
        )}
      </ul>
      {window !== undefined && (
        <ButtonLink to={recordPath("retail", "readiness", doc.promotion.id)} variant={window.open ? "primary" : "secondary"} icon={<ArrowRight aria-hidden className="rtl:rotate-180" />}>
          {window.open ? `Confirm store quantities · ${window.unconfirmed} to confirm` : "Open the readiness record"}
        </ButtonLink>
      )}
    </section>
  );
}

function Selected({ doc, windows }: { doc: Doc; windows: PartnerWindow[] }) {
  return (
    <div className="space-y-4">
      {doc.terms !== null && acceptableNow(doc.promotion, doc.terms) && <AcceptForm key={doc.reference} doc={doc} />}
      {doc.status === "sent" && doc.terms !== null && !acceptableNow(doc.promotion, doc.terms) && (
        <p className="rounded-panel border border-border bg-surface p-3 text-sm text-muted">
          {doc.promotion.tradeActivity?.stageCode === "ACT.HOLD"
            ? "This activity is on hold at your request: you accept the terms once it resumes."
            : "You can accept these terms once the distributor issues the agreement."}
        </p>
      )}
      {doc.status === "accepted" && <Accepted doc={doc} window={windows.find((x) => x.promotionId === doc.promotion.id)} />}
      <SpineNote promotionId={doc.promotion.id} role="retail" />
      <TermsDocument doc={doc} />
    </div>
  );
}

/** Faisal's Terms (Act 8): Crescent Bay's terms in Palmgate's format, English and Arabic; accept and commit the slots. */
export default function Terms({ id }: { id?: string }) {
  const slice = useWorldSlice(KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const w: Slice = slice.data;
    const partnerId = scopeFor(role, w.people).partnerId ?? "";
    return { terms: partnerTermsView(w, partnerId, id), windows: partnerWindows(w, partnerId, asOf), partnerName: w.retailPartners.find((p) => p.id === partnerId)?.name ?? "" };
  }, [slice.data, asOf, role, id]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Your trade terms" skeleton={<PageSkeleton />}>
      {({ terms: v, windows, partnerName }) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader title="Trade terms from Crescent Bay" meta={`${partnerName} · ${v.toAccept} to accept · ${v.accepted} accepted`} />
          {v.items.length === 0 ? (
            <EmptyState icon={<FileText />} title="No trade terms yet" body="Terms Crescent Bay sends you appear here in your format, in English and Arabic, ready to accept." />
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className="order-2 lg:order-1 lg:col-span-4 lg:sticky lg:top-4">
                <Panel title="Your terms" bodyClassName="p-0">
                  <TermsList v={v} />
                </Panel>
              </div>
              <div className="order-1 min-w-0 lg:order-2 lg:col-span-8">
                {v.selected === null ? <EmptyState icon={<FileText />} title={`Terms ${id ?? ""} were not found`} body="Pick terms from the list: only terms sent to you appear here." /> : <Selected doc={v.selected} windows={windows} />}
              </div>
            </div>
          )}
        </div>
      )}
    </Loaded>
  );
}
