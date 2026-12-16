import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { getBillingAccess } from "@/lib/billing";
import { refreshUntilSubscribed } from "@/lib/billingRefresh";

const mocks = vi.hoisted(() => ({ billing: {} as Record<string, unknown> }));
vi.mock("@/hooks/useBilling", async (original) => ({
  ...(await original<typeof import("@/hooks/useBilling")>()),
  useBilling: () => mocks.billing,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/stripe", () => ({ getStripeEnvironment: () => "sandbox" }));
vi.mock("@/components/billing/ManageBillingButton", () => ({
  ManageBillingButton: ({ label }: { label: string }) => <button>{label}</button>,
}));

import { BillingSection } from "@/components/billing/BillingSection";
import { useRefreshBillingAfterCheckout } from "@/hooks/useBilling";

const base = (overrides: Record<string, unknown>) => ({
  loading: false, error: null, refresh: vi.fn(), isStudyFamily: false, isAdmin: false,
  subscription: null, access: getBillingAccess({ isStudyFamily: false, isAdmin: false, status: undefined }),
  trialDaysLeft: 0, ...overrides,
});
afterEach(cleanup);

describe("Settings billing section", () => {
  it("shows an error with a retry, never 'No active subscription', when billing fails to load", () => {
    const refresh = vi.fn();
    mocks.billing = base({ error: new Error("permission denied for function has_role"), refresh });
    render(<BillingSection />);
    expect(screen.getByText("We couldn't load your billing details.")).toBeTruthy();
    expect(screen.queryByText("No active subscription")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("shows 'No active subscription' only when the load succeeded and found none", () => {
    mocks.billing = base({});
    render(<BillingSection />);
    expect(screen.getByText("No active subscription")).toBeTruthy();
  });

  it("shows the free trial, founding monthly price and trial end date for a trialing family", () => {
    const trialEnd = "2026-12-30T04:59:41+00:00";
    mocks.billing = base({
      subscription: {
        status: "trialing", price_id: "founding_family_monthly", trial_end: trialEnd,
        stripe_customer_id: "cus_test", cancel_at_period_end: false,
      },
      access: getBillingAccess({ isStudyFamily: false, isAdmin: false, status: "trialing" }),
    });
    render(<BillingSection />);
    expect(screen.getByText("Free trial")).toBeTruthy();
    expect(screen.getByText(/\$4\.99/)).toBeTruthy();
    const date = new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(trialEnd));
    expect(screen.getByText(`Trial ends: ${date}`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manage billing" })).toBeTruthy();
  });
});

describe("billing refresh after checkout", () => {
  it("keeps re-reading every 2 seconds until the subscription appears", async () => {
    const load = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue({ status: "trialing" });
    const sleep = vi.fn(async () => {});
    expect(await refreshUntilSubscribed(load, { sleep })).toBe(true);
    expect(load).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("stops after 20 seconds when no subscription appears, and survives failed reads", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(null);
    const sleep = vi.fn(async () => {});
    expect(await refreshUntilSubscribed(load, { sleep })).toBe(false);
    expect(sleep).toHaveBeenCalledTimes(10);
    expect(load).toHaveBeenCalledTimes(11);
  });

  it("refreshes billing when the planner opens with checkout=success, and not otherwise", async () => {
    const refresh = vi.fn()
      .mockResolvedValueOnce({ data: { subscription: null } })
      .mockResolvedValue({ data: { subscription: { status: "trialing" } } });
    renderHook(() => useRefreshBillingAfterCheckout(true, refresh, { intervalMs: 1 }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));

    const idle = vi.fn();
    renderHook(() => useRefreshBillingAfterCheckout(false, idle));
    expect(idle).not.toHaveBeenCalled();
    expect(readFileSync("src/pages/Planner.tsx", "utf8"))
      .toContain('useRefreshBillingAfterCheckout(searchParams.get("checkout") === "success", billing.refresh)');
  });

  it("the browser never calls has_role", () => {
    for (const file of ["src/hooks/useBilling.ts", "src/hooks/useIsAdmin.ts"]) {
      expect(readFileSync(file, "utf8")).not.toContain("has_role");
    }
  });
});
