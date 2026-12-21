import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { Target } from "lucide-react";
import { SITE_URL } from "@/content/guides";
import Logo from "@/components/Logo";
import LandingHeader from "@/components/landing/LandingHeader";
import HolidayGiftBar from "@/components/landing/HolidayGiftBar";
import footerScene from "@/assets/footer-dinner-scene.jpg";
import HeroSection from "@/components/landing/HeroSection";
import { HERO_CTA_ID } from "@/components/landing/heroContent";
import TheStruggle from "@/components/landing/TheStruggle";
import PlansThatFitRealLife from "@/components/landing/PlansThatFitRealLife";
import SixQuietThings from "@/components/landing/SixQuietThings";
import GroceryListSection from "@/components/landing/GroceryListSection";
import RealityScoreSection from "@/components/landing/RealityScoreSection";
import InteractiveWeeklyPlanner from "@/components/landing/InteractiveWeeklyPlanner";
import HowItWorksPlayful from "@/components/landing/HowItWorksPlayful";
import SmoothScroll from "@/components/landing/SmoothScroll";
import { MealModeProvider } from "@/components/landing/MealModeContext";

import FAQSection, { FAQS } from "@/components/landing/FAQSection";
import InteractiveTagCloud from "@/components/landing/InteractiveTagCloud";
import FamilyVoices from "@/components/landing/FamilyVoices";
import FinalCTA from "@/components/landing/FinalCTA";
import { motion } from "framer-motion";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL, SIGNUP_OPEN } from "@/config/launch";

const Landing = () => {
  const { fadeUp, viewport, initialState } = useScrollReveal();

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };

  return (
    <MealModeProvider>
    <SmoothScroll>
    <div className="min-h-screen bg-background max-w-full overflow-x-hidden">
      <HolidayGiftBar />
      <LandingHeader heroCtaId={HERO_CTA_ID} />

      <Helmet>
        <link rel="canonical" href={`${SITE_URL}/`} />
        <meta property="og:url" content={`${SITE_URL}/`} />
        <script type="application/ld+json">{JSON.stringify(faqSchema)}</script>
      </Helmet>

      <main id="main-content">

      <HeroSection />

      <TheStruggle />

      <PlansThatFitRealLife />

      <RealityScoreSection />

      <InteractiveWeeklyPlanner />

      <SixQuietThings />


      <GroceryListSection />

      <HowItWorksPlayful />

      

      {/* Family situations */}
      <section className="py-16 md:py-24 px-4 relative">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute bottom-0 left-1/4 w-[500px] h-[300px] rounded-full bg-gradient-to-t from-sky/5 to-transparent blur-3xl" />
        </div>
        <div className="container max-w-3xl text-center relative z-10">
          <motion.div initial={initialState} whileInView="visible" viewport={viewport} variants={fadeUp} custom={0}>
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-sky/15 to-primary/10 mb-4">
              <Target className="w-6 h-6 text-primary" />
            </div>
            <h2 className="text-2xl md:text-4xl font-serif font-semibold text-foreground mb-3 tracking-tight leading-[1.15]">
              Built for your kind of week
            </h2>
            <p className="text-muted-foreground/80 text-base max-w-md mx-auto mb-8 leading-relaxed">
              Tap a situation to see how the plan adapts.
            </p>
          </motion.div>

          <InteractiveTagCloud />
        </div>
      </section>

      <FamilyVoices />

      <FAQSection />

      <FinalCTA />
      </main>

      {/* Footer — full-bleed illustrated */}
      <footer className="relative mt-12">
        {/* Illustrated scene with overlaid headline */}
        <div className="relative w-full overflow-hidden bg-primary">
          <img
            src={footerScene}
            alt="A family sharing a warm dinner together at the kitchen table"
            loading="lazy"
            width={1920}
            height={1080}
            className="w-full h-auto block select-none"
          />
          {/* Gradient fade into the Deep Moss base */}
          <div
            className="absolute inset-x-0 bottom-0 h-2/3 pointer-events-none"
            style={{
              background:
                "linear-gradient(to bottom, transparent 0%, hsl(var(--primary)/0.2) 40%, hsl(var(--primary)/0.85) 80%, hsl(var(--primary)) 100%)",
            }}
            aria-hidden="true"
          />
        </div>

        {/* Deep Moss base with all link content */}
        <div className="bg-primary text-primary-foreground/90">
          {/* Headline between image and footer content */}
          <div className="container px-4 max-w-5xl pt-10 md:pt-16">
            <h2 className="font-serif font-semibold text-primary-foreground text-3xl md:text-5xl lg:text-6xl leading-tight max-w-3xl">
              Dinner doesn't have to be stressful.
            </h2>
          </div>
          <div className="container px-4 max-w-5xl py-12 md:py-16">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 mb-10">
              {/* Brand + founding story */}
              <div className="space-y-3">
                <div className="[&_*]:text-primary-foreground">
                  <Logo size="sm" />
                </div>
                <p className="text-xs text-primary-foreground leading-relaxed max-w-xs">
                  Built by parents who were tired of 5 pm chaos. We created the dinner system we wished existed — so every family can reclaim their evenings.
                </p>
              </div>

              {/* Links */}
              <div className="grid grid-cols-2 gap-6 text-sm">
                <div className="space-y-2">
                  <p className="font-semibold text-primary-foreground text-xs uppercase tracking-wider mb-3">Product</p>
                  <a href="#how-it-works" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">How it works</a>
                  <a href="#why-different" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">Why we're different</a>
                  <Link to="/guides" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">Guides</Link>
                  <Link to="/gift" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">Gift</Link>
                  {!SIGNUP_OPEN && <Link to="/real-week-project" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">The Real Week Project</Link>}
                  <Link to="/switching" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">Switching from Mealime or Ollie?</Link>
                  <Link to={PRIMARY_CTA_HREF} className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">{PRIMARY_CTA_LABEL}</Link>
                </div>
                <div className="space-y-2">
                  <p className="font-semibold text-primary-foreground text-xs uppercase tracking-wider mb-3">Support</p>
                  <a href="mailto:hello@familyfoodos.com" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">Contact us</a>
                  <a href="#faq" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">FAQ</a>
                </div>
              </div>

              {/* Legal + trust */}
              <div className="space-y-2">
                <p className="font-semibold text-primary-foreground text-xs uppercase tracking-wider mb-3">Legal</p>
                <Link to="/privacy" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">Privacy Policy</Link>
                <Link to="/terms" className="block text-primary-foreground hover:text-primary-foreground hover:underline transition-colors text-xs">Terms of Service</Link>
                <p className="text-xs text-primary-foreground pt-3">
                  Your family's data is never sold. Ever.
                </p>
              </div>
            </div>

            <div className="border-t border-primary-foreground/15 pt-5 flex flex-col sm:flex-row items-center justify-between gap-2">
              <p className="text-xs text-primary-foreground">
                © {new Date().getFullYear()} Family Food OS
              </p>
              <p className="text-xs text-primary-foreground">
                Made with care for busy families
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
    </SmoothScroll>
    </MealModeProvider>
  );
};

export default Landing;
