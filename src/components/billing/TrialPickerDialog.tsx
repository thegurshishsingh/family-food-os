import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import { availableBillingPrices, checkoutOffer, checkoutTermsLine, formatBillingPrice, giftDeferredTrialEnd } from "@/lib/billing";
import { ManageBillingButton } from "@/components/billing/ManageBillingButton";
import { createCheckoutSecretCache, requestCheckoutSecret } from "@/lib/checkoutSession";
import { track } from "@/lib/metaPixel";

interface TrialPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Status of the family's latest subscription, if they ever had one. */
  subscriptionStatus?: string | null;
  /** When the family's gift ends. More than 48 hours away, the plan starts (and first charges) then. */
  giftEndsAt?: string | null;
}

const longDate = (value: number) => new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(value));

export function TrialPickerDialog({ open, onOpenChange, subscriptionStatus, giftEndsAt }: TrialPickerDialogProps) {
  const giftTrialEnd = giftDeferredTrialEnd(giftEndsAt);
  const giftStartLine = giftTrialEnd ? `Your plan starts on ${longDate(giftTrialEnd * 1000)}, when your gift ends.` : null;
  const offer = checkoutOffer([subscriptionStatus]);
  const hasTrial = offer.trialDays > 0;
  const prices = useMemo(() => availableBillingPrices(), [open]);
  const [selectedPriceId, setSelectedPriceId] = useState(prices[0]?.id ?? "");
  const [checkoutPriceId, setCheckoutPriceId] = useState<string | null>(null);

  useEffect(() => {
    if (checkoutPriceId) track("InitiateCheckout");
  }, [checkoutPriceId]);

  useEffect(() => {
    if (open) {
      setSelectedPriceId(prices[0]?.id ?? "");
      setCheckoutPriceId(null);
    }
  }, [open, prices]);

  const selectedPrice = prices.find((price) => price.id === selectedPriceId) ?? prices[0];
  const checkoutPrice = prices.find((price) => price.id === checkoutPriceId);
  const returnUrl = `${window.location.origin}/planner?checkout=success&session_id={CHECKOUT_SESSION_ID}`;

  // The session for the highlighted plan is started as soon as the picker shows it,
  // so the card form does not wait for it after the tap.
  const secrets = useRef<ReturnType<typeof createCheckoutSecretCache>>();
  if (!secrets.current) {
    secrets.current = createCheckoutSecretCache((priceId) => requestCheckoutSecret(priceId, returnUrl));
  }
  const prefetchPriceId = open && !offer.blocked ? selectedPrice?.id : undefined;
  useEffect(() => {
    if (prefetchPriceId) secrets.current?.get(prefetchPriceId).catch(() => undefined);
  }, [prefetchPriceId]);
  const getCheckoutSecret = useCallback(
    () => secrets.current!.get(checkoutPriceId ?? ""),
    [checkoutPriceId],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 overflow-y-auto rounded-lg p-0">
        <div className="border-b border-border/60 px-5 py-5">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">{giftStartLine ? "Keep my plan after the gift" : hasTrial ? "Start your 14-day free trial" : "Restart your subscription"}</DialogTitle>
            <DialogDescription className="leading-relaxed">
              {giftStartLine ?? "Keep your first plan, then make new weeks and swap meals with Family Food OS."}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-4 px-5 py-5">
          {offer.blocked && (
            <>
              <p className="text-sm leading-relaxed text-muted-foreground">
                You already have a subscription. Use Manage billing to change your plan or update your card.
              </p>
              <ManageBillingButton className="w-full" />
            </>
          )}

          {!offer.blocked && !checkoutPrice && selectedPrice && (
            <>
              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Billing frequency">
                {prices.map((price) => {
                  const selected = price.id === selectedPrice.id;
                  return (
                    <button
                      key={price.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSelectedPriceId(price.id)}
                      className={`relative rounded-xl border p-4 text-left transition-colors ${selected ? "border-primary bg-primary/5" : "border-border bg-background"}`}
                    >
                      {selected && <Check className="absolute right-3 top-3 h-4 w-4 text-primary" />}
                      <span className="block font-medium capitalize text-foreground">{price.interval}ly</span>
                      <span className="mt-1 block text-lg font-semibold text-foreground">{formatBillingPrice(price)}</span>
                      <span className="block text-xs font-normal text-muted-foreground">+ tax</span>
                    </button>
                  );
                })}
              </div>
              {selectedPrice.founding && <Badge variant="secondary">Founding family pricing</Badge>}
              <p className="text-sm leading-relaxed text-muted-foreground">
                {giftStartLine
                  ? `${giftStartLine} You'll be charged ${formatBillingPrice(selectedPrice)} plus tax that day. Cancel any time before then and you won't be charged.`
                  : checkoutTermsLine(formatBillingPrice(selectedPrice), offer.trialDays)}
              </p>
              {giftStartLine ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Your card is collected now, but nothing is charged while your gift is running.
                </p>
              ) : hasTrial && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Your card is collected now, but nothing is charged for 14 days.
                </p>
              )}
              <Button className="w-full" onClick={() => setCheckoutPriceId(selectedPrice.id)}>
                {giftStartLine ? "Keep my plan" : hasTrial ? "Start free trial" : "Subscribe"}
              </Button>
            </>
          )}

          {!offer.blocked && checkoutPrice && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {giftStartLine
                    ? `${giftStartLine} Then ${formatBillingPrice(checkoutPrice)} plus tax.`
                    : hasTrial
                    ? `14 days free, then ${formatBillingPrice(checkoutPrice)} plus tax.`
                    : `${formatBillingPrice(checkoutPrice)} plus tax, charged today.`}
                </p>
                <Button variant="ghost" size="sm" onClick={() => setCheckoutPriceId(null)}>Back</Button>
              </div>
              <StripeEmbeddedCheckout
                key={checkoutPrice.id}
                priceId={checkoutPrice.id}
                returnUrl={returnUrl}
                getClientSecret={getCheckoutSecret}
              />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
