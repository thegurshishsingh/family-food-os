import { supabase } from "@/integrations/supabase/client";

export async function findHousehold(ownerId: string) {
  const { data, error } = await supabase.from("households").select("*")
    .eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("We couldn't load your household. Please try again.");
  return data;
}

export async function createHouseholdIfMissing(values: {
  owner_id: string; name: string; num_adults: number; num_children: number; child_age_bands: string[];
}) {
  const existing = await findHousehold(values.owner_id);
  if (existing) return { alreadyExists: true, household: existing };
  const { data, error } = await supabase.from("households").insert(values).select().single();
  if (error?.code === "23505") return { alreadyExists: true, household: null };
  if (error) throw error;
  if (!data) throw new Error("We couldn't save your household. Please try again.");
  return { alreadyExists: false, household: data };
}