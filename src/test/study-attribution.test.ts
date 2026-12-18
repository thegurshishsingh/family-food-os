import { beforeEach, describe, expect, it, vi } from "vitest";
import { studyChannelTarget } from "@/config/study-channels";
import { captureFirstTouch, FIRST_TOUCH_KEY, FIRST_TOUCH_TTL, readFirstTouch, signupAttribution, summarizeStudySources } from "@/lib/study-attribution";
import { validateStudyAttribution } from "../../supabase/functions/_shared/study-attribution";

beforeEach(() => localStorage.clear());

describe("Study channel links", () => {
  it.each([
    ["fb", "facebook", "group"], ["nd", "nextdoor", "community"], ["li", "linkedin", "social"],
    ["x", "x", "social"], ["rd", "reddit", "community"], ["tx", "direct_message", "personal"],
    ["em", "email", "personal"], ["qr", "flyer", "print"], ["ig", "instagram", "social"],
  ])("maps %s to its requested channel", (code, source, medium) => {
    const target = new URL(studyChannelTarget(code, "bedford-moms", false), "https://www.familyfoodos.com");
    expect(target.pathname).toBe("/real-week-project");
    expect(Object.fromEntries(target.searchParams)).toEqual({ utm_source: source, utm_medium: medium, utm_campaign: "founding_study", utm_content: "bedford-moms" });
  });
  it("routes unknown codes to other", () => {
    expect(new URLSearchParams(studyChannelTarget("unknown", null).split("?")[1]).get("utm_source")).toBe("other");
    expect(new URLSearchParams(studyChannelTarget("toString", null).split("?")[1]).get("utm_source")).toBe("other");
  });
});

describe("First-touch capture", () => {
  it("records referrer, landing path, campaign and timestamp", () => {
    captureFirstTouch("?utm_source=facebook&utm_medium=group&utm_campaign=founding_study&utm_content=test", "/real-week-project", "https://facebook.com/", 1000);
    expect(readFirstTouch(1000)).toEqual({ utm_source: "facebook", utm_medium: "group", utm_campaign: "founding_study", utm_content: "test", landing_path: "/real-week-project", referrer: "https://facebook.com/", timestamp: 1000 });
  });
  it("keeps first touch for 30 days, then replaces it", () => {
    captureFirstTouch("?utm_source=facebook", "/guides", "", 1000);
    captureFirstTouch("?utm_source=email", "/", "", 1000 + FIRST_TOUCH_TTL);
    expect(readFirstTouch(1000 + FIRST_TOUCH_TTL)?.utm_source).toBe("facebook");
    captureFirstTouch("?utm_source=email", "/", "", 1001 + FIRST_TOUCH_TTL);
    expect(readFirstTouch(1001 + FIRST_TOUCH_TTL)?.utm_source).toBe("email");
  });
  it("does not capture untagged traffic or submit expired attribution", () => {
    captureFirstTouch("?g=test", "/", "");
    expect(localStorage.getItem(FIRST_TOUCH_KEY)).toBeNull();
    captureFirstTouch("?utm_source=facebook", "/", "", Date.now() - FIRST_TOUCH_TTL - 1000);
    expect(signupAttribution().utm_source).toBeNull();
  });
  it("continues when storage is blocked", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(() => captureFirstTouch("?utm_source=facebook", "/", "")).not.toThrow();
    expect(signupAttribution().utm_source).toBeNull();
    spy.mockRestore();
  });
});

describe("Server source validation", () => {
  it.each(["utm_source", "utm_medium", "utm_campaign", "utm_content", "referrer", "landing_path", "heard_about"])("rejects %s over 200 characters and nonstrings", (field) => {
    expect(() => validateStudyAttribution({ [field]: "a".repeat(201) })).toThrow();
    expect(() => validateStudyAttribution({ [field]: 12 })).toThrow();
  });
  it("accepts optional fields and the requested heard-about selection", () => {
    expect(validateStudyAttribution({ utm_content: "a".repeat(200), heard_about: "Facebook group" })).toMatchObject({ utm_content: "a".repeat(200), heard_about: "Facebook group", utm_source: null });
    expect(() => validateStudyAttribution({ heard_about: "Unknown choice" })).toThrow();
  });
});

it("summarizes joined and waitlist independently by source and heard-about", () => {
  const rows = [
    { utm_source: "facebook", heard_about: "Facebook group", status: "joined" },
    { utm_source: "facebook", heard_about: "A friend or family member", status: "waitlist" },
    { utm_source: null, heard_about: null, status: "joined" },
  ];
  expect(summarizeStudySources(rows, "utm_source")).toEqual([{ label: "facebook", joined: 1, waitlist: 1 }, { label: "Not provided", joined: 1, waitlist: 0 }]);
  expect(summarizeStudySources(rows, "heard_about")).toContainEqual({ label: "A friend or family member", joined: 0, waitlist: 1 });
});