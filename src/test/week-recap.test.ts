import { describe, expect, it } from "vitest";
import { buildWeekRecap, getRecapWeekStart, type RecapLog, type RecapWeek } from "@/lib/weekRecap";

const weeks: RecapWeek[] = ["2026-11-30", "2026-11-23", "2026-11-16"].map((week_start, i) => ({
  week_start, plan_days: Array.from({ length: 7 }, (_, dow) => ({ id: `${i}-${dow}`, day_of_week: dow, meal_name: `Meal ${dow}`, meal_mode: "cook" })),
}));
const log = (date: string, id: string, outcome: string, tags: string[] = []): RecapLog => ({ plan_date: date, plan_day_id: id, outcome, tags });
const allLogs = weeks.flatMap((w, i) => w.plan_days.map(d => log(`${w.week_start.slice(0, 8)}${String(Number(w.week_start.slice(8)) + d.day_of_week).padStart(2, "0")}`, d.id, "cooked")));

describe("Sunday recap", () => {
  it("counts each planned dinner date only once across duplicated records", () => {
    const dinner = log("2026-11-30", "0-0", "cooked");
    const result = buildWeekRecap("2026-11-30", weeks, [dinner, dinner], [dinner], [], "2026-12-06");
    expect(result?.logged).toBe(1);
    expect(result?.planned).toBe(7);
  });
  it("uses check-in outcomes over ratings and separates ate out from ordered in", () => {
    const logs = [log("2026-11-30", "0-0", "cooked"), log("2026-12-01", "0-1", "cooked"), log("2026-12-02", "0-2", "leftovers")];
    const result = buildWeekRecap("2026-11-30", weeks, logs, [log("2026-11-30", "0-0", "ordered_out"), log("2026-12-01", "0-1", "ordered_out", ["ate_out"])], [], "2026-12-06");
    expect(result?.breakdown).toEqual({ "ordered in": 1, "ate out": 1, leftovers: 1 });
  });
  it("caps loved meals at three and excludes other weeks", () => {
    const result = buildWeekRecap("2026-11-30", weeks, [], [], [0, 1, 2, 3].map(d => ({ plan_day_id: `0-${d}`, feedback: "loved" })).concat([{ plan_day_id: "1-5", feedback: "loved" }]), "2026-12-06");
    expect(result?.loved).toEqual(["Meal 0", "Meal 1", "Meal 2"]);
  });
  it("requires the same weekday in at least two of the last three planned weeks", () => {
    const history = structuredClone(weeks);
    history[0].plan_days[2].was_swapped = true;
    history[1].plan_days[2].was_swapped = true;
    expect(buildWeekRecap("2026-11-30", history, allLogs, [], [], "2026-12-06")?.pattern).toEqual({ dayOfWeek: 2, weeks: 2 });
    history[1].plan_days[2].was_swapped = false;
    expect(buildWeekRecap("2026-11-30", history, allLogs, [], [], "2026-12-06")?.pattern).toBeNull();
  });
  it("recognizes missed and scrambled nights but not future unlogged nights", () => {
    const logs = allLogs.filter(l => !["0-1", "1-1"].includes(l.plan_day_id ?? ""));
    expect(buildWeekRecap("2026-11-30", weeks, logs, [], [], "2026-12-06")?.pattern).toEqual({ dayOfWeek: 1, weeks: 2 });
    expect(buildWeekRecap("2026-11-30", [weeks[0]], [], [], [], "2026-11-30")?.pattern).toBeNull();
  });
  it("hides when the recap week has no plan", () => {
    expect(buildWeekRecap("2026-12-07", weeks, [], [], [], "2026-12-07")).toBeNull();
  });
  it("shows the current week Sunday and the just-ended week Monday", () => {
    expect(getRecapWeekStart("2026-12-06")).toBe("2026-11-30");
    expect(getRecapWeekStart("2026-12-07")).toBe("2026-11-30");
  });
  it.each(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"])("hides on %s", today => {
    expect(getRecapWeekStart(today)).toBeNull();
  });
});