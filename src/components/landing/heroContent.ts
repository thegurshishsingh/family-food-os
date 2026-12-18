import { availableBillingPrices, BILLING_PRICES, isFoundingPricingAvailable, type BillingPrice } from "@/lib/billing";
import { launchCopy } from "@/config/launch";

/** The hero's main button. The header hides its own button while this one is on screen. */
export const HERO_CTA_ID = "hero-primary-cta";

export const HERO_SENTENCE = "A whole week of dinners, decided.";
export const HERO_WORDS = ["decided.", "handled.", "sorted.", "planned.", "covered."];
export const HERO_WORD_MS = 2600;

export interface HeroRow {
  day: string;
  meal: string;
  type: "Cook" | "Leftovers";
  swap?: boolean;
  /** Calories and protein (filled tags), then time and cuisine (outlined tags). */
  tags: [string, string, string, string];
  /** Shown on wide screens only. */
  desktopOnly?: boolean;
}

export const HERO_ROWS: HeroRow[] = [
  { day: "Mon", meal: "Sheet-pan chicken", type: "Cook", tags: ["520 cal", "42g protein", "30 min", "American"] },
  { day: "Tue", meal: "Chicken grain bowls", type: "Leftovers", tags: ["520 cal", "42g protein", "10 min", "American"] },
  { day: "Wed", meal: "Tomato basil pasta", type: "Cook", swap: true, tags: ["610 cal", "24g protein", "25 min", "Italian"] },
  { day: "Thu", meal: "Family taco bar", type: "Cook", tags: ["580 cal", "35g protein", "25 min", "Mexican"], desktopOnly: true },
];

export const HERO_WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dollars(price: BillingPrice | undefined): string {
  if (!price) return "";
  return `$${(price.amountCents / 100).toFixed(price.amountCents % 100 === 0 ? 0 : 2)}`;
}

/**
 * The line under the hero button. Open: the trial offer with today's monthly price
 * (founding through Jan 31, 2027 Chicago time, standard after). Closed: the launch line.
 */
export function heroOfferLine(open: boolean, now = new Date()): { lead: string | null; rest: string } {
  if (!open) return { lead: null, rest: launchCopy(false).heroLine };
  const monthly = availableBillingPrices(now).find((price) => price.interval === "month");
  return { lead: "14 days free,", rest: ` then ${dollars(monthly)}/mo plus tax. Cancel anytime.` };
}

/** Final call-to-action line that keeps the founding offer on the page; null when it does not apply. */
export function foundingOfferLine(open: boolean, now = new Date()): string | null {
  if (!open || !isFoundingPricingAvailable(now)) return null;
  const monthly = BILLING_PRICES.find((price) => price.founding && price.interval === "month");
  const yearly = BILLING_PRICES.find((price) => price.founding && price.interval === "year");
  return `Founding families: ${dollars(monthly)}/mo or ${dollars(yearly)}/yr plus tax when you join by Jan 31.`;
}

/** "Dec 14–20" for the Monday–Sunday week that contains `now` in America/Chicago. */
export function heroWeekLabel(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const today = new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const month = (date: Date) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(date);
  const end = month(monday) === month(sunday) ? `${sunday.getUTCDate()}` : `${month(sunday)} ${sunday.getUTCDate()}`;
  return `${month(monday)} ${monday.getUTCDate()}–${end}`;
}
