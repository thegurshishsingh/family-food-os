import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { cancellationEmailFor, formatBillingDate } from "../../supabase/functions/_shared/billing-rules";
import { sendAndLogBillingEmail, type BillingSendOptions } from "../../supabase/functions/_shared/billing-email";

const TRIAL_END = 1798606781; // 2026-12-30T04:59:41Z = December 29, 2026 in Chicago
const CANCELED_AT = 1797398242;
const sub = (overrides: Record<string, unknown> = {}) => ({
  id: "sub_test", status: "trialing", trial_end: TRIAL_END, cancel_at: null, cancel_at_period_end: false, canceled_at: null,
  items: { data: [{ current_period_end: TRIAL_END }] }, ...overrides,
});
const stored = (overrides: Record<string, unknown> = {}) => ({ status: "trialing", cancel_at: null, cancel_at_period_end: false, ...overrides });

describe("cancellation confirmation email", () => {
  it("trial cancelled in the portal (cancel_at newly set): one trial email, Chicago long date", () => {
    const email = cancellationEmailFor(stored(), sub({ cancel_at: TRIAL_END, canceled_at: CANCELED_AT }))!;
    expect(email.templateName).toBe("billing-cancelled");
    expect(email.templateData).toEqual({ kind: "trial", endDate: "December 29, 2026", manageUrl: "https://www.familyfoodos.com/settings#billing" });
    expect(email.idempotencyKey).toBe(`cancelled-sub_test-${CANCELED_AT}`);
  });

  it("paid plan cancelled with cancel_at_period_end only: paid email with the period end", () => {
    const end = 1802000000;
    const email = cancellationEmailFor(stored({ status: "active" }), sub({ status: "active", trial_end: null, cancel_at_period_end: true, items: { data: [{ current_period_end: end }] } }))!;
    expect(email.templateData.kind).toBe("paid");
    expect(email.templateData.endDate).toBe(formatBillingDate(end * 1000));
    expect(email.idempotencyKey).toBe(`cancelled-sub_test-${end}`);
  });

  it("is sent once per cancel: later updates of an already-cancelling subscription send nothing", () => {
    const cancelling = sub({ cancel_at: TRIAL_END, canceled_at: CANCELED_AT });
    expect(cancellationEmailFor(stored({ cancel_at: "2026-12-30T04:59:41Z" }), cancelling)).toBeNull();
    expect(cancellationEmailFor(stored({ cancel_at_period_end: true }), sub({ cancel_at_period_end: true }))).toBeNull();
  });

  it("sends nothing for a normal update or a resume, and a new email if they cancel again", () => {
    expect(cancellationEmailFor(stored(), sub())).toBeNull();
    expect(cancellationEmailFor(stored({ cancel_at: "2026-12-30T04:59:41Z" }), sub())).toBeNull();
    const again = cancellationEmailFor(stored(), sub({ cancel_at: TRIAL_END, canceled_at: CANCELED_AT + 500 }))!;
    expect(again.idempotencyKey).toBe(`cancelled-sub_test-${CANCELED_AT + 500}`);
  });

  it("when the trial ends after a scheduled cancel, the deleted event sends no second email", () => {
    const ended = sub({ status: "canceled", cancel_at: TRIAL_END, canceled_at: CANCELED_AT, ended_at: TRIAL_END });
    expect(cancellationEmailFor(stored({ cancel_at: "2026-12-30T04:59:41Z" }), ended)).toBeNull();
    expect(cancellationEmailFor(stored({ status: "canceled" }), ended)).toBeNull();
  });

  it("an immediate end without an earlier cancel email sends one", () => {
    const endedAt = 1797500000;
    const paid = cancellationEmailFor(stored({ status: "active" }), sub({ status: "canceled", canceled_at: endedAt, ended_at: endedAt }))!;
    expect(paid.templateData.kind).toBe("paid");
    expect(paid.templateData.endDate).toBe(formatBillingDate(endedAt * 1000));
    const trial = cancellationEmailFor(stored(), sub({ status: "canceled", canceled_at: endedAt, ended_at: endedAt }))!;
    expect(trial.templateData.kind).toBe("trial");
  });

  it("goes through the shared billing sender (Family Food OS, reply-to hello@) and is logged", async () => {
    const email = cancellationEmailFor(stored(), sub({ cancel_at: TRIAL_END, canceled_at: CANCELED_AT }))!;
    const send = vi.fn(async (_t: string, _to: string, _o: BillingSendOptions) => ({ sent: true as const }));
    const log = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
    await sendAndLogBillingEmail({ send, log }, { ...email, recipientEmail: "family@example.com" });
    expect(send.mock.calls[0][0]).toBe("billing-cancelled");
    expect(send.mock.calls[0][2].fromName).toBe("Family Food OS");
    expect(send.mock.calls[0][2].replyTo).toBe("hello@familyfoodos.com");
    expect(log.mock.calls[0][0]).toMatchObject({ template_name: "billing-cancelled", recipient_email: "family@example.com", status: "sent" });
  });

  it("the template has both subjects, the exact copy, the button and a preview entry", () => {
    const template = readFileSync("supabase/functions/_shared/transactional-email-templates/billing.tsx", "utf8");
    for (const text of [
      "Your Family Food OS trial is cancelled", "Your Family Food OS plan is cancelled",
      "Your trial is cancelled and you won't be charged. You can keep planning until <strong>{endDate}</strong>.",
      "Your plan ends on <strong>{endDate}</strong> and you won't be charged again. You can keep planning until then.",
      "Changed your mind?", 'displayName: "Subscription cancelled"',
    ]) expect(template).toContain(text);
    expect(readFileSync("supabase/functions/_shared/transactional-email-templates/registry.ts", "utf8")).toContain("'billing-cancelled': cancelledTemplate");
    const webhook = readFileSync("supabase/functions/payments-webhook/index.ts", "utf8");
    expect(webhook).toMatch(/cancellationEmailFor\(existing as any, subscription\)/);
  });
});
