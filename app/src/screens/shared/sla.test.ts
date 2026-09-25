import { describe, expect, it } from "vitest";
import { slaClock } from "./sla";

const NOW = "2026-09-24T09:00:00+04:00";

describe("slaClock", () => {
  it("counts down in whole days, warns inside two days and turns critical once overdue", () => {
    expect(slaClock("2026-10-04T09:00:00+04:00", NOW)).toMatchObject({ label: "Due in 10 days", tone: "neutral" });
    expect(slaClock("2026-09-26T11:00:00+04:00", NOW)).toMatchObject({ label: "Due in 2 days", tone: "neutral" });
    expect(slaClock("2026-09-26T08:00:00+04:00", NOW)).toMatchObject({ label: "Due in 1 day", tone: "attention" });
    expect(slaClock("2026-09-24T18:00:00+04:00", NOW)).toMatchObject({ label: "Due in under a day", tone: "attention" });
    expect(slaClock("2026-09-20T10:30:00+04:00", NOW)).toMatchObject({ label: "Overdue by 4 days", tone: "critical" });
  });
});
