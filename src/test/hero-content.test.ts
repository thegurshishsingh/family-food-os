import { describe, expect, it } from "vitest";
import { heroOfferLine, foundingOfferLine, heroWeekLabel } from "@/components/landing/heroContent";
import { launchCopy } from "@/config/launch";

const lastFoundingDay = new Date("2027-02-01T05:59:59Z"); // Jan 31, 23:59:59 Chicago
const firstStandardDay = new Date("2027-02-01T06:00:00Z");
describe("hero offer", () => {
  it("offers $4.99 through January 31 in Chicago", () => {
    expect(heroOfferLine(true, lastFoundingDay)).toEqual({ lead: "14 days free,", rest: " then $4.99/mo plus tax. Cancel anytime." });
  });
  it("offers $7.99 from February 1 in Chicago", () => {
    expect(heroOfferLine(true, firstStandardDay)).toEqual({ lead: "14 days free,", rest: " then $7.99/mo plus tax. Cancel anytime." });
  });
  it("keeps the closed launch line", () => {
    expect(heroOfferLine(false, firstStandardDay)).toEqual({ lead: null, rest: launchCopy(false).heroLine });
  });
  it("shows the founding monthly and yearly offer through January 31", () => {
    expect(foundingOfferLine(true, lastFoundingDay)).toBe("Founding families: $4.99/mo or $39/yr plus tax when you join by Jan 31.");
  });
  it("hides the founding offer after January 31", () => {
    expect(foundingOfferLine(true, firstStandardDay)).toBeNull();
  });
  it("hides the founding offer while closed", () => {
    expect(foundingOfferLine(false, lastFoundingDay)).toBeNull();
  });
});
describe("hero week in Chicago", () => {
  it("abbreviates the Sunday date within one month", () => {
    expect(heroWeekLabel(new Date("2026-12-17T12:00:00Z"))).toBe("Dec 14–20");
  });
  it("includes both months across a month boundary", () => {
    expect(heroWeekLabel(new Date("2027-02-01T05:59:59Z"))).toBe("Jan 25–31");
    expect(heroWeekLabel(new Date("2026-12-31T12:00:00Z"))).toBe("Dec 28–Jan 3");
  });
});
