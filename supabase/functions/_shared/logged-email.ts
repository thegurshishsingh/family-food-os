// Sends one app email to a known address through the shared billing-email helper:
// fixed verified sender, once-only key in billing_email_claims, every attempt in email_send_log.
import { sendTemplateEmail } from "./transactional-email-templates/send-email.ts";
import { claimFromInsert, sendAndLogBillingEmail } from "./billing-email.ts";

export async function sendLoggedEmail(
  supabase: any,
  templateName: string,
  recipientEmail: string,
  idempotencyKey: string,
  templateData: Record<string, unknown>,
) {
  const outcome = await sendAndLogBillingEmail(
    {
      send: sendTemplateEmail,
      log: async (row) => await supabase.from("email_send_log").insert(row),
      claim: claimFromInsert(async (row) => await supabase.from("billing_email_claims").insert(row)),
      release: async (key) => {
        const { error } = await supabase.from("billing_email_claims").delete().eq("idempotency_key", key);
        if (error) throw new Error(error.message);
      },
    },
    { templateName, recipientEmail, idempotencyKey, templateData },
  );
  if (outcome.status === "failed") console.error("Email failed", templateName, outcome.errorMessage);
  else console.log("Email result", templateName, outcome.status);
  return outcome;
}
