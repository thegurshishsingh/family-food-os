import { createClient } from "npm:@supabase/supabase-js@2";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { BILLING_MANAGE_URL, formatBillingDate, serverBillingEnvironment } from "../_shared/billing-rules.ts";
import { GIFT_ENDING_NOTICE_MS, deliverGiftCard, giftEndingEmailKey, shouldSendGiftEndingReminder, type GiftRow } from "../_shared/gifts.ts";
import { GIFT_COLUMNS, giftEmailDeps } from "../_shared/gift-store.ts";
import { sendLoggedEmail } from "../_shared/logged-email.ts";

// Every 10 minutes: sends recipient cards that have come due, and the "your gift ends in a week" notice.
Deno.serve(async (request) => {
  const authFailure = authenticateCronRequest(request);
  if (authFailure) return authFailure;
  try {
    const environment = serverBillingEnvironment();
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = new Date();
    const deps = giftEmailDeps(supabase);

    const { data: due, error: dueError } = await supabase.from("gift_purchases")
      .select(GIFT_COLUMNS)
      .eq("environment", environment).eq("status", "paid").lte("deliver_at", now.toISOString())
      .order("deliver_at").limit(50);
    if (dueError) throw new Error(dueError.message);
    let delivered = 0;
    for (const gift of (due ?? []) as GiftRow[]) {
      try {
        if (await deliverGiftCard(deps, gift)) delivered++;
      } catch (error) {
        console.error("Gift card delivery failed", gift.id, error);
      }
    }

    const { data: ending, error: endingError } = await supabase.from("gift_redemptions")
      .select("id, user_id, gift_id, access_ends_at, gift_purchases(buyer_name)")
      .eq("environment", environment).is("ending_reminder_sent_at", null)
      .gt("access_ends_at", now.toISOString())
      .lte("access_ends_at", new Date(now.getTime() + GIFT_ENDING_NOTICE_MS).toISOString())
      .order("access_ends_at").limit(50);
    if (endingError) throw new Error(endingError.message);
    let reminded = 0;
    for (const row of ending ?? []) {
      try {
        const [{ data: later }, { data: subs }] = await Promise.all([
          supabase.from("gift_redemptions").select("access_ends_at")
            .eq("user_id", row.user_id).eq("environment", environment)
            .gt("access_ends_at", row.access_ends_at).order("access_ends_at", { ascending: false }).limit(1).maybeSingle(),
          supabase.from("subscriptions").select("status").eq("user_id", row.user_id).eq("environment", environment),
        ]);
        const send = shouldSendGiftEndingReminder({
          accessEndsAt: row.access_ends_at,
          laterGiftEndsAt: later?.access_ends_at,
          subscriptionStatuses: (subs ?? []).map((s) => s.status),
        }, now);
        if (!send) continue;
        const { data: { user } } = await supabase.auth.admin.getUserById(row.user_id);
        if (!user?.email) continue;
        const outcome = await sendLoggedEmail(supabase, "gift-ending-reminder", user.email, giftEndingEmailKey(row.gift_id), {
          fromName: (row as any).gift_purchases?.buyer_name ?? "your gift giver",
          endDate: formatBillingDate(row.access_ends_at),
          manageUrl: BILLING_MANAGE_URL,
        });
        if (outcome.status === "failed") continue;
        await supabase.from("gift_redemptions").update({ ending_reminder_sent_at: now.toISOString() }).eq("id", row.id);
        reminded++;
      } catch (error) {
        console.error("Gift ending reminder failed", row.id, error);
      }
    }
    return Response.json({ success: true, delivered, reminded });
  } catch (error) {
    console.error("dispatch-gift-emails error", error);
    return Response.json({ success: false }, { status: 500 });
  }
});
