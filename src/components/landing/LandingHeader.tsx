import { Link } from "react-router-dom";
import { ArrowRight, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import Logo from "@/components/Logo";
import { resolveHeaderLabels } from "./headerI18n";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL, PRIMARY_CTA_SHORT_LABEL } from "@/config/launch";

/**
 * Breakpoint-aware landing header.
 *
 * Spacing contract (must stay in sync with hero top padding):
 * - Nav height: var(--header-height) (64px) on all viewports
 * - Hero sections should use pt-24 (96px) minimum to clear the fixed nav
 *
 * Responsive behavior:
 * - <390px: "Log in" collapses to icon, CTA uses `ctaShort`
 * - ≥390px (xs): full labels visible
 * - ≥768px (md): wider padding + full-size buttons
 *
 * I18n: labels and per-label character caps live in `headerI18n.ts`.
 * Pass an explicit `locale` prop to override the navigator default.
 */
interface LandingHeaderProps {
  locale?: string;
}

/** Shared label classes — every header text node uses this set so no label
 *  (visible OR breakpoint-hidden) can wrap, overflow, or shift the baseline. */
const HEADER_LABEL_CLASSES =
  "inline-block min-w-0 max-w-full truncate whitespace-nowrap overflow-hidden leading-[1] align-middle";

const LandingHeader = ({ locale }: LandingHeaderProps) => {
  const localeLabels = resolveHeaderLabels(locale);
  // The launch state, not the locale, decides the button label.
  const labels = {
    ...localeLabels,
    ctaFull: PRIMARY_CTA_LABEL,
    ctaShort: PRIMARY_CTA_SHORT_LABEL,
    maxChars: { ...localeLabels.maxChars, ctaFull: 22, ctaShort: 22 },
  };

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 glass-strong border-b border-border/30 overflow-hidden">
      <div
        className="container mx-auto flex items-center justify-between gap-2 px-3 md:px-8 max-w-screen-xl flex-nowrap whitespace-nowrap min-w-0 h-header"
        style={{ paddingTop: "env(safe-area-inset-top)", height: "calc(var(--header-height) + env(safe-area-inset-top))" }}
      >
        {/* Brand: shrinks first, wordmark capped by token, never wraps */}
        <Link
          to="/"
          className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden"
          aria-label="Family Food OS — Home"
        >
          <span className="sm:hidden flex-shrink-0"><Logo size="md" showText={false} /></span>
          <span className="hidden sm:inline-flex min-w-0 max-w-header-brand-xs md:max-w-header-brand-md overflow-hidden [&_*]:truncate [&_*]:whitespace-nowrap">
            <Logo size="md" />
          </span>
        </Link>

        {/* Actions: tokenized widths, never wrap, never shrink */}
        <div className="flex items-center gap-1 xs:gap-1.5 md:gap-3 flex-shrink-0 flex-nowrap whitespace-nowrap">
          {/* Guides: resource library link */}
          <Button
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex h-header-btn px-2.5 md:px-4 font-sans text-sm font-medium leading-[1] whitespace-nowrap"
            asChild
          >
            <Link to="/guides">Guides</Link>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="hidden xs:inline-flex h-header-btn min-w-header-login max-w-header-login-xs md:max-w-header-login-md px-2.5 md:px-4 font-sans text-sm font-medium leading-[1] [font-feature-settings:'tnum'] antialiased whitespace-nowrap overflow-hidden"
            asChild
          >
            <Link
              to="/login"
              className="inline-flex h-full w-full items-center justify-center leading-[1] min-w-0 max-w-full"
              title={labels.login}
            >
              <span className={HEADER_LABEL_CLASSES} style={{ maxWidth: `${labels.maxChars.login}ch` }}>
                {labels.login}
              </span>
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="xs:hidden h-header-icon w-header-icon flex-shrink-0 leading-[1]"
            asChild
            aria-label={labels.login}
          >
            <Link to="/login" className="inline-flex items-center justify-center leading-[1]">
              <LogIn className="w-4 h-4" />
            </Link>
          </Button>

          {/* Primary CTA: token widths per breakpoint, both labels truncate */}
          <Button
            size="sm"
            className="h-header-btn w-header-cta-xxs xs:w-header-cta-xs md:w-header-cta-md px-2 md:px-4 bg-gradient-to-r from-primary to-sage-dark hover:from-primary/90 hover:to-sage-dark/90 shadow-md whitespace-nowrap overflow-hidden font-sans text-xs md:text-sm font-medium leading-[1] [font-feature-settings:'tnum'] antialiased flex-shrink-0"
            asChild
          >
            <Link
              to={PRIMARY_CTA_HREF}
              className="inline-flex h-full w-full items-center justify-center gap-1 leading-[1] min-w-0"
              title={labels.ctaFull}
            >
              <span
                className={`hidden xs:inline-block ${HEADER_LABEL_CLASSES}`}
                style={{ maxWidth: `${labels.maxChars.ctaFull}ch` }}
              >
                {labels.ctaFull}
              </span>
              <span
                className={`xs:hidden ${HEADER_LABEL_CLASSES}`}
                style={{ maxWidth: `${labels.maxChars.ctaShort}ch` }}
              >
                {labels.ctaShort}
              </span>
              <ArrowRight className="w-4 h-4 flex-shrink-0" />
            </Link>
          </Button>
        </div>
      </div>
    </nav>
  );
};

export default LandingHeader;


