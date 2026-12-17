import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { ArrowRight, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PRIMARY_CTA_HREF, PRIMARY_CTA_LABEL } from "@/config/launch";

export const HOW_IT_WORKS_STEP_MS = 6000;

export const HOW_IT_WORKS_STEPS = [
  {
    cards: [
      { line: "Wednesday · Cook", dish: "Tomato basil pasta" },
      { line: "Thursday · Leftovers", dish: "Pasta leftovers" },
    ],
    title: "Plan for the week you have.",
    body: "Two adults, two kids, and practice on Thursday. Cook extra pasta on Wednesday and save half for the night you get home late.",
  },
  {
    cards: [
      { line: "Wednesday · Ordered in", dish: "Takeout noodles" },
      { line: "Thursday · Cook", dish: "Tomato basil pasta" },
    ],
    title: "Practice ran late? Order in.",
    body: "Tap Ordered in at check-in and the pasta you didn't cook moves to your next cook night, Thursday, so the food you bought doesn't go to waste.",
  },
  {
    cards: [
      { line: "Tuesday · Cook", dish: "Tomato basil pasta" },
      { line: "Wednesday · Leftovers", dish: "Pasta leftovers" },
    ],
    title: "Next week starts here.",
    body: "Check in with what really happened. Your Sunday recap shows what you cooked, what became leftovers and what you ordered, and next week's plan starts from what worked.",
  },
];

interface HowItWorksDialogProps {
  /** Control the dialog from outside, so several triggers can open the same walkthrough. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Replace the default "See how it works" button; pass null to render no trigger. */
  trigger?: ReactNode;
}

const HowItWorksDialog = ({ open: controlledOpen, onOpenChange: onControlledChange, trigger }: HowItWorksDialogProps = {}) => {
  const reducedMotion = useReducedMotion();
  const returnFocus = useRef<HTMLElement | null>(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [wasOpen, setWasOpen] = useState(open);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const last = HOW_IT_WORKS_STEPS.length - 1;
  const current = HOW_IT_WORKS_STEPS[step];
  const autoAdvance = open && playing && !reducedMotion && step < last;

  useEffect(() => {
    if (!autoAdvance) return;
    const timer = window.setTimeout(() => setStep((value) => Math.min(value + 1, last)), HOW_IT_WORKS_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [autoAdvance, step, last]);

  // Every opening starts at step 1, whichever trigger opened it.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setStep(0); setPlaying(true); }
  }

  const onOpenChange = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onControlledChange?.(next);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger === undefined ? (
        <DialogTrigger asChild>
            <Button variant="ghost" size="lg" className="h-12 gap-2.5 rounded-xl px-3 text-base font-medium text-foreground/80 hover:bg-primary/5 hover:text-foreground">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary" aria-hidden="true">
                <Play className="h-3.5 w-3.5 translate-x-px fill-current" />
              </span>
              See how it works
            </Button>
        </DialogTrigger>
      ) : trigger !== null ? (
        <DialogTrigger asChild>{trigger}</DialogTrigger>
      ) : null}
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={() => {
          if (trigger === null) returnFocus.current = document.activeElement as HTMLElement;
        }}
        onCloseAutoFocus={(event) => {
          if (trigger === null && returnFocus.current?.isConnected) {
            event.preventDefault();
            returnFocus.current.focus();
          }
        }}
      >
        <div aria-live="polite" className="space-y-4">
          <div className="space-y-2 rounded-2xl bg-gradient-to-br from-sage/25 via-primary/10 to-background p-4 pt-8">
            {current.cards.map((card) => (
              <div key={card.line} className="rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
                <p className="text-xs text-muted-foreground">{card.line}</p>
                <p className="text-sm font-bold text-foreground">{card.dish}</p>
              </div>
            ))}
          </div>
          <p className="sr-only">Step {step + 1} of {HOW_IT_WORKS_STEPS.length}</p>
          <DialogTitle className="font-serif text-2xl leading-tight">{current.title}</DialogTitle>
          <DialogDescription className="min-h-[5rem] text-sm leading-relaxed">{current.body}</DialogDescription>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {!reducedMotion && (
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9 rounded-full"
                aria-label={playing ? "Pause" : "Play"}
                onClick={() => setPlaying((value) => !value)}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </Button>
            )}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {HOW_IT_WORKS_STEPS.map((item, index) => (
                <span
                  key={item.title}
                  data-active={index === step}
                  className={`h-1 w-6 rounded-full transition-colors motion-reduce:transition-none ${index === step ? "bg-primary" : "bg-border"}`}
                />
              ))}
            </div>
          </div>
          {step < last ? (
            <Button onClick={() => setStep(step + 1)}>Next</Button>
          ) : (
            <Button asChild>
              <Link to={PRIMARY_CTA_HREF}>{PRIMARY_CTA_LABEL} <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default HowItWorksDialog;
