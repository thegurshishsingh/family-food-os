import { describe, expect, it } from "vitest";
import { loggedPlanDayIds } from "@/lib/loggedDinners";
import { computeMomentum } from "@/lib/gamification";
import { computeRetentionSummary, type RawRetentionData } from "@/lib/retentionMetrics";
import { resolvePerServingMacros } from "@/lib/nutrition";

describe("rated dinner coverage", () => {
  const week = ["day-1", "day-2", "day-3", "day-4"].map((id, day_of_week) => ({ id, day_of_week }));
  it("counts a night once whether its logged row matches by day id or by dinner date", () => {
    const ids = loggedPlanDayIds("2026-11-30", week, [
      { plan_day_id: "day-1", plan_date: "2026-11-30" },
      // A rating kept from an earlier version of the plan: old day id, same dinner date.
      { plan_day_id: "replaced-day", plan_date: "2026-12-01" },
      { plan_day_id: "day-3", plan_date: null },
    ]);
    expect([...ids]).toEqual(["day-1", "day-2", "day-3"]);
  });
  it("gives every screen the same count for the tester week, six of seven", () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ id: `d${i}`, day_of_week: i }));
    const rows = [0, 1, 2, 3, 4, 5].map((i) => ({
      plan_day_id: i === 0 ? "d0" : null, plan_date: `2026-12-0${i + 1}`,
    }));
    expect(loggedPlanDayIds("2026-12-01", days, rows).size).toBe(6);
    expect(loggedPlanDayIds("2026-12-08", days, rows).size).toBe(1);
  });
  it("uses dinner dates for streaks and retention even when a rating was submitted later", () => {
    const records = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-03"].map((plan_date) => ({
      plan_date, created_at: "2026-12-04T09:00:00Z", household_id: "fixture-household",
    }));
    expect(computeMomentum(records, { now: new Date(2026, 11, 3, 20) }).streak.current).toBe(3);
    const raw: RawRetentionData = {
      households: [{ household_id: "fixture-household", owner_id: "fixture-owner", household_name: "Fixture",
        display_name: null, is_study_family: true, account_created_at: "2026-11-30T00:00:00Z", timezone: "America/Chicago" }],
      checkins: records, reshuffles: [], weekly_plans: [], first_plan_events: [],
    };
    const summary = computeRetentionSummary(raw, { now: new Date("2026-12-04T02:00:00Z") });
    expect(summary.today.currentFamilies).toBe(1);
    expect(summary.today.checkIns).toBe(1);
    expect(summary.daily.filter((d) => d.checkIns > 0)).toHaveLength(3);
  });
});

describe("tester chili nutrition", () => {
  it("keeps 796 calories and 33.4 grams of protein per serving for two adults and one child", () => {
    const stored = { calories: 796, protein_g: 33.4, carbs_g: 97, fat_g: 30, fiber_g: 18 };
    for (const householdSize of [1, 3, 6]) {
      const macros = resolvePerServingMacros(stored, [], householdSize);
      expect(macros.calories).toBe(796);
      expect(macros.protein_g).toBe(33.4);
    }
  });
});