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
    const { data: history, error: historyError } = await serviceClient
      .from("subscriptions")
      .select("status")
      .eq("user_id", user.id)
      .eq("environment", environment);
    if (historyError) throw historyError;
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
    const prices = await stripe.prices.list({ lookup_keys: [priceId] });
    const stripePrice = prices.data[0];
    if (!stripePrice || stripePrice.type !== "recurring") throw new Error("Price not found");

    const customerId = await resolveOrCreateCustomer(stripe, {
      email: user.email ?? undefined,
      userId: user.id,
    });

    const session = await stripe.checkout.sessions.create({
      line_items: [{ price: stripePrice.id, quantity: 1 }],
      mode: "subscription",
      ui_mode: "embedded_page",
      return_url: returnUrl,
      customer: customerId,
      payment_method_collection: "always",
      metadata: { userId: user.id, managed_payments: "true" },
      subscription_data: {
        ...(offer.trialDays > 0 && { trial_period_days: offer.trialDays }),
        metadata: { userId: user.id },
      },
      managed_payments: { enabled: true },
    } as Stripe.Checkout.SessionCreateParams);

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
