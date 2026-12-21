// Dish names describe the food only, and descriptions are one plain sentence.
// The prompts ask for this; these helpers enforce it on whatever the model returns.

export const MEAL_TEXT_RULES =
  `NAMES AND DESCRIPTIONS: meal_name describes the food only. Never add audience or marketing labels such as "Toddler-Friendly", "Kid-Friendly", "Family-Friendly", "Family", "Easy", "Quick" or "Remix". ` +
  `meal_description is ONE plain sentence of at most 120 characters about the dish itself. No jargon (for example "re-entry meal" or "project meal"), no nutrition claims, and never state minutes: prep time is shown separately.`;

export const DESCRIPTION_MAX = 120;

const AUDIENCE = /\b(?:toddler|kids?|child(?:ren)?|baby|family|picky[- ]eater)[- ]?(?:friendly|approved|pleasing|pleaser|favou?rite|style)\b/gi;
const LEADING_LABEL = /^(?:(?:super|extra|quick|simple|easy|family|weeknight)\b[\s,&-]*(?:and\s+)?)+/i;

/** "Toddler-Friendly Chicken & Veggie Fried Rice" → "Chicken & Veggie Fried Rice". */
export function cleanMealName(name: string | null | undefined): string {
  const original = (name ?? "").trim();
  let out = original
    .replace(AUDIENCE, " ")
    .replace(/\bremix(?:ed)?\b/gi, " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,&:–-]+|[\s,&:–-]+$/g, "");
  out = out.replace(LEADING_LABEL, "").replace(/^[\s,&:–-]+/, "").trim();
  if (out.length < 3) return original;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** One sentence, at most 120 characters, with no "15-minute" claims or planner jargon. */
export function cleanMealDescription(description: string | null | undefined): string {
  let out = (description ?? "").replace(/\s+/g, " ").trim();
  if (!out) return "";
  out = out
    .replace(/,?\s*(?:ready|done|on the table)?\s*(?:in|within|takes)\s+(?:just\s+|only\s+|about\s+|under\s+|less than\s+)*\d+\s*[- ]?(?:minutes?|mins?)\b/gi, "")
    .replace(/,\s*\d+\s*[- ]?(?:minutes?|mins?)\b[- ]?/gi, " ")
    .replace(/\b\d+\s*[- ]?(?:minutes?|mins?)\b[- ]?/gi, "")
    .replace(/\bre-?entry\s+/gi, "")
    .replace(/['‘’"]?project['‘’"]?\s+meal/gi, "meal")
    .replace(AUDIENCE, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/^[\s,–-]+/, "")
    .trim();
  out = out.replace(/^(an?)\s+,?\s*/i, "$1 ");
  const first = out.split(/(?<=[.!?])\s+/)[0] ?? "";
  out = first.trim();
  if (out.length > DESCRIPTION_MAX) {
    const cut = out.slice(0, DESCRIPTION_MAX - 1);
    out = cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[\s,;:–-]+$/, "") + ".";
  }
  if (out && !/[.!?]$/.test(out)) out += ".";
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : "";
}

/** Cleans a cooked dinner's name and description; takeout and eat-out names are left as written. */
export function cleanMealText<T extends { meal_mode?: string | null; meal_name?: string | null; meal_description?: string | null }>(meal: T): T {
  const cooked = !meal.meal_mode || meal.meal_mode === "cook" || meal.meal_mode === "emergency";
  return {
    ...meal,
    meal_name: cooked && meal.meal_name ? cleanMealName(meal.meal_name) : meal.meal_name,
    meal_description: meal.meal_description ? cleanMealDescription(meal.meal_description) : meal.meal_description,
  };
}
