// Which services the app runs on (Phase 6). Pure, so the rule is unit tested:
//   ?data=demo            → demo, always (the fallback, and what tests use)
//   inside a frame        → Kissflow through the SDK (the Custom UI iframe; the SDK handshake confirms it)
//   ?data=kf in dev       → Kissflow through the dev server's /kf-proxy (keys stay server-side)
//   ?data=kf in a build   → the SDK (outside Kissflow it fails fast and the loading screen offers demo data)
//   anything else         → demo
export type DataSource = { kind: "demo"; why: string } | { kind: "sdk"; why: string } | { kind: "proxy"; why: string };

export function chooseDataSource(env: { search: string; inFrame: boolean; dev: boolean }): DataSource {
  const data = new URLSearchParams(env.search).get("data");
  if (data === "demo") return { kind: "demo", why: "?data=demo" };
  if (env.inFrame) return { kind: "sdk", why: "running inside a frame (Kissflow Custom UI)" };
  if (data === "kf") return env.dev ? { kind: "proxy", why: "?data=kf with the dev proxy" } : { kind: "sdk", why: "?data=kf" };
  return { kind: "demo", why: "standalone page" };
}

/** The browser's answer, or demo when there is no browser (unit tests render with explicit services anyway). */
export function currentDataSource(): DataSource {
  if (typeof window === "undefined") return { kind: "demo", why: "no browser" };
  let inFrame: boolean;
  try {
    inFrame = window.self !== window.top;
  } catch {
    inFrame = true;
  }
  return chooseDataSource({ search: window.location.search, inFrame, dev: import.meta.env.DEV });
}
