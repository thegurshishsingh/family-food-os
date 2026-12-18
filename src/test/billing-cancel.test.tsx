import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { cancellationNotice, getBillingAccess } from "@/lib/billing";
import {
  isSetToCancel,
  shouldSendTrialReminder,
  subscriptionRowFromStripe,
} from "../../supabase/functions/_shared/billing-rules";

const mocks = vi.hoisted(() => ({ billing: {} as Record<string, unknown> }));
vi.mock("@/hooks/useBilling", () => ({ useBilling: () => mocks.billing }));
vi.mock("@/components/billing/ManageBillingButton", () => ({
  ManageBillingButton: ({ label }: { label: string }) => <button>{label}</button>,
}));
import { BillingSection } from "@/components/billing/BillingSection";

afterEach(cleanup);

const TRIAL_END = 1798606781; // 2026-12-30T04:59:41Z
const stripeSub = (overrides: Record<string, unknown> = {}) => ({
  id: "sub_test",
  status: "trialing",
  customer: "cus_test",
  metadata: { userId: "user-1" },
  trial_end: TRIAL_END,
  cancel_at: null,
  cancel_at_period_end: false,
  items: { data: [{ current_period_start: 1797397181, current_period_end: TRIAL_END, price: { lookup_key: "founding_family_monthly", product: "prod_test" } }] },
  ...overrides,
});
const now = new Date("2026-12-16T05:17:26Z");
const fmt = (value: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(value));

function renderBilling(subscription: Record<string, unknown>) {
  mocks.billing = {
    loading: false, error: null, refresh: vi.fn(), isStudyFamily: false, isAdmin: false, trialDaysLeft: 14,
    subscription: { stripe_customer_id: "cus_test", price_id: "founding_family_monthly", ...subscription },
    access: getBillingAccess({ status: subscription.status as string }),
  };
  render(<BillingSection />);
}

describe("cancelling a subscription", () => {
  it("portal cancel that sets only cancel_at is stored and counts as set to cancel", () => {
    const sub = stripeSub({ cancel_at: TRIAL_END });
    const row = subscriptionRowFromStripe(sub, "sandbox", null, now)!;
    expect(row.status).toBe("trialing");
    expect(row.cancel_at).toBe("2026-12-30T04:59:41.000Z");
    expect(row.cancel_at_period_end).toBe(false);
    expect(isSetToCancel(row)).toBe(true);
    expect(isSetToCancel(sub)).toBe(true);
  });

  it("cancel that sets only cancel_at_period_end counts as set to cancel", () => {
    const row = subscriptionRowFromStripe(stripeSub({ cancel_at_period_end: true }), "sandbox", null, now)!;
    expect(row.cancel_at).toBeNull();
    expect(row.cancel_at_period_end).toBe(true);
    expect(isSetToCancel(row)).toBe(true);
  });

  it("resume clears both and the subscription is a normal trial again", () => {
    const row = subscriptionRowFromStripe(stripeSub(), "sandbox", null, now)!;
    expect(row.cancel_at).toBeNull();
    expect(row.cancel_at_period_end).toBe(false);
    expect(isSetToCancel(row)).toBe(false);
    expect(cancellationNotice(row, fmt)).toBeNull();
  });

  it("sends no 'card will be charged' reminder when cancelling, and still sends it otherwise", () => {
    expect(shouldSendTrialReminder(stripeSub({ cancel_at: TRIAL_END }))).toBe(false);
    expect(shouldSendTrialReminder(stripeSub({ cancel_at_period_end: true }))).toBe(false);
    expect(shouldSendTrialReminder(stripeSub())).toBe(true);
    const webhook = readFileSync("supabase/functions/payments-webhook/index.ts", "utf8");
    expect(webhook).toMatch(/!shouldSendTrialReminder\(subscription\)[\s\S]*?"billing-trial-reminder"/);
  });

  it("trial emails include tax with the price after the trial", () => {
    const templates = readFileSync("supabase/functions/_shared/transactional-email-templates/billing.tsx", "utf8");
    expect(templates).toContain("subscription costs <strong>{priceAfterTrial} plus tax</strong>");
    expect(templates).toContain("card will be charged <strong>{priceAfterTrial} plus tax</strong>");
  });

  it("when Stripe ends the subscription, status is canceled and access stops", () => {
    const row = subscriptionRowFromStripe(stripeSub({ status: "canceled", cancel_at: TRIAL_END }), "sandbox", null, now)!;
    expect(row.status).toBe("canceled");
    expect(getBillingAccess({ status: row.status }).allowed).toBe(false);
    expect(getBillingAccess({ status: row.status }).requiresTrial).toBe(true);
    expect(cancellationNotice(row, fmt)).toBeNull();
  });

  it("Billing says the trial ends and nothing is charged, and keeps Manage billing", () => {
    const end = "2026-12-30T04:59:41+00:00";
    renderBilling({ status: "trialing", trial_end: end, cancel_at: end, cancel_at_period_end: false });
    expect(screen.getByText(`Free trial · ends ${fmt(end)}. You won't be charged.`)).toBeTruthy();
    expect(screen.queryByText(/Trial ends:/)).toBeNull();
    expect(screen.getByRole("button", { name: "Manage billing" })).toBeTruthy();
  });

  it("Billing says when a paid plan ends instead of a next charge date", () => {
    const end = "2027-02-15T12:00:00+00:00";
    renderBilling({ status: "active", current_period_end: end, cancel_at: null, cancel_at_period_end: true });
    expect(screen.getByText("Active")).toBeTruthy();
    expect(screen.getByText(`Your plan ends on ${fmt(end)}.`)).toBeTruthy();
    expect(screen.queryByText(/Next charge date/)).toBeNull();
    expect(screen.getByRole("button", { name: "Manage billing" })).toBeTruthy();
  });
});
