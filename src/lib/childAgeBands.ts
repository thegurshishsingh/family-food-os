export const CHILD_AGE_BANDS = [
  "0–1 (infant)",
  "1–3 (toddler)",
  "3–5 (preschool)",
  "5–10 (school age)",
  "10–13 (preteen)",
  "13–18 (teenager)",
] as const;

/**
 * Resize a per-child age-band array to match `numChildren`, preserving
 * existing selections and padding new slots with "".
 */
export function syncChildAgeBandSlots(existing: string[], numChildren: number): string[] {
  if (numChildren <= 0) return [];
  const next = existing.slice(0, numChildren);
  while (next.length < numChildren) next.push("");
  return next;
}