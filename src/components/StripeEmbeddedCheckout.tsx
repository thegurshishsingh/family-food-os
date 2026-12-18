import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getStripe } from "@/lib/stripe";
import { requestCheckoutSecret } from "@/lib/checkoutSession";

interface StripeEmbeddedCheckoutProps {
  priceId: string;
  returnUrl: string;
  /** A session started ahead of time for this plan. Without it, one is requested on mount. */
  getClientSecret?: () => Promise<string>;
}

/** Placeholder with the card form's shape, shown in place until Stripe's form has loaded. */
function CardFormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading the card form"
      className="pointer-events-none absolute inset-x-0 top-0 space-y-4"
    >
      <Skeleton className="h-5 w-2/5" />
      <Skeleton className="h-8 w-3/5" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
      <Skeleton className="h-12 w-full" />
    </div>
  );
}

export function StripeEmbeddedCheckout({ priceId, returnUrl, getClientSecret }: StripeEmbeddedCheckoutProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [formLoaded, setFormLoaded] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  const fetchClientSecret = useCallback(async (): Promise<string> => {
    try {
      return await (getClientSecret ? getClientSecret() : requestCheckoutSecret(priceId, returnUrl));
    } catch (error) {
      setFailed(true);
      throw error;
    }
    // `attempt` is listed so "Try again" asks for the session again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceId, returnUrl, getClientSecret, attempt]);

  const options = useMemo(() => ({ fetchClientSecret }), [fetchClientSecret]);

  // Stripe's form arrives as an iframe; the placeholder stays until that frame has loaded.
  useEffect(() => {
    const node = container.current;
    if (!node || failed) return;
    setFormLoaded(false);
    let frame: HTMLIFrameElement | null = null;
    const onLoad = () => setFormLoaded(true);
    const watch = () => {
      const found = node.querySelector("iframe");
      if (!found || found === frame) return;
      frame?.removeEventListener("load", onLoad);
      frame = found;
      frame.addEventListener("load", onLoad);
    };
    const observer = new MutationObserver(watch);
    observer.observe(node, { childList: true, subtree: true });
    watch();
    return () => {
      observer.disconnect();
      frame?.removeEventListener("load", onLoad);
    };
  }, [attempt, failed]);

  if (failed) {
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-border p-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          We couldn't load the card form. Check your connection and try again.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setFailed(false);
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div id="checkout" ref={container} className="relative min-h-[320px]">
      {!formLoaded && <CardFormSkeleton />}
      <div className="relative">
        <EmbeddedCheckoutProvider key={attempt} stripe={getStripe()} options={options}>
          <EmbeddedCheckout />
        </EmbeddedCheckoutProvider>
      </div>
    </div>
  );
}
