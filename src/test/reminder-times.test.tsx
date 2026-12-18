import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import {
  DEFAULT_SLOT_TIMES,
  localHMW,
  parseSlotTime,
  slotJustPassed,
} from "../../supabase/functions/_shared/push-rules";
import {
  DEFAULT_DINNER_REMINDER_TIME,
  DEFAULT_EVENING_CHECKIN_TIME,
  DINNER_REMINDER_RANGE,
  formatReminderTime,
  reminderTimeOptions,
} from "@/lib/reminderTimes";

const mocks = vi.hoisted(() => ({
  push: { status: "default", busy: false, subscribe: vi.fn(async () => true) } as Record<string, unknown>,
  toast: vi.fn(),
  savedTime: null as string | null,
  isAdmin: false,
}));
vi.mock("@/hooks/usePushNotifications", () => ({ usePushNotifications: () => mocks.push }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user-1" }, loading: false }) }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: mocks.isAdmin, loading: false }) }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "in", "gte", "lte"]) chain[method] = () => chain;
  chain.maybeSingle = async () => ({
    data: mocks.savedTime ? { dinner_reveal_time: mocks.savedTime, evening_checkin_time: "19:30:00" } : null,
    error: null,
  });
  return { supabase: { from: () => chain, functions: { invoke: vi.fn() } } };
});

import NotificationsNudge from "@/components/planner/NotificationsNudge";
import NotificationsCard from "@/components/NotificationsCard";

afterEach(() => {
  cleanup();
  localStorage.clear();
  mocks.toast.mockClear();
  mocks.savedTime = null;
  mocks.isAdmin = false;
  mocks.push = { status: "default", busy: false, subscribe: vi.fn(async () => true) };
});

/** Whether the scheduler, which runs every 15 minutes, sends this household's reminder on this run. */
const fires = (utc: string, timezone: string, saved: string | null) => {
  const slot = parseSlotTime(saved, DEFAULT_SLOT_TIMES.dinner_reveal);
  return slotJustPassed(localHMW(timezone, new Date(utc)), slot.hour, slot.minute, 15);
};

describe("dinner reminder time", () => {
  it("defaults to 3:30 PM, with the evening check-in at 7:30 PM", () => {
    expect(DEFAULT_SLOT_TIMES.dinner_reveal).toEqual({ hour: 15, minute: 30 });
    expect(DEFAULT_SLOT_TIMES.evening_checkin).toEqual({ hour: 19, minute: 30 });
    expect(DEFAULT_DINNER_REMINDER_TIME).toBe("15:30");
    expect(DEFAULT_EVENING_CHECKIN_TIME).toBe("19:30");
    expect(formatReminderTime("15:30:00")).toBe("3:30 PM");
    expect(formatReminderTime("11:00")).toBe("11:00 AM");
    expect(formatReminderTime("12:15")).toBe("12:15 PM");
    expect(formatReminderTime(null)).toBe("3:30 PM");
  });

  it("offers 15-minute steps from 11:00 AM to 7:00 PM", () => {
    const options = reminderTimeOptions(DINNER_REMINDER_RANGE);
    expect(options).toHaveLength(33);
    expect(options[0]).toEqual({ value: "11:00", label: "11:00 AM" });
    expect(options[1].value).toBe("11:15");
    expect(options.at(-1)).toEqual({ value: "19:00", label: "7:00 PM" });
    expect(options.every((option) => Number(option.value.slice(3)) % 15 === 0)).toBe(true);
  });

  it("keeps a time saved before the picker existed as an extra choice", () => {
    expect(reminderTimeOptions(DINNER_REMINDER_RANGE, "10:20:00").map((option) => option.value)).toContain("10:20");
  });

  it("goes out at 3:30 PM in each household's own time zone", () => {
    // Dec 18: Chicago is UTC-6, Los Angeles UTC-8, New York UTC-5.
    expect(fires("2026-12-18T21:30:00Z", "America/Chicago", null)).toBe(true);
    expect(fires("2026-12-18T21:15:00Z", "America/Chicago", null)).toBe(false);
    expect(fires("2026-12-18T21:45:00Z", "America/Chicago", null)).toBe(false);
    expect(fires("2026-12-18T19:00:00Z", "America/Chicago", null)).toBe(false); // the old 1 PM
    expect(fires("2026-12-18T23:30:00Z", "America/Los_Angeles", null)).toBe(true);
    expect(fires("2026-12-18T21:30:00Z", "America/Los_Angeles", null)).toBe(false);
    expect(fires("2026-12-18T20:30:00Z", "America/New_York", null)).toBe(true);
  });

  it("honors the time a household picked", () => {
    expect(fires("2026-12-18T23:45:00Z", "America/Chicago", "17:45:00")).toBe(true);
    expect(fires("2026-12-18T21:30:00Z", "America/Chicago", "17:45:00")).toBe(false);
    expect(fires("2026-12-18T17:00:00Z", "America/Chicago", "11:00")).toBe(true);
    expect(parseSlotTime("nonsense", { hour: 15, minute: 30 })).toEqual({ hour: 15, minute: 30 });
  });

  it("the scheduler reads each subscription's saved time and time zone", () => {
    const source = readFileSync("supabase/functions/dispatch-scheduled-pushes/index.ts", "utf8");
    expect(source).toContain("parseTime(s.dinner_reveal_time");
    expect(source).toContain("resolvePushTimezone(s.timezone)");
    expect(source).toContain("slotJustPassed(local, info.dinner.hour, info.dinner.minute, WINDOW_MIN)");
  });
});

describe("planner nudge", () => {
  it("offers a 3:30 PM dinner reminder by default and confirms that time", async () => {
    render(<NotificationsNudge />);
    expect(await screen.findByText("Want a 3:30 PM dinner reminder?")).toBeTruthy();
    expect(screen.queryByText(/1 PM/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enable notifications" }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    expect(mocks.toast.mock.calls[0][0].description).toBe("We'll remind you at 3:30 PM with tonight's dinner.");
  });

  it("uses the time the household already chose", async () => {
    mocks.savedTime = "17:15:00";
    render(<NotificationsNudge />);
    expect(await screen.findByText("Want a 5:15 PM dinner reminder?")).toBeTruthy();
  });
});

describe("Settings → Notifications", () => {
  const DEVELOPER_TOOLS = ["Send a test for", "Auto-recover stale subscription", "Force re-subscribe", "Diagnostic"];
  const subscribed = () => {
    mocks.push = {
      status: "subscribed", busy: false, subscribe: vi.fn(), unsubscribe: vi.fn(async () => true), refresh: vi.fn(),
      updatePreferences: vi.fn(async () => true), sendTest: vi.fn(async () => true),
    };
  };

  it("shows a family only the on/off switch, reminder time, evening check-in and one test button", async () => {
    subscribed();
    render(<NotificationsCard />);
    expect(screen.getByLabelText("Notifications")).toBeTruthy();
    expect(screen.getByLabelText("Dinner reminder time").textContent).toContain("3:30 PM");
    expect(screen.getByLabelText("Evening check-in")).toBeTruthy();
    for (const tool of DEVELOPER_TOOLS) expect(screen.queryByText(new RegExp(tool, "i"))).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull(); // no title/body editors

    fireEvent.click(screen.getByRole("button", { name: "Send me a test notification" }));
    expect(await screen.findByText("Sent. Check your device in a few seconds.")).toBeTruthy();
    expect(mocks.push.sendTest).toHaveBeenCalledTimes(1);
  });

  it("turning the evening check-in off saves that choice", () => {
    subscribed();
    render(<NotificationsCard />);
    fireEvent.click(screen.getByLabelText("Evening check-in"));
    expect(mocks.push.updatePreferences).toHaveBeenCalledWith({ enabled_evening_checkin: false });
  });

  it("keeps the full diagnostic panel for admins", () => {
    subscribed();
    mocks.isAdmin = true;
    render(<NotificationsCard />);
    expect(screen.getByText("Send a test for")).toBeTruthy();
    expect(screen.getByText("Auto-recover stale subscription")).toBeTruthy();
    expect(screen.getAllByText(/Force re-subscribe/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Send me a test notification" })).toBeNull();
  });
});
