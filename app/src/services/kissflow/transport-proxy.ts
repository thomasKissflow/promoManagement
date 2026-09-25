// Local development and the kf:check script: Kissflow REST through the Vite dev server's /kf-proxy middleware
// (vite/kf-proxy.ts). The middleware holds the .env keys and adds them server-side; nothing secret is ever in this
// module, in the request, or in the built bundle. The built zip never takes this path (the middleware exists only
// under `vite` serve).
import type { FlowDef } from "./flows";
import { pageAll, rowsOf, totalOf, traced, type CallTrace, type KfRow, type KfTransport, type TransportStatus } from "./transport";

/** What the middleware says about itself at /kf-proxy/__status. No key, ever. */
export interface ProxyStatus {
  configured: boolean;
  host: string | null;
  accountId: string | null;
  appId: string | null;
  writes: boolean;
}

/** Process list views: an API user sees its items in every state through "my items" (the seeding runner creates them). */
const PROCESS_VIEWS = ["draft", "inprogress", "completed", "rejected", "withdrawn"] as const;

export async function connectProxy(opts: { base?: string; fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<KfTransport> {
  const base = `${opts.base ?? ""}/kf-proxy`;
  const f = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const trace: CallTrace[] = [];

  async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
    const res = await f(`${base}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const textBody = await res.text();
    let parsed: unknown = textBody;
    try {
      parsed = JSON.parse(textBody);
    } catch {
      // not JSON (an HTML error page): keep the text for the message
    }
    if (!res.ok) {
      const o = (parsed !== null && typeof parsed === "object" ? parsed : {}) as { error_code?: string; message?: string; error?: string };
      throw new Error(`${res.status} ${o.error_code ?? ""} ${o.message ?? o.error ?? String(textBody).slice(0, 160)}`.replace(/\s+/g, " ").trim());
    }
    return parsed;
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 4000);
  let st: ProxyStatus;
  try {
    const r = await f(`${base}/__status`, { signal: ctl.signal });
    if (!r.ok) throw new Error(`the dev proxy answered ${r.status}`);
    st = (await r.json()) as ProxyStatus;
  } catch (e) {
    throw new Error(`The Kissflow dev proxy is not running (${e instanceof Error ? e.message : String(e)}). Start the app with \`npm run dev\`.`);
  } finally {
    clearTimeout(timer);
  }
  if (!st.configured) throw new Error("The Kissflow dev proxy has no keys: add KF_DOMAIN, KF_ACCOUNT_ID, KF_APP_ID, KF_ACCESS_KEY_ID and KF_ACCESS_KEY_SECRET to the project .env.");

  async function listAll(flow: FlowDef, list: { pageSize: number; onPage?: (n: number) => void }): Promise<KfRow[]> {
    const q = (page: number) => `page_size=${list.pageSize}&page_number=${page}`;
    if (flow.family === "form")
      return pageAll((page) => traced(trace, `${flow.name} p${page}`, async () => {
        const r = await call("POST", `/form/2/{acc}/${flow.id}/allitems/list?${q(page)}`, {});
        return { rows: rowsOf(r), total: totalOf(r) };
      }, (r) => r.rows.length), list);
    if (flow.family === "case")
      return pageAll((page) => traced(trace, `${flow.name} p${page}`, async () => rowsOf(await call("GET", `/case/2/{acc}/${flow.id}/list?${q(page)}`)), (r) => r.length), list);
    // Process: every state, with the columns the inverse reads (the default view drops most of them).
    const byId = new Map<string, KfRow>();
    const body = { Columns: (flow.columns ?? []).map((Id) => ({ Id })) };
    for (const view of PROCESS_VIEWS) {
      const rows = await pageAll(
        (page) => traced(trace, `${flow.name} ${view} p${page}`, async () => rowsOf(await call("POST", `/process/2/{acc}/${flow.id}/myitems/${view}?apply_preference=false&${q(page)}`, body)), (r) => r.length),
        { pageSize: list.pageSize }
      );
      for (const r of rows) byId.set(r._id, { ...byId.get(r._id), ...r });
      list.onPage?.(byId.size);
    }
    return [...byId.values()];
  }

  return {
    kind: "proxy",
    trace,
    listAll,
    api: (method, path, body) => traced(trace, `${method} ${path.split("?")[0]}`, () => call(method, path, body)),
    status: (): TransportStatus => ({
      kind: "proxy",
      label: "Dev proxy /kf-proxy (Kissflow API key held by the dev server)",
      user: null,
      accountId: st.accountId,
      appId: st.appId,
      facts: { host: st.host ?? "", writes: st.writes ? "allowed (KF_PROXY_WRITES=1)" : "blocked (reads only)" }
    })
  };
}
