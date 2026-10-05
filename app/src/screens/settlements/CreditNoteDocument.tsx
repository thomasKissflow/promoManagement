import type { ReactNode } from "react";
import { formatAed, formatDate, formatDateAr } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { CN_HEADINGS, type CreditNoteDoc } from "./settlements.logic";

type Heading = keyof typeof CN_HEADINGS;

/** An English heading with its Arabic beside it, read in its own direction. */
function Bi({ h, className }: { h: Heading; className?: string }) {
  return (
    <span className={className}>
      <span lang="en">{CN_HEADINGS[h].en}</span>
      <span aria-hidden className="text-muted"> · </span>
      <bdi lang="ar" dir="rtl" className="font-normal">
        {CN_HEADINGS[h].ar}
      </bdi>
    </span>
  );
}

function Party({ h, name, sub, trn }: { h: "seller" | "buyer"; name: string; sub: string | null; trn: string }) {
  return (
    <section aria-label={CN_HEADINGS[h].en} className="min-w-0 space-y-1 p-4">
      <h3 className="text-xs font-semibold text-muted">
        <Bi h={h} />
      </h3>
      <p className="text-md font-semibold">{name}</p>
      {sub !== null && <p className="text-sm text-muted">{sub}</p>}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Bi h="trn" className="text-muted" />
        <span className="font-mono tabular-nums">{trn}</span>
        <StatusChip>Demo placeholder</StatusChip>
      </p>
    </section>
  );
}

function Meta({ h, children }: { h: Heading; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">
        <Bi h={h} />
      </dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

/** A QR code's place on a UAE-style e-invoice; drawn as an outline only, so nobody takes it for a real, scannable code. */
function QrPlaceholder() {
  const corner = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width={22} height={22} fill="none" stroke="var(--muted)" strokeWidth={3} />
      <rect x={x + 7} y={y + 7} width={8} height={8} fill="var(--muted)" />
    </g>
  );
  return (
    <figure aria-label="QR code placeholder, demo only" className="flex items-center gap-3">
      <svg width={84} height={84} viewBox="0 0 84 84" aria-hidden className="shrink-0 rounded-control border border-dashed border-border bg-bg">
        {[corner(6, 6), corner(56, 6), corner(6, 56)]}
        <text x={62} y={70} textAnchor="middle" fontSize={9} fontWeight={600} fill="var(--muted)" style={{ fontFamily: "var(--font-sans)" }}>
          DEMO
        </text>
      </svg>
      <figcaption className="space-y-1 text-xs text-muted">
        <p>
          <Bi h="qr" />
        </p>
        <StatusChip className="h-auto min-h-5 whitespace-normal">QR placeholder · demo, not scannable</StatusChip>
      </figcaption>
    </figure>
  );
}

const STATUS = { issued: { tone: "proof", label: "Issued" }, void: { tone: "critical", label: "Void" } } as const;
const POSTING = { queued: "ERP posting queued (simulated)", parked: "Parked: posts at posting approval (Simulated ERP)", posted: "Posted to ERP (simulated)", reversed: "Not posted: reversed before posting" } as const;

/**
 * The credit note in an e-invoice style layout: seller and buyer with their TRN (a demo placeholder), the settled lines,
 * VAT (not modelled in this demo), a QR placeholder and English with Arabic headings. Filled by code from the settlement;
 * never submitted to an e-invoice system. `data-print-root` makes it the only thing on the printed page.
 */
export function CreditNoteDocument({ d }: { d: CreditNoteDoc }) {
  return (
    <article data-print-root aria-label={`Credit note ${d.id}`} className="overflow-hidden rounded-panel border border-border bg-bg">
      <header className="grid gap-3 border-b border-border bg-surface px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold text-muted">{d.seller.name}</p>
          <h2 className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xl font-semibold">
            <span lang="en">{CN_HEADINGS.title.en}</span>
            <bdi lang="ar" dir="rtl" className="text-lg">
              {CN_HEADINGS.title.ar}
            </bdi>
          </h2>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono">{d.id}</span>
            <StatusChip tone={STATUS[d.status].tone}>{STATUS[d.status].label}</StatusChip>
            <StatusChip className="h-auto min-h-5 whitespace-normal">E-invoice style · not submitted</StatusChip>
          </p>
        </div>
        <QrPlaceholder />
      </header>
      <div className="grid border-b border-border sm:grid-cols-2 sm:divide-x sm:divide-border rtl:sm:divide-x-reverse">
        <Party h="seller" name={d.seller.name} sub="Distributor" trn={d.seller.trn} />
        <Party h="buyer" name={d.buyer.name} sub={d.buyer.group} trn={d.buyer.trn} />
      </div>
      <dl className="grid gap-x-4 gap-y-3 border-b border-border px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
        <Meta h="number">
          <span className="font-mono">{d.id}</span>
        </Meta>
        <Meta h="issued">
          <span className="tabular-nums">{formatDate(d.issuedAt)}</span>
          <span className="text-muted"> · </span>
          <bdi lang="ar" dir="rtl" className="tabular-nums">
            {formatDateAr(d.issuedAt)}
          </bdi>
        </Meta>
        <Meta h="reference">
          <span className="font-mono">{d.posting.settlement.id}</span>
          {d.claim !== null && (
            <span className="block text-xs text-muted">
              Against deduction note <span className="font-mono">{d.claim.id}</span> ({d.claim.sourceDocumentName})
            </span>
          )}
          {d.promotionNames.length > 0 && <span className="block text-xs text-muted">{d.promotionNames.join(", ")}</span>}
        </Meta>
        <Meta h="erp">
          <span className="block">{POSTING[d.posting.state]}</span>
          {d.posting.documentNo !== null && (
            <span className="block text-xs text-muted">
              ERP document <span className="font-mono text-ink">{d.posting.documentNo}</span>
            </span>
          )}
        </Meta>
      </dl>
      <section aria-label="Lines" className="px-4 py-3">
        <h3 className="mb-2 text-sm font-semibold">
          <Bi h="lines" />
        </h3>
        <table className="w-full text-sm">
          <caption className="sr-only">Credit note lines</caption>
          <thead>
            <tr className="border-b border-border text-xs text-muted">
              <th scope="col" className="w-8 py-1.5 text-start font-medium">
                #
              </th>
              <th scope="col" className="py-1.5 text-start font-medium">
                <Bi h="description" />
              </th>
              <th scope="col" className="py-1.5 text-end font-medium">
                <Bi h="amount" />
              </th>
            </tr>
          </thead>
          <tbody>
            {d.lines.map((l) => (
              <tr key={l.lineId} className="border-b border-border align-top last:border-b-0">
                <td className="py-2 tabular-nums text-muted">{l.no}</td>
                <td className="min-w-0 py-2 pe-3">
                  <span className="block font-medium">{l.description}</span>
                  <span className="block text-xs text-muted">
                    <span className="font-mono">{l.lineId}</span>
                    {l.detail !== "" && ` · ${l.detail}`}
                  </span>
                </td>
                <td className="whitespace-nowrap py-2 text-end font-medium tabular-nums">{formatAed(l.amount, { fils: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <dl aria-label="Totals" className="ms-auto grid max-w-md grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-t border-border px-4 py-3 text-sm sm:border-s">
        <dt className="text-muted">
          <Bi h="subtotal" />
        </dt>
        <dd className="text-end tabular-nums">{formatAed(d.subtotal, { fils: true })}</dd>
        <dt className="text-muted">
          <Bi h="vat" />
        </dt>
        <dd className="text-end text-muted">VAT not modelled in this demo</dd>
        <dt className="font-semibold">
          <Bi h="total" />
        </dt>
        <dd className="text-end text-md font-semibold tabular-nums">{formatAed(d.total, { fils: true })}</dd>
      </dl>
      <footer className="space-y-1 border-t border-border bg-surface px-4 py-2.5 text-xs text-muted">
        <p>Generated by code from settlement {d.posting.settlement.id}: every line and amount comes from the settled allocations. The layout follows an e-invoice style; this document is not submitted to any e-invoice system.</p>
        <p>The TRN and the QR code are demo placeholders. The ERP is simulated.</p>
        {!d.totalsAgree && <p className="text-critical-ink">The lines do not add up to the stored credit note amount; check the settlement.</p>}
      </footer>
    </article>
  );
}
