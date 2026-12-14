import type { PlanDay } from "@/components/planner/types";
import type { CheckInAction, ReshufflePlan } from "@/lib/reshuffle";

export const CHECKIN_ACTION_LABELS: Record<CheckInAction, string> = {
  cooked_it: "Cooked it",
  leftovers: "Leftovers",
  ordered_in: "Ordered in",
  ate_out: "Ate out",
  skipped: "Skipped",
};

/** Which of the five answers a stored check-in row represents, or null when it cannot be told. */
export function actionFromCheckIn(
  tags: readonly string[] | null | undefined,
  outcome?: string | null,
): CheckInAction | null {
  const t = new Set(tags ?? []);
  if (t.has("skipped")) return "skipped";
  if (t.has("ate_out")) return "ate_out";
  if (t.has("ordered_in") || t.has("ordered_out")) return "ordered_in";
  if (t.has("leftovers") || t.has("great_leftovers")) return "leftovers";
  if (t.has("cooked_it") || t.has("everyone_liked") || t.has("easy_win") || t.has("too_much_work")) return "cooked_it";
  switch (outcome) {
    case "skipped": return "skipped";
    case "ordered_out": return "ordered_in";
    case "leftovers": return "leftovers";
    case "cooked_loved":
    case "cooked_fine":
    case "too_hard": return "cooked_it";
    default: return null;
  }
}

/** The optional follow-up already given after "Cooked it", if any. */
export function followUpFromCheckIn(tags: readonly string[] | null | undefined): "loved" | "too_hard" | null {
  const t = new Set(tags ?? []);
  if (t.has("everyone_liked")) return "loved";
  if (t.has("too_much_work")) return "too_hard";
  return null;
}

/** A reshuffle can only be undone while every day it touched still holds what the reshuffle put there. */
export function canRevertReshuffle(days: readonly PlanDay[], plan: ReshufflePlan): boolean {
  return plan.updates.every((u) => {
    const day = days.find((d) => d.id === u.dayId);
    return Boolean(day) && day!.meal_name === u.after.meal_name && day!.meal_mode === u.after.meal_mode;
  });
}

export interface StoredReshuffle {
  plan: ReshufflePlan;
  carriedMealId: string | null;
}

const reshuffleKey = (dayId: string) => `ffos:reshuffle:${dayId}`;

/** Remember the reshuffle a check-in caused so changing the answer later (even after a reload) can undo it. */
export function saveStoredReshuffle(dayId: string, value: StoredReshuffle): void {
  try {
    localStorage.setItem(reshuffleKey(dayId), JSON.stringify(value));
  } catch {
    // Storage unavailable: the answer can still be changed, the plan just is not moved back.
  }
}

export function loadStoredReshuffle(dayId: string): StoredReshuffle | null {
  try {
    const raw = localStorage.getItem(reshuffleKey(dayId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredReshuffle;
    return parsed?.plan && Array.isArray(parsed.plan.updates) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearStoredReshuffle(dayId: string): void {
  try {
    localStorage.removeItem(reshuffleKey(dayId));
  } catch {
    // ignore
  }
}

const MEAL_RATING_LABELS: Record<string, string> = {
  loved: "Loved it",
  okay: "Okay",
  kids_refused: "Kids refused",
  too_hard: "Too much work",
  good_leftovers: "Good leftovers",
  reorder_worthy: "Reorder-worthy",
};

/** Label for a rating. A missing or unknown rating is never presented as an "Okay" rating. */
export function mealRatingLabel(feedback: string | null | undefined): string {
  return (feedback && MEAL_RATING_LABELS[feedback]) || "Cooked";
}
