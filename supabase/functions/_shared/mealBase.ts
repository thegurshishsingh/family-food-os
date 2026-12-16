// What a dinner is really built on: its main protein and its main starch base.
// Used for the factual "reuses X across N cook nights" claim in the Reality Score
// message, so the claim is only made when the nights truly share that base.

export type BaseDay = {
  meal_name?: string | null;
  ingredients?: Array<{ name?: string | null }> | null;
};

const PROTEINS: Array<{ label: string; regex: RegExp }> = [
  { label: "ground beef", regex: /\b(ground\s+beef|minced?\s+beef|beef\s+mince)\b/i },
  { label: "ground turkey", regex: /\b(ground|minced?)\s+turkey\b/i },
  { label: "chicken", regex: /\bchicken\b/i },
  { label: "salmon", regex: /\bsalmon\b/i },
  { label: "shrimp", regex: /\b(shrimp|prawns?)\b/i },
  { label: "pork", regex: /\b(pork|sausages?)\b/i },
  { label: "tofu", regex: /\btofu\b/i },
  { label: "white fish", regex: /\b(cod|tilapia|halibut|haddock)\b/i },
];

const STARCHES: Array<{ label: string; regex: RegExp }> = [
  {
    label: "pasta",
    regex: /\b(pasta|spaghetti|penne|fettuccine|linguine|rigatoni|macaroni|lasagn[ae]|orzo|ravioli|tortellini|gnocchi|fusilli|farfalle|ziti)\b/i,
  },
];

// Ingredients that carry a protein's name without being the main ingredient of the meal.
const INCIDENTAL = /\b(stock|broth|bouillon|base|seasoning|powder|gravy|sauce|flavou?r(ed|ing)?|drippings)\b|\b(chicken|beef|pork|bacon)\s+fat\b/i;

function firstMatch(patterns: Array<{ label: string; regex: RegExp }>, text: string): string | null {
  for (const { label, regex } of patterns) if (regex.test(text)) return label;
  return null;
}

/** The main protein and starch base of one dinner. The meal name wins; ingredients are a fallback that ignores stock, sauces and seasonings. */
export function mainBasesOf(day: BaseDay): { protein: string | null; starch: string | null } {
  const name = day.meal_name || "";
  const ingredients = (Array.isArray(day.ingredients) ? day.ingredients : [])
    .map((i) => i?.name || "")
    .filter((n) => n && !INCIDENTAL.test(n))
    .join(" | ");
  return {
    protein: firstMatch(PROTEINS, name) ?? firstMatch(PROTEINS, ingredients),
    starch: firstMatch(STARCHES, name) ?? firstMatch(STARCHES, ingredients),
  };
}

/**
 * The base two or more cook nights truly share, with its name, or null.
 * A shared protein is preferred over a shared starch when both are shared equally.
 */
export function findSharedBase(cookDays: BaseDay[]): { base: string; count: number } | null {
  const proteins = new Map<string, number>();
  const starches = new Map<string, number>();
  for (const day of cookDays) {
    const { protein, starch } = mainBasesOf(day);
    if (protein) proteins.set(protein, (proteins.get(protein) || 0) + 1);
    if (starch) starches.set(starch, (starches.get(starch) || 0) + 1);
  }
  let best: { base: string; count: number } | null = null;
  for (const counts of [proteins, starches]) {
    for (const [base, count] of counts.entries()) {
      if (count >= 2 && (!best || count > best.count)) best = { base, count };
    }
  }
  return best;
}

const REUSE_CLAIM = /reuses (.+?) across (\d+) cook nights/;

/**
 * A saved Reality Score message can outlive the plan it described (a later swap or reorder).
 * Rewrites its "reuses X across N cook nights" claim to what the current cook nights share,
 * or drops the claim when they no longer share a base. Messages without the claim are returned unchanged.
 */
export function reconcileReuseClaim(message: string | null | undefined, cookDays: BaseDay[]): string {
  const text = message || "";
  const claim = text.match(REUSE_CLAIM);
  if (!claim) return text;
  const shared = findSharedBase(cookDays);
  if (shared) return text.replace(REUSE_CLAIM, `reuses ${shared.base} across ${shared.count} cook nights`);
  return text
    .replace(/ It reuses .+? across \d+ cook nights\./, "")
    .replace(/reuses .+? across \d+ cook nights and /, "is ");
}
