import { describe, expect, it } from "vitest";
import {
  PRIMARY_CTA_HREF,
  PRIMARY_CTA_LABEL,
  PUBLIC_LAUNCH_DATE,
  PUBLIC_LAUNCH_ISO_DATE,
  PUBLIC_SIGNUP_OPEN,
  STUDY_CAPACITY,
  launchCopy,
} from "@/config/launch";

describe("founding study launch configuration", () => {
  it("keeps public signup closed before launch", () => {
    expect(PUBLIC_SIGNUP_OPEN).toBe(false);
  });

  it("caps the founding group at 15 families", () => {
    expect(STUDY_CAPACITY).toBe(15);
  });

  it("uses December 18, 2026 as the public opening date", () => {
    expect(PUBLIC_LAUNCH_DATE).toBe("December 18");
    expect(PUBLIC_LAUNCH_ISO_DATE).toBe("2026-12-18");
  });

  it("routes the primary acquisition action to the study while closed", () => {
    expect(PRIMARY_CTA_LABEL).toBe("Join the founding study");
    expect(PRIMARY_CTA_HREF).toBe("/real-week-project#join");
  });

  it("closed state: study label, study link, today's hero line and no pill", () => {
    const closed = launchCopy(false);
    expect(closed.label).toBe("Join the founding study");
    expect(closed.href).toBe("/real-week-project#join");
    expect(closed.heroPill).toBeNull();
    expect(closed.heroLine).toBe("Open to everyone on December 18. Our first 15 families start now, free.");
    expect(closed.trustRow).toBe("Set up in 5 minutes · Cancel anytime");
  });

  it("open state: free-trial label, sign-up link, pill and trial line", () => {
    const open = launchCopy(true);
    expect(open.label).toBe("Start your free trial");
    expect(open.shortLabel).toBe("Start free");
    expect(open.href).toBe("/signup");
    expect(open.heroPill).toBe("Now open · Founding rate $4.99/mo for families who join by Jan 31");
    expect(open.heroLine).toBe("14 days free · 5-minute setup · Cancel before day 15 and pay nothing");
    expect(open.trustRow).toBe("14 days free · Add a card to start your trial · Cancel anytime");
  });

  it("never promises 'No credit card needed' in either state", () => {
    for (const state of [true, false]) expect(JSON.stringify(launchCopy(state))).not.toMatch(/no credit card/i);
  });
});
