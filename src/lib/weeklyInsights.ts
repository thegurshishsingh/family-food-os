import { getMondayForDate, getWeekdayMon0 } from "@/lib/weekDates";

export interface InsightDinner {
  plan_date: string | null;
  outcome: string | null;
  effort_level: string | null;
  tags: string[] | null;
}

export type Insight = { emoji: string; text: string; confidence: "high" | "medium" };

export interface InsightSummary {
  insights: Insight[];
  /** Distinct weeks that have a logged dinner, at most 4. */
  weeks: number;
  logged: number;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ORDERED_TAGS = ["ordered_out", "ordered_in", "ate_out", "ordered_different", "ordered_suggested"];
export const MIN_INSIGHT_WEEKS = 2;
export const MIN_INSIGHT_DINNERS = 5;

const has = (row: InsightDinner, tags: string[]) => (row.tags ?? []).some((t) => tags.includes(t));
const wasOrdered = (row: InsightDinner) => row.outcome === "ordered_out" || has(row, ORDERED_TAGS);

/**
 * Insights come only from dinners the family logged, on days up to today.
 * What the plan scheduled (takeout nights, future weeks) is never counted.
 */
export function buildInsights(rows: InsightDinner[], today: string): InsightSummary {
  const logged = rows.filter((r) => !!r.plan_date && r.plan_date <= today);
  const weeks = Math.min(4, new Set(logged.map((r) => getMondayForDate(r.plan_date as string))).size);
  if (weeks < MIN_INSIGHT_WEEKS || logged.length < MIN_INSIGHT_DINNERS) {
    return { insights: [], weeks, logged: logged.length };
  }

  const byDow = new Map<number, InsightDinner[]>();
  for (const row of logged) {
    const dow = getWeekdayMon0(row.plan_date as string);
    byDow.set(dow, [...(byDow.get(dow) ?? []), row]);
  }

  const results: Insight[] = [];
  for (const [dow, list] of byDow) {
    const ordered = list.filter(wasOrdered).length;
    if (list.length >= 2 && ordered / list.length >= 0.5) {
      results.push({ emoji: "🍕", text: `${WEEKDAYS[dow]}s often become takeout nights`, confidence: ordered / list.length >= 0.75 ? "high" : "medium" });
    }
    const hard = list.filter((r) => r.effort_level === "too_much" || r.outcome === "too_hard" || has(r, ["too_much_work"])).length;
    if (hard >= 2 && hard / list.length >= 0.4) {
      results.push({ emoji: "😮‍💨", text: `${WEEKDAYS[dow]} meals should stay under 20 minutes`, confidence: hard / list.length >= 0.6 ? "high" : "medium" });
    }
  }

  const kidsRefused = logged.filter((r) => r.outcome === "kids_refused" || has(r, ["kids_refused"])).length;
  if (kidsRefused >= 2) {
    results.push({ emoji: "👶", text: "Kids prefer milder, familiar flavors — we'll adjust", confidence: kidsRefused >= 3 ? "high" : "medium" });
  }
  const easyWins = logged.filter((r) => has(r, ["easy_win"])).length;
  if (easyWins >= 3) {
    results.push({ emoji: "✅", text: "Quick meals are your most consistent wins", confidence: easyWins >= 5 ? "high" : "medium" });
  }
  const goodLeftovers = logged.filter((r) => r.outcome === "leftovers" || has(r, ["good_leftovers", "great_leftovers"])).length;
  if (goodLeftovers >= 2) {
    results.push({ emoji: "♻️", text: "Leftover nights are working great — keep them coming", confidence: goodLeftovers >= 3 ? "high" : "medium" });
  }

  results.sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === "high" ? -1 : 1));
  return { insights: results.slice(0, 4), weeks, logged: logged.length };
}

export function insightsFooter(weeks: number): string {
  return `Based on ${weeks} ${weeks === 1 ? "week" : "weeks"} of check-ins`;
}
