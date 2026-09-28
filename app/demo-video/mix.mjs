// Lays the narration clips (and Joel's voice note) on one 24 kHz mono track at the times the recorder logged
// (out/audio.json), writes out/soundtrack.wav, then AAC via macOS afconvert (out/soundtrack.m4a).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "out");
const RATE = 24_000;
const { duration, clips } = JSON.parse(readFileSync(path.join(OUT, "audio.json"), "utf8"));
const total = Math.ceil(duration * RATE);
const mix = new Float32Array(total);
for (const c of clips) {
  const wav = readFileSync(path.join(HERE, "voice", c.clip));
  const pcm = wav.subarray(44);
  const at = Math.round(c.t * RATE);
  for (let i = 0; i < pcm.length / 2 && at + i < total; i += 1) mix[at + i] += pcm.readInt16LE(i * 2) / 32768;
}
const out = Buffer.alloc(44 + total * 2);
out.write("RIFF", 0); out.writeUInt32LE(36 + total * 2, 4); out.write("WAVE", 8); out.write("fmt ", 12);
out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28);
out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(total * 2, 40);
for (let i = 0; i < total; i += 1) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix[i] * 0.95)) * 32767), 44 + i * 2);
writeFileSync(path.join(OUT, "soundtrack.wav"), out);
execFileSync("afconvert", ["-f", "m4af", "-d", "aac@48000", "-b", "128000", path.join(OUT, "soundtrack.wav"), path.join(OUT, "soundtrack.m4a")]);
console.log(`soundtrack ${(total / RATE).toFixed(1)}s, ${clips.length} clips`);
