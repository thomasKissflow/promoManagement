import { describe, expect, it } from "vitest";
import { errorMessage, isChunkLoadError } from "./errors";

describe("isChunkLoadError", () => {
  it("recognises failed lazy imports across browsers", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: http://127.0.0.1:5192/assets/Cockpit-abc.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 42 failed."))).toBe(true);
    const named = new Error("boom");
    named.name = "ChunkLoadError";
    expect(isChunkLoadError(named)).toBe(true);
  });
  it("leaves ordinary errors alone", () => {
    expect(isChunkLoadError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkLoadError("Failed to fetch dynamically imported module")).toBe(false);
    expect(errorMessage("plain")).toBe("plain");
  });
});
