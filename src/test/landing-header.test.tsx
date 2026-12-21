import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, act, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import LandingHeader from "@/components/landing/LandingHeader";
import { PRIMARY_CTA_LABEL } from "@/config/launch";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.getElementById("test-hero-cta")?.remove(); document.body.style.overflow = ""; });

const CurrentPath = () => <span data-testid="current-path">{useLocation().pathname}</span>;
describe("header primary action", () => {
  it("keeps the hidden action out of keyboard navigation and shows it after the hero leaves view", () => {
    let notify: IntersectionObserverCallback;
    const disconnect = vi.fn();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { notify = callback; }
      observe() {}
      disconnect = disconnect;
    });
    const target = document.createElement("a"); target.id = "test-hero-cta"; document.body.append(target);
    render(<MemoryRouter><LandingHeader heroCtaId="test-hero-cta" /></MemoryRouter>);
    const cta = screen.getByTitle(PRIMARY_CTA_LABEL);
    expect(cta).toHaveAttribute("tabindex", "-1");
    expect(cta.parentElement).toHaveAttribute("aria-hidden", "true");
    act(() => notify([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(cta).not.toHaveAttribute("tabindex", "-1");
    expect(cta.parentElement).toHaveAttribute("aria-hidden", "false");
    act(() => notify([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(cta).toHaveAttribute("tabindex", "-1");
  });
  it("shows the primary action on pages without a hero", () => {
    render(<MemoryRouter><LandingHeader /></MemoryRouter>);
    expect(screen.getByTitle(PRIMARY_CTA_LABEL)).not.toHaveAttribute("tabindex", "-1");
  });
});

describe("phone navigation", () => {
  it("opens, focuses the sheet, routes a link and closes", () => {
    render(<MemoryRouter initialEntries={["/"]}><LandingHeader /><CurrentPath /></MemoryRouter>);
    const button = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(button);

    const sheet = screen.getByTestId("mobile-navigation");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(within(sheet).getByRole("link", { name: "Gift" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(within(sheet).getByRole("link", { name: "Gift" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/gift");
    expect(screen.queryByTestId("mobile-navigation")).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("closes on Escape and outside tap", () => {
    render(<MemoryRouter><LandingHeader /></MemoryRouter>);
    const button = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("mobile-navigation")).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId("mobile-navigation")).not.toBeInTheDocument();
  });
});
