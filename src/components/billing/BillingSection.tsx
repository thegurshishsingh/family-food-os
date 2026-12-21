import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useBilling } from "@/hooks/useBilling";
import { useState } from "react";
import { billingPriceById, cancellationNotice, formatBillingPrice, giftBillingLine } from "@/lib/billing";
import { TrialPickerDialog } from "./TrialPickerDialog";
import { ManageBillingButton } from "./ManageBillingButton";

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(value));
}

export function BillingSection() {
  const { loading, error, refresh, isStudyFamily, isAdmin, subscription, access, gift } = useBilling();
  const [keepPlanOpen, setKeepPlanOpen] = useState(false);
  // A plan already waiting behind the gift needs no second offer.
  const hasPlan = ["trialing", "active", "past_due"].includes(subscription?.status ?? "");
  const price = billingPriceById(subscription?.price_id);
  const cancelNotice = cancellationNotice(subscription, formatDate);
  const status = gift && !hasPlan
    ? giftBillingLine(gift.fromName, formatDate(gift.endsAt))
    : isStudyFamily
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
            {gift && hasPlan && (
              <p className="text-sm text-muted-foreground">Gift from {gift.fromName} · full access until {formatDate(gift.endsAt)}.</p>
            )}
            {gift && !hasPlan && (
              <Button variant="outline" size="sm" onClick={() => setKeepPlanOpen(true)}>Keep my plan after the gift</Button>
            )}
            {subscription?.status === "trialing" && !cancelNotice && (
              <p className="text-sm text-muted-foreground">
                {gift ? `Your plan starts on ${formatDate(subscription.trial_end)}, when your gift ends.` : `Trial ends: ${formatDate(subscription.trial_end)}`}
              </p>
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
            {!subscription && !isStudyFamily && !isAdmin && !gift && (
              <p className="text-sm text-muted-foreground">Your first plan is free to view. Start a trial when you want another week or meal swaps.</p>
            )}
          </>
        )}
      </CardContent>
      <TrialPickerDialog open={keepPlanOpen} onOpenChange={setKeepPlanOpen} subscriptionStatus={subscription?.status} giftEndsAt={gift?.endsAt} />
    </Card>
  );
}
