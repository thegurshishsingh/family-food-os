/**
 * Sample data for the homepage "Tonight's dinner" swap. Local only: no account,
 * database or network. It mirrors what a real swap does: the night's meal is
 * replaced (never moved), the old meal's ingredients leave the grocery list and
 * the new meal's are added.
 */
export interface SampleIngredient { name: string; quantity: string }
export interface SampleMeal {
  id: string;
  name: string;
  minutes: number;
  /** Title of the confirmation, e.g. "Grilled cheese tonight." */
  tonightTitle: string;
  ingredients: SampleIngredient[];
}

export const SAMPLE_SERVES = 4;

export const PLANNED_MEAL: SampleMeal = {
  id: "pasta",
  name: "Tomato basil pasta",
  minutes: 25,
  tonightTitle: "Pasta tonight.",
  ingredients: [
    { name: "Rigatoni", quantity: "1 lb" },
    { name: "Fresh basil", quantity: "1 bunch" },
  ],
};

export const SWAP_OPTIONS: SampleMeal[] = [
  {
    id: "grilled-cheese",
    name: "Grilled cheese & soup",
    minutes: 15,
    tonightTitle: "Grilled cheese tonight.",
    ingredients: [
      { name: "Sourdough bread", quantity: "1 loaf" },
      { name: "Cheddar", quantity: "8 oz" },
      { name: "Tomato soup", quantity: "2 cartons" },
    ],
  },
  {
    id: "quesadillas",
    name: "Chicken quesadillas",
    minutes: 20,
    tonightTitle: "Quesadillas tonight.",
    ingredients: [
      { name: "Flour tortillas", quantity: "8" },
      { name: "Chicken breast", quantity: "1 lb" },
      { name: "Shredded cheese", quantity: "8 oz" },
    ],
  },
  {
    id: "tacos",
    name: "Black bean tacos",
    minutes: 20,
    tonightTitle: "Tacos tonight.",
    ingredients: [
      { name: "Corn tortillas", quantity: "12" },
      { name: "Black beans", quantity: "2 cans" },
      { name: "Avocados", quantity: "2" },
    ],
  },
];

export const mealDetail = (meal: SampleMeal) => `${meal.minutes} min • Serves ${SAMPLE_SERVES}`;

/** What the grocery list trades when the planned meal is swapped for another. */
export function groceryChanges(from: SampleMeal, to: SampleMeal) {
  return { removed: from.ingredients, added: to.ingredients };
}
