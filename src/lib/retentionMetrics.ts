// Pure retention calculation engine for the admin Retention section.
// Evaluates evening_checkins by plan_date in each household's local time zone.

export interface RetentionHousehold {
  household_id: string;
  owner_id: string;
  household_name: string | null;
  display_name: string | null;
  is_study_family: boolean;
  account_created_at: string;
  timezone: string;
}

export interface RetentionCheckIn {
  household_id: string;
  plan_date: string | null;
  created_at: string;
}

export interface RetentionReshuffle {
  household_id: string;
  created_at: string;
}

export interface RetentionWeeklyPlan {
  household_id: string;
  week_start: string;
  created_at: string;
}

export interface RetentionFirstPlanEvent {
  user_id: string;
  created_at: string;
}

export interface RawRetentionData {
  households: RetentionHousehold[];
  checkins: RetentionCheckIn[];
  reshuffles: RetentionReshuffle[];
  weekly_plans: RetentionWeeklyPlan[];
  first_plan_events: RetentionFirstPlanEvent[];
}

export interface DailyRetentionRow {
  date: string;
  currentFamilies: number;
  newFamilies: number;
  returningFamilies: number;
  goneQuietFamilies: number;
  checkIns: number;
  reshuffles: number;
  streakFreezesUsed: number;
}

export interface TimeToFirstPlanEntry {
  householdId: string;
  label: string;
  isStudyFamily: boolean;
  accountCreatedAt: string;
  firstPlanAt: string;
  minutes: number;
}

export interface RetentionSummary {
  totalHouseholds: number;
  today: DailyRetentionRow;
  daily: DailyRetentionRow[];
  medianMinutesToFirstPlan: number | null;
  timeToFirstPlan: TimeToFirstPlanEntry[];
  secondWeekPlanCount: number;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function localDateKeyForTimezone(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toISOString().slice(0, 10);
  }
}

export function addDaysToKey(dateKey: string, delta: number): string {
  const d = new Date(dateKey + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function daysBetweenKeys(a: string, b: string): number {
  return Math.round(
    (new Date(a + "T00:00:00Z").getTime() - new Date(b + "T00:00:00Z").getTime()) / 86_400_000,
  );
}

/**
 * Determine which calendar dates (YYYY-MM-DD) consumed a streak freeze
 * for a household, mirroring src/lib/gamification.ts (2 max freezes,
 * auto-used on missed nights, 1 earned back per 7 logged nights).
 */
export function computeFreezeDatesForHousehold(
  uniqueSortedDates: string[],
  todayKey: string,
): Set<string> {
  const freezeDates = new Set<string>();
  const keys = uniqueSortedDates.filter((k) => k <= todayKey);
  if (!keys.length) return freezeDates;

  let freezes = 2;
  let loggedSinceEarn = 1;

  for (let i = 1; i < keys.length; i++) {
    const prev = keys[i - 1];
    const curr = keys[i];
    const missed = daysBetweenKeys(curr, prev) - 1;
    if (missed > 0 && missed <= freezes) {
      freezes -= missed;
      for (let m = 1; m <= missed; m++) {
        freezeDates.add(addDaysToKey(prev, m));
      }
    }
    loggedSinceEarn += 1;
    if (loggedSinceEarn >= 7) {
      loggedSinceEarn -= 7;
      freezes = Math.min(2, freezes + 1);
    }
  }

  const lastLogged = keys[keys.length - 1];
  const diffTail = daysBetweenKeys(todayKey, lastLogged);
  const missedTail = Math.max(0, diffTail - 1);
  if (missedTail > 0 && missedTail <= freezes) {
    for (let m = 1; m <= missedTail; m++) {
      freezeDates.add(addDaysToKey(lastLogged, m));
    }
  }

  return freezeDates;
}

export function computeMedian(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid] * 10) / 10;
  return Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
}

export function computeRetentionSummary(
  raw: RawRetentionData,
  options: { studyOnly?: boolean; now?: Date; days?: number } = {},
): RetentionSummary {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const daysCount = options.days ?? 14;
  const studyOnly = options.studyOnly ?? false;

  const households = studyOnly
    ? raw.households.filter((h) => h.is_study_family)
    : raw.households;

  const householdById = new Map<string, RetentionHousehold>();
  const todayKeyByHh = new Map<string, string>();
  for (const h of households) {
    householdById.set(h.household_id, h);
    todayKeyByHh.set(h.household_id, localDateKeyForTimezone(nowIso, h.timezone));
  }

  // Group check-in date keys per household (both unique set and raw counts per day).
  const uniqueDatesByHh = new Map<string, Set<string>>();
  const checkinCountByHhDay = new Map<string, Map<string, number>>();
  for (const c of raw.checkins) {
    const hh = householdById.get(c.household_id);
    if (!hh) continue;
    const dateKey =
      c.plan_date && DATE_KEY_RE.test(c.plan_date.trim())
        ? c.plan_date.trim()
        : localDateKeyForTimezone(c.created_at, hh.timezone);

    const uSet = uniqueDatesByHh.get(hh.household_id) ?? new Set<string>();
    uSet.add(dateKey);
    uniqueDatesByHh.set(hh.household_id, uSet);

    const dayMap = checkinCountByHhDay.get(hh.household_id) ?? new Map<string, number>();
    dayMap.set(dateKey, (dayMap.get(dateKey) ?? 0) + 1);
    checkinCountByHhDay.set(hh.household_id, dayMap);
  }

  // Pre-sort dates and compute freeze dates per household.
  const sortedDatesByHh = new Map<string, string[]>();
  const freezeDatesByHh = new Map<string, Set<string>>();
  for (const h of households) {
    const sorted = [...(uniqueDatesByHh.get(h.household_id) ?? [])].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    sortedDatesByHh.set(h.household_id, sorted);
    freezeDatesByHh.set(
      h.household_id,
      computeFreezeDatesForHousehold(sorted, todayKeyByHh.get(h.household_id)!),
    );
  }

  // Group reshuffles by household and household local date.
  const reshuffleCountByHhDay = new Map<string, Map<string, number>>();
  for (const r of raw.reshuffles) {
    const hh = householdById.get(r.household_id);
    if (!hh) continue;
    const dateKey = localDateKeyForTimezone(r.created_at, hh.timezone);
    const dayMap = reshuffleCountByHhDay.get(hh.household_id) ?? new Map<string, number>();
    dayMap.set(dateKey, (dayMap.get(dateKey) ?? 0) + 1);
    reshuffleCountByHhDay.set(hh.household_id, dayMap);
  }

  // Build the 14-day table (offset 0 = today, down to -(daysCount - 1)).
  const referenceTodayKey = nowIso.slice(0, 10);
  const daily: DailyRetentionRow[] = [];

  for (let offset = 0; offset < daysCount; offset++) {
    const labelDate = addDaysToKey(referenceTodayKey, -offset);
    let currentFamilies = 0;
    let newFamilies = 0;
    let returningFamilies = 0;
    let goneQuietFamilies = 0;
    let checkIns = 0;
    let reshuffles = 0;
    let streakFreezesUsed = 0;

    for (const h of households) {
      const hhToday = todayKeyByHh.get(h.household_id)!;
      const targetDay = addDaysToKey(hhToday, -offset);
      const prior6Start = addDaysToKey(targetDay, -6);
      const dates = sortedDatesByHh.get(h.household_id) ?? [];

      let hasOnTarget = false;
      let hasInPrior6 = false;
      let hasBeforePrior6 = false;

      for (const k of dates) {
        if (k > targetDay) break;
        if (k === targetDay) hasOnTarget = true;
        else if (k >= prior6Start) hasInPrior6 = true;
        else hasBeforePrior6 = true;
      }

      if (hasOnTarget) {
        if (hasInPrior6) currentFamilies += 1;
        else if (hasBeforePrior6) returningFamilies += 1;
        else newFamilies += 1;
      } else if (!hasInPrior6 && hasBeforePrior6) {
        goneQuietFamilies += 1;
      }

      checkIns += checkinCountByHhDay.get(h.household_id)?.get(targetDay) ?? 0;
      reshuffles += reshuffleCountByHhDay.get(h.household_id)?.get(targetDay) ?? 0;
      if (freezeDatesByHh.get(h.household_id)?.has(targetDay)) {
        streakFreezesUsed += 1;
      }
    }

    daily.push({
      date: labelDate,
      currentFamilies,
      newFamilies,
      returningFamilies,
      goneQuietFamilies,
      checkIns,
      reshuffles,
      streakFreezesUsed,
    });
  }

  // Time to first plan (minutes between account creation and earliest first_plan_created event).
  const earliestFirstPlanByUser = new Map<string, string>();
  for (const e of raw.first_plan_events) {
    const existing = earliestFirstPlanByUser.get(e.user_id);
    if (!existing || e.created_at < existing) {
      earliestFirstPlanByUser.set(e.user_id, e.created_at);
    }
  }

  const timeToFirstPlan: TimeToFirstPlanEntry[] = [];
  for (const h of households) {
    const firstPlanAt = earliestFirstPlanByUser.get(h.owner_id);
    if (!firstPlanAt || !h.account_created_at) continue;
    const diffMs = new Date(firstPlanAt).getTime() - new Date(h.account_created_at).getTime();
    if (Number.isNaN(diffMs)) continue;
    const minutes = Math.max(0, Math.round((diffMs / 60_000) * 10) / 10);
    timeToFirstPlan.push({
      householdId: h.household_id,
      label: h.display_name?.trim() || h.household_name?.trim() || h.household_id.slice(0, 8),
      isStudyFamily: h.is_study_family,
      accountCreatedAt: h.account_created_at,
      firstPlanAt,
      minutes,
    });
  }
  timeToFirstPlan.sort((a, b) => (a.firstPlanAt < b.firstPlanAt ? 1 : -1));

  const medianMinutesToFirstPlan = computeMedian(timeToFirstPlan.map((e) => e.minutes));

  // Second-week plan without a nudge: households with >= 2 distinct week_start plans.
  const weeksByHh = new Map<string, Set<string>>();
  for (const wp of raw.weekly_plans) {
    if (!householdById.has(wp.household_id)) continue;
    const set = weeksByHh.get(wp.household_id) ?? new Set<string>();
    set.add(wp.week_start);
    weeksByHh.set(wp.household_id, set);
  }
  let secondWeekPlanCount = 0;
  for (const set of weeksByHh.values()) {
    if (set.size >= 2) secondWeekPlanCount += 1;
  }

  return {
    totalHouseholds: households.length,
    today: daily[0] ?? {
      date: referenceTodayKey,
      currentFamilies: 0,
      newFamilies: 0,
      returningFamilies: 0,
      goneQuietFamilies: 0,
      checkIns: 0,
      reshuffles: 0,
      streakFreezesUsed: 0,
    },
    daily,
    medianMinutesToFirstPlan,
    timeToFirstPlan,
    secondWeekPlanCount,
  };
}