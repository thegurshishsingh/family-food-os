import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowRight, ChefHat } from "lucide-react";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { FINAL_CTA_TRUST_ROW, PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL, SIGNUP_OPEN } from "@/config/launch";
import { foundingOfferLine } from "./heroContent";

const FinalCTA = () => {
  const { fadeUp, viewport, initialState } = useScrollReveal();
  const foundingLine = foundingOfferLine(SIGNUP_OPEN);

  return (
    <section className="py-16 md:py-28 px-4 relative overflow-hidden">
      <div className="container max-w-3xl relative z-10">
        <motion.div
          className="text-center"
          initial={initialState}
          whileInView="visible"
          viewport={viewport}
          variants={fadeUp}
          custom={0}
        >
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10 mb-6">
            <ChefHat className="w-7 h-7 text-primary" />
          </div>
          <h2 className="text-4xl md:text-6xl font-serif font-semibold text-foreground mb-4 leading-[1.05] tracking-tight">
            Tonight's dinner?
            <br />
            <span className="text-primary">Already handled.</span>
          </h2>
          <p className="text-foreground/80 text-base md:text-lg max-w-md mx-auto mb-8 leading-relaxed">
            Tell us about your week and let the system plan dinner around it.
          </p>
          <Button size="lg" className="w-full sm:w-auto max-w-full px-6 sm:px-10 h-14 rounded-xl text-base sm:text-lg whitespace-normal" asChild>
            <Link to={PRIMARY_CTA_HREF} className="inline-flex items-center justify-center gap-2 text-center">
              {PRIMARY_CTA_LABEL} <ArrowRight className="w-5 h-5 shrink-0" />
            </Link>
          </Button>


          {/* Trust row */}
          <div className="mt-8 flex items-center justify-center">
            <p className="text-xs text-foreground/80">
              {FINAL_CTA_TRUST_ROW}
            </p>
          </div>
          {foundingLine && <p className="mt-2 text-xs text-foreground/80">{foundingLine}</p>}

          <p className="text-xs text-foreground/80 mt-6">
            Questions? Reach us at{" "}
            <a href="mailto:hello@familyfoodos.com" className="text-primary hover:text-primary underline underline-offset-2 transition-colors">
              hello@familyfoodos.com
            </a>
            {" "}— we're parents too, we get it.
          </p>
        </motion.div>
      </div>
    </section>
  );
};

export default FinalCTA;
