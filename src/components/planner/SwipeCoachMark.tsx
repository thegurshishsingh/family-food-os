import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Shuffle, X, ChevronLeft, Hand, ArrowUpDown, GripVertical, Eye } from "lucide-react";
import {
  COACH_MARK_KEY,
  COACH_GESTURE_EVENT,
  hasCompletedAllCoachGestures,
} from "@/lib/coachMarks";

interface SwipeCoachMarkProps {
  show: boolean;
}

function detectTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "ontouchstart" in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia("(pointer: coarse)").matches
  );
}

const SwipeCoachMark = ({ show }: SwipeCoachMarkProps) => {
  const [visible, setVisible] = useState(false);
  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    setIsTouch(detectTouchDevice());
  }, []);

  useEffect(() => {
    if (!show) return;
    const seen = localStorage.getItem(COACH_MARK_KEY);
    if (seen) return;
    if (hasCompletedAllCoachGestures()) {
      localStorage.setItem(COACH_MARK_KEY, "true");
      return;
    }
    const timer = setTimeout(() => setVisible(true), 800);
    return () => clearTimeout(timer);
  }, [show]);

  // Auto-dismiss once both gestures have been performed
  useEffect(() => {
    if (!visible) return;
    const onGesture = () => {
      if (hasCompletedAllCoachGestures()) {
        setVisible(false);
        localStorage.setItem(COACH_MARK_KEY, "true");
      }
    };
    window.addEventListener(COACH_GESTURE_EVENT, onGesture);
    return () => window.removeEventListener(COACH_GESTURE_EVENT, onGesture);
  }, [visible]);

  const dismiss = () => {
    setVisible(false);
    localStorage.setItem(COACH_MARK_KEY, "true");
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ type: "spring", stiffness: 300, damping: 25 }}
          className="relative bg-foreground text-background rounded-xl px-4 py-3 mx-1 mb-3 shadow-lg"
        >
          {/* Arrow pointing down */}
          <div className="absolute -bottom-1.5 left-8 w-3 h-3 bg-foreground rotate-45 rounded-sm" />

          <button
            onClick={dismiss}
            className="absolute top-2 right-2 p-1 rounded-full hover:bg-background/20 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <p className="text-xs font-semibold mb-2.5">{isTouch ? "Quick gestures" : "Quick tips"}</p>

          {isTouch ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5 text-accent shrink-0">
                  <ChevronLeft className="w-3.5 h-3.5 animate-pulse" />
                  <ChevronLeft className="w-3.5 h-3.5 animate-pulse -ml-2" />
                </div>
                <div className="flex items-center gap-1.5">
                  <Shuffle className="w-3.5 h-3.5 text-accent" />
                  <span className="text-[11px]">Swipe left to swap</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Hand className="w-3.5 h-3.5 text-primary-foreground shrink-0" />
                <span className="text-[11px]">Hold to view nutrition, ingredients & instructions</span>
              </div>
              <div className="flex items-center gap-2">
                <ArrowUpDown className="w-3.5 h-3.5 text-primary-foreground shrink-0" />
                <span className="text-[11px]">Tap the arrows to reorder meals</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Shuffle className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="text-[11px]">Click Swap on any day to replace a meal</span>
              </div>
              <div className="flex items-center gap-2">
                <Eye className="w-3.5 h-3.5 text-primary-foreground shrink-0" />
                <span className="text-[11px]">Click a meal to view recipe, ingredients & nutrition</span>
              </div>
              <div className="flex items-center gap-2">
                <GripVertical className="w-3.5 h-3.5 text-primary-foreground shrink-0" />
                <span className="text-[11px]">Drag the grip handle on the left to reorder days</span>
              </div>
            </div>
          )}

          <button
            onClick={dismiss}
            className="mt-2.5 text-[11px] font-medium text-background/60 hover:text-background/90 transition-colors"
          >
            Got it
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SwipeCoachMark;
