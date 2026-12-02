// How this page reaches the Kissflow Custom Agents (agents.ts). Inside Kissflow: kf.api and kf.client.uploadFile, as the
// signed-in user (the host frame holds the session; no key anywhere). In local development, only when
// VITE_PG_AI_AGENTS=1: the Vite dev proxy (vite/kf-proxy.ts), which adds the .env access keys server-side. Otherwise
// null, and the features use Gemini exactly as before (tests and Playwright never reach Kissflow).
import { initKf } from "@/services/kissflow/sdkInit";
import { inFrame } from "@/services/kissflow/transport-sdk";
import { base64ToFile, restAgentTransport, uploadedFrom, type AgentFile, type AgentTransport, type UploadedFile } from "./agents";
import { bytesToBase64 } from "./files";

const AGENT_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);

/**
 * The agents read PDF, PNG and JPG only. A phone photo in another format (HEIC, WebP) is redrawn as a JPEG in the
 * browser first; anything else is sent as it is and the agent says why it cannot read it.
 */
async function forAgent(doc: AgentFile): Promise<AgentFile> {
  if (AGENT_TYPES.has(doc.mimeType) || !doc.mimeType.startsWith("image/")) return doc;
  const bitmap = await createImageBitmap(base64ToFile(doc));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  if (blob === null) return doc;
  return { mimeType: "image/jpeg", base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())), name: doc.name.replace(/\.[^.]+$/, "") + ".jpg" };
}

interface KfWithClient {
  app: { _id?: string };
  account: { _id: string };
  api(url: string, args?: object): Promise<unknown>;
  client?: { uploadFile?(file: File, fileName?: string): Promise<unknown> };
}

async function sdkAgents(): Promise<AgentTransport | null> {
  const kf = (await initKf()) as unknown as KfWithClient;
  const appId = kf.app._id;
  if (appId === undefined || appId === "") return null;
  const acc = kf.account._id;
  return restAgentTransport(
    "Kissflow agents (SDK)",
    appId,
    async (method, path, body) => {
      const url = `${path.replaceAll("{acc}", acc)}?_application_id=${appId}`;
      // The host honours a JSON-string body with a Content-Type header (transport-sdk.ts, CAFM D55).
      const args = method === "GET" ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) };
      return kf.api(url, args);
    },
    async (given: AgentFile): Promise<UploadedFile> => {
      if (typeof kf.client?.uploadFile !== "function") throw new Error("this Kissflow SDK cannot upload files");
      const doc = await forAgent(given);
      const r = await kf.client.uploadFile(base64ToFile(doc), doc.name);
      if (r === null || r === undefined) throw new Error("Kissflow refused the upload");
      return uploadedFrom(r, doc);
    }
  );
}

async function proxyAgents(): Promise<AgentTransport | null> {
  const st = (await (await fetch("/kf-proxy/__status")).json()) as { configured?: boolean; appId?: string | null };
  if (st.configured !== true || typeof st.appId !== "string") return null;
  const json = async (r: Response): Promise<unknown> => {
    const text = await r.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep the text
    }
    if (!r.ok) throw new Error(typeof parsed === "object" && parsed !== null && "en_message" in parsed ? String((parsed as { en_message: unknown }).en_message) : `the dev proxy answered ${r.status}`);
    return parsed;
  };
  return restAgentTransport(
    "Kissflow agents (dev proxy)",
    st.appId,
    async (method, path, body) => json(await fetch(`/kf-proxy${path}`, { method, headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) })),
    async (doc) => (await json(await fetch("/kf-proxy/__upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(await forAgent(doc)) }))) as UploadedFile
  );
}

let pending: Promise<AgentTransport | null> | null = null;

/** The agent transport for this page, or null when the agents are out of reach (then Gemini answers). Asked once. */
export function agentTransport(): Promise<AgentTransport | null> {
  if (pending !== null) return pending;
  const want = import.meta.env.DEV ? import.meta.env.VITE_PG_AI_AGENTS === "1" : inFrame();
  pending = !want ? Promise.resolve(null) : (import.meta.env.DEV ? proxyAgents() : sdkAgents()).catch(() => null);
  return pending;
}
