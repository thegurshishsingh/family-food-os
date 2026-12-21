import { describe, expect, it } from "vitest";
import { shouldShowUpdateBanner } from "@/lib/updatePrompt";

describe("update banner visibility", () => {
  it.each(["/", "/planner", "/settings"])("never shows in a normal browser tab: %s", (pathname) => {
    expect(shouldShowUpdateBanner(false, pathname)).toBe(false);
  });

  it.each(["/planner", "/groceries", "/settings", "/history", "/admin/analytics"])("shows in the installed app on %s", (pathname) => {
    expect(shouldShowUpdateBanner(true, pathname)).toBe(true);
  });

  it.each(["/", "/gift", "/redeem", "/guides", "/guides/easier-dinners", "/login", "/signup"])("hides in the installed app on marketing and account pages: %s", (pathname) => {
    expect(shouldShowUpdateBanner(true, pathname)).toBe(false);
  });
});
