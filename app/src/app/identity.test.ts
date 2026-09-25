import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { ROLE_ORDER, ROLES } from "./roles";
import { ROLE_PERSON, scopeFor } from "./identity";

describe("identity on demo data", () => {
  const people = buildSeedWorld().people;
  it("names the storyline's person for every role, in that role", () => {
    for (const role of ROLE_ORDER) expect(people.find((p) => p.id === ROLE_PERSON[role]), role).toMatchObject({ role, name: ROLES[role].person });
  });
  it("scopes each external role to its person's organisation and leaves internal roles unscoped", () => {
    expect(scopeFor("principal", people)).toEqual({ principalId: "pr-halden" });
    expect(scopeFor("retail", people)).toEqual({ partnerId: "rp-palmgate" });
    expect(scopeFor("claims", people)).toEqual({});
  });
  it("shows an external role nothing when its person is unknown", () => {
    expect(scopeFor("retail", [])).toEqual({ principalId: "", partnerId: "" });
  });
});
