import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import {
  createLookupCache,
  resolveCheckoutCustomer,
  withFreshRetry,
} from "../../supabase/functions/_shared/checkout-lookup";

const mocks = vi.hoisted(() => ({
  requestCheckoutSecret: vi.fn(),
  getStripe: vi.fn(() => Promise.resolve(null)),
  checkoutProps: [] as Array<{ priceId: string; getClientSecret?: () => Promise<string> }>,
  subscription: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/stripe", () => ({ getStripeEnvironment: () => "live", getStripe: mocks.getStripe }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user-1" }, loading: false }) }));
vi.mock("@/lib/currentUserAdmin", () => ({ fetchIsCurrentUserAdmin: async () => false }));
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order", "limit"]) chain[method] = () => chain;
    chain.maybeSingle = async () => ({
      data: table === "profiles" ? { is_study_family: false } : mocks.subscription,
      error: null,
    });
    return chain;
  };
  return { supabase: { from: query, rpc: async () => ({ data: [], error: null }) } };
});
vi.mock("@/lib/checkoutSession", async (original) => ({
  ...(await original<typeof import("@/lib/checkoutSession")>()),
  requestCheckoutSecret: mocks.requestCheckoutSecret,
}));
vi.mock("@/components/StripeEmbeddedCheckout", () => ({
  StripeEmbeddedCheckout: (props: { priceId: string; getClientSecret?: () => Promise<string> }) => {
    mocks.checkoutProps.push(props);
    return <div data-testid="card-form">{props.priceId}</div>;
  },
}));
vi.mock("@/components/billing/ManageBillingButton", () => ({ ManageBillingButton: () => <button>Manage billing</button> }));

import { createCheckoutSecretCache } from "@/lib/checkoutSession";
import { TrialPickerDialog } from "@/components/billing/TrialPickerDialog";
import { useBilling } from "@/hooks/useBilling";

afterEach(() => {
  cleanup();
  mocks.requestCheckoutSecret.mockReset();
  mocks.getStripe.mockClear();
  mocks.checkoutProps.length = 0;
  mocks.subscription = null;
});

describe("checkout session started ahead of the tap", () => {
  it("asks once per plan and reuses that session", async () => {
    const fetchSecret = vi.fn(async (priceId: string) => `secret-${priceId}`);
    const cache = createCheckoutSecretCache(fetchSecret);
    expect(await cache.get("monthly")).toBe("secret-monthly");
    expect(await cache.get("monthly")).toBe("secret-monthly");
    expect(fetchSecret).toHaveBeenCalledTimes(1);
  });

  it("switching plan gets a new session and never the earlier plan's", async () => {
    const fetchSecret = vi.fn(async (priceId: string) => `secret-${priceId}`);
    const cache = createCheckoutSecretCache(fetchSecret);
    const monthly = cache.get("monthly");
    const yearly = cache.get("yearly");
    expect(await yearly).toBe("secret-yearly");
    expect(await monthly).toBe("secret-monthly");
    expect(fetchSecret.mock.calls.map((call) => call[0])).toEqual(["monthly", "yearly"]);
  });

  it("runs requests one after another, so a new family never gets two payment customers", async () => {
    let release!: () => void;
    const first = new Promise<void>((resolve) => { release = resolve; });
    const fetchSecret = vi.fn(async (priceId: string) => {
      if (priceId === "monthly") await first;
      return priceId;
    });
    const cache = createCheckoutSecretCache(fetchSecret);
    void cache.get("monthly");
    const yearly = cache.get("yearly");
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchSecret).toHaveBeenCalledTimes(1);
    release();
    await yearly;
    expect(fetchSecret).toHaveBeenCalledTimes(2);
  });

  it("forgets a failed request so trying again asks again, and replaces a session older than 30 minutes", async () => {
    let time = 0;
    const fetchSecret = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce("first")
      .mockResolvedValueOnce("second");
    const cache = createCheckoutSecretCache(fetchSecret, { now: () => time });
    await expect(cache.get("monthly")).rejects.toThrow("offline");
    expect(await cache.get("monthly")).toBe("first");
    time = 29 * 60 * 1000;
    expect(await cache.get("monthly")).toBe("first");
    time = 31 * 60 * 1000;
    expect(await cache.get("monthly")).toBe("second");
  });
});

describe("trial picker", () => {
  const openPicker = () => render(<TrialPickerDialog open onOpenChange={() => {}} subscriptionStatus={null} />);

  it("starts the session for the preselected plan as soon as it opens, and the card form uses it", async () => {
    mocks.requestCheckoutSecret.mockImplementation(async (priceId: string) => `secret-${priceId}`);
    openPicker();
    await waitFor(() => expect(mocks.requestCheckoutSecret).toHaveBeenCalledTimes(1));
    const preselected = mocks.requestCheckoutSecret.mock.calls[0][0];
    expect(screen.queryByTestId("card-form")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Start free trial" }));
    expect(screen.getByTestId("card-form").textContent).toBe(preselected);
    expect(await mocks.checkoutProps.at(-1)!.getClientSecret!()).toBe(`secret-${preselected}`);
    expect(mocks.requestCheckoutSecret).toHaveBeenCalledTimes(1);
  });

  it("switching plan starts a session for that plan and the card form gets that one", async () => {
    mocks.requestCheckoutSecret.mockImplementation(async (priceId: string) => `secret-${priceId}`);
    openPicker();
    const [, other] = screen.getAllByRole("radio");
    fireEvent.click(other);
    await waitFor(() => expect(mocks.requestCheckoutSecret).toHaveBeenCalledTimes(2));
    const [first, second] = mocks.requestCheckoutSecret.mock.calls.map((call) => call[0]);
    expect(second).not.toBe(first);

    fireEvent.click(screen.getByRole("button", { name: "Start free trial" }));
    expect(screen.getByTestId("card-form").textContent).toBe(second);
    expect(await mocks.checkoutProps.at(-1)!.getClientSecret!()).toBe(`secret-${second}`);
  });

  it("starts nothing while closed or when the family already has a subscription", async () => {
    render(<TrialPickerDialog open={false} onOpenChange={() => {}} subscriptionStatus={null} />);
    render(<TrialPickerDialog open onOpenChange={() => {}} subscriptionStatus="trialing" />);
    await act(async () => { await Promise.resolve(); });
    expect(mocks.requestCheckoutSecret).not.toHaveBeenCalled();
  });
});

describe("Stripe's script is loaded before the tap", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {children}
    </QueryClientProvider>
  );

  it("loads it for a signed-in family without a subscription", async () => {
    const { result } = renderHook(() => useBilling(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.getStripe).toHaveBeenCalled());
  });

  it("does not load it for a family on a trial", async () => {
    mocks.subscription = { status: "trialing", trial_end: null, past_due_since: null };
    const { result } = renderHook(() => useBilling(), { wrapper });
    await waitFor(() => expect(result.current.subscription).not.toBeNull());
    expect(mocks.getStripe).not.toHaveBeenCalled();
  });

  it("the page opens connections to Stripe early", () => {
    const html = readFileSync("index.html", "utf8");
    for (const host of ["https://js.stripe.com", "https://api.stripe.com", "https://m.stripe.network"]) {
      expect(html).toContain(`<link rel="preconnect" href="${host}" />`);
    }
  });
});

describe("checkout function lookups", () => {
  it("uses the saved customer without searching Stripe", async () => {
    const findOrCreate = vi.fn(async () => "cus_search");
    const save = vi.fn(async () => {});
    const result = await resolveCheckoutCustomer({ saved: "cus_saved", history: "cus_old", findOrCreate, save });
    expect(result).toEqual({ customerId: "cus_saved", source: "saved" });
    expect(findOrCreate).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("uses the customer from an earlier subscription and saves it", async () => {
    const findOrCreate = vi.fn(async () => "cus_search");
    const save = vi.fn(async () => {});
    const result = await resolveCheckoutCustomer({ saved: null, history: "cus_old", findOrCreate, save });
    expect(result).toEqual({ customerId: "cus_old", source: "history" });
    expect(findOrCreate).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith("cus_old");
  });

  it("falls back to the Stripe lookup only when nothing is saved, then saves the result", async () => {
    const save = vi.fn(async () => {});
    const result = await resolveCheckoutCustomer({ saved: null, history: undefined, findOrCreate: async () => "cus_new", save });
    expect(result).toEqual({ customerId: "cus_new", source: "stripe" });
    expect(save).toHaveBeenCalledWith("cus_new");
  });

  it("still returns the customer when saving it fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await resolveCheckoutCustomer({
      saved: null, history: null, findOrCreate: async () => "cus_new", save: async () => { throw new Error("db down"); },
    });
    errorSpy.mockRestore();
    expect(result.customerId).toBe("cus_new");
  });

  it("looks a price up once per key and does not remember a failure", async () => {
    const load = vi.fn(async (key: string) => `price_${key}`);
    const cache = createLookupCache(load);
    expect(await cache.get("live:monthly")).toBe("price_live:monthly");
    expect(await cache.get("live:monthly")).toBe("price_live:monthly");
    await cache.get("live:yearly");
    expect(load).toHaveBeenCalledTimes(2);

    const flaky = vi.fn().mockRejectedValueOnce(new Error("Price not found")).mockResolvedValue("price_1");
    const second = createLookupCache(flaky);
    await expect(second.get("k")).rejects.toThrow("Price not found");
    expect(await second.get("k")).toBe("price_1");
  });

  it("retries once with fresh lookups when Stripe says a remembered customer or price is gone", async () => {
    const attempt = vi.fn(async (fresh: boolean) => {
      if (!fresh) throw Object.assign(new Error("No such customer"), { code: "resource_missing" });
      return "session";
    });
    expect(await withFreshRetry(attempt)).toBe("session");
    expect(attempt.mock.calls.map((call) => call[0])).toEqual([false, true]);
    await expect(withFreshRetry(async () => { throw new Error("card declined"); })).rejects.toThrow("card declined");
  });

  it("the checkout function keeps every existing check", () => {
    const source = readFileSync("supabase/functions/create-checkout-session/index.ts", "utf8");
    for (const check of [
      "authClient.auth.getUser(token)",
      "requestSchema.safeParse",
      "serverBillingEnvironment(parsed.data.environment)",
      "BILLING_PRICE_IDS.has(priceId)",
      "isFoundingPriceId(priceId) && !isFoundingPricingAvailable()",
      'error: "already_subscribed"',
      "billingEnvironmentErrorResponse(error, corsHeaders)",
      'payment_method_collection: "always"',
      "trial_period_days: offer.trialDays",
    ]) expect(source).toContain(check);
    // The price and customer lookups come after the checks.
    expect(source.indexOf("offer.blocked")).toBeLessThan(source.indexOf("priceCache.get(priceKey)"));
  });
});
