// Cron-driven dispatcher: every 15 minutes, find subscriptions whose local time
// just crossed their configured reminder slot (defaults: 4:30 pm Tonight reminder,
// 8:00 pm streak saver, 9:00 am weekly plan), and trigger pushes via send-push.
// Enforces: max 2 pushes/household/local day, quiet hours (9 am - 9 pm local),
// plan-exists-for-today check, streak-saver conditions, and 5-day variant rotation.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  DEFAULT_SLOT_TIMES,
  VARIANT_COOLDOWN_DAYS,
  buildStreakSaverCopy,
  buildTonightCopy,
  buildWeeklyPlanCopy,
  canSendMoreToday,
  computeStreakSnapshot,
  isWithinAllowedHours,
  shouldSendStreakSaver,
  type PushSlot,
  type StreakSnapshot,
  type TonightPlan,
} from "../_shared/push-rules.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function parseJwtClaims(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const payload = parts[1]
      .replaceAll("-", "+")
      .replaceAll("_", "/")
      .padEnd(Math.ceil(parts[1].length / 4) * 4, "=");
    return JSON.parse(atob(payload)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

type Slot = PushSlot;

interface SlotConfig {
  defaultHour: number;
  defaultMinute: number;
  title: string;
  body: string;
  url: string;
}

const SLOTS: Record<Slot, SlotConfig> = {
  dinner_reveal: {
    defaultHour: DEFAULT_SLOT_TIMES.dinner_reveal.hour,
    defaultMinute: DEFAULT_SLOT_TIMES.dinner_reveal.minute,
    title: "Tonight's dinner",
    body: "Open your planner to see tonight's dinner.",
    url: "/planner",
  },
  evening_checkin: {
    defaultHour: DEFAULT_SLOT_TIMES.evening_checkin.hour,
    defaultMinute: DEFAULT_SLOT_TIMES.evening_checkin.minute,
    title: "Keep your streak going",
    body: "Log tonight in one tap to keep your streak going.",
    url: "/planner",
  },
  weekly_plan_ready: {
    defaultHour: DEFAULT_SLOT_TIMES.weekly_plan_ready.hour,
    defaultMinute: DEFAULT_SLOT_TIMES.weekly_plan_ready.minute,
    title: "Next week's dinners",
    body: "Set up dinners for the week ahead in a couple of taps.",
    url: "/planner",
  },
};

// Parse a Postgres `time` string like "13:00" or "19:30:00" into hour/minute.
function parseTime(value: string | null | undefined, fallback: { hour: number; minute: number }): { hour: number; minute: number } {
  if (!value) return fallback;
  const m = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!m) return fallback;
  const hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return fallback;
  return { hour, minute };
}

// Returns local hour, minute and weekday (0=Sun…6=Sat) for a given timezone, "now"
function localHMW(
  timezone: string,
  now: Date
): { hour: number; minute: number; weekday: number; dateKey: string } | null {
  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hour12: false,
    });
    const parts = fmt.formatToParts(now);
    const rawHour = parseInt(parts.find((p) => p.type === "hour")?.value ?? "", 10);
    const hour = rawHour === 24 ? 0 : rawHour;
    const minute = parseInt(parts.find((p) => p.type === "minute")?.value ?? "", 10);
    const wd = parts.find((p) => p.type === "weekday")?.value ?? "";
    const year = parts.find((p) => p.type === "year")?.value ?? "";
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    const weekdayMap: Record<string, number> = {
      Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
    };
    const weekday = weekdayMap[wd];
    if (Number.isNaN(hour) || Number.isNaN(minute) || weekday === undefined || !year || !month || !day) {
      return null;
    }
    return { hour, minute, weekday, dateKey: `${year}-${month}-${day}` };
  } catch {
    return null;
  }
}

function localDateKeyForIso(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toISOString().slice(0, 10);
  }
}

function addDaysToDateKey(dateKey: string, delta: number): string {
  const d = new Date(dateKey + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// True if the slot time falls inside [now - windowMin, now]
function slotJustPassed(
  local: { hour: number; minute: number },
  slotHour: number,
  slotMinute: number,
  windowMin: number
): boolean {
  const localTotal = local.hour * 60 + local.minute;
  const slotTotal = slotHour * 60 + slotMinute;
  const diff = localTotal - slotTotal;
  return diff >= 0 && diff < windowMin;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Only the cron scheduler (service-role token) may trigger a mass dispatch.
  // Reject anon/authenticated callers so nobody can fire scheduled pushes
  // to all subscribed users ahead of time.
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  const claims = parseJwtClaims(token);
  if (claims?.role !== "service_role") {
    return json({ error: "Forbidden" }, 403);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const now = new Date();
  // Window must match cron interval. Cron runs every 15 min → use 15.
  const WINDOW_MIN = 15;

  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select(
      "user_id, timezone, enabled_dinner_reveal, enabled_evening_checkin, enabled_weekly_plan_ready, dinner_reveal_time, evening_checkin_time, weekly_plan_ready_time, weekly_plan_ready_days"
    );

  if (error) {
    return json({ error: error.message }, 500);
  }
  if (!subs?.length) return json({ checked: 0, dispatched: 0 });

  // Group user_ids by slot. Each user picks the EARLIEST configured time across
  // their devices for a given slot — we only want one ping per slot per user.
  const byUser: Record<
    string,
    {
      tz: string;
      dinner?: { hour: number; minute: number };
      checkin?: { hour: number; minute: number };
      weekly?: { hour: number; minute: number; days: Set<number> };
    }
  > = {};
  for (const s of subs) {
    if (!byUser[s.user_id]) byUser[s.user_id] = { tz: s.timezone || "UTC" };
    if (s.enabled_dinner_reveal) {
      const t = parseTime(s.dinner_reveal_time as string | null, {
        hour: SLOTS.dinner_reveal.defaultHour,
        minute: SLOTS.dinner_reveal.defaultMinute,
      });
      const cur = byUser[s.user_id].dinner;
      if (!cur || t.hour * 60 + t.minute < cur.hour * 60 + cur.minute) {
        byUser[s.user_id].dinner = t;
      }
    }
    if (s.enabled_evening_checkin) {
      const t = parseTime(s.evening_checkin_time as string | null, {
        hour: SLOTS.evening_checkin.defaultHour,
        minute: SLOTS.evening_checkin.defaultMinute,
      });
      const cur = byUser[s.user_id].checkin;
      if (!cur || t.hour * 60 + t.minute < cur.hour * 60 + cur.minute) {
        byUser[s.user_id].checkin = t;
      }
    }
    if (s.enabled_weekly_plan_ready) {
      const t = parseTime(s.weekly_plan_ready_time as string | null, {
        hour: SLOTS.weekly_plan_ready.defaultHour,
        minute: SLOTS.weekly_plan_ready.defaultMinute,
      });
      const rawDays = Array.isArray(s.weekly_plan_ready_days)
        ? (s.weekly_plan_ready_days as number[])
        : [0];
      const days = new Set(
        rawDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      );
      if (!days.size) days.add(0);
      const cur = byUser[s.user_id].weekly;
      if (!cur) {
        byUser[s.user_id].weekly = { hour: t.hour, minute: t.minute, days };
      } else {
        // Earliest time wins; union the day sets across devices.
        if (t.hour * 60 + t.minute < cur.hour * 60 + cur.minute) {
          cur.hour = t.hour;
          cur.minute = t.minute;
        }
        for (const d of days) cur.days.add(d);
      }
    }
  }

  type DispatchTarget = {
    user_id: string;
    weekday: number;
    local_hour: number;
    local_minute: number;
    date_key: string;
  };
  const dinnerTargets: DispatchTarget[] = [];
  const checkinTargets: DispatchTarget[] = [];
  const weeklyTargets: DispatchTarget[] = [];
  const localDateByUser = new Map<string, string>();

  for (const [userId, info] of Object.entries(byUser)) {
    const local = localHMW(info.tz, now);
    if (!local) continue;
    // Quiet hours: never push before 9:00 am or after 9:00 pm local.
    if (!isWithinAllowedHours(local)) continue;
    localDateByUser.set(userId, local.dateKey);
    if (info.dinner && slotJustPassed(local, info.dinner.hour, info.dinner.minute, WINDOW_MIN)) {
      dinnerTargets.push({
        user_id: userId,
        weekday: local.weekday,
        local_hour: info.dinner.hour,
        local_minute: info.dinner.minute,
        date_key: local.dateKey,
      });
    }
    if (info.checkin && slotJustPassed(local, info.checkin.hour, info.checkin.minute, WINDOW_MIN)) {
      checkinTargets.push({
        user_id: userId,
        weekday: local.weekday,
        local_hour: info.checkin.hour,
        local_minute: info.checkin.minute,
        date_key: local.dateKey,
      });
    }
    if (
      info.weekly &&
      info.weekly.days.has(local.weekday) &&
      slotJustPassed(local, info.weekly.hour, info.weekly.minute, WINDOW_MIN)
    ) {
      weeklyTargets.push({
        user_id: userId,
        weekday: local.weekday,
        local_hour: info.weekly.hour,
        local_minute: info.weekly.minute,
        date_key: local.dateKey,
      });
    }
  }

  // Build a per-user household-context snapshot once. We send the same
  // snapshot for every slot in this tick so analytics rows can be filtered
  // by context (budget_week, low_cleanup, sick, child age bands, etc.).
  const allUserIds = Array.from(
    new Set([
      ...dinnerTargets.map((t) => t.user_id),
      ...checkinTargets.map((t) => t.user_id),
      ...weeklyTargets.map((t) => t.user_id),
    ])
  );
  const contextByUser = await buildContextByUser(supabase, allUserIds, now);

  // Look up today's planned dinner for every candidate user.
  // Rule: never send a push when there is no plan for today.
  const localWeekdayByUser = new Map<string, number>();
  for (const t of [...dinnerTargets, ...checkinTargets, ...weeklyTargets]) {
    if (!localWeekdayByUser.has(t.user_id)) localWeekdayByUser.set(t.user_id, t.weekday);
  }
  const tonightPlanByUser = await buildTonightPlanByUser(
    supabase,
    allUserIds,
    localWeekdayByUser,
    localDateByUser,
    now
  );

  // Daily cap (max 2 pushes per household per local day) + 5-day variant history.
  const { sentTodayByUser, recentVariantsByUser } = await buildDeliveryHistory(
    supabase,
    allUserIds,
    byUser,
    localDateByUser,
    now
  );

  // Streak state for evening_checkin (streak saver) targets.
  const streakByUser = await buildStreakByUser(
    supabase,
    Array.from(new Set(checkinTargets.map((t) => t.user_id))),
    byUser,
    localDateByUser
  );

  let dispatched = 0;
  for (const [slot, targets] of [
    ["dinner_reveal", dinnerTargets] as const,
    ["evening_checkin", checkinTargets] as const,
    ["weekly_plan_ready", weeklyTargets] as const,
  ]) {
    if (!targets.length) continue;
    const cfg = SLOTS[slot];

    // Filter targets by channel-protection rules before grouping.
    const eligibleTargets: DispatchTarget[] = [];
    for (const t of targets) {
      const uid = t.user_id;
      // Rule: no push when there is no plan for today.
      if (!tonightPlanByUser[uid]) continue;
      // Rule: at most 2 pushes per household per local day.
      const sentCount = sentTodayByUser.get(uid) ?? 0;
      if (!canSendMoreToday(sentCount)) continue;
      // Rule: streak saver only if tonight is unlogged, streak >= 2, and not held only by a freeze.
      if (slot === "evening_checkin" && !shouldSendStreakSaver(streakByUser[uid])) {
        continue;
      }
      eligibleTargets.push(t);
      sentTodayByUser.set(uid, sentCount + 1);
    }
    if (!eligibleTargets.length) continue;

    type GroupKey = string;
    const groups = new Map<GroupKey, DispatchTarget[]>();
    for (const t of eligibleTargets) {
      const key = `${t.weekday}-${t.local_hour}-${t.local_minute}`;
      const arr = groups.get(key);
      if (arr) arr.push(t);
      else groups.set(key, [t]);
    }

    for (const group of groups.values()) {
      const ids = group.map((t) => t.user_id);
      const eventIdsByUser: Record<string, string> = {};
      for (const uid of ids) eventIdsByUser[uid] = crypto.randomUUID();

      const contextForGroup: Record<string, unknown> = {};
      for (const uid of ids) {
        if (contextByUser[uid]) contextForGroup[uid] = contextByUser[uid];
      }

      const titleByUser: Record<string, string> = {};
      const bodyByUser: Record<string, string> = {};
      const metadataByUser: Record<string, Record<string, unknown>> = {};

      for (const t of group) {
        const uid = t.user_id;
        const recent = recentVariantsByUser.get(uid) ?? new Set<string>();
        const seed = `${uid}:${t.date_key}:${slot}`;

        if (slot === "dinner_reveal") {
          const plan = tonightPlanByUser[uid];
          const copy = buildTonightCopy(plan, recent, seed);
          titleByUser[uid] = copy.title;
          bodyByUser[uid] = copy.body;
          metadataByUser[uid] = { variant_id: copy.variantId };
          recent.add(copy.variantId);
          recentVariantsByUser.set(uid, recent);
        } else if (slot === "evening_checkin") {
          const st = streakByUser[uid];
          const copy = buildStreakSaverCopy(st.current, recent, seed);
          titleByUser[uid] = copy.title;
          bodyByUser[uid] = copy.body;
          metadataByUser[uid] = { variant_id: copy.variantId };
          recent.add(copy.variantId);
          recentVariantsByUser.set(uid, recent);
        } else {
          const copy = buildWeeklyPlanCopy(recent, seed);
          titleByUser[uid] = copy.title;
          bodyByUser[uid] = copy.body;
          metadataByUser[uid] = { variant_id: copy.variantId };
          recent.add(copy.variantId);
          recentVariantsByUser.set(uid, recent);
        }
      }

      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${SERVICE_KEY}`,
        },
        body: JSON.stringify({
          user_ids: ids,
          category: slot,
          title: cfg.title,
          body: cfg.body,
          url: cfg.url,
          event_ids_by_user: eventIdsByUser,
          weekday: group[0].weekday,
          local_hour: group[0].local_hour,
          local_minute: group[0].local_minute,
          context_by_user: contextForGroup,
          title_by_user: titleByUser,
          body_by_user: bodyByUser,
          metadata_by_user: metadataByUser,
        }),
      });
      if (res.ok) dispatched += ids.length;
      else console.error("[dispatcher] send-push failed", await res.text());
    }
  }

  return json({
    checked: Object.keys(byUser).length,
    dinner: dinnerTargets.length,
    checkin: checkinTargets.length,
    weekly: weeklyTargets.length,
    dispatched,
  });
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

type SupabaseAdmin = ReturnType<typeof createClient>;

// Build the household-context snapshot used to tag analytics events. We
// gather the active weekly_contexts row (if any) plus the household's child
// age bands and adult/child counts. The snapshot is small + denormalised so
// the analytics UI can filter without joining tables months later, even
// after the user changes their household composition.
async function buildContextByUser(
  supabase: SupabaseAdmin,
  userIds: string[],
  now: Date
): Promise<Record<string, Record<string, unknown>>> {
  if (!userIds.length) return {};

  // 1. Households for these users
  const { data: households, error: hhErr } = await supabase
    .from("households")
    .select("id, owner_id, num_adults, num_children, child_age_bands")
    .in("owner_id", userIds);
  if (hhErr) {
    console.error("[dispatcher] households lookup failed", hhErr);
    return {};
  }
  const householdsByUser = new Map<string, {
    id: string;
    num_adults: number | null;
    num_children: number | null;
    child_age_bands: string[] | null;
  }>();
  for (const h of households ?? []) {
    householdsByUser.set(h.owner_id as string, {
      id: h.id as string,
      num_adults: h.num_adults as number | null,
      num_children: h.num_children as number | null,
      child_age_bands: (h.child_age_bands as string[] | null) ?? [],
    });
  }

  // 2. Most recent weekly_context whose week_start is on/before today, per
  //    household. We pull the last 8 weeks for these households and pick the
  //    latest applicable one in JS — keeps the query simple + indexable.
  const householdIds = Array.from(householdsByUser.values()).map((h) => h.id);
  const todayIso = now.toISOString().slice(0, 10);
  let contexts: Array<Record<string, unknown>> = [];
  if (householdIds.length) {
    const since = new Date(now);
    since.setDate(since.getDate() - 56);
    const { data: ctxRows, error: ctxErr } = await supabase
      .from("weekly_contexts")
      .select(
        "household_id, week_start, budget_week, low_cleanup_week, sick_week, chaotic_week, sports_week, newborn_in_house, guests_visiting, one_parent_traveling, high_protein_week"
      )
      .in("household_id", householdIds)
      .gte("week_start", since.toISOString().slice(0, 10))
      .lte("week_start", todayIso)
      .order("week_start", { ascending: false });
    if (ctxErr) {
      console.error("[dispatcher] weekly_contexts lookup failed", ctxErr);
    } else {
      contexts = ctxRows ?? [];
    }
  }
  const ctxByHousehold = new Map<string, Record<string, unknown>>();
  for (const c of contexts) {
    const hid = c.household_id as string;
    if (!ctxByHousehold.has(hid)) ctxByHousehold.set(hid, c); // first match = most recent
  }

  const FLAG_KEYS = [
    "budget_week",
    "low_cleanup_week",
    "sick_week",
    "chaotic_week",
    "sports_week",
    "newborn_in_house",
    "guests_visiting",
    "one_parent_traveling",
    "high_protein_week",
  ] as const;

  const result: Record<string, Record<string, unknown>> = {};
  for (const uid of userIds) {
    const hh = householdsByUser.get(uid);
    if (!hh) continue;
    const ctx = ctxByHousehold.get(hh.id) ?? {};
    const flags: string[] = [];
    for (const k of FLAG_KEYS) if (ctx[k] === true) flags.push(k);
    result[uid] = {
      flags,
      child_age_bands: hh.child_age_bands ?? [],
      num_adults: hh.num_adults,
      num_children: hh.num_children,
      has_kids: (hh.num_children ?? 0) > 0,
    };
  }
  return result;
}

// Fetch recent delivered push events (last 5 days) to enforce:
// - max 2 pushes per household per local day (counting distinct event_ids)
// - never repeating the same wording variant within 5 days
async function buildDeliveryHistory(
  supabase: SupabaseAdmin,
  userIds: string[],
  byUser: Record<string, { tz: string }>,
  localDateByUser: Map<string, string>,
  now: Date
): Promise<{
  sentTodayByUser: Map<string, number>;
  recentVariantsByUser: Map<string, Set<string>>;
}> {
  const sentTodayByUser = new Map<string, number>();
  const recentVariantsByUser = new Map<string, Set<string>>();
  if (!userIds.length) return { sentTodayByUser, recentVariantsByUser };

  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - VARIANT_COOLDOWN_DAYS);

  const { data: rows, error } = await supabase
    .from("push_notification_events")
    .select("user_id, event_id, occurred_at, metadata")
    .in("user_id", userIds)
    .eq("event_type", "delivered")
    .gte("occurred_at", since.toISOString());

  if (error) {
    console.error("[dispatcher] delivery history lookup failed", error);
    return { sentTodayByUser, recentVariantsByUser };
  }

  const todayEventIdsByUser = new Map<string, Set<string>>();
  for (const r of rows ?? []) {
    const uid = r.user_id as string;
    const tz = byUser[uid]?.tz || "UTC";
    const todayKey = localDateByUser.get(uid);
    const occurredAt = r.occurred_at as string | null;

    if (todayKey && occurredAt) {
      const eventDay = localDateKeyForIso(occurredAt, tz);
      if (eventDay === todayKey) {
        const set = todayEventIdsByUser.get(uid) ?? new Set<string>();
        set.add(r.event_id as string);
        todayEventIdsByUser.set(uid, set);
      }
    }

    const meta = (r.metadata ?? {}) as Record<string, unknown>;
    if (typeof meta.variant_id === "string" && meta.variant_id) {
      const vset = recentVariantsByUser.get(uid) ?? new Set<string>();
      vset.add(meta.variant_id);
      recentVariantsByUser.set(uid, vset);
    }
  }

  for (const [uid, set] of todayEventIdsByUser.entries()) {
    sentTodayByUser.set(uid, set.size);
  }

  return { sentTodayByUser, recentVariantsByUser };
}

// Look up tonight's planned dinner per user. Only matches a plan whose week
// actually covers the user's local today (week_start <= today <= week_start + 6).
// `localWeekdayByUser` uses the JS convention (0=Sunday…6=Saturday) but
// plan_days.day_of_week uses 0=Monday…6=Sunday, so we convert.
async function buildTonightPlanByUser(
  supabase: SupabaseAdmin,
  userIds: string[],
  localWeekdayByUser: Map<string, number>,
  localDateByUser: Map<string, string>,
  now: Date
): Promise<Record<string, TonightPlan>> {
  const out: Record<string, TonightPlan> = {};
  if (!userIds.length) return out;

  const { data: households } = await supabase
    .from("households")
    .select("id, owner_id")
    .in("owner_id", userIds);
  const hhByUser = new Map<string, string>();
  for (const h of households ?? []) hhByUser.set(h.owner_id as string, h.id as string);
  const householdIds = Array.from(new Set(hhByUser.values()));
  if (!householdIds.length) return out;

  // Pull this week's plans (week_start within last 13 days covers Mon-start
  // and Sun-start weeks, plus any tz lag).
  const since = new Date(now);
  since.setDate(since.getDate() - 13);
  const { data: plans } = await supabase
    .from("weekly_plans")
    .select("id, household_id, week_start")
    .in("household_id", householdIds)
    .gte("week_start", since.toISOString().slice(0, 10))
    .order("week_start", { ascending: false });
  if (!plans?.length) return out;

  // Group plans per household so we can match the exact week covering today.
  const plansByHh = new Map<string, Array<{ id: string; week_start: string }>>();
  for (const p of plans) {
    const hid = p.household_id as string;
    const arr = plansByHh.get(hid) ?? [];
    arr.push({ id: p.id as string, week_start: p.week_start as string });
    plansByHh.set(hid, arr);
  }

  const activePlanIdByUser = new Map<string, string>();
  for (const uid of userIds) {
    const hid = hhByUser.get(uid);
    const todayKey = localDateByUser.get(uid);
    if (!hid || !todayKey) continue;
    const hhPlans = plansByHh.get(hid) ?? [];
    const matching = hhPlans.find(
      (p) => p.week_start <= todayKey && todayKey <= addDaysToDateKey(p.week_start, 6)
    );
    if (matching) activePlanIdByUser.set(uid, matching.id);
  }

  const planIds = Array.from(new Set(activePlanIdByUser.values()));
  if (!planIds.length) return out;

  const { data: days } = await supabase
    .from("plan_days")
    .select("plan_id, day_of_week, meal_name, meal_mode, prep_time_minutes")
    .in("plan_id", planIds);
  if (!days?.length) return out;

  const mealKey = (planId: string, dow: number) => `${planId}:${dow}`;
  const planDayMap = new Map<string, TonightPlan>();
  for (const d of days) {
    const mode = (d.meal_mode as string | null) ?? "cook";
    if (mode === "skip") continue;
    const name = (d.meal_name as string | null)?.trim() || null;
    if (!name && mode !== "takeout" && mode !== "dine_out" && mode !== "leftovers") {
      continue;
    }
    planDayMap.set(mealKey(d.plan_id as string, d.day_of_week as number), {
      mealName: name,
      mealMode: mode,
      prepTimeMinutes: (d.prep_time_minutes as number | null) ?? null,
    });
  }

  for (const uid of userIds) {
    const planId = activePlanIdByUser.get(uid);
    if (!planId) continue;
    const jsWeekday = localWeekdayByUser.get(uid);
    if (jsWeekday === undefined) continue;
    // JS: 0=Sun…6=Sat → plan: 0=Mon…6=Sun
    const planDow = (jsWeekday + 6) % 7;
    const entry = planDayMap.get(mealKey(planId, planDow));
    if (entry) out[uid] = entry;
  }
  return out;
}

// Per-user streak state derived from evening_checkins (by plan_date, fallback
// created_at). Mirrors src/lib/gamification.ts: up to 2 streak freezes, auto-used
// on missed nights, 1 earned back per 7 logged nights.
async function buildStreakByUser(
  supabase: SupabaseAdmin,
  userIds: string[],
  byUser: Record<string, { tz: string }>,
  localDateByUser: Map<string, string>
): Promise<Record<string, StreakSnapshot>> {
  const out: Record<string, StreakSnapshot> = {};
  if (!userIds.length) return out;

  const { data: households } = await supabase
    .from("households")
    .select("id, owner_id")
    .in("owner_id", userIds);
  const hhByUser = new Map<string, string>();
  for (const h of households ?? []) hhByUser.set(h.owner_id as string, h.id as string);
  const householdIds = Array.from(new Set(hhByUser.values()));
  if (!householdIds.length) return out;

  const since = new Date();
  since.setDate(since.getDate() - 120);
  const { data: checkins } = await supabase
    .from("evening_checkins")
    .select("household_id, created_at, plan_date")
    .in("household_id", householdIds)
    .gte("created_at", since.toISOString());
  if (!checkins?.length) return out;

  const byHousehold = new Map<string, { created_at: string; plan_date: string | null }[]>();
  for (const c of checkins) {
    const hid = c.household_id as string;
    const arr = byHousehold.get(hid) ?? [];
    arr.push({ created_at: c.created_at as string, plan_date: (c.plan_date as string | null) ?? null });
    byHousehold.set(hid, arr);
  }

  for (const uid of userIds) {
    const hid = hhByUser.get(uid);
    if (!hid) continue;
    const tz = byUser[uid]?.tz || "UTC";
    const rows = byHousehold.get(hid) ?? [];
    const todayKey = localDateByUser.get(uid) ?? localDateKeyForIso(new Date().toISOString(), tz);
    const dateKeys = rows.map((r) =>
      r.plan_date && /^\d{4}-\d{2}-\d{2}$/.test(r.plan_date)
        ? r.plan_date
        : localDateKeyForIso(r.created_at, tz)
    );
    out[uid] = computeStreakSnapshot(dateKeys, todayKey);
  }
  return out;
}
