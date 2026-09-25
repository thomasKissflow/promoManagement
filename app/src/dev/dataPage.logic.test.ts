import { describe, expect, it } from "vitest";
import { DAY_MS } from "@/lib/time";
import { clockReadout, reanchorWarning, withBusy } from "./dataPage.logic";

describe("/dev/data helpers", () => {
  it("pluralise both clock readouts", () => {
    expect(clockReadout(DAY_MS, 0)).toEqual({ shifted: "1 day", fastForward: "0 days" });
    expect(clockReadout(9 * DAY_MS, DAY_MS)).toEqual({ shifted: "9 days", fastForward: "1 day" });
  });
  it("warn once the world is more than 21 days from its design date", () => {
    expect(reanchorWarning(21 * DAY_MS)).toBeNull();
    expect(reanchorWarning(22 * DAY_MS)).toBe("The demo world is 22 days from its design date; re-anchor DEMO_DESIGN_NOW before a demo.");
    expect(reanchorWarning(-30 * DAY_MS)).toBe("The demo world is 30 days from its design date; re-anchor DEMO_DESIGN_NOW before a demo.");
  });
  it("clear the busy flag even when the task fails", async () => {
    const seen: boolean[] = [];
    await expect(withBusy((b) => seen.push(b), () => Promise.reject(new Error("storage blocked")))).rejects.toThrow("storage blocked");
    expect(seen).toEqual([true, false]);
  });
});
