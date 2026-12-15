// A leftover night reuses a dinner cooked earlier in the week, so it carries
// that dinner's per-serving nutrition and ingredients instead of its own guess.
// Runs after cook-day normalization, so copied values are never rescaled, and
// groceries are unaffected because only cook and emergency nights are bought.

export interface LeftoverDay {
  day_of_week: number;
  meal_mode: string;
  meal_name?: string | null;
  calories?: number | null;
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  fiber_g?: number | null;
  ingredients?: unknown;
  leftover_source_day?: number | null;
}

const baseName = (name: string | null | undefined) =>
  (name ?? "").toLowerCase().replace(/\bleft[- ]?overs?\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Finds the cooked dinner a leftover night reuses: explicit source, then name, then the nearest earlier cook night. */
export function findLeftoverSource<T extends LeftoverDay>(leftover: LeftoverDay, allDays: T[]): T | null {
  const cooked = allDays
    .filter((d) => d.meal_mode === "cook" && d.day_of_week !== leftover.day_of_week)
    .sort((a, b) => a.day_of_week - b.day_of_week);
  const earlier = cooked.filter((d) => d.day_of_week < leftover.day_of_week).reverse();
  if (leftover.leftover_source_day != null) {
    const explicit = cooked.find((d) => d.day_of_week === leftover.leftover_source_day);
    if (explicit) return explicit;
  }
  const wanted = baseName(leftover.meal_name);
  if (wanted) {
    const matches = (d: T) => {
      const name = baseName(d.meal_name);
      return !!name && (name === wanted || name.includes(wanted) || wanted.includes(name));
    };
    const named = earlier.find(matches) ?? cooked.find(matches);
    if (named) return named;
  }
  return earlier[0] ?? null;
}

/** Returns the new days with every leftover night carrying its source dinner's nutrition and ingredients. */
export function copyLeftoverSources<T extends LeftoverDay>(days: T[], keptDays: LeftoverDay[] = []): T[] {
  const all = [...keptDays, ...days];
  return days.map((day) => {
    if (day.meal_mode !== "leftovers") return day;
    const source = findLeftoverSource(day, all);
    if (!source) return day;
    return {
      ...day,
      calories: source.calories ?? day.calories,
      protein_g: source.protein_g ?? day.protein_g,
      carbs_g: source.carbs_g ?? day.carbs_g,
      fat_g: source.fat_g ?? day.fat_g,
      fiber_g: source.fiber_g ?? day.fiber_g,
      ingredients: source.ingredients ?? day.ingredients ?? null,
      leftover_source_day: source.day_of_week,
    };
  });
}
