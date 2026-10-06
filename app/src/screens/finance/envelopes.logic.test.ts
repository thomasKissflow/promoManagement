import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { envelopeRecordView, envelopesView } from "./envelopes.logic";

describe("envelopesView · Commercial Finance's Envelopes on the seed", () => {
  const w = buildSeedWorld();
  const v = envelopesView(w);

  it("lists every envelope on record, summing to the seed's total", () => {
    expect(v.rows.length).toBe(w.supportEnvelopes.length);
    expect(v.stats.count).toBe(6);
  });

  it("computes the totals across approved and requested envelopes", () => {
    // story-01: spent counts what settles money; the six overnight sets reversed before posting (486,000) no longer count (was 1,220,650).
    expect([v.stats.cap, v.stats.committed, v.stats.spent, v.stats.available]).toEqual([8_700_000, 4_770_000, 734_650, 3_930_000]);
  });

  it("finds Halden FY27 H1 with its short name, period and utilisation", () => {
    const hal = v.rows.find((r) => r.id === "env-hal-fy27h1");
    expect(hal).toBeDefined();
    expect([hal?.shortName, hal?.periodText, hal?.cap, hal?.utilisationPct]).toEqual(["Halden FY27 H1", "Jan to Jun 2027", 2_400_000, "72%"]);
  });
});

describe("envelopeRecordView · the Envelope record on the seed", () => {
  const w = buildSeedWorld();

  it("shows Halden FY27 H1's header, its promotions and its requests", () => {
    const v = envelopeRecordView(w, "env-hal-fy27h1");
    expect(v).not.toBeNull();
    expect(v?.envelope.name).toBe("Halden FY27 H1 Support");
    expect(v?.promotions.length).toBeGreaterThan(0);
    expect(v?.promotions.every((p) => p.partnerName !== "" && !p.partnerName.startsWith("pr-"))).toBe(true);
  });

  it("is null for an unknown envelope id", () => {
    expect(envelopeRecordView(w, "env-does-not-exist")).toBeNull();
  });
});
