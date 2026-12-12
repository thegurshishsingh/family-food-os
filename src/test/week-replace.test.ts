import { describe, it, expect } from "vitest";
import { decideWeekReplace, resolveTargetWeekStart, restrictSetupToDays } from "../../supabase/functions/_shared/weekReplace";
import { addDaysToDateString } from "@/lib/weekDates";
import { planConflictMessage, readPlanConflict } from "@/lib/planConflict";

const week = [0, 1, 2, 3, 4, 5, 6];

describe("regenerating never destroys a lived-in week", () => {
  it("creates freely when the week has no plan", () => {
    expect(decideWeekReplace({ hasExistingPlan: false, existingDays: [], loggedDays: [], todayIdx: 0, replaceConfirmed: false }))
      .toEqual({ action: "create" });
  });

  it("refuses to replace a week with logged dinners unless confirmed", () => {
    expect(decideWeekReplace({ hasExistingPlan: true, existingDays: week, loggedDays: [0, 1, 1], todayIdx: 2, replaceConfirmed: false }))
      .toEqual({ action: "conflict", loggedCount: 2 });
  });

  it("allows overwriting a week nobody has logged", () => {
    expect(decideWeekReplace({ hasExistingPlan: true, existingDays: week, loggedDays: [], todayIdx: -1, replaceConfirmed: false }))
      .toEqual({ action: "overwrite" });
  });

  it("keeps today and earlier and only regenerates the days ahead when confirmed", () => {
    const d = decideWeekReplace({ hasExistingPlan: true, existingDays: week, loggedDays: [0, 1], todayIdx: 2, replaceConfirmed: true });
    expect(d).toEqual({ action: "replace_rest", loggedCount: 2, keepDays: [0, 1, 2], regenerateDays: [3, 4, 5, 6] });
  });

  it("never regenerates a logged day, even one ahead of today", () => {
    const d = decideWeekReplace({ hasExistingPlan: true, existingDays: week, loggedDays: [4], todayIdx: 2, replaceConfirmed: true });
    expect(d.action === "replace_rest" && d.regenerateDays).toEqual([3, 5, 6]);
    expect(d.action === "replace_rest" && d.keepDays).toContain(4);
  });

  it("keeps a Monday that is being lived in when the wizard runs on Monday", () => {
    const d = decideWeekReplace({ hasExistingPlan: true, existingDays: week, loggedDays: [0], todayIdx: 0, replaceConfirmed: true });
    expect(d.action === "replace_rest" && d.keepDays).toEqual([0]);
  });

  it("changes nothing on Sunday, when no days are ahead", () => {
    expect(decideWeekReplace({ hasExistingPlan: true, existingDays: week, loggedDays: [0, 3], todayIdx: 6, replaceConfirmed: true }))
      .toEqual({ action: "nothing_ahead", loggedCount: 2 });
  });

  it("targets next Monday when the wizard asks for next week, even on a Monday", () => {
    expect(resolveTargetWeekStart("2026-11-30", "2026-11-30", "next", addDaysToDateString)).toBe("2026-12-07");
    expect(resolveTargetWeekStart("2026-11-30", "2026-11-30", undefined, addDaysToDateString)).toBe("2026-11-30");
  });

  it("drops wizard day choices that fall on kept days", () => {
    const out = restrictSetupToDays(
      { takeout_days: [1, 4], leftover_days: [2], dine_out_days: [5], saved_meal_day_assignments: { Chili: 0, Tacos: 5 } },
      [3, 4, 5, 6],
    );
    expect(out).toEqual({ takeout_days: [4], leftover_days: [], dine_out_days: [5], saved_meal_day_assignments: { Tacos: 5 } });
  });

  it("reads the conflict response and explains it plainly", async () => {
    const error = { context: new Response(JSON.stringify({ conflict: "week_has_history", week_start: "2026-11-30", logged_count: 3 }), { status: 409 }) };
    const conflict = await readPlanConflict(error);
    expect(conflict?.logged_count).toBe(3);
    expect(planConflictMessage(conflict!)).toContain("3 logged dinners");
    expect(await readPlanConflict(new Error("boom"))).toBeNull();
  });
});
