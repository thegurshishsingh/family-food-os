// Billing emails: one fixed sender, and every attempt is written to email_send_log.
// Pure module (no Deno or npm imports) so the rules are unit-tested from src/test.

/** Display name only: the address is always the verified app-email sender in send-email.ts. */
export const BILLING_FROM_NAME = "Family Food OS";
export const BILLING_REPLY_TO = "hello@familyfoodos.com";

export type BillingEmailStatus = "sent" | "suppressed" | "failed";
/** "duplicate": another webhook event already took this email, so nothing was sent or logged. */
export type BillingEmailOutcome = { status: BillingEmailStatus | "duplicate"; errorMessage: string | null };

/** One trial-started and one trial-reminder email per Stripe subscription, whichever event arrives. */
export const trialStartedEmailKey = (subscriptionId: string) => `trial-started-${subscriptionId}`;
export const trialReminderEmailKey = (subscriptionId: string) => `trial-reminder-${subscriptionId}`;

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
  /**
   * Takes the email's key before sending. The database allows each key once, so when two events
   * arrive together only one gets "claimed" and the other must skip.
   */
  claim?: (idempotencyKey: string, templateName: string) => Promise<"claimed" | "duplicate">;
  /** Gives the key back after a failed send so a later event can try again. */
  release?: (idempotencyKey: string) => Promise<void>;
};

/** Claim against a table whose primary key is the idempotency key: a unique violation means "already taken". */
export function claimFromInsert(
  insert: (row: { idempotency_key: string; template_name: string }) => Promise<{ error: { code?: string; message: string } | null }>,
) {
  return async (idempotencyKey: string, templateName: string): Promise<"claimed" | "duplicate"> => {
    const { error } = await insert({ idempotency_key: idempotencyKey, template_name: templateName });
    if (!error) return "claimed";
    if (error.code === "23505") return "duplicate";
    throw new Error(error.message);
  };
}

export function billingEmailLogRow(
  templateName: string,
  recipientEmail: string,
  outcome: { status: BillingEmailStatus; errorMessage: string | null },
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
  if (deps.claim) {
    try {
      if (await deps.claim(args.idempotencyKey, args.templateName) === "duplicate") {
        return { status: "duplicate", errorMessage: null };
      }
    } catch (error) {
      // The guard is unavailable: sending possibly twice is better than not sending at all.
      console.error("Billing email claim failed", args.templateName, error);
    }
  }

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
    try {
      await deps.release?.(args.idempotencyKey);
    } catch (releaseError) {
      console.error("Billing email claim release failed", args.templateName, releaseError);
    }
  }

  try {
    const { error } = await deps.log(
      billingEmailLogRow(args.templateName, args.recipientEmail, outcome as { status: BillingEmailStatus; errorMessage: string | null }, args.idempotencyKey),
    );
    if (error) console.error("Billing email log write failed", args.templateName, error.message);
  } catch (error) {
    console.error("Billing email log write failed", args.templateName, error);
  }
  return outcome;
}
