import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  BILLING_FROM_NAME,
  BILLING_REPLY_TO,
  sendAndLogBillingEmail,
  type BillingSendOptions,
} from "../../supabase/functions/_shared/billing-email";

const args = {
  templateName: "billing-trial-started",
  recipientEmail: "family@example.com",
  idempotencyKey: "trial-started-sub_1",
  templateData: { planName: "Founding family monthly" },
};
const okLog = () => vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));

describe("billing emails", () => {
  it("sends with the Family Food OS display name and hello@ reply-to, never a custom address", async () => {
    const send = vi.fn(async (_template: string, _to: string, _options: BillingSendOptions) => ({ sent: true as const }));
    await sendAndLogBillingEmail({ send, log: okLog() }, args);
    const options = send.mock.calls[0][2];
    expect(options.fromName).toBe("Family Food OS");
    expect(BILLING_FROM_NAME).toBe("Family Food OS");
    expect(options.replyTo).toBe("hello@familyfoodos.com");
    expect(BILLING_REPLY_TO).toBe("hello@familyfoodos.com");
    expect(options).not.toHaveProperty("from");
  });

  it("logs a sent email", async () => {
    const log = okLog();
    const outcome = await sendAndLogBillingEmail({ send: async () => ({ sent: true }), log }, args);
    expect(outcome.status).toBe("sent");
    expect(log).toHaveBeenCalledWith(expect.objectContaining({
      template_name: "billing-trial-started",
      recipient_email: "family@example.com",
      status: "sent",
      error_message: null,
    }));
  });

  it("logs a suppressed recipient as suppressed, not failed", async () => {
    const log = okLog();
    const outcome = await sendAndLogBillingEmail(
      { send: async () => ({ sent: false, reason: "recipient_suppressed" }), log },
      args,
    );
    expect(outcome.status).toBe("suppressed");
    expect(log.mock.calls[0][0]).toMatchObject({ status: "suppressed", error_message: "recipient_suppressed" });
  });

  it("logs a failed send with the error message and does not throw", async () => {
    const log = okLog();
    const outcome = await sendAndLogBillingEmail(
      { send: async () => { throw new Error("From address domain must align with the sender domain"); }, log },
      args,
    );
    expect(outcome.status).toBe("failed");
    expect(log.mock.calls[0][0]).toMatchObject({
      status: "failed",
      error_message: "From address domain must align with the sender domain",
    });
  });

  it("does not throw when the log write itself fails", async () => {
    const outcome = await sendAndLogBillingEmail(
      { send: async () => ({ sent: true }), log: async () => { throw new Error("db down"); } },
      args,
    );
    expect(outcome.status).toBe("sent");
  });

  it("all three billing emails go through the one logged sender, and no caller can set the From address", () => {
    const webhook = readFileSync("supabase/functions/payments-webhook/index.ts", "utf8");
    for (const name of ["billing-trial-started", "billing-trial-reminder", "billing-payment-failed"]) {
      expect(webhook).toContain(`"${name}"`);
    }
    expect(webhook).not.toMatch(/sendTemplateEmail\(/);
    expect(webhook).not.toContain("<hello@familyfoodos.com>");
    const helper = readFileSync("supabase/functions/_shared/transactional-email-templates/send-email.ts", "utf8");
    expect(helper).not.toMatch(/options\.from\b/);
    expect(helper).toContain("<noreply@${FROM_DOMAIN}>");
  });
});
