import { describe, expect, it } from "vitest";
import { chooseDataSource } from "./source";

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
