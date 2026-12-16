export type BillingEnvironment = "sandbox" | "live";

export const BILLING_PRICE_IDS = new Set([
  "family_food_os_monthly",
  "family_food_os_yearly",
  "founding_family_monthly",
  "founding_family_yearly",
]);

const PRICE_DETAILS: Record<string, { name: string; amountCents: number; interval: "month" | "year" }> = {
  family_food_os_monthly: { name: "Family Food OS monthly", amountCents: 799, interval: "month" },
  family_food_os_yearly: { name: "Family Food OS yearly", amountCents: 5900, interval: "year" },
  founding_family_monthly: { name: "Founding family monthly", amountCents: 499, interval: "month" },
  founding_family_yearly: { name: "Founding family yearly", amountCents: 3900, interval: "year" },
};

export const BILLING_ENVIRONMENT_SETTING = "BILLING_ENVIRONMENT";

export class BillingEnvironmentError extends Error {
  constructor(
    public code: "billing_not_configured" | "billing_environment_mismatch",
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

// The server alone decides the billing environment, from one server-side
// setting. The value a request sends is never trusted: it is only compared,
// and a request that disagrees is refused. A missing or invalid setting
// fails closed; it never falls back to sandbox.
export function resolveBillingEnvironment(setting: string | undefined | null, requested?: unknown): BillingEnvironment {
  const value = typeof setting === "string" ? setting.trim() : "";
  if (value !== "sandbox" && value !== "live") {
    throw new BillingEnvironmentError(
      "billing_not_configured",
      `Billing is not configured: the server setting ${BILLING_ENVIRONMENT_SETTING} must be "sandbox" or "live".`,
      500,
    );
  }
  if (requested != null && requested !== value) {
    throw new BillingEnvironmentError(
      "billing_environment_mismatch",
      value === "live"
        ? "Test payments are turned off on this app."
        : "Live payments are not turned on for this app yet.",
      400,
    );
  }
  return value;
}

export function serverBillingEnvironment(requested?: unknown): BillingEnvironment {
  const runtime = globalThis as { Deno?: { env: { get(key: string): string | undefined } } };
  return resolveBillingEnvironment(runtime.Deno?.env.get(BILLING_ENVIRONMENT_SETTING), requested);
}

export function billingEnvironmentErrorResponse(
  error: unknown,
  corsHeaders: Record<string, string>,
): Response | null {
  if (!(error instanceof BillingEnvironmentError)) return null;
  return new Response(JSON.stringify({ error: error.code, message: error.message }), {
    status: error.status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export const TRIAL_DAYS = 14;

// What checkout may offer, from every subscription status the user has ever
// had in this environment. A current subscription blocks a second one; any
// earlier subscription (canceled included) means no second free trial.
export function checkoutOffer(statuses: Array<string | null | undefined>): {
  blocked: boolean;
  trialDays: number;
} {
  const known = statuses.filter((status): status is string => !!status);
  const blocked = known.some((status) => ["trialing", "active", "past_due"].includes(status));
  return { blocked, trialDays: known.length === 0 ? TRIAL_DAYS : 0 };
}

// A subscription is "set to cancel" when Stripe holds an end date for it
// (cancel_at, what the billing portal sets) or the older end-of-period flag.
// Works on both the Stripe object and the stored row.
export function isSetToCancel(
  subscription: { cancel_at?: unknown; cancel_at_period_end?: boolean | null } | null | undefined,
): boolean {
  return !!subscription && (subscription.cancel_at != null || subscription.cancel_at_period_end === true);
}

// The "your card will be charged" reminder must not go to a family that has
// already cancelled: nothing will be charged.
export function shouldSendTrialReminder(
  subscription: { cancel_at?: unknown; cancel_at_period_end?: boolean | null },
): boolean {
  return !isSetToCancel(subscription);
}

function isoFromUnix(seconds: number | null | undefined): string | null {
  return seconds ? new Date(seconds * 1000).toISOString() : null;
}

// The stored row for a Stripe subscription. Returns null when the
// subscription is not linked to a user.
export function subscriptionRowFromStripe(
  subscription: any,
  environment: BillingEnvironment,
  existingPastDueSince: string | null | undefined,
  now = new Date(),
) {
  const userId = subscription?.metadata?.userId as string | undefined;
  if (!userId) return null;
  const item = subscription.items?.data?.[0];
  const priceId = (item?.price?.lookup_key
    || item?.price?.metadata?.lovable_external_id
    || item?.price?.id) as string;
  // Period fields sit on the item in current API versions; keep the fallback.
  const periodStart = item?.current_period_start ?? subscription.current_period_start;
  const periodEnd = item?.current_period_end ?? subscription.current_period_end;
  const status = subscription.status as string;
  const customer = subscription.customer;
  const product = item?.price?.product;
  return {
    user_id: userId,
    stripe_subscription_id: subscription.id as string,
    stripe_customer_id: (typeof customer === "string" ? customer : customer?.id ?? "") as string,
    product_id: (typeof product === "string" ? product : product?.id) as string,
    price_id: priceId,
    status,
    trial_end: isoFromUnix(subscription.trial_end),
    current_period_start: isoFromUnix(periodStart),
    current_period_end: isoFromUnix(periodEnd),
    cancel_at: isoFromUnix(subscription.cancel_at),
    cancel_at_period_end: subscription.cancel_at_period_end === true,
    past_due_since: status === "past_due" ? existingPastDueSince ?? now.toISOString() : null,
    environment,
    updated_at: now.toISOString(),
  };
}

export function isFoundingPriceId(priceId: string): boolean {
  return priceId.startsWith("founding_family_");
}

export function isFoundingPricingAvailable(now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}` <= "2027-01-31";
}

export function billingPriceDetails(priceId: string) {
  return PRICE_DETAILS[priceId] ?? null;
}

export function formatBillingPrice(priceId: string): string {
  const price = billingPriceDetails(priceId);
  if (!price) return "your selected plan";
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: price.amountCents % 100 === 0 ? 0 : 2,
  }).format(price.amountCents / 100);
  return `${amount}/${price.interval}`;
}

export async function hasBillingAccess(
  userClient: any,
  userId: string,
  environment: BillingEnvironment,
): Promise<boolean> {
  const { data, error } = await userClient.rpc("has_billing_access", {
    user_uuid: userId,
    check_env: environment,
  });
  if (error) throw error;
  return data === true;
}

export function billingRequiredResponse(corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify({
    error: "billing_required",
    message: "A subscription is needed to create another week or swap meals.",
  }), {
    status: 403,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
