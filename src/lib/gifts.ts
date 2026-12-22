import { supabase } from "@/integrations/supabase/client";
import { getStripeEnvironment } from "@/lib/stripe";
import type { GiftDelivery, GiftPackageId } from "../../supabase/functions/_shared/gifts";

export * from "../../supabase/functions/_shared/gifts";

/** Who the gift is for: picks the headline, the supporting copy and a suggested note and signature. */
export const GIFT_AUDIENCES = {
  friendKids: { label: "A friend with kids", h: "Know a parent who's always asking what's for dinner?", b: "Give them a few months of dinners figured out. Family Food OS plans their week, builds the grocery list and adapts when life gets busy.", bandH: "The gift every busy parent actually wants.", bandB: "Dinner, figured out, for months — from someone who gets it.", msg: "This has made our weeknights so much easier. Thought it might help yours too.", from: "", closing: "Merry Christmas," },
  coworker: { label: "A coworker", h: "A Secret Santa gift they'll actually use.", b: "Three months of easier dinners for $15. One payment, nothing renews, and they never enter a card.", bandH: "Better than another mug.", bandB: "A gift that keeps working every weeknight.", msg: "Happy holidays! Here's to fewer 'what's for dinner?' nights.", from: "", closing: "Happy holidays," },
  kids: { label: "My grown kids", h: "You still take care of them.\nEven when they’re all grown up.", b: "This Christmas, give them one less thing to figure out. Family Food OS plans their dinners, builds their grocery list and adapts when life gets busy.", bandH: "You never stop being their parent.", bandB: "You spent years figuring out what to make them for dinner. Now you can make that part of their life a little easier.", msg: "We may not be there to make dinner every night, but we can still make your evenings a little easier.", from: "Mom and Dad", closing: "Merry Christmas," },
  partner: { label: "My partner", h: "Let’s take “what’s for dinner?” off your plate.", b: "Because planning dinner is work too. And you deserve a little more of your evening back.", bandH: "Planning dinner is work too.", bandB: "Give back the evenings that “what do you want to eat?” keeps taking.", msg: "Here’s to more evenings together and fewer “I don’t know, what do you want?” conversations.", from: "Alex", closing: "With love," },
} as const;
export type GiftAudience = keyof typeof GIFT_AUDIENCES;
export const DEFAULT_GIFT_AUDIENCE: GiftAudience = "friendKids";

/**
 * The note and signature on the card. The suggestion follows the chosen audience
 * until the buyer types their own; an edited value is never replaced.
 */
export function giftCardText(audience: GiftAudience, custom: { message: string | null; from: string | null }) {
  const suggestion = GIFT_AUDIENCES[audience];
  return { message: custom.message ?? suggestion.msg, fromName: custom.from ?? suggestion.from, closing: suggestion.closing };
}

export function giftTicketSender(audience: GiftAudience, fromName: string) {
  return fromName || (audience === "friendKids" ? "From a friend" : "");
}

export function giftPackageAfterAudience(audience: GiftAudience, current: GiftPackageId, buyerPicked: boolean): GiftPackageId {
  return audience === "coworker" && !buyerPicked ? "gift_3_months" : current;
}

export function isGiftFormComplete(form: { toName: string; email: string; fromName: string }): boolean {
  return !!form.toName.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) && !!form.fromName.trim();
}

export interface GiftOrder {
  packageId: GiftPackageId;
  recipientName: string;
  recipientEmail: string;
  buyerName: string;
  message: string;
  delivery: GiftDelivery;
  deliveryDate?: string;
}

export async function requestGiftCheckout(order: GiftOrder, returnUrl: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("create-gift-checkout", {
    body: { ...order, returnUrl, environment: getStripeEnvironment() },
  });
  if (error || !data?.clientSecret) throw new Error(data?.message || error?.message || "Could not start checkout");
  const summary = giftSummary.read();
  if (summary && data.giftId) giftSummary.save({ ...summary, packageId: order.packageId, giftId: data.giftId });
  return data.clientSecret;
}

// The code a signed-out visitor is redeeming, kept while they create an account or log in.
const PENDING_KEY = "ffos_pending_gift_code";
export const pendingGiftCode = {
  get(): string | null {
    try { return localStorage.getItem(PENDING_KEY); } catch { return null; }
  },
  set(code: string) {
    try { localStorage.setItem(PENDING_KEY, code); } catch { /* storage unavailable */ }
  },
  clear() {
    try { localStorage.removeItem(PENDING_KEY); } catch { /* storage unavailable */ }
  },
};

/** Where a signed-in visitor with a waiting gift code should be, or null to stay put. */
export function pendingGiftRedirect(input: { signedIn: boolean; pendingCode: string | null; pathname: string }): string | null {
  if (!input.signedIn || !input.pendingCode || input.pathname === "/redeem") return null;
  return `/redeem?code=${encodeURIComponent(input.pendingCode)}`;
}

const SUMMARY_KEY = "ffos_gift_summary";
interface GiftSummary { toName: string; arrival: string; packageId?: GiftPackageId; giftId?: string }
export const giftSummary = {
  save(summary: GiftSummary) {
    try { sessionStorage.setItem(SUMMARY_KEY, JSON.stringify(summary)); } catch { /* storage unavailable */ }
  },
  read(): GiftSummary | null {
    try { return JSON.parse(sessionStorage.getItem(SUMMARY_KEY) ?? "null"); } catch { return null; }
  },
};
