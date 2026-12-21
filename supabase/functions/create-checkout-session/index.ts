import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import type Stripe from "https://esm.sh/stripe@22.0.2";
import { createStripeClient } from "../_shared/stripe.ts";
import {
  BILLING_PRICE_IDS,
  isFoundingPriceId,
  isFoundingPricingAvailable,
  billingEnvironmentErrorResponse,
  checkoutOffer,
  serverBillingEnvironment,
} from "../_shared/billing-rules.ts";
import { giftDeferredTrialEnd } from "../_shared/gifts.ts";
import { createLookupCache, resolveCheckoutCustomer, withFreshRetry } from "../_shared/checkout-lookup.ts";

// Stripe price id per "environment:lookup key", looked up once per function instance.
const priceCache = createLookupCache(async (key: string) => {
  const [environment, priceId] = key.split(":");
  const prices = await createStripeClient(environment as "sandbox" | "live").prices.list({ lookup_keys: [priceId] });
  const stripePrice = prices.data[0];
  if (!stripePrice || stripePrice.type !== "recurring") throw new Error("Price not found");
  return stripePrice.id;
});

const requestSchema = z.object({
  priceId: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  returnUrl: z.string().url(),
  environment: z.string().optional(),
});

async function resolveOrCreateCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string; userId?: string },
): Promise<string> {
  if (options.userId && !/^[a-zA-Z0-9_-]+$/.test(options.userId)) {
    throw new Error("Invalid userId");
  }
  if (options.userId) {
    const found = await stripe.customers.search({
      query: `metadata['userId']:'${options.userId}'`,
      limit: 1,
    });
    if (found.data.length) return found.data[0].id;
  }
  if (options.email) {
    const existing = await stripe.customers.list({ email: options.email, limit: 1 });
    if (existing.data.length) {
      const customer = existing.data[0];
      if (options.userId && customer.metadata?.userId !== options.userId) {
        await stripe.customers.update(customer.id, {
          metadata: { ...customer.metadata, userId: options.userId },
        });
      }
      return customer.id;
    }
  }
  const created = await stripe.customers.create({
    ...(options.email && { email: options.email }),
    ...(options.userId && { metadata: { userId: options.userId } }),
  });
  return created.id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const startedAt = performance.now();
    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (!token) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
    );
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return new Response(JSON.stringify({ error: "Invalid request", fields: parsed.error.flatten() }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { priceId, returnUrl } = parsed.data;
    const environment = serverBillingEnvironment(parsed.data.environment);
    if (!BILLING_PRICE_IDS.has(priceId)) throw new Error("Unknown price");
    if (isFoundingPriceId(priceId) && !isFoundingPricingAvailable()) {
      return new Response(JSON.stringify({ error: "Founding-family pricing has ended" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const authMs = performance.now() - startedAt;
    const [{ data: history, error: historyError }, savedCustomer, activeGift] = await Promise.all([
      serviceClient
        .from("subscriptions")
        .select("status, stripe_customer_id")
        .eq("user_id", user.id)
        .eq("environment", environment)
        .order("created_at", { ascending: false }),
      serviceClient
        .from("billing_customers")
        .select("stripe_customer_id")
        .eq("user_id", user.id)
        .eq("environment", environment)
        .maybeSingle(),
      serviceClient
        .from("gift_redemptions")
        .select("access_ends_at")
        .eq("user_id", user.id)
        .eq("environment", environment)
        .gt("access_ends_at", new Date().toISOString())
        .order("access_ends_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (historyError) throw historyError;
    if (activeGift.error) throw activeGift.error;
    // A plan chosen during a gift starts, and first charges, when the gift ends.
    const giftTrialEnd = giftDeferredTrialEnd(activeGift.data?.access_ends_at);
    if (savedCustomer.error) console.error("Reading the saved checkout customer failed", savedCustomer.error.message);
    const dbMs = performance.now() - startedAt - authMs;
    const offer = checkoutOffer((history ?? []).map((row) => row.status));
    if (offer.blocked) {
      return new Response(JSON.stringify({
        error: "already_subscribed",
        message: "You already have a subscription. Use Manage billing to change your plan or update your card.",
      }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const stripe = createStripeClient(environment);
    const priceKey = `${environment}:${priceId}`;
    let customerSource = "";
    let lookupMs = 0;
    const session = await withFreshRetry(async (fresh) => {
      const lookupStartedAt = performance.now();
      if (fresh) {
        // A remembered customer or price no longer exists in Stripe: look both up again.
        priceCache.forget(priceKey);
        await serviceClient.from("billing_customers").delete().eq("user_id", user.id).eq("environment", environment);
      }
      const [stripePriceId, customer] = await Promise.all([
        priceCache.get(priceKey),
        resolveCheckoutCustomer({
          saved: fresh ? null : savedCustomer.data?.stripe_customer_id,
          history: fresh ? null : history?.[0]?.stripe_customer_id,
          findOrCreate: () => resolveOrCreateCustomer(stripe, { email: user.email ?? undefined, userId: user.id }),
          save: async (customerId) => {
            const { error } = await serviceClient.from("billing_customers").upsert({
              user_id: user.id,
              environment,
              stripe_customer_id: customerId,
              updated_at: new Date().toISOString(),
            }, { onConflict: "user_id,environment" });
            if (error) throw new Error(error.message);
          },
        }),
      ]);
      customerSource = customer.source;
      lookupMs = performance.now() - lookupStartedAt;

      return await stripe.checkout.sessions.create({
        line_items: [{ price: stripePriceId, quantity: 1 }],
        mode: "subscription",
        ui_mode: "embedded_page",
        return_url: returnUrl,
        customer: customer.customerId,
        payment_method_collection: "always",
        metadata: { userId: user.id, managed_payments: "true" },
        subscription_data: {
          ...(giftTrialEnd
            ? { trial_end: giftTrialEnd }
            : offer.trialDays > 0 && { trial_period_days: offer.trialDays }),
          metadata: { userId: user.id },
        },
        managed_payments: { enabled: true },
      } as Stripe.Checkout.SessionCreateParams);
    });

    const totalMs = performance.now() - startedAt;
    console.log("create-checkout-session timing", JSON.stringify({
      authMs: Math.round(authMs),
      dbMs: Math.round(dbMs),
      lookupMs: Math.round(lookupMs),
      sessionMs: Math.round(totalMs - authMs - dbMs - lookupMs),
      totalMs: Math.round(totalMs),
      customerSource,
    }));

    return new Response(JSON.stringify({ clientSecret: session.client_secret }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const refused = billingEnvironmentErrorResponse(error, corsHeaders);
    if (refused) return refused;
    console.error("create-checkout-session error", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Checkout failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
