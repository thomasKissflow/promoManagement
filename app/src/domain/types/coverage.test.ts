import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACTIVITY_LIST_VALUES, AGENT_KEYS, AGENTS, COLLECTION_KEYS, DEDUCTION_LIST_VALUES, ENTITY_TYPES, FINANCE_OUTCOME_DECISIONS, POSTING_LABELS, RECORD_KIND_COLLECTION, type World } from "./index";

const specPath = fileURLToPath(new URL("../../../../runs/promotion-governance/app-spec.json", import.meta.url));
const spec = JSON.parse(readFileSync(specPath, "utf8")) as { domain: { entities: Array<{ name: string }> } };

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

describe("domain types", () => {
  it("cover every entity in the domain IR by name", () => {
    const missing = spec.domain.entities.map((e) => e.name).filter((n) => ENTITY_TYPES[n] === undefined);
    expect(missing).toEqual([]);
  });
  it("list every World collection exactly once", () => {
    const exhaustive: Exact<(typeof COLLECTION_KEYS)[number], keyof World> = true;
    expect(exhaustive).toBe(true);
    expect(new Set(COLLECTION_KEYS).size).toBe(COLLECTION_KEYS.length);
    expect(COLLECTION_KEYS).toHaveLength(54);
  });
  it("map every record kind to a real collection", () => {
    for (const c of Object.values(RECORD_KIND_COLLECTION)) expect(COLLECTION_KEYS).toContain(c);
  });
  it("name all eight agents", () => {
    expect(AGENT_KEYS).toHaveLength(8);
    expect(AGENTS.straight_through_settler.tag).toBe("Rules");
  });
  it("map the Phase 3 list values one to one (D57): five finance decisions behind four outcomes, proof status, deduction lists", () => {
    const bijective = (m: Record<string, string>) => new Set(Object.values(m)).size === Object.keys(m).length;
    for (const [name, m] of Object.entries({ ...ACTIVITY_LIST_VALUES, ...DEDUCTION_LIST_VALUES, document: POSTING_LABELS.document, parkStatus: POSTING_LABELS.parkStatus })) expect(bijective(m), name).toBe(true);
    expect(Object.values(ACTIVITY_LIST_VALUES.financeDecision)).toEqual(["Send to posting", "Insufficient proof", "Master data correction", "Claim change", "Co-funding change"]);
    expect(Object.values(ACTIVITY_LIST_VALUES.proofStatus)).toEqual(["Pending", "Attached", "Accepted", "Insufficient"]);
    const covered = Object.values(FINANCE_OUTCOME_DECISIONS).flat();
    expect([covered.length, new Set(covered).size, Object.keys(FINANCE_OUTCOME_DECISIONS).length]).toEqual([5, 5, 4]);
  });
});
