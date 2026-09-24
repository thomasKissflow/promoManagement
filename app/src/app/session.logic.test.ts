import { describe, expect, it } from "vitest";
import { initialRole, presenterMode } from "./session.logic";

describe("initialRole", () => {
  it("prefers ?as= from the URL", () => expect(initialRole("?as=claims", "trade")).toBe("claims"));
  it("falls back to the stored role", () => expect(initialRole("", "trade")).toBe("trade"));
  it("ignores unknown values", () => expect(initialRole("?as=nobody", "nope")).toBe("executive"));
});

describe("presenterMode", () => {
  it("is on outside Kissflow (standalone dev)", () => expect(presenterMode(false, "")).toBe(true));
  it("is off inside an iframe by default (real users never see the switcher)", () => expect(presenterMode(true, "")).toBe(false));
  it("can be forced on with ?dev=1 and off with ?dev=0", () => {
    expect(presenterMode(true, "?dev=1")).toBe(true);
    expect(presenterMode(false, "?dev=0")).toBe(false);
  });
});
