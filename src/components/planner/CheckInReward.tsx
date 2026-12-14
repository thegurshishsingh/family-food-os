import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Check, Flame, Heart, BatteryLow, RotateCcw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  crossedStreakMilestone,
  streakLine,
  type StreakResult,
} from "@/lib/gamification";
import { trackEvent } from "@/lib/analytics";

const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface CheckInRewardProps {
  /** Streak state after this check-in. */
  streak: StreakResult;
  /** Streak value before this check-in, for milestone detection (3, 7, 14, 30). */
  previousStreak: number;
  /** Primary sentence describing what changed (reshuffle, favourites, lighter weeknights, etc.). */
  changeLine: string;
  /** Optional second sentence, e.g. "Tomorrow: 15-min garlic pasta." */
  tomorrowLine?: string | null;
  /** Which days of the week (0=Mon..6=Sun) are logged. */
  weekLoggedDows?: number[];
  /** Fallback count when exact day indices are unavailable. */
  weekLogged: number;
  weekTotal?: number;
  /** Optional follow-ups shown after "Cooked it". */
  showCookFollowUps?: boolean;
  followUpApplied?: "loved" | "too_hard" | null;
  followUpSaving?: boolean;
  onFollowUp?: (choice: "loved" | "too_hard") => void;
  /** Optional Undo button when an automatic reshuffle ran. */
  canUndoReshuffle?: boolean;
  undoingReshuffle?: boolean;
  onUndoReshuffle?: () => void;
  /** The answer just logged, shown with a link to change it. */
  answerLabel?: string | null;
  onChangeAnswer?: () => void;
}

/**
 * Immediate post-check-in payoff card.
 * Leads with what changed, offers optional follow-ups or reshuffle Undo,
 * then shows the plain streak line and the week's 7 dots.
 */
const CheckInReward = ({
  streak,
  previousStreak,
  changeLine,
  tomorrowLine,
  weekLoggedDows,
  weekLogged,
  weekTotal = 7,
  showCookFollowUps = false,
  followUpApplied = null,
  followUpSaving = false,
  onFollowUp,
  canUndoReshuffle = false,
  undoingReshuffle = false,
  onUndoReshuffle,
  answerLabel = null,
  onChangeAnswer,
}: CheckInRewardProps) => {
  const milestone = crossedStreakMilestone(previousStreak, streak.current);
  const loggedDowSet = new Set(weekLoggedDows ?? []);

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    void trackEvent("check_in_reward_shown", {
      streak_current: streak.current,
      streak_longest: streak.longest,
      streak_freezes_available: streak.freezesAvailable,
      streak_used_freeze: streak.usedFreeze,
      previous_streak: previousStreak,
      streak_milestone: milestone,
      week_logged: weekLogged,
      week_total: weekTotal,
    });
  }, [milestone, previousStreak, streak, weekLogged, weekTotal]);

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <Card className="relative overflow-hidden bg-primary/[0.04] border-primary/15">
        <CardContent className="relative p-5 sm:p-6 space-y-4">
          {/* What changed */}
          <div className="flex items-start gap-3">
            <motion.div
              initial={milestone ? { scale: 0.85 } : { scale: 0.95 }}
              animate={milestone ? { scale: [0.95, 1.08, 1] } : { scale: 1 }}
              transition={{ duration: milestone ? 0.55 : 0.25, ease: "easeOut" }}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                milestone ? "bg-primary/15 ring-2 ring-primary/30" : "bg-primary/10"
              }`}
            >
              {milestone ? (
                <Flame className="w-4 h-4 text-primary" />
              ) : (
                <Check className="w-4 h-4 text-primary" />
              )}
            </motion.div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-serif font-semibold text-base text-foreground leading-snug">
                {changeLine}
              </p>
              {tomorrowLine && (
                <p className="text-sm text-muted-foreground leading-snug">
                  {tomorrowLine}
                </p>
              )}
              {milestone && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.35, delay: 0.1 }}
                  className="text-xs font-medium text-primary pt-0.5"
                >
                  {milestone} nights logged in a row.
                </motion.p>
              )}
            </div>
          </div>

          {/* Optional Undo for automatic reshuffle */}
          {canUndoReshuffle && onUndoReshuffle && (
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onUndoReshuffle}
                disabled={undoingReshuffle}
                className="rounded-xl gap-1.5 text-xs h-9"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {undoingReshuffle ? "Undoing..." : "Undo reshuffle"}
              </Button>
            </div>
          )}

          {/* Optional follow-ups after Cooked it */}
          {showCookFollowUps && !followUpApplied && onFollowUp && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground mr-1">Optional:</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={followUpSaving}
                onClick={() => onFollowUp("loved")}
                className="rounded-xl gap-1.5 text-xs h-9"
              >
                <Heart className="w-3.5 h-3.5" />
                Loved it
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={followUpSaving}
                onClick={() => onFollowUp("too_hard")}
                className="rounded-xl gap-1.5 text-xs h-9"
              >
                <BatteryLow className="w-3.5 h-3.5" />
                Too much work
              </Button>
            </div>
          )}

          {answerLabel && onChangeAnswer && (
            <p className="text-xs text-muted-foreground">
              Logged as {answerLabel.toLowerCase()}.{" "}
              <button
                type="button"
                onClick={onChangeAnswer}
                className="font-medium text-primary hover:underline underline-offset-2"
              >
                Change
              </button>
            </p>
          )}

          {/* Plain streak line + week's 7 dots */}
          <div className="pt-2 border-t border-border/50 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-foreground">
                {streakLine(streak)}
              </p>
              <span className="text-xs text-muted-foreground shrink-0">
                {weekLogged} of {weekTotal} this week
              </span>
            </div>
            <div className="flex items-center justify-between gap-1.5">
              {SHORT_DAYS.map((label, i) => {
                const isLogged = weekLoggedDows
                  ? loggedDowSet.has(i)
                  : i < weekLogged;
                return (
                  <div key={label} className="flex flex-col items-center gap-1 flex-1">
                    <div
                      className={`w-3 h-3 rounded-full transition-colors ${
                        isLogged ? "bg-primary" : "bg-muted border border-border"
                      }`}
                    />
                    <span className="text-[11px] text-muted-foreground">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default CheckInReward;
