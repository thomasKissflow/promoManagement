import { describe, expect, it } from "vitest";
import { filterItems, type PaletteItem } from "./palette";

const noop = () => undefined;
const items: PaletteItem[] = [
  { id: "a", label: "Cockpit", group: "Pages", run: noop },
  { id: "b", label: "Money trail", hint: "retailer vs principal", group: "Pages", run: noop },
  { id: "c", label: "Claims Analyst", hint: "Mariam Saleh", group: "Roles", run: noop }
];

describe("filterItems", () => {
  it("returns everything for an empty query", () => expect(filterItems(items, "  ")).toHaveLength(3));
  it("matches labels case-insensitively", () => expect(filterItems(items, "cock").map((i) => i.id)).toEqual(["a"]));
  it("matches hints", () => expect(filterItems(items, "mariam").map((i) => i.id)).toEqual(["c"]));
  it("requires every word to match", () => expect(filterItems(items, "money principal").map((i) => i.id)).toEqual(["b"]));
});
