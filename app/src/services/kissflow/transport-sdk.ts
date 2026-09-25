// Inside Kissflow (the Custom UI iframe): the SDK, as the signed-in user. Conventions carried from CAFM (sdk.ts, D55):
// the account id comes from kf.account at runtime, REST goes through kf.api (never fetch: the Kissflow session cookie
// never reaches the iframe), and dataform lists come from the SDK handle, which carries every field.
//
// kf.api body encoding: @kissflow/lowcode-client-sdk 1.0.49 posts { url, args } to the host frame unchanged
// (postMessage; kfsdk.es.js `api(url, args)`), so any serialisation happens in the host, not in the SDK. CAFM D55
// verified live on 22 Sep that the host honours a JSON-string body with a Content-Type header and ignores an object;
// master.md §6.3 says the opposite. This transport sends strings (the live evidence) and /dev/kf re-checks both forms
// with a read-only probe inside Kissflow, then uses the one the host honours.
import { dependencies } from "../../../package.json";
import type { FlowDef } from "./flows";
import { describeError, kfError, pageAll, rowsOf, totalOf, traced, type CallTrace, type KfRow, type KfTransport, type TransportStatus } from "./transport";

interface Query {
  Data?: KfRow[];
  items?: KfRow[];
}
interface ProcessHandle {
  getAdminItems(o?: object): Promise<Query>;
  getMyItems(o?: object): Promise<Query>;
  getParticipatedItems(o?: object): Promise<Query>;
  getMyTasksItems(o?: object): Promise<Query>;
}
interface ListHandle {
  getItems(o?: object): Promise<Query>;
}
export interface KfSdk {
  app: { _id?: string; getProcess(id: string): ProcessHandle; getDataform(id: string): ListHandle; getBoard(id: string): ListHandle };
  user: { _id: string; Name: string; Email: string; AppRoles?: Array<{ _id: string; Name: string }> };
  account: { _id: string };
  api(url: string, args?: object): Promise<unknown>;
}

export type BodyEncoding = "string" | "object";

export interface SdkTransport extends KfTransport {
  /** How POST bodies are handed to kf.api; /dev/kf's probe may switch it for this session. */
  bodyEncoding: BodyEncoding;
  readonly kf: KfSdk;
}

/** True when the page runs inside a frame, i.e. possibly inside Kissflow (the SDK handshake decides). */
export function inFrame(): boolean {
  try {
    return typeof window !== "undefined" && window.self !== window.top;
  } catch {
    return true; // a cross-origin parent throws on access: that is a frame
  }
}

export async function connectSdk(timeoutMs = 8000): Promise<SdkTransport> {
  // Loaded only here: the SDK registers a host message listener on import, which the demo does not need.
  const sdk = (await import("@kissflow/lowcode-client-sdk")).default as unknown as { initialize(): Promise<KfSdk> };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The Kissflow SDK did not answer within ${timeoutMs / 1000} s (is this page inside Kissflow?)`)), timeoutMs);
  });
  let kf: KfSdk;
  try {
    kf = await Promise.race([sdk.initialize(), timeout]);
  } catch (e) {
    throw new Error(typeof e === "string" ? e : describeError(e));
  } finally {
    clearTimeout(timer);
  }
  if (kf === undefined || kf === null || kf.app === undefined || kf.app === null) throw new Error("The Kissflow SDK returned no app context");
  const acc = kf.account._id;
  const trace: CallTrace[] = [];

  const t: SdkTransport = {
    kind: "sdk",
    kf,
    trace,
    bodyEncoding: "string",
    async api(method, path, body) {
      // "Most calls need ?_application_id={app} — when in doubt, add it" (master.md §3); the dev proxy adds it the same way.
      let url = path.replaceAll("{acc}", acc);
      if (kf.app._id && !/[?&]_application_id=/.test(url)) url += `${url.includes("?") ? "&" : "?"}_application_id=${kf.app._id}`;
      const args = method === "GET" ? { method } : { method, headers: { "Content-Type": "application/json" }, body: t.bodyEncoding === "string" ? JSON.stringify(body ?? {}) : (body ?? {}) };
      return traced(trace, `kf.api ${method} ${url.split("?")[0]}`, async () => {
        try {
          return await kf.api(url, args);
        } catch (e) {
          throw kfError(null, e);
        }
      });
    },
    async listAll(flow: FlowDef, list) {
      const q = (page: number) => ({ pageNumber: page, pageSize: list.pageSize });
      if (flow.family === "form") {
        const h = kf.app.getDataform(flow.id);
        return pageAll((page) => traced(trace, `${flow.name} p${page}`, async () => {
          const r = await h.getItems(q(page));
          return { rows: rowsOf(r), total: totalOf(r) };
        }, (r) => r.rows.length), list);
      }
      if (flow.family === "case")
        // The SDK's board list carries card metadata only (CAFM D55): read boards over kf.api, as the signed-in user.
        return pageAll((page) => traced(trace, `${flow.name} p${page}`, async () => rowsOf(await kf.api(`/case/2/${acc}/${flow.id}/list?page_size=${list.pageSize}&page_number=${page}`, { method: "GET" })), (r) => r.length), list);
      // Process: the admin list has every item and field; fall back to the user's own scopes when not an admin.
      const p = kf.app.getProcess(flow.id);
      const byId = new Map<string, KfRow>();
      const scopes: Array<[string, (page: number) => Promise<Query>]> = [
        ["admin", (page) => p.getAdminItems(q(page))],
        ["tasks", (page) => p.getMyTasksItems(q(page))],
        ["participated", (page) => p.getParticipatedItems(q(page))],
        ["mine", (page) => p.getMyItems({ status: "all", ...q(page) })]
      ];
      for (const [scope, get] of scopes) {
        let rows: KfRow[];
        try {
          rows = await pageAll((page) => traced(trace, `${flow.name} ${scope} p${page}`, async () => rowsOf(await get(page)), (r) => r.length), { pageSize: list.pageSize });
        } catch {
          continue; // this scope is not open to the current user; the next may be
        }
        for (const r of rows) {
          const prev = byId.get(r._id);
          const merged: KfRow = { ...r, ...prev };
          for (const [k, v] of Object.entries(r)) if (merged[k] === undefined || merged[k] === null || merged[k] === "") merged[k] = v;
          byId.set(r._id, merged);
        }
        list.onPage?.(byId.size);
        if (scope === "admin" && rows.length > 0) break; // the admin list is complete on its own
      }
      // The admin list carries no current step (CAFM D55): read it from the admin item route, four at a time.
      const needStep = [...byId.values()].filter((r) => r._current_step === undefined && String(r._status ?? "").toLowerCase() !== "completed");
      let i = 0;
      await Promise.all(Array.from({ length: Math.min(4, needStep.length) }, async () => {
        while (i < needStep.length) {
          const r = needStep[i++] as KfRow;
          try {
            const d = (await traced(trace, `${flow.name} step ${r._id}`, () => kf.api(`/process/2/${acc}/admin/${flow.id}/${r._id}`, { method: "GET" }))) as Record<string, unknown>;
            for (const k of ["_current_step", "_status", "_activity_instance_id"]) if (d?.[k] !== undefined) r[k] = d[k];
          } catch {
            // left without a step: the inverse reports the item and reads it as a draft
          }
        }
      }));
      return [...byId.values()];
    },
    status(): TransportStatus {
      return {
        kind: "sdk",
        label: "Kissflow SDK inside Kissflow (signed-in user)",
        user: { id: kf.user._id, name: kf.user.Name, email: kf.user.Email, appRoles: (kf.user.AppRoles ?? []).map((r) => ({ id: r._id, name: r.Name })) },
        accountId: acc,
        appId: kf.app._id ?? null,
        facts: { sdk: `@kissflow/lowcode-client-sdk ${dependencies["@kissflow/lowcode-client-sdk"]}`, bodyEncoding: t.bodyEncoding }
      };
    }
  };
  return t;
}

/**
 * Read-only probe of how the host treats a kf.api POST body: a one-row dataform list asking for a single column.
 * The list honours a column list when it receives the body (probed over REST, 25 Sep), so a row with only that column
 * proves the encoding reached Kissflow; a row with every field means the body was dropped.
 */
export async function probeBodyEncoding(t: SdkTransport, flowId = "PG_Principal_A00", column = "Principal_Code"): Promise<Record<BodyEncoding, string>> {
  const out = {} as Record<BodyEncoding, string>;
  const acc = t.kf.account._id;
  for (const enc of ["string", "object"] as const) {
    const body = { Columns: [{ Id: column }] };
    try {
      const r = await t.kf.api(`/form/2/${acc}/${flowId}/allitems/list?page_size=1&page_number=1`, { method: "POST", headers: { "Content-Type": "application/json" }, body: enc === "string" ? JSON.stringify(body) : body });
      const row = rowsOf(r)[0];
      if (row === undefined) out[enc] = "no rows returned";
      else {
        const keys = Object.keys(row).filter((k) => !k.startsWith("_"));
        out[enc] = keys.length === 1 && keys[0] === column ? "honoured (one column returned)" : `ignored (${keys.length} columns returned)`;
      }
    } catch (e) {
      out[enc] = `refused: ${describeError(e)}`;
    }
  }
  return out;
}
