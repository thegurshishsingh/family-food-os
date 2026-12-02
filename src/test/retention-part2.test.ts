import { describe, expect, it } from "vitest";
import {
  MAX_PUSHES_PER_DAY,
  STREAK_SAVER_VARIANTS,
  TONIGHT_COOK_VARIANTS,
  TONIGHT_DINE_OUT_VARIANTS,
  TONIGHT_LEFTOVERS_VARIANTS,
  TONIGHT_TAKEOUT_VARIANTS,
  WEEKLY_PLAN_VARIANTS,
  buildStreakSaverCopy,
  buildTonightCopy,
  canSendMoreToday,
  computeStreakSnapshot,
  isWithinAllowedHours,
  selectVariant,
  shouldSendStreakSaver,
} from "../../supabase/functions/_shared/push-rules";
import {
  computeRetentionSummary,
  type RawRetentionData,
} from "@/lib/retentionMetrics";

describe("push channel protection rules", () => {
  it("enforces at most two pushes per household per local day", () => {
    expect(MAX_PUSHES_PER_DAY).toBe(2);
    expect(canSendMoreToday(0)).toBe(true);
    expect(canSendMoreToday(1)).toBe(true);
    expect(canSendMoreToday(2)).toBe(false);
    expect(canSendMoreToday(3)).toBe(false);
  });

  it("blocks quiet hours before 9 am and after 9 pm local", () => {
    expect(isWithinAllowedHours({ hour: 8, minute: 59 })).toBe(false);
    expect(isWithinAllowedHours({ hour: 9, minute: 0 })).toBe(true);
    expect(isWithinAllowedHours({ hour: 16, minute: 30 })).toBe(true);
    expect(isWithinAllowedHours({ hour: 20, minute: 0 })).toBe(true);
    expect(isWithinAllowedHours({ hour: 21, minute: 0 })).toBe(true);
    expect(isWithinAllowedHours({ hour: 21, minute: 1 })).toBe(false);
    expect(isWithinAllowedHours({ hour: 23, minute: 0 })).toBe(false);
  });

  it("sends streak saver only when unlogged, streak >= 2, and not held only by a freeze", () => {
    // Logged yesterday and the day before -> streak 2, not logged today -> send
    const activeStreak = computeStreakSnapshot(["2026-12-04", "2026-12-05"], "2026-12-06");
    expect(activeStreak).toEqual({
      current: 2,
      loggedToday: false,
      freezeOnlyKeepingStreak: false,
    });
    expect(shouldSendStreakSaver(activeStreak)).toBe(true);

    // Already logged today -> do not send
    const loggedToday = computeStreakSnapshot(["2026-12-05", "2026-12-06"], "2026-12-06");
    expect(shouldSendStreakSaver(loggedToday)).toBe(false);

    // Streak of only 1 -> do not send
    const streakOne = computeStreakSnapshot(["2026-12-05"], "2026-12-06");
    expect(streakOne.current).toBe(1);
    expect(shouldSendStreakSaver(streakOne)).toBe(false);

    // Missed yesterday, so a freeze is the only thing keeping the 3-night streak alive -> do not send
    const freezeHeld = computeStreakSnapshot(
      ["2026-12-02", "2026-12-03", "2026-12-04"],
      "2026-12-06",
    );
    expect(freezeHeld.current).toBe(3);
    expect(freezeHeld.freezeOnlyKeepingStreak).toBe(true);
    expect(shouldSendStreakSaver(freezeHeld)).toBe(false);
  });

  it("rotates wording without repeating any variant sent within 5 days and avoids exclamation marks", () => {
    const used: string[] = [];
    for (let day = 1; day <= 5; day++) {
      const chosen = selectVariant(TONIGHT_COOK_VARIANTS, used, `hh1:2026-12-0${day}:dinner_reveal`);
      expect(used).not.toContain(chosen.id);
      used.push(chosen.id);
    }
    expect(new Set(used).size).toBe(5);

    const cookCopy = buildTonightCopy(
      { mealName: "sheet-pan chicken", mealMode: "cook", prepTimeMinutes: 25 },
      [],
      "seed-1",
    );
    expect(cookCopy.body).toContain("sheet-pan chicken");
    expect(cookCopy.body).toContain("25 minutes");

    const takeoutCopy = buildTonightCopy(
      { mealName: "Thai", mealMode: "takeout", prepTimeMinutes: null },
      [],
      "seed-1",
    );
    expect(takeoutCopy.body.toLowerCase()).toContain("takeout");

    const leftoversCopy = buildTonightCopy(
      { mealName: "chili", mealMode: "leftovers", prepTimeMinutes: null },
      [],
      "seed-1",
    );
    expect(leftoversCopy.body.toLowerCase()).toContain("leftover chili");

    const saverCopy = buildStreakSaverCopy(5, [], "seed-1");
    expect(saverCopy.body).toContain("5-night streak");

    // Verify no variant across any pool contains exclamation marks
    const allRendered = [
      ...TONIGHT_COOK_VARIANTS.map((v) => v.render({ mealName: "pasta", prepTimeMinutes: 20 })),
      ...TONIGHT_TAKEOUT_VARIANTS.map((v) => v.render({})),
      ...TONIGHT_DINE_OUT_VARIANTS.map((v) => v.render({})),
      ...TONIGHT_LEFTOVERS_VARIANTS.map((v) => v.render({ mealName: "chili" })),
      ...STREAK_SAVER_VARIANTS.map((v) => v.render({ streak: 4 })),
      ...WEEKLY_PLAN_VARIANTS.map((v) => v.render({})),
    ];
    for (const item of allRendered) {
      expect(item.title).not.toContain("!");
      expect(item.body).not.toContain("!");
    }
  });
});

describe("admin retention metrics", () => {
  const now = new Date("2026-12-14T18:00:00Z");

  const fixture: RawRetentionData = {
    households: [
      {
        household_id: "h-current",
        owner_id: "u-current",
        household_name: "Current Family",
        display_name: "Current Family",
        is_study_family: true,
        account_created_at: "2026-12-01T10:00:00Z",
        timezone: "UTC",
      },
      {
        household_id: "h-new",
        owner_id: "u-new",
        household_name: "New Family",
        display_name: "New Family",
        is_study_family: true,
        account_created_at: "2026-12-14T10:00:00Z",
        timezone: "UTC",
      },
      {
        household_id: "h-returning",
        owner_id: "u-returning",
        household_name: "Returning Family",
        display_name: "Returning Family",
        is_study_family: false,
        account_created_at: "2026-12-01T10:00:00Z",
        timezone: "UTC",
      },
      {
        household_id: "h-quiet",
        owner_id: "u-quiet",
        household_name: "Quiet Family",
        display_name: "Quiet Family",
        is_study_family: true,
        account_created_at: "2026-12-01T10:00:00Z",
        timezone: "UTC",
      },
    ],
    checkins: [
      // h-current: logged Dec 11, missed Dec 12 (freeze), logged Dec 13, logged Dec 14 (today)
      { household_id: "h-current", plan_date: "2026-12-11", created_at: "2026-12-11T19:00:00Z" },
      { household_id: "h-current", plan_date: "2026-12-13", created_at: "2026-12-13T19:00:00Z" },
      { household_id: "h-current", plan_date: "2026-12-14", created_at: "2026-12-14T19:00:00Z" },
      // h-new: first check-in ever today (Dec 14)
      { household_id: "h-new", plan_date: "2026-12-14", created_at: "2026-12-14T19:00:00Z" },
      // h-returning: logged Dec 5, none in Dec 8..13, logged Dec 14
      { household_id: "h-returning", plan_date: "2026-12-05", created_at: "2026-12-05T19:00:00Z" },
      { household_id: "h-returning", plan_date: "2026-12-14", created_at: "2026-12-14T19:00:00Z" },
      // h-quiet: logged Dec 4, nothing in last 7 days (Dec 8..14)
      { household_id: "h-quiet", plan_date: "2026-12-04", created_at: "2026-12-04T19:00:00Z" },
    ],
    reshuffles: [
      { household_id: "h-current", created_at: "2026-12-14T18:30:00Z" },
      { household_id: "h-returning", created_at: "2026-12-14T19:15:00Z" },
    ],
    weekly_plans: [
      { household_id: "h-current", week_start: "2026-12-07", created_at: "2026-12-06T12:00:00Z" },
      { household_id: "h-current", week_start: "2026-12-14", created_at: "2026-12-13T12:00:00Z" },
      { household_id: "h-new", week_start: "2026-12-14", created_at: "2026-12-14T10:12:00Z" },
      { household_id: "h-returning", week_start: "2026-12-01", created_at: "2026-12-01T10:20:00Z" },
      { household_id: "h-returning", week_start: "2026-12-14", created_at: "2026-12-14T11:00:00Z" },
    ],
    first_plan_events: [
      { user_id: "u-current", created_at: "2026-12-01T10:06:00Z" }, // 6 min
      { user_id: "u-new", created_at: "2026-12-14T10:12:00Z" }, // 12 min
      { user_id: "u-returning", created_at: "2026-12-01T10:30:00Z" }, // 30 min
    ],
  };

  it("computes today counts, 14-day table, freezes, reshuffles, time to first plan, and second-week plans", () => {
    const all = computeRetentionSummary(fixture, { studyOnly: false, now, days: 14 });

    expect(all.today.date).toBe("2026-12-14");
    expect(all.today.currentFamilies).toBe(1);
    expect(all.today.newFamilies).toBe(1);
    expect(all.today.returningFamilies).toBe(1);
    expect(all.today.goneQuietFamilies).toBe(1);
    expect(all.today.checkIns).toBe(3);
    expect(all.today.reshuffles).toBe(2);
    expect(all.daily).toHaveLength(14);

    // Dec 12 was covered by a streak freeze for h-current
    const dec12 = all.daily.find((d) => d.date === "2026-12-12");
    expect(dec12?.streakFreezesUsed).toBe(1);

    // Median of [6, 12, 30] = 12 minutes
    expect(all.medianMinutesToFirstPlan).toBe(12);
    expect(all.timeToFirstPlan).toHaveLength(3);

    // h-current and h-returning both have 2 distinct week_starts
    expect(all.secondWeekPlanCount).toBe(2);
  });

  it("filters cleanly to study families only", () => {
    const study = computeRetentionSummary(fixture, { studyOnly: true, now, days: 14 });

    expect(study.totalHouseholds).toBe(3);
    expect(study.today.currentFamilies).toBe(1);
    expect(study.today.newFamilies).toBe(1);
    expect(study.today.returningFamilies).toBe(0);
    expect(study.today.goneQuietFamilies).toBe(1);
    expect(study.today.reshuffles).toBe(1);
    // Median of [6, 12] = 9 minutes
    expect(study.medianMinutesToFirstPlan).toBe(9);
    expect(study.secondWeekPlanCount).toBe(1);
  });
});