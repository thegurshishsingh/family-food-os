import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useBilling } from "@/hooks/useBilling";
import { billingPriceById, cancellationNotice, formatBillingPrice } from "@/lib/billing";
import { ManageBillingButton } from "./ManageBillingButton";

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(value));
}

export function BillingSection() {
  const { loading, error, refresh, isStudyFamily, isAdmin, subscription, access } = useBilling();
  const price = billingPriceById(subscription?.price_id);
  const cancelNotice = cancellationNotice(subscription, formatDate);
  const status = isStudyFamily
    ? "Included with The Real Week Project"
    : isAdmin
      ? "Administrator access"
      : cancelNotice && subscription?.status === "trialing"
        ? cancelNotice
      : subscription?.status === "trialing"
        ? "Free trial"
        : subscription?.status === "active"
          ? "Active"
          : subscription?.status === "past_due"
            ? "Payment needs attention"
            : subscription?.status === "canceled"
              ? "Canceled"
              : "No active subscription";

  return (
    <Card id="billing">
      <CardHeader><CardTitle className="font-serif text-lg">Billing</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Loading billing…</p> : error ? (
          <div className="space-y-2" role="alert">
            <p className="text-sm text-destructive">We couldn't load your billing details.</p>
            <Button variant="outline" size="sm" onClick={() => void refresh()}>Try again</Button>
          </div>
        ) : (
          <>
            <div>
              <p className="text-sm font-medium text-foreground">{status}</p>
              {price && <p className="mt-1 text-sm text-muted-foreground">{formatBillingPrice(price)}</p>}
            </div>
            {subscription?.status === "trialing" && !cancelNotice && (
              <p className="text-sm text-muted-foreground">Trial ends: {formatDate(subscription.trial_end)}</p>
            )}
            {subscription?.status === "active" && !cancelNotice && (
              <p className="text-sm text-muted-foreground">Next charge date: {formatDate(subscription.current_period_end)}</p>
            )}
            {cancelNotice && subscription?.status !== "trialing" && (
              <p className="text-sm text-muted-foreground">{cancelNotice}</p>
            )}
            {access.showPastDueBanner && (
              <p className="text-sm text-destructive">Your latest payment failed. Fix it within seven days to keep planning.</p>
            )}
            {subscription?.stripe_customer_id && (
              <ManageBillingButton
                variant="outline"
                size="sm"
                label={subscription.status === "past_due" ? "Fix payment" : "Manage billing"}
              />
            )}
            {!subscription && !isStudyFamily && !isAdmin && (
              <p className="text-sm text-muted-foreground">Your first plan is free to view. Start a trial when you want another week or meal swaps.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
