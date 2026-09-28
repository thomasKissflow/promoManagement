// The Capture screen's mic (Act 9, F12): records one short clip with MediaRecorder (getUserMedia for the mic) and hands
// it over as 16 kHz mono WAV, a format Gemini reads inline. A recorded clip, not a live stream: Gemini Live is out of
// scope, and a clip keeps the key in the request header (D21). Nothing leaves the phone until the clip is sent.
import { useCallback, useEffect, useRef, useState } from "react";
import { bytesToBase64 } from "@/ai/files";
import { encodeWav16 } from "@/ai/voice";

export type ClipState = "idle" | "asking" | "recording" | "encoding";
export interface Clip {
  mimeType: string;
  base64: string;
  ms: number;
}

/** A clip stops by itself after this long: an update is a sentence or two. */
export const MAX_CLIP_MS = 20_000;
const RATE = 16_000;

export function micSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined";
}

function pickMime(): string | undefined {
  for (const m of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"]) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return undefined;
}

/** Decodes the recorder's clip and resamples it to 16 kHz mono WAV; falls back to the clip as recorded. */
async function toWav(blob: Blob): Promise<{ mimeType: string; base64: string }> {
  const raw = new Uint8Array(await blob.arrayBuffer());
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (Ctx !== undefined && typeof OfflineAudioContext !== "undefined") {
    const ctx = new Ctx();
    try {
      const decoded = await ctx.decodeAudioData(raw.slice().buffer);
      const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE);
      const src = off.createBufferSource();
      src.buffer = decoded;
      src.connect(off.destination);
      src.start();
      const mono = await off.startRendering();
      return { mimeType: "audio/wav", base64: bytesToBase64(encodeWav16(mono.getChannelData(0), RATE)) };
    } catch {
      // Not decodable here: send the clip as recorded.
    } finally {
      void ctx.close();
    }
  }
  return { mimeType: (blob.type || "audio/webm").split(";")[0], base64: bytesToBase64(raw) };
}

function micError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "The microphone is not allowed on this device. Type the update instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found. Type the update instead.";
  return "The microphone could not start. Type the update instead.";
}

export function useVoiceClip(onClip: (clip: Clip) => void) {
  const [state, setState] = useState<ClipState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; started: number; timer: number; tick: number } | null>(null);
  const cb = useRef(onClip);
  cb.current = onClip;

  const release = useCallback(() => {
    const r = rec.current;
    if (r === null) return;
    window.clearTimeout(r.timer);
    window.clearInterval(r.tick);
    r.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  }, []);

  const stop = useCallback(() => {
    const r = rec.current;
    if (r !== null && r.recorder.state === "recording") r.recorder.stop();
  }, []);

  const start = useCallback(async () => {
    if (rec.current !== null || !micSupported()) return;
    setError(null);
    setState("asking");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      setError(micError(e));
      setState("idle");
      return;
    }
    const mime = pickMime();
    const recorder = new MediaRecorder(stream, mime !== undefined ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => void (e.data.size > 0 && chunks.push(e.data));
    recorder.onstop = () => {
      const ms = performance.now() - (rec.current?.started ?? performance.now());
      release();
      setState("encoding");
      void toWav(new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" }))
        .then((audio) => (ms < 400 || chunks.length === 0 ? setError("The clip was too short. Hold on a moment longer, or type the update.") : cb.current({ ...audio, ms })))
        .catch(() => setError("The clip could not be read. Type the update instead."))
        .finally(() => setState("idle"));
    };
    const started = performance.now(); // monotonic: a clip's length never follows a wall-clock jump
    rec.current = { recorder, stream, started, timer: window.setTimeout(stop, MAX_CLIP_MS), tick: window.setInterval(() => setElapsed(performance.now() - started), 250) };
    setElapsed(0);
    recorder.start();
    setState("recording");
  }, [release, stop]);

  useEffect(() => release, [release]);
  return { state, error, elapsed, start: () => void start(), stop, supported: micSupported(), clearError: () => setError(null) };
}
