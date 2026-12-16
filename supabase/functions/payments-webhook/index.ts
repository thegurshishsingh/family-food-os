import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import { createStripeClient, type StripeEnv, verifyWebhook } from "../_shared/stripe.ts";
import { billingPriceDetails, formatBillingPrice } from "../_shared/billing-rules.ts";
import { sendTemplateEmail } from "../_shared/transactional-email-templates/send-email.ts";
import { sendAndLogBillingEmail } from "../_shared/billing-email.ts";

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

const MANAGE_URL = "https://www.familyfoodos.com/settings#billing";

function isoFromUnix(seconds: number | null | undefined): string | null {
  return seconds ? new Date(seconds * 1000).toISOString() : null;
}

function customerId(value: unknown): string {
  return typeof value === "string" ? value : (value as { id?: string } | null)?.id ?? "";
}

async function syncSubscription(subscription: any, env: StripeEnv) {
  const userId = subscription.metadata?.userId;
  if (!userId) {
    console.error("No userId in subscription metadata", subscription.id);
    return null;
  }

  const item = subscription.items?.data?.[0];
  const priceId = item?.price?.lookup_key
    || item?.price?.metadata?.lovable_external_id
    || item?.price?.id;
  const periodStart = item?.current_period_start ?? subscription.current_period_start;
  const periodEnd = item?.current_period_end ?? subscription.current_period_end;

  const { data: existing, error: existingError } = await getSupabase()
    .from("subscriptions")
    .select("past_due_since")
    .eq("stripe_subscription_id", subscription.id)
    .maybeSingle();
  if (existingError) throw existingError;

  const status = subscription.status as string;
  const row = {
    user_id: userId,
    stripe_subscription_id: subscription.id,
    stripe_customer_id: customerId(subscription.customer),
    product_id: typeof item?.price?.product === "string" ? item.price.product : item?.price?.product?.id,
    price_id: priceId,
    status,
    trial_end: isoFromUnix(subscription.trial_end),
    current_period_start: isoFromUnix(periodStart),
    current_period_end: isoFromUnix(periodEnd),
    cancel_at_period_end: subscription.cancel_at_period_end || false,
    past_due_since: status === "past_due"
      ? existing?.past_due_since ?? new Date().toISOString()
      : null,
    environment: env,
    updated_at: new Date().toISOString(),
  };

  const { error } = await getSupabase().from("subscriptions").upsert(row, {
    onConflict: "stripe_subscription_id",
  });
  if (error) throw error;
  return { userId, priceId: priceId as string, status };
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
    },
    { templateName, recipientEmail: user.email, idempotencyKey, templateData },
  );
  if (outcome.status === "failed") console.error("Billing email failed", templateName, outcome.errorMessage);
  else console.log("Billing email result", templateName, outcome.status);
}

function trialEmailData(subscription: any, priceId: string) {
  const price = billingPriceDetails(priceId);
  return {
    planName: price?.name ?? "Family Food OS",
    trialEndDate: subscription.trial_end
      ? new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/Chicago" }).format(new Date(subscription.trial_end * 1000))
      : "in 14 days",
    priceAfterTrial: formatBillingPrice(priceId),
    manageUrl: MANAGE_URL,
  };
}

function invoiceSubscriptionId(invoice: any): string | null {
  const direct = invoice.subscription ?? invoice.parent?.subscription_details?.subscription;
  return typeof direct === "string" ? direct : direct?.id ?? null;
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
          `trial-started-${subscription.id}`,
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
      if (session.payment_status !== "unpaid" && session.subscription) {
        const stripe = createStripeClient(env);
        const subscription = await stripe.subscriptions.retrieve(session.subscription);
        const synced = await syncSubscription(subscription, env);
        if (synced?.status === "trialing") {
          await sendBillingEmail(
            "billing-trial-started",
            synced.userId,
            `trial-started-${subscription.id}`,
            trialEmailData(subscription, synced.priceId),
          );
        }
      }
      break;
    }
    case "customer.subscription.trial_will_end": {
      const subscription = event.data.object;
      const synced = await syncSubscription(subscription, env);
      if (synced) {
        await sendBillingEmail(
          "billing-trial-reminder",
          synced.userId,
          `trial-reminder-${subscription.id}-${subscription.trial_end}`,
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
