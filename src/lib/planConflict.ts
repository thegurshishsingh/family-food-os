export interface PlanConflict {
  conflict: "week_has_history" | "nothing_left_to_plan";
  week_start?: string;
  logged_count?: number;
}

/** Reads the conflict body generate-meal-plan returns with a 409, or null for any other error. */
export async function readPlanConflict(error: unknown): Promise<PlanConflict | null> {
  try {
    const context = (error as { context?: { status?: number; clone?: () => Response; json?: () => Promise<unknown> } })?.context;
    if (!context || context.status !== 409) return null;
    const body = (await (context.clone ? context.clone().json() : context.json?.())) as PlanConflict | undefined;
    return body && (body.conflict === "week_has_history" || body.conflict === "nothing_left_to_plan") ? body : null;
  } catch {
    return null;
  }
}

export function planConflictMessage(conflict: PlanConflict): string {
  if (conflict.conflict === "nothing_left_to_plan") {
    return "There are no days left to replan this week. Nothing was changed.";
  }
  const n = conflict.logged_count ?? 0;
  return `This week already has ${n} logged dinner${n === 1 ? "" : "s"}, so nothing was changed. Use "Adjust this week" to replace only the days still ahead.`;
}
