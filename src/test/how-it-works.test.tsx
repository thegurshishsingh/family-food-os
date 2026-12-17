import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("framer-motion", async (original) => ({
  ...(await original<typeof import("framer-motion")>()),
  useReducedMotion: () => motion.reduced,
}));

import HowItWorksDialog, { HOW_IT_WORKS_STEPS, HOW_IT_WORKS_STEP_MS } from "@/components/landing/HowItWorksDialog";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL } from "@/config/launch";

afterEach(() => { cleanup(); vi.useRealTimers(); motion.reduced = false; });
const open = () => {
  render(<MemoryRouter><HowItWorksDialog /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "See how it works" }));
  return screen.getByRole("dialog");
};

describe("See how it works", () => {
  it("walks through three steps with Next and ends on the primary sign-up action", () => {
    const dialog = open();
    expect(within(dialog).getByRole("heading", { name: "Plan for the week you have." })).toBeTruthy();
    expect(within(dialog).getByText("Wednesday · Cook")).toBeTruthy();
    expect(within(dialog).getByText("Pasta leftovers")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(dialog).getByRole("heading", { name: "Practice ran late? Order in." })).toBeTruthy();
    expect(within(dialog).getByText("Wednesday · Ordered in")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(dialog).getByRole("heading", { name: "Next week starts here." })).toBeTruthy();
    expect(within(dialog).getByText("Wednesday · Leftovers")).toBeTruthy();
    expect(within(dialog).getByText("Tuesday · Cook")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Next" })).toBeNull();
    const cta = within(dialog).getByRole("link", { name: PRIMARY_CTA_LABEL });
    expect(cta.getAttribute("href")).toBe(PRIMARY_CTA_HREF.split("#")[0] + (PRIMARY_CTA_HREF.includes("#") ? "#" + PRIMARY_CTA_HREF.split("#")[1] : ""));
    expect(HOW_IT_WORKS_STEPS).toHaveLength(3);
    expect(HOW_IT_WORKS_STEPS[1].body).toBe("Tap Ordered in at check-in and the pasta you didn't cook moves to your next cook night, Thursday, so the food you bought doesn't go to waste.");
    expect(HOW_IT_WORKS_STEPS[2].body).toBe("Check in with what really happened. Your Sunday recap shows what you cooked, what became leftovers and what you ordered, and next week's plan starts from what worked.");
    expect(JSON.stringify(HOW_IT_WORKS_STEPS)).not.toMatch(/hard|Make extra|Dinner is ready/);
  });

  it("advances by itself about every 6 seconds, and Pause stops it", () => {
    vi.useFakeTimers();
    const dialog = open();
    expect(HOW_IT_WORKS_STEP_MS).toBe(6000);
    act(() => { vi.advanceTimersByTime(6000); });
    expect(within(dialog).getByRole("heading", { name: "Practice ran late? Order in." })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Pause" }));
    act(() => { vi.advanceTimersByTime(20000); });
    expect(within(dialog).getByRole("heading", { name: "Practice ran late? Order in." })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Play" }));
    act(() => { vi.advanceTimersByTime(6000); });
    expect(within(dialog).getByRole("heading", { name: "Next week starts here." })).toBeTruthy();
  });

  it("does not advance by itself when reduced motion is on", () => {
    motion.reduced = true;
    vi.useFakeTimers();
    const dialog = open();
    act(() => { vi.advanceTimersByTime(30000); });
    expect(within(dialog).getByRole("heading", { name: "Plan for the week you have." })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Pause" })).toBeNull();
  });
});


describe("shared controlled walkthrough", () => {
  it("opens from either outside trigger and resets when reopened", () => {
    const Harness = () => {
      const [isOpen, setOpen] = useState(false);
      return <><button onClick={() => setOpen(true)}>Sample plan</button><button onClick={() => setOpen(true)}>Walkthrough link</button><HowItWorksDialog open={isOpen} onOpenChange={setOpen} trigger={null} /></>;
    };
    render(<MemoryRouter><Harness /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sample plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Practice ran late? Order in." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Close$/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Walkthrough link" }));
    expect(screen.getByRole("heading", { name: "Plan for the week you have." })).toBeInTheDocument();
  });
});
