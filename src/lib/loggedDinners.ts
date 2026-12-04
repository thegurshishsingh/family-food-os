/** A rating means dinner was eaten. Count each plan day once across both sources. */
export function loggedDinnerDayIds(...sources: { plan_day_id: string | null }[][]): Set<string> {
  return new Set(sources.flat().flatMap((row) => row.plan_day_id ? [row.plan_day_id] : []));
}