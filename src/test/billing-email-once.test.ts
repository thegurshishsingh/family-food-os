import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  claimFromInsert,
  sendAndLogBillingEmail,
  trialReminderEmailKey,
  trialStartedEmailKey,
} from "../../supabase/functions/_shared/billing-email";

/** Stands in for billing_email_claims: the primary key refuses a second row with the same key. */
function claimsTable() {
  const keys = new Set<string>();
  return {
    keys,
    claim: claimFromInsert(async (row) => {
      await Promise.resolve();
      if (keys.has(row.idempotency_key)) return { error: { code: "23505", message: "duplicate key" } };
      keys.add(row.idempotency_key);
      return { error: null };
    }),
    release: async (key: string) => { keys.delete(key); },
  };
}

function setup(send = vi.fn(async (_template: string, _to: string, _options: unknown) => ({ sent: true as const }))) {
  const table = claimsTable();
  const log = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
  const deps = { send, log, claim: table.claim, release: table.release };
  const email = (templateName: string, idempotencyKey: string) =>
    sendAndLogBillingEmail(deps, { templateName, recipientEmail: "family@example.com", idempotencyKey, templateData: {} });
  return { send, log, email, table };
}

describe("billing emails are sent once", () => {
  it("sends one trial-started email when subscription.created and checkout.session.completed arrive together", async () => {
    const { send, log, email } = setup();
    const outcomes = await Promise.all([
      email("billing-trial-started", trialStartedEmailKey("sub_1")), // customer.subscription.created
      email("billing-trial-started", trialStartedEmailKey("sub_1")), // checkout.session.completed
    ]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["duplicate", "sent"]);
  });

  it("sends two emails for two different subscriptions", async () => {
    const { send, email } = setup();
    await email("billing-trial-started", trialStartedEmailKey("sub_1"));
    await email("billing-trial-started", trialStartedEmailKey("sub_2"));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("sends one trial reminder per subscription and one cancellation email per cancel", async () => {
    const { send, email } = setup();
    await email("billing-trial-reminder", trialReminderEmailKey("sub_1"));
    await email("billing-trial-reminder", trialReminderEmailKey("sub_1"));
    await email("billing-cancelled", "cancelled-sub_1-1797398242");
    await email("billing-cancelled", "cancelled-sub_1-1797398242");
    await email("billing-cancelled", "cancelled-sub_1-1799999999"); // cancelled again after resuming
    expect(send.mock.calls.map((call) => call[0])).toEqual([
      "billing-trial-reminder", "billing-cancelled", "billing-cancelled",
    ]);
  });

  it("lets a later event retry after a failed send", async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error("email service down"))
      .mockResolvedValue({ sent: true as const });
    const { email } = setup(send);
    expect((await email("billing-trial-started", trialStartedEmailKey("sub_1"))).status).toBe("failed");
    expect((await email("billing-trial-started", trialStartedEmailKey("sub_1"))).status).toBe("sent");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("still sends when the guard itself cannot be reached", async () => {
    const send = vi.fn(async () => ({ sent: true as const }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await sendAndLogBillingEmail(
      { send, log: async () => ({ error: null }), claim: async () => { throw new Error("db down"); } },
      { templateName: "billing-trial-started", recipientEmail: "family@example.com", idempotencyKey: "k", templateData: {} },
    );
    errorSpy.mockRestore();
    expect(outcome.status).toBe("sent");
  });

  it("the webhook guards every billing email and keys trial emails by subscription only", () => {
    const source = readFileSync("supabase/functions/payments-webhook/index.ts", "utf8");
    expect(source).toContain('from("billing_email_claims").insert');
    expect(source.match(/trialStartedEmailKey\(subscription\.id\)/g)).toHaveLength(2);
    expect(source).toContain("trialReminderEmailKey(subscription.id)");
    expect(source).not.toContain("sendTemplateEmail(");
    expect(trialStartedEmailKey("sub_9")).toBe("trial-started-sub_9");
    expect(trialReminderEmailKey("sub_9")).toBe("trial-reminder-sub_9");
  });
});
