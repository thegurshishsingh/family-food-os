import { describe, expect, it } from "vitest";
import { buildInsights, insightsFooter, type InsightDinner } from "@/lib/weeklyInsights";

const row = (plan_date: string, outcome: string | null = "cooked_fine", tags: string[] = []): InsightDinner => ({ plan_date, outcome, effort_level: null, tags });
const today = "2026-12-20"; // Sunday

describe("What we've learned", () => {
  it("shows nothing for a new family with no logged dinners", () => {
    expect(buildInsights([], today)).toEqual({ insights: [], weeks: 0, logged: 0 });
  });
  it("needs two weeks and five logged dinners", () => {
    const oneWeek = ["14", "15", "16", "17", "18"].map((d) => row(`2026-12-${d}`, "ordered_out"));
    expect(buildInsights(oneWeek, today).insights).toEqual([]);
    const fourLogs = [row("2026-12-12", "ordered_out"), row("2026-12-19", "ordered_out"), row("2026-12-14"), row("2026-12-15")];
    expect(buildInsights(fourLogs, today).insights).toEqual([]);
  });
  it("names a takeout weekday only when it was logged twice and half were ordered", () => {
    const rows = [row("2026-12-12", "ordered_out"), row("2026-12-19", null, ["ate_out"]), row("2026-12-14"), row("2026-12-15"), row("2026-12-08"), row("2026-12-18", "ordered_out")];
    const summary = buildInsights(rows, today);
    expect(summary.insights.map((i) => i.text)).toEqual(["Saturdays often become takeout nights"]);
    expect(summary.weeks).toBe(2);
  });
  it("ignores future dates", () => {
    const rows = [row("2026-12-26", "ordered_out"), row("2027-01-02", "ordered_out"), row("2026-12-14"), row("2026-12-15"), row("2026-12-08")];
    const summary = buildInsights(rows, today);
    expect(summary.logged).toBe(3);
    expect(summary.insights).toEqual([]);
  });
  it("counts weeks honestly in the footer", () => {
    expect(insightsFooter(1)).toBe("Based on 1 week of check-ins");
    expect(insightsFooter(3)).toBe("Based on 3 weeks of check-ins");
  });
});
