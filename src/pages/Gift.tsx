import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { GiftTicket } from "@/components/gift/GiftTicket";
import LandingHeader from "@/components/landing/LandingHeader";
import { useDocumentHead } from "@/hooks/useDocumentHead";
import {
  DEFAULT_GIFT_AUDIENCE,
  DEFAULT_GIFT_PACKAGE_ID,
  GIFT_AUDIENCES,
  GIFT_MESSAGE_MAX,
  GIFT_PACKAGES,
  GIFT_PRICE_NOTE,
  type GiftAudience,
  type GiftDelivery,
  type GiftOrder,
  type GiftPackageId,
  chicagoDate,
  giftArrivalText,
  giftCardText,
  giftCtaLabel,
  giftPackageAfterAudience,
  giftPackageById,
  giftStickyLine,
  giftTicketSender,
  giftSummary,
  isChristmasDeliveryAvailable,
  isGiftFormComplete,
  requestGiftCheckout,
  resolveDeliverAt,
} from "@/lib/gifts";
import { track, trackGiftPurchaseOnce } from "@/lib/metaPixel";

const serif = { fontFamily: "Fraunces, serif" };
const FOCUS = "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#C8A96A]";
const INPUT = "h-[52px] rounded-[10px] border border-[#B9B09E] bg-white px-3.5 text-[17px] font-normal text-[#1E2A23] focus:outline focus:outline-[3px] focus:outline-offset-1 focus:outline-[#C8A96A]";
const LABEL = "flex flex-col gap-1.5 text-[15px] font-semibold";
const H2 = "m-0 text-[30px] font-semibold leading-[1.08] tracking-[-0.015em] md:text-[44px]";
// Set this to a real family photo URL later; until then the live gift ticket fills the hero.
const GIFT_HERO_PHOTO: string | null = null;

const BENEFITS = [
  { title: "A plan built around their real week", body: "Cook nights, planned leftovers, takeout and nights out, fitted to the evenings they actually have." },
  { title: "A grocery list that keeps up", body: "Every dinner’s ingredients in one list. Swap a meal and the list changes with it." },
  { title: "Room for real life", body: "A Reality Score from 0 to 100 shows whether the week is doable before it starts." },
];
const TAGS: Record<string, [string, string]> = { Cook: ["#E6EFE6", "#2F4F3E"], Leftovers: ["#E3EEF5", "#2C5672"], Swapped: ["#F3E7CF", "#6B4710"], Takeout: ["#F1E7E1", "#7A3B22"], "Eat out": ["#ECE7F3", "#4B3C70"] };
const BASE_GROCERIES = ["Chicken thighs, 2 lb", "Broccoli, 2 heads", "Brown rice", "Cucumbers, 2"];
const BEFORE_GROCERIES = ["Penne, 1 lb", "Cherry tomatoes, 2 pints", "Fresh basil"];
const AFTER_GROCERIES = ["Shrimp, 1 lb", "Lemons, 2", "Snap peas, 8 oz"];
const PROMISES = [
  { title: "Pay once.", body: "No subscription for you to manage." },
  { title: "Nothing renews.", body: "When the gift ends, it simply stops." },
  { title: "No card from them.", body: "They only create an account." },
  { title: "Starts when they’re ready.", body: "Their months begin the day they redeem." },
  { title: "Delivered by email,", body: "with your note, on the day you choose." },
  { title: "Yours to print.", body: "Your copy of the card has the same link and code." },
];
const FAQS = [
  { q: "What exactly am I gifting?", a: "Prepaid access to Family Food OS, a dinner-planning app, for 3, 6 or 12 months. It plans their week of dinners and builds their grocery list." },
  { q: "Does this include food or groceries?", a: "No. Family Food OS plans the dinners and writes the list. They shop, cook or order in the way they normally would." },
  { q: "How does the recipient redeem their gift?", a: "They open your card email, tap Start your gift and create an account. They can also enter the gift code at familyfoodos.com/redeem." },
  { q: "Will they need a credit card?", a: "No. The gift is fully paid. They never enter a card to use it." },
  { q: "Does the gift automatically renew?", a: "No. A week before it ends we let them know, in case they want to keep going on their own." },
  { q: "When does the gift period begin?", a: "On the day they redeem it, not the day you buy it." },
  { q: "Can I print the gift?", a: "Yes. Your confirmation email includes the card with the same link and gift code, so you can print it and hand it over." },
  { q: "What happens when the gift ends?", a: "Their access stops and nothing is charged. If they want to continue, they can choose a plan themselves." },
  { q: "What if they already have a Family Food OS account?", a: "It still works. A free trial switches to your gift so they aren’t charged. If they already pay, email us and we’ll add the gift to their plan." },
  { q: "How do I get help?", a: "Email hello@familyfoodos.com and a real person will reply." },
];

const shortDate = (date: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

function GiftSuccess() {
  const summary = giftSummary.read();
  const purchasedPackage = giftPackageById(summary?.packageId);
  useEffect(() => {
    if (!summary?.giftId || !purchasedPackage) return;
    trackGiftPurchaseOnce(summary.giftId, {
      value: purchasedPackage.amountCents / 100,
      currency: "USD",
      content_name: `${purchasedPackage.label} gift`,
    });
  }, [summary?.giftId, purchasedPackage]);
  return (
    <>
      <LandingHeader />
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#2F4F3E] px-5 py-24 text-center text-[#F5EFE2]">
      <h1 className="mt-6 text-[36px] font-semibold leading-[1.1] text-[#FBF7EE] md:text-[46px]" style={serif}>Your gift is on its way</h1>
      <p className="mt-4 max-w-[520px] text-lg leading-relaxed text-[#F5EFE2]/85">
        {summary
          ? `We'll email ${summary.toName}'s card ${summary.arrival}.`
          : "We'll email their card at the time you chose."}
      </p>
      <p className="mt-2 max-w-[520px] text-lg leading-relaxed text-[#F5EFE2]/85">
        We emailed you a copy with the same link and gift code, so you can forward it or print it.
      </p>
      <Link to="/gift" className={`mt-8 inline-flex h-[58px] items-center rounded-xl bg-[#FBF7EE] px-8 text-[17px] font-bold text-[#223A2D] no-underline ${FOCUS}`}>Give another gift</Link>
      <Link to="/" className={`mt-4 text-[15px] text-[#F5EFE2] underline underline-offset-4 ${FOCUS}`}>Back to Family Food OS</Link>
      </main>
    </>
  );
}

const Gift = () => {
  useDocumentHead({
    title: "Give Family Food OS this Christmas | Gift 3, 6 or 12 months",
    description: "Give a busy family easier dinners: a weekly dinner plan and grocery list for 3, 6 or 12 months. One-time purchase from $15 plus tax. Nothing renews.",
    canonical: "/gift",
  });
  const [params] = useSearchParams();
  const christmas = useMemo(() => isChristmasDeliveryAvailable(), []);
  const tomorrow = useMemo(() => chicagoDate(new Date(Date.now() + 24 * 60 * 60 * 1000)), []);

  const [audience, setAudience] = useState<GiftAudience>(DEFAULT_GIFT_AUDIENCE);
  const [packageId, setPackageId] = useState<GiftPackageId>(DEFAULT_GIFT_PACKAGE_ID);
  const [packagePicked, setPackagePicked] = useState(false);
  const [delivery, setDelivery] = useState<GiftDelivery>(christmas ? "christmas" : "now");
  const [deliveryDate, setDeliveryDate] = useState(tomorrow);
  const [toName, setToName] = useState("");
  const [email, setEmail] = useState("");
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  const [customFrom, setCustomFrom] = useState<string | null>(null);
  const [swapped, setSwapped] = useState(false);
  const [order, setOrder] = useState<GiftOrder | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);

  const aud = GIFT_AUDIENCES[audience];
  const pkg = giftPackageById(packageId)!;
  const { message, fromName, closing } = giftCardText(audience, { message: customMessage, from: customFrom });
  const ticketFromName = giftTicketSender(audience, fromName);
  const complete = isGiftFormComplete({ toName, email, fromName });
  const giftLabel = giftCtaLabel(pkg);

  const whens = [
    { id: "now" as const, label: "Send now", note: "Arrives within a few minutes", detail: "We email the card as soon as you pay.", top: "Sent", bottom: "today" },
    ...(christmas ? [{ id: "christmas" as const, label: "Christmas morning", note: "December 25", detail: "Arrives December 25 at 8:00 AM Central Time.", top: "Arrives", bottom: "Christmas morning" }] : []),
    { id: "date" as const, label: "Pick a date", note: "Any day you choose", detail: "Arrives at 8:00 AM Central Time on the date you pick.", top: "Arrives", bottom: deliveryDate ? shortDate(deliveryDate) : "on your date" },
  ];
  const when = whens.find((w) => w.id === delivery) ?? whens[0];

  const returnUrl = `${window.location.origin}/gift?paid={CHECKOUT_SESSION_ID}`;
  const getClientSecret = useCallback(() => requestGiftCheckout(order!, returnUrl), [order, returnUrl]);

  const startCheckout = () => {
    if (!complete) {
      document.getElementById("personal")?.scrollIntoView({ behavior: "smooth", block: "start" });
      const missing = !toName.trim() ? toRef : !isGiftFormComplete({ toName, email, fromName: "x" }) ? emailRef : fromRef;
      missing.current?.focus({ preventScroll: true });
      return;
    }
    let deliverAt: Date;
    try {
      deliverAt = resolveDeliverAt(delivery, deliveryDate);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Pick a delivery date.");
      return;
    }
    setProblem(null);
    giftSummary.save({ toName: toName.trim(), arrival: giftArrivalText(deliverAt), packageId });
    setOrder({
      packageId,
      recipientName: toName.trim(),
      recipientEmail: email.trim(),
      buyerName: fromName.trim(),
      message: message.trim(),
      delivery,
      ...(delivery === "date" && { deliveryDate }),
    });
  };

  useEffect(() => {
    if (order) track("InitiateCheckout");
  }, [order]);

  if (params.get("paid")) return <GiftSuccess />;

  const picker = (dark: boolean) => (
    <div role="group" aria-label="Who's it for?" className={dark ? "flex flex-wrap items-center gap-1.5" : "grid grid-cols-2 gap-2"}>
      {(Object.keys(GIFT_AUDIENCES) as GiftAudience[]).map((key) => {
        const on = key === audience;
        const tone = dark
          ? on ? "border-[#FBF7EE] bg-[#FBF7EE] text-[#223A2D]" : "border-[#F5EFE2]/40 bg-transparent text-[#F5EFE2]"
          : on ? "border-[#2F4F3E] bg-[#2F4F3E] text-[#FBF7EE]" : "border-[#D8CFBE] bg-white text-[#1E2A23]";
        return (
          <button key={key} type="button" aria-pressed={on} onClick={() => {
            setAudience(key);
            setPackageId((current) => giftPackageAfterAudience(key, current, packagePicked));
          }} className={`${dark ? "h-11" : "h-12"} rounded-[10px] border px-4 text-[15px] font-medium ${tone} ${FOCUS}`}>
            {GIFT_AUDIENCES[key].label}
          </button>
        );
      })}
    </div>
  );

  const rows = [
    { day: "Mon", meal: "Sheet-pan chicken and vegetables", meta: "30 min · 520 cal · 42g protein", type: "Cook" },
    { day: "Tue", meal: "Chicken grain bowls", meta: "Planned leftovers · 10 min", type: "Leftovers" },
    swapped
      ? { day: "Wed", meal: "Lemon garlic shrimp rice bowls", meta: "20 min · 540 cal · 31g protein", type: "Swapped", hot: true }
      : { day: "Wed", meal: "Tomato basil pasta", meta: "25 min · 610 cal · 24g protein", type: "Cook" },
    { day: "Thu", meal: "Thai green curry", meta: "Takeout night", type: "Takeout" },
    { day: "Fri", meal: "Pizza night out", meta: "Eating out", type: "Eat out" },
  ];
  const groceries = [
    ...BASE_GROCERIES.map((name) => ({ name, tag: "", gone: false })),
    ...BEFORE_GROCERIES.map((name) => ({ name, tag: swapped ? "Removed" : "", gone: swapped })),
    ...(swapped ? AFTER_GROCERIES.map((name) => ({ name, tag: "Added", gone: false })) : []),
  ];

  return (
    <div className="bg-[#F4EFE5] pb-[92px] text-[#1E2A23] md:pb-0">
      <LandingHeader />
      <PaymentTestModeBanner />
      <section className="bg-[#2F4F3E] px-5 pb-8 pt-[104px] text-[#F5EFE2] md:px-10 md:pb-[88px] md:pt-[126px]">

        <div className="mx-auto mt-6 flex max-w-[1200px] flex-wrap items-center gap-14 md:mt-10">
          <div className="min-w-0 flex-[1.45_1_560px]">
            <p className="m-0 text-sm font-medium text-[#E4D3AE] md:text-[15px]">A thoughtful Christmas gift for any busy family</p>
            <h1 className="mt-3.5 max-w-[680px] whitespace-pre-line text-[34px] font-semibold leading-[1.06] tracking-[-0.02em] text-[#FBF7EE] [text-wrap:balance] md:mt-[18px] md:text-[50px]" style={serif}>{aud.h}</h1>
            <p className="mt-4 max-w-[520px] text-base leading-[1.55] text-[#F5EFE2]/85 md:mt-5 md:text-[19px]">{aud.b}</p>
            <div className="mt-[30px] hidden flex-wrap items-center gap-1.5 md:flex">
              <span className="mr-2 text-[15px] font-semibold text-[#FBF7EE]">Who's it for?</span>
              {picker(true)}
            </div>
            <div className="mt-[22px] flex flex-wrap items-center gap-x-[22px] gap-y-3 md:mt-[30px]">
              <a href="#personal" className={`inline-flex h-[54px] w-full items-center justify-center rounded-xl bg-[#FBF7EE] px-8 text-base font-bold text-[#223A2D] no-underline shadow-[0_12px_26px_-14px_rgba(0,0,0,.55)] md:h-[58px] md:w-auto md:text-[17px] ${FOCUS}`}>Give the gift of easier dinners</a>
              <span className="text-[13px] text-[#F5EFE2]/80 md:text-[15px]">Starting at $15 · One-time purchase · No automatic renewal</span>
            </div>
          </div>
          <div className="hidden min-w-0 flex-[1_1_380px] md:block">
            {GIFT_HERO_PHOTO ? (
              <img src={GIFT_HERO_PHOTO} alt="A family making dinner together" className="aspect-[4/5] w-full rounded-[26px] object-cover" />
            ) : (
              <div className="mx-auto w-full max-w-[480px] rotate-[1.5deg]">
                <GiftTicket toName={toName.trim()} fromName={ticketFromName} message={message} closing={closing} months={pkg.months} sealTop={when.top} sealBottom={when.bottom} code="FFOS-XXXX-XXXX" notch="#2F4F3E" />
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="px-5 pt-5 md:hidden">
        {GIFT_HERO_PHOTO ? (
          <img src={GIFT_HERO_PHOTO} alt="A family making dinner together" className="aspect-[4/3] w-full rounded-[22px] object-cover" />
        ) : (
          <div className="mx-auto w-full max-w-[480px] rotate-[1.5deg]">
            <GiftTicket toName={toName.trim()} fromName={ticketFromName} message={message} closing={closing} months={pkg.months} sealTop={when.top} sealBottom={when.bottom} code="FFOS-XXXX-XXXX" />
          </div>
        )}
      </div>
      <section className="px-5 pt-9 md:hidden">
        <p className="mb-2.5 text-[15px] font-semibold">Who's it for?</p>
        {picker(false)}
        <p className="mt-6 text-2xl font-semibold leading-tight" style={serif}>{aud.bandH}</p>
        <p className="mt-2 text-base leading-[1.55] text-[#4F544E]">{aud.bandB}</p>
      </section>

      <section id="what" className="mx-auto max-w-[1200px] scroll-mt-6 px-5 pt-12 md:px-10 md:pt-[104px]">
        <div className="max-w-[640px]">
          <h2 className={H2} style={serif}>What they'll get every week</h2>
          <p className="mt-3.5 text-[15px] leading-[1.55] text-[#4F544E] md:text-lg">Family Food OS is a dinner-planning app. It plans their week and writes the grocery list; the groceries and the cooking stay theirs.</p>
        </div>
        <div className="mt-8 grid gap-6 md:mt-12 md:grid-cols-3 md:gap-10">
          {BENEFITS.map((b) => (
            <div key={b.title} className="border-t border-[#CFC5B1] pt-[18px]">
              <h3 className="m-0 text-[22px] font-semibold leading-tight" style={serif}>{b.title}</h3>
              <p className="mt-2 text-base leading-[1.55] text-[#4F544E]">{b.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap gap-6 rounded-3xl bg-[#FBF7EE] p-4 shadow-[0_1px_0_#E5DCCB,0_24px_50px_-40px_rgba(16,32,24,.5)] md:mt-12 md:p-7">
          <div className="min-w-0 flex-[3_1_420px]">
            <div className="flex items-baseline justify-between gap-3">
              <p className="m-0 text-xl italic" style={serif}>This week's dinners</p>
              <p className="m-0 text-sm text-[#4F544E]">Reality Score <b className="text-[#2F4F3E]">84</b></p>
            </div>
            <div className="mt-3.5 flex flex-col gap-2">
              {rows.map((r) => (
                <div key={r.day} className="flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors duration-300 motion-reduce:transition-none" style={{ background: r.hot ? "#FBF3E2" : "#fff", borderColor: r.hot ? "#C8A96A" : "#ECE4D4" }}>
                  <span className="w-[34px] text-[13px] text-[#5A5E57]">{r.day}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{r.meal}</span>
                    <span className="mt-0.5 block text-[13px] text-[#5A5E57]">{r.meta}</span>
                  </span>
                  <span className="whitespace-nowrap rounded-md px-[9px] py-[3px] text-xs font-semibold" style={{ background: TAGS[r.type][0], color: TAGS[r.type][1] }}>{r.type}</span>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setSwapped((v) => !v)} className={`mt-3.5 h-11 w-full rounded-[10px] border border-[#2F4F3E] bg-transparent px-[18px] text-[15px] font-semibold text-[#2F4F3E] md:w-auto ${FOCUS}`}>
              {swapped ? "Undo the swap" : "Running late on Wednesday? Swap it"}
            </button>
          </div>
          <div className="min-w-0 flex-[2_1_280px] rounded-2xl border border-[#ECE4D4] bg-white px-5 py-[18px]">
            <p className="m-0 text-xl italic" style={serif}>Grocery list</p>
            <p className="mt-1 text-[13px] text-[#5A5E57]" aria-live="polite">{swapped ? "Updated for Wednesday’s new dinner." : "Built from this week’s dinners."}</p>
            <ul className="mt-3 flex list-none flex-col gap-[9px] p-0 text-[15px]">
              {groceries.map((g) => (
                <li key={g.name} className={`flex justify-between gap-2.5 ${g.gone ? "text-[#6F736C] line-through" : ""}`}>
                  <span>{g.name}</span>
                  <span className={`text-[13px] font-semibold ${g.tag === "Added" ? "text-[#8A6A2E]" : "text-[#6F736C]"}`}>{g.tag}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <details className="mt-[18px] text-base">
          <summary className={`cursor-pointer list-none py-2 font-semibold text-[#2F4F3E] [&::-webkit-details-marker]:hidden ${FOCUS}`}>More in every plan</summary>
          <ul className="mt-2 grid gap-x-10 gap-y-2 pl-5 leading-normal text-[#4F544E] md:grid-cols-2">
            <li>Calories and protein per serving on every dinner</li>
            <li>Seasonal produce ideas when they set up a week</li>
            <li>Plans that learn what their family actually eats</li>
            <li>A dinner reminder and an evening check-in</li>
          </ul>
        </details>
      </section>

      <section className="mx-auto max-w-[1200px] px-5 pt-12 md:px-10 md:pt-[104px]">
        <h2 className={H2} style={serif}>Choose how long</h2>
        <p className="mt-3 text-[15px] text-[#4F544E] md:text-lg">One payment. Their months start the day they redeem.</p>
        <div role="group" aria-label="Gift length" className="mt-4 grid gap-3 md:mt-8 md:grid-cols-3 md:gap-4">
          {GIFT_PACKAGES.map((p) => {
            const on = p.id === packageId;
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => { setPackageId(p.id); setPackagePicked(true); }}
                className={`flex items-center justify-between gap-3 rounded-[14px] p-4 text-left text-[#1E2A23] md:block md:rounded-[18px] md:px-6 md:pb-[22px] md:pt-6 ${on ? "border-2 border-[#2F4F3E] bg-[#FBF7EE] shadow-[0_16px_34px_-24px_rgba(16,32,24,.6)]" : "border border-[#D8CFBE] bg-white"} ${FOCUS}`}>
                <span className="block min-w-0">
                  <span className="block text-base font-semibold">{p.label}</span>
                  <span className="mt-0.5 block text-[13px] text-[#5A5E57] md:hidden">{p.line} · {p.perMonth.charAt(0).toLowerCase() + p.perMonth.slice(1)}</span>
                </span>
                <span className="block text-[28px] font-semibold leading-none md:mt-1.5 md:text-[44px]" style={serif}>{p.price}</span>
                <span className="mt-2 hidden text-sm text-[#5A5E57] md:block">{p.perMonth}</span>
                <span className="mt-3.5 hidden text-[15px] text-[#2F4F3E] md:block">{p.line}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section id="personal" className="mx-auto flex max-w-[1200px] scroll-mt-4 flex-col-reverse gap-10 px-5 pt-11 md:flex-row md:flex-wrap md:items-start md:gap-14 md:px-10 md:pt-[104px]">
        <form className="min-w-0 md:flex-[1_1_520px]" onSubmit={(e) => { e.preventDefault(); startCheckout(); }} noValidate>
          <h2 className={H2} style={serif}>Make it personal</h2>
          <p className="mt-3 text-[15px] text-[#4F544E] md:text-lg">Your card updates as you type.</p>

          <h3 className="mt-9 text-lg font-bold"><span className="text-[#8A6A2E]">01</span>&nbsp;&nbsp;Who's receiving this gift?</h3>
          <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
            <label className={LABEL}>Their first name<input ref={toRef} value={toName} onChange={(e) => setToName(e.target.value)} maxLength={60} autoComplete="off" placeholder="Priya" className={INPUT} /></label>
            <label className={LABEL}>Their email<input ref={emailRef} type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" placeholder="priya@example.com" className={INPUT} /></label>
          </div>

          <h3 className="mt-[34px] text-lg font-bold"><span className="text-[#8A6A2E]">02</span>&nbsp;&nbsp;Add a little note</h3>
          <div className="mt-3.5 flex flex-col gap-3.5">
            <label className={LABEL}>
              <span>Your note <span className="font-normal text-[#5A5E57]">(we wrote a start; change anything, {GIFT_MESSAGE_MAX - message.length} characters left)</span></span>
              <textarea value={message} onChange={(e) => setCustomMessage(e.target.value.slice(0, GIFT_MESSAGE_MAX))} maxLength={GIFT_MESSAGE_MAX} rows={3} className={`${INPUT} h-auto resize-y py-3 leading-normal`} />
            </label>
            <label className={LABEL}>Signed<input ref={fromRef} value={fromName} onChange={(e) => setCustomFrom(e.target.value)} maxLength={60} className={INPUT} /></label>
          </div>

          <h3 className="mt-[34px] text-lg font-bold"><span className="text-[#8A6A2E]">03</span>&nbsp;&nbsp;Choose when it arrives</h3>
          <div role="group" aria-label="Delivery" className="mt-3.5 grid gap-3 md:grid-cols-3">
            {whens.map((w) => {
              const on = w.id === delivery;
              return (
                <button key={w.id} type="button" aria-pressed={on} onClick={() => setDelivery(w.id)} className={`rounded-xl p-4 text-left text-[#1E2A23] ${on ? "border-2 border-[#2F4F3E] bg-[#FBF7EE]" : "border border-[#D8CFBE] bg-white"} ${FOCUS}`}>
                  <span className="block text-base font-bold">{w.label}</span>
                  <span className="mt-1 block text-sm leading-[1.4] text-[#4F544E]">{w.note}</span>
                </button>
              );
            })}
          </div>
          {delivery === "date" && (
            <label className={`${LABEL} mt-3.5 max-w-[260px]`}>Delivery date<input type="date" value={deliveryDate} min={tomorrow} onChange={(e) => setDeliveryDate(e.target.value)} className={INPUT} /></label>
          )}
          <p className="mt-3 text-[15px] text-[#4F544E]">{when.detail}</p>
          {problem && <p role="alert" className="mt-2 text-[15px] font-semibold text-[#8A2B1E]">{problem}</p>}

          <button type="submit" className={`mt-8 h-[62px] w-full rounded-xl border-0 text-lg font-bold ${complete ? "bg-[#2F4F3E] text-[#FBF7EE]" : "bg-[#D8CFBE] text-[#3B3F3A]"} ${FOCUS}`}>
            {complete ? giftLabel : "Add their name and email to continue"}
          </button>
          <p className="mt-3 text-center text-[15px] text-[#4F544E]">Plus sales tax at checkout. Secure payment by Stripe. A copy of the card comes to your inbox.</p>
        </form>
        <div className="min-w-0 md:sticky md:top-6 md:flex-[0_1_440px]">
          <GiftTicket toName={toName.trim()} fromName={ticketFromName} message={message} closing={closing} months={pkg.months} sealTop={when.top} sealBottom={when.bottom} code="FFOS-XXXX-XXXX" />
          <p className="mt-3.5 text-center text-sm text-[#5A5E57]">{pkg.label} for {toName.trim() || "them"}, {pkg.price} plus tax, paid once</p>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-5 pt-10 md:px-10 md:pt-24">
        <ul className="m-0 grid list-none gap-x-10 gap-y-[18px] p-0 md:grid-cols-3 md:gap-y-[22px]">
          {PROMISES.map((q) => (
            <li key={q.title} className="flex items-start gap-3 text-base leading-[1.45]">
              <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 flex-none" fill="none" stroke="#8A6A2E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="10" cy="10" r="8.5" /><path d="M6.2 10.2l2.5 2.4 5-5" /></svg>
              <span><b>{q.title}</b> {q.body}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="faq" className="mx-auto max-w-[820px] scroll-mt-6 px-5 pt-11 md:px-10 md:pt-[104px]">
        <h2 className={H2} style={serif}>Questions</h2>
        <div className="mt-5 border-t border-[#CFC5B1]">
          {FAQS.map((f) => (
            <details key={f.q} className="group border-b border-[#CFC5B1]">
              <summary className={`flex cursor-pointer list-none justify-between gap-4 py-[18px] text-base font-semibold md:text-lg [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                {f.q}<span aria-hidden="true" className="text-[#8A6A2E] transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
              </summary>
              <p className="m-0 pb-[18px] text-base leading-[1.6] text-[#4F544E]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-12 bg-[#2F4F3E] px-5 py-11 text-[#F5EFE2] md:mt-28 md:px-10 md:py-[88px]">
        <div className="mx-auto max-w-[760px] text-center">
          <h2 className="m-0 text-[30px] font-semibold leading-[1.08] tracking-[-0.015em] text-[#FBF7EE] md:text-[46px]" style={serif}>{aud.bandH}</h2>
          <p className="mx-auto mt-4 max-w-[560px] text-[17px] leading-[1.55] text-[#F5EFE2]/85 md:text-lg">{aud.bandB}</p>
          <a href="#personal" className={`mt-[30px] inline-flex h-[58px] items-center rounded-xl bg-[#FBF7EE] px-8 text-[17px] font-bold text-[#223A2D] no-underline ${FOCUS}`}>{giftLabel}</a>
          <p className="mt-[22px] text-lg italic text-[#E4D3AE]" style={serif}>As thoughtful on Christmas morning as it is useful on a Wednesday in February.</p>
          <p className="mt-8 text-sm text-[#F5EFE2]/80">
            <Link to="/redeem" className={`text-[#F5EFE2] underline underline-offset-4 ${FOCUS}`}>Redeem a gift</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/terms" className={`text-[#F5EFE2] underline underline-offset-4 ${FOCUS}`}>Terms</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/privacy" className={`text-[#F5EFE2] underline underline-offset-4 ${FOCUS}`}>Privacy</Link>
          </p>
        </div>
      </section>

      {!order && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-[#E5DCCB] bg-[#FBF7EE] px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 md:hidden">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">{giftStickyLine(pkg)}</span>
            <span className="block text-xs text-[#5A5E57]">{GIFT_PRICE_NOTE}</span>
          </span>
          <button type="button" onClick={startCheckout} className={`h-[52px] rounded-xl bg-[#2F4F3E] px-5 text-base font-bold text-[#FBF7EE] ${FOCUS}`}>
            {complete ? giftLabel : "Personalize your gift"}
          </button>
        </div>
      )}

      <Dialog open={!!order} onOpenChange={(open) => { if (!open) setOrder(null); }}>
        <DialogContent className="flex max-h-[92vh] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 overflow-y-auto rounded-lg p-0">
          <div className="border-b border-border/60 px-5 py-5">
            <DialogHeader>
              <DialogTitle className="font-serif text-2xl">{giftLabel}</DialogTitle>
              <DialogDescription className="leading-relaxed">
                For {toName.trim()}. {pkg.price} plus tax, paid once. Nothing renews.
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="px-5 py-5">
            {order && (
              <StripeEmbeddedCheckout key={JSON.stringify(order)} priceId={order.packageId} returnUrl={returnUrl} getClientSecret={getClientSecret} />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Gift;
