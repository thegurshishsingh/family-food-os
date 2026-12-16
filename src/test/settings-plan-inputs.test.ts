import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Settings plan inputs", () => {
  it("says changes apply to the next plan, under the takeout and budget inputs", () => {
    const source = readFileSync("src/pages/HouseholdSettings.tsx", "utf8");
    const line = source.indexOf("Changes apply to your next plan.");
    expect(line).toBeGreaterThan(source.indexOf("Weekly grocery budget"));
    expect(line).toBeGreaterThan(source.indexOf("Takeout nights per week"));
    expect(line).toBeLessThan(source.indexOf(">Saved meals<"));
  });
});
