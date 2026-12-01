export interface NightCounts {
  total: number;
  cook: number;
  leftovers: number;
  takeout: number;
  dineOut: number;
  emergency: number;
  /** Convenience nights = takeout + dine_out + emergency ONLY. Leftovers are counted separately. */
  convenience: number;
}

/**
 * Single source of truth for counting night modes across an actual plan's days.
 */
export function countPlanNights(days: ReadonlyArray<{ meal_mode: string }>): NightCounts {
  let cook = 0;
  let leftovers = 0;
  let takeout = 0;
  let dineOut = 0;
  let emergency = 0;

  for (const d of days) {
    switch (d.meal_mode) {
      case "cook":
        cook++;
        break;
      case "leftovers":
        leftovers++;
        break;
      case "takeout":
        takeout++;
        break;
      case "dine_out":
        dineOut++;
        break;
      case "emergency":
        emergency++;
        break;
    }
  }

  return {
    total: days.length,
    cook,
    leftovers,
    takeout,
    dineOut,
    emergency,
    convenience: takeout + dineOut + emergency,
  };
}

/**
 * Single source of truth for counting nights from the WeeklyPlanSetup wizard's selections.
 */
export function countSetupNights(setup: {
  totalDays: number;
  takeoutDays: ReadonlyArray<number>;
  dineOutDays: ReadonlyArray<number>;
  leftoverDays: ReadonlyArray<number>;
}): NightCounts {
  const takeoutSet = new Set(setup.takeoutDays);
  const dineOutSet = new Set(setup.dineOutDays.filter((d) => !takeoutSet.has(d)));
  const leftoverSet = new Set(setup.leftoverDays.filter((d) => !takeoutSet.has(d) && !dineOutSet.has(d)));

  const takeout = takeoutSet.size;
  const dineOut = dineOutSet.size;
  const leftovers = leftoverSet.size;
  const convenience = takeout + dineOut;
  const cook = Math.max(0, setup.totalDays - convenience - leftovers);

  return {
    total: setup.totalDays,
    cook,
    leftovers,
    takeout,
    dineOut,
    emergency: 0,
    convenience,
  };
}