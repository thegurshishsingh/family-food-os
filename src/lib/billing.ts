export const FOUNDING_PRICE_CUTOFF = "2027-01-31";
export const PAST_DUE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export type BillingInterval = "month" | "year";

export interface BillingPrice {
  id: string;
  amountCents: number;
  interval: BillingInterval;
  founding: boolean;
}

export const BILLING_PRICES: BillingPrice[] = [
  { id: "family_food_os_monthly", amountCents: 799, interval: "month", founding: false },
  { id: "family_food_os_yearly", amountCents: 5900, interval: "year", founding: false },
  { id: "founding_family_monthly", amountCents: 499, interval: "month", founding: true },
  { id: "founding_family_yearly", amountCents: 3900, interval: "year", founding: true },
];

function dateKeyInChicago(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function isFoundingPricingAvailable(now = new Date()): boolean {
  return dateKeyInChicago(now) <= FOUNDING_PRICE_CUTOFF;
}

export function availableBillingPrices(now = new Date()): BillingPrice[] {
  const founding = isFoundingPricingAvailable(now);
  return BILLING_PRICES.filter((price) => price.founding === founding);
}

export function billingPriceById(priceId: string | null | undefined): BillingPrice | null {
  return BILLING_PRICES.find((price) => price.id === priceId) ?? null;
}

export function formatBillingPrice(price: BillingPrice): string {
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: price.amountCents % 100 === 0 ? 0 : 2,
  }).format(price.amountCents / 100);
  return `${amount}/${price.interval}`;
}

export interface BillingAccessInput {
  isStudyFamily?: boolean;
  isAdmin?: boolean;
  status?: string | null;
  pastDueSince?: string | Date | null;
  /** When the family's redeemed gift ends, if they have one. */
  giftEndsAt?: string | Date | null;
  now?: Date;
}

export interface BillingAccess {
  allowed: boolean;
  showPastDueBanner: boolean;
  requiresTrial: boolean;
}

export function getBillingAccess({
  isStudyFamily = false,
  isAdmin = false,
  status = null,
  pastDueSince = null,
  giftEndsAt = null,
  now = new Date(),
}: BillingAccessInput): BillingAccess {
  if (isStudyFamily || isAdmin) {
    return { allowed: true, showPastDueBanner: false, requiresTrial: false };
  }

  // A gift that has not ended is full access: no trial, no paywall, no card.
  if (isGiftActive(giftEndsAt, now)) {
    return { allowed: true, showPastDueBanner: false, requiresTrial: false };
  }

  if (status === "trialing" || status === "active") {
    return { allowed: true, showPastDueBanner: false, requiresTrial: false };
  }

  const pastDueStart = pastDueSince ? new Date(pastDueSince).getTime() : Number.NaN;
  const withinPastDueGrace = status === "past_due"
    && Number.isFinite(pastDueStart)
    && now.getTime() - pastDueStart <= PAST_DUE_GRACE_MS;

  return {
    allowed: withinPastDueGrace,
    showPastDueBanner: withinPastDueGrace,
    requiresTrial: !withinPastDueGrace,
  };
}

export function isGiftActive(giftEndsAt: string | Date | null | undefined, now = new Date()): boolean {
  const end = giftEndsAt ? new Date(giftEndsAt).getTime() : Number.NaN;
  return Number.isFinite(end) && end > now.getTime();
}

/** What Settings > Billing says while a gift is running. */
export function giftBillingLine(fromName: string, endDate: string): string {
  return `Gift from ${fromName} · full access until ${endDate}. No card on file — nothing will be charged.`;
}

export { giftDeferredTrialEnd } from "../../supabase/functions/_shared/gifts";

export function trialDaysLeft(trialEnd: string | null | undefined, now = new Date()): number {
  if (!trialEnd) return 0;
  const end = new Date(trialEnd).getTime();
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.ceil((end - now.getTime()) / (24 * 60 * 60 * 1000)));
}

export { checkoutOffer, isSetToCancel } from "../../supabase/functions/_shared/billing-rules";
import { isSetToCancel } from "../../supabase/functions/_shared/billing-rules";

export interface BillingSubscriptionView {
  status?: string | null;
  trial_end?: string | null;
  current_period_end?: string | null;
  cancel_at?: string | null;
  cancel_at_period_end?: boolean | null;
}

// What Settings > Billing says about a subscription the family has cancelled
// but that has not ended yet. Null when it is not set to cancel (or already ended).
export function cancellationNotice(
  subscription: BillingSubscriptionView | null | undefined,
  formatDate: (value: string) => string,
): string | null {
  if (!subscription || !isSetToCancel(subscription)) return null;
  if (subscription.status === "trialing") {
    const end = subscription.cancel_at ?? subscription.trial_end;
    return end ? `Free trial · ends ${formatDate(end)}. You won't be charged.` : "Free trial. You won't be charged.";
  }
  if (subscription.status === "active" || subscription.status === "past_due") {
    const end = subscription.cancel_at ?? subscription.current_period_end;
    return end ? `Your plan ends on ${formatDate(end)}.` : "Your plan is set to end.";
  }
  return null;
}

// The promise the picker makes. A family that has subscribed before gets no
// second free trial, so the copy must not say "14 days free" to them.
export function checkoutTermsLine(priceLabel: string, trialDays: number): string {
  return trialDays > 0
    ? `${trialDays} days free, then ${priceLabel} plus tax. Cancel any time before then and you won't be charged.`
    : `${priceLabel} plus tax, charged today. Your free trial has already been used. Cancel any time.`;
}
