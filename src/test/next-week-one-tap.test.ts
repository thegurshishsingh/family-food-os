import { describe, expect, it } from "vitest";
import { getOneTapPlanCase } from "@/lib/nextWeekOneTap";
import { buildFastFirstPlanSetup } from "@/lib/fastFirstPlan";
import { computePlanWeekStart } from "@/lib/weekDates";

describe("one-tap planning eligibility", () => {
  const current = { hasCurrentWeekPlan: true, hasNextWeekPlan: false, hasAnyPriorPlan: true };
  it.each([4, 5, 6])("offers next week on local weekday %i", (todayDow) => {
    expect(getOneTapPlanCase({ ...current, todayDow })).toBe("upcoming_week");
  });
  it.each([0, 1, 2, 3])("does not offer next week on weekday %i", (todayDow) => {
    expect(getOneTapPlanCase({ ...current, todayDow })).toBeNull();
  });
  it("hides upcoming planning when next week's plan exists", () => {
    expect(getOneTapPlanCase({ ...current, todayDow: 5, hasNextWeekPlan: true })).toBeNull();
  });
  it.each([0, 1, 2, 3, 4, 5, 6])("offers a returning family's missing week on weekday %i", (todayDow) => {
    expect(getOneTapPlanCase({ ...current, todayDow, hasCurrentWeekPlan: false })).toBe("week_ran_out");
  });
  it("preserves first-time setup for a household with no plans", () => {
    expect(getOneTapPlanCase({ todayDow: 0, hasCurrentWeekPlan: false, hasNextWeekPlan: false, hasAnyPriorPlan: false })).toBeNull();
  });
});

describe("reused one-tap plan defaults", () => {
  it("builds a full upcoming week with preferred takeout and favourites, not a replan", () => {
    const { apiSetup } = buildFastFirstPlanSetup({ todayDow: 0, takeoutFrequency: 2, savedMealNames: ["Chili"] });
    expect(apiSetup.partial_week).toBeUndefined();
    expect(apiSetup.is_replan).toBe(false);
    expect(apiSetup.takeout_days).toEqual([4, 5]);
    expect(apiSetup.locked_saved_meals).toEqual(["Chili"]);
    expect(computePlanWeekStart("2026-12-11")).toBe("2026-12-14");
  });
  it("builds the current full week on Monday and the remaining week on Tuesday", () => {
    const monday = buildFastFirstPlanSetup({ todayDow: 0, takeoutFrequency: 0 });
    const tuesday = buildFastFirstPlanSetup({ todayDow: 1, takeoutFrequency: 0 });
    expect(monday.apiSetup.partial_week).toBeUndefined();
    expect(tuesday.apiSetup.partial_week).toEqual({ startDay: 1, dayCount: 6 });
    expect(computePlanWeekStart("2026-12-07")).toBe("2026-12-07");
    expect(computePlanWeekStart("2026-12-08", { isPartialWeek: true })).toBe("2026-12-07");
  });
});