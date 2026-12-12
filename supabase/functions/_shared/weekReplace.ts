// Pure rules that protect a week the family is already living in.
// Shared by generate-meal-plan and the frontend tests; no Deno or browser APIs.

export interface WeekReplaceInput {
  /** Day indices (0 = Monday .. 6 = Sunday) that exist in the plan already saved for the target week. */
  existingDays: number[];
  /** Day indices with a check-in or rating. */
  loggedDays: number[];
  /** Today's index relative to the target week's Monday. Negative for a future week, above 6 for a past one. */
  todayIdx: number;
  replaceConfirmed: boolean;
  hasExistingPlan: boolean;
}

export type WeekReplaceDecision =
  | { action: "create" }
  | { action: "overwrite" }
  | { action: "conflict"; loggedCount: number }
  | { action: "nothing_ahead"; loggedCount: number }
  | { action: "replace_rest"; loggedCount: number; keepDays: number[]; regenerateDays: number[] };

export function decideWeekReplace(input: WeekReplaceInput): WeekReplaceDecision {
  if (!input.hasExistingPlan) return { action: "create" };
  const logged = [...new Set(input.loggedDays)].filter((d) => d >= 0 && d <= 6);
  const loggedCount = logged.length;
  if (loggedCount === 0 && !input.replaceConfirmed) return { action: "overwrite" };
  if (!input.replaceConfirmed) return { action: "conflict", loggedCount };

  // Keep every day up to and including today, plus anything already logged.
  const loggedSet = new Set(logged);
  const regenerateDays: number[] = [];
  for (let d = 0; d <= 6; d++) {
    if (d > input.todayIdx && !loggedSet.has(d)) regenerateDays.push(d);
  }
  const regenSet = new Set(regenerateDays);
  const keepDays = [...new Set(input.existingDays)].filter((d) => !regenSet.has(d)).sort((a, b) => a - b);
  if (regenerateDays.length === 0) return { action: "nothing_ahead", loggedCount };
  return { action: "replace_rest", loggedCount, keepDays, regenerateDays };
}

/** Which week a wizard request targets. "next" always means the Monday after the current week. */
export function resolveTargetWeekStart(
  currentMonday: string,
  defaultMonday: string,
  targetWeek: unknown,
  addDays: (date: string, days: number) => string,
): string {
  return targetWeek === "next" ? addDays(currentMonday, 7) : defaultMonday;
}

/** Limit day-specific wizard choices to the days that are actually being planned. */
export function restrictSetupToDays<T extends Record<string, unknown>>(setup: T, days: number[]): T {
  const allowed = new Set(days);
  const out: Record<string, unknown> = { ...setup };
  for (const key of ["takeout_days", "dine_out_days", "leftover_days"]) {
    if (Array.isArray(out[key])) out[key] = (out[key] as number[]).filter((d) => allowed.has(d));
  }
  const assignments = out.saved_meal_day_assignments;
  if (assignments && typeof assignments === "object") {
    out.saved_meal_day_assignments = Object.fromEntries(
      Object.entries(assignments as Record<string, number>).filter(([, d]) => allowed.has(d)),
    );
  }
  return out as T;
}
