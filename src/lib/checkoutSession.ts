import { supabase } from "@/integrations/supabase/client";
import { getStripeEnvironment } from "@/lib/stripe";

/** Asks the backend for a checkout session for one plan and returns its client secret. */
export async function requestCheckoutSecret(priceId: string, returnUrl: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("create-checkout-session", {
    body: { priceId, returnUrl, environment: getStripeEnvironment() },
  });
  if (error || !data?.clientSecret) {
    throw new Error(error?.message || data?.error || "Could not start checkout");
  }
  return data.clientSecret;
}

/** A checkout session stays usable for 24 hours; reuse one for half an hour at most. */
export const CHECKOUT_SECRET_TTL_MS = 30 * 60 * 1000;

/**
 * Starts checkout sessions ahead of the tap, one per plan, so the card form has its session
 * ready. Each plan keeps its own session: switching plans never shows another plan's form.
 * Requests run one after another so a brand-new family never gets two payment customers.
 */
export function createCheckoutSecretCache(
  fetchSecret: (priceId: string) => Promise<string>,
  options: { ttlMs?: number; now?: () => number } = {},
) {
  const ttlMs = options.ttlMs ?? CHECKOUT_SECRET_TTL_MS;
  const now = options.now ?? Date.now;
  const entries = new Map<string, { secret: Promise<string>; startedAt: number }>();
  let queue: Promise<unknown> = Promise.resolve();

  return {
    get(priceId: string): Promise<string> {
      const existing = entries.get(priceId);
      if (existing && now() - existing.startedAt < ttlMs) return existing.secret;
      const secret = queue.then(() => fetchSecret(priceId));
      queue = secret.catch(() => undefined);
      const entry = { secret, startedAt: now() };
      entries.set(priceId, entry);
      // A failed request is forgotten so "Try again" starts a new one.
      secret.catch(() => {
        if (entries.get(priceId) === entry) entries.delete(priceId);
      });
      return secret;
    },
    clear() {
      entries.clear();
    },
  };
}
