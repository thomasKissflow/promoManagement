import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AGENT_KEYS, AGENTS, COLLECTION_KEYS, ENTITY_TYPES, RECORD_KIND_COLLECTION, type World } from "./index";

const specPath = fileURLToPath(new URL("../../../../runs/promotion-governance/app-spec.json", import.meta.url));
const spec = JSON.parse(readFileSync(specPath, "utf8")) as { domain: { entities: Array<{ name: string }> } };

describe("domain types", () => {
  it("cover every entity in the domain IR by name", () => {
    const missing = spec.domain.entities.map((e) => e.name).filter((n) => ENTITY_TYPES[n] === undefined);
    expect(missing).toEqual([]);
  });
  it("list every World collection exactly once", () => {
    const sample: Record<keyof World, true> = Object.fromEntries(COLLECTION_KEYS.map((k) => [k, true])) as Record<keyof World, true>;
    expect(new Set(COLLECTION_KEYS).size).toBe(COLLECTION_KEYS.length);
    expect(Object.keys(sample)).toHaveLength(38);
  });
  it("map every record kind to a real collection", () => {
    for (const c of Object.values(RECORD_KIND_COLLECTION)) expect(COLLECTION_KEYS).toContain(c);
  });
  it("name all eight agents", () => {
    expect(AGENT_KEYS).toHaveLength(8);
    expect(AGENTS.straight_through_settler.tag).toBe("Rules");
  });
});
