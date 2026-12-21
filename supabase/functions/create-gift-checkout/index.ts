import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import type Stripe from "https://esm.sh/stripe@22.0.2";
import { createStripeClient } from "../_shared/stripe.ts";
import { billingEnvironmentErrorResponse, serverBillingEnvironment } from "../_shared/billing-rules.ts";
import { createLookupCache, withFreshRetry } from "../_shared/checkout-lookup.ts";
import { GIFT_MESSAGE_MAX, GIFT_PACKAGE_IDS, GiftDeliveryError, giftPackageById, resolveDeliverAt } from "../_shared/gifts.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Stripe one-time price and product name per "environment:lookup key", looked up once per function instance.
const priceCache = createLookupCache(async (key: string) => {
  const [environment, priceId] = key.split(":");
  const stripe = createStripeClient(environment as "sandbox" | "live");
  const prices = await stripe.prices.list({ lookup_keys: [priceId], expand: ["data.product"] });
  const price = prices.data[0];
  if (!price || price.type !== "one_time") throw new Error("Gift price not found");
  const product = price.product as Stripe.Product | string;
  return { id: price.id, name: typeof product === "string" ? "Family Food OS gift" : product.name };
});

const requestSchema = z.object({
  packageId: z.enum(GIFT_PACKAGE_IDS),
  recipientName: z.string().trim().min(1).max(60),
  recipientEmail: z.string().trim().toLowerCase().email().max(254),
  buyerName: z.string().trim().min(1).max(60),
  message: z.string().trim().max(GIFT_MESSAGE_MAX).optional().default(""),
  delivery: z.enum(["now", "christmas", "date"]),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  returnUrl: z.string().url(),
  environment: z.string().optional(),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const parsed = requestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request", fields: parsed.error.flatten().fieldErrors }, 400);
    const input = parsed.data;
    const environment = serverBillingEnvironment(input.environment);
    const pkg = giftPackageById(input.packageId)!;

    let deliverAt: Date;
    try {
      deliverAt = resolveDeliverAt(input.delivery, input.deliveryDate);
    } catch (error) {
      if (error instanceof GiftDeliveryError) return json({ error: "invalid_delivery", message: error.message }, 400);
      throw error;
    }

    const stripe = createStripeClient(environment);
    const priceKey = `${environment}:${pkg.id}`;
    // Find the price first, so a gift that cannot be paid for never leaves a row behind.
    await priceCache.get(priceKey);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: gift, error: insertError } = await supabase.from("gift_purchases").insert({
      environment,
      package_id: pkg.id,
      months: pkg.months,
      amount_cents: pkg.amountCents,
      buyer_name: input.buyerName,
      recipient_name: input.recipientName,
      recipient_email: input.recipientEmail,
      message: input.message || null,
      deliver_at: deliverAt.toISOString(),
    }).select("id").single();
    if (insertError) throw new Error(insertError.message);

    const session = await withFreshRetry(async (fresh) => {
      if (fresh) priceCache.forget(priceKey);
      const price = await priceCache.get(priceKey);
      return await stripe.checkout.sessions.create({
        line_items: [{ price: price.id, quantity: 1 }],
        mode: "payment",
        ui_mode: "embedded_page",
        return_url: input.returnUrl,
        payment_intent_data: { description: price.name },
        metadata: { kind: "gift", giftId: gift.id },
        managed_payments: { enabled: true },
      } as Stripe.Checkout.SessionCreateParams);
    });

    const { error: linkError } = await supabase.from("gift_purchases")
      .update({ stripe_checkout_session_id: session.id }).eq("id", gift.id);
    if (linkError) console.error("Saving the gift checkout session failed", linkError.message);

    return json({ clientSecret: session.client_secret, giftId: gift.id, deliverAt: deliverAt.toISOString() });
  } catch (error) {
    const refused = billingEnvironmentErrorResponse(error, corsHeaders);
    if (refused) return refused;
    console.error("create-gift-checkout error", error);
    return json({ error: "Checkout could not be started" }, 500);
  }
});
