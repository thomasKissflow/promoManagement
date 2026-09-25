// Which services the app runs on (Phase 6). Pure, so the rule is unit tested:
//   ?data=demo            → demo, always (the fallback, and what tests use)
//   ?data=kf in a frame   → Kissflow through the SDK (the URL wins over the presenter's stored choice)
//   inside a frame        → Kissflow through the SDK (the Custom UI iframe; the SDK handshake confirms it), unless the
//                           presenter chose Rehearsal: then the demo services on the local seed, labelled as such
//   ?data=kf in dev       → Kissflow through the dev server's /kf-proxy (keys stay server-side)
//   ?data=kf in a build   → the SDK (outside Kissflow it fails fast and the loading screen offers demo data)
//   anything else         → demo
import { readStored, writeStored } from "@/lib/storage";

export type DataSource = { kind: "demo"; why: string; rehearsal?: boolean } | { kind: "sdk"; why: string } | { kind: "proxy"; why: string };

/**
 * The presenter's data choice inside Kissflow. Live Kissflow data is single-use (nothing there is ever deleted, so a
 * demo walked on it cannot be walked again the same way); Rehearsal runs the same app on the local demo seed, which
 * Reset restores. Kissflow is the default.
 */
export type DataPreference = "kissflow" | "rehearsal";
export const DATA_PREFERENCE_KEY = "pg.dataSource";

export const DATA_PREFERENCE_LABEL: Record<DataPreference, string> = { kissflow: "Kissflow (live)", rehearsal: "Rehearsal (local demo data)" };

export function parsePreference(stored: string | null): DataPreference {
  return stored === "rehearsal" ? "rehearsal" : "kissflow";
}

export function readPreference(): DataPreference {
  return parsePreference(readStored(DATA_PREFERENCE_KEY));
}

export function writePreference(p: DataPreference): void {
  writeStored(DATA_PREFERENCE_KEY, p);
}

/** The ?data= override in the address, if any (it always wins over the stored choice). */
export function urlOverride(search: string): "demo" | "kf" | null {
  const data = new URLSearchParams(search).get("data");
  return data === "demo" || data === "kf" ? data : null;
}

export function chooseDataSource(env: { search: string; inFrame: boolean; dev: boolean; preference?: DataPreference }): DataSource {
  const data = urlOverride(env.search);
  if (data === "demo") return { kind: "demo", why: "?data=demo" };
  if (env.inFrame && data === null && env.preference === "rehearsal") return { kind: "demo", why: "Rehearsal chosen by the presenter", rehearsal: true };
  if (env.inFrame) return { kind: "sdk", why: "running inside a frame (Kissflow Custom UI)" };
  if (data === "kf") return env.dev ? { kind: "proxy", why: "?data=kf with the dev proxy" } : { kind: "sdk", why: "?data=kf" };
  return { kind: "demo", why: "standalone page" };
}

export function inFrameNow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** The browser's answer, or demo when there is no browser (unit tests render with explicit services anyway). */
export function currentDataSource(preference: DataPreference = readPreference()): DataSource {
  if (typeof window === "undefined") return { kind: "demo", why: "no browser" };
  return chooseDataSource({ search: window.location.search, inFrame: inFrameNow(), dev: import.meta.env.DEV, preference });
}

/** What the presenter's data switch shows as chosen: the data this page actually runs on. */
export function effectivePreference(source: DataSource): DataPreference {
  return source.kind === "demo" ? "rehearsal" : "kissflow";
}

/**
 * How the switch applies a choice. Inside Kissflow the stored choice decides, so a ?data= override is dropped from the
 * address; outside Kissflow (dev) the address decides: ?data=kf for live data through the dev proxy, none for the demo.
 * `reload` is true when only a reload applies it (the address is unchanged).
 */
export function planSwitch(href: string, inFrame: boolean, next: DataPreference): { url: string; reload: boolean } {
  const u = new URL(href);
  if (inFrame || next === "rehearsal") u.searchParams.delete("data");
  else u.searchParams.set("data", "kf");
  const url = u.toString();
  return { url, reload: url === href };
}

/** Saves the choice and reloads onto it (the provider picks the services once, at load). */
export function applyPreference(next: DataPreference): void {
  writePreference(next);
  const plan = planSwitch(window.location.href, inFrameNow(), next);
  if (plan.reload) window.location.reload();
  else window.location.replace(plan.url);
}
