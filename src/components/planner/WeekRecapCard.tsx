import { CalendarDays, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { WeekRecap } from "@/lib/weekRecap";

const WEEKDAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

export default function WeekRecapCard({ recap, nextWeekReady, generating, onPlan, onView, onDismiss }: {
  recap: WeekRecap; nextWeekReady: boolean; generating: boolean;
  onPlan: () => void; onView: () => void; onDismiss: () => void;
}) {
  return <Card className="mb-4 border-border/50 bg-card/80 backdrop-blur-sm">
    <CardContent className="p-5">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-serif text-lg font-semibold text-foreground">Your week in dinners</h2>
        <Button variant="link" size="sm" onClick={onDismiss}>Dismiss</Button>
      </div>
      <p className="text-sm text-foreground">{recap.logged} of {recap.planned} dinners logged</p>
      {Object.keys(recap.breakdown).length > 0 && <p className="mt-1 text-sm text-muted-foreground">{["cooked", "leftovers", "ordered in", "ate out", "skipped"].filter(k => recap.breakdown[k]).map(k => `${recap.breakdown[k]} ${k}`).join(" · ")}</p>}
      {recap.loved.length > 0 && <div className="mt-4"><h3 className="text-sm font-medium text-foreground">Loved this week</h3><p className="text-sm text-muted-foreground">{recap.loved.join(" · ")}</p></div>}
      {recap.pattern && <div className="mt-4"><h3 className="text-sm font-medium text-foreground">The night that keeps breaking</h3><p className="text-sm text-muted-foreground">{WEEKDAYS[recap.pattern.dayOfWeek]} have been hard in {recap.pattern.weeks} of your last 3 planned weeks.</p></div>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {nextWeekReady ? <><p className="text-sm text-foreground">Next week is ready</p><Button variant="link" size="sm" onClick={onView}>View it</Button></> : <Button onClick={onPlan} disabled={generating} className="gap-2">{generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}{generating ? "Creating your plan…" : "Plan next week from this"}</Button>}
      </div>
    </CardContent>
  </Card>;
}