import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  computeRetentionSummary,
  type RawRetentionData,
} from "@/lib/retentionMetrics";

function formatMinutes(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = Math.round(minutes % 60);
  return rem > 0 ? `${hours} h ${rem} min` : `${hours} h`;
}

const RetentionSection = () => {
  const [raw, setRaw] = useState<RawRetentionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [studyOnly, setStudyOnly] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("get_admin_retention_data");
    if (rpcError) {
      setError(rpcError.message);
      setLoading(false);
      return;
    }
    setRaw((data as unknown as RawRetentionData) ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    if (!raw) return null;
    return computeRetentionSummary(raw, { studyOnly, days: 14 });
  }, [raw, studyOnly]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-serif font-semibold text-foreground">Retention</h2>
          <p className="text-xs text-muted-foreground">
            Computed from evening check-ins by dinner date in each household's local time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/30 p-0.5">
            <button
              type="button"
              onClick={() => setStudyOnly(false)}
              className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
                !studyOnly
                  ? "bg-background text-foreground font-medium shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Everyone
            </button>
            <button
              type="button"
              onClick={() => setStudyOnly(true)}
              className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
                studyOnly
                  ? "bg-background text-foreground font-medium shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Study families only
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Card>
          <CardContent className="py-4 text-sm text-destructive">{error}</CardContent>
        </Card>
      )}

      {summary && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <MetricTile label="Current families today" value={summary.today.currentFamilies} />
            <MetricTile label="New today" value={summary.today.newFamilies} />
            <MetricTile label="Returning after a gap" value={summary.today.returningFamilies} />
            <MetricTile label="Gone quiet" value={summary.today.goneQuietFamilies} />
            <MetricTile
              label="Median time to first plan"
              value={formatMinutes(summary.medianMinutesToFirstPlan)}
            />
            <MetricTile label="Second-week plans" value={summary.secondWeekPlanCount} />
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">Last 14 days</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                      <th className="text-left font-medium px-4 py-2.5">Date</th>
                      <th className="text-right font-medium px-3 py-2.5">Current</th>
                      <th className="text-right font-medium px-3 py-2.5">New</th>
                      <th className="text-right font-medium px-3 py-2.5">Returning</th>
                      <th className="text-right font-medium px-3 py-2.5">Gone quiet</th>
                      <th className="text-right font-medium px-3 py-2.5">Check-ins</th>
                      <th className="text-right font-medium px-3 py-2.5">Reshuffles</th>
                      <th className="text-right font-medium px-4 py-2.5">Freezes used</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.daily.map((row) => (
                      <tr key={row.date} className="border-b border-border/50 last:border-b-0">
                        <td className="px-4 py-2 font-mono text-foreground">{row.date}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">{row.currentFamilies}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.newFamilies}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.returningFamilies}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{row.goneQuietFamilies}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.checkIns}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.reshuffles}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{row.streakFreezesUsed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">
                Time to first plan ({summary.timeToFirstPlan.length} households)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {summary.timeToFirstPlan.length === 0 ? (
                <p className="px-4 pb-4 text-xs text-muted-foreground">
                  No first-plan events recorded yet for this filter.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                        <th className="text-left font-medium px-4 py-2.5">Household</th>
                        <th className="text-left font-medium px-3 py-2.5">Group</th>
                        <th className="text-right font-medium px-4 py-2.5">Minutes to first plan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.timeToFirstPlan.map((entry) => (
                        <tr key={entry.householdId} className="border-b border-border/50 last:border-b-0">
                          <td className="px-4 py-2 text-foreground">{entry.label}</td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {entry.isStudyFamily ? "Study family" : "General"}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {formatMinutes(entry.minutes)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
};

const MetricTile = ({ label, value }: { label: string; value: number | string }) => (
  <Card>
    <CardContent className="p-3.5 space-y-1">
      <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
      <p className="text-xl font-semibold tabular-nums text-foreground">{value}</p>
    </CardContent>
  </Card>
);

export default RetentionSection;