import { CalendarDays, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { OneTapPlanCase } from "@/lib/nextWeekOneTap";

interface Props {
  planCase: OneTapPlanCase;
  todayDow: number;
  generating: boolean;
  onPlan: () => void;
  onAdjust: () => void;
}

export default function NextWeekOneTapCard({ planCase, todayDow, generating, onPlan, onAdjust }: Props) {
  const upcoming = planCase === "upcoming_week";
  return (
    <Card className="mb-4 border-border/50 bg-card/80 backdrop-blur-sm">
      <CardContent className="p-5">
        <h2 className="font-serif text-lg font-semibold text-foreground">
          {upcoming ? "Next week is ready to plan" : "Your new week is ready to plan"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {upcoming
            ? "We'll use what your family liked this week. One tap, and Monday is decided."
            : "We'll use what your family liked. One tap, and the rest of this week is decided."}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={onPlan} disabled={generating} className="gap-2">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
            {generating ? "Creating your plan…" : upcoming ? "Plan next week" : todayDow === 0 ? "Plan this week" : "Plan the rest of this week"}
          </Button>
          <Button variant="link" size="sm" onClick={onAdjust} disabled={generating}>Adjust first</Button>
        </div>
      </CardContent>
    </Card>
  );
}