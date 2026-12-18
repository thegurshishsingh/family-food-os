import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { HelpCircle } from "lucide-react";
import { IconTile } from "./primitives";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQS: { question: string; answer: string; privacyLink?: boolean }[] = [
  {
    question: "How does the weekly plan get created?",
    answer:
      "You answer a few quick questions about your household — who's picky, any allergies, your weekly budget, and how much energy you have for cooking. Our AI then builds a realistic 7-day plan mixing cook nights, leftovers, takeout, and dine-out evenings based on your actual life, not a fantasy version of it.",
  },
  {
    question: "What if I don't like a meal in the plan?",
    answer:
      "Tap any day and swap it out. You can browse alternatives that fit the same slot, or let the system suggest something based on what your family has loved before. Your grocery list updates automatically the moment you make a change.",
  },
  {
    question: "What if our plans change midweek?",
    answer:
      "Swap any dinner for something quicker and your grocery list updates to match. If you end up ordering in or skipping a night you planned to cook, say so in that night's check-in and that dinner moves to your next cook night, or to next week if none is left, so the food you bought doesn't go to waste.",
  },
  {
    question: "How does the grocery list work?",
    answer:
      "Your list is auto-generated from your weekly plan and grouped by category — produce, protein, dairy, pantry, frozen, snacks, and household. Shared ingredients are combined, you can check items off as you shop, and if you swap a meal, the list updates automatically.",
  },
  {
    question: "Do I need to download an app?",
    answer:
      "No. Family Food OS works in your phone's browser, and you can add it to your home screen so it opens like an app.",
  },
  {
    question: "Can I plan for different schedules each week?",
    answer:
      "Yes. Before each week's plan is created, the weekly setup asks what kind of week you're having — like guests visiting, solo parenting, sports week, sick week, or a chaotic week — along with how busy it is and which nights you want for ordering in, eating out, or leftovers. Your plan is built around that week's reality.",
  },
  {
    question: "What happens after dinner?",
    answer:
      "A quick evening check-in takes a few seconds. Tap what actually happened — like Cooked it, Loved it, Too much work, or Ordered instead — and the system remembers. Over time it uses your feedback to suggest better meals and surfaces weekly insights from your recent check-ins.",
  },
  {
    question: "What happens at the end of the week?",
    answer:
      "You get a short recap of what really happened: what you cooked, what became leftovers and what you ordered. Next week's plan starts from what worked.",
  },
  {
    question: "Is there a free version?",
    answer:
      "Every new family gets 14 days free to try the full app. You add your card after seeing your first weekly plan, and nothing is charged for 14 days. After that, it's $7.99 a month or $59 a year, plus tax. Families who start checkout by January 31, 2027 lock in a founding-family rate of $4.99 a month or $39 a year, plus tax. Cancel any time before your trial ends and you won't be charged — and we'll remind you before your first charge.",
  },
  {
    question: "How is my family's information used?",
    answer:
      "To plan your family's dinners, build your grocery list, and send the reminders and emails you choose. Your family's data is never sold.",
    privacyLink: true,
  },
];

const FAQSection = () => {
  const { fadeUp, viewport, initialState } = useScrollReveal();

  return (
    <section id="faq" className="py-16 md:py-24 px-4 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[400px] rounded-full bg-gradient-to-r from-sage/5 via-primary/5 to-sky/5 blur-3xl" />
      </div>

      <div className="container max-w-3xl relative z-10">
        <motion.div
          className="text-center mb-10 md:mb-14"
          initial={initialState}
          whileInView="visible"
          viewport={viewport}
          variants={fadeUp}
          custom={0}
        >
          <IconTile size="xl" gradient="from-primary/15 to-sage/10" className="mb-4">
            <HelpCircle className="w-6 h-6 text-primary" />
          </IconTile>
          <h2 className="text-3xl md:text-5xl font-serif font-semibold text-foreground mb-3 tracking-tight leading-[1.1]">
            Questions, answered
          </h2>
          <p className="text-muted-foreground/80 text-base md:text-lg max-w-md mx-auto leading-relaxed">
            Everything you need to know about planning, swapping, and shopping.
          </p>
        </motion.div>

        <motion.div
          initial={initialState}
          whileInView="visible"
          viewport={viewport}
          variants={fadeUp}
          custom={1}
        >
          <Accordion type="single" collapsible className="space-y-3">
            {FAQS.map((faq, i) => (
              <AccordionItem
                key={i}
                value={`item-${i}`}
                className="rounded-2xl border border-border/60 bg-card/40 backdrop-blur-sm px-5 md:px-6 overflow-hidden data-[state=open]:shadow-lg transition-shadow"
              >
                <AccordionTrigger className="text-left text-[15px] md:text-base font-semibold text-foreground py-4 hover:no-underline [&[data-state=open]>svg]:rotate-180">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-sm md:text-[15px] text-muted-foreground/85 leading-relaxed pb-5">
                  {faq.answer}
                  {faq.privacyLink && (
                    <>
                      {" "}See our{" "}
                      <Link to="/privacy" className="text-primary underline underline-offset-2">privacy policy</Link>.
                    </>
                  )}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </motion.div>
      </div>
    </section>
  );
};

export { FAQS };
export default FAQSection;
