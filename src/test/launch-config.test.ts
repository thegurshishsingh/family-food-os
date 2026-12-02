import { describe, expect, it } from "vitest";
import {
  PRIMARY_CTA_HREF,
  PRIMARY_CTA_LABEL,
  PUBLIC_LAUNCH_DATE,
  PUBLIC_LAUNCH_ISO_DATE,
  PUBLIC_SIGNUP_OPEN,
  STUDY_CAPACITY,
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
});
