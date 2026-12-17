import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Logo from "@/components/Logo";
import { resolveHeaderLabels } from "./headerI18n";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL, PRIMARY_CTA_SHORT_LABEL } from "@/config/launch";

/**
 * Floating cream pill header.
 *
 * - Phones: 12px from the top and sides. Wide screens: centered, about 720px, 22px from the top.
 * - Pages should keep at least pt-24 (96px) so content clears the pill.
 * - `heroCtaId`: when a page has its own main button (the homepage hero), the header button
 *   stays hidden while that button is on screen and slides in once it scrolls away, so the
 *   first screen has one primary button. Without it the header button always shows.
 * - Labels come from launch.ts, so the button follows the launch state.
 */
interface LandingHeaderProps {
  locale?: string;
  heroCtaId?: string;
}

const NAV_LINKS = [
  { label: "How it works", href: "/#how-it-works" },
  { label: "Guides", to: "/guides" },
  { label: "FAQ", href: "/#faq" },
];

const LINK_CLASSES =
  "inline-flex h-11 items-center whitespace-nowrap rounded-full px-1 text-[15px] font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const LandingHeader = ({ locale, heroCtaId }: LandingHeaderProps) => {
  const labels = resolveHeaderLabels(locale);
  const [showCta, setShowCta] = useState(!heroCtaId);

  useEffect(() => {
    if (!heroCtaId) { setShowCta(true); return; }
    const target = document.getElementById(heroCtaId);
    if (!target || typeof IntersectionObserver === "undefined") { setShowCta(true); return; }
    // The top margin treats a button that has slid under the header as off screen.
    const observer = new IntersectionObserver(([entry]) => setShowCta(!entry.isIntersecting), {
      rootMargin: "-84px 0px 0px 0px",
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [heroCtaId]);

  // With the button showing, narrow phones keep only the logo tile so nothing truncates.
  // A long short-label (the study label) needs the room up to 640px.
  const collapseWordmark = PRIMARY_CTA_SHORT_LABEL.length > 12 ? "max-sm:hidden" : "max-[429px]:hidden";

  return (
    <nav
      aria-label="Main"
      data-cta-visible={showCta}
      className="fixed inset-x-3 top-[calc(12px+env(safe-area-inset-top))] z-50 mx-auto rounded-full border border-border/50 bg-hero-cream shadow-[0_12px_32px_-14px_hsl(var(--foreground)/0.45)] md:inset-x-0 md:top-[calc(22px+env(safe-area-inset-top))] md:w-fit md:min-w-[720px] md:max-w-[calc(100%-24px)]"
    >
      <div
        className={`flex h-[58px] items-center gap-2 pl-2.5 transition-[padding] duration-300 motion-reduce:transition-none md:h-[62px] md:pl-3 ${
          showCta ? "pr-2.5 md:pr-3" : "pr-4 md:pr-6"
        }`}
      >
        <Link
          to="/"
          aria-label="Family Food OS — Home"
          className="flex shrink-0 items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Logo size="lg" showText={false} />
          <span className={`whitespace-nowrap font-serif text-[19px] font-semibold leading-none text-foreground md:text-xl ${showCta ? collapseWordmark : ""}`}>
            Family Food OS
          </span>
        </Link>

        <div className="ml-auto flex shrink-0 items-center gap-3 pl-3 md:gap-6 md:pl-8">
          {NAV_LINKS.map((link) =>
            link.to ? (
              <Link key={link.label} to={link.to} className={`hidden md:inline-flex ${LINK_CLASSES}`}>{link.label}</Link>
            ) : (
              <a key={link.label} href={link.href} className={`hidden md:inline-flex ${LINK_CLASSES}`}>{link.label}</a>
            ),
          )}
          <Link to="/login" className={LINK_CLASSES}>{labels.login}</Link>
        </div>

        {/* Primary button: slides in once the page's own main button is off screen */}
        <div
          aria-hidden={!showCta}
          className={`overflow-hidden transition-all duration-300 ease-out motion-reduce:transition-none ${
            showCta ? "ml-1 max-w-[260px] translate-x-0 opacity-100 md:ml-3" : "pointer-events-none max-w-0 translate-x-3 opacity-0"
          }`}
        >
          <Link
            to={PRIMARY_CTA_HREF}
            tabIndex={showCta ? undefined : -1}
            title={PRIMARY_CTA_LABEL}
            className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent md:h-[42px] md:px-5 md:text-sm"
          >
            <span className="sm:hidden">{PRIMARY_CTA_SHORT_LABEL}</span>
            <span className="hidden sm:inline">{PRIMARY_CTA_LABEL}</span>
          </Link>
        </div>
      </div>
    </nav>
  );
};

export default LandingHeader;
