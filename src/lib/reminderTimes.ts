/** Reminder times a family can choose, as "HH:MM" in their own time zone. */
export const DEFAULT_DINNER_REMINDER_TIME = "15:30";
export const DEFAULT_EVENING_CHECKIN_TIME = "19:30";

/** Dinner reminder choices: 11:00 AM to 7:00 PM. Evening check-in: 5:00 PM to 9:00 PM. */
export const DINNER_REMINDER_RANGE = { start: "11:00", end: "19:00" } as const;
export const EVENING_CHECKIN_RANGE = { start: "17:00", end: "21:00" } as const;

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "15:30" or "15:30:00" becomes "3:30 PM". Anything unreadable falls back to the given default. */
export function formatReminderTime(time: string | null | undefined, fallback = DEFAULT_DINNER_REMINDER_TIME): string {
  const value = /^\d{2}:\d{2}/.test(time ?? "") ? (time as string) : fallback;
  const hour = Number(value.slice(0, 2));
  const minute = value.slice(3, 5);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

/**
 * Every 15 minutes from start to end, both included. A saved time outside the list
 * (chosen before the picker existed) is kept as an extra choice so it is never changed silently.
 */
export function reminderTimeOptions(
  range: { start: string; end: string },
  current?: string | null,
): Array<{ value: string; label: string }> {
  const values: string[] = [];
  for (let minutes = toMinutes(range.start); minutes <= toMinutes(range.end); minutes += 15) values.push(toTime(minutes));
  const saved = current?.slice(0, 5);
  if (saved && /^\d{2}:\d{2}$/.test(saved) && !values.includes(saved)) values.push(saved);
  return values.sort().map((value) => ({ value, label: formatReminderTime(value) }));
}
