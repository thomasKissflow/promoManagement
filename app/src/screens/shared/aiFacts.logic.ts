// The facts each live AI card is written from (Phase 7). Every figure comes from the view models the screens already
// compute with the 2C engines; these builders only name them as {tokens} for the model and list the rules' findings.
// Pure: view models in, prompts out. `npm run ai:check` calls the same builders on the seed world.
import { aedFact, fact, factsKey, type Fact } from "@/ai/facts";
import { approvalBriefPrompt, claimReaderPrompt, photoCheckPrompt, termsTranslationPrompt, textPrompt, type ClaimReading, type PhotoExpect, type ReadingCheck, type RulesVerdict, type TermsClauseText, type TextTask } from "@/ai/features";
import type { AiPrompt } from "@/ai/gemini";
import type { Sku } from "@/domain/types";
import { formatAed, formatPct } from "@/lib/format";
import type { LineView } from "../claims/claimRecord.logic";
import type { DisputeDraft } from "../claims/dispute.logic";
import type { PackView } from "../packs/claimPack.logic";
import type { ReviewView } from "../trade/reviews.logic";
import { formatCases, signedPct } from "../trade/reviews.logic";
import type { ApprovalFacts, BriefForecast } from "./approval.logic";
import type { TermsDocument } from "./terms.logic";

export interface TextSpec {
  task: TextTask;
  key: string;
  prompt: () => AiPrompt<{ text: string; textAr: string | null }>;
}

const spec = (task: TextTask): TextSpec => ({ task, key: factsKey([task.task, task.facts as Fact[], [...(task.findings ?? [])].join("|")]), prompt: () => textPrompt(task) });

const CHECK_WORD = { pass: "passes", warn: "is uncertain", fail: "fails" } as const;

// ── F8 · Why this line did not match ──────────────────────────────────────────────────────────────────────────
export function matchExplanationSpec(l: LineView, claimId: string): TextSpec {
  const m = l.match;
  const facts: Fact[] = [
    fact("claim", "deduction note", claimId),
    fact("line", "line number", l.line.lineNo),
    fact("description", "line description", l.line.description),
    fact("ref", "retailer reference", l.line.retailerRef),
    aedFact("claimed", "amount claimed", l.line.claimedAmount),
    fact("confidence", "match confidence computed by code", formatPct(m.confidence))
  ];
  if (m.gate.proof === "photo") {
    facts.push(fact("required", "stores that need a verified shelf photo", m.gate.requiredStoreIds.length), fact("verified", "stores with a verified photo", m.gate.verifiedStoreIds.length));
    if (m.gate.heldAmount > 0) facts.push(aedFact("held", "amount the evidence gate holds", m.gate.heldAmount), aedFact("proven", "amount proven by photos", m.gate.provenAmount));
    const blocked = (l.stores ?? []).filter((s) => !s.verified);
    blocked.forEach((s, i) => facts.push(fact(`blocked${i + 1}`, `blocked store${s.visit?.status === "missed" ? " (its planned visit was missed)" : ""}`, s.storeName)));
  }
  // The gate already explains a photo line's shortfall; the calculation's variance is named only when it is the reason.
  if (!m.calc.withinTolerance && !(m.gate.proof === "photo" && m.gate.heldAmount > 0)) facts.push(aedFact("expected", "amount the agreed terms support", m.calc.expectedAmount), aedFact("variance", "amount over the terms", m.calc.variance));
  const findings = [
    `Checks: plan ${CHECK_WORD[m.checks.plan]}, evidence ${CHECK_WORD[m.checks.evidence]}, ERP invoice ${CHECK_WORD[m.checks.erp]}, amount ${CHECK_WORD[m.checks.amount]}.`,
    ...m.reasons,
    ...l.anomalies.map((a) => a.message)
  ];
  return spec({
    feature: "matchExplainer",
    task: "Explain to the claims analyst, in two or three sentences, why this deduction line did not match and what the rules concluded. Do not suggest paying or disputing; the rules already decided.",
    facts,
    findings,
    maxWords: 70
  });
}

// ── F9 · Bilingual dispute letter ─────────────────────────────────────────────────────────────────────────────
export function disputeLetterSpec(d: DisputeDraft, items: DisputeDraft["items"], analyst: { name: string; title: string }, promotionName: string | null): TextSpec {
  const total = items.reduce((a, x) => a + x.amount, 0);
  const accept = items.reduce((a, x) => a + x.accept, 0);
  const facts: Fact[] = [
    fact("contact", "retailer contact", d.contactName),
    fact("partner", "retailer", d.partnerName),
    fact("claim", "deduction note", d.claimId),
    ...(promotionName !== null ? [fact("promotion", "promotion", promotionName)] : []),
    aedFact("accepted", "amount accepted on the note", d.acceptedBefore + accept),
    aedFact("disputed", "amount disputed", total),
    fact("slaDays", "days the retailer has to reply", d.slaDays),
    fact("analyst", "signed by", analyst.name),
    fact("analystTitle", "signer's title", `${analyst.title}, Crescent Bay Distribution`)
  ];
  items.forEach((x, i) => {
    const n = i + 1;
    facts.push(fact(`line${n}`, `disputed line ${n}: line number`, x.lineNo), fact(`line${n}Desc`, `disputed line ${n}: description`, x.description), aedFact(`line${n}Amount`, `disputed line ${n}: amount`, x.amount));
  });
  return spec({
    feature: "disputeDrafter",
    task: "Draft a firm, polite dispute letter from Crescent Bay Distribution to the retailer's claims desk: what we accept, what we dispute line by line with the evidence below, and the reply window. Greeting to {contact}; sign off with {analyst} and {analystTitle}. Use short paragraphs separated by blank lines. The Arabic version is a faithful letter in Arabic, not a summary.",
    facts,
    findings: items.map((x, i) => `Disputed line ${i + 1}: ${x.sentence}`),
    bilingual: true,
    maxWords: 220,
    temperature: 0.4
  });
}

// ── G4 · Claim pack narrative ─────────────────────────────────────────────────────────────────────────────────
export function packNarrativeSpec(v: PackView): TextSpec {
  const facts: Fact[] = [
    fact("pack", "claim pack", v.pack.id),
    fact("brandOwner", "brand owner", v.principalName),
    fact("promotions", "promotions in the pack", v.promotions.map((p) => p.name).join(" and ")),
    aedFact("amount", v.amountIsLive ? "settled so far" : "amount claimed at submission", v.amount),
    fact("coverage", "share of settled spend with evidence", formatPct(v.live.evidenceCoverage)),
    ...v.byMechanic.map((m, i) => aedFact(`mechanic${i + 1}`, `spend on ${m.name}`, m.amount)),
    ...(v.evidence.total > 0 ? [fact("verifiedStores", "stores proven by a verified photo", v.evidence.verified), fact("totalStores", "stores in scope", v.evidence.total)] : []),
    ...v.uplift.flatMap((u, i) => [fact(`uplift${i + 1}`, `${u.name}: sell-out over the seasonal baseline`, formatPct(u.upliftPct, 1)), fact(`incremental${i + 1}`, `${u.name}: incremental cases after cannibalisation and the dip`, Math.round(u.netIncrementalUnits).toLocaleString("en-US"))]),
    ...(v.openLineDisputes.length > 0 ? [fact("openDisputes", "claim lines still in dispute", v.openLineDisputes.length)] : [])
  ];
  return spec({
    feature: "packNarrative",
    task: `Write "what your support bought" for the brand owner's trade lead: three or four sentences on the spend by mechanic, the proof behind it, and the sell-out it bought. Confident, factual, no sales language.`,
    facts,
    findings: v.byMechanic.map((m) => `${m.name}: ${formatAed(m.amount)}.`),
    maxWords: 90
  });
}

// ── F10 · Review verdict ──────────────────────────────────────────────────────────────────────────────────────
export function reviewVerdictSpec(v: ReviewView): TextSpec {
  const f = v.figures;
  const facts: Fact[] = [
    fact("promotion", "promotion", v.promotion.name),
    fact("partner", "retailer", v.partnerName),
    fact("grossPct", "gross uplift over the seasonal baseline", f.grossPct),
    fact("baseline", "seasonal baseline, cases", f.baseline),
    fact("gross", "gross incremental cases", f.gross),
    fact("cannibalised", "cases lost by sister SKUs", f.cannibalised),
    fact("dip", "post-promotion dip, cases", f.dip),
    fact("net", "net incremental cases", f.net),
    fact("netPct", "net uplift", f.netPct),
    fact("roi", "margin return on trade spend (may be negative)", f.roi),
    ...(f.cannibalisedNames.length > 0 ? [fact("sisters", "sister SKUs that lost volume", f.cannibalisedNames.join(", "))] : []),
    ...v.mechanics.map((m, i) => fact(`mech${i + 1}`, `${m.name}: incremental cases per AED 1,000`, formatCases(m.casesPerThousand)))
  ];
  return spec({
    feature: "reviewVerdict",
    task: "Write the review verdict for Trade Marketing: two or three sentences on whether the lift was real, what it cost and the caveats (cannibalisation, the dip, a negative margin return if any). Then three lines, each on its own line: 'Stop: …', 'Start: …', 'Continue: …'. The figures are final; judge only from them.",
    facts,
    findings: v.headline !== null ? [v.headline] : [],
    maxWords: 110
  });
}

// ── G5 · Next-cycle rationale, per line ───────────────────────────────────────────────────────────────────────
export function plannerRationaleSpec(r: { sourceName: string; draftName: string; mix: ReadonlyArray<{ name: string; plannedSpend: number; reason: string }> }): TextSpec {
  const facts: Fact[] = [fact("source", "the reviewed promotion", r.sourceName), fact("draft", "the drafted promotion", r.draftName)];
  r.mix.forEach((m, i) => facts.push(fact(`mech${i + 1}`, `line ${i + 1}: mechanic`, m.name), aedFact(`spend${i + 1}`, `line ${i + 1}: planned spend`, m.plannedSpend)));
  return spec({
    feature: "nextCycleRationale",
    task: "Explain to Trade Marketing why the Next-Cycle Planner drafted this mix: one line per mechanic line, in the form 'Mechanic: why', each grounded in the planner's rule reason, then one closing sentence on what a person still decides. Put each line on its own line.",
    facts,
    findings: r.mix.map((m, i) => `Line ${i + 1} (${m.name}): ${m.reason}.`),
    maxWords: 110
  });
}

// ── F4 · Approval brief ───────────────────────────────────────────────────────────────────────────────────────
export function approvalBriefSpec(f: ApprovalFacts, fc: BriefForecast | null, illustrative: ReadonlyArray<{ label: string; text: string }>) {
  const p = f.promotion;
  const facts: Fact[] = [
    fact("promotion", "promotion", p.name),
    aedFact("spend", "planned spend", p.plannedSpend),
    fact("partner", "retailer", f.partnerName),
    fact("brand", "brand", f.brandName),
    fact("stores", "stores", f.storeCount),
    fact("envelope", "envelope", f.envelope.shortName),
    fact("envelopePct", "envelope use with this plan", f.envelope.pct),
    aedFact("cap", "envelope cap", f.envelope.cap),
    aedFact("available", "left in the envelope after this plan", f.envelope.availableAfter),
    fact("riskScore", "funds risk score out of 100", String(f.risk.score)),
    fact("riskBand", "funds risk band", f.risk.bandLabel.toLowerCase())
  ];
  if (fc !== null) facts.push(fact("baseline", "forecast baseline, cases", formatCases(fc.baseline)), fact("incLow", "incremental cases, low", formatCases(fc.incLow)), fact("incHigh", "incremental cases, high", formatCases(fc.incHigh)), fact("roi", "forecast margin return", signedPct(fc.roi)));
  if (f.guardian.proposal !== null) facts.push(aedFact("move", "Budget Guardian's proposed reallocation", f.guardian.proposal.amount), fact("afterMove", "envelope use after the reallocation", f.guardian.proposal.afterPct));
  const findings = illustrative.map((s) => `${s.label}: ${s.text}`);
  const verdict = f.verdict.verdict as RulesVerdict;
  return { key: factsKey([facts, findings.join("|"), verdict]), verdict, prompt: () => approvalBriefPrompt({ facts, findings, verdict, hasForecast: fc !== null }) };
}

// ── F5 · Trade terms in Arabic (machine translation) ──────────────────────────────────────────────────────────
export function termsClauses(doc: TermsDocument): TermsClauseText[] {
  return doc.clauses.map((c) => ({ key: c.key, title: c.en.title, text: c.en.text ?? null, items: c.en.items ?? [] }));
}

export function termsTranslationSpec(doc: TermsDocument) {
  const clauses = termsClauses(doc);
  return { key: factsKey([JSON.stringify(clauses)]), clauses, prompt: () => termsTranslationPrompt(clauses, doc.partnerName) };
}

// ── F7 · Claim document reader: the stored note code writes from the model's reading and the rules' check ──────
export function readingNote(r: ClaimReading, c: ReadingCheck, storedLines: number): string {
  const lines = r.lines.map((l) => `${l.retailerRef} ${formatAed(l.amount, { fils: true })}`).join("; ");
  const total = c.totalsAgree ? `The lines add up to the printed total of ${formatAed(r.documentTotal, { fils: true })}.` : `The lines add up to ${formatAed(c.linesTotal, { fils: true })}, not the printed ${formatAed(r.documentTotal, { fils: true })}.`;
  return `Read ${r.lines.length} lines from ${r.documentNumber || "the document"}: ${lines}. ${total} ${c.agreeing} of ${storedLines} stored lines agree on reference and amount${c.extra > 0 ? `; ${c.extra} read lines match no stored line` : ""}.${r.note !== "" ? ` Reader's note: ${r.note}` : ""}`;
}

export function claimReaderSpec(doc: { mimeType: string; base64: string; name: string }) {
  return claimReaderPrompt(doc);
}

// ── F6 · Photo check expectations: the promoted range and the tag price, from the plan ─────────────────────────
export function photoExpect(storeName: string, skus: readonly Pick<Sku, "id" | "name" | "listPrice" | "unitsPerCase">[], tagSkuId: string, discountPerCase: number): PhotoExpect | null {
  const tag = skus.find((s) => s.id === tagSkuId);
  if (tag === undefined || skus.length === 0) return null;
  const round2 = (x: number) => Math.round(x * 100) / 100;
  return { storeName, skuNames: skus.map((s) => s.name), tagSkuName: tag.name, regularPrice: round2(tag.listPrice / tag.unitsPerCase), promoPrice: round2((tag.listPrice - discountPerCase) / tag.unitsPerCase) };
}

export function photoCheckSpec(image: { mimeType: string; base64: string }, e: PhotoExpect) {
  return photoCheckPrompt(image, e);
}
