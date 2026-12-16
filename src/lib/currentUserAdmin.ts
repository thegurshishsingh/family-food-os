import { supabase } from "@/integrations/supabase/client";

/**
 * Whether the signed-in user is an admin, read from their own role rows (which they are
 * allowed to see). The browser must not call the has_role database function: signed-in
 * users cannot run it, on purpose, so nobody can look up another user's roles.
 */
export async function fetchIsCurrentUserAdmin(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}
