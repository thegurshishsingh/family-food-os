import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import LandingHeader from "@/components/landing/LandingHeader";
import GuidesFooter from "@/components/guides/GuidesFooter";
import { SITE_URL } from "@/content/guides";

const PrivacyPolicy = () => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const canonical = `${SITE_URL}/privacy`;

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Privacy Policy — Family Food OS</title>
        <meta
          name="description"
          content="How Family Food OS collects, uses, and protects your household and account information."
        />
        <link rel="canonical" href={canonical} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Privacy Policy — Family Food OS" />
        <meta
          property="og:description"
          content="How Family Food OS collects, uses, and protects your household and account information."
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
              Privacy Policy
            </h1>
            <p className="text-sm text-muted-foreground">Last updated: December 22, 2026</p>
            <p className="text-sm text-muted-foreground mt-1">
              Operated by Family Food OS, Texas
            </p>
          </header>

          <div className="space-y-8 text-base text-foreground/85 leading-relaxed">
            <p>
              Family Food OS is built for busy households. This policy explains what information we
              collect, how we use it, who helps us run the service, and the choices you have. If you
              have any questions, email us at{" "}
              <a href="mailto:hello@familyfoodos.com" className="text-primary underline underline-offset-2">
                hello@familyfoodos.com
              </a>
              .
            </p>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                What we collect
              </h2>
              <p>We only collect information you give us or that is needed to run the app:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  <strong>Account details:</strong> your name, email address, and an optional
                  profile photo.
                </li>
                <li>
                  <strong>Household details you enter:</strong> your household name, number of
                  adults and children, children's age ranges, dietary needs, allergies, foods to
                  avoid, liked or disliked cuisines, grocery budget, cooking time preferences, and
                  favorite takeout options.
                </li>
                <li>
                  <strong>Planning and dinner activity:</strong> weekly dinner plans, weekly context
                  (such as guests visiting, travel, or busy weeks), meal swaps, saved meals, evening
                  dinner check-ins and ratings, and your generated grocery lists.
                </li>
                <li>
                  <strong>Notification settings:</strong> push notification subscriptions, timezone,
                  and reminder schedules if you turn on notifications.
                </li>
                <li>
                  <strong>In-app usage events:</strong> basic events when signed-in users interact
                  with key features (such as check-ins, recap views, or push opens) so we can see
                  what is helpful and fix bugs.
                </li>
                <li>
                  <strong>The Real Week Project:</strong> if you sign up for our study, we collect
                  your name, email address, household type, and study consent.
                </li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Information about children
              </h2>
              <p>
                Family Food OS is for parents and adults. Children do not create accounts and should
                not use the service directly. Parents may enter details about their children's age
                ranges and food preferences so we can plan family-friendly dinners, and you can edit
                or delete those details in the app at any time.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                How we use your information
              </h2>
              <ul className="list-disc pl-6 space-y-2">
                <li>To build and adapt your weekly dinner plans, meal swaps, and grocery lists.</li>
                <li>To remember what worked for your household and surface weekly insights.</li>
                <li>To send dinner reminders, check-in nudges, and emails you turn on.</li>
                <li>To run The Real Week Project if you signed up for it.</li>
                <li>To provide customer support, keep accounts secure, and improve the product.</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Website analytics and cookies
              </h2>
              <p>
                We use Lovable's built-in visitor analytics to understand how people use our site.
                It uses no cookies, stores nothing on your device, does not keep IP addresses, and
                does not identify visitors. Lovable collects this data for us.{" "}
                <a
                  href="https://lovable.dev/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-2"
                >
                  Lovable's privacy policy
                </a>{" "}
                explains how it handles it.
              </p>
              <p>
                It records the pages visited, where visitors came from, their country, browser,
                operating system and device type, how long they stay, how fast pages load, errors,
                and clicks. Detailed data is kept for 90 days and daily summaries for a year.
              </p>
              <p>
                We record clicks for every visitor, unless your browser sends a Global Privacy
                Control signal. We count basic visit statistics for every visitor: pages visited,
                time on page, page speed and errors. This uses no cookies and doesn't identify you.
              </p>
              <p>
                Our hosting provider sets one strictly necessary cookie. It makes sure every page
                you load comes from the same version of the site. It holds no information about you
                and expires within 7 days. When you sign in to Family Food OS, your browser also
                stores your sign-in session so you stay logged in.
              </p>
              <p>
                We use the Meta Pixel to measure our ads, and you can manage this through{" "}
                <a href="https://www.facebook.com/adpreferences" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
                  Meta's ad preferences
                </a>.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Who processes your information
              </h2>
              <p>
                We rely on a small set of service providers to run Family Food OS. They only process
                your data to provide their service to us:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  <strong>Lovable (Lovable Cloud):</strong> hosts the website, database, user
                  authentication, file storage, and transactional email delivery (such as account
                  verification and password reset emails).
                </li>
                <li>
                  <strong>Google Gemini (via Lovable AI Gateway):</strong> generates your weekly
                  meal plans, meal swap options, recipes, and personalized dinner suggestions. Your
                  household preferences, allergies, weekly context, and recent meal feedback are
                  sent to generate your plan.
                </li>
                <li>
                  <strong>Stripe:</strong> processes subscription payments and billing. We never see
                  or store your credit card number.
                </li>
                <li>
                  <strong>Google and Apple sign-in:</strong> if you choose to sign in with Google or
                  Apple, they verify your account and share your name and email with us.
                </li>
                <li>
                  <strong>Browser and device push services:</strong> if you enable notifications,
                  your browser or device push provider delivers those reminders to your device.
                </li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                We do not sell your data
              </h2>
              <p>
                We do not sell your personal information. The Meta Pixel shares site activity with
                Meta to measure our ads, as described above.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Your choices and rights
              </h2>
              <p>
                You can update your household details, allergies, preferences, and notification
                settings in the app at any time. To request a copy of your data or ask us to delete
                your account and associated data, email{" "}
                <a href="mailto:hello@familyfoodos.com" className="text-primary underline underline-offset-2">
                  hello@familyfoodos.com
                </a>
                . We will respond within 30 days.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Data retention and security
              </h2>
              <p>
                We keep your account and planning data for as long as your account is active so your
                weekly history and preferences stay available. When you ask us to delete your
                account, we delete your personal and household data from our active systems within
                30 days, unless we need to keep limited billing records for tax or legal reasons.
              </p>
              <p>
                We protect your data using encrypted connections (HTTPS), access controls that keep
                each household's data isolated to its own account, and restricted access to backend
                systems. No online service is 100% immune to risk, so please use a strong password
                and let us know right away if you suspect unauthorized access.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl md:text-2xl font-serif font-semibold text-foreground">
                Changes to this policy
              </h2>
              <p>
                If we make meaningful changes to this policy, we will update the "Last updated" date
                at the top of this page and notify active account holders by email or in the app.
              </p>
            </section>
          </div>
        </article>
      </main>

      <GuidesFooter />
    </div>
  );
};

export default PrivacyPolicy;