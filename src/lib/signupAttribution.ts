import { supabase } from "@/integrations/supabase/client";
import { readFirstTouch } from "@/lib/study-attribution";

export const ACCOUNT_CREATED_EVENT = "account_created";
const NEW_ACCOUNT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "landing_path", "referrer"] as const;

/** The first-touch data saved with a new account; empty values become null. */
export function accountCreatedProperties(touch: ReturnType<typeof readFirstTouch>) {
  return Object.fromEntries(FIELDS.map((field) => [field, touch?.[field] || null]));
}

/** Saves where a brand-new account came from, once per account. Never throws. */
export async function recordAccountCreated(user: { id: string; created_at?: string }, now = Date.now()) {
  try {
    const created = user.created_at ? new Date(user.created_at).getTime() : Number.NaN;
    if (!Number.isFinite(created) || now - created > NEW_ACCOUNT_WINDOW_MS) return;
    const doneKey = `ffos_account_created_${user.id}`;
    if (localStorage.getItem(doneKey)) return;
    const { data, error } = await supabase.from("analytics_events")
      .select("id").eq("user_id", user.id).eq("event_name", ACCOUNT_CREATED_EVENT).limit(1);
    if (error) return;
    if (!data?.length) {
      const { error: insertError } = await supabase.from("analytics_events").insert({
        user_id: user.id,
        event_name: ACCOUNT_CREATED_EVENT,
        properties: accountCreatedProperties(readFirstTouch(now)) as never,
      });
      if (insertError) return;
    }
    localStorage.setItem(doneKey, "1");
  } catch {
    // Attribution must never get in the way of signing up.
  }
}
