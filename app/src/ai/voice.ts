// F12 · Voice update (Act 9, final pass). The model hears a short recorded clip, or reads a typed update, and returns a
// transcript and a structured update as JSON. Code checks the answer (a fix-by time must be one the words say, and the
// note may carry no figure the words do not) and code decides what is written, only after the presenter confirms. A
// recorded clip, not Gemini Live: the audio goes inline to generateContent with the key in the header (D21).
// Pure: no window, no I/O.
import { AI_TIMEOUT_MS } from "./config";
import { GroundingError, numbersIn } from "./facts";
import { AiError, type AiPrompt, type Part } from "./gemini";

export const VOICE_ISSUES = ["price", "display", "sku", "other"] as const;
export type VoiceIssue = (typeof VOICE_ISSUES)[number];

export interface VoiceUpdate {
  /** What was said (voice) or typed (text in: the typed words themselves, never the model's copy). */
  transcript: string;
  issue: VoiceIssue | null;
  note: string;
  /** "HH:MM" on a 24-hour clock, today; null when no time was said. */
  fixBy: string | null;
}

export type VoiceInput = { audio: { mimeType: string; base64: string } } | { text: string };

export interface VoiceContext {
  storeName: string;
  promotionName: string;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const WORD_HOURS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const CLOCK = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*[:.]\s*(\d{2}))?(?:\s*o'?\s?clock)?\s*(a\.?\s?m\b\.?|p\.?\s?m\b\.?)?/g;

/**
 * Every clock time the words can mean, in minutes after midnight: "4 pm" is 960; "by 4" is 240 or 960 (am or pm not
 * said); "16:00" is 960; "noon" is 720. The model's fix-by time must be one of these.
 */
export function timesSaid(words: string): number[] {
  const t = words.toLowerCase();
  const out = new Set<number>();
  if (/\b(noon|midday)\b/.test(t)) out.add(720);
  if (/\bmidnight\b/.test(t)) out.add(0);
  for (const m of t.matchAll(CLOCK)) {
    const h = /^\d+$/.test(m[1]) ? Number(m[1]) : WORD_HOURS[m[1]];
    const min = m[2] === undefined ? 0 : Number(m[2]);
    if (h === undefined || h > 23 || min > 59) continue;
    const suffix = (m[3] ?? "").replace(/[.\s]/g, "");
    if (suffix === "pm") out.add(((h % 12) + 12) * 60 + min);
    else if (suffix === "am") out.add((h % 12) * 60 + min);
    else {
      out.add(h * 60 + min);
      if (h >= 1 && h <= 11) out.add((h + 12) * 60 + min);
    }
  }
  return [...out];
}

export const minutesOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Reads and checks the model's JSON. Throws AiError (malformed) or GroundingError (a time or figure the words do not carry). */
export function readVoiceAnswer(json: unknown, typed: string | null): VoiceUpdate {
  const o = (json ?? {}) as Record<string, unknown>;
  const transcript = typed !== null ? typed.trim() : typeof o.transcript === "string" ? o.transcript.trim() : "";
  if (transcript === "") throw new AiError("malformed", "The model heard no words in the clip.");
  const rawIssue = o.issue;
  const issue: VoiceIssue | null = rawIssue === null || rawIssue === undefined || rawIssue === "" ? null : (VOICE_ISSUES as readonly unknown[]).includes(rawIssue) ? (rawIssue as VoiceIssue) : "other";
  const note = typeof o.note === "string" ? o.note.trim() : "";
  if (note === "") throw new AiError("malformed", "The model's answer has no note.");
  let fixBy: string | null = null;
  if (typeof o.fixBy === "string" && o.fixBy.trim() !== "") {
    const f = o.fixBy.trim();
    if (!HHMM.test(f)) throw new AiError("malformed", `The model's fix-by time "${f.slice(0, 12)}" is not HH:MM.`);
    if (!timesSaid(transcript).includes(minutesOf(f))) throw new GroundingError(`the model gave a fix-by time the words do not say (${f})`);
    fixBy = f;
  }
  const allowed = new Set([...numbersIn(transcript), ...(fixBy === null ? [] : numbersIn(fixBy))]);
  const stray = numbersIn(note).filter((n) => !allowed.has(n));
  if (stray.length > 0) throw new GroundingError(`the model wrote ${stray.length === 1 ? "a number" : "numbers"} the words do not say (${[...new Set(stray)].slice(0, 3).join(", ")})`);
  return { transcript, issue, note, fixBy };
}

export function voiceUpdatePrompt(input: VoiceInput, ctx: VoiceContext): AiPrompt<VoiceUpdate> {
  const typed = "text" in input ? input.text : null;
  const ask = [
    `Visit: ${ctx.storeName}, promotion ${ctx.promotionName}.`,
    typed !== null
      ? `The merchandiser typed this update:\n"""${typed.trim()}"""\nRepeat it unchanged as the transcript.`
      : "The audio is the merchandiser's spoken update, in English or Arabic. Transcribe exactly what is said (Arabic in Arabic script).",
    "Then structure it:",
    "- issue: price (a price tag or shelf price is wrong or missing), display (the display, gondola end, header or banner), sku (promoted products missing, out of stock or not faced), other (any other problem), or null when no problem is reported.",
    "- note: one short sentence for Trade Marketing on what is wrong and who will fix it, in English.",
    "- fixBy: the time the speaker says it will be fixed, as HH:MM on a 24-hour clock (4 pm is 16:00); null when no time is said. Never guess a time."
  ].join("\n");
  const parts: Part[] = "audio" in input ? [{ inlineData: { mimeType: input.audio.mimeType, data: input.audio.base64 } }, { text: ask }] : [{ text: ask }];
  return {
    feature: "voiceUpdate",
    system: [
      "You take field updates from a merchandiser of Crescent Bay Distribution, a distributor in the UAE. All companies and people are fictional.",
      "You transcribe and structure what is said. You never decide what is written: code does, after the merchandiser confirms.",
      "Report only what was said: add no causes, people, products or times. Numbers in the note only where the speaker said them.",
      "Answer only with the JSON the schema describes."
    ].join("\n"),
    parts,
    schema: {
      type: "OBJECT",
      properties: {
        transcript: { type: "STRING", description: typed !== null ? "The typed update, unchanged." : "Exactly what was said." },
        issue: { type: "STRING", enum: [...VOICE_ISSUES], nullable: true, description: "The kind of problem, or null when none is reported." },
        note: { type: "STRING", description: "One short sentence in English." },
        fixBy: { type: "STRING", nullable: true, description: "HH:MM, 24-hour clock, or null." }
      },
      required: ["transcript", "issue", "note", "fixBy"]
    },
    temperature: 0,
    timeoutMs: typed !== null ? AI_TIMEOUT_MS.text : AI_TIMEOUT_MS.audio,
    parse: (json) => readVoiceAnswer(json, typed)
  };
}

/** 16-bit mono PCM WAV (RIFF) from samples in [-1, 1]: the format the recorder sends, one Gemini reads inline. */
export function encodeWav16(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return bytes;
}
