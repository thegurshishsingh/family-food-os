import { describe, expect, it } from "vitest";
import { isExistingAccountSignup, loginHrefFor, resendToastCopy } from "@/lib/signupResult";

describe("sign-up with an email that already has an account", () => {
  it("is recognised by a user with no identities and no session", () => {
    expect(isExistingAccountSignup({ user: { identities: [] }, session: null })).toBe(true);
  });
  it("is not confused with a fresh sign-up that awaits confirmation", () => {
    expect(isExistingAccountSignup({ user: { identities: [{ id: "a" }] }, session: null })).toBe(false);
    expect(isExistingAccountSignup({ user: { identities: [] }, session: {} })).toBe(false);
    expect(isExistingAccountSignup({ user: null, session: null })).toBe(false);
  });
  it("prefills the email on the log in page", () => {
    expect(loginHrefFor(" a+b@example.com ")).toBe("/login?email=a%2Bb%40example.com");
  });
  it("does not claim a fresh link was sent", () => {
    const copy = resendToastCopy("a@example.com");
    expect(`${copy.title} ${copy.description}`).not.toMatch(/we sent|resent/i);
  });
});
