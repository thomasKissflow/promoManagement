// The facts each live AI card is written from (Phase 7). Every figure comes from the view models the screens already
// compute with the 2C engines; these builders only name them as {tokens} for the model and list the rules' findings.
// Pure: view models in, prompts out. `npm run ai:check` calls the same builders on the seed world.
import { aedFact, fact, factsKey, type Fact } from "@/ai/facts";
import { approvalBriefPrompt, claimReaderPrompt, displayCheckPrompt, photoCheckPrompt, termsTranslationPrompt, textPrompt, type ClaimReading, type DisplayExpect, type DisplayObservation, type PhotoExpect, type ReadingCheck, type RulesVerdict, type TermsClauseText, type TextTask } from "@/ai/features";
import type { AiPrompt } from "@/ai/gemini";
import type { Sku } from "@/domain/types";
import { formatAed, formatPct } from "@/lib/format";
import type { LineView } from "../claims/claimRecord.logic";
import type { DisputeDraft } from "../claims/dispute.logic";
import type { PackView } from "../packs/claimPack.logic";
import type { ForecastView } from "../trade/builder.logic";
import type { ReviewView } from "../trade/reviews.logic";
import { formatCases, signedPct } from "../trade/reviews.logic";
import type { ApprovalFacts, BriefForecast, RiskView } from "./approval.logic";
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

// ── Final pass · F1, G6, F2 and the photo check on partner photos ───────────────────────────────────────────

const joinList = (xs: readonly string[]): string => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

const FORECAST_RANGE_RULE = "The range around each mechanic's point is ±20% where its return was measured at the same brand owner and retailer, ±30% at the same brand owner and ±40% across the portfolio; a mechanic with no review adds nothing until one measures it.";

// ── F1 · Why this forecast range ──────────────────────────────────────────────────────────────────────────────
export function forecastExplanationSpec(promotionName: string, fv: ForecastView): TextSpec {
  const x = fv.figures;
  const facts: Fact[] = [
    fact("promotion", "promotion", promotionName),
    fact("baseline", "seasonal baseline in the window, cases", x.baseline),
    fact("incLow", "incremental cases, low", x.incLow),
    fact("incPoint", "incremental cases, point", x.incPoint),
    fact("incHigh", "incremental cases, high", x.incHigh),
    fact("upliftLow", "uplift over the baseline, low", x.upliftLow),
    fact("upliftHigh", "uplift over the baseline, high", x.upliftHigh),
    fact("roi", "margin return at the point forecast (may be negative)", x.roi),
    aedFact("marginPerAed", "incremental margin per AED 1 of trade spend, point", fv.marginPerAed),
    ...fv.drivers.map((d) => fact(d.key === "last_cycle" ? "lastCycle" : d.key, `${d.label.toLowerCase()} driver${d.demo ? " (a fixed demo value, no live feed)" : ""}`, d.value))
  ];
  fv.mechanics.forEach((m, i) => {
    const n = i + 1;
    facts.push(fact(`mech${n}`, `mechanic ${n}`, m.name));
    if (m.noEvidence) facts.push(fact(`mech${n}Evidence`, `${m.name}: evidence`, "no review on record"));
    else facts.push(fact(`mech${n}Rate`, `${m.name}: incremental cases per AED 1,000, learned from reviews`, formatCases(m.casesPerThousand)), fact(`mech${n}Range`, `${m.name}: range around its point`, `±${formatPct(m.rangePct)}`));
  });
  return spec({
    feature: "forecastExplainer",
    task: "Explain to Trade Marketing, in two or three sentences, why the forecast range runs from {incLow} to {incHigh} incremental cases: which drivers and learned returns move it most, and why it is as wide as it is. If you mention the weather, say it is a fixed demo value. Do not judge whether to run the promotion.",
    facts,
    findings: [...fv.drivers.map((d) => `${d.label}: ${d.note}.`), FORECAST_RANGE_RULE],
    maxWords: 80
  });
}

/** The text the card shows when the model is not used: written by code from the same facts, labelled illustrative. */
export function forecastIllustrative(fv: ForecastView): string {
  const x = fv.figures;
  const season = fv.drivers.find((d) => d.key === "season");
  const none = fv.mechanics.filter((m) => m.noEvidence).map((m) => m.name);
  const measured = fv.mechanics.filter((m) => !m.noEvidence).sort((a, b) => b.point - a.point)[0];
  return [
    `The range of ${x.incLow}–${x.incHigh} incremental cases on a ${x.baseline}-case baseline comes from the returns learned per mechanic, each ±20% to ±40% by how close its evidence is${measured !== undefined ? `; ${measured.name} carries the most` : ""}${none.length > 0 ? `, and ${joinList(none)} has no review, so it adds nothing yet` : ""}.`,
    `${season !== undefined ? `The season moves the baseline ${season.value}; ` : ""}the weather factor is a fixed demo value.`
  ].join(" ");
}

// ── G6 · Budget Guardian: why this line ───────────────────────────────────────────────────────────────────────
export interface GuardianNoteFacts {
  planName: string;
  /** Envelope use with the plan, "102%". */
  pctWithPlan: string;
  reasons: readonly string[];
  maxLineCutShare: number;
  proposal: { amount: number; lineId: string; lineSpend: number; mechanicName: string; lineNote: string | null; promotionName: string; partnerName: string; unproven: boolean; afterPct: string };
}

const rankingReason = (p: GuardianNoteFacts["proposal"]): string =>
  p.unproven ? `Ranked first: ${p.mechanicName.toLowerCase()} has never been measured for this brand owner at ${p.partnerName}, and the line is unspent and not started.` : "Ranked first: the lowest measured return of the unspent lines on this envelope.";

export function guardianNoteSpec(g: GuardianNoteFacts): TextSpec {
  const p = g.proposal;
  const facts: Fact[] = [
    fact("plan", "the plan being checked", g.planName),
    fact("pctWithPlan", "envelope use with the plan", g.pctWithPlan),
    aedFact("move", "amount the Guardian proposes to move", p.amount),
    fact("line", "the line it would come from", p.lineId),
    fact("lineItem", "what the line pays for", p.lineNote ?? p.mechanicName),
    fact("mechanic", "the line's mechanic", p.mechanicName),
    aedFact("lineSpend", "planned on that line", p.lineSpend),
    fact("source", "the promotion the line belongs to", p.promotionName),
    fact("partner", "that promotion's retailer", p.partnerName),
    fact("afterPct", "envelope use after the move", p.afterPct),
    fact("maxShare", "most of a line the policy lets move", formatPct(g.maxLineCutShare))
  ];
  return spec({
    feature: "guardianNote",
    task: "Explain to Commercial Finance, in two sentences, why the Budget Guardian proposes moving {move} from line {line} and what the move does to the envelope. The Guardian only proposes; Commercial Finance decides. Do not recommend approving or rejecting.",
    facts,
    findings: [...g.reasons, rankingReason(p), "At most that share of a line moves, rounded to AED 10,000."],
    maxWords: 70
  });
}

export function guardianIllustrative(g: GuardianNoteFacts): string {
  const p = g.proposal;
  return `The envelope reaches ${g.pctWithPlan} with ${g.planName}. ${rankingReason(p)} Moving ${formatAed(p.amount)} of its ${formatAed(p.lineSpend)} brings the envelope to ${p.afterPct}; Commercial Finance decides.`;
}

// ── F2 · Funds risk: why this score ───────────────────────────────────────────────────────────────────────────
export function fundsRiskNoteSpec(r: RiskView, banner: string): TextSpec {
  const facts: Fact[] = [
    fact("partner", "retailer", banner),
    fact("score", "funds risk score", String(r.score)),
    fact("band", "risk band", r.bandLabel.toLowerCase()),
    ...r.parts.map((p) => fact(`${p.key}Pts`, `${p.label.toLowerCase()}: points on the score (of ${p.max})`, p.points.toFixed(1))),
    aedFact("requested", `what ${banner} requested on its decided promotions`, r.history.requested),
    aedFact("approved", "what was approved on them", r.history.approved)
  ];
  return spec({
    feature: "fundsRiskNote",
    task: "In one or two sentences (at most 45 words), explain to Commercial Finance why {partner}'s funds risk score is {score} ({band}), naming the part that weighs most. The score is final; do not suggest a decision.",
    facts,
    findings: [...r.parts.map((p) => `${p.label}: ${p.fact} (${p.points.toFixed(1)} of ${p.max} points).`), "Scores run from 0 to 100; weights: request inflation 40%, envelope headroom 40%, dispute rate 20%."],
    maxWords: 45
  });
}

export function fundsRiskIllustrative(r: RiskView, banner: string): string {
  const top = [...r.parts].sort((a, b) => b.points - a.points)[0];
  const lead = r.sentence ?? `${banner} requests have run at or below what was approved`;
  return top === undefined ? `${lead}.` : `${lead}. The largest part of the ${r.score}/100 score is ${top.label.toLowerCase()}: ${top.fact}, ${top.points.toFixed(1)} of ${top.max} points.`;
}

// ── F6 on a partner's counter-photo: the display check, and the note code stores with the evidence ─────────────
export function partnerPhotoSpec(image: { mimeType: string; base64: string }, e: DisplayExpect) {
  return displayCheckPrompt(image, e);
}

/** What code stores on the partner's evidence from the model's reading (a person still confirms the display, D19). */
export function partnerPhotoNote(o: DisplayObservation, rangeTotal: number, inWindow: boolean | null): string {
  const seen = rangeTotal > 0 ? ` ${o.skusSeen.length} of ${rangeTotal} promoted SKUs visible.` : "";
  const when = inWindow === null ? "" : inWindow ? " Taken inside the promotion window (rules)." : " Taken outside the promotion window (rules).";
  return `${o.displayPresent ? "Display present." : "No promotional display seen."}${seen}${when}${o.note !== "" ? ` Model's note: ${o.note}` : ""}`;
}
