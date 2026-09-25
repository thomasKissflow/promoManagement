// Code computes, AI explains (D12, D18): the model never types a figure. It writes {key} tokens for the facts code
// computed, code fills them in, and a grounding check refuses any number the facts do not contain.
import { formatAed } from "@/lib/format";

export interface Fact {
  key: string;
  label: string;
  value: string;
  /** The value inside Arabic text, when it differs (amounts read "36,000 درهم"). */
  valueAr?: string;
}

export const fact = (key: string, label: string, value: string | number): Fact => ({ key, label, value: typeof value === "number" ? value.toLocaleString("en-US") : value });

/** An AED amount, formatted by formatAed (fils only when the amount has them). */
export function aedFact(key: string, label: string, amount: number): Fact {
  const v = formatAed(amount, { fils: true });
  return { key, label, value: v, valueAr: `${v.replace(/^AED\s*/, "")} درهم` };
}

/** The facts as the prompt lists them: one per line, token first. */
export function factsBlock(facts: readonly Fact[]): string {
  return facts.map((f) => `{${f.key}} = ${f.value}  (${f.label})`).join("\n");
}

const TOKEN = /\{([a-zA-Z][\w]*)\}/g;

/** Replaces {key} tokens with the facts' values. Throws on a token that names no fact (the model made it up). */
export function fillTokens(text: string, facts: readonly Fact[], lang: "en" | "ar" = "en"): string {
  const byKey = new Map(facts.map((f) => [f.key, f]));
  return text.replace(TOKEN, (_, key: string) => {
    const f = byKey.get(key);
    if (f === undefined) throw new GroundingError(`the model used an unknown token {${key}}`);
    return lang === "ar" ? (f.valueAr ?? f.value) : f.value;
  });
}

export class GroundingError extends Error {
  override name = "GroundingError";
}

const ARABIC_DIGITS: Record<string, string> = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9", "٬": ",", "٫": "." };

/** Every number in a text, normalised: Arabic-Indic digits to Western, thousands separators dropped. */
export function numbersIn(text: string): string[] {
  const western = text.replace(/[٠-٩۰-۹٬٫]/g, (d) => ARABIC_DIGITS[d] ?? d);
  return (western.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => {
    const plain = n.replace(/,(?=\d{3}(?:\D|$))/g, "");
    const x = Number(plain.replace(/,/g, "."));
    return Number.isFinite(x) ? String(x) : plain;
  });
}

/**
 * Refuses a text that carries a number the facts do not: the model typed a figure itself. List numbering at the start
 * of a line ("1. ", "2) ") is allowed; everything else must appear in a fact's value.
 */
export function assertGrounded(text: string, facts: readonly Fact[]): void {
  const allowed = new Set(facts.flatMap((f) => [...numbersIn(f.value), ...numbersIn(f.valueAr ?? "")]));
  const body = text.replace(/^\s*\d{1,2}[.)]\s/gm, "");
  const stray = numbersIn(body).filter((n) => !allowed.has(n));
  if (stray.length > 0) throw new GroundingError(`the model wrote ${stray.length === 1 ? "a number" : "numbers"} not in the computed facts (${[...new Set(stray)].slice(0, 3).join(", ")})`);
}

/** A stable key for a set of facts: a stored live text is reused only while the facts it was written from still hold. */
export function factsKey(parts: ReadonlyArray<string | readonly Fact[]>): string {
  const s = JSON.stringify(parts);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
