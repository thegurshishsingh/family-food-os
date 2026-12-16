import { Link } from "react-router-dom";
import Logo from "@/components/Logo";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL, SIGNUP_OPEN } from "@/config/launch";

/** Compact footer shared across the Guides resource library + articles. */
const GuidesFooter = () => (
  <footer className="mt-16 border-t border-border/50 bg-primary text-primary-foreground/90">
    <div className="container mx-auto max-w-5xl px-4 py-12">
      <div className="grid grid-cols-1 gap-10 md:grid-cols-3">
        <div className="space-y-3">
          <div className="[&_*]:text-primary-foreground">
            <Logo size="sm" />
          </div>
          <p className="max-w-xs text-xs leading-relaxed text-primary-foreground">
            The weekly dinner system for busy families — built by parents tired of the 5pm scramble.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-6 text-sm">
          <div className="space-y-2">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-primary-foreground">
              Guides
            </p>
            <Link to="/guides" className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline">
              All guides
            </Link>
            <Link
              to="/guides/real-week-dinner-guide"
              className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline"
            >
              The Real Week Dinner Guide
            </Link>
            <Link
              to="/guides/the-dinner-pattern-report"
              className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline"
            >
              The Dinner Pattern Report
            </Link>
            {!SIGNUP_OPEN && (
              <Link
                to="/real-week-project"
                className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline"
              >
                The Real Week Project
              </Link>
            )}
          </div>
          <div className="space-y-2">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-primary-foreground">
              Product
            </p>
            <Link to="/" className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline">
              How it works
            </Link>
            <Link to={PRIMARY_CTA_HREF} className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline">
              {PRIMARY_CTA_LABEL}
            </Link>
            <Link to="/switching" className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline">
              Switching from Mealime or Ollie?
            </Link>
            <a
              href="mailto:hello@familyfoodos.com"
              className="block text-xs text-primary-foreground transition-colors hover:text-primary-foreground hover:underline"
            >
              Contact us
            </a>
          </div>
        </div>

        <div className="space-y-2">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-primary-foreground">
            Family Food OS
          </p>
          <p className="text-xs leading-relaxed text-primary-foreground">
            Cook, leftovers, takeout, and dine-out in one plan that learns your real life.
          </p>
          <p className="pt-2 text-xs text-primary-foreground">Your family's data is never sold. Ever.</p>
        </div>
      </div>

      <div className="mt-10 border-t border-primary-foreground/15 pt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <p className="text-xs text-primary-foreground">
          © {new Date().getFullYear()} Family Food OS · Made with care for busy families
        </p>
        <div className="flex items-center gap-4 text-xs">
          <Link to="/privacy" className="text-primary-foreground transition-colors hover:text-primary-foreground hover:underline">
            Privacy
          </Link>
          <Link to="/terms" className="text-primary-foreground transition-colors hover:text-primary-foreground hover:underline">
            Terms
          </Link>
        </div>
      </div>
    </div>
  </footer>
);

export default GuidesFooter;
