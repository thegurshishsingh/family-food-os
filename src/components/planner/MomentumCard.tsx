import { useEffect, useMemo, useRef } from "react";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Flame, CalendarHeart, ShieldCheck } from "lucide-react";
import { useHouseholdProgress } from "@/hooks/useHouseholdProgress";
import { MAX_STREAK_FREEZES, streakLine, type MomentumStats } from "@/lib/gamification";
import { trackEvent } from "@/lib/analytics";

const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface MomentumCardProps {
  householdId: string;
  /** Nights logged in the current plan week. */
  weekLogged: number;
  weekTotal?: number;
  /** Optional day-of-week indices (0=Mon..6=Sun) logged in the current week. */
  weekLoggedDows?: number[];
  /** Change this whenever a check-in is saved to refresh the stats. */
  refreshKey?: unknown;
  onViewRecap?: () => void;
}

/**
 * Streak and weekly rhythm summary: streak count, freeze state, and the week's 7 dots.
 */
const MomentumCard = ({
  householdId,
  weekLogged,
  weekTotal = 7,
  weekLoggedDows,
  refreshKey,
  onViewRecap,
}: MomentumCardProps) => {
  const { records, loading, stats } = useHouseholdProgress(householdId, refreshKey);

  const m: MomentumStats = useMemo(
    () => stats(weekLogged, weekTotal),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, weekLogged, weekTotal],
  );

  const lastSnapshot = useRef<string | null>(null);
  useEffect(() => {
    if (loading || m.totalCheckIns === 0) return;
    const snapshot = JSON.stringify({
      t: m.totalCheckIns,
      p: m.perfectWeeks,
      s: m.streak.current,
      f: m.streak.freezesAvailable,
    });
    if (lastSnapshot.current === snapshot) return;
    lastSnapshot.current = snapshot;
    void trackEvent("momentum_viewed", {
      household_id: householdId,
      total_check_ins: m.totalCheckIns,
      perfect_weeks: m.perfectWeeks,
      streak_current: m.streak.current,
      streak_longest: m.streak.longest,
      streak_freezes_available: m.streak.freezesAvailable,
      streak_used_freeze: m.streak.usedFreeze,
      week_logged: m.weekLogged,
      week_total: m.weekTotal,
    });
  }, [loading, m, householdId]);

  if (loading || m.totalCheckIns === 0) return null;

  const isSunday = new Date().getDay() === 0;
  const loggedDowSet = new Set(weekLoggedDows ?? []);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <Card className="glass-card border-border/40 rounded-2xl overflow-hidden">
        <CardContent className="p-5 sm:p-6 space-y-4">
          {/* Streak header */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-muted-foreground">
                Dinner streak
              </p>
              <h3 className="font-serif font-semibold text-lg text-foreground mt-1 leading-snug">
                {m.streak.current} {m.streak.current === 1 ? "night" : "nights"}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">{streakLine(m.streak)}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 rounded-full bg-muted/50 border border-border px-2.5 py-1.5">
              <Flame className={`w-4 h-4 ${m.streak.current >= 3 ? "text-primary" : "text-muted-foreground"}`} />
              <span className="text-sm font-semibold text-foreground">{m.streak.current}</span>
            </div>
          </div>

          {/* Week's 7 dots */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-muted-foreground">
                This week
              </span>
              <span className="text-xs text-muted-foreground">
                {m.weekLogged} of {m.weekTotal} logged
              </span>
            </div>
            <div className="flex items-center justify-between gap-1.5">
              {SHORT_DAYS.map((label, i) => {
                const isLogged = weekLoggedDows
                  ? loggedDowSet.has(i)
                  : i < m.weekLogged;
                return (
                  <div key={label} className="flex flex-col items-center gap-1 flex-1">
                    <div
                      className={`w-3.5 h-3.5 rounded-full ${
                        isLogged ? "bg-primary" : "bg-muted border border-border"
                      }`}
                    />
                    <span className="text-[11px] text-muted-foreground">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Streak freeze status */}
          <div className="flex items-start gap-2 rounded-xl bg-muted/40 px-3 py-2.5">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-snug">
              {m.streak.usedFreezeLastNight
                ? `Streak freeze used last night. ${m.streak.freezesAvailable} of ${MAX_STREAK_FREEZES} left.`
                : m.streak.freezesAvailable > 0
                  ? `${m.streak.freezesAvailable} of ${MAX_STREAK_FREEZES} streak ${m.streak.freezesAvailable === 1 ? "freeze" : "freezes"} ready. One is used automatically if you miss a night.`
                  : "No streak freezes left right now. Log 7 nights to earn one back."}
            </p>
          </div>

          {/* Sunday ritual */}
          {isSunday && onViewRecap && (
            <button
              onClick={() => {
                void trackEvent("momentum_recap_clicked", {
                  household_id: householdId,
                  total_check_ins: m.totalCheckIns,
                  week_logged: m.weekLogged,
                });
                onViewRecap();
              }}
              className="w-full min-h-[48px] rounded-xl bg-primary text-primary-foreground text-sm font-medium inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
            >
              <CalendarHeart className="w-4 h-4" />
              Your week in dinners is ready
            </button>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default MomentumCard;
