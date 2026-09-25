// One SDK handshake per page, shared by the presenter probe (session) and the Kissflow services (transport-sdk), so
// the host frame is asked once. A failed handshake is forgotten, so Retry on the loading screen asks again.
import { describeError } from "./transport";
import type { KfSdk } from "./transport-sdk";

let pending: Promise<KfSdk> | null = null;

export function initKf(timeoutMs = 8000): Promise<KfSdk> {
  if (pending !== null) return pending;
  const p = (async () => {
    // Loaded only here: the SDK registers a host message listener on import, which the demo does not need.
    const sdk = (await import("@kissflow/lowcode-client-sdk")).default as unknown as { initialize(): Promise<KfSdk> };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`The Kissflow SDK did not answer within ${timeoutMs / 1000} s (is this page inside Kissflow?)`)), timeoutMs);
    });
    try {
      return await Promise.race([sdk.initialize(), timeout]);
    } catch (e) {
      throw new Error(typeof e === "string" ? e : describeError(e));
    } finally {
      clearTimeout(timer);
    }
  })();
  pending = p;
  p.catch(() => {
    if (pending === p) pending = null;
  });
  return p;
}

/**
 * The dev-runtime signal for presenter mode inside Kissflow (master.md §6.7): kf.app.getRoles() resolves only in a
 * builder or developer session and throws, or is absent, in a published page for a real login. Read-only; false on any
 * doubt (no SDK, a refusal, or no answer within the timeout).
 */
export async function isDevRuntime(timeoutMs = 4000): Promise<boolean> {
  try {
    const kf = await initKf();
    const app = kf.app as unknown as { getRoles?: () => Promise<unknown> };
    if (typeof app.getRoles !== "function") return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("no answer")), timeoutMs);
    });
    try {
      const roles = await Promise.race([app.getRoles(), timeout]);
      return roles !== undefined && roles !== null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}
