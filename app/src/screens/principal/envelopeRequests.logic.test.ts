import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { envelopeRequestsView } from "./envelopeRequests.logic";

describe("envelopeRequestsView", () => {
  const w = buildSeedWorld();
  const v = envelopeRequestsView(w, "pr-halden");

  it("names the principal and lists only its own requests", () => {
    expect(v.principalName).toBe("Halden Beverages");
    expect(v.rows.every((r) => r.request.principalId === "pr-halden")).toBe(true);
    expect(v.rows.map((r) => r.request.id)).toEqual(["ER-2026-017", "ER-2026-011", "ER-2026-004"]);
  });

  it("puts the pending request first, and labels its kind, period and status", () => {
    const pending = v.rows[0];
    expect(pending.request.id).toBe("ER-2026-017");
    expect(pending.kindLabel).toBe("New envelope");
    expect(pending.statusLabel).toBe("Awaiting a decision");
    expect(pending.periodLabel).toBe("1 Jul 2027 – 31 Dec 2027");
    expect(v.pending).toBe(1);
    expect(v.pendingAmount).toBe(2_600_000);
  });

  it("lists the principal's own brands and its open (approved) envelopes only", () => {
    expect(v.brands.map((b) => b.id)).toEqual(["br-halden-chill", "br-halden-spring"]);
    expect(v.openEnvelopes.map((e) => e.id).sort()).toEqual(["env-hal-fy26h2", "env-hal-fy27h1"]);
  });

  it("never sees another principal's requests", () => {
    const orchard = envelopeRequestsView(w, "pr-orchardline");
    expect(orchard.rows.every((r) => r.request.principalId === "pr-orchardline")).toBe(true);
    expect(orchard.rows.some((r) => r.request.id === "ER-2026-017")).toBe(false);
  });
});
