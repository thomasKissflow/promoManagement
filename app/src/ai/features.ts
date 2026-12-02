// Prompt builders and answer parsers for the Phase 7 features. Pure: facts in, a prompt out; JSON in, a checked value
// out. Code computes every number and decides every action; the model reads (documents, photos) and explains or drafts.
import { assertGrounded, factsBlock, fillTokens, numbersIn, type Fact } from "./facts";
import { AiError, type AiPrompt, type Part } from "./gemini";
import { AI_TIMEOUT_MS, type AiFeature } from "./config";
import { claimReaderJson, factsInput, findingsInput, photoJson, termsJson, type AgentSpec } from "./agents";

const HOUSE = [
  "You write for Promotion Governance, the trade-promotion app of Crescent Bay Distribution, a distributor in the UAE. All companies and people are fictional.",
  "Code has already computed every figure and decided every action. You explain and draft; you never decide, and you never change a decision.",
  "Rules:",
  "1. Write every amount, count, percentage, reference or date as its {token} from the facts list, exactly as listed (for example {claimed}). Never type a digit yourself.",
  "2. Use only the facts and findings given. Add nothing else: no new figures, stores, products or causes.",
  "3. No calendar dates or years.",
  "4. Plain, specific business English in sentence case. Never use the words successfully, seamless, unlock or please.",
  "5. Answer only with the JSON the schema describes."
].join("\n");

const HOUSE_AR = "The Arabic text is Modern Standard Arabic for a Gulf business reader. Keep the same {tokens} in the Arabic text; code fills them in. Keep brand, store and product names in Latin script.";

export interface TextTask {
  feature: AiFeature;
  /** What to write, in one or two sentences. */
  task: string;
  facts: readonly Fact[];
  /** Statements code computed (rules reasons, checks), given as context. Their numbers count as grounded. */
  findings?: readonly string[];
  bilingual?: boolean;
  maxWords?: number;
  temperature?: number;
}

export interface TextAnswer {
  text: string;
  textAr: string | null;
}

const str = (description: string) => ({ type: "STRING", description });

function checkedText(raw: unknown, what: string): string {
  if (typeof raw !== "string" || raw.trim() === "") throw new AiError("malformed", `The model's answer has no ${what}.`);
  return raw.trim();
}

/** Fills the tokens and refuses any number not in the facts or the code's findings. */
export function groundText(raw: string, facts: readonly Fact[], findings: readonly string[], lang: "en" | "ar"): string {
  const filled = fillTokens(raw, facts, lang);
  assertGrounded(filled, [...facts, ...findings.map((f, i) => ({ key: `finding${i}`, label: "finding", value: f }))]);
  return filled;
}

/** Explanation kinds the Governance Explainer agent answers (the task text still comes from the app). */
const EXPLAINER_KIND: Partial<Record<AiFeature, string>> = {
  matchExplainer: "match_explainer",
  packNarrative: "pack_narrative",
  reviewVerdict: "review_verdict",
  nextCycleRationale: "next_cycle_rationale",
  forecastExplainer: "forecast_explainer",
  guardianNote: "guardian_note",
  fundsRiskNote: "funds_risk_note",
  selfTest: "self_test"
};

/** The agent for a text task: the dispute letter (bilingual), or the explainer (English only). */
export function textAgent(t: TextTask): AgentSpec | undefined {
  const findings = t.findings ?? [];
  const words = t.maxWords ?? 80;
  if (t.feature === "disputeDrafter")
    return {
      agent: "disputeLetter",
      inputs: { facts: factsInput(t.facts), findings: findingsInput(findings), max_words: words },
      toJson: (item) => ({ en: item.letter_en, ...(t.bilingual === true ? { ar: item.letter_ar } : {}) })
    };
  const kind = EXPLAINER_KIND[t.feature];
  if (kind === undefined || t.bilingual === true) return undefined;
  return {
    agent: "explainer",
    inputs: { kind, task: t.task, facts: factsInput(t.facts), findings: findingsInput(findings), max_words: words },
    toJson: (item) => ({ en: item.text })
  };
}

export function textPrompt(t: TextTask): AiPrompt<TextAnswer> {
  const findings = t.findings ?? [];
  const words = t.maxWords ?? 80;
  const schema = {
    type: "OBJECT",
    properties: {
      en: str(`The English text, at most ${words} words, with {tokens} for every figure.`),
      ...(t.bilingual === true ? { ar: str("The same text in Arabic, with the same {tokens}.") } : {})
    },
    required: t.bilingual === true ? ["en", "ar"] : ["en"]
  };
  const text = [
    `Task: ${t.task}`,
    "",
    "Facts (computed by code; write each one only as its token):",
    factsBlock(t.facts),
    ...(findings.length > 0 ? ["", "Findings (computed by code):", ...findings.map((f) => `- ${f}`)] : [])
  ].join("\n");
  return {
    feature: t.feature,
    system: t.bilingual === true ? `${HOUSE}\n${HOUSE_AR}` : HOUSE,
    parts: [{ text }],
    schema,
    temperature: t.temperature ?? 0.3,
    agent: textAgent(t),
    parse: (json) => {
      const o = (json ?? {}) as { en?: unknown; ar?: unknown };
      const en = groundText(checkedText(o.en, "English text"), t.facts, findings, "en");
      const ar = t.bilingual === true ? groundText(checkedText(o.ar, "Arabic text"), t.facts, findings, "ar") : null;
      return { text: en, textAr: ar };
    }
  };
}

// ── F4 · Approval brief: sections, and a recommendation that must agree with the rules verdict ─────────────────
export type RulesVerdict = "approve" | "approve_with_note" | "hold";
export const VERDICT_LABEL: Record<RulesVerdict, string> = { approve: "Approve", approve_with_note: "Approve with note", hold: "Hold" };
export const BRIEF_KEYS = ["what", "why", "cost", "forecast", "risks", "recommendation"] as const;
export type BriefKey = (typeof BRIEF_KEYS)[number];
export type BriefAnswer = Record<BriefKey, string>;

export function approvalBriefPrompt(t: { facts: readonly Fact[]; findings: readonly string[]; verdict: RulesVerdict; hasForecast: boolean }): AiPrompt<BriefAnswer> {
  const properties = Object.fromEntries(BRIEF_KEYS.map((k) => [k, str(k === "recommendation" ? `Starts with "${VERDICT_LABEL[t.verdict]}", then what the approver should ask for, from the findings.` : `One or two sentences: ${k}.`)]));
  const text = [
    "Task: write the one-screen approval brief for the General Manager: what is asked, why, what it costs against the envelope, the forecast, the risks, and a recommendation.",
    `The rules verdict is "${VERDICT_LABEL[t.verdict]}". Your recommendation must start with exactly that verdict and may not suggest another.`,
    t.hasForecast ? "" : "There is no forecast for this plan: say so in the forecast section.",
    "",
    "Facts (computed by code; write each one only as its token):",
    factsBlock(t.facts),
    "",
    "Findings (computed by code):",
    ...t.findings.map((f) => `- ${f}`)
  ].join("\n");
  return {
    feature: "approvalBrief",
    system: HOUSE,
    parts: [{ text }],
    schema: { type: "OBJECT", properties, required: [...BRIEF_KEYS] },
    agent: {
      agent: "approvalBrief",
      inputs: { facts: factsInput(t.facts), findings: findingsInput(t.findings), verdict: VERDICT_LABEL[t.verdict], has_forecast: t.hasForecast },
      toJson: (item) => Object.fromEntries(BRIEF_KEYS.map((k) => [k, item[k]]))
    },
    parse: (json) => {
      const o = (json ?? {}) as Record<string, unknown>;
      const out = Object.fromEntries(BRIEF_KEYS.map((k) => [k, groundText(checkedText(o[k], `${k} section`), t.facts, t.findings, "en")])) as BriefAnswer;
      const label = VERDICT_LABEL[t.verdict].toLowerCase();
      const rec = out.recommendation.toLowerCase();
      // "Approve" must not read as "Approve with note" and the reverse; "Hold" must not approve.
      const agrees = rec.startsWith(label) && (t.verdict !== "approve" || !rec.startsWith("approve with note"));
      if (!agrees) throw new AiError("malformed", `The model's recommendation does not start with the rules verdict (${VERDICT_LABEL[t.verdict]}).`);
      return out;
    }
  };
}

export const briefText = (b: BriefAnswer): string => BRIEF_KEYS.map((k) => `${k[0].toUpperCase()}${k.slice(1)}: ${b[k]}`).join("\n");

/** Reads a stored brief back into its sections (the text briefText wrote); null when it does not have all six. */
export function parseBriefText(text: string): BriefAnswer | null {
  const out: Partial<BriefAnswer> = {};
  for (const line of text.split("\n")) {
    const m = /^(What|Why|Cost|Forecast|Risks|Recommendation): (.*)$/.exec(line);
    if (m !== null) out[m[1].toLowerCase() as BriefKey] = m[2];
  }
  return BRIEF_KEYS.every((k) => typeof out[k] === "string") ? (out as BriefAnswer) : null;
}

// ── F5 · Trade terms: the English clauses translated to Arabic (machine translation, checked by a person) ────────
export interface TermsClauseText {
  key: string;
  title: string;
  text: string | null;
  items: string[];
}

export function termsTranslationPrompt(clauses: readonly TermsClauseText[], partnerName: string): AiPrompt<TermsClauseText[]> {
  const source = clauses.map((c) => ({ key: c.key, title: c.title, text: c.text, items: c.items }));
  const sourceText = JSON.stringify(source);
  return {
    feature: "termsTranslator",
    system: `${HOUSE.split("\nRules:")[0]}\nTranslate trade terms from English to Modern Standard Arabic for ${partnerName}'s claims desk in the UAE. Keep every number, amount, date, reference, store, SKU and company name exactly as in the English (Latin script and Western digits). Keep the clause keys. Formal, contractual tone. Answer only with the JSON the schema describes.`,
    parts: [{ text: `Translate each clause (title, text and items):\n${sourceText}` }],
    schema: {
      type: "OBJECT",
      properties: {
        clauses: {
          type: "ARRAY",
          items: { type: "OBJECT", properties: { key: str("The clause key, unchanged."), title: str("Arabic title."), text: { type: "STRING", nullable: true, description: "Arabic text, or null when the English has none." }, items: { type: "ARRAY", items: { type: "STRING" } } }, required: ["key", "title", "items"] }
        }
      },
      required: ["clauses"]
    },
    temperature: 0.2,
    timeoutMs: AI_TIMEOUT_MS.document,
    agent: { agent: "termsTranslator", inputs: { partner_name: partnerName, clauses_json: sourceText }, toJson: termsJson },
    parse: (json) => {
      const got = (json as { clauses?: unknown })?.clauses;
      if (!Array.isArray(got)) throw new AiError("malformed", "The model's answer has no clauses.");
      const allowed = [{ key: "src", label: "source", value: sourceText }];
      return clauses.map((c) => {
        const t = got.find((x): x is Record<string, unknown> => x !== null && typeof x === "object" && (x as { key?: unknown }).key === c.key);
        if (t === undefined) throw new AiError("malformed", `The translation is missing the ${c.key} clause.`);
        const title = checkedText(t.title, `${c.key} title`);
        const text = c.text === null ? null : checkedText(t.text, `${c.key} text`);
        const items = Array.isArray(t.items) ? t.items.filter((i): i is string => typeof i === "string") : [];
        if (items.length !== c.items.length) throw new AiError("malformed", `The ${c.key} clause has ${items.length} items, not ${c.items.length}.`);
        for (const s of [title, text ?? "", ...items]) assertGrounded(s, allowed);
        return { key: c.key, title, text, items };
      });
    }
  };
}

// ── F7 · Claim document reader ────────────────────────────────────────────────────────────────────────────────
export interface ReadLine {
  lineNo: number;
  retailerRef: string;
  description: string;
  quantity: number | null;
  amount: number;
  confidence: number;
}
export interface ClaimReading {
  documentNumber: string;
  retailer: string;
  languages: string[];
  documentTotal: number;
  lines: ReadLine[];
  note: string;
}

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x.replace(/,/g, ""))) ? Number(x.replace(/,/g, "")) : null);
const clamp01 = (x: number | null) => (x === null ? 0 : Math.min(1, Math.max(0, x)));

export function claimReaderPrompt(doc: { mimeType: string; base64: string; name: string }): AiPrompt<ClaimReading> {
  const parts: Part[] = [
    { inlineData: { mimeType: doc.mimeType, data: doc.base64 } },
    {
      text: [
        `Read this retailer deduction note (${doc.name}). It may be in English, Arabic or both.`,
        "Return the header (document number, retailer, languages, document total in AED) and every claim line: line number, the retailer's reference, the English description (translate if only Arabic), quantity, amount in AED, and your confidence 0–1 for that line.",
        "Copy numbers exactly as printed. Do not add up or correct anything: code checks the totals.",
        "In `note`, one or two sentences on what the document is and anything hard to read. No dates."
      ].join("\n")
    }
  ];
  return {
    feature: "claimReader",
    system: "You read trade documents for a distributor in the UAE. You only report what the document says. All companies are fictional.",
    parts,
    schema: {
      type: "OBJECT",
      properties: {
        documentNumber: str("As printed, e.g. DN-XX-1234."),
        retailer: str("The retailer's name in English."),
        languages: { type: "ARRAY", items: { type: "STRING", enum: ["en", "ar"] } },
        documentTotal: { type: "NUMBER", description: "The document's printed total in AED." },
        lines: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              lineNo: { type: "INTEGER" },
              retailerRef: str("The retailer's reference for the line."),
              description: str("English description."),
              quantity: { type: "NUMBER", nullable: true },
              amount: { type: "NUMBER", description: "AED." },
              confidence: { type: "NUMBER", description: "0 to 1." }
            },
            required: ["lineNo", "retailerRef", "description", "amount", "confidence"]
          }
        },
        note: str("One or two sentences, no dates.")
      },
      required: ["documentNumber", "retailer", "languages", "documentTotal", "lines", "note"]
    },
    temperature: 0,
    timeoutMs: AI_TIMEOUT_MS.document,
    agent: { agent: "claimReader", inputs: {}, file: { input: "document", doc: { mimeType: doc.mimeType, base64: doc.base64, name: doc.name } }, toJson: claimReaderJson },
    parse: (json) => {
      const o = (json ?? {}) as Record<string, unknown>;
      const total = num(o.documentTotal);
      if (total === null) throw new AiError("malformed", "The model did not read a document total.");
      if (!Array.isArray(o.lines) || o.lines.length === 0) throw new AiError("malformed", "The model read no lines.");
      const lines = o.lines.map((raw, i): ReadLine => {
        const l = (raw ?? {}) as Record<string, unknown>;
        const amount = num(l.amount);
        if (amount === null) throw new AiError("malformed", `Line ${i + 1} has no amount.`);
        return { lineNo: num(l.lineNo) ?? i + 1, retailerRef: typeof l.retailerRef === "string" ? l.retailerRef.trim() : "", description: typeof l.description === "string" ? l.description.trim() : "", quantity: num(l.quantity), amount, confidence: clamp01(num(l.confidence)) };
      });
      return {
        documentNumber: typeof o.documentNumber === "string" ? o.documentNumber.trim() : "",
        retailer: typeof o.retailer === "string" ? o.retailer.trim() : "",
        languages: Array.isArray(o.languages) ? o.languages.filter((x): x is string => x === "en" || x === "ar") : [],
        documentTotal: total,
        lines,
        note: typeof o.note === "string" ? o.note.trim() : ""
      };
    }
  };
}

export interface ReadingCheck {
  linesTotal: number;
  totalsAgree: boolean;
  /** Per stored line: does the model's reading carry the same reference and amount? */
  lines: Array<{ lineNo: number; retailerRef: string; storedAmount: number; readAmount: number | null; agrees: boolean }>;
  agreeing: number;
  /** Lines the model read that match no stored line. */
  extra: number;
  /** The mean of the model's per-line confidences (the model's own report, not a computed confidence). */
  meanConfidence: number;
}

/** Code checks the reading: the lines against the document total, and each line against the claim already stored. */
export function checkReading(r: ClaimReading, stored: ReadonlyArray<{ lineNo: number; retailerRef: string; claimedAmount: number }>): ReadingCheck {
  const fils = (x: number) => Math.round(x * 100);
  const linesTotal = r.lines.reduce((a, l) => a + l.amount, 0);
  const lines = stored.map((s) => {
    const read = r.lines.find((l) => l.retailerRef.replace(/\s/g, "").toUpperCase() === s.retailerRef.toUpperCase()) ?? null;
    return { lineNo: s.lineNo, retailerRef: s.retailerRef, storedAmount: s.claimedAmount, readAmount: read?.amount ?? null, agrees: read !== null && fils(read.amount) === fils(s.claimedAmount) };
  });
  const known = new Set(stored.map((s) => s.retailerRef.toUpperCase()));
  return {
    linesTotal,
    totalsAgree: fils(linesTotal) === fils(r.documentTotal),
    lines,
    agreeing: lines.filter((l) => l.agrees).length,
    extra: r.lines.filter((l) => !known.has(l.retailerRef.replace(/\s/g, "").toUpperCase())).length,
    meanConfidence: r.lines.length === 0 ? 0 : r.lines.reduce((a, l) => a + l.confidence, 0) / r.lines.length
  };
}

const photoName = (mimeType: string): string => `shelf-photo.${mimeType === "image/png" ? "png" : "jpg"}`;

// ── F6 · Shelf photo check: the model reports what it sees; code decides the verdicts ─────────────────────────
export interface PhotoExpect {
  storeName: string;
  /** Every promoted SKU the gondola end should face. */
  skuNames: string[];
  /** The SKU whose shelf tag is checked, and its promo and regular unit prices (AED). */
  tagSkuName: string;
  promoPrice: number;
  regularPrice: number;
}
export interface PhotoObservation {
  displayPresent: boolean;
  skusSeen: string[];
  priceTagRead: number | null;
  confidence: number;
  note: string;
}

export function photoCheckPrompt(image: { mimeType: string; base64: string }, e: PhotoExpect): AiPrompt<PhotoObservation> {
  return {
    feature: "photoCheck",
    system: "You inspect shelf photos for a distributor's field team in the UAE. Report only what is visible in the image. You do not decide whether the store passes; code does. All brands are fictional.",
    parts: [
      { inlineData: { mimeType: image.mimeType, data: image.base64 } },
      {
        text: [
          `This photo should show a promotional display (a gondola end with a branded header or banner) at ${e.storeName}.`,
          `The promoted SKUs are: ${e.skuNames.join("; ")}.`,
          `Report: is a promotional display present; which of those exact SKU names are visibly faced on the shelf (copy the names from the list, only the ones you can see); and the price printed on the shelf tag for ${e.tagSkuName}, as a number in AED (null if no tag is readable).`,
          "Give your confidence 0–1 in the whole reading, and a one-sentence note of what you see. Numbers in the note are not allowed; describe, do not judge."
        ].join("\n")
      }
    ],
    schema: {
      type: "OBJECT",
      properties: {
        displayPresent: { type: "BOOLEAN" },
        skusSeen: { type: "ARRAY", items: { type: "STRING", enum: e.skuNames } },
        priceTagRead: { type: "NUMBER", nullable: true, description: `The shelf tag price for ${e.tagSkuName}, AED.` },
        confidence: { type: "NUMBER" },
        note: str("One sentence, no numbers.")
      },
      required: ["displayPresent", "skusSeen", "confidence", "note"]
    },
    temperature: 0,
    timeoutMs: AI_TIMEOUT_MS.document,
    agent: {
      agent: "shelfPhoto",
      inputs: { store_name: e.storeName, sku_names: e.skuNames.join("\n"), tag_sku_name: e.tagSkuName, check_price: true },
      file: { input: "photo", doc: { mimeType: image.mimeType, base64: image.base64, name: photoName(image.mimeType) } },
      toJson: (item) => photoJson(item, true)
    },
    parse: (json) => {
      const o = (json ?? {}) as Record<string, unknown>;
      if (typeof o.displayPresent !== "boolean") throw new AiError("malformed", "The model did not say whether a display is present.");
      const seen = Array.isArray(o.skusSeen) ? [...new Set(o.skusSeen.filter((x): x is string => typeof x === "string" && e.skuNames.includes(x)))] : [];
      const note = typeof o.note === "string" ? o.note.trim() : "";
      return { displayPresent: o.displayPresent, skusSeen: seen, priceTagRead: num(o.priceTagRead), confidence: clamp01(num(o.confidence)), note: numbersIn(note).length > 0 ? "" : note };
    }
  };
}

export type PriceReading = "promo" | "old" | "unreadable" | "other";

/** Code's reading of the tag: the promo price, the regular (old) price, or neither. */
export function priceReading(o: PhotoObservation, e: PhotoExpect): PriceReading {
  if (o.priceTagRead === null) return "unreadable";
  const f = (x: number) => Math.round(x * 100);
  if (f(o.priceTagRead) === f(e.promoPrice)) return "promo";
  if (f(o.priceTagRead) === f(e.regularPrice)) return "old";
  return "other";
}

// ── F6 on a retail partner's counter-photo (Act 3): is the display there? The model reports what it sees; code adds the
// date check; a person still confirms the display (D19), because the partner's photo carries no location. ──────────
export interface DisplayExpect {
  storeName: string;
  /** The brand's promoted range on the gondola end. */
  skuNames: string[];
}
export interface DisplayObservation {
  displayPresent: boolean;
  skusSeen: string[];
  confidence: number;
  note: string;
}

export function displayCheckPrompt(image: { mimeType: string; base64: string }, e: DisplayExpect): AiPrompt<DisplayObservation> {
  return {
    feature: "partnerPhotoCheck",
    system: "You inspect shelf photos a retailer sent as evidence to a distributor in the UAE. Report only what is visible in the image. You do not decide whether the evidence is accepted; code and a person do. All brands are fictional.",
    parts: [
      { inlineData: { mimeType: image.mimeType, data: image.base64 } },
      {
        text: [
          `The retailer says this photo shows the promotional display (a gondola end with a branded header or banner) at ${e.storeName}.`,
          e.skuNames.length > 0 ? `The promoted SKUs are: ${e.skuNames.join("; ")}.` : "",
          "Report: is a promotional display present; which of those exact SKU names are visibly faced (copy the names from the list, only the ones you can see).",
          "Give your confidence 0–1 in the whole reading, and a one-sentence note of what you see. Numbers in the note are not allowed; describe, do not judge."
        ].filter((l) => l !== "").join("\n")
      }
    ],
    schema: {
      type: "OBJECT",
      properties: {
        displayPresent: { type: "BOOLEAN" },
        skusSeen: e.skuNames.length > 0 ? { type: "ARRAY", items: { type: "STRING", enum: e.skuNames } } : { type: "ARRAY", items: { type: "STRING" } },
        confidence: { type: "NUMBER" },
        note: str("One sentence, no numbers.")
      },
      required: ["displayPresent", "skusSeen", "confidence", "note"]
    },
    temperature: 0,
    timeoutMs: AI_TIMEOUT_MS.document,
    agent: {
      agent: "shelfPhoto",
      inputs: { store_name: e.storeName, sku_names: e.skuNames.join("\n"), check_price: false },
      file: { input: "photo", doc: { mimeType: image.mimeType, base64: image.base64, name: photoName(image.mimeType) } },
      toJson: (item) => photoJson(item, false)
    },
    parse: (json) => {
      const o = (json ?? {}) as Record<string, unknown>;
      if (typeof o.displayPresent !== "boolean") throw new AiError("malformed", "The model did not say whether a display is present.");
      const seen = Array.isArray(o.skusSeen) ? [...new Set(o.skusSeen.filter((x): x is string => typeof x === "string" && e.skuNames.includes(x)))] : [];
      const note = typeof o.note === "string" ? o.note.trim() : "";
      return { displayPresent: o.displayPresent, skusSeen: seen, confidence: clamp01(num(o.confidence)), note: numbersIn(note).length > 0 ? "" : note };
    }
  };
}
