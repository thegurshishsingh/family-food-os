import { useRef, useState } from "react";
import { ArrowLeftRight, Check, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { PLANNED_MEAL, SWAP_OPTIONS, groceryChanges, mealDetail, type SampleMeal } from "./sampleSwap";

const EYEBROW = "text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground";

/** Local-only state for the homepage sample swap. */
export function useTonightDinner() {
  const [meal, setMeal] = useState<SampleMeal>(PLANNED_MEAL);
  const [dialog, setDialog] = useState<"closed" | "change" | "updated">("closed");
  const trigger = useRef<HTMLElement | null>(null);

  return {
    meal,
    dialog,
    openChange: (from: HTMLElement) => { trigger.current = from; setDialog("change"); },
    pick: (option: SampleMeal) => { setMeal(option); setDialog("updated"); },
    undo: () => { setMeal(PLANNED_MEAL); setDialog("closed"); },
    close: () => setDialog("closed"),
    viewGroceries: () => {
      setDialog("closed");
      // After the dialog has closed and focus is back on the swap button.
      window.setTimeout(() => document.getElementById("groceries")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
    },
    restoreFocus: (event: Event) => {
      event.preventDefault();
      trigger.current?.focus({ preventScroll: true });
    },
  };
}

type TonightDinnerState = ReturnType<typeof useTonightDinner>;

/** The zoom card: tonight's dinner with a round swap button. */
export function TonightDinnerCard({ state, className }: { state: TonightDinnerState; className?: string }) {
  return (
    <div
      className={cn(
        "rounded-2xl bg-card border border-border/50 px-3.5 py-3 shadow-[0_18px_40px_-16px_hsl(var(--foreground)/0.35)]",
        className,
      )}
    >
      <div className="flex items-center gap-1.5">
        <Utensils className="w-3.5 h-3.5 shrink-0 text-primary" strokeWidth={2.2} aria-hidden="true" />
        <span className="text-[11px] font-medium text-muted-foreground">Tonight's dinner</span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight text-foreground">{state.meal.name}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{mealDetail(state.meal)}</p>
        </div>
        <button
          type="button"
          aria-label="Swap tonight's dinner"
          onClick={(event) => state.openChange(event.currentTarget)}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** The "Change dinner" and "Sample week updated" pop-ups. Render once per page. */
export function TonightDinnerDialogs({ state }: { state: TonightDinnerState }) {
  const { meal } = state;
  const changes = groceryChanges(PLANNED_MEAL, meal);

  return (
    <>
      <Dialog open={state.dialog === "change"} onOpenChange={(open) => !open && state.close()}>
        <DialogContent className="max-w-md" onCloseAutoFocus={state.restoreFocus}>
          <DialogHeader className="text-left">
            <p className={EYEBROW}>Sample week · Wednesday</p>
            <DialogTitle className="font-serif text-2xl">Change dinner</DialogTitle>
            <DialogDescription>
              Practice ran late? Swap tonight's dinner for something quicker. The rest of your week stays put.
            </DialogDescription>
          </DialogHeader>

          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">On the plan</p>
            <div className="rounded-xl border border-border/60 bg-muted/40 px-4 py-3">
              <p className="text-sm font-semibold text-foreground">{PLANNED_MEAL.name}</p>
              <p className="text-xs text-muted-foreground">{mealDetail(PLANNED_MEAL)}</p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Swap for</p>
            <ul className="space-y-2">
              {SWAP_OPTIONS.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => state.pick(option)}
                    aria-label={`Swap for ${option.name}`}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/60 bg-card px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-foreground">{option.name}</span>
                      <span className="block text-xs text-muted-foreground">{option.minutes} min · Cook</span>
                    </span>
                    <ArrowLeftRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <Button variant="link" className="mx-auto h-auto p-0 text-sm" onClick={state.close}>
            Keep tomato basil pasta
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={state.dialog === "updated"} onOpenChange={(open) => !open && state.close()}>
        <DialogContent className="max-w-md" onCloseAutoFocus={state.restoreFocus}>
          <DialogHeader className="text-left">
            <p className={EYEBROW}>Sample week updated</p>
            <DialogTitle className="font-serif text-2xl">{meal.tonightTitle}</DialogTitle>
            <DialogDescription>
              Your grocery list swaps the pasta ingredients for tonight's. The rest of your week stays the same.
            </DialogDescription>
          </DialogHeader>

          <p className="flex items-start gap-2 rounded-xl border border-border/60 bg-muted/40 px-4 py-3 text-sm text-foreground">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Wednesday's dinner · <span className="font-semibold">{meal.name}</span> · {mealDetail(meal)}
            </span>
          </p>

          <table className="w-full text-sm">
            <caption className="mb-2 text-left text-xs font-medium text-muted-foreground">Grocery list</caption>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="w-1/2 pb-1.5 pr-3 font-medium">Removed</th>
                <th scope="col" className="w-1/2 pb-1.5 font-medium">Added</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.max(changes.removed.length, changes.added.length) }, (_, row) => (
                <tr key={row} className="border-t border-border/60 align-top">
                  <td className="py-1.5 pr-3 text-muted-foreground">
                    {changes.removed[row] && (
                      <s>{changes.removed[row].name} {changes.removed[row].quantity}</s>
                    )}
                  </td>
                  <td className="py-1.5 text-foreground">
                    {changes.added[row] && `${changes.added[row].name} ${changes.added[row].quantity}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={state.undo}>Undo</Button>
            <Button variant="outline" onClick={state.viewGroceries}>View grocery list</Button>
            <Button onClick={state.close}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Card plus pop-ups in one piece (used on its own in tests). */
export default function TonightDinnerSample({ className }: { className?: string }) {
  const state = useTonightDinner();
  return (
    <>
      <TonightDinnerCard state={state} className={className} />
      <TonightDinnerDialogs state={state} />
    </>
  );
}
