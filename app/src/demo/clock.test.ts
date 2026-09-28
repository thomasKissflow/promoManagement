import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { createDemoClock, worldOffsetMs } from "./clock";

const DESIGN = "2026-09-24T09:00:00+04:00";
const ms = (iso: string) => Date.parse(iso);

describe("worldOffsetMs", () => {
  it("is zero on the design day, whatever the time", () => {
    expect(worldOffsetMs(DESIGN, ms("2026-09-24T00:05:00+04:00"))).toBe(0);
    expect(worldOffsetMs(DESIGN, ms("2026-09-24T23:55:00+04:00"))).toBe(0);
  });
  it("counts whole Dubai days forwards and backwards", () => {
    expect(worldOffsetMs(DESIGN, ms("2026-09-25T00:00:00+04:00"))).toBe(DAY_MS);
    expect(worldOffsetMs(DESIGN, ms("2026-10-24T18:30:00+04:00"))).toBe(30 * DAY_MS);
    expect(worldOffsetMs(DESIGN, ms("2026-09-20T12:00:00+04:00"))).toBe(-4 * DAY_MS);
  });
});

describe("createDemoClock", () => {
  it("runs on real time and fixes the world offset at load", () => {
    let real = ms("2026-10-01T10:00:00+04:00");
    const clock = createDemoClock({ designNowIso: DESIGN, realNow: () => real, storage: memoryStore() });
    expect(clock.worldOffsetMs).toBe(7 * DAY_MS);
    expect(clock.nowIso()).toBe("2026-10-01T10:00:00+04:00");
    real += 60_000;
    expect(clock.now()).toBe(ms("2026-10-01T10:01:00+04:00"));
    expect(clock.worldOffsetMs).toBe(7 * DAY_MS);
  });
  it("keeps real time on real time: the world offset is never added again (the overnight strip read 4 days ahead)", () => {
    const real = ms("2026-10-01T10:00:00+04:00");
    const clock = createDemoClock({ designNowIso: DESIGN, realNow: () => real, storage: memoryStore() });
    expect(clock.worldOffsetMs).toBe(7 * DAY_MS);
    expect(clock.realNowIso()).toBe("2026-10-01T10:00:00+04:00");
    clock.fastForward(130 * DAY_MS);
    expect(clock.realNow()).toBe(real);
    expect(clock.nowIso()).toBe("2027-02-08T10:00:00+04:00");
  });
  it("fast-forwards, persists the jump and resets to real time", () => {
    const storage = memoryStore();
    const real = ms("2026-10-01T10:00:00+04:00");
    const clock = createDemoClock({ designNowIso: DESIGN, realNow: () => real, storage });
    let heard = 0;
    clock.subscribe(() => (heard += 1));
    clock.fastForward(130 * DAY_MS);
    clock.fastForward(-5);
    expect(clock.nowIso()).toBe("2027-02-08T10:00:00+04:00");
    expect(createDemoClock({ designNowIso: DESIGN, realNow: () => real, storage }).fastForwardMs()).toBe(130 * DAY_MS);
    clock.reset();
    expect(clock.now()).toBe(real);
    expect(storage.get("pg.demo.fastForwardMs")).toBeNull();
    expect(heard).toBe(2);
  });
});
