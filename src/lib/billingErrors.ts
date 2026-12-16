export async function isBillingRequiredError(error: unknown): Promise<boolean> {
  try {
    const context = (error as { context?: { status?: number; clone?: () => Response; json?: () => Promise<unknown> } })?.context;
    if (!context || context.status !== 403) return false;
    const body = (await (context.clone ? context.clone().json() : context.json?.())) as { error?: string } | undefined;
    return body?.error === "billing_required";
  } catch {
    return false;
  }
}
