import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import LandingHeader from "@/components/landing/LandingHeader";
import GuidesFooter from "@/components/guides/GuidesFooter";
import { SITE_URL } from "@/content/guides";

const TermsOfService = () => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const canonical = `${SITE_URL}/terms`;

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Terms of Service — Family Food OS</title>
        <meta
          name="description"
          content="Terms of Service for using Family Food OS, including trial and subscription terms and our food and allergy disclaimer."
        />
        <link rel="canonical" href={canonical} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Terms of Service — Family Food OS" />
        <meta
          property="og:description"
          content="Terms of Service for using Family Food OS, including trial and subscription terms and our food and allergy disclaimer."
        />
        <meta property="og:url" content={canonical} />
      </Helmet>

      <LandingHeader />

      <main id="main-content" className="pt-28 pb-16 px-4">
        <article className="container mx-auto max-w-3xl">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" /> Back to home
          </Link>

          <header className="mb-10 pb-8 border-b border-border/60">
            <h1 className="text-3xl md:text-5xl font-serif font-semibold text-foreground tracking-tight leading-[1.1] mb-4">
              Terms of Service
            </h1>
            <p className="text-sm text-muted-foreground">Last updated: November 29, 2026</p>
            <p className="text-sm text-muted-foreground mt-1">
              Operated by Family Food OS, Texas
            </p>
          </header>

          <div className="space-y-8 text-base text-foreground/85 leading-relaxed">
            <p>
              Welcome to Family Food OS. By creating an account or using the service, you agree to
              these terms. Please read them carefully.
            </p>

            {/* Prominent Food, Allergy & Nutrition Disclaimer */}
            <section className="rounded-2xl border-2 border-accent/50 bg-accent/10 p-6 space-y-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-accent shrink-0" />
                <h2 className="text-lg md:text-xl font-serif font-semibold text-foreground">
                  Important food, allergy, and nutrition disclaimer
                </h2>
              </div>
              <p className="text-foreground/90">
                Meal plans, recipes, and grocery lists in Family Food OS are suggestions generated
                with the help of AI. They may contain errors, unexpected substitutions, or
                ingredients your family cannot eat.
              </p>
              <p className="text-foreground/90">
                <strong>Always double-check ingredients and product labels</strong> for allergies,
                intolerances, and dietary restrictions before shopping or cooking. Nutrition and
                calorie numbers are estimates only. Family Food OS does not provide medical,
                dietary, or nutrition advice — consult a qualified healthcare professional for
                medical or allergy guidance.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Who can use Family Food OS
              </h2>
              <p>
                You must be an adult at least 18 years old to create an account and use Family Food
                OS. You are responsible for keeping your login credentials safe and for activity
                under your account.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Subscriptions, free trial, and cancellations
              </h2>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  <strong>14-day free trial:</strong> Every new family gets a 14-day free trial.
                  You add your card after seeing your first generated weekly plan, not at signup,
                  and nothing is charged for 14 days.
                </li>
                <li>
                  <strong>Automatic renewal and pricing:</strong> After the 14-day trial, your
                  subscription renews automatically at <strong>$7.99 a month</strong> or{" "}
                  <strong>$59 a year</strong>, plus tax, depending on the plan you choose.
                </li>
                <li>
                  <strong>Founding-family rate:</strong> Families who join by January 31, 2027 lock
                  in a founding-family rate of <strong>$4.99 a month</strong> or{" "}
                  <strong>$39 a year</strong>, plus tax, kept for as long as the subscription stays active.
                </li>
                <li>
                  <strong>Reminder before billing:</strong> We will send you a reminder before your
                  first charge.
                </li>
                <li>
                  <strong>Cancel any time:</strong> You can cancel at any time from your account or
                  by emailing{" "}
                  <a href="mailto:hello@familyfoodos.com" className="text-primary underline underline-offset-2">
                    hello@familyfoodos.com
                  </a>
                  . If you cancel before your 14-day trial ends, you will not be charged. If you
                  cancel after billing starts, future renewals stop and you keep access through the
                  end of your current paid period.
                </li>
                <li>
                  <strong>Price changes:</strong> We may change subscription prices in the future,
                  and if we do, we will give you at least 30 days' notice before the change applies
                  to your next renewal.
                </li>
                <li>
                  <strong>The Real Week Project:</strong> Families participating in The Real Week
                  Project study are not charged.
                </li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Acceptable use
              </h2>
              <p>
                Use Family Food OS for your own personal, household meal planning. Please do not
                misuse the service, try to break or bypass security, scrape or copy the app at
                scale, or use automated tools to overload our systems.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Account termination
              </h2>
              <p>
                You may stop using Family Food OS and ask us to delete your account at any time. We
                may suspend or end an account if these terms are violated or if needed to protect
                the service and other users.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Intellectual property
              </h2>
              <p>
                Family Food OS — including its name, design, software, guides, and branding —
                belongs to Family Food OS. You keep ownership of the household details, notes,
                and custom meals you enter, and you give us permission to process them so we can
                run the app for you.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Disclaimers and limitation of liability
              </h2>
              <p>
                Family Food OS is provided "as is" and "as available." While we work hard to keep
                the app reliable and helpful, we cannot promise it will always be uninterrupted or
                error-free.
              </p>
              <p>
                To the fullest extent allowed by law, Family Food OS is not liable for indirect,
                incidental, or consequential damages, or for any harm resulting from reliance on
                AI-generated meal plans, recipes, or nutrition estimates. Our total liability for any
                claim related to the service is limited to the amount you paid us in the 12 months
                before the claim arose.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Governing law
              </h2>
              <p>
                These terms are governed by the laws of the State of Texas, without regard to
                conflict-of-law rules.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Contact us
              </h2>
              <p>
                Questions about these terms or your subscription? Email us at{" "}
                <a href="mailto:hello@familyfoodos.com" className="text-primary underline underline-offset-2">
                  hello@familyfoodos.com
                </a>
                .
              </p>
            </section>
          </div>
        </article>
      </main>

      <GuidesFooter />
    </div>
  );
};

export default TermsOfService;