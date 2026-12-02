import { ATTRIBUTION_FIELDS } from "../../supabase/functions/_shared/study-attribution";

export const FIRST_TOUCH_KEY = "ffos_study_first_touch";
export const FIRST_TOUCH_TTL = 30 * 24 * 60 * 60 * 1000;
type FirstTouch = Partial<Record<(typeof ATTRIBUTION_FIELDS)[number], string>> & { timestamp: number };

export function readFirstTouch(now = Date.now()): FirstTouch | null {
  try {
    const stored = JSON.parse(localStorage.getItem(FIRST_TOUCH_KEY) ?? "null");
    if (!stored || typeof stored.timestamp !== "number" || !Number.isFinite(stored.timestamp)
      || now - stored.timestamp > FIRST_TOUCH_TTL) return null;
    const result: FirstTouch = { timestamp: stored.timestamp };
    for (const field of ATTRIBUTION_FIELDS) {
      if (typeof stored[field] === "string") result[field] = stored[field].slice(0, 200);
    }
    return result;
  } catch {
    return null;
  }
}

export function captureFirstTouch(search: string, pathname: string, referrer: string, now = Date.now()) {
  const params = new URLSearchParams(search);
  if (!["utm_source", "utm_medium", "utm_campaign", "utm_content"].some((field) => params.has(field))) return;
  try {
    if (readFirstTouch(now)) return;
    const touch: FirstTouch = { timestamp: now, referrer: referrer.slice(0, 200), landing_path: pathname.slice(0, 200) };
    for (const field of ATTRIBUTION_FIELDS) {
      if (field.startsWith("utm_")) touch[field] = (params.get(field) ?? "").slice(0, 200);
    }
    localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(touch));
  } catch {
    // Privacy modes and blocked storage must never stop navigation or signup.
  }
}

export function signupAttribution() {
  const touch = readFirstTouch();
  return Object.fromEntries(ATTRIBUTION_FIELDS.map((field) => [field, touch?.[field] || null]));
}

export function summarizeStudySources(signups: { utm_source: string | null; heard_about: string | null; status: string }[], field: "utm_source" | "heard_about") {
  const groups = new Map<string, { label: string; joined: number; waitlist: number }>();
  for (const signup of signups) {
    const label = signup[field] || "Not provided";
    const group = groups.get(label) ?? { label, joined: 0, waitlist: 0 };
    if (signup.status === "waitlist") group.waitlist += 1;
    else group.joined += 1;
    groups.set(label, group);
  }
  return [...groups.values()].sort((a, b) => (b.joined + b.waitlist) - (a.joined + a.waitlist));
}