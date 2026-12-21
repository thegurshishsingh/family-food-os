import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import HolidayGiftBar from "@/components/landing/HolidayGiftBar";
import { HOLIDAY_GIFT_CUTOFF, isHolidayGiftVisible } from "@/lib/holidayGift";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
  document.documentElement.style.removeProperty("--holiday-gift-bar-height");
});

describe("Christmas gift visibility", () => {
  it("uses the Chicago end-of-Christmas cutoff", () => {
    expect(isHolidayGiftVisible(new Date("2026-12-26T05:59:59.999Z"))).toBe(true);
    expect(isHolidayGiftVisible(HOLIDAY_GIFT_CUTOFF)).toBe(false);
    expect(isHolidayGiftVisible(new Date("2026-12-26T06:00:00.001Z"))).toBe(false);
  });

  it("shows the bar before the cutoff and hides it automatically at the cutoff", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(HOLIDAY_GIFT_CUTOFF.getTime() - 1_000));
    render(<MemoryRouter><HolidayGiftBar /></MemoryRouter>);
    expect(screen.getByRole("complementary", { name: "Christmas gift" })).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.queryByRole("complementary", { name: "Christmas gift" })).not.toBeInTheDocument();
  });
});
