import { describe, expect, it } from "vitest";
import {
  availableBillingPrices,
  getBillingAccess,
  isFoundingPricingAvailable,
} from "@/lib/billing";

const NOW = new Date("2026-12-16T12:00:00Z");

describe("billing access", () => {
  it("allows a study family without a subscription", () => {
    expect(getBillingAccess({ isStudyFamily: true, now: NOW }).allowed).toBe(true);
  });

  it("allows an admin without a subscription", () => {
    expect(getBillingAccess({ isAdmin: true, now: NOW }).allowed).toBe(true);
  });

  it("allows a trialing subscription", () => {
    expect(getBillingAccess({ status: "trialing", now: NOW }).allowed).toBe(true);
  });

  it("allows an active subscription", () => {
    expect(getBillingAccess({ status: "active", now: NOW }).allowed).toBe(true);
  });

  it("allows past_due access with the payment banner for seven days", () => {
    const access = getBillingAccess({
      status: "past_due",
      pastDueSince: "2026-12-10T12:00:00Z",
      now: NOW,
    });
    expect(access.allowed).toBe(true);
    expect(access.showPastDueBanner).toBe(true);
  });

  it("requires the paywall after the seven-day past_due grace period", () => {
    const access = getBillingAccess({
      status: "past_due",
      pastDueSince: "2026-12-09T11:59:59Z",
      now: NOW,
    });
    expect(access.allowed).toBe(false);
    expect(access.showPastDueBanner).toBe(false);
    expect(access.requiresTrial).toBe(true);
  });

  it("does not allow a canceled subscription", () => {
    expect(getBillingAccess({ status: "canceled", now: NOW }).allowed).toBe(false);
  });

  it("does not allow access without a subscription", () => {
    expect(getBillingAccess({ now: NOW }).allowed).toBe(false);
  });
});

describe("founding-family price cutoff", () => {
  it("offers founding prices through January 31 in America/Chicago", () => {
    const justBeforeMidnight = new Date("2027-02-01T05:59:59Z");
    expect(isFoundingPricingAvailable(justBeforeMidnight)).toBe(true);
    expect(availableBillingPrices(justBeforeMidnight).map((price) => price.id)).toEqual([
      "founding_family_monthly",
      "founding_family_yearly",
    ]);
  });

  it("offers only standard prices from February 1 in America/Chicago", () => {
    const midnight = new Date("2027-02-01T06:00:00Z");
    expect(isFoundingPricingAvailable(midnight)).toBe(false);
    expect(availableBillingPrices(midnight).map((price) => price.id)).toEqual([
      "family_food_os_monthly",
      "family_food_os_yearly",
    ]);
  });
});
