// ============================================================
// Streak & check-in rhythm engine
// ============================================================
// Counts check-ins by the dinner's plan_date (falling back to
// created_at for legacy rows). Every outcome counts equally.
// Households hold up to 2 streak freezes: one is used
// automatically on a missed night, and one is earned back for
// every 7 logged nights (max 2). Last night can still be logged
// until noon the next day without spending a freeze.
// ============================================================

import { addDaysToDateString } from "@/lib/weekDates";

export const MAX_STREAK_FREEZES = 2;
export const FREEZE_EARN_INTERVAL = 7;
export const STREAK_MILESTONES = [3, 7, 14, 30] as const;

export interface CheckInRecord {
  created_at: string;
  plan_date?: string | null;
  outcome?: string | null;
}

export interface StreakResult {
  /** Current consecutive logged-nights count (protected by freezes). */
  current: number;
  /** Best streak ever recorded. */
  longest: number;
  /** Remaining streak freezes (0..2). */
  freezesAvailable: number;
  /** Total freezes consumed across history. */
  freezesUsedTotal: number;
  /** True when at least one freeze kept the current streak alive. */
  usedFreeze: boolean;
  /** True when a freeze covered last night specifically. */
  usedFreezeLastNight: boolean;
  /** Most recent YYYY-MM-DD night covered by a freeze, if any. */
  lastFreezeDate: string | null;
  /** True when tonight is not logged yet and the streak is active. */
  atRisk: boolean;
  /** True when a previous streak ended and a new one can start tonight. */
  broken: boolean;
  /** True before local noon when yesterday can still be logged. */
  canLogYesterday: boolean;
}

export interface MomentumStats {
  totalCheckIns: number;
  streak: StreakResult;
  weekLogged: number;
  weekTotal: number;
  perfectWeeks: number;
}

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Resolve the dinner date key (YYYY-MM-DD) a check-in belongs to. */
export function getCheckInDateKey(record: CheckInRecord): string {
  if (record.plan_date && DATE_KEY_RE.test(record.plan_date.trim())) {
    return record.plan_date.trim();
  }
  return toDateKey(new Date(record.created_at));
}

/** Last night's dinner can be logged until 12:00 local time the next day. */
export function canLogLastNight(now: Date = new Date()): boolean {
  return now.getHours() < 12;
}

function daysBetween(a: string, b: string): number {
  const da = new Date(a + "T00:00:00Z").getTime();
  const db = new Date(b + "T00:00:00Z").getTime();
  return Math.round((da - db) / 86_400_000);
}

export interface ComputeStreakOptions {
  initialFreezes?: number;
}

/**
 * Compute streak and freeze state from check-in records.
 * - Counts distinct dinner plan_dates (all outcomes equal).
 * - Holds up to 2 freezes; auto-uses 1 per missed night; earns 1 back per 7 logged nights (max 2).
 * - Before local noon, yesterday is still open to log and does not spend a freeze.
 */
export function computeStreak(
  records: CheckInRecord[],
  now: Date = new Date(),
  opts: ComputeStreakOptions = {},
): StreakResult {
  const todayKey = toDateKey(now);
  const yesterdayKey = addDaysToDateString(todayKey, -1);
  const beforeNoon = canLogLastNight(now);
  const startFreezes = Math.max(0, Math.min(MAX_STREAK_FREEZES, opts.initialFreezes ?? MAX_STREAK_FREEZES));

  const keys = [...new Set(records.map(getCheckInDateKey))]
    .filter((k) => k <= todayKey)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (keys.length === 0) {
    return {
      current: 0,
      longest: 0,
      freezesAvailable: startFreezes,
      freezesUsedTotal: 0,
      usedFreeze: false,
      usedFreezeLastNight: false,
      lastFreezeDate: null,
      atRisk: false,
      broken: false,
      canLogYesterday: beforeNoon,
    };
  }

  let freezes = startFreezes;
  let freezesUsedTotal = 0;
  let current = 1;
  let longest = 1;
  let loggedSinceEarn = 1;
  let usedFreeze = false;
  let lastFreezeDate: string | null = null;

  for (let i = 1; i < keys.length; i++) {
    const prev = keys[i - 1];
    const curr = keys[i];
    const missed = daysBetween(curr, prev) - 1;

    if (missed === 0) {
      current += 1;
    } else if (missed > 0 && missed <= freezes) {
      freezes -= missed;
      freezesUsedTotal += missed;
      usedFreeze = true;
      lastFreezeDate = addDaysToDateString(curr, -1);
      current += 1;
    } else {
      current = 1;
      usedFreeze = false;
    }

    loggedSinceEarn += 1;
    if (loggedSinceEarn >= FREEZE_EARN_INTERVAL) {
      loggedSinceEarn -= FREEZE_EARN_INTERVAL;
      freezes = Math.min(MAX_STREAK_FREEZES, freezes + 1);
    }

    if (current > longest) longest = current;
  }

  const lastLogged = keys[keys.length - 1];
  const loggedToday = lastLogged === todayKey;
  const loggedYesterday = keys.includes(yesterdayKey);
  const canLogYesterday = beforeNoon && !loggedYesterday;

  if (loggedToday) {
    return {
      current,
      longest,
      freezesAvailable: freezes,
      freezesUsedTotal,
      usedFreeze,
      usedFreezeLastNight: lastFreezeDate === yesterdayKey,
      lastFreezeDate,
      atRisk: false,
      broken: false,
      canLogYesterday,
    };
  }

  const daysSinceLast = daysBetween(todayKey, lastLogged);
  if (daysSinceLast === 1) {
    return {
      current,
      longest,
      freezesAvailable: freezes,
      freezesUsedTotal,
      usedFreeze,
      usedFreezeLastNight: false,
      lastFreezeDate,
      atRisk: true,
      broken: false,
      canLogYesterday: false,
    };
  }

  // Before noon, yesterday is not missed yet (it can still be logged).
  const missedTail = beforeNoon ? Math.max(0, daysSinceLast - 2) : daysSinceLast - 1;

  if (missedTail === 0) {
    return {
      current,
      longest,
      freezesAvailable: freezes,
      freezesUsedTotal,
      usedFreeze,
      usedFreezeLastNight: false,
      lastFreezeDate,
      atRisk: true,
      broken: false,
      canLogYesterday,
    };
  }

  if (missedTail <= freezes) {
    freezes -= missedTail;
    freezesUsedTotal += missedTail;
    usedFreeze = true;
    const latestFrozenNight = beforeNoon ? addDaysToDateString(todayKey, -2) : yesterdayKey;
    lastFreezeDate = latestFrozenNight;
    return {
      current,
      longest,
      freezesAvailable: freezes,
      freezesUsedTotal,
      usedFreeze,
      usedFreezeLastNight: latestFrozenNight === yesterdayKey,
      lastFreezeDate,
      atRisk: true,
      broken: false,
      canLogYesterday,
    };
  }

  return {
    current: 0,
    longest,
    freezesAvailable: freezes,
    freezesUsedTotal,
    usedFreeze: false,
    usedFreezeLastNight: false,
    lastFreezeDate,
    atRisk: false,
    broken: longest > 0,
    canLogYesterday,
  };
}

/** The streak milestone (3, 7, 14, or 30) crossed by going from prev to next. */
export function crossedStreakMilestone(prev: number, next: number): number | null {
  return STREAK_MILESTONES.find((m) => next >= m && prev < m) ?? null;
}

export function computeMomentum(
  records: CheckInRecord[],
  opts: { weekLogged?: number; weekTotal?: number; now?: Date; initialFreezes?: number } = {},
): MomentumStats {
  const now = opts.now ?? new Date();
  const dateKeys = records.map(getCheckInDateKey);
  const totalCheckIns = new Set(dateKeys).size;
  const streak = computeStreak(records, now, { initialFreezes: opts.initialFreezes });

  const perWeek = new Map<string, Set<string>>();
  for (const key of dateKeys) {
    const d = new Date(key + "T00:00:00Z");
    const dow = (d.getUTCDay() + 6) % 7;
    const mondayKey = addDaysToDateString(key, -dow);
    if (!perWeek.has(mondayKey)) perWeek.set(mondayKey, new Set());
    perWeek.get(mondayKey)!.add(key);
  }
  const perfectWeeks = [...perWeek.values()].filter((s) => s.size >= 7).length;

  return {
    totalCheckIns,
    streak,
    weekLogged: opts.weekLogged ?? 0,
    weekTotal: opts.weekTotal ?? 7,
    perfectWeeks,
  };
}

/** Plain, calm streak copy without hype or exclamation marks. */
export function streakLine(s: StreakResult): string {
  if (s.current === 0 && s.broken) return "New streak starts tonight.";
  if (s.current === 0) return "Log tonight to start your streak.";
  if (s.usedFreezeLastNight) {
    return `Streak freeze used last night. You're still on ${s.current}.`;
  }
  if (s.usedFreeze) {
    return `Streak freeze used. ${s.current} ${s.current === 1 ? "night" : "nights"} in a row.`;
  }
  if (s.atRisk) {
    return `${s.current} ${s.current === 1 ? "night" : "nights"} in a row. Log tonight to keep it going.`;
  }
  return `${s.current} ${s.current === 1 ? "night" : "nights"} in a row.`;
}
