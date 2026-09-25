// Gemini configuration for the AI features (Phase 7, D23). Pure: no key, no window, no I/O.
//
// Model: chosen from the ListModels endpoint on 25 Sep 2026 (D23). `gemini-3.8-flash` is the newest stable
// Flash-class model listed for generateContent (text, image and PDF input, JSON schema output). Prices are Google's
// paid-tier list prices for that model through 31 Dec 2026 (they double from 1 Jan 2027); thinking tokens bill as output.

export const AI_MODEL = "gemini-3.8-flash";
export const AI_API_VERSION = "v1beta";
export const AI_PRICE_USD_PER_MTOK = { input: 0.75, output: 3.75 } as const;
/** Thinking depth: "low" keeps latency near 2 s; "minimal" is refused by this model (probe, 25 Sep). */
export const AI_THINKING_LEVEL = "low";
export const AI_TIMEOUT_MS = { text: 30_000, document: 60_000, audio: 60_000 } as const;
/** The dev and test proxy (Vite middleware): it adds the key server-side, so the browser never holds it. */
export const AI_PROXY_BASE = "/ai-proxy";

export type AiFeature =
  | "claimReader"
  | "matchExplainer"
  | "disputeDrafter"
  | "packNarrative"
  | "reviewVerdict"
  | "nextCycleRationale"
  | "approvalBrief"
  | "termsTranslator"
  | "photoCheck"
  | "forecastExplainer"
  | "guardianNote"
  | "fundsRiskNote"
  | "partnerPhotoCheck"
  | "voiceUpdate"
  | "copilot"
  | "selfTest";

export interface AiFeatureInfo {
  key: AiFeature;
  label: string;
  /** Where it shows in the storyline. */
  where: string;
  /** F-number in product/AI-CATALOGUE.md. */
  catalogue: string;
}

/** In storyline order (Phase 7, then the final pass: F1, G6, F2, the partner photo check and voice). */
export const AI_FEATURES: readonly AiFeatureInfo[] = [
  { key: "claimReader", label: "Claim document reader", where: "Act 2 · claim record", catalogue: "F7" },
  { key: "matchExplainer", label: "Why a line did not match", where: "Act 2 · claim record", catalogue: "F8" },
  { key: "disputeDrafter", label: "Bilingual dispute letter", where: "Act 2–3 · draft dispute", catalogue: "F9" },
  { key: "partnerPhotoCheck", label: "Photo check on partner photos", where: "Act 3 · partner reply and dispute", catalogue: "F6" },
  { key: "packNarrative", label: "Claim pack narrative", where: "Act 4 · claim pack", catalogue: "G4" },
  { key: "reviewVerdict", label: "Review verdict", where: "Act 5 · reviews", catalogue: "F10" },
  { key: "nextCycleRationale", label: "Next-cycle rationale", where: "Act 5–6 · workspace and builder", catalogue: "G5" },
  { key: "forecastExplainer", label: "Why this forecast range", where: "Act 6 · builder forecast", catalogue: "F1" },
  { key: "guardianNote", label: "Budget Guardian's explanation", where: "Act 6–7 · budget check and funds", catalogue: "G6" },
  { key: "fundsRiskNote", label: "Funds risk explanation", where: "Act 7 · funds approval", catalogue: "F2" },
  { key: "approvalBrief", label: "Approval brief", where: "Act 7 · decisions", catalogue: "F4" },
  { key: "termsTranslator", label: "Trade terms in Arabic", where: "Act 8 · terms", catalogue: "F5" },
  { key: "photoCheck", label: "Shelf photo check", where: "Act 9 · field capture", catalogue: "F6" },
  { key: "voiceUpdate", label: "Voice update", where: "Act 9 · field capture", catalogue: "F12" },
  { key: "copilot", label: "Copilot (Ask)", where: "Act 1 · Ask panel, every role", catalogue: "F11" },
  { key: "selfTest", label: "Self-test", where: "Admin · AI settings", catalogue: "—" }
];

export function costUsd(inputTokens: number, outputTokens: number): number {
  return (inputTokens * AI_PRICE_USD_PER_MTOK.input + outputTokens * AI_PRICE_USD_PER_MTOK.output) / 1_000_000;
}
