// Generates the v2 narration with Gemini text-to-speech (narration.json; Joel's voice note only if narration.json has a joel block), as 24 kHz mono WAVs in
// voice/, plus voice/durations.json for the recorder. Re-uses a clip whose text and voice have not changed.
// The key comes from the project's .env (GEMINI_API_KEY), sent in the x-goog-api-key header, never printed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VOICE = path.join(HERE, "voice");
mkdirSync(VOICE, { recursive: true });
const env = readFileSync(path.resolve(HERE, "../../.env"), "utf8");
const KEY = (/^GEMINI_API_KEY=(.*)$/m.exec(env)?.[1] ?? "").trim().replace(/^"|"$/g, "");
if (KEY === "") throw new Error("GEMINI_API_KEY is not in .env");
const cfg = JSON.parse(readFileSync(path.join(HERE, "narration.json"), "utf8"));
const RATE = 24_000;

function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function speak(text, voice) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } }
      })
    });
    const j = await res.json();
    const data = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
    if (res.ok && data !== undefined) return pcmOf(Buffer.from(data.data, "base64"));
    console.log(`  retry ${attempt}: ${res.status} ${JSON.stringify(j.error?.message ?? j).slice(0, 160)}`);
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
  throw new Error(`TTS failed for: ${text.slice(0, 40)}`);
}

/** The model answers with a WAV file (or raw 24 kHz PCM): returns the 16-bit mono samples, checking the rate. */
function pcmOf(buf) {
  if (buf.subarray(0, 4).toString() !== "RIFF") return buf;
  const rate = buf.readUInt32LE(24), bits = buf.readUInt16LE(34), channels = buf.readUInt16LE(22);
  if (rate !== RATE || bits !== 16 || channels !== 1) throw new Error(`unexpected audio: ${rate} Hz, ${bits}-bit, ${channels} ch`);
  let i = 12;
  while (i + 8 <= buf.length) {
    const id = buf.subarray(i, i + 4).toString(), size = buf.readUInt32LE(i + 4);
    if (id === "data") return buf.subarray(i + 8, Math.min(buf.length, i + 8 + size));
    i += 8 + size;
  }
  throw new Error("no data chunk");
}

/** Trims leading/trailing near-silence so each clip starts on its first word. */
function trim(pcm) {
  const n = pcm.length / 2, level = 350;
  let a = 0, b = n - 1;
  while (a < n && Math.abs(pcm.readInt16LE(a * 2)) < level) a += 1;
  while (b > a && Math.abs(pcm.readInt16LE(b * 2)) < level) b -= 1;
  const pad = Math.round(RATE * 0.05);
  return pcm.subarray(Math.max(0, a - pad) * 2, Math.min(n, b + pad) * 2);
}

const durations = {};
const jobs = cfg.beats.map((b) => ({ id: b.id, text: b.text, voice: cfg.narrator.voice }));
if (cfg.joel !== undefined) jobs.push({ id: "joel", text: cfg.joel.text, voice: cfg.joel.voice });
const cachePath = path.join(VOICE, "cache.json");
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : {};
for (const job of jobs) {
  const key = `${cfg.model}|${job.voice}|${job.text}`;
  const file = path.join(VOICE, `${job.id}.wav`);
  if (cache[job.id] !== key || !existsSync(file)) {
    const pcm = trim(await speak(job.text, job.voice));
    writeFileSync(file, wav(pcm));
    cache[job.id] = key;
    writeFileSync(cachePath, JSON.stringify(cache, null, 1));
  }
  const bytes = readFileSync(file).length - 44;
  durations[job.id] = +(bytes / 2 / RATE).toFixed(3);
  console.log(`${job.id.padEnd(18)} ${durations[job.id].toFixed(1)}s`);
}
writeFileSync(path.join(VOICE, "durations.json"), JSON.stringify(durations, null, 1));
console.log(`total narration ${Object.entries(durations).filter(([k]) => k !== "joel").reduce((a, [, v]) => a + v, 0).toFixed(1)}s`);
