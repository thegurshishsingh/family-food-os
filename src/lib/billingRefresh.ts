export const CHECKOUT_REFRESH_INTERVAL_MS = 2000;
export const CHECKOUT_REFRESH_TIMEOUT_MS = 20000;

/**
 * After checkout returns, the subscription is written by the payment webhook, which can land a
 * moment after the redirect. Re-reads billing every interval until a subscription appears or
 * the time runs out. Returns true when one was found.
 */
export async function refreshUntilSubscribed(
  loadSubscription: () => Promise<unknown>,
  options: {
    intervalMs?: number;
    timeoutMs?: number;
    sleep?: (ms: number) => Promise<void>;
    isCancelled?: () => boolean;
  } = {},
): Promise<boolean> {
  const intervalMs = options.intervalMs ?? CHECKOUT_REFRESH_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? CHECKOUT_REFRESH_TIMEOUT_MS;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  for (let waited = 0; ; waited += intervalMs) {
    if (options.isCancelled?.()) return false;
    let subscription: unknown = null;
    try {
      subscription = await loadSubscription();
    } catch {
      subscription = null; // a failed read is retried on the next tick
    }
    if (subscription) return true;
    if (waited + intervalMs > timeoutMs) return false;
    await sleep(intervalMs);
  }
}
