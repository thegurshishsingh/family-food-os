import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { useHolidayGiftVisible } from "@/hooks/useHolidayGiftVisible";

const DISMISSAL_KEY = "ffos-christmas-gift-bar-2026-dismissed";
const HEIGHT_VARIABLE = "--holiday-gift-bar-height";

const wasDismissed = () => {
  try {
    return window.localStorage.getItem(DISMISSAL_KEY) === "true";
  } catch {
    return false;
  }
};

const HolidayGiftBar = () => {
  const holidayVisible = useHolidayGiftVisible();
  const [dismissed, setDismissed] = useState(wasDismissed);
  const visible = holidayVisible && !dismissed;

  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    const previous = root.style.getPropertyValue(HEIGHT_VARIABLE);
    root.style.setProperty(HEIGHT_VARIABLE, "40px");
    return () => {
      if (previous) root.style.setProperty(HEIGHT_VARIABLE, previous);
      else root.style.removeProperty(HEIGHT_VARIABLE);
    };
  }, [visible]);

  if (!visible) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISSAL_KEY, "true");
    } catch {
      // Dismissal still works for this visit when storage is unavailable.
    }
    setDismissed(true);
  };

  return (
    <aside aria-label="Christmas gift" className="fixed inset-x-0 top-0 z-[60] flex h-10 items-center justify-center bg-holiday-gift text-primary">
      <p className="px-9 text-center text-[11px] leading-[1.2] sm:text-[13px]">
        Christmas gift: give someone easier dinners, from $15.{" "}
        <Link to="/gift" className="whitespace-nowrap font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          Give a gift
        </Link>
      </p>
      <button
        type="button"
        aria-label="Dismiss Christmas gift"
        onClick={dismiss}
        className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </aside>
  );
};

export default HolidayGiftBar;
