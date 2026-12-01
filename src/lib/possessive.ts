/**
 * Format a household or person name as an English possessive.
 * Names ending in "s" or "S" take a trailing apostrophe ("The Testers'"),
 * while all other names take "'s" ("My Family's").
 */
export function toPossessive(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  return /s$/i.test(trimmed) ? `${trimmed}'` : `${trimmed}'s`;
}