import { describe, it, expect } from "vitest";
import {
  canLogLastNight,
  computeStreak,
  crossedStreakMilestone,
  getCheckInDateKey,
  streakLine,
  type CheckInRecord,
} from "@/lib/gamification";
import {
  applyReshuffleToDays,
  computeReshuffle,
  formatTomorrowLine,
  revertReshuffleOnDays,
} from "@/lib/reshuffle";
import { buildFastFirstPlanSetup, buildWeekendFollowUpPlanSetup } from "@/lib/fastFirstPlan";
import { deriveCheckInOutcome } from "@/lib/checkInOutcome";
import type { PlanDay } from "@/components/planner/types";

function makeCheckIn(planDate: string, createdAt?: string, outcome = "cooked_fine"): CheckInRecord {
  return {
    plan_date: planDate,
    created_at: createdAt ?? `${planDate}T20:00:00Z`,
    outcome,
  };
}

function makeDay(dow: number, mode: PlanDay["meal_mode"], name: string, prep: number | null = 25): PlanDay {
  return {
    id: `day-${dow}`,
    day_of_week: dow,
    meal_mode: mode,
    meal_name: name,
    meal_description: `${name} description`,
    cuisine_type: "American",
    prep_time_minutes: prep,
    calories: 500,
    protein_g: 30,
    carbs_g: 45,
    fat_g: 18,
    fiber_g: 6,
    notes: null,
    takeout_budget: null,
    ingredients: [{ name: "Chicken", quantity: "1", unit: "lb" }],
    instructions: ["Cook it."],
  };
}

describe("streak freezes — used and earned", () => {
  it("uses 1 freeze automatically on a missed night and keeps the streak alive", () => {
    // Logged Mon Dec 1, missed Tue Dec 2, logged Wed Dec 3
    const records = [makeCheckIn("2026-12-01"), makeCheckIn("2026-12-03")];
    const now = new Date(2026, 11, 3, 20, 0, 0); // Dec 3, 8 PM local
    const res = computeStreak(records, now);

    expect(res.current).toBe(2);
    expect(res.freezesAvailable).toBe(1);
    expect(res.freezesUsedTotal).toBe(1);
    expect(res.usedFreeze).toBe(true);
    expect(res.usedFreezeLastNight).toBe(true);
    expect(res.lastFreezeDate).toBe("2026-12-02");
  });

  it("uses up to 2 freezes for two missed nights and breaks on a third missed night", () => {
    // Logged Nov 30, missed Dec 1 & Dec 2, logged Dec 3 -> 2 freezes spent, streak stays 2
    const survived = computeStreak(
      [makeCheckIn("2026-11-30"), makeCheckIn("2026-12-03")],
      new Date(2026, 11, 3, 20, 0, 0),
    );
    expect(survived.current).toBe(2);
    expect(survived.freezesAvailable).toBe(0);
    expect(survived.freezesUsedTotal).toBe(2);

    // Missed 3 nights (Dec 1, 2, 3) -> breaks and restarts at 1 on Dec 4
    const broken = computeStreak(
      [makeCheckIn("2026-11-30"), makeCheckIn("2026-12-04")],
      new Date(2026, 11, 4, 20, 0, 0),
    );
    expect(broken.current).toBe(1);
    expect(broken.usedFreeze).toBe(false);
  });

  it("earns back 1 freeze for every 7 logged nights, capped at 2", () => {
    // Log Nov 25, miss Nov 26 (1 freeze used -> 1 left), then log 6 more nights (7 total logged -> +1 freeze -> back to 2)
    const dates = [
      "2026-11-25",
      // missed Nov 26 -> freezes drops from 2 to 1
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02", // 7th logged night -> earns 1 freeze back (capped at 2)
    ];
    const res = computeStreak(
      dates.map((d) => makeCheckIn(d)),
      new Date(2026, 11, 2, 20, 0, 0),
    );
    expect(res.current).toBe(7);
    expect(res.freezesUsedTotal).toBe(1);
    expect(res.freezesAvailable).toBe(2);
  });

  it("counts all check-in outcomes equally toward the streak", () => {
    const records = [
      makeCheckIn("2026-12-01", undefined, "cooked_fine"),
      makeCheckIn("2026-12-02", undefined, "leftovers"),
      makeCheckIn("2026-12-03", undefined, "ordered_out"),
      makeCheckIn("2026-12-04", undefined, "skipped"),
    ];
    const res = computeStreak(records, new Date(2026, 11, 4, 20, 0, 0));
    expect(res.current).toBe(4);
  });
});

describe("plan-date counting and noon cut-off", () => {
  it("counts a check-in for its plan_date even when logged the next morning", () => {
    // Tuesday Dec 1 dinner logged Wednesday Dec 2 at 9:30 AM
    const record = makeCheckIn("2026-12-01", "2026-12-02T14:30:00Z");
    expect(getCheckInDateKey(record)).toBe("2026-12-01");

    const records = [
      makeCheckIn("2026-11-30", "2026-11-30T21:00:00Z"),
      record,
      makeCheckIn("2026-12-02", "2026-12-02T21:00:00Z"),
    ];
    const res = computeStreak(records, new Date(2026, 11, 2, 21, 30, 0));
    expect(res.current).toBe(3);
    expect(res.freezesUsedTotal).toBe(0);
  });

  it("allows logging last night until 12:00 local time and closes at noon", () => {
    expect(canLogLastNight(new Date(2026, 11, 2, 11, 59, 0))).toBe(true);
    expect(canLogLastNight(new Date(2026, 11, 2, 12, 0, 0))).toBe(false);
    expect(canLogLastNight(new Date(2026, 11, 2, 18, 0, 0))).toBe(false);
  });

  it("does not burn a freeze for yesterday before noon, and applies freeze at noon", () => {
    // Logged Monday Nov 30; today is Wednesday Dec 2 (Tuesday Dec 1 not yet logged)
    const records = [makeCheckIn("2026-11-30")];

    const at10am = computeStreak(records, new Date(2026, 11, 2, 10, 0, 0));
    expect(at10am.current).toBe(1);
    expect(at10am.freezesAvailable).toBe(2);
    expect(at10am.usedFreezeLastNight).toBe(false);
    expect(at10am.canLogYesterday).toBe(true);

    const at12pm = computeStreak(records, new Date(2026, 11, 2, 12, 0, 0));
    expect(at12pm.current).toBe(1);
    expect(at12pm.freezesAvailable).toBe(1);
    expect(at12pm.usedFreezeLastNight).toBe(true);
    expect(at12pm.lastFreezeDate).toBe("2026-12-01");
    expect(at12pm.canLogYesterday).toBe(false);
  });
});

describe("streak copy and milestones", () => {
  it("celebrates only at 3, 7, 14, and 30 nights", () => {
    expect(crossedStreakMilestone(2, 3)).toBe(3);
    expect(crossedStreakMilestone(4, 5)).toBeNull();
    expect(crossedStreakMilestone(6, 7)).toBe(7);
    expect(crossedStreakMilestone(13, 14)).toBe(14);
    expect(crossedStreakMilestone(20, 21)).toBeNull();
    expect(crossedStreakMilestone(29, 30)).toBe(30);
  });

  it("writes plain streak lines without hype or exclamation marks", () => {
    const three = streakLine({
      current: 3,
      longest: 3,
      freezesAvailable: 2,
      freezesUsedTotal: 0,
      usedFreeze: false,
      usedFreezeLastNight: false,
      lastFreezeDate: null,
      atRisk: false,
      broken: false,
      canLogYesterday: false,
    });
    expect(three).toBe("3 nights in a row.");
    expect(three).not.toContain("!");

    const froze = streakLine({
      current: 6,
      longest: 6,
      freezesAvailable: 1,
      freezesUsedTotal: 1,
      usedFreeze: true,
      usedFreezeLastNight: true,
      lastFreezeDate: "2026-12-01",
      atRisk: true,
      broken: false,
      canLogYesterday: false,
    });
    expect(froze).toBe("Streak freeze used last night. You're still on 6.");

    const reset = streakLine({
      current: 0,
      longest: 5,
      freezesAvailable: 0,
      freezesUsedTotal: 2,
      usedFreeze: false,
      usedFreezeLastNight: false,
      lastFreezeDate: null,
      atRisk: false,
      broken: true,
      canLogYesterday: false,
    });
    expect(reset).toBe("New streak starts tonight.");
  });
});

describe("automatic reshuffle and undo", () => {
  const weekDays: PlanDay[] = [
    makeDay(0, "cook", "Lemon Chicken", 30),
    makeDay(1, "leftovers", "Leftover Lemon Chicken", null),
    makeDay(2, "cook", "Garlic Pasta", 15),
    makeDay(3, "takeout", "Thai Takeout", null),
    makeDay(4, "cook", "Beef Tacos", 25),
  ];

  it("shifts an uncooked cook meal to the next cook night, cascades later cook meals, and carries the last one to next week", () => {
    const plan = computeReshuffle(weekDays, "day-0", "ordered_in");
    expect(plan).not.toBeNull();
    expect(plan!.targetDayOfWeek).toBe(2);
    expect(plan!.summary).toBe("Lemon Chicken moves to Wednesday, nothing wasted.");
    expect(plan!.carriedMeal.meal_name).toBe("Beef Tacos");

    const after = applyReshuffleToDays(weekDays, plan!);
    expect(after.find((d) => d.id === "day-0")?.meal_mode).toBe("takeout");
    expect(after.find((d) => d.id === "day-1")?.meal_name).toBe("Leftover Lemon Chicken"); // untouched
    expect(after.find((d) => d.id === "day-2")?.meal_name).toBe("Lemon Chicken");
    expect(after.find((d) => d.id === "day-3")?.meal_name).toBe("Thai Takeout"); // untouched
    expect(after.find((d) => d.id === "day-4")?.meal_name).toBe("Garlic Pasta");

    // Undo restores every modified day back to exact original state
    const restored = revertReshuffleOnDays(after, plan!);
    expect(restored.map((d) => ({ id: d.id, mode: d.meal_mode, name: d.meal_name }))).toEqual(
      weekDays.map((d) => ({ id: d.id, mode: d.meal_mode, name: d.meal_name })),
    );
  });

  it("carries the meal directly to next week when no later cook night exists", () => {
    const plan = computeReshuffle(weekDays, "day-4", "skipped");
    expect(plan).not.toBeNull();
    expect(plan!.targetDayOfWeek).toBeNull();
    expect(plan!.carriedMeal.meal_name).toBe("Beef Tacos");
    expect(plan!.summary).toBe("Beef Tacos moves to next week, nothing wasted.");
  });

  it("does not reshuffle when cooked or when the planned night was already takeout/leftovers", () => {
    expect(computeReshuffle(weekDays, "day-0", "cooked_it")).toBeNull();
    expect(computeReshuffle(weekDays, "day-0", "leftovers")).toBeNull();
    expect(computeReshuffle(weekDays, "day-3", "ordered_in")).toBeNull();
  });

  it("formats tomorrow's meal line cleanly", () => {
    expect(formatTomorrowLine(weekDays, 1)).toBe("Tomorrow: 15-min Garlic Pasta.");
    expect(formatTomorrowLine(weekDays, 2)).toBe("Tomorrow: Thai Takeout.");
    expect(formatTomorrowLine(weekDays, 4)).toBeNull();
  });
});

describe("fast first plan defaults and check-in outcomes", () => {
  it("builds a full week on Monday and a partial week from today on Tuesday or later", () => {
    const monday = buildFastFirstPlanSetup({ todayDow: 0, takeoutFrequency: 1, savedMealNames: ["Tacos"] });
    expect(monday.setupData.partialWeek).toBeUndefined();
    expect(monday.setupData.takeoutDays).toEqual([4]);
    expect(monday.setupData.dineOutDays).toEqual([]);
    expect(monday.setupData.leftoverDays.length).toBe(1);
    expect(monday.setupData.lockedSavedMeals).toEqual(["Tacos"]);

    const wednesday = buildFastFirstPlanSetup({ todayDow: 2, takeoutFrequency: 1, savedMealNames: [] });
    expect(wednesday.setupData.partialWeek).toEqual({ startDay: 2, dayCount: 5 });
    expect(wednesday.setupData.dineOutDays).toEqual([]);
    expect(wednesday.setupData.takeoutDays).toEqual([4]);
  });

  it("requests a next-week full plan only after Saturday or Sunday onboarding", () => {
    for (const todayDow of [5, 6]) {
      const setup = buildWeekendFollowUpPlanSetup({ todayDow, takeoutFrequency: 2, savedMealNames: ["Tacos"] });
      expect(setup).not.toBeNull();
      expect(setup!.setupData.partialWeek).toBeUndefined();
      expect(setup!.apiSetup.partial_week).toBeUndefined();
      expect(setup!.apiSetup.is_replan).toBe(false);
      expect(setup!.setupData.takeoutDays).toEqual([4, 5]);
      expect(setup!.setupData.leftoverDays).toHaveLength(1);
      expect(setup!.setupData.lockedSavedMeals).toEqual(["Tacos"]);
    }

    for (const todayDow of [0, 1, 2, 3, 4]) {
      expect(buildWeekendFollowUpPlanSetup({ todayDow, takeoutFrequency: 2 })).toBeNull();
    }
  });

  it("maps all 5 one-tap check-in options to valid DB outcomes", () => {
    expect(deriveCheckInOutcome(["cooked_it"], "fine")).toBe("cooked_fine");
    expect(deriveCheckInOutcome(["cooked_it", "everyone_liked"], "easy")).toBe("cooked_loved");
    expect(deriveCheckInOutcome(["cooked_it", "too_much_work"], "too_much")).toBe("too_hard");
    expect(deriveCheckInOutcome(["leftovers"], null)).toBe("leftovers");
    expect(deriveCheckInOutcome(["ordered_in"], null)).toBe("ordered_out");
    expect(deriveCheckInOutcome(["ate_out"], null)).toBe("ordered_out");
    expect(deriveCheckInOutcome(["skipped"], null)).toBe("skipped");
  });
});