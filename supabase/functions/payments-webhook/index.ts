import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import { createStripeClient, type StripeEnv, verifyWebhook } from "../_shared/stripe.ts";
import {
  BILLING_MANAGE_URL,
  billingPriceDetails,
  cancellationEmailFor,
  formatBillingDate,
  formatBillingPrice,
  shouldSendTrialReminder,
  subscriptionRowFromStripe,
} from "../_shared/billing-rules.ts";
import { type GiftRow, generateGiftCode, handleGiftPaid, isPaidGiftSession } from "../_shared/gifts.ts";
import { GIFT_COLUMNS, giftEmailDeps } from "../_shared/gift-store.ts";
import { sendTemplateEmail } from "../_shared/transactional-email-templates/send-email.ts";
import {
  claimFromInsert,
  sendAndLogBillingEmail,
  trialReminderEmailKey,
  trialStartedEmailKey,
} from "../_shared/billing-email.ts";

let _supabase: ReturnType<typeof createClient> | null = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
  }
  return _supabase;
}

const MANAGE_URL = BILLING_MANAGE_URL;

async function syncSubscription(subscription: any, env: StripeEnv) {
  if (!subscription.metadata?.userId) {
    console.error("No userId in subscription metadata", subscription.id);
    return null;
  }

  const { data: existing, error: existingError } = await getSupabase()
    .from("subscriptions")
    .select("past_due_since, status, cancel_at, cancel_at_period_end")
    .eq("stripe_subscription_id", subscription.id)
    .maybeSingle();
  if (existingError) throw existingError;

  const row = subscriptionRowFromStripe(subscription, env, existing?.past_due_since as string | null | undefined);
  if (!row) return null;

  const { error } = await getSupabase().from("subscriptions").upsert(row, {
    onConflict: "stripe_subscription_id",
  });
  if (error) throw error;

  // Compared against the row as it was before this save, so a cancel is confirmed once.
  const cancelled = cancellationEmailFor(existing as any, subscription);
  if (cancelled) {
    await sendBillingEmail(cancelled.templateName, row.user_id, cancelled.idempotencyKey, cancelled.templateData);
  }
  return { userId: row.user_id, priceId: row.price_id, status: row.status };
}

async function sendBillingEmail(
  templateName: string,
  userId: string,
  idempotencyKey: string,
  templateData: Record<string, unknown>,
) {
  const { data: { user }, error } = await getSupabase().auth.admin.getUserById(userId);
  if (error || !user?.email) {
    console.error("Billing email failed", templateName, error ?? "User email not found");
    return;
  }
  const outcome = await sendAndLogBillingEmail(
    {
      send: sendTemplateEmail,
      log: async (row) => await getSupabase().from("email_send_log").insert(row),
      // billing_email_claims allows each key once, so simultaneous events send one email.
      claim: claimFromInsert(async (row) => await getSupabase().from("billing_email_claims").insert(row)),
      release: async (key) => {
        const { error } = await getSupabase().from("billing_email_claims").delete().eq("idempotency_key", key);
        if (error) throw new Error(error.message);
      },
    },
    { templateName, recipientEmail: user.email, idempotencyKey, templateData },
  );
  if (outcome.status === "failed") console.error("Billing email failed", templateName, outcome.errorMessage);
  else if (outcome.status === "duplicate") console.log("Billing email skipped", templateName, "already sent", idempotencyKey);
  else console.log("Billing email result", templateName, outcome.status);
}

function trialEmailData(subscription: any, priceId: string) {
  const price = billingPriceDetails(priceId);
  return {
    planName: price?.name ?? "Family Food OS",
    trialEndDate: subscription.trial_end
      ? formatBillingDate(subscription.trial_end * 1000)
      : "in 14 days",
    priceAfterTrial: formatBillingPrice(priceId),
    manageUrl: MANAGE_URL,
  };
}

function invoiceSubscriptionId(invoice: any): string | null {
  const direct = invoice.subscription ?? invoice.parent?.subscription_details?.subscription;
  return typeof direct === "string" ? direct : direct?.id ?? null;
}

function giftPaidDeps(env: StripeEnv) {
  const supabase = getSupabase();
  return {
    ...giftEmailDeps(supabase),
    newCode: () => generateGiftCode((count) => crypto.getRandomValues(new Uint8Array(count))),
    markPaid: async (giftId: string, fields: Record<string, unknown>) => {
      const { data, error } = await supabase.from("gift_purchases")
        .update({ ...fields, status: "paid" })
        .eq("id", giftId).eq("environment", env).eq("status", "pending")
        .select(GIFT_COLUMNS).maybeSingle();
      if (error?.code === "23505") return "code_taken" as const;
      if (error) throw new Error(error.message);
      return data as GiftRow | null;
    },
    load: async (giftId: string) => {
      const { data, error } = await supabase.from("gift_purchases")
        .select(GIFT_COLUMNS).eq("id", giftId).eq("environment", env).maybeSingle();
      if (error) throw new Error(error.message);
      return data as GiftRow | null;
    },
  };
}

async function handleWebhook(req: Request, env: StripeEnv) {
  const event = await verifyWebhook(req, env);

  switch (event.type) {
    case "customer.subscription.created": {
      const subscription = event.data.object;
      const synced = await syncSubscription(subscription, env);
      if (synced?.status === "trialing") {
        await sendBillingEmail(
          "billing-trial-started",
          synced.userId,
          trialStartedEmailKey(subscription.id),
          trialEmailData(subscription, synced.priceId),
        );
      }
      break;
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await syncSubscription(event.data.object, env);
      break;
    case "checkout.session.completed": {
      const session = event.data.object;
      if (isPaidGiftSession(session)) {
        await handleGiftPaid(giftPaidDeps(env), session);
        break;
      }
      if (session.payment_status !== "unpaid" && session.subscription) {
        const stripe = createStripeClient(env);
        const subscription = await stripe.subscriptions.retrieve(session.subscription);
        const synced = await syncSubscription(subscription, env);
        if (synced?.status === "trialing") {
          await sendBillingEmail(
            "billing-trial-started",
            synced.userId,
            trialStartedEmailKey(subscription.id),
            trialEmailData(subscription, synced.priceId),
          );
        }
      }
      break;
    }
    case "customer.subscription.trial_will_end": {
      const subscription = event.data.object;
      const synced = await syncSubscription(subscription, env);
      if (synced && !shouldSendTrialReminder(subscription)) {
        console.log("Billing email skipped", "billing-trial-reminder", "subscription is set to cancel");
      } else if (synced) {
        await sendBillingEmail(
          "billing-trial-reminder",
          synced.userId,
          trialReminderEmailKey(subscription.id),
          trialEmailData(subscription, synced.priceId),
        );
      }
      break;
    }
    case "invoice.paid": {
      const subscriptionId = invoiceSubscriptionId(event.data.object);
      if (subscriptionId) {
        const stripe = createStripeClient(env);
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        await syncSubscription(subscription, env);
      }
      break;
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object;
      const subscriptionId = invoiceSubscriptionId(invoice);
      if (subscriptionId) {
        const stripe = createStripeClient(env);
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const synced = await syncSubscription(subscription, env);
        if (synced) {
          await sendBillingEmail(
            "billing-payment-failed",
            synced.userId,
            `payment-failed-${invoice.id}-${invoice.attempt_count ?? 0}`,
            { manageUrl: MANAGE_URL },
          );
        }
      }
      break;
    }
    default:
      console.log("Unhandled payment event", event.type);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  const parsedEnv = z.enum(["sandbox", "live"]).safeParse(new URL(req.url).searchParams.get("env"));
  if (!parsedEnv.success) {
    return new Response(JSON.stringify({ received: true, ignored: "invalid env" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    await handleWebhook(req, parsedEnv.data);
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("payments-webhook error", error);
    return new Response("Webhook error", { status: 400, headers: corsHeaders });
  }
});
