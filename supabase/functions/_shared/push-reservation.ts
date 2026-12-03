import type { PushSlot } from "./push-rules.ts";

type ClaimRpc = (name: "claim_scheduled_push", args: {
  p_user_id: string; p_local_date: string; p_slot: PushSlot; p_timezone: string;
}) => PromiseLike<{ data: unknown; error: unknown }>;

/** Database reservation precedes delivery; failures never bypass the cap. */
export async function reserveScheduledPush(
  rpc: ClaimRpc, userId: string, date: string, slot: PushSlot, timezone: string,
): Promise<string | null> {
  const { data, error } = await rpc("claim_scheduled_push", {
    p_user_id: userId, p_local_date: date, p_slot: slot, p_timezone: timezone,
  });
  if (error) throw new Error("Reminder reservation failed");
  if (data === null) return null;
  if (typeof data !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data)) {
    throw new Error("Invalid reminder reservation response");
  }
  return data;
}