// How the Kissflow services reach Kissflow. Two implementations share this interface:
//   - transport-sdk.ts: inside Kissflow (Custom UI iframe), through @kissflow/lowcode-client-sdk as the signed-in user;
//   - transport-proxy.ts: local development and the kf:check script, through the Vite dev server's /kf-proxy
//     middleware, which holds the Kissflow keys server-side (they never reach the browser bundle).
// A third, transport-fixture.ts, serves canned rows to tests and to the offline payload replay.
import type { FlowDef } from "./flows";

/** A raw Kissflow item as the list endpoints return it: field ids as keys, references as { _id, … } objects. */
export interface KfRow {
  _id: string;
  [field: string]: unknown;
}

/** What /dev/kf shows about the connection. */
export interface TransportStatus {
  kind: "sdk" | "proxy" | "fixture";
  /** One human line, e.g. "Kissflow SDK 1.0.49 inside Kissflow" or "Dev proxy /kf-proxy (API key server-side)". */
  label: string;
  /** The signed-in user (SDK) or the API user (proxy); null when unknown. */
  user: { id: string; name: string; email: string; appRoles: Array<{ id: string; name: string }> } | null;
  accountId: string | null;
  appId: string | null;
  /** Free-form facts for the diagnostics page (SDK version, proxy target host, …). Never a secret. */
  facts: Record<string, string>;
}

/** One traced call, for the diagnostics page (the CAFM KfDiag pattern: the iframe's console never reaches the parent). */
export interface CallTrace {
  call: string;
  ok: boolean;
  ms: number;
  rows?: number;
  error?: string;
}

export interface ListOptions {
  /** Rows per request; Kissflow caps list pages, 200 is the documented maximum used by the seeding runner. */
  pageSize: number;
  /** Called after every page with the rows read so far for this flow (the loading screen's per-flow progress). */
  onPage?: (rowsSoFar: number) => void;
}

export interface KfTransport {
  readonly kind: TransportStatus["kind"];
  /**
   * Every item of a flow the current user can see, all pages: dataform rows, board cards, or process items in every
   * state (draft, in progress, completed, rejected, withdrawn) with `_current_step` and `_status` filled.
   */
  listAll(flow: FlowDef, opts: ListOptions): Promise<KfRow[]>;
  /** Raw REST as the transport's user. `path` starts with "/" and may use {acc} for the account id. */
  api(method: HttpMethod, path: string, body?: unknown): Promise<unknown>;
  status(): TransportStatus;
  /** Newest last; the diagnostics page shows it. */
  readonly trace: readonly CallTrace[];
}

export type HttpMethod = "GET" | "POST" | "PUT";

/**
 * A call Kissflow refused, with what it said: HTTP status, error code (KISSFLOW_ERROR_050313), error type
 * (PermissionDeniedToUpdate) and message. Never a header or a key. The write side reads these to explain a refusal.
 */
export class KfCallError extends Error {
  readonly status: number | null;
  readonly code: string | null;
  readonly type: string | null;
  constructor(status: number | null, code: string | null, type: string | null, message: string) {
    super([status, code, type, message].filter((x) => x !== null && x !== "").join(" ").replace(/\s+/g, " ").trim());
    this.name = "KfCallError";
    this.status = status;
    this.code = code;
    this.type = type;
  }
}

/** A Kissflow error body ({ type, error_code, en_message, message }) or anything else a host rejects with, as a KfCallError. */
export function kfError(status: number | null, body: unknown): KfCallError {
  if (body instanceof KfCallError) return body;
  const o = (body !== null && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);
  const st = status ?? (typeof o.status === "number" ? o.status : typeof o.statusCode === "number" ? o.statusCode : null);
  const msg = str(o.en_message) ?? str(o.message) ?? str(o.error) ?? (typeof body === "string" ? body.slice(0, 200) : body instanceof Error ? body.message : "");
  return new KfCallError(st, str(o.error_code), str(o.type), msg ?? "");
}

/** The host has answered list calls as { Data, count }, { items, total } or a bare array: accept all of them. */
export function rowsOf(r: unknown): KfRow[] {
  if (Array.isArray(r)) return r as KfRow[];
  if (r === null || typeof r !== "object") return [];
  const o = r as Record<string, unknown>;
  for (const k of ["Data", "items", "data", "Items"]) if (Array.isArray(o[k])) return o[k] as KfRow[];
  return [];
}

/** A transport error message that never leaks a header or a key: status, Kissflow error code and message only. */
export function describeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e !== null && typeof e === "object") {
    try {
      return JSON.stringify(e).slice(0, 300);
    } catch {
      return "unserialisable error";
    }
  }
  return String(e);
}

/** Records a call on a trace list (bounded, so a long session cannot grow it without limit). */
export async function traced<T>(trace: CallTrace[], call: string, fn: () => Promise<T>, count?: (r: T) => number): Promise<T> {
  const t = Date.now();
  try {
    const r = await fn();
    trace.push({ call, ok: true, ms: Date.now() - t, rows: count?.(r) });
    return r;
  } catch (e) {
    trace.push({ call, ok: false, ms: Date.now() - t, error: describeError(e) });
    throw e;
  } finally {
    if (trace.length > 400) trace.splice(0, trace.length - 400);
  }
}

/** The total a list reports ({ count }, { total }), when it reports one. */
export function totalOf(r: unknown): number | undefined {
  if (r === null || typeof r !== "object" || Array.isArray(r)) return undefined;
  const o = r as Record<string, unknown>;
  for (const k of ["count", "total", "Count", "Total", "TotalCount"]) if (typeof o[k] === "number") return o[k] as number;
  return undefined;
}

/** A page as rows, or rows plus the list's reported total. */
export type Page = KfRow[] | { rows: KfRow[]; total?: number };

/**
 * Pages a list to the end: until the reported total is reached when the list reports one (a host may cap the page
 * size below the one asked for), else until a short page; and always on a page that adds nothing new (a host that
 * ignores paging).
 */
export async function pageAll(fetchPage: (page: number) => Promise<Page>, opts: ListOptions, maxPages = 200): Promise<KfRow[]> {
  const byId = new Map<string, KfRow>();
  for (let page = 1; page <= maxPages; page++) {
    const got = await fetchPage(page);
    const rows = Array.isArray(got) ? got : got.rows;
    const total = Array.isArray(got) ? undefined : got.total;
    const before = byId.size;
    for (const r of rows) byId.set(r._id, r);
    opts.onPage?.(byId.size);
    if (rows.length === 0 || byId.size === before) break;
    if (total !== undefined ? byId.size >= total : rows.length < opts.pageSize) break;
  }
  return [...byId.values()];
}
