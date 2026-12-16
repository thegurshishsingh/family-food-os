import { describe, expect, it } from "vitest";
import {
  BillingEnvironmentError,
  resolveBillingEnvironment,
} from "../../supabase/functions/_shared/billing-rules";

const codeOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error instanceof BillingEnvironmentError ? error.code : "other";
  }
  return "no error";
};

describe("server-decided billing environment", () => {
  it("uses the server setting when the request sends nothing", () => {
    expect(resolveBillingEnvironment("sandbox")).toBe("sandbox");
    expect(resolveBillingEnvironment("live")).toBe("live");
  });

  it("accepts a request value that agrees with the server setting", () => {
    expect(resolveBillingEnvironment("live", "live")).toBe("live");
    expect(resolveBillingEnvironment("sandbox", "sandbox")).toBe("sandbox");
  });

  it("refuses a sandbox request once the server setting is live", () => {
    expect(codeOf(() => resolveBillingEnvironment("live", "sandbox"))).toBe("billing_environment_mismatch");
  });

  it("refuses a live request while the server setting is sandbox", () => {
    expect(codeOf(() => resolveBillingEnvironment("sandbox", "live"))).toBe("billing_environment_mismatch");
  });

  it("fails closed when the setting is missing, never defaulting to sandbox", () => {
    expect(codeOf(() => resolveBillingEnvironment(undefined))).toBe("billing_not_configured");
    expect(codeOf(() => resolveBillingEnvironment(undefined, "sandbox"))).toBe("billing_not_configured");
    expect(codeOf(() => resolveBillingEnvironment(""))).toBe("billing_not_configured");
  });

  it("fails closed when the setting is not sandbox or live", () => {
    expect(codeOf(() => resolveBillingEnvironment("test", "sandbox"))).toBe("billing_not_configured");
    expect(codeOf(() => resolveBillingEnvironment("LIVE"))).toBe("billing_not_configured");
  });
});
