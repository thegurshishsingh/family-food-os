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