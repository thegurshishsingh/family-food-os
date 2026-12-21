import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import { billingEnvironmentErrorResponse, serverBillingEnvironment } from "../_shared/billing-rules.ts";
import { normalizeGiftCode } from "../_shared/gifts.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const requestSchema = z.object({ code: z.string().max(40), environment: z.string().optional() });

// Public: shows what is on a gift card to whoever holds its code. Unknown, used and
// refunded codes all get the same answer, and no email address is ever returned.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const parsed = requestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request" }, 400);
    const environment = serverBillingEnvironment(parsed.data.environment);
    const code = normalizeGiftCode(parsed.data.code);
    if (!code) return json({ redeemable: false });

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = await supabase.from("gift_purchases")
      .select("buyer_name, recipient_name, message, months, status")
      .eq("code", code).eq("environment", environment).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data || !["paid", "delivered"].includes(data.status)) return json({ redeemable: false });
    return json({
      redeemable: true,
      fromName: data.buyer_name,
      recipientName: data.recipient_name,
      message: data.message ?? "",
      months: data.months,
    });
  } catch (error) {
    const refused = billingEnvironmentErrorResponse(error, corsHeaders);
    if (refused) return refused;
    console.error("gift-lookup error", error);
    return json({ error: "Lookup failed" }, 500);
  }
});
