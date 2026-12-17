import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LandingHeader from "@/components/landing/LandingHeader";
import { PRIMARY_CTA_LABEL } from "@/config/launch";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.getElementById("test-hero-cta")?.remove(); });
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
