import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import type { EditableConfigKey } from "@/services/contracts";
import { blankRow, configFields, masterFields } from "./configFields";
import { draftChanged, fromDraft, getPath, parseNumber, setPath, toDraft, type FieldDef } from "./configForm.logic";

const ASOF = "2026-09-24T09:00:00+04:00";
const EDITABLE: EditableConfigKey[] = ["legalEntities", "salesUnits", "activityTypes", "approvalRules", "approverDirectory", "delegations", "notificationRules", "stageMap", "taxClasses", "glAccounts", "postingRules", "principalMargins", "disputeRoutes"];

describe("the row editor's draft", () => {
  it("reads and writes paths into arrays without sharing them", () => {
    const row = { levelModes: ["off", "off", "off", "off"], name: "x" };
    const next = setPath(row, "levelModes.2", "required");
    expect(next.levelModes).toEqual(["off", "off", "required", "off"]);
    expect(row.levelModes[2]).toBe("off");
    expect(getPath(next, "levelModes.2")).toBe("required");
  });
  it("parses money and percentages the way people type them", () => {
    expect([parseNumber("1,250,000"), parseNumber(" 12.5 "), parseNumber(""), parseNumber("12a"), parseNumber("-3")]).toEqual([1_250_000, 12.5, null, null, -3]);
  });
  it("turns typed values back into the row, with a message for each field that does not parse", () => {
    const fields: FieldDef[] = [
      { kind: "text", path: "code", label: "Code", required: true, upper: true },
      { kind: "number", path: "amount", label: "Amount", nullable: true, min: 0 },
      { kind: "number", path: "days", label: "Days", int: true },
      { kind: "date", path: "from", label: "From" },
      { kind: "select", path: "level", label: "Level", options: [{ value: "1", label: "Level 1", raw: 1 }], nullable: true },
      { kind: "multi", path: "steps", label: "Steps", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] }
    ];
    const base = { code: "", amount: 5, days: 1, from: "2026-01-01T00:00:00+04:00", level: null, steps: [] };
    const ok = fromDraft(base, { code: " su-w ", amount: "", days: "7", from: "2026-10-01", level: "1", steps: ["b", "a"] }, fields);
    expect(ok).toEqual({ row: { code: "SU-W", amount: null, days: 7, from: "2026-10-01T00:00:00+04:00", level: 1, steps: ["a", "b"] }, errors: {} });
    const bad = fromDraft(base, { code: "", amount: "-2", days: "1.5", from: "", level: "9", steps: [] }, fields);
    expect(bad.errors).toEqual({ code: "Enter the code.", amount: "Enter 0 or more.", days: "Enter a whole number.", from: "Choose the from.", level: "Choose the level." });
  });
});

describe("every editor shows what it saves", () => {
  const w = buildSeedWorld();
  for (const collection of EDITABLE) {
    it(`${collection}: each seeded row round-trips through its fields unchanged`, () => {
      for (const row of w[collection] as unknown as Array<Record<string, unknown>>) {
        const fields = configFields(collection, w, row).flatMap((s) => s.fields);
        const draft = toDraft(row, fields);
        const back = fromDraft(row, draft, fields);
        expect(back.errors, `${collection} ${String(row.id)}`).toEqual({});
        expect(back.row).toEqual(row);
        expect(draftChanged(row, draft, fields)).toBe(false);
      }
    });
    it(`${collection}: a blank row has exactly the seeded shape, without an id`, () => {
      const blank = blankRow(collection, w, ASOF) as Record<string, unknown>;
      const seeded = Object.keys((w[collection] as unknown as Array<Record<string, unknown>>)[0]).filter((k) => k !== "id").sort();
      expect(Object.keys(blank).sort()).toEqual(seeded);
    });
  }
  it("masters: principals, customer accounts and people round-trip too", () => {
    for (const [collection, rows] of [["principals", w.principals], ["retailPartners", w.retailPartners], ["people", w.people]] as const) {
      for (const row of rows as unknown as Array<Record<string, unknown>>) {
        const fields = masterFields(collection, w, row);
        const back = fromDraft(row, toDraft(row, fields), fields);
        expect(back.errors, `${collection} ${String(row.id)}`).toEqual({});
        expect(back.row).toEqual(row);
      }
    }
  });
  it("keeps a directory row's key read-only and folds the rarely used scope under Advanced", () => {
    const sections = configFields("approverDirectory", w, w.approverDirectory[0]);
    expect(sections.flatMap((s) => s.fields).find((f) => f.path === "key")?.readOnly).toBe(true);
    expect(sections.filter((s) => s.advanced === true).flatMap((s) => s.fields.map((f) => f.path))).toContain("outletClass");
    expect(sections[1].fields.map((f) => f.path)).toEqual(["salesUnitId", "principalId", "customerGroup"]);
  });
});
