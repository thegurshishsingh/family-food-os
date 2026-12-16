// Billing emails: one fixed sender, and every attempt is written to email_send_log.
// Pure module (no Deno or npm imports) so the rules are unit-tested from src/test.

/** Display name only: the address is always the verified app-email sender in send-email.ts. */
export const BILLING_FROM_NAME = "Family Food OS";
export const BILLING_REPLY_TO = "hello@familyfoodos.com";

export type BillingEmailStatus = "sent" | "suppressed" | "failed";
export type BillingEmailOutcome = { status: BillingEmailStatus; errorMessage: string | null };

type SendResult = { sent: true } | { sent: false; reason: string };
export type BillingSendOptions = {
  templateData: Record<string, unknown>;
  idempotencyKey: string;
  fromName: string;
  replyTo: string;
};
export type BillingEmailDeps = {
  send: (templateName: string, to: string, options: BillingSendOptions) => Promise<SendResult>;
  log: (row: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
};

export function billingEmailLogRow(
  templateName: string,
  recipientEmail: string,
  outcome: BillingEmailOutcome,
  idempotencyKey: string,
) {
  return {
    message_id: null,
    template_name: templateName,
    recipient_email: recipientEmail,
    status: outcome.status,
    error_message: outcome.errorMessage?.slice(0, 1000) ?? null,
    metadata: { idempotency_key: idempotencyKey },
  };
}

/** Sends one billing email and records the attempt. Never throws: billing state must not depend on email. */
export async function sendAndLogBillingEmail(
  deps: BillingEmailDeps,
  args: { templateName: string; recipientEmail: string; idempotencyKey: string; templateData: Record<string, unknown> },
): Promise<BillingEmailOutcome> {
  let outcome: BillingEmailOutcome;
  try {
    const result = await deps.send(args.templateName, args.recipientEmail, {
      templateData: args.templateData,
      idempotencyKey: args.idempotencyKey,
      fromName: BILLING_FROM_NAME,
      replyTo: BILLING_REPLY_TO,
    });
    outcome = "reason" in result
      ? { status: "suppressed", errorMessage: result.reason }
      : { status: "sent", errorMessage: null };
  } catch (error) {
    outcome = { status: "failed", errorMessage: error instanceof Error ? error.message : String(error) };
  }

  try {
    const { error } = await deps.log(
      billingEmailLogRow(args.templateName, args.recipientEmail, outcome, args.idempotencyKey),
    );
    if (error) console.error("Billing email log write failed", args.templateName, error.message);
  } catch (error) {
    console.error("Billing email log write failed", args.templateName, error);
  }
  return outcome;
}
