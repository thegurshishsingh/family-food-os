// Gift subscriptions: packages, codes, delivery times and redemption rules.
// Pure module (no Deno or npm imports) so the page, the functions and the tests share it.

export const GIFT_PACKAGES = [
  { id: "gift_3_months", months: 3, amountCents: 1500, label: "3 months", price: "$15", perMonth: "$5.00 a month", line: "A thoughtful little gift", title: "Three months of easier dinners." },
  { id: "gift_6_months", months: 6, amountCents: 2500, label: "6 months", price: "$25", perMonth: "About $4.17 a month", line: "Half a year of easier dinners", title: "Six months of easier dinners." },
  { id: "gift_12_months", months: 12, amountCents: 3900, label: "12 months", price: "$39", perMonth: "$3.25 a month", line: "A full year of less dinner stress", title: "A full year of easier dinners." },
] as const;
export type GiftPackage = (typeof GIFT_PACKAGES)[number];
export type GiftPackageId = GiftPackage["id"];
export const GIFT_PACKAGE_IDS = GIFT_PACKAGES.map((p) => p.id) as [GiftPackageId, ...GiftPackageId[]];
export const DEFAULT_GIFT_PACKAGE_ID: GiftPackageId = "gift_6_months";

export function giftPackageById(id: string | null | undefined): GiftPackage | null {
  return GIFT_PACKAGES.find((p) => p.id === id) ?? null;
}
export function giftPackageByMonths(months: number | null | undefined): GiftPackage | null {
  return GIFT_PACKAGES.find((p) => p.months === months) ?? null;
}
export const giftCtaLabel = (pkg: GiftPackage) => `Gift ${pkg.label} for ${pkg.price}`;
export const giftStickyLine = (pkg: GiftPackage) => `${pkg.label}, ${pkg.price}`;
export const GIFT_PRICE_NOTE = "plus tax · one-time";
export const GIFT_MESSAGE_MAX = 300;

// ---- Codes ----
/** No 0, O, 1, I or L, so a code read aloud or off a printed card is never ambiguous. */
export const GIFT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const GIFT_CODE_PATTERN = /^FFOS-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;

export function generateGiftCode(randomBytes: (count: number) => Uint8Array): string {
  const size = GIFT_CODE_ALPHABET.length;
  const limit = 256 - (256 % size); // reject the tail so every letter is equally likely
  const chars: string[] = [];
  while (chars.length < 8) {
    for (const byte of randomBytes(16)) {
      if (byte < limit && chars.length < 8) chars.push(GIFT_CODE_ALPHABET[byte % size]);
    }
  }
  return `FFOS-${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

/** What a person typed or pasted, as the stored form; null when it cannot be a gift code. */
export function normalizeGiftCode(input: string | null | undefined): string | null {
  const compact = (input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.length !== 12 || !compact.startsWith("FFOS")) return null;
  const code = `FFOS-${compact.slice(4, 8)}-${compact.slice(8)}`;
  return GIFT_CODE_PATTERN.test(code) ? code : null;
}

// ---- Delivery time ----
export const GIFT_TIME_ZONE = "America/Chicago";
export const CHRISTMAS_DATE = "2026-12-25";
export type GiftDelivery = "now" | "christmas" | "date";

/** Today's calendar date in Chicago, as YYYY-MM-DD. */
export function chicagoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: GIFT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** 8:00 AM Chicago time on a calendar date, whichever side of daylight saving it falls on. */
export function chicagoEightAm(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const hourIn = new Intl.DateTimeFormat("en-US", { timeZone: GIFT_TIME_ZONE, hour: "numeric", hourCycle: "h23" });
  for (const offset of [6, 5]) {
    const candidate = new Date(Date.UTC(year, month - 1, day, 8 + offset));
    if (Number(hourIn.format(candidate)) === 8) return candidate;
  }
  return new Date(Date.UTC(year, month - 1, day, 14));
}

/** The Christmas-morning option disappears once it is December 25 in Chicago. */
export function isChristmasDeliveryAvailable(now: Date = new Date()): boolean {
  return chicagoDate(now) < CHRISTMAS_DATE;
}

export class GiftDeliveryError extends Error {}

/** When the recipient's card goes out. Throws GiftDeliveryError for a choice that cannot be honoured. */
export function resolveDeliverAt(delivery: GiftDelivery, date: string | null | undefined, now: Date = new Date()): Date {
  if (delivery === "now") return now;
  if (delivery === "christmas") {
    if (!isChristmasDeliveryAvailable(now)) throw new GiftDeliveryError("Christmas morning has passed. Pick another day.");
    return chicagoEightAm(CHRISTMAS_DATE);
  }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new GiftDeliveryError("Pick a delivery date.");
  const [year, month, day] = date.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new GiftDeliveryError("Pick a delivery date.");
  }
  if (date <= chicagoDate(now)) throw new GiftDeliveryError("Pick a delivery date after today.");
  const oneYearOn = chicagoDate(new Date(now.getTime() + 366 * 24 * 60 * 60 * 1000));
  if (date > oneYearOn) throw new GiftDeliveryError("Pick a delivery date within the next year.");
  return chicagoEightAm(date);
}

const longChicagoDate = (value: string | number | Date) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: GIFT_TIME_ZONE }).format(new Date(value));

/** "within a few minutes" or "on December 25, 2026 at 8:00 AM Central Time". */
export function giftArrivalText(deliverAt: string | number | Date, now: Date = new Date()): string {
  return new Date(deliverAt).getTime() <= now.getTime() + 5 * 60 * 1000
    ? "within a few minutes"
    : `on ${longChicagoDate(deliverAt)} at 8:00 AM Central Time`;
}

// ---- Emails ----
export const GIFT_REDEEM_URL = "https://www.familyfoodos.com/redeem";
export const giftRedeemLink = (code: string) => `${GIFT_REDEEM_URL}?code=${encodeURIComponent(code)}`;
export const giftBuyerEmailKey = (giftId: string) => `gift-buyer-${giftId}`;
export const giftRecipientEmailKey = (giftId: string) => `gift-recipient-${giftId}`;
export const giftEndingEmailKey = (giftId: string) => `gift-ending-${giftId}`;

export type GiftRow = {
  id: string;
  months: number;
  buyer_name: string;
  buyer_email: string | null;
  recipient_name: string;
  recipient_email: string;
  message: string | null;
  deliver_at: string;
  status: string;
  code: string | null;
};

export function giftCardEmailData(gift: GiftRow, now: Date = new Date()) {
  return {
    fromName: gift.buyer_name,
    toName: gift.recipient_name,
    recipientEmail: gift.recipient_email,
    months: gift.months,
    message: gift.message ?? "",
    code: gift.code ?? "",
    redeemUrl: giftRedeemLink(gift.code ?? ""),
    arrival: giftArrivalText(gift.deliver_at, now),
  };
}

type EmailOutcome = { status: "sent" | "suppressed" | "failed" | "duplicate" };

/** Sends the recipient's card and marks the gift delivered. A failed send stays "paid" for the next run. */
export async function deliverGiftCard(
  deps: { sendRecipient: (gift: GiftRow) => Promise<EmailOutcome>; markDelivered: (giftId: string) => Promise<void> },
  gift: GiftRow,
): Promise<boolean> {
  if (gift.status !== "paid" || !gift.code) return false;
  const outcome = await deps.sendRecipient(gift);
  if (outcome.status === "failed") return false;
  await deps.markDelivered(gift.id);
  return true;
}

// ---- Payment webhook ----
export function isPaidGiftSession(session: any): boolean {
  return session?.metadata?.kind === "gift" && typeof session?.metadata?.giftId === "string" && session?.payment_status === "paid";
}

export type GiftPaidDeps = {
  newCode: () => string;
  /** Moves a PENDING gift to paid. Null when it was not pending (already handled); "code_taken" on a code clash. */
  markPaid: (giftId: string, fields: { code: string; buyer_email: string | null; stripe_payment_intent_id: string | null }) => Promise<GiftRow | null | "code_taken">;
  load: (giftId: string) => Promise<GiftRow | null>;
  sendBuyer: (gift: GiftRow) => Promise<EmailOutcome>;
  sendRecipient: (gift: GiftRow) => Promise<EmailOutcome>;
  markDelivered: (giftId: string) => Promise<void>;
};

/**
 * A paid gift checkout. Safe to run again for the same session: the gift is marked paid
 * (and gets its code) only while it is pending, and each email has its own once-only key.
 */
export async function handleGiftPaid(deps: GiftPaidDeps, session: any, now: Date = new Date()): Promise<"ignored" | "paid" | "already_paid"> {
  if (!isPaidGiftSession(session)) return "ignored";
  const giftId: string = session.metadata.giftId;
  const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  const buyerEmail: string | null = session.customer_details?.email ?? session.customer_email ?? null;

  let marked: GiftRow | null | "code_taken" = "code_taken";
  for (let attempt = 0; attempt < 6 && marked === "code_taken"; attempt++) {
    marked = await deps.markPaid(giftId, { code: deps.newCode(), buyer_email: buyerEmail, stripe_payment_intent_id: paymentIntent });
  }
  if (marked === "code_taken") throw new Error("Could not create a unique gift code");

  const gift = marked ?? await deps.load(giftId);
  if (!gift || !gift.code || !["paid", "delivered", "redeemed"].includes(gift.status)) return "ignored";
  if (gift.buyer_email) await deps.sendBuyer(gift);
  if (new Date(gift.deliver_at).getTime() <= now.getTime()) await deliverGiftCard(deps, gift);
  return marked ? "paid" : "already_paid";
}

// ---- Redeeming ----
export const GIFT_PAID_PLAN_MESSAGE = "You already have a plan. Email hello@familyfoodos.com and we'll add your gift to it.";
export const GIFT_NOT_REDEEMABLE_MESSAGE = "That gift code isn't redeemable. Check the code, or email hello@familyfoodos.com.";

/** What redeeming does for a family, given their subscription statuses in this environment. */
export function redeemDecision(statuses: Array<string | null | undefined>): "refuse_paid_plan" | "cancel_trial_then_claim" | "claim" {
  if (statuses.some((s) => s === "active" || s === "past_due")) return "refuse_paid_plan";
  if (statuses.some((s) => s === "trialing")) return "cancel_trial_then_claim";
  return "claim";
}

// ---- Keeping a plan after the gift ----
export const GIFT_DEFER_MIN_MS = 48 * 60 * 60 * 1000;

/**
 * A plan chosen during a gift starts (and first charges) when the gift ends, as long as
 * that is more than 48 hours away. Returns the trial end in Unix seconds, or null.
 */
export function giftDeferredTrialEnd(giftEndsAt: string | number | Date | null | undefined, now: Date = new Date()): number | null {
  if (!giftEndsAt) return null;
  const end = new Date(giftEndsAt).getTime();
  if (!Number.isFinite(end) || end - now.getTime() <= GIFT_DEFER_MIN_MS) return null;
  return Math.floor(end / 1000);
}

// ---- Ending reminder ----
export const GIFT_ENDING_NOTICE_MS = 7 * 24 * 60 * 60 * 1000;
export function shouldSendGiftEndingReminder(
  input: { accessEndsAt: string; laterGiftEndsAt?: string | null; subscriptionStatuses: Array<string | null | undefined> },
  now: Date = new Date(),
): boolean {
  const end = new Date(input.accessEndsAt).getTime();
  if (end <= now.getTime() || end - now.getTime() > GIFT_ENDING_NOTICE_MS) return false;
  if (input.laterGiftEndsAt && new Date(input.laterGiftEndsAt).getTime() > end) return false;
  return !input.subscriptionStatuses.some((s) => s === "active" || s === "trialing");
}
