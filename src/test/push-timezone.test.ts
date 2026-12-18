import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { getBrowserTimezone } from "@/lib/push";
import { usePushTimezoneSync } from "@/hooks/usePushTimezoneSync";
import { DEFAULT_SLOT_TIMES, isWithinAllowedHours, localHMW, resolvePushTimezone } from "../../supabase/functions/_shared/push-rules";

const mocks = vi.hoisted(() => ({
  user: { id: "unit-test-owner" } as { id: string } | null,
  from: vi.fn(), update: vi.fn(), eq: vi.fn(), neq: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("push timezone clock", () => {
  it("reads the device's real IANA timezone", () => {
    vi.spyOn(Intl, "DateTimeFormat").mockReturnValue({
      resolvedOptions: () => ({ timeZone: "Asia/Kolkata" }),
    } as Intl.DateTimeFormat);
    expect(getBrowserTimezone()).toBe("Asia/Kolkata");
  });

  it("computes 3:30 pm and 7:30 pm in a non-US device zone", () => {
    expect(DEFAULT_SLOT_TIMES.dinner_reveal).toEqual({ hour: 15, minute: 30 });
    expect(DEFAULT_SLOT_TIMES.evening_checkin).toEqual({ hour: 19, minute: 30 });
    expect(localHMW("Asia/Kolkata", new Date("2026-12-03T10:00:00Z"))).toMatchObject({ hour: 15, minute: 30, dateKey: "2026-12-03" });
    expect(localHMW("Asia/Kolkata", new Date("2026-12-03T14:00:00Z"))).toMatchObject({ hour: 19, minute: 30 });
  });

  it("uses US Central quiet hours for legacy UTC in winter and summer", () => {
    expect(resolvePushTimezone("UTC")).toBe("America/Chicago");
    for (const [before, start, end, after] of [
      ["2026-12-03T14:59:00Z", "2026-12-03T15:00:00Z", "2026-12-04T03:00:00Z", "2026-12-04T03:01:00Z"],
      ["2026-07-03T13:59:00Z", "2026-07-03T14:00:00Z", "2026-07-04T02:00:00Z", "2026-07-04T02:01:00Z"],
    ]) {
      expect(isWithinAllowedHours(localHMW("UTC", new Date(before)))).toBe(false);
      expect(isWithinAllowedHours(localHMW("UTC", new Date(start)))).toBe(true);
      expect(isWithinAllowedHours(localHMW("UTC", new Date(end)))).toBe(true);
      expect(isWithinAllowedHours(localHMW("UTC", new Date(after)))).toBe(false);
    }
  });

  it("computes fallback reminder slots in Central time across daylight saving", () => {
    expect(localHMW("UTC", new Date("2026-12-03T22:30:00Z"))).toMatchObject({ hour: 16, minute: 30 });
    expect(localHMW("UTC", new Date("2026-12-04T02:00:00Z"))).toMatchObject({ hour: 20, minute: 0, dateKey: "2026-12-03" });
    expect(localHMW("UTC", new Date("2026-07-03T21:30:00Z"))).toMatchObject({ hour: 16, minute: 30 });
    expect(localHMW("UTC", new Date("2026-07-04T01:00:00Z"))).toMatchObject({ hour: 20, minute: 0 });
  });

  it("safely handles missing or invalid zones", () => {
    expect(resolvePushTimezone(null)).toBe("America/Chicago");
    expect(resolvePushTimezone("invalid/zone")).toBe("America/Chicago");
    expect(resolvePushTimezone("America/New_York")).toBe("America/New_York");
  });
});

describe("app-open timezone refresh (mocked session only)", () => {
  const chain = { update: mocks.update, eq: mocks.eq, neq: mocks.neq };
  let getSubscription: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "unit-test-owner" };
    mocks.from.mockReturnValue(chain);
    mocks.update.mockReturnValue(chain);
    mocks.eq.mockReturnValue(chain);
    mocks.neq.mockResolvedValue({ error: null });
    getSubscription = vi.fn().mockResolvedValue({ endpoint: "https://push.example.test/device" });
    vi.stubGlobal("navigator", { serviceWorker: {
      getRegistration: vi.fn().mockResolvedValue({ pushManager: { getSubscription } }),
    } });
  });

  it("updates UTC or stale zones on app open only for this user's device and only when changed", async () => {
    renderHook(() => usePushTimezoneSync());
    await waitFor(() => expect(mocks.neq).toHaveBeenCalled());
    expect(mocks.from).toHaveBeenCalledWith("push_subscriptions");
    expect(mocks.update).toHaveBeenCalledWith({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    expect(mocks.eq).toHaveBeenCalledWith("user_id", "unit-test-owner");
    expect(mocks.eq).toHaveBeenCalledWith("endpoint", "https://push.example.test/device");
    expect(mocks.neq).toHaveBeenCalledWith("timezone", getBrowserTimezone());
  });

  it("refreshes again when the app returns to the foreground after travel", async () => {
    const zone = vi.spyOn(Intl, "DateTimeFormat").mockReturnValue({
      resolvedOptions: () => ({ timeZone: "America/Chicago" }),
    } as Intl.DateTimeFormat);
    renderHook(() => usePushTimezoneSync());
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ timezone: "America/Chicago" }));
    zone.mockReturnValue({ resolvedOptions: () => ({ timeZone: "Europe/London" }) } as Intl.DateTimeFormat);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ timezone: "Europe/London" }));
  });

  it("does not write or create a subscription when there is no existing one", async () => {
    getSubscription.mockResolvedValue(null);
    renderHook(() => usePushTimezoneSync());
    await waitFor(() => expect(getSubscription).toHaveBeenCalled());
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("does not access subscriptions without an authenticated user", () => {
    mocks.user = null;
    renderHook(() => usePushTimezoneSync());
    expect(navigator.serviceWorker.getRegistration).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
});