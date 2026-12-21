// A leftover night reuses a dinner cooked EARLIER in the same week. Its row is derived
// from that dinner: name, cuisine, per-serving nutrition and ingredients, never the
// model's own guess. Runs after cook-day normalization, so copied values are never
// rescaled. The source night's groceries are bought for the extra dinner(s) too.

export const LEFTOVER_DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const LEFTOVER_PREP_MINUTES = 10;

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
  meal_description?: string | null;
  cuisine_type?: string | null;
  prep_time_minutes?: number | null;
  notes?: string | null;
}

const baseName = (name: string | null | undefined) =>
  (name ?? "").toLowerCase().replace(/\bleft[- ]?overs?\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const stripLeftoverWords = (name: string | null | undefined) =>
  (name ?? "").replace(/\(\s*left[- ]?overs?\s*\)/gi, " ").replace(/\bleft[- ]?overs?\b\s*(of|from)?/gi, " ").replace(/\s+/g, " ").trim();

export const leftoverNameOf = (sourceName: string | null | undefined) => `Leftover ${stripLeftoverWords(sourceName)}`;
export const leftoverDescriptionOf = (source: { day_of_week: number; meal_name?: string | null }) =>
  `Leftovers from ${LEFTOVER_DAY_NAMES[source.day_of_week] ?? "this week"}'s ${stripLeftoverWords(source.meal_name)}.`;

/**
 * The cooked dinner a leftover night reuses. It must be an EARLIER cook night of the same week:
 * the explicit pointer when it is one, else a name match, else the nearest earlier cook night, else none.
 */
export function findLeftoverSource<T extends LeftoverDay>(leftover: LeftoverDay, allDays: T[]): T | null {
  const earlier = allDays
    .filter((d) => d.meal_mode === "cook" && d.day_of_week < leftover.day_of_week)
    .sort((a, b) => b.day_of_week - a.day_of_week);
  if (leftover.leftover_source_day != null) {
    const explicit = earlier.find((d) => d.day_of_week === Number(leftover.leftover_source_day));
    if (explicit) return explicit;
  }
  const wanted = baseName(leftover.meal_name);
  if (wanted) {
    const named = earlier.find((d) => {
      const name = baseName(d.meal_name);
      return !!name && (name === wanted || name.includes(wanted) || wanted.includes(name));
    });
    if (named) return named;
  }
  return earlier[0] ?? null;
}

/**
 * Before anything is scaled or scored: every leftover night gets a valid source, and a leftover
 * night with no earlier cook night becomes a cook night of its own.
 */
export function settleLeftoverNights<T extends LeftoverDay>(days: T[], keptDays: LeftoverDay[] = []): T[] {
  const settled: T[] = [];
  for (const day of [...days].sort((a, b) => a.day_of_week - b.day_of_week)) {
    if (day.meal_mode !== "leftovers") { settled.push(day); continue; }
    const source = findLeftoverSource(day, [...keptDays, ...settled]);
    settled.push(source
      ? { ...day, leftover_source_day: source.day_of_week }
      : { ...day, meal_mode: "cook", meal_name: stripLeftoverWords(day.meal_name) || day.meal_name, leftover_source_day: null });
  }
  return settled;
}

/** How many leftover nights each cook night feeds, by the cook night's day_of_week. */
export function leftoverNightsBySource(days: LeftoverDay[]): Map<number, number[]> {
  const bySource = new Map<number, number[]>();
  for (const day of days) {
    if (day.meal_mode !== "leftovers" || day.leftover_source_day == null) continue;
    const source = Number(day.leftover_source_day);
    bySource.set(source, [...(bySource.get(source) ?? []), day.day_of_week]);
  }
  return bySource;
}

export function makesExtraNote(leftoverDays: number[]): string {
  const names = [...leftoverDays].sort((a, b) => a - b).map((d) => `${LEFTOVER_DAY_NAMES[d]}'s`);
  return `Makes extra for ${names.join(" and ")} leftovers.`;
}

/** Returns the new days with every leftover night derived from its source dinner, and the source noted as making extra. */
export function copyLeftoverSources<T extends LeftoverDay>(days: T[], keptDays: LeftoverDay[] = []): T[] {
  const all = [...keptDays, ...days];
  const derived = days.map((day) => {
    if (day.meal_mode !== "leftovers") return day;
    const source = findLeftoverSource(day, all);
    if (!source) return day;
    return {
      ...day,
      meal_name: leftoverNameOf(source.meal_name),
      meal_description: leftoverDescriptionOf(source),
      cuisine_type: source.cuisine_type ?? day.cuisine_type ?? null,
      prep_time_minutes: LEFTOVER_PREP_MINUTES,
      calories: source.calories ?? null,
      protein_g: source.protein_g ?? null,
      carbs_g: source.carbs_g ?? null,
      fat_g: source.fat_g ?? null,
      fiber_g: source.fiber_g ?? null,
      ingredients: source.ingredients ?? null,
      leftover_source_day: source.day_of_week,
    };
  });
  const fed = leftoverNightsBySource(derived);
  return derived.map((day) =>
    day.meal_mode === "cook" && fed.has(day.day_of_week) ? { ...day, notes: makesExtraNote(fed.get(day.day_of_week)!) } : day
  );
}
