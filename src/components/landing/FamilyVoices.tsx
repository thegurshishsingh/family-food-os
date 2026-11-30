import { motion } from "framer-motion";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { Heart } from "lucide-react";
import { IconTile } from "./primitives";

const FamilyVoices = () => {
  const { fadeUp, viewport, initialState } = useScrollReveal();

  return (
    <section className="py-16 md:py-24 px-4 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[300px] rounded-full bg-gradient-to-b from-primary/5 via-sage/4 to-transparent blur-3xl" />
      </div>

      <div className="container max-w-3xl relative z-10">
        <motion.div
          className="text-center mb-8 md:mb-10"
          initial={initialState}
          whileInView="visible"
          viewport={viewport}
          variants={fadeUp}
          custom={0}
        >
          <IconTile size="xl" gradient="from-primary/15 to-sage/10" className="mb-4">
            <Heart className="w-6 h-6 text-primary" />
          </IconTile>
          <h2 className="text-3xl md:text-5xl font-serif font-semibold text-foreground tracking-tight leading-[1.1]">
            Why we built this
          </h2>
        </motion.div>

        <motion.div
          initial={initialState}
          whileInView="visible"
          viewport={viewport}
          variants={fadeUp}
          custom={1}
          className="relative p-7 sm:p-10 md:p-12 rounded-3xl glass-card"
        >
          <div className="space-y-5 text-base md:text-lg text-foreground/85 leading-relaxed max-w-2xl mx-auto">
            <p>
              When we became parents, we were juggling our son, work, and what was left of a personal life. There was no room to figure out dinner.
            </p>
            <p>
              The meal planners out there hand you seven recipes and assume every week looks the same. Ours never did. One of us would be traveling. Family would be visiting. Some nights we ordered in, and some weeks everyone was sick.
            </p>
            <p>
              We needed something that could keep up with us and adapt to our life. So we built Family Food OS to ask about your real week first, and then plan dinner around it.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-border/40 max-w-2xl mx-auto">
            <p className="font-serif text-lg md:text-xl font-medium text-foreground">
              Mandeep and Isabelle
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default FamilyVoices;
