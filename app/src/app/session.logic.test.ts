import { describe, expect, it } from "vitest";
import { initialRole, isPresenterChord, presenterMode, probeDecides } from "./session.logic";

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

describe("presenter mode inside Kissflow", () => {
  it("the presenter's stored choice turns it on or off, and ?dev= still wins", () => {
    expect(presenterMode(true, "", "1")).toBe(true);
    expect(presenterMode(false, "", "0")).toBe(false);
    expect(presenterMode(true, "?dev=0", "1")).toBe(false);
    expect(presenterMode(true, "", null)).toBe(false);
  });
  it("the dev-runtime probe decides only inside a frame with no ?dev= and nothing stored", () => {
    expect(probeDecides(true, "", null)).toBe(true);
    expect(probeDecides(false, "", null)).toBe(false);
    expect(probeDecides(true, "?dev=1", null)).toBe(false);
    expect(probeDecides(true, "", "0")).toBe(false);
  });
  it("Alt+Shift+P is the presenter's toggle, by key position", () => {
    const key = { code: "KeyP", altKey: true, shiftKey: true, ctrlKey: false, metaKey: false };
    expect(isPresenterChord(key)).toBe(true);
    expect(isPresenterChord({ ...key, shiftKey: false })).toBe(false);
    expect(isPresenterChord({ ...key, metaKey: true })).toBe(false);
    expect(isPresenterChord({ ...key, code: "KeyG" })).toBe(false);
  });
});
