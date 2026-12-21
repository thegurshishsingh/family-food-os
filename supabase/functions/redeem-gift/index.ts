import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import { createStripeClient } from "../_shared/stripe.ts";
import { billingEnvironmentErrorResponse, serverBillingEnvironment } from "../_shared/billing-rules.ts";
import { GIFT_NOT_REDEEMABLE_MESSAGE, GIFT_PAID_PLAN_MESSAGE, normalizeGiftCode, redeemDecision } from "../_shared/gifts.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const requestSchema = z.object({ code: z.string().max(40), environment: z.string().optional() });
const notRedeemable = () => json({ error: "not_redeemable", message: GIFT_NOT_REDEEMABLE_MESSAGE }, 409);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (!token) return json({ error: "Unauthorized" }, 401);
    const authClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) return json({ error: "Unauthorized" }, 401);

    const parsed = requestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request" }, 400);
    const environment = serverBillingEnvironment(parsed.data.environment);
    const code = normalizeGiftCode(parsed.data.code);
    if (!code) return notRedeemable();

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    // Check the code before touching a trial, so a bad code never cancels anything.
    const [{ data: gift, error: giftError }, { data: subs, error: subsError }] = await Promise.all([
      supabase.from("gift_purchases").select("status").eq("code", code).eq("environment", environment).maybeSingle(),
      supabase.from("subscriptions").select("status, stripe_subscription_id").eq("user_id", user.id).eq("environment", environment),
    ]);
    if (giftError) throw new Error(giftError.message);
    if (subsError) throw new Error(subsError.message);
    if (!gift || !["paid", "delivered"].includes(gift.status)) return notRedeemable();

    const decision = redeemDecision((subs ?? []).map((s) => s.status));
    if (decision === "refuse_paid_plan") return json({ error: "has_paid_plan", message: GIFT_PAID_PLAN_MESSAGE }, 409);
    if (decision === "cancel_trial_then_claim") {
      // The trial's card must never be charged once the gift takes over.
      const stripe = createStripeClient(environment);
      for (const sub of (subs ?? []).filter((s) => s.status === "trialing")) {
        await stripe.subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: true });
      }
    }

    const { data: claim, error: claimError } = await supabase.rpc("claim_gift_redemption", {
      p_code: code,
      p_user_id: user.id,
      p_environment: environment,
    });
    if (claimError) throw new Error(claimError.message);
    if (claim?.status !== "redeemed") return notRedeemable();
    return json({
      status: "redeemed",
      months: claim.months,
      fromName: claim.from_name,
      accessEndsAt: claim.access_ends_at,
      trialCancelled: decision === "cancel_trial_then_claim",
    });
  } catch (error) {
    const refused = billingEnvironmentErrorResponse(error, corsHeaders);
    if (refused) return refused;
    console.error("redeem-gift error", error);
    return json({ error: "Redeeming failed. Please try again." }, 500);
  }
});
