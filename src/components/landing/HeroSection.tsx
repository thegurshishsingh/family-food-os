import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Ban, Check, ChefHat, Play, RefreshCw, ShoppingBag, Utensils } from "lucide-react";
import HowItWorksDialog from "./HowItWorksDialog";
import {
  HERO_CTA_ID, HERO_ROWS, HERO_SENTENCE, HERO_WEEK_DAYS, HERO_WORDS, HERO_WORD_MS,
  heroOfferLine, heroWeekLabel, type HeroRow,
} from "./heroContent";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL, SIGNUP_OPEN } from "@/config/launch";
import { useHolidayGiftVisible } from "@/hooks/useHolidayGiftVisible";

// Same five answers, in the same order and with the same icons, as the app's dinner check-in.
const CHECK_INS = [
  [
    { label: "Cooked it", icon: ChefHat },
    { label: "Leftovers", icon: RefreshCw },
    { label: "Ordered in", icon: ShoppingBag },
  ],
  [
    { label: "Ate out", icon: Utensils },
    { label: "Skipped", icon: Ban },
  ],
];

const STAR_POINTS = Array.from({ length: 28 }, (_, index) => {
  const radius = index % 2 === 0 ? 50 : 41;
  const angle = (Math.PI * 2 * index) / 28 - Math.PI / 2;
  return `${(50 + radius * Math.cos(angle)).toFixed(2)},${(50 + radius * Math.sin(angle)).toFixed(2)}`;
}).join(" ");

const TAG = "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium leading-4";

const PlanRow = ({ row }: { row: HeroRow }) => (
  <span
    className={`rounded-xl border bg-card px-2.5 py-2 [@media(min-width:768px)_and_(max-height:819px)]:py-1.5 ${row.desktopOnly ? "hidden md:block" : "block"} ${
      row.swap ? "border-accent ring-2 ring-accent/30" : "border-border/70"
    }`}
  >
    <span className="flex items-center gap-1.5">
      <span className="w-7 shrink-0 text-[11px] text-muted-foreground">{row.day}</span>
      <span className="flex-1 whitespace-nowrap text-sm font-semibold leading-5 text-foreground">{row.meal}</span>
      <span
        className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium leading-4 ${
          row.type === "Cook" ? "bg-hero-sage-tint text-primary" : "bg-hero-sky-tint text-hero-sky-ink"
        }`}
      >
        {row.type}
      </span>
      {row.swap && (
        <span className="whitespace-nowrap rounded-full border border-accent bg-accent/20 px-2.5 py-0.5 text-[11px] font-medium leading-4 text-hero-brown">
          Swap
        </span>
      )}
    </span>
    {/* Under 380px the tags start at the row's left edge so all four fit */}
    <span className="mt-1.5 flex gap-1.5 min-[380px]:pl-[34px]">
      {row.tags.map((tag, index) => (
        <span key={tag} className={`${TAG} ${index < 2 ? "border border-transparent bg-hero-sage-tint text-primary" : "border border-foreground/25 text-foreground"}`}>
          {tag}
        </span>
      ))}
    </span>
  </span>
);

const HeroSection = () => {
  const reducedMotion = useReducedMotion();
  const [wordIndex, setWordIndex] = useState(0);
  const [howOpen, setHowOpen] = useState(false);
  const offer = heroOfferLine(SIGNUP_OPEN);
  const holidayGiftVisible = useHolidayGiftVisible();
  const word = reducedMotion ? HERO_WORDS[0] : HERO_WORDS[wordIndex];

  useEffect(() => {
    if (reducedMotion) return;
    const interval = setInterval(() => setWordIndex((prev) => (prev + 1) % HERO_WORDS.length), HERO_WORD_MS);
    return () => clearInterval(interval);
  }, [reducedMotion]);

  return (
    <section data-testid="homepage-hero" style={{ "--dinner": "clamp(100px, 28.5vw, 272px)" } as CSSProperties} className="relative flex min-h-screen flex-col overflow-hidden bg-primary pt-[calc(72px+var(--holiday-gift-bar-height,0px)+env(safe-area-inset-top))] supports-[height:100svh]:min-h-[100svh] md:pt-[calc(86px+var(--holiday-gift-bar-height,0px)+env(safe-area-inset-top))]">
      {/* Soft light patches; the headline area stays darkest */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-[22%] bottom-[16%] h-[380px] w-[560px] max-w-[130%] rounded-full bg-hero-moss-light/75 blur-3xl" />
        <div className="absolute -right-[14%] bottom-[14%] h-[340px] w-[460px] max-w-[110%] rounded-full bg-hero-amber-deep/[0.22] blur-3xl" />
        <div className="absolute left-1/2 top-6 h-[300px] w-[820px] max-w-[170%] -translate-x-1/2 rounded-full bg-hero-moss-deep/80 blur-3xl" />
      </div>

      <div aria-hidden="true" className="min-h-6 flex-1 md:min-h-8" />
      <div className="relative z-10 shrink-0 px-4 max-md:contents">
        <h1 className="text-center font-serif text-[31px] font-semibold leading-[1.12] tracking-tight text-primary-foreground max-md:relative max-md:z-10 max-md:shrink-0 max-md:px-4 xs:text-[34px] md:text-[42px] lg:text-[54px] xl:text-[60px]">
          <span className="sr-only">{HERO_SENTENCE}</span>
          <span aria-hidden="true">
            <span className="block md:inline">A whole week of </span>
            <span className="block whitespace-nowrap md:inline">
              dinners,{" "}
              {/* Every word shares one cell, so the widest one sets the width and the line never shifts */}
              <span className="-mb-[0.16em] inline-grid overflow-hidden pb-[0.16em] text-left text-accent">
                {HERO_WORDS.map((item) => (
                  <span key={item} className="invisible col-start-1 row-start-1">{item}</span>
                ))}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={word}
                    className="col-start-1 row-start-1"
                    initial={{ y: "100%", opacity: 0 }}
                    animate={{ y: "0%", opacity: 1 }}
                    exit={{ y: "-100%", opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {word}
                  </motion.span>
                </AnimatePresence>
              </span>
            </span>
          </span>
        </h1>

        {/* Phones share free height across three gaps. Fraunces' ascender starts
            about 0.125em inside its line box; subtract that from the middle gap. */}
        <div aria-hidden="true" className="min-h-6 flex-1 md:hidden" style={{ marginBottom: "calc(var(--dinner) * -0.125)" }} />
        <div
          className="relative mx-auto [@media(min-width:768px)_and_(min-height:950px)]:pt-[18px] w-full max-w-[880px] max-md:z-10 max-md:shrink-0 max-md:w-[calc(100%-32px)] md:-mt-3 md:w-[calc(100%-32px)] [@media(min-width:768px)_and_(max-height:819px)]:[--dinner:188px!important]"
          style={{ "--dinner": "clamp(100px, 28.5vw, 272px)" } as CSSProperties}
        >
          <p
            aria-hidden="true"
            className="pointer-events-none flex select-none justify-center whitespace-nowrap font-serif font-semibold leading-none text-hero-cream/[0.94]"
            style={{ fontSize: "var(--dinner)" }}
          >
            dinner
          </p>

          {/* The whole sample is one button; everything inside is visual only */}
          <button
            type="button"
            aria-label="See how Family Food OS works"
            onClick={() => setHowOpen(true)}
            className="relative block w-full scroll-mt-28 cursor-pointer rounded-[22px] bg-hero-cream pb-12 text-left shadow-[0_30px_70px_-18px_hsl(var(--hero-moss-deep)/0.85)] transition-transform duration-300 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            style={{ marginTop: "calc(var(--dinner) * -0.36)" }}
          >
            <span className="relative flex h-[33px] items-center border-b border-border/70 px-3.5 md:h-10 md:px-5">
              <span className="flex gap-1.5">
                {[0, 1, 2].map((dot) => <span key={dot} className="h-2 w-2 rounded-full bg-foreground/15" />)}
              </span>
              <span className="absolute inset-x-0 text-center text-xs text-muted-foreground md:text-[13px]">
                <span className="hidden md:inline">familyfoodos.com / </span>
                <span className="font-medium text-foreground">This week</span>
                <span className="md:font-medium md:text-foreground"> · {heroWeekLabel()}</span>
              </span>
            </span>

            <span className="block px-3.5 pt-3 md:grid md:grid-cols-[minmax(0,1.06fr)_minmax(0,1fr)] md:gap-8 md:px-7 md:pt-5 [@media(min-width:768px)_and_(max-height:819px)]:pt-3">
              <span className="block">
                <span className="mb-2 [@media(min-width:768px)_and_(max-height:819px)]:mb-1 hidden font-serif text-lg italic leading-6 text-foreground md:block">Your dinner plan</span>
                <span className="flex flex-col gap-1.5 [@media(min-width:768px)_and_(max-height:819px)]:gap-1">
                  {HERO_ROWS.map((row) => <PlanRow key={row.day} row={row} />)}
                </span>
              </span>

              <span className="hidden md:block">
                <span className="block font-serif text-lg italic leading-6 text-foreground">Tonight</span>
                <span className="mt-2.5 block text-lg font-medium leading-6 text-foreground">Tomato basil pasta · 25 min</span>
                <span className="mt-1.5 block text-sm text-muted-foreground">Running late? Swap it. Groceries update too.</span>
                <span className="mt-4 block text-[13px] text-muted-foreground">How did tonight go?</span>
                <span className="mt-2 flex flex-col gap-2">
                  {CHECK_INS.map((line) => (
                    <span key={line[0].label} className="flex gap-2">
                      {line.map(({ label, icon: Icon }) => (
                        <span key={label} className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground lg:px-3 lg:text-[13px]">
                          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {label}
                        </span>
                      ))}
                    </span>
                  ))}
                </span>
                <span className="mt-4 flex items-center justify-between text-[13px] text-muted-foreground">
                  <span>Week progress</span>
                  <span>2 of 7 logged</span>
                </span>
                <span className="relative mt-2.5 grid grid-cols-7">
                  <span className="absolute left-[7.14%] right-[7.14%] top-2 h-px -translate-y-1/2 bg-border" />
                  {HERO_WEEK_DAYS.map((day, index) => (
                    <span key={day} className="relative flex flex-col items-center gap-1.5">
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-full ${
                          index === 0 ? "bg-primary" : index === 1 ? "bg-sage" : index === 2 ? "border-[3px] border-accent bg-card" : "border border-foreground/20 bg-hero-cream"
                        }`}
                      >
                        {index < 2 && <Check className="h-2.5 w-2.5 text-primary-foreground" strokeWidth={3.5} />}
                      </span>
                      <span className={`text-[11px] leading-none ${index === 2 ? "font-bold text-foreground" : "text-muted-foreground"}`}>{day}</span>
                    </span>
                  ))}
                </span>
              </span>
            </span>

            <span className="absolute -right-2 -top-[31px] z-10 block h-20 w-20 -rotate-[9deg] md:-right-6 md:-top-[45px] md:h-[108px] md:w-[108px] lg:-right-[54px]">
              <svg viewBox="0 0 100 100" className="h-full w-full fill-accent drop-shadow-md" aria-hidden="true">
                <polygon points={STAR_POINTS} />
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center font-serif text-[13px] font-semibold italic leading-[1.05] text-hero-brown md:text-[17px]">
                <span>Swap</span>
                <span>tonight</span>
              </span>
            </span>
          </button>
        </div>
      </div>

      {/* Wide cream curve in the page background, so the hero flows into the next section */}
      <div className="relative z-20 -mt-9 shrink-0">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute left-1/2 top-0 h-[268px] w-[200%] -translate-x-1/2 bg-background md:h-[480px]" style={{ borderRadius: "50%" }} />
          <div className="absolute inset-x-0 bottom-0 top-[134px] bg-background md:top-[240px]" />
        </div>
        <div className="relative flex shrink-0 flex-col items-center px-4 pt-[33px] md:pt-[18px]">
          <Link
            id={HERO_CTA_ID}
            to={PRIMARY_CTA_HREF}
            className="inline-flex h-[58px] scroll-mt-28 items-center justify-center rounded-full bg-primary px-9 text-center text-[17px] font-semibold text-primary-foreground shadow-[0_14px_30px_-12px_hsl(var(--primary)/0.7)] transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent md:h-[62px] md:px-11 md:text-lg"
          >
            {PRIMARY_CTA_LABEL}
          </Link>
          {holidayGiftVisible && (
            <Link
              to="/gift"
              className="mt-3 inline-flex min-h-6 items-center rounded-full text-center text-[14px] font-medium text-primary/80 underline decoration-primary/30 underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Giving it as a gift? Send it for Christmas
            </Link>
          )}
          <div className="mt-4 flex flex-col items-center gap-3 md:mt-2.5 md:flex-row md:gap-6">
            <p className="max-w-[21rem] text-balance text-center text-[15px] leading-snug text-foreground/80 md:max-w-none">
              {offer.lead && <span className="font-semibold text-foreground">{offer.lead}</span>}
              {offer.rest}
            </p>
            <button
              type="button"
              onClick={() => setHowOpen(true)}
              className="inline-flex items-center gap-2.5 rounded-full pr-1 text-[15px] font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full bg-accent text-hero-brown" aria-hidden="true">
                <Play className="h-3 w-3 translate-x-px fill-current" />
              </span>
              <span className="underline decoration-2 underline-offset-4">See how it works</span>
            </button>
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="relative z-20 min-h-6 flex-1 bg-background md:min-h-8" />

      <HowItWorksDialog open={howOpen} onOpenChange={setHowOpen} trigger={null} />
    </section>
  );
};

export default HeroSection;
