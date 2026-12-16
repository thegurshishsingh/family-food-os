import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import { availableBillingPrices, formatBillingPrice } from "@/lib/billing";

interface TrialPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TrialPickerDialog({ open, onOpenChange }: TrialPickerDialogProps) {
  const prices = useMemo(() => availableBillingPrices(), [open]);
  const [selectedPriceId, setSelectedPriceId] = useState(prices[0]?.id ?? "");
  const [checkoutPriceId, setCheckoutPriceId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedPriceId(prices[0]?.id ?? "");
      setCheckoutPriceId(null);
    }
  }, [open, prices]);

  const selectedPrice = prices.find((price) => price.id === selectedPriceId) ?? prices[0];
  const checkoutPrice = prices.find((price) => price.id === checkoutPriceId);
  const returnUrl = `${window.location.origin}/planner?checkout=success&session_id={CHECKOUT_SESSION_ID}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 overflow-y-auto rounded-lg p-0">
        <div className="border-b border-border/60 px-5 py-5">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">Start your 14-day free trial</DialogTitle>
            <DialogDescription className="leading-relaxed">
              Keep your first plan, then make new weeks and swap meals with Family Food OS.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-4 px-5 py-5">
          {!checkoutPrice && selectedPrice && (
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
                    </button>
                  );
                })}
              </div>
              {selectedPrice.founding && <Badge variant="secondary">Founding family pricing</Badge>}
              <p className="text-sm leading-relaxed text-muted-foreground">
                14 days free, then {formatBillingPrice(selectedPrice)}. Cancel any time before then and you won&apos;t be charged.
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Your card is collected now, but nothing is charged for 14 days.
              </p>
              <Button className="w-full" onClick={() => setCheckoutPriceId(selectedPrice.id)}>
                Start free trial
              </Button>
            </>
          )}

          {checkoutPrice && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  14 days free, then {formatBillingPrice(checkoutPrice)}.
                </p>
                <Button variant="ghost" size="sm" onClick={() => setCheckoutPriceId(null)}>Back</Button>
              </div>
              <StripeEmbeddedCheckout priceId={checkoutPrice.id} returnUrl={returnUrl} />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
