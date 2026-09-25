import { describe, expect, it } from "vitest";
import { forecastPromotion } from "@/domain/engines";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { calendarTile, erpTile, mapTile, NATIVE_CONNECTORS, STATUS_LABEL, WEATHER_FACTOR } from "./integrations.logic";

const w = buildSeedWorld();

describe("Admin · Integrations", () => {
  it("shows the simulated ERP's queue: the Settler's six overnight settlements, AED 486,000 over 9 lines, oldest first", () => {
    const t = erpTile(w, DEMO_DESIGN_NOW);
    expect(t.label).toBe("Simulated ERP");
    expect(t.summary).toMatchObject({ queued: 6, queuedAmount: 486_000, queuedLines: 9, posted: 8, reversed: 0 });
    expect(t.queue.map((r) => r.posting.settlement.id)).toEqual(["STL-2026-0318", "STL-2026-0319", "STL-2026-0320", "STL-2026-0321", "STL-2026-0322", "STL-2026-0323"]);
  });
  it("reads invoices, stock and orders from the records, and names the last exchange", () => {
    const t = erpTile(w, DEMO_DESIGN_NOW);
    expect(t.invoices.count).toBe(w.erpInvoices.filter((i) => i.invoiceDate <= DEMO_DESIGN_NOW).length);
    expect(t.invoices.partners).toBe(3);
    expect(t.stock.reads).toBe(w.storeReadiness.length);
    expect(t.orders.count).toBe(w.tradeTerms.filter((x) => x.erpOrderRef !== null).length);
    expect(t.lastSync).not.toBeNull();
    const latest = [...w.storeReadiness.map((r) => r.checkedAt), ...w.tradeTerms.flatMap((x) => (x.acceptedAt === null ? [] : [x.acceptedAt]))].sort().at(-1);
    expect(t.lastSync?.at).toBe(latest);
    expect(t.lastPosting).toBeNull();
  });
  it("counts a posting written through the services as the latest exchange", () => {
    const at = "2026-09-24T10:00:00+04:00";
    const next = { ...w, activity: [...w.activity, { id: "act-x", at, actor: { kind: "human" as const, personId: "ps-leena" }, action: "settlement.posted", recordRef: { kind: "settlement" as const, id: "STL-2026-0319" }, summary: "Posted to the simulated ERP", note: null }] };
    expect(erpTile(next, "2026-09-24T11:00:00+04:00").lastSync).toEqual({ at, what: "Settlement STL-2026-0319 posted as SIM-CM-2026-0319" });
    // Not yet, at an earlier demo time.
    expect(erpTile(next, DEMO_DESIGN_NOW).lastPosting).toBeNull();
  });
  it("counts the seasonal windows and the estimated ones", () => {
    const c = calendarTile(w, DEMO_DESIGN_NOW);
    expect(c.windows).toBe(w.seasonalWindows.length);
    expect(c.approximate).toBe(w.seasonalWindows.filter((s) => s.approximate).length);
    expect(c.approximate).toBeGreaterThan(0);
    expect(c.next).not.toBeNull();
  });
  it("labels the weather factor as the one the forecast uses", () => {
    expect(WEATHER_FACTOR).toBe(1);
    const p = w.promotions.find((x) => x.id === "PRM-2027-0007") ?? w.promotions[0];
    expect(forecastPromotion(w, p.id, { asOf: DEMO_DESIGN_NOW }).drivers.weather).toBe(WEATHER_FACTOR);
  });
  it("maps every store and states each connector's status honestly", () => {
    expect(mapTile(w)).toEqual({ stores: 28, cities: 6, partners: 3 });
    expect(NATIVE_CONNECTORS.map((c) => [c.name, STATUS_LABEL[c.status]])).toEqual([
      ["SAP S/4HANA", "Available · not used"],
      ["Kissflow IDP", "Available · not used"],
      ["Gemini connector", "Available · not used"],
      ["XE.com", "Available · not used"],
      ["Twilio", "Integration-ready"],
      ["Microsoft Teams", "Integration-ready"]
    ]);
  });
});
