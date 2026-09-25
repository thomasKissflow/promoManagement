import { describe, expect, it } from "vitest";
import { pageAll, rowsOf, totalOf, type KfRow } from "./transport";

const rows = (from: number, n: number): KfRow[] => Array.from({ length: n }, (_, i) => ({ _id: `k${from + i}` }));

describe("paging a Kissflow list", () => {
  it("reads pages of 200 until a short page", async () => {
    const all = rows(0, 450);
    const pages: number[] = [];
    const out = await pageAll(async (p) => (pages.push(p), all.slice((p - 1) * 200, p * 200)), { pageSize: 200 });
    expect(out).toHaveLength(450);
    expect(pages).toEqual([1, 2, 3]);
  });
  it("keeps reading to the reported total when the host caps the page size", async () => {
    const all = rows(0, 250);
    const out = await pageAll(async (p) => ({ rows: all.slice((p - 1) * 100, p * 100), total: 250 }), { pageSize: 200 });
    expect(out).toHaveLength(250);
  });
  it("stops on a page that adds nothing new (a host that ignores paging)", async () => {
    const out = await pageAll(async () => rows(0, 200), { pageSize: 200 });
    expect(out).toHaveLength(200);
  });
  it("accepts the list envelopes the host has used", () => {
    expect(rowsOf({ Data: rows(0, 2), count: 7 })).toHaveLength(2);
    expect(rowsOf({ items: rows(0, 1) })).toHaveLength(1);
    expect(rowsOf(rows(0, 3))).toHaveLength(3);
    expect(totalOf({ Data: [], count: 7 })).toBe(7);
    expect(totalOf([])).toBeUndefined();
  });
});
