import { beforeEach, describe, expect, it, vi } from "vitest";
import { track, trackGiftPurchaseOnce } from "@/lib/metaPixel";

describe("Meta Pixel tracking", () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.fbq;
  });

  it("does nothing without fbq and never throws", () => {
    expect(() => track("PageView")).not.toThrow();
    expect(track("PageView")).toBe(false);
    expect(() => trackGiftPurchaseOnce("gift-missing", { value: 25, currency: "USD", content_name: "6 months gift" })).not.toThrow();
  });

  it("fires Purchase once per gift ID", () => {
    const fbq = vi.fn();
    window.fbq = fbq;
    const params = { value: 25, currency: "USD" as const, content_name: "6 months gift" };

    expect(trackGiftPurchaseOnce("gift-123", params)).toBe(true);
    expect(trackGiftPurchaseOnce("gift-123", params)).toBe(false);
    trackGiftPurchaseOnce("gift-456", params);

    expect(fbq).toHaveBeenCalledTimes(2);
    expect(fbq).toHaveBeenNthCalledWith(1, "track", "Purchase", params);
  });
});
