// Guards against malformed AI output reaching a family: every recipe ingredient and
// grocery row is checked before it is saved, cleaned when that is safe, dropped when not.
// Pure module (no Deno or npm imports) so the rules are unit-tested from src/test.

export type LooseIngredient = { name?: unknown; quantity?: unknown; unit?: unknown };

const NUMBER =
  "(?:\\d+\\s+\\d+\\s*\\/\\s*\\d+|\\d+\\s*\\/\\s*\\d+|\\d+\\s?[¼½¾⅓⅔⅛⅜⅝⅞]|[¼½¾⅓⅔⅛⅜⅝⅞]|\\d+(?:\\.\\d+)?(?:\\s*[-–]\\s*\\d+(?:\\.\\d+)?)?)";
const NUMBER_ONLY = new RegExp(`^${NUMBER}$`);
const NUMBER_WITH_UNIT = new RegExp(`^${NUMBER}\\s*[a-z]+\\.?(?:[ -][a-z]+\\.?){0,2}$`);
const LEADING_NUMBER = new RegExp(`^\\s*(${NUMBER})`);
/** Characters that only appear when JSON structure leaked into a value. */
const STRUCTURAL = /[{}\[\]"\\:=<>|_`]/;
/** A capitalised word glued onto the end of a value: "YogurtBase", "(Frozen)Base", "2Targeting". */
const GLUED_WORD = /(?<=[a-z\d)])(?<!\bMc)(?<!\bMac)[A-Z][A-Za-z]*/;
const GLUED_SUFFIX = new RegExp(`${GLUED_WORD.source}$`);
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ,.'’\-–&()%\/+°#!*]*$/u;

const text = (value: unknown): string =>
  value == null ? "" : typeof value === "number" && Number.isFinite(value) ? String(value) : typeof value === "string" ? value.trim() : "\u0000";

function isCleanName(name: string): boolean {
  return name.length >= 2 && name.length <= 80 && NAME.test(name) && !STRUCTURAL.test(name) && !GLUED_WORD.test(name);
}

function isSaneAmount(value: string): boolean {
  const first = value.match(/\d+(?:\.\d+)?/);
  return !first || Number(first[0]) <= 10000;
}

/** Empty, a number or fraction (optionally with a unit), or a short plain phrase such as "to taste". */
function isCleanQuantity(quantity: string): boolean {
  if (!quantity) return true;
  if (quantity.length > 24 || STRUCTURAL.test(quantity) || GLUED_WORD.test(quantity)) return false;
  if (NUMBER_ONLY.test(quantity) || NUMBER_WITH_UNIT.test(quantity)) return isSaneAmount(quantity);
  return /^[a-z]+(?: [a-z]+){0,2}$/.test(quantity);
}

/** Short plain text: "tbsp", "fl oz", "oz (dry)", "cup/person", "cloves, minced". */
function isCleanUnit(unit: string): boolean {
  if (!unit) return true;
  return unit.length <= 24 && /^[A-Za-z\d][A-Za-z\d .,()\/\-]*$/.test(unit) && !STRUCTURAL.test(unit) && !GLUED_WORD.test(unit);
}

export function isCleanIngredient(ingredient: LooseIngredient | null | undefined): boolean {
  if (!ingredient || typeof ingredient !== "object") return false;
  return isCleanName(text(ingredient.name)) && isCleanQuantity(text(ingredient.quantity)) && isCleanUnit(text(ingredient.unit));
}

function stripGluedSuffix(value: string): string {
  let current = value;
  while (GLUED_SUFFIX.test(current)) current = current.replace(GLUED_SUFFIX, "").trim();
  return current;
}

function cleanName(raw: string): string | null {
  let name = raw.split(STRUCTURAL)[0];
  name = name.replace(/,\s*(quantity|unit|name|category|amount)\s*$/i, "");
  name = stripGluedSuffix(name.trim());
  // A cut inside brackets leaves them open: "Seasoning (Homemade" becomes "Seasoning".
  if ((name.match(/\(/g)?.length ?? 0) > (name.match(/\)/g)?.length ?? 0)) name = name.slice(0, name.lastIndexOf("("));
  name = name.replace(/[\s,;.\-]+$/, "").trim();
  return isCleanName(name) ? name : null;
}

function cleanUnit(raw: string): string {
  const unit = stripGluedSuffix(raw.split(STRUCTURAL)[0].trim()).replace(/[\s,;]+$/, "");
  return isCleanUnit(unit) ? unit : "";
}

/**
 * Returns the ingredient unchanged when it is clean, a cleaned copy when the junk can be removed
 * without guessing (the name before the junk, the leading number of the quantity), or null.
 */
export function sanitizeIngredient<T extends LooseIngredient>(
  ingredient: T | null | undefined,
): { ingredient: T | null; status: "ok" | "cleaned" | "dropped" } {
  if (isCleanIngredient(ingredient)) return { ingredient: ingredient as T, status: "ok" };
  if (!ingredient || typeof ingredient !== "object" || typeof ingredient.name !== "string") {
    return { ingredient: null, status: "dropped" };
  }
  const name = cleanName(ingredient.name);
  if (!name) return { ingredient: null, status: "dropped" };
  const rawQuantity = text(ingredient.quantity);
  const quantity = isCleanQuantity(rawQuantity)
    ? rawQuantity
    : /^\d+,\d+$/.test(rawQuantity)
    ? rawQuantity.replace(",", ".")
    : (rawQuantity.match(LEADING_NUMBER)?.[1] ?? "");
  const rawUnit = text(ingredient.unit);
  const unit = isCleanUnit(rawUnit) ? rawUnit : cleanUnit(rawUnit);
  return {
    ingredient: { ...ingredient, name, quantity: isSaneAmount(quantity) ? quantity : "", unit },
    status: "cleaned",
  };
}

export type SanityReport = { cleaned: number; dropped: number; examples: string[] };

export function sanitizeIngredients<T extends LooseIngredient>(
  ingredients: T[] | null | undefined,
  report: SanityReport = { cleaned: 0, dropped: 0, examples: [] },
): T[] {
  if (!Array.isArray(ingredients)) return [];
  const result: T[] = [];
  for (const raw of ingredients) {
    const { ingredient, status } = sanitizeIngredient(raw);
    if (status !== "ok") {
      report[status] += 1;
      if (report.examples.length < 5) report.examples.push(JSON.stringify(raw)?.slice(0, 160) ?? "");
    }
    if (ingredient) result.push(ingredient);
  }
  return result;
}

/**
 * Broken structure, as opposed to a stray word after a number: JSON leaking into a value
 * ("Greek YogurtBase,quantity:", "0.25Base,unit:"), a word glued onto the name, or an ingredient
 * that cannot be kept at all. This is what makes a generation worth asking for again.
 */
export function isMalformedIngredient(ingredient: LooseIngredient | null | undefined): boolean {
  if (isCleanIngredient(ingredient)) return false;
  if (sanitizeIngredient(ingredient).status === "dropped") return true;
  const name = text(ingredient!.name);
  return STRUCTURAL.test(name.replace(/:/g, "")) || GLUED_WORD.test(name) || /,\s*(quantity|unit|name)\b/i.test(name) || /:\s*$/.test(name) ||
    STRUCTURAL.test(text(ingredient!.quantity)) || STRUCTURAL.test(text(ingredient!.unit));
}

/** How many ingredients across these meals are malformed (see isMalformedIngredient). */
export function countMalformedIngredients(meals: Array<{ ingredients?: unknown }> | null | undefined): number {
  let bad = 0;
  for (const meal of meals ?? []) {
    if (!Array.isArray(meal?.ingredients)) continue;
    for (const ingredient of meal.ingredients) if (isMalformedIngredient(ingredient)) bad += 1;
  }
  return bad;
}

function cleanQuantityPart(part: string): string | null {
  if (isCleanGroceryQuantity(part)) return part;
  const number = part.match(LEADING_NUMBER)?.[1];
  if (!number || !isSaneAmount(number)) return null;
  const words = part.slice(part.indexOf(number) + number.length).split(/\s+/)
    .map((word) => word.replace(/[A-Z][A-Za-z]*$/, ""))
    .filter((word) => /^[a-z]+$/.test(word));
  const unit = words.at(-1);
  return unit ? `${number} ${unit}` : number;
}

const GROCERY_QUANTITY = /^[\p{L}\p{N} .,()\/+\-–&'’%¼½¾⅓⅔⅛⅜⅝⅞]*$/u;

/**
 * Grocery quantities are free text ("2 cloves + 1 tbsp", "1 can (15 oz)"), so the check is
 * structural: plain words and amounts only, no leaked JSON and no glued-on words.
 */
export function isCleanGroceryQuantity(quantity: string | null | undefined): boolean {
  const value = (quantity ?? "").trim();
  return value.length <= 60 && GROCERY_QUANTITY.test(value) && !STRUCTURAL.test(value) && !GLUED_WORD.test(value);
}

export function cleanGroceryQuantity(quantity: string | null | undefined): string {
  const value = (quantity ?? "").trim();
  if (isCleanGroceryQuantity(value)) return value;
  const plain = value.replace(/[^\p{L}\p{N} .,()\/+\-–&'’%¼½¾⅓⅔⅛⅜⅝⅞{}\[\]"\\:=<>|_`]/gu, "").replace(/\s+/g, " ").trim();
  if (isCleanGroceryQuantity(plain)) return plain;
  return value.split(/\s*\+\s*/).map(cleanQuantityPart).filter((part): part is string => !!part).join(" + ").slice(0, 60);
}

export function isCleanGroceryRow(row: { item_name?: string | null; quantity?: string | null }): boolean {
  return isCleanName((row.item_name ?? "").trim()) && isCleanGroceryQuantity(row.quantity);
}

/** A grocery row safe to save, or null when its name cannot be recovered. */
export function sanitizeGroceryRow<T extends { item_name?: string | null; quantity?: string | null }>(row: T): T | null {
  if (isCleanGroceryRow(row)) return row;
  const item_name = cleanName(row.item_name ?? "");
  if (!item_name) return null;
  return { ...row, item_name, quantity: cleanGroceryQuantity(row.quantity) || null };
}
