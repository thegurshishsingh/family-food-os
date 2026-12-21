import { useEffect, useState } from "react";
import { HOLIDAY_GIFT_CUTOFF, isHolidayGiftVisible } from "@/lib/holidayGift";

export const useHolidayGiftVisible = () => {
  const [visible, setVisible] = useState(() => isHolidayGiftVisible());

  useEffect(() => {
    if (!visible) return;
    const timeout = window.setTimeout(
      () => setVisible(isHolidayGiftVisible()),
      Math.max(0, HOLIDAY_GIFT_CUTOFF.getTime() - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [visible]);

  return visible;
};
