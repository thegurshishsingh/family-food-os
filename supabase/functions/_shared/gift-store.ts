// Gift rows and gift emails, for the functions that hold the service role.
import {
  type GiftRow,
  giftBuyerEmailKey,
  giftCardEmailData,
  giftRecipientEmailKey,
} from "./gifts.ts";
import { sendLoggedEmail } from "./logged-email.ts";

export const GIFT_COLUMNS = "id, months, buyer_name, buyer_email, recipient_name, recipient_email, message, deliver_at, status, code";

export function giftEmailDeps(supabase: any) {
  return {
    sendBuyer: (gift: GiftRow) =>
      sendLoggedEmail(supabase, "gift-buyer-confirmation", gift.buyer_email!, giftBuyerEmailKey(gift.id), giftCardEmailData(gift)),
    sendRecipient: (gift: GiftRow) =>
      sendLoggedEmail(supabase, "gift-recipient-card", gift.recipient_email, giftRecipientEmailKey(gift.id), giftCardEmailData(gift)),
    markDelivered: async (giftId: string) => {
      const { error } = await supabase.from("gift_purchases")
        .update({ status: "delivered", recipient_emailed_at: new Date().toISOString() })
        .eq("id", giftId).eq("status", "paid");
      if (error) throw new Error(error.message);
    },
  };
}
