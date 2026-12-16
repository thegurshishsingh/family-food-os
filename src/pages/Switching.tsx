import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import LandingHeader from "@/components/landing/LandingHeader";
import GuidesFooter from "@/components/guides/GuidesFooter";
import { OG_IMAGE, SITE_URL } from "@/content/guides";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL, SIGNUP_OPEN } from "@/config/launch";

const eyebrow = "text-xs font-semibold uppercase tracking-[0.18em]";
const headingClass = "font-sans font-bold tracking-tight text-foreground";

const WHAT_YOU_GET_BACK = [
  "A weekly dinner plan built for your household.",
  "A grocery list that updates automatically when you swap a meal.",
];

const Switching = () => {
  const [searchParams] = useSearchParams();
  const rawFrom = searchParams.get("from")?.toLowerCase();
  const fromParam = rawFrom === "mealime" || rawFrom === "ollie" ? rawFrom : null;

  const studyHref = SIGNUP_OPEN ? PRIMARY_CTA_HREF : fromParam
    ? `/real-week-project?from=${fromParam}#join`
    : "/real-week-project#join";

  const canonical = `${SITE_URL}/switching`;
  const pageTitle = "Coming from Mealime or Ollie? | Family Food OS";
  const pageDescription =
    `We're sorry you lost your dinner planner. Start fresh with a weekly dinner plan and grocery list built around your real week, ${SIGNUP_OPEN ? "starting with 14 days free" : "free through The Real Week Project"}.`;

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Switching", item: canonical },
    ],
  };

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>{pageTitle}</title>
        <meta name="description" content={pageDescription} />
        <link rel="canonical" href={canonical} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Family Food OS" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={pageDescription} />
        <meta property="og:url" content={canonical} />
        <meta property="og:image" content={OG_IMAGE} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={pageTitle} />
        <meta name="twitter:description" content={pageDescription} />
        <meta name="twitter:image" content={OG_IMAGE} />
        <script type="application/ld+json">{JSON.stringify(breadcrumbSchema)}</script>
      </Helmet>

      <LandingHeader />

      <main id="main-content">
        {/* Hero */}
        <section className="px-4 pt-20 pb-12 sm:pt-24 sm:pb-16 md:pt-28 md:pb-20">
          <div className="container mx-auto max-w-3xl">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
            >
              <p className={`${eyebrow} text-primary`}>A fresh start for weeknights</p>
              <h1
                className={`mt-4 text-3xl leading-[1.08] sm:text-5xl md:text-6xl ${headingClass}`}
              >
                Coming from Mealime or Ollie?
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-muted-foreground sm:text-xl">
                We're sorry you lost your dinner planner. Here's a fresh start that plans around
                your real week.
              </p>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Mealime closed on October 21, 2026, and Ollie closed on November 6, 2026. Both
                helped a lot of families get dinner on the table, and losing a routine you relied
                on is never easy.
              </p>
            </motion.div>
          </div>
        </section>

        {/* What you get back + What's different */}
        <section className="bg-card px-4 py-12 sm:py-16 md:py-20">
          <div className="container mx-auto max-w-3xl space-y-10 sm:space-y-12">
            <div className="rounded-3xl border border-border/60 bg-background p-6 sm:p-8">
              <p className={`${eyebrow} text-primary`}>Familiar basics</p>
              <h2 className={`mt-2 text-2xl sm:text-3xl ${headingClass}`}>What you get back</h2>
              <ul className="mt-5 space-y-3">
                {WHAT_YOU_GET_BACK.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-base text-foreground/90">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary">
                      <Check className="h-3.5 w-3.5 text-primary" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-3xl border border-border/60 bg-background p-6 sm:p-8">
              <p className={`${eyebrow} text-primary`}>Built for how weeks actually go</p>
              <h2 className={`mt-2 text-2xl sm:text-3xl ${headingClass}`}>What's different</h2>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                Before each plan, Family Food OS asks what kind of week you're having — guests
                visiting, solo parenting, sports week, sick week, or a chaotic week — how busy it
                is, and which nights you're ordering in, eating out, or doing leftovers. Then it
                plans dinner around that.
              </p>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                A quick nightly check-in helps it learn what your family actually eats, so each
                week fits a little better than the last.
              </p>
            </div>
          </div>
        </section>

        {/* Honest note, trust note, and single CTA */}
        <section className="px-4 py-12 sm:py-16 md:py-20">
          <div className="container mx-auto max-w-3xl space-y-8">
            <div className="rounded-3xl border border-border/60 bg-card p-6 sm:p-8 space-y-4">
              <h2 className={`text-xl sm:text-2xl ${headingClass}`}>Starting fresh</h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                We can't bring over your old plans or saved recipes. Setup takes about five
                minutes, and you start fresh.
              </p>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-border/60 bg-card/60 p-5 sm:p-6">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Your meals and household details are yours. Email{" "}
                <a
                  href="mailto:hello@familyfoodos.com"
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  hello@familyfoodos.com
                </a>{" "}
                any time for a copy or to delete your account. Read our{" "}
                <Link to="/privacy" className="font-medium text-primary underline underline-offset-2">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>

            <div className="pt-2 text-center sm:text-left">
              <Button
                size="lg"
                className="h-14 w-full rounded-full bg-primary px-8 text-base font-semibold text-primary-foreground shadow-md hover:bg-primary/90 sm:h-auto sm:w-auto sm:py-6"
                asChild
              >
                <Link to={studyHref}>
                  {PRIMARY_CTA_LABEL} <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <GuidesFooter />
    </div>
  );
};

export default Switching;