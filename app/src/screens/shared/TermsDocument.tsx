import { formatAed } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { TERMS_STATUS_LABEL, type Side, type TermsClause, type TermsDocument as Doc, type TermsLine } from "./terms.logic";

const TONE = { not_generated: "neutral", draft: "neutral", sent: "attention", accepted: "proof", declined: "critical" } as const;

function Lines({ lines, total, lang }: { lines: TermsLine[]; total: number; lang: "en" | "ar" }) {
  const en = lang === "en";
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-border rounded-control border border-border bg-bg">
        {lines.map((l) => (
          <li key={l.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block font-medium">{en ? l.mechanicEn : l.mechanicAr}</span>
              <span className="block text-muted">{en ? l.itemEn : l.itemAr}</span>
              <span className="block text-xs text-muted tabular-nums">
                {l.qty.toLocaleString("en-US")} {en ? l.unitEn : l.unitAr} × <bdi>{formatAed(l.rate, { fils: true })}</bdi>
              </span>
            </span>
            <bdi className="whitespace-nowrap font-medium tabular-nums">{formatAed(l.spend, { fils: true })}</bdi>
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <span className="text-muted">{en ? "Total support, the most paid under these terms" : "إجمالي الدعم، وهو الحد الأقصى المدفوع بموجب هذه الشروط"}</span>
        <bdi className="text-md font-semibold tabular-nums">{formatAed(total, { fils: true })}</bdi>
      </p>
    </div>
  );
}

function Cell({ side, n, lang, clause, doc }: { side: Side; n: number; lang: "en" | "ar"; clause: TermsClause; doc: Doc }) {
  const en = lang === "en";
  return (
    <div lang={lang} dir={en ? "ltr" : "rtl"} className={en ? "min-w-0 p-4 md:border-e md:border-border" : "min-w-0 border-t border-border bg-surface/60 p-4 md:border-t-0"}>
      <h4 className="mb-1.5 text-sm font-semibold">
        {n}. {side.title}
      </h4>
      {side.text !== undefined && <p className="text-sm leading-relaxed">{side.text}</p>}
      {side.items !== undefined && (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs sm:text-sm">
          {side.items.map((x) => (
            <li key={x} className="min-w-0">
              {x}
            </li>
          ))}
        </ul>
      )}
      {clause.key === "support" && <Lines lines={doc.lines} total={doc.total} lang={lang} />}
    </div>
  );
}

/**
 * Trade terms in the retail partner's format: every clause side by side in English and Arabic (right to left), stacked
 * on a phone. Code fills the template in both languages; the sender can ask the model for an Arabic translation to check
 * it against (Phase 7), flagged as machine translation.
 */
export function TermsDocument({ doc }: { doc: Doc }) {
  const status = doc.status === "not_generated" ? "Preview from the approved plan" : TERMS_STATUS_LABEL[doc.status];
  return (
    <article aria-label={`Trade terms ${doc.reference}`} className="overflow-hidden rounded-panel border border-border bg-bg">
      <header className="grid gap-3 border-b border-border bg-surface px-4 py-3 md:grid-cols-2">
        <div lang="en" className="min-w-0">
          <p className="text-xs font-semibold text-muted">
            {doc.partnerName}
            {doc.formCode !== null && <span className="font-normal"> · Form {doc.formCode}</span>}
          </p>
          <h3 className="text-md font-semibold">{doc.titleEn}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-mono text-ink">{doc.reference}</span>
            <StatusChip tone={TONE[doc.status]}>{status}</StatusChip>
          </p>
        </div>
        <div lang="ar" dir="rtl" className="min-w-0">
          <p className="text-xs font-semibold text-muted">
            <bdi>{doc.partnerName}</bdi>
          </p>
          <h3 className="text-md font-semibold">{doc.titleAr}</h3>
          <p className="mt-0.5 text-xs text-muted">بالإنجليزية والعربية</p>
        </div>
      </header>
      {doc.clauses.map((c, i) => (
        <section key={c.key} aria-label={`${i + 1}. ${c.en.title}`} className="grid border-b border-border last:border-b-0 md:grid-cols-2">
          <Cell side={c.en} n={i + 1} lang="en" clause={c} doc={doc} />
          <Cell side={c.ar} n={i + 1} lang="ar" clause={c} doc={doc} />
        </section>
      ))}
      <footer className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border bg-surface px-4 py-2.5 text-xs text-muted">
        <span>Template filled by code from the approved plan: every amount, date, store and SKU.</span>
        <StatusChip className="h-auto min-h-5 whitespace-normal">
          Arabic from the template · machine translation on request
        </StatusChip>
      </footer>
    </article>
  );
}
