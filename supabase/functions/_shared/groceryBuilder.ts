import type { Ingredient } from "./nutrition.ts";
import { sanitizeGroceryRow, sanitizeIngredients } from "./ingredientSanity.ts";

export interface GroceryItemRow {
  category: "produce" | "protein" | "dairy" | "pantry" | "frozen" | "snacks" | "household";
  item_name: string;
  quantity: string;
}

const SKIP_STAPLES = /^(kosher\s+salt|sea\s+salt|table\s+salt|salt|black\s+pepper|ground\s+black\s+pepper|freshly\s+ground\s+black\s+pepper|salt\s+and\s+(black\s+)?pepper|pepper|water|warm\s+water|cold\s+water|boiling\s+water|ice)$/i;

function normalizeKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, "") // strip parentheticals like "(diced)", "(drained)"
    .replace(/,\s*(finely\s+)?(diced|chopped|minced|sliced|grated|shredded|cubed|peeled|drained|rinsed|melted|beaten|cooked|uncooked|boneless|skinless).*$/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ies$/, "y")
    .replace(/es$/, "")
    .replace(/s$/, "");
}

function cleanDisplayName(name: string): string {
  const stripped = name
    .replace(/\s*\((finely\s+|thinly\s+)?(diced|chopped|minced|sliced|grated|shredded|cubed|peeled|peeled and cubed|drained|rinsed|melted|beaten|sliced into rounds|to taste)[^)]*\)/gi, "")
    .replace(/,\s*(finely\s+|thinly\s+)?(diced|chopped|minced|sliced|grated|shredded|cubed|peeled|drained|rinsed|melted|beaten).*$/i, "")
    .trim();
  return stripped || name.trim();
}

function parseNumericQty(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;
  const mixed = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const range = s.match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$/);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  const dec = s.match(/^(\d+(?:\.\d+)?)$/);
  if (dec) return Number(dec[1]);
  return null;
}

function normalizeUnit(unit: string | null | undefined): string {
  const u = (unit || "").toLowerCase().trim().replace(/\.$/, "");
  if (/^(lbs?|pounds?)$/.test(u)) return "lb";
  if (/^(oz|ounces?)$/.test(u)) return "oz";
  if (/^(g|grams?)$/.test(u)) return "g";
  if (/^(kg|kilograms?)$/.test(u)) return "kg";
  if (/^(cups?|c)$/.test(u)) return "cup";
  if (/^(tbsp|tbs|tablespoons?)$/.test(u)) return "tbsp";
  if (/^(tsp|teaspoons?)$/.test(u)) return "tsp";
  if (/^(cloves?)$/.test(u)) return "clove";
  if (/^(cans?)$/.test(u)) return "can";
  if (/^(jars?)$/.test(u)) return "jar";
  if (/^(pieces?|pcs?|whole)$/.test(u)) return "";
  if (/^(slices?)$/.test(u)) return "slice";
  if (/^(fillets?)$/.test(u)) return "fillet";
  if (/^(breasts?)$/.test(u)) return "breast";
  if (/^(thighs?)$/.test(u)) return "thigh";
  if (/^(heads?)$/.test(u)) return "head";
  if (/^(bunches?)$/.test(u)) return "bunch";
  if (/^(stalks?)$/.test(u)) return "stalk";
  if (/^(shells?)$/.test(u)) return "shell";
  if (/^(tortillas?)$/.test(u)) return "tortilla";
  if (/^(large|medium|small|med|lg)$/.test(u)) return "";
  return u;
}

function formatNumber(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  const whole = Math.floor(rounded);
  const frac = rounded - whole;
  const fracMap: Array<[number, string]> = [
    [0.25, "¼"],
    [0.33, "⅓"],
    [0.5, "½"],
    [0.67, "⅔"],
    [0.75, "¾"],
  ];
  for (const [val, sym] of fracMap) {
    if (Math.abs(frac - val) <= 0.04) return whole > 0 ? `${whole} ${sym}` : sym;
  }
  const oneDec = Math.round(rounded * 10) / 10;
  return Number.isInteger(oneDec) ? String(oneDec) : oneDec.toFixed(1);
}

function formatUnitAmount(amount: number, unit: string): string {
  // Promote oz -> lb at >= 16 oz
  if (unit === "oz" && amount >= 16) {
    const lbs = amount / 16;
    const label = lbs > 1 ? "lbs" : "lb";
    return `${formatNumber(lbs)} ${label}`;
  }
  // Promote tsp -> tbsp at >= 3 tsp
  if (unit === "tsp" && amount >= 3) {
    return `${formatNumber(amount / 3)} tbsp`;
  }
  if (!unit) return formatNumber(amount);
  const pluralUnits = new Set(["lb", "cup", "clove", "can", "jar", "slice", "fillet", "breast", "thigh", "head", "bunch", "stalk", "shell", "tortilla"]);
  const label = amount > 1 && pluralUnits.has(unit) ? (unit === "bunch" ? "bunches" : `${unit}s`) : unit;
  return `${formatNumber(amount)} ${label}`;
}

function categorizeIngredient(name: string): GroceryItemRow["category"] {
  const n = name.toLowerCase();
  if (/frozen/.test(n)) return "frozen";
  if (/(chicken|beef|pork|turkey|lamb|steak|sausage|bacon|ham|salmon|cod|tilapia|shrimp|tuna|fish|tofu|tempeh|seitan|meatball|chorizo|ground\s+)/.test(n)) {
    return "protein";
  }
  if (/(milk|cheese|cheddar|parmesan|mozzarella|feta|ricotta|yogurt|butter|cream|sour\s*cream|egg|ghee|half\s*and\s*half)/.test(n)) {
    return "dairy";
  }
  if (/(lettuce|spinach|kale|arugula|broccoli|cauliflower|carrot|celery|onion|shallot|scallion|garlic|ginger|tomato(?!\s*(paste|sauce|can))|pepper(?!\s*corn)|zucchini|squash|cucumber|avocado|potato|sweet\s*potato|mushroom|cabbage|cilantro|parsley|basil|mint|dill|lemon|lime|apple|banana|berry|berries|corn\s+on\s+the\s+cob|green\s+bean|asparagus|eggplant|leek|radish|pea\s+pod|snap\s+pea|bok\s+choy)/.test(n)) {
    // Canned tomatoes/beans belong in pantry
    if (/canned|can\b|jar\b|marinara|pasta\s*sauce|salsa|diced\s+tomatoes/.test(n)) return "pantry";
    return "produce";
  }
  return "pantry";
}

/**
 * Build a consolidated grocery list directly from the household-servings ingredients
 * on all `cook` (and `emergency`) days so recipe quantities and groceries are always 100% consistent.
 */
type GroceryDay = {
  meal_mode: string;
  ingredients?: Ingredient[] | null;
  day_of_week?: number | null;
  leftover_source_day?: number | null;
};

/** A dinner's ingredients sized for `dinners` nights (the cook night plus the leftover nights it feeds). */
export function scaleIngredientsForDinners<T extends Ingredient>(ingredients: T[], dinners: number): T[] {
  if (!(dinners > 1)) return ingredients;
  return ingredients.map((ing) =>
{
    const qty = parseNumericQty(ing?.quantity);
    return qty !== null ? { ...ing, quantity: String(Math.round(qty * dinners * 100) / 100) } : ing;
  });
}

export function buildGroceryListFromDays(
  days: GroceryDay[],
): GroceryItemRow[] {
  // A cook night that feeds leftover nights is bought for those dinners too.
  const fed = new Map<number, number>();
  for (const day of days) {
    if (day.meal_mode === "leftovers" && day.leftover_source_day != null) {
      fed.set(Number(day.leftover_source_day), (fed.get(Number(day.leftover_source_day)) || 0) + 1);
    }
  }
  type Entry = {
    displayName: string;
    category: GroceryItemRow["category"];
    /** unit -> summed numeric quantity */
    byUnit: Map<string, number>;
    /** non-numeric fallback strings */
    rawParts: string[];
  };

  const grouped = new Map<string, Entry>();

  for (const day of days) {
    if (day.meal_mode !== "cook" && day.meal_mode !== "emergency") continue;
    // Last line of defence: malformed ingredients never reach the grocery list.
    const extraNights = day.meal_mode === "cook" && day.day_of_week != null ? fed.get(Number(day.day_of_week)) || 0 : 0;
    const list = Array.isArray(day.ingredients)
      ? scaleIngredientsForDinners(sanitizeIngredients(day.ingredients), 1 + extraNights)
      : [];
    for (const ing of list) {
      const rawName = (ing?.name || "").trim();
      if (!rawName || SKIP_STAPLES.test(rawName)) continue;
      const key = normalizeKey(rawName);
      if (!key) continue;

      let entry = grouped.get(key);
      if (!entry) {
        const displayName = cleanDisplayName(rawName);
        entry = {
          displayName,
          category: categorizeIngredient(rawName),
          byUnit: new Map(),
          rawParts: [],
        };
        grouped.set(key, entry);
      }

      const qtyNum = parseNumericQty(ing?.quantity);
      let unit = normalizeUnit(ing?.unit);

      if (qtyNum !== null && qtyNum > 0) {
        // Convert lb -> oz internally so lb + oz combine cleanly, then formatUnitAmount promotes >=16 oz back to lbs
        let normalizedQty = qtyNum;
        if (unit === "lb") {
          normalizedQty = qtyNum * 16;
          unit = "oz";
        }
        entry.byUnit.set(unit, (entry.byUnit.get(unit) || 0) + normalizedQty);
      } else {
        const part = `${ing?.quantity ?? ""}${ing?.unit ? " " + ing.unit : ""}`.trim();
        if (part) entry.rawParts.push(part);
      }
    }
  }

  const items: GroceryItemRow[] = [];
  for (const entry of grouped.values()) {
    const parts: string[] = [];
    for (const [unit, amount] of entry.byUnit.entries()) {
      parts.push(formatUnitAmount(amount, unit));
    }
    for (const raw of entry.rawParts) {
      parts.push(raw);
    }
    items.push({
      category: entry.category,
      item_name: entry.displayName,
      quantity: parts.join(" + ") || "1",
    });
  }

  const order = ["produce", "protein", "dairy", "frozen", "pantry", "snacks", "household"];
  items.sort((a, b) => {
    const catDiff = order.indexOf(a.category) - order.indexOf(b.category);
    return catDiff !== 0 ? catDiff : a.item_name.localeCompare(b.item_name);
  });

  return items
    .map((item) => sanitizeGroceryRow(item))
    .filter((item): item is GroceryItemRow => item !== null)
    .map((item) => ({ ...item, quantity: item.quantity || "1" }));
}
/**
 * Grocery list after "Replace the rest of this week": covers the kept days as
 * well as the new ones, because the unticked plan items were cleared for the
 * whole week. An item the family already ticked (that row is kept) is not added
 * again unless one of the new dinners needs it too.
 */
export function buildGroceriesAfterReplace(
  keptDays: GroceryDay[],
  newDays: GroceryDay[],
  tickedItemNames: string[] = [],
): GroceryItemRow[] {
  const key = (n: string) => n.trim().toLowerCase();
  const ticked = new Set(tickedItemNames.map(key));
  const neededByNew = new Set(buildGroceryListFromDays(newDays).map((g) => key(g.item_name)));
  return buildGroceryListFromDays([...keptDays, ...newDays]).filter(
    (g) => !ticked.has(key(g.item_name)) || neededByNew.has(key(g.item_name)),
  );
}
