// Shared pure push notification decision and copy-rotation rules.
// Imported by dispatch-scheduled-pushes and unit tests.

export type PushSlot = "dinner_reveal" | "evening_checkin" | "weekly_plan_ready";

export const MAX_PUSHES_PER_DAY = 2;
export const QUIET_START_MINUTES = 9 * 60; // 09:00 local
export const QUIET_END_MINUTES = 21 * 60; // 21:00 local
export const VARIANT_COOLDOWN_DAYS = 5;

// UTC is the legacy database default, not a confirmed device location.
export function resolvePushTimezone(timezone: string | null | undefined): string {
  if (!timezone || timezone === "UTC") return "America/Chicago";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return timezone;
  } catch {
    return "America/Chicago";
  }
}

export function localHMW(timezone: string, now: Date): {
  hour: number; minute: number; weekday: number; dateKey: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: resolvePushTimezone(timezone),
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    hour: Number(part("hour")), minute: Number(part("minute")),
    weekday: weekdays[part("weekday")],
    dateKey: `${part("year")}-${part("month")}-${part("day")}`,
  };
}

export const DEFAULT_SLOT_TIMES: Record<PushSlot, { hour: number; minute: number }> = {
  dinner_reveal: { hour: 15, minute: 30 },
  evening_checkin: { hour: 19, minute: 30 },
  weekly_plan_ready: { hour: 9, minute: 0 },
};

/** Parse a saved time such as "15:30" or "19:30:00"; anything unreadable uses the fallback. */
export function parseSlotTime(
  value: string | null | undefined,
  fallback: { hour: number; minute: number },
): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
  if (!m) return fallback;
  const hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  if (hour > 23 || minute > 59) return fallback;
  return { hour, minute };
}

/** True when the chosen local time fell inside the last `windowMin` minutes (the scheduler's interval). */
export function slotJustPassed(
  local: { hour: number; minute: number },
  slotHour: number,
  slotMinute: number,
  windowMin: number,
): boolean {
  const diff = local.hour * 60 + local.minute - (slotHour * 60 + slotMinute);
  return diff >= 0 && diff < windowMin;
}

export interface TonightPlan {
  mealName: string | null;
  mealMode: string;
  prepTimeMinutes: number | null;
}

export interface StreakSnapshot {
  current: number;
  loggedToday: boolean;
  freezeOnlyKeepingStreak: boolean;
}

export interface CopyVariant<TArgs> {
  id: string;
  render: (args: TArgs) => { title: string; body: string };
}

export function isWithinAllowedHours(local: { hour: number; minute: number }): boolean {
  const totalMinutes = local.hour * 60 + local.minute;
  return totalMinutes >= QUIET_START_MINUTES && totalMinutes <= QUIET_END_MINUTES;
}

export function canSendMoreToday(sentTodayCount: number): boolean {
  return sentTodayCount < MAX_PUSHES_PER_DAY;
}

export function shouldSendStreakSaver(streak: StreakSnapshot | null | undefined): boolean {
  if (!streak) return false;
  if (streak.loggedToday) return false;
  if (streak.current < 2) return false;
  if (streak.freezeOnlyKeepingStreak) return false;
  return true;
}

function daysBetweenKeys(a: string, b: string): number {
  return Math.round(
    (new Date(a + "T00:00:00Z").getTime() - new Date(b + "T00:00:00Z").getTime()) / 86_400_000,
  );
}

/**
 * Compute streak status from YYYY-MM-DD dinner plan_dates up to todayKey.
 * Mirrors src/lib/gamification.ts: up to 2 freezes, auto-used on missed nights,
 * 1 earned back per 7 logged nights.
 */
export function computeStreakSnapshot(dateKeys: string[], todayKey: string): StreakSnapshot {
  const keys = [...new Set(dateKeys)]
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= todayKey)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (!keys.length) {
    return { current: 0, loggedToday: false, freezeOnlyKeepingStreak: false };
  }

  let freezes = 2;
  let current = 1;
  let loggedSinceEarn = 1;

  for (let i = 1; i < keys.length; i++) {
    const missed = daysBetweenKeys(keys[i], keys[i - 1]) - 1;
    if (missed === 0) {
      current += 1;
    } else if (missed > 0 && missed <= freezes) {
      freezes -= missed;
      current += 1;
    } else {
      current = 1;
    }
    loggedSinceEarn += 1;
    if (loggedSinceEarn >= 7) {
      loggedSinceEarn -= 7;
      freezes = Math.min(2, freezes + 1);
    }
  }

  const lastLogged = keys[keys.length - 1];
  const diffTail = daysBetweenKeys(todayKey, lastLogged);
  const loggedToday = diffTail === 0;
  const missedTail = Math.max(0, diffTail - 1);

  if (!loggedToday && missedTail > freezes) {
    return { current: 0, loggedToday: false, freezeOnlyKeepingStreak: false };
  }

  const freezeOnlyKeepingStreak = !loggedToday && missedTail > 0;
  return { current, loggedToday, freezeOnlyKeepingStreak };
}

function formatCookMeal(mealName: string | null, prepTimeMinutes: number | null): string {
  const name = mealName?.trim() || "tonight's dinner";
  if (typeof prepTimeMinutes === "number" && prepTimeMinutes > 0) {
    return `${name}, ${prepTimeMinutes} minutes`;
  }
  return name;
}

function formatLeftoverLabel(mealName: string | null): string {
  const trimmed = mealName?.trim();
  if (!trimmed) return "leftovers";
  if (/^leftover/i.test(trimmed)) return trimmed.toLowerCase();
  return `leftover ${trimmed}`;
}

function capitalizeFirst(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export const TONIGHT_COOK_VARIANTS: CopyVariant<{ mealName: string | null; prepTimeMinutes: number | null }>[] = [
  {
    id: "tonight_cook_1",
    render: ({ mealName, prepTimeMinutes }) => ({
      title: "Tonight's dinner",
      body: `Tonight: ${formatCookMeal(mealName, prepTimeMinutes)}. Everything's on your list.`,
    }),
  },
  {
    id: "tonight_cook_2",
    render: ({ mealName, prepTimeMinutes }) => ({
      title: "On the plan tonight",
      body: `${formatCookMeal(mealName, prepTimeMinutes)} is up tonight. Switch to a backup in one tap if plans changed.`,
    }),
  },
  {
    id: "tonight_cook_3",
    render: ({ mealName, prepTimeMinutes }) => ({
      title: "Dinner tonight",
      body: `${formatCookMeal(mealName, prepTimeMinutes)}. Open the plan when you're ready to start.`,
    }),
  },
  {
    id: "tonight_cook_4",
    render: ({ mealName, prepTimeMinutes }) => ({
      title: "Tonight's plan",
      body: `You've got ${formatCookMeal(mealName, prepTimeMinutes)} on the plan tonight.`,
    }),
  },
  {
    id: "tonight_cook_5",
    render: ({ mealName, prepTimeMinutes }) => ({
      title: "Ready for tonight",
      body: `${formatCookMeal(mealName, prepTimeMinutes)} is tonight's dinner. Tap for steps or a quick backup.`,
    }),
  },
];

export const TONIGHT_TAKEOUT_VARIANTS: CopyVariant<Record<string, never>>[] = [
  {
    id: "tonight_takeout_1",
    render: () => ({
      title: "Tonight's dinner",
      body: "Tonight is your takeout night. No cooking.",
    }),
  },
  {
    id: "tonight_takeout_2",
    render: () => ({
      title: "Takeout night",
      body: "No cooking tonight. Your plan has takeout on the calendar.",
    }),
  },
  {
    id: "tonight_takeout_3",
    render: () => ({
      title: "Kitchen's off tonight",
      body: "Takeout is on the plan for tonight. Nothing to prep.",
    }),
  },
  {
    id: "tonight_takeout_4",
    render: () => ({
      title: "Tonight's plan",
      body: "You planned takeout tonight. Take the night off from cooking.",
    }),
  },
  {
    id: "tonight_takeout_5",
    render: () => ({
      title: "Dinner tonight",
      body: "Takeout night is on the plan. No prep or dishes tonight.",
    }),
  },
];

export const TONIGHT_DINE_OUT_VARIANTS: CopyVariant<Record<string, never>>[] = [
  {
    id: "tonight_dine_out_1",
    render: () => ({
      title: "Tonight's dinner",
      body: "Tonight is a dine-out night. No cooking.",
    }),
  },
  {
    id: "tonight_dine_out_2",
    render: () => ({
      title: "Eating out tonight",
      body: "No cooking tonight. Dinner out is on your plan.",
    }),
  },
  {
    id: "tonight_dine_out_3",
    render: () => ({
      title: "Kitchen's off tonight",
      body: "You've got dinner out on the plan tonight. Nothing to prep.",
    }),
  },
  {
    id: "tonight_dine_out_4",
    render: () => ({
      title: "Tonight's plan",
      body: "Dine-out night is on the calendar. Enjoy the break from cooking.",
    }),
  },
  {
    id: "tonight_dine_out_5",
    render: () => ({
      title: "Dinner tonight",
      body: "Dinner out tonight. No prep needed.",
    }),
  },
];

export const TONIGHT_LEFTOVERS_VARIANTS: CopyVariant<{ mealName: string | null }>[] = [
  {
    id: "tonight_leftovers_1",
    render: ({ mealName }) => ({
      title: "Tonight's dinner",
      body: `Tonight: ${formatLeftoverLabel(mealName)}. Nothing to cook.`,
    }),
  },
  {
    id: "tonight_leftovers_2",
    render: ({ mealName }) => ({
      title: "Leftovers night",
      body: `${capitalizeFirst(formatLeftoverLabel(mealName))} on the plan tonight. Just reheat and eat.`,
    }),
  },
  {
    id: "tonight_leftovers_3",
    render: ({ mealName }) => ({
      title: "Easy night tonight",
      body: `You have ${formatLeftoverLabel(mealName)} planned for tonight. No cooking needed.`,
    }),
  },
  {
    id: "tonight_leftovers_4",
    render: ({ mealName }) => ({
      title: "Tonight's plan",
      body: `${capitalizeFirst(formatLeftoverLabel(mealName))} tonight. Kitchen stays clean.`,
    }),
  },
  {
    id: "tonight_leftovers_5",
    render: ({ mealName }) => ({
      title: "Dinner tonight",
      body: `Tonight is ${formatLeftoverLabel(mealName)}. Warm it up whenever you're ready.`,
    }),
  },
];

export const STREAK_SAVER_VARIANTS: CopyVariant<{ streak: number }>[] = [
  {
    id: "streak_saver_1",
    render: ({ streak }) => ({
      title: "Keep your streak going",
      body: `Log tonight in one tap to keep your ${streak}-night streak.`,
    }),
  },
  {
    id: "streak_saver_2",
    render: ({ streak }) => ({
      title: "Quick dinner check-in",
      body: `One tap logs tonight and keeps your ${streak}-night streak going.`,
    }),
  },
  {
    id: "streak_saver_3",
    render: ({ streak }) => ({
      title: "Still time to log tonight",
      body: `Tap how dinner went to keep your ${streak}-night streak.`,
    }),
  },
  {
    id: "streak_saver_4",
    render: ({ streak }) => ({
      title: "Before the night wraps up",
      body: `Your ${streak}-night streak is one tap away from another night.`,
    }),
  },
  {
    id: "streak_saver_5",
    render: ({ streak }) => ({
      title: "One tap for tonight",
      body: `Cooked, takeout, or skipped — log tonight to keep your ${streak}-night streak.`,
    }),
  },
];

export const WEEKLY_PLAN_VARIANTS: CopyVariant<Record<string, never>>[] = [
  {
    id: "weekly_plan_1",
    render: () => ({
      title: "Next week's dinners",
      body: "Set up dinners for the week ahead in a couple of taps.",
    }),
  },
  {
    id: "weekly_plan_2",
    render: () => ({
      title: "Plan the week ahead",
      body: "A few minutes now keeps weeknight dinners off your mind.",
    }),
  },
  {
    id: "weekly_plan_3",
    render: () => ({
      title: "Ready for next week",
      body: "Build next week's dinner plan whenever you have a moment.",
    }),
  },
  {
    id: "weekly_plan_4",
    render: () => ({
      title: "Fresh week ahead",
      body: "Your next weekly dinner plan is ready to set up.",
    }),
  },
  {
    id: "weekly_plan_5",
    render: () => ({
      title: "New week, simple dinners",
      body: "Open the planner to lock in dinners for the coming week.",
    }),
  },
];

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Pick a variant from `pool` that is not in `recentVariantIds` (last 5 days).
 * Uses `seed` for deterministic spread across households and days.
 */
export function selectVariant<TArgs>(
  pool: CopyVariant<TArgs>[],
  recentVariantIds: Iterable<string>,
  seed: string,
): CopyVariant<TArgs> {
  const recent = new Set(recentVariantIds);
  const eligible = pool.filter((v) => !recent.has(v.id));
  const candidates = eligible.length > 0 ? eligible : pool;
  return candidates[hashSeed(seed) % candidates.length];
}

export function buildTonightCopy(
  plan: TonightPlan,
  recentVariantIds: Iterable<string>,
  seed: string,
): { variantId: string; title: string; body: string } {
  if (plan.mealMode === "takeout") {
    const v = selectVariant(TONIGHT_TAKEOUT_VARIANTS, recentVariantIds, seed);
    return { variantId: v.id, ...v.render({}) };
  }
  if (plan.mealMode === "dine_out") {
    const v = selectVariant(TONIGHT_DINE_OUT_VARIANTS, recentVariantIds, seed);
    return { variantId: v.id, ...v.render({}) };
  }
  if (plan.mealMode === "leftovers") {
    const v = selectVariant(TONIGHT_LEFTOVERS_VARIANTS, recentVariantIds, seed);
    return { variantId: v.id, ...v.render({ mealName: plan.mealName }) };
  }
  const v = selectVariant(TONIGHT_COOK_VARIANTS, recentVariantIds, seed);
  return {
    variantId: v.id,
    ...v.render({ mealName: plan.mealName, prepTimeMinutes: plan.prepTimeMinutes }),
  };
}

export function buildStreakSaverCopy(
  streak: number,
  recentVariantIds: Iterable<string>,
  seed: string,
): { variantId: string; title: string; body: string } {
  const v = selectVariant(STREAK_SAVER_VARIANTS, recentVariantIds, seed);
  return { variantId: v.id, ...v.render({ streak }) };
}

export function buildWeeklyPlanCopy(
  recentVariantIds: Iterable<string>,
  seed: string,
): { variantId: string; title: string; body: string } {
  const v = selectVariant(WEEKLY_PLAN_VARIANTS, recentVariantIds, seed);
  return { variantId: v.id, ...v.render({}) };
}