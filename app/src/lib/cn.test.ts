import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("keeps a custom font size next to a colour", () => {
    expect(cn("text-md", "text-ink")).toBe("text-md text-ink");
  });
  it("lets the later font size win", () => {
    expect(cn("text-sm", "text-base")).toBe("text-base");
  });
  it("drops falsy values", () => {
    expect(cn("a", false, undefined, "b")).toBe("a b");
  });
});
