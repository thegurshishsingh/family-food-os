// Keeps checkout fast: reuse the saved Stripe customer and remember price lookups.
// Pure module (no Deno or npm imports) so the rules are unit-tested from src/test.

export type CheckoutCustomerSource = "saved" | "history" | "stripe";

/**
 * Picks the Stripe customer for a checkout without searching Stripe when we already know it:
 * the id saved for this user and environment, then the one on an earlier subscription,
 * and only then the slow Stripe lookup. Whatever was found is saved for next time.
 */
export async function resolveCheckoutCustomer(deps: {
  saved: string | null | undefined;
  history: string | null | undefined;
  findOrCreate: () => Promise<string>;
  save: (customerId: string) => Promise<void>;
}): Promise<{ customerId: string; source: CheckoutCustomerSource }> {
  if (deps.saved) return { customerId: deps.saved, source: "saved" };
  const source: CheckoutCustomerSource = deps.history ? "history" : "stripe";
  const customerId = deps.history || await deps.findOrCreate();
  try {
    await deps.save(customerId);
  } catch (error) {
    // Checkout still works without the saved id; the next one is just slower.
    console.error("Saving the checkout customer failed", error);
  }
  return { customerId, source };
}

/** Remembers each lookup for the life of the function instance. A failed lookup is not remembered. */
export function createLookupCache<T>(load: (key: string) => Promise<T>) {
  const entries = new Map<string, Promise<T>>();
  return {
    get(key: string): Promise<T> {
      let entry = entries.get(key);
      if (!entry) {
        entry = load(key);
        entries.set(key, entry);
        entry.catch(() => {
          if (entries.get(key) === entry) entries.delete(key);
        });
      }
      return entry;
    },
    forget(key: string) {
      entries.delete(key);
    },
  };
}

/** Stripe says a remembered customer or price no longer exists. */
export function isMissingStripeResource(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "resource_missing";
}

/**
 * Runs with remembered values first; if Stripe reports one of them missing,
 * runs once more with fresh lookups.
 */
export async function withFreshRetry<T>(attempt: (fresh: boolean) => Promise<T>): Promise<T> {
  try {
    return await attempt(false);
  } catch (error) {
    if (!isMissingStripeResource(error)) throw error;
    return await attempt(true);
  }
}
