import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticateCronRequest } from "../../supabase/functions/_shared/cron-auth";
import { reserveScheduledPush } from "../../supabase/functions/_shared/push-reservation";

// Synthetic fixtures only, never real runtime credentials or user sessions.
const fixtureSecret = "unit-test-private-scheduler-credential";
function env(values: Record<string, string>) {
  vi.stubGlobal("Deno", { env: { get: (name: string) => values[name] } });
}
function request(token?: string) {
  return new Request("https://example.test/scheduler", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}
afterEach(() => vi.unstubAllGlobals());

describe("private scheduler authentication", () => {
  it("accepts only the configured private credential", () => {
    env({ LOVABLE_CRON_SECRET: fixtureSecret });
    expect(authenticateCronRequest(request(fixtureSecret))).toBeNull();
    expect(authenticateCronRequest(request("unit-test-public-anon-key"))?.status).toBe(401);
    expect(authenticateCronRequest(request())?.status).toBe(401);
    expect(authenticateCronRequest(request("unit-test-user-session"))?.status).toBe(401);
  });
  it("fails closed when scheduler authentication is not configured", () => {
    env({});
    expect(authenticateCronRequest(request(fixtureSecret))?.status).toBe(500);
  });
});

describe("durable reminder reservations", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  it("requires a household-date-slot reservation before delivery", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: id, error: null });
    expect(await reserveScheduledPush(rpc, "owner", "2026-12-03", "dinner_reveal", "America/Chicago")).toBe(id);
    expect(rpc).toHaveBeenCalledWith("claim_scheduled_push", {
      p_user_id: "owner", p_local_date: "2026-12-03", p_slot: "dinner_reveal", p_timezone: "America/Chicago",
    });
  });
  it("suppresses a repeat invocation when the database declines the slot", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: id, error: null }).mockResolvedValue({ data: null, error: null });
    expect(await reserveScheduledPush(rpc, "owner", "2026-12-03", "dinner_reveal", "America/Chicago")).toBe(id);
    expect(await reserveScheduledPush(rpc, "owner", "2026-12-03", "dinner_reveal", "America/Chicago")).toBeNull();
  });
  it("never sends when reservation fails or returns invalid data", async () => {
    await expect(reserveScheduledPush(vi.fn().mockResolvedValue({ data: null, error: {} }), "owner", "2026-12-03", "dinner_reveal", "UTC")).rejects.toThrow("Reminder reservation failed");
    await expect(reserveScheduledPush(vi.fn().mockResolvedValue({ data: undefined, error: null }), "owner", "2026-12-03", "dinner_reveal", "UTC")).rejects.toThrow("Invalid reminder reservation response");
  });
});