import { describe, expect, it } from "vitest";
import { chooseDataSource, effectivePreference, parsePreference, planSwitch, urlOverride } from "./source";

describe("choosing the data source", () => {
  it("keeps the demo for a standalone page, and always under ?data=demo", () => {
    expect(chooseDataSource({ search: "", inFrame: false, dev: true }).kind).toBe("demo");
    expect(chooseDataSource({ search: "?as=claims", inFrame: false, dev: false }).kind).toBe("demo");
    expect(chooseDataSource({ search: "?data=demo", inFrame: true, dev: false }).kind).toBe("demo");
    expect(chooseDataSource({ search: "?data=demo", inFrame: false, dev: true }).kind).toBe("demo");
  });
  it("uses the SDK inside a frame (the Kissflow Custom UI)", () => {
    expect(chooseDataSource({ search: "", inFrame: true, dev: false }).kind).toBe("sdk");
    expect(chooseDataSource({ search: "?data=kf", inFrame: true, dev: true }).kind).toBe("sdk");
  });
  it("uses the dev proxy for ?data=kf in development, and the SDK in a build", () => {
    expect(chooseDataSource({ search: "?data=kf", inFrame: false, dev: true }).kind).toBe("proxy");
    expect(chooseDataSource({ search: "?data=kf", inFrame: false, dev: false }).kind).toBe("sdk");
  });
});

describe("the presenter's data choice inside Kissflow", () => {
  it("defaults to Kissflow: nothing stored, or anything unknown, is live data", () => {
    expect(parsePreference(null)).toBe("kissflow");
    expect(parsePreference("demo")).toBe("kissflow");
    expect(parsePreference("rehearsal")).toBe("rehearsal");
    expect(chooseDataSource({ search: "", inFrame: true, dev: false, preference: "kissflow" }).kind).toBe("sdk");
  });
  it("Rehearsal runs the demo services inside Kissflow, marked as a rehearsal", () => {
    expect(chooseDataSource({ search: "", inFrame: true, dev: false, preference: "rehearsal" })).toEqual({ kind: "demo", why: "Rehearsal chosen by the presenter", rehearsal: true });
  });
  it("the address still wins: ?data=kf reads Kissflow, ?data=demo is plain demo data (not a rehearsal)", () => {
    expect(chooseDataSource({ search: "?data=kf", inFrame: true, dev: false, preference: "rehearsal" }).kind).toBe("sdk");
    const demo = chooseDataSource({ search: "?data=demo", inFrame: true, dev: false, preference: "kissflow" });
    expect(demo.kind).toBe("demo");
    expect("rehearsal" in demo).toBe(false);
    expect(urlOverride("?data=kf&as=claims")).toBe("kf");
    expect(urlOverride("?data=other")).toBeNull();
  });
  it("outside Kissflow the stored choice changes nothing (the standalone demo and ?data=kf work as before)", () => {
    expect(chooseDataSource({ search: "", inFrame: false, dev: true, preference: "rehearsal" }).kind).toBe("demo");
    expect(chooseDataSource({ search: "?data=kf", inFrame: false, dev: true, preference: "rehearsal" }).kind).toBe("proxy");
  });
  it("the switch shows what the page runs on", () => {
    expect(effectivePreference({ kind: "sdk", why: "" })).toBe("kissflow");
    expect(effectivePreference({ kind: "proxy", why: "" })).toBe("kissflow");
    expect(effectivePreference({ kind: "demo", why: "", rehearsal: true })).toBe("rehearsal");
  });
});

describe("applying the switch", () => {
  const at = "http://127.0.0.1:5192/";
  it("inside Kissflow: the stored choice decides, so a ?data= override leaves the address, else a plain reload", () => {
    expect(planSwitch(`${at}?data=kf&as=claims#/claims/inbox`, true, "rehearsal")).toEqual({ url: `${at}?as=claims#/claims/inbox`, reload: false });
    expect(planSwitch(`${at}#/claims/inbox`, true, "kissflow")).toEqual({ url: `${at}#/claims/inbox`, reload: true });
  });
  it("outside Kissflow the address decides: ?data=kf for live data, none for the demo", () => {
    expect(planSwitch(`${at}?as=trade#/trade/workspace`, false, "kissflow")).toEqual({ url: `${at}?as=trade&data=kf#/trade/workspace`, reload: false });
    expect(planSwitch(`${at}?data=kf#/dev/kf`, false, "rehearsal")).toEqual({ url: `${at}#/dev/kf`, reload: false });
  });
});
