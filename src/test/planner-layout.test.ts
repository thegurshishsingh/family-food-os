import { describe, expect, it } from "vitest";
import { isCheckInFirst, weekSwitchLabel, weekToOpen } from "@/lib/plannerLayout";

const at = (h: number, m: number) => new Date(2026, 11, 21, h, m, 0);

describe("plan first by day, check-in first in the evening", () => {
  it("keeps the plan first at 5:59 PM", () => expect(isCheckInFirst(at(17, 59))).toBe(false));
  it("puts the check-in first at 6:00 PM", () => expect(isCheckInFirst(at(18, 0))).toBe(true));
  it("keeps the check-in first until midnight, then the plan again", () => {
    expect(isCheckInFirst(at(23, 59))).toBe(true);
    expect(isCheckInFirst(at(0, 0))).toBe(false);
  });
  it("always shows the plan first right after it is created", () => expect(isCheckInFirst(at(20, 0), true)).toBe(false));
});

describe("which week the planner opens", () => {
  const base = { thisWeekStart: "2026-12-14", nextWeekExists: true };
  it("opens this week on a weekday", () => {
    expect(weekToOpen({ ...base, todayDow: 2, remainingUnloggedDows: [] })).toBe("2026-12-14");
  });
  it("opens this week on Saturday while a night is still unlogged", () => {
    expect(weekToOpen({ ...base, todayDow: 5, remainingUnloggedDows: [6] })).toBe("2026-12-14");
  });
  it("opens next week on the weekend once this week is all logged", () => {
    expect(weekToOpen({ ...base, todayDow: 6, remainingUnloggedDows: [3] })).toBe("2026-12-21");
  });
  it("stays on this week when next week has no plan", () => {
    expect(weekToOpen({ ...base, nextWeekExists: false, todayDow: 6, remainingUnloggedDows: [] })).toBe("2026-12-14");
  });
  it("labels the switch with real date ranges", () => {
    expect(weekSwitchLabel("this", "2026-12-14")).toBe("This week · Dec 14–20");
    expect(weekSwitchLabel("next", "2026-12-28")).toBe("Next week · Dec 28–Jan 3");
  });
});
