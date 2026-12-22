import { canTrack } from "@/lib/consent";

type MetaParams = Record<string, string | number | boolean>;
type Fbq = (...args: unknown[]) => void;

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

const META_PIXEL_SOURCE = `!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '1167738135847658', {}, {agent:'lovable'});
fbq('track', 'PageView');`;

let loading: Promise<void> | null = null;

/** Loads the Pixel only where advertising measurement is permitted. */
export function loadMetaPixel(): Promise<void> {
  if (typeof window === "undefined" || window.fbq) return Promise.resolve();
  if (!loading) {
    loading = canTrack("advertising")
      .then((allowed) => {
        if (!allowed || window.fbq) return;
        const script = document.createElement("script");
        script.textContent = META_PIXEL_SOURCE;
        document.head.appendChild(script);
      })
      .catch(() => undefined)
      .finally(() => { loading = null; });
  }
  return loading;
}

/** Sends a standard event when Meta is available; analytics never breaks the app. */
export function track(event: string, params?: MetaParams): boolean {
  try {
    if (typeof window === "undefined" || typeof window.fbq !== "function") return false;
    window.fbq("track", event, params);
    return true;
  } catch {
    return false;
  }
}

const sent = new Set<string>();

/** Uses a local guard for browser events that must not repeat on refresh. */
export function trackOnce(key: string, event: string, params?: MetaParams): boolean {
  const storageKey = `ffos_meta_${key}`;
  if (sent.has(storageKey)) return false;
  try {
    if (localStorage.getItem(storageKey)) return false;
  } catch {
    // The in-memory guard still prevents repeats in this tab.
  }
  if (!track(event, params)) return false;
  sent.add(storageKey);
  try { localStorage.setItem(storageKey, "1"); } catch { /* storage unavailable */ }
  return true;
}

export function trackGiftPurchaseOnce(giftId: string, params: { value: number; currency: "USD"; content_name: string }): boolean {
  return trackOnce(`gift_purchase_${giftId}`, "Purchase", params);
}
