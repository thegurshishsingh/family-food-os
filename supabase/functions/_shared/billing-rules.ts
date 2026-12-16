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

export function parseBillingEnvironment(value: unknown): BillingEnvironment {
  if (value == null || value === "sandbox") return "sandbox";
  if (value === "live") return "live";
  throw new Error("Invalid billing environment");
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
    message: "Start your 14-day free trial to create another week or swap meals.",
  }), {
    status: 403,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
