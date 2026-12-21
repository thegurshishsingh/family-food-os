// Midnight after Dec 25 in America/Chicago (CST), so the offer stays up through 11:59 PM.
export const HOLIDAY_GIFT_CUTOFF = new Date("2026-12-26T06:00:00.000Z");

export const isHolidayGiftVisible = (now = new Date()) =>
  now.getTime() < HOLIDAY_GIFT_CUTOFF.getTime();
