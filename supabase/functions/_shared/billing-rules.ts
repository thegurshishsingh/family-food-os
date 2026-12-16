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
