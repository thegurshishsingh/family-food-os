/**
 * Parse a user-entered weekly grocery budget string such as "150", "$150", "$150.50", or "1,200".
 * Returns a positive number (rounded to 2 decimal places) or null when empty/invalid.
 */
export function parseBudgetInput(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}