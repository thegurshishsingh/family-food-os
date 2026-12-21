import { supabase } from "@/integrations/supabase/client";
import { getStripeEnvironment } from "@/lib/stripe";
import type { GiftDelivery, GiftPackageId } from "../../supabase/functions/_shared/gifts";

export * from "../../supabase/functions/_shared/gifts";

/** Who the gift is for: picks the headline, the supporting copy and a suggested note and signature. */
export const GIFT_AUDIENCES = {
  kids: { label: "My grown kids", h: "You still take care of them.\nEven when they’re all grown up.", b: "This Christmas, give them one less thing to figure out. Family Food OS plans their dinners, builds their grocery list and adapts when life gets busy.", bandH: "You never stop being their parent.", bandB: "You spent years figuring out what to make them for dinner. Now you can make that part of their life a little easier.", msg: "We may not be there to make dinner every night, but we can still make your evenings a little easier.", from: "Mom and Dad", closing: "Merry Christmas," },
  parent: { label: "A busy parent", h: "Give them one less decision to make.", b: "Between work, school, activities and everything in between, figuring out dinner shouldn’t be another thing weighing on them.", bandH: "Give them one less decision to make.", bandB: "A plan for every dinner of the week, ready before they have to think about it.", msg: "You do so much for everyone. Let dinner be the one thing you don’t have to figure out.", from: "Sam", closing: "Merry Christmas," },
  partner: { label: "My partner", h: "Let’s take “what’s for dinner?” off your plate.", b: "Because planning dinner is work too. And you deserve a little more of your evening back.", bandH: "Planning dinner is work too.", bandB: "Give back the evenings that “what do you want to eat?” keeps taking.", msg: "Here’s to more evenings together and fewer “I don’t know, what do you want?” conversations.", from: "Alex", closing: "With love," },
  friend: { label: "A friend", h: "A little help for someone who does a lot.", b: "Give them a thoughtful reminder that someone is thinking about them, long after Christmas morning.", bandH: "A little help for someone who does a lot.", bandB: "A reminder that someone is thinking of them, every night of the week.", msg: "You look after everyone. This one is for you, every night of the week.", from: "Sam", closing: "Merry Christmas," },
} as const;
export type GiftAudience = keyof typeof GIFT_AUDIENCES;

/**
 * The note and signature on the card. The suggestion follows the chosen audience
 * until the buyer types their own; an edited value is never replaced.
 */
export function giftCardText(audience: GiftAudience, custom: { message: string | null; from: string | null }) {
  const suggestion = GIFT_AUDIENCES[audience];
  return { message: custom.message ?? suggestion.msg, fromName: custom.from ?? suggestion.from, closing: suggestion.closing };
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
export const giftSummary = {
  save(summary: { toName: string; arrival: string }) {
    try { sessionStorage.setItem(SUMMARY_KEY, JSON.stringify(summary)); } catch { /* storage unavailable */ }
  },
  read(): { toName: string; arrival: string } | null {
    try { return JSON.parse(sessionStorage.getItem(SUMMARY_KEY) ?? "null"); } catch { return null; }
  },
};
