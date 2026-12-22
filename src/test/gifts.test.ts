import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GIFT_AUDIENCE,
  GIFT_AUDIENCES,
  GIFT_CODE_PATTERN,
  GIFT_PACKAGES,
  GIFT_PAID_PLAN_MESSAGE,
  GiftDeliveryError,
  type GiftPaidDeps,
  type GiftRow,
  DEFAULT_GIFT_PACKAGE_ID,
  generateGiftCode,
  giftArrivalText,
  giftBuyerEmailKey,
  giftCardText,
  giftCtaLabel,
  giftDeferredTrialEnd,
  giftEndingEmailKey,
  giftPackageAfterAudience,
  giftPackageById,
  giftRecipientEmailKey,
  giftTicketSender,
  giftRedeemLink,
  handleGiftPaid,
  isChristmasDeliveryAvailable,
  isGiftFormComplete,
  normalizeGiftCode,
  pendingGiftRedirect,
  redeemDecision,
  resolveDeliverAt,
  shouldSendGiftEndingReminder,
} from "@/lib/gifts";
import { getBillingAccess, giftBillingLine } from "@/lib/billing";

describe("gift packages", () => {
  it("sells 3, 6 and 12 months at $15, $25 and $39, one-time", () => {
    expect(GIFT_PACKAGES.map((p) => [p.id, p.months, p.amountCents])).toEqual([
      ["gift_3_months", 3, 1500],
      ["gift_6_months", 6, 2500],
      ["gift_12_months", 12, 3900],
    ]);
  });
  it("defaults to 6 months and words the button from the package", () => {
    expect(DEFAULT_GIFT_PACKAGE_ID).toBe("gift_6_months");
    expect(giftCtaLabel(giftPackageById("gift_6_months")!)).toBe("Gift 6 months for $25");
    expect(giftCtaLabel(giftPackageById("gift_12_months")!)).toBe("Gift 12 months for $39");
    expect(giftPackageById("gift_24_months")).toBeNull();
  });
  it("shows the per-month text as secondary copy", () => {
    expect(GIFT_PACKAGES.map((p) => p.perMonth)).toEqual(["$5.00 a month", "About $4.17 a month", "$3.25 a month"]);
  });
});

describe("gift codes", () => {
  const bytes = (count: number) => crypto.getRandomValues(new Uint8Array(count));
  it("look like FFOS-XXXX-XXXX and never use 0, O, 1, I or L", () => {
    for (let i = 0; i < 300; i++) {
      const code = generateGiftCode(bytes);
      expect(code).toMatch(GIFT_CODE_PATTERN);
      expect(code.slice(5)).not.toMatch(/[0O1IL]/);
    }
  });
  it("reads a typed code whatever its case, spacing or dashes", () => {
    expect(normalizeGiftCode(" ffos k7pm-q2xr ")).toBe("FFOS-K7PM-Q2XR");
    expect(normalizeGiftCode("FFOSK7PMQ2XR")).toBe("FFOS-K7PM-Q2XR");
    expect(normalizeGiftCode("FFOS-K0PM-Q2XR")).toBeNull();
    expect(normalizeGiftCode("hello")).toBeNull();
    expect(normalizeGiftCode(null)).toBeNull();
  });
  it("puts the code in the redeem link", () => {
    expect(giftRedeemLink("FFOS-K7PM-Q2XR")).toBe("https://www.familyfoodos.com/redeem?code=FFOS-K7PM-Q2XR");
  });
});

describe("gift delivery time", () => {
  const dec21 = new Date("2026-12-21T18:00:00Z");
  it("sends now when asked to", () => {
    expect(resolveDeliverAt("now", undefined, dec21)).toBe(dec21);
  });
  it("delivers Christmas morning at 8:00 AM Central", () => {
    expect(resolveDeliverAt("christmas", undefined, dec21).toISOString()).toBe("2026-12-25T14:00:00.000Z");
  });
  it("offers Christmas morning until it is December 25 in Chicago", () => {
    // 05:59 UTC on Dec 25 is still Dec 24 in Chicago; 06:00 UTC is midnight there.
    expect(isChristmasDeliveryAvailable(new Date("2026-12-25T05:59:00Z"))).toBe(true);
    expect(isChristmasDeliveryAvailable(new Date("2026-12-25T06:00:00Z"))).toBe(false);
    expect(() => resolveDeliverAt("christmas", undefined, new Date("2026-12-25T06:00:00Z"))).toThrow(GiftDeliveryError);
  });
  it("delivers a picked date at 8:00 AM Central, in winter and in summer", () => {
    expect(resolveDeliverAt("date", "2026-12-24", dec21).toISOString()).toBe("2026-12-24T14:00:00.000Z");
    expect(resolveDeliverAt("date", "2027-06-15", dec21).toISOString()).toBe("2027-06-15T13:00:00.000Z");
  });
  it("refuses today, a past date, a missing date and an impossible date", () => {
    for (const date of ["2026-12-21", "2026-12-01", undefined, "2027-02-30", "soon"]) {
      expect(() => resolveDeliverAt("date", date, dec21)).toThrow(GiftDeliveryError);
    }
  });
  it("tells the buyer when the card arrives", () => {
    expect(giftArrivalText(dec21, dec21)).toBe("within a few minutes");
    expect(giftArrivalText("2026-12-25T14:00:00Z", dec21)).toBe("on December 25, 2026 at 8:00 AM Central Time");
  });
});

describe("paid gift webhook", () => {
  const session = { metadata: { kind: "gift", giftId: "g1" }, payment_status: "paid", payment_intent: "pi_1", customer_details: { email: "buyer@example.com" } };
  const now = new Date("2026-12-21T18:00:00Z");

  function setup(deliverAt: string) {
    let row: GiftRow = { id: "g1", months: 6, buyer_name: "Mom and Dad", buyer_email: null, recipient_name: "Priya", recipient_email: "priya@example.com", message: null, deliver_at: deliverAt, status: "pending", code: null };
    const claimed = new Set<string>();
    const once = (key: string) => {
      if (claimed.has(key)) return { status: "duplicate" as const };
      claimed.add(key);
      return { status: "sent" as const };
    };
    const sendBuyer = vi.fn(async (gift: GiftRow) => once(giftBuyerEmailKey(gift.id)));
    const sendRecipient = vi.fn(async (gift: GiftRow) => once(giftRecipientEmailKey(gift.id)));
    const deps: GiftPaidDeps = {
      newCode: () => "FFOS-K7PM-Q2XR",
      markPaid: async (_id, fields) => {
        if (row.status !== "pending") return null;
        row = { ...row, ...fields, status: "paid" };
        return row;
      },
      load: async () => row,
      sendBuyer,
      sendRecipient,
      markDelivered: async () => { row = { ...row, status: "delivered" }; },
    };
    const sent = (key: string) => (claimed.has(key) ? 1 : 0);
    return { deps, get: () => row, sendBuyer, sendRecipient, sent };
  }

  it("marks the gift paid once, with one code and one of each email, however often Stripe delivers", async () => {
    const t = setup("2026-12-21T17:59:00Z");
    expect(await handleGiftPaid(t.deps, session, now)).toBe("paid");
    expect(await handleGiftPaid(t.deps, session, now)).toBe("already_paid");
    expect(await handleGiftPaid(t.deps, session, now)).toBe("already_paid");
    expect(t.get()).toMatchObject({ status: "delivered", code: "FFOS-K7PM-Q2XR", buyer_email: "buyer@example.com" });
    // Three deliveries asked for the buyer email three times; the once-only key let one through.
    expect(t.sendBuyer).toHaveBeenCalledTimes(3);
    expect(t.sent(giftBuyerEmailKey("g1"))).toBe(1);
    expect(t.sendRecipient).toHaveBeenCalledTimes(1);
    expect(t.sent(giftRecipientEmailKey("g1"))).toBe(1);
  });
  it("holds the recipient's card for a later delivery time", async () => {
    const t = setup("2026-12-25T14:00:00Z");
    await handleGiftPaid(t.deps, session, now);
    expect(t.get().status).toBe("paid");
    expect(t.sendBuyer).toHaveBeenCalledTimes(1);
    expect(t.sendRecipient).not.toHaveBeenCalled();
  });
  it("ignores unpaid sessions and subscription checkouts", async () => {
    const t = setup("2026-12-21T17:59:00Z");
    expect(await handleGiftPaid(t.deps, { ...session, payment_status: "unpaid" }, now)).toBe("ignored");
    expect(await handleGiftPaid(t.deps, { metadata: { userId: "u1" }, payment_status: "paid" }, now)).toBe("ignored");
    expect(t.get().status).toBe("pending");
  });
  it("tries a new code when one is already taken", async () => {
    const t = setup("2026-12-25T14:00:00Z");
    const codes = ["FFOS-AAAA-AAAA", "FFOS-BBBB-BBBB"];
    const markPaid = t.deps.markPaid;
    t.deps.newCode = () => codes.shift()!;
    t.deps.markPaid = async (id, fields) => (fields.code === "FFOS-AAAA-AAAA" ? "code_taken" : markPaid(id, fields));
    await handleGiftPaid(t.deps, session, now);
    expect(t.get().code).toBe("FFOS-BBBB-BBBB");
  });
  it("uses one email key per gift and kind", () => {
    expect([giftBuyerEmailKey("g1"), giftRecipientEmailKey("g1"), giftEndingEmailKey("g1")]).toEqual(["gift-buyer-g1", "gift-recipient-g1", "gift-ending-g1"]);
  });
});

describe("redeeming a gift", () => {
  it("claims straight away for a family with no plan", () => {
    expect(redeemDecision([])).toBe("claim");
    expect(redeemDecision(["canceled"])).toBe("claim");
  });
  it("cancels a free trial first, so its card is never charged", () => {
    expect(redeemDecision(["trialing"])).toBe("cancel_trial_then_claim");
  });
  it("refuses a family that already pays, and tells them to email", () => {
    expect(redeemDecision(["active"])).toBe("refuse_paid_plan");
    expect(redeemDecision(["canceled", "past_due"])).toBe("refuse_paid_plan");
    expect(GIFT_PAID_PLAN_MESSAGE).toBe("You already have a plan. Email hello@familyfoodos.com and we'll add your gift to it.");
  });
  it("sends a signed-in visitor with a waiting code back to the gift", () => {
    expect(pendingGiftRedirect({ signedIn: true, pendingCode: "FFOS-K7PM-Q2XR", pathname: "/onboarding" })).toBe("/redeem?code=FFOS-K7PM-Q2XR");
    expect(pendingGiftRedirect({ signedIn: true, pendingCode: "FFOS-K7PM-Q2XR", pathname: "/redeem" })).toBeNull();
    expect(pendingGiftRedirect({ signedIn: false, pendingCode: "FFOS-K7PM-Q2XR", pathname: "/signup" })).toBeNull();
    expect(pendingGiftRedirect({ signedIn: true, pendingCode: null, pathname: "/planner" })).toBeNull();
  });
});

describe("access during a gift", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  it("gives full access with no trial while the gift runs", () => {
    expect(getBillingAccess({ giftEndsAt: "2027-06-25T14:00:00Z", now })).toEqual({ allowed: true, showPastDueBanner: false, requiresTrial: false });
  });
  it("goes back to the normal rules without a gift or after it ends", () => {
    expect(getBillingAccess({ now })).toMatchObject({ allowed: false, requiresTrial: true });
    expect(getBillingAccess({ giftEndsAt: "2027-01-10T11:59:00Z", now })).toMatchObject({ allowed: false, requiresTrial: true });
    expect(getBillingAccess({ giftEndsAt: "2027-01-01T00:00:00Z", status: "active", now })).toMatchObject({ allowed: true });
  });
  it("says who the gift is from and that nothing will be charged", () => {
    expect(giftBillingLine("Mom and Dad", "June 25, 2027")).toBe("Gift from Mom and Dad · full access until June 25, 2027. No card on file — nothing will be charged.");
  });
});

describe("keeping a plan after the gift", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  it("starts the plan when the gift ends, if that is more than 48 hours away", () => {
    expect(giftDeferredTrialEnd("2027-06-25T14:00:00Z", now)).toBe(Date.parse("2027-06-25T14:00:00Z") / 1000);
    expect(giftDeferredTrialEnd("2027-01-12T12:00:01Z", now)).toBe(Math.floor(Date.parse("2027-01-12T12:00:01Z") / 1000));
  });
  it("does not defer when the gift ends within 48 hours, has ended, or there is none", () => {
    expect(giftDeferredTrialEnd("2027-01-12T12:00:00Z", now)).toBeNull();
    expect(giftDeferredTrialEnd("2027-01-01T00:00:00Z", now)).toBeNull();
    expect(giftDeferredTrialEnd(null, now)).toBeNull();
  });
});

describe("gift ending reminder", () => {
  const now = new Date("2027-06-19T12:00:00Z");
  it("goes out in the last 7 days to a family with no plan of their own", () => {
    expect(shouldSendGiftEndingReminder({ accessEndsAt: "2027-06-25T14:00:00Z", subscriptionStatuses: [] }, now)).toBe(true);
    expect(shouldSendGiftEndingReminder({ accessEndsAt: "2027-06-25T14:00:00Z", subscriptionStatuses: ["canceled"] }, now)).toBe(true);
  });
  it("is skipped earlier, for a family with a plan, and when another gift follows", () => {
    expect(shouldSendGiftEndingReminder({ accessEndsAt: "2027-06-27T14:00:00Z", subscriptionStatuses: [] }, now)).toBe(false);
    expect(shouldSendGiftEndingReminder({ accessEndsAt: "2027-06-25T14:00:00Z", subscriptionStatuses: ["trialing"] }, now)).toBe(false);
    expect(shouldSendGiftEndingReminder({ accessEndsAt: "2027-06-25T14:00:00Z", subscriptionStatuses: ["active"] }, now)).toBe(false);
    expect(shouldSendGiftEndingReminder({ accessEndsAt: "2027-06-25T14:00:00Z", laterGiftEndsAt: "2027-12-25T14:00:00Z", subscriptionStatuses: [] }, now)).toBe(false);
  });
});

describe("gift page form", () => {
  it("orders the recipient options and defaults to a friend with kids", () => {
    expect(Object.keys(GIFT_AUDIENCES)).toEqual(["friendKids", "coworker", "kids", "partner"]);
    expect(DEFAULT_GIFT_AUDIENCE).toBe("friendKids");
    expect(GIFT_AUDIENCES.friendKids).toMatchObject({ label: "A friend with kids", h: "Know a parent who's always asking what's for dinner?", from: "", closing: "Merry Christmas," });
    expect(GIFT_AUDIENCES.coworker).toMatchObject({ label: "A coworker", bandH: "Better than another mug.", from: "", closing: "Happy holidays," });
  });
  it("suggests a note and signature for the audience, and keeps what the buyer wrote", () => {
    expect(giftCardText("friendKids", { message: null, from: null })).toMatchObject({ message: "This has made our weeknights so much easier. Thought it might help yours too.", fromName: "", closing: "Merry Christmas," });
    expect(giftCardText("kids", { message: null, from: null })).toMatchObject({ fromName: "Mom and Dad", closing: "Merry Christmas," });
    expect(giftCardText("partner", { message: null, from: null })).toMatchObject({ fromName: "Alex", closing: "With love," });
    expect(giftCardText("partner", { message: "My own words", from: "Grandma" })).toMatchObject({ message: "My own words", fromName: "Grandma" });
    expect(giftCardText("friendKids", { message: "", from: null }).message).toBe("");
  });
  it("uses a display-only sender fallback until the buyer signs the card", () => {
    expect(giftTicketSender("friendKids", "")).toBe("From a friend");
    expect(giftTicketSender("friendKids", "Sam")).toBe("Sam");
    expect(giftTicketSender("coworker", "")).toBe("");
  });
  it("suggests three months for a coworker without overriding a buyer's package choice", () => {
    expect(giftPackageAfterAudience("coworker", "gift_6_months", false)).toBe("gift_3_months");
    expect(giftPackageAfterAudience("coworker", "gift_12_months", true)).toBe("gift_12_months");
    expect(giftPackageAfterAudience("friendKids", "gift_6_months", false)).toBe("gift_6_months");
  });
  it("needs a name, a real email and a signature before paying", () => {
    expect(isGiftFormComplete({ toName: "Priya", email: "priya@example.com", fromName: "Mom" })).toBe(true);
    expect(isGiftFormComplete({ toName: " ", email: "priya@example.com", fromName: "Mom" })).toBe(false);
    expect(isGiftFormComplete({ toName: "Priya", email: "priya@", fromName: "Mom" })).toBe(false);
    expect(isGiftFormComplete({ toName: "Priya", email: "priya@example.com", fromName: "" })).toBe(false);
  });
});
