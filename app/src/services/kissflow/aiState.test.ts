// Final pass: an AI output's state and live provenance round-trip through the Kissflow mapping (PG AI Output: AI State,
// Tokens In/Out, Output JSON), so a card finds its stored live text in the next session instead of calling the model.
import { describe, expect, it } from "vitest";
import type { Actor } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createFakeKissflow } from "./fakeTransport";
import { hydrate, noSeriesCache } from "./hydrate";
import { createKissflowServices } from "./index";

const omar: Actor = { kind: "human", personId: "ps-omar" };

function setup() {
  const fake = createFakeKissflow({ d22Applied: true });
  fake.seedWorld(buildSeedWorld());
  const now = Date.parse(DEMO_DESIGN_NOW);
  const svc = createKissflowServices({
    transport: fake,
    hydrated: { world: buildSeedWorld(), ids: fake.idMap(), flows: [], warnings: [], integrity: [], offsetMs: 0, ms: 0, loadedAt: DEMO_DESIGN_NOW },
    clock: { now: () => now, worldOffsetMs: 0 }
  });
  return { svc, fake };
}

describe("Kissflow: AI output state and live provenance", () => {
  it("writes AI State, Tokens In/Out and the facts fingerprint, and reads them back as the same live output", async () => {
    const { svc, fake } = setup();
    const live = { factsKey: "15pa9ck", inputTokens: 612, outputTokens: 148, latencyMs: 2310 };
    const saved = await svc.learning.saveAiOutput(
      { kind: "forecast_narrative", recordRef: { kind: "promotion", id: "PRM-2027-0007" }, tag: "AI + rules", state: "ready", model: "gemini-3.8-flash", basis: "the forecast engine's drivers and learned returns", generatedAt: DEMO_DESIGN_NOW, text: "The range runs 8,059–12,526 cases.", textAr: null, live },
      omar
    );
    const row = fake.rows("aiOutput").find((r) => r.Output_Text === "The range runs 8,059–12,526 cases.");
    expect(row).toMatchObject({ AI_Feature: "F1 Forecast", AI_State: "Ready", Tokens_In: 612, Tokens_Out: 148, Record_Type: "Promotion", Record_Number: "PRM-2027-0007" });
    expect(JSON.parse(String(row?.Output_JSON))).toEqual({ live: { factsKey: "15pa9ck", latencyMs: 2310 } });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    const back = reread.world.aiOutputs.find((o) => o.id === saved.id);
    expect(back).toMatchObject({ kind: "forecast_narrative", state: "ready", recordRef: { kind: "promotion", id: "PRM-2027-0007" }, live });
  });
  it("keeps a seeded (stored, not live) output without provenance, and a voice update under F12 Voice", async () => {
    const { svc, fake } = setup();
    const reread0 = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread0.world.aiOutputs.find((o) => o.id === "AI-RLN-PRM-2027-0007")).toMatchObject({ kind: "reallocation_note", state: "ready" });
    expect(reread0.world.aiOutputs.find((o) => o.id === "AI-RLN-PRM-2027-0007")?.live).toBeUndefined();
    const saved = await svc.learning.saveAiOutput(
      { kind: "voice_update", recordRef: { kind: "storeVisit", id: "VS-2026-0149-mirdif" }, tag: "AI", state: "ready", model: "gemini-3.8-flash", basis: "the recorded clip; code decided what was written", generatedAt: DEMO_DESIGN_NOW, text: 'Heard: "Price tag is wrong"', textAr: null, live: { factsKey: "voice:abc", inputTokens: 900, outputTokens: 70, latencyMs: 3100 } },
      { kind: "human", personId: "ps-joel" }
    );
    expect(fake.rows("aiOutput").find((r) => r.Output_Text === 'Heard: "Price tag is wrong"')).toMatchObject({ AI_Feature: "F12 Voice", Record_Type: "Store Visit" });
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(reread.world.aiOutputs.find((o) => o.id === saved.id)).toMatchObject({ kind: "voice_update", recordRef: { kind: "storeVisit", id: "VS-2026-0149-mirdif" }, live: { factsKey: "voice:abc", inputTokens: 900 } });
  });
});
