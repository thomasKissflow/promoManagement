// The demo world is re-dated to "today" by whole days (demo/clock worldOffsetMs), so on any day but a Thursday the
// weekly sell-out no longer starts on a Monday. The engines must count weeks by the series' own weekday, so every
// number holds on every day of the week.
import { describe, expect, it } from "vitest";
import { DAY_MS, shiftIso } from "@/lib/time";
import { shiftWorld } from "@/seed/shift";
import { buildSeedWorld } from "@/seed/world";
import { forecastPromotion, reviewablePromotionIds, upliftReview } from "./index";

const NOW = "2026-09-24T09:00:00+04:00";

describe("engines on a world re-dated by whole days", () => {
  for (const days of [0, 1, 2, 3, 4, 5, 6, 30]) {
    it(`reproduce the story ${days} day(s) after the design date`, () => {
      const w = shiftWorld(buildSeedWorld(), days * DAY_MS);
      const asOf = shiftIso(NOW, days * DAY_MS);
      expect(reviewablePromotionIds(w, asOf)).toHaveLength(8);
      const review = upliftReview(w, "PRM-2026-0142");
      expect(review.upliftPct).toBe(0.3394);
      expect(review.netIncrementalUnits).toBe(7_610.96);
      const f = forecastPromotion(w, "PRM-2027-0007", { asOf });
      expect(f.baselineUnits).toBe(22_191);
      expect(f.incrementalUnits.point).toBe(10_292.66);
    });
  }
});
