export const ATTRIBUTION_FIELDS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "referrer", "landing_path",
] as const;

export const HEARD_ABOUT_OPTIONS = [
  "A friend or family member", "Facebook group", "Nextdoor", "LinkedIn",
  "X (Twitter)", "Reddit", "Flyer or community board", "Other",
] as const;

export function validateStudyAttribution(body: Record<string, unknown>) {
  const values: Record<string, string | null> = {};
  for (const field of [...ATTRIBUTION_FIELDS, "heard_about"]) {
    const value = body[field];
    if (value == null || value === "") {
      values[field] = null;
      continue;
    }
    if (typeof value !== "string" || value.length > 200) {
      throw new Error(`${field} must be a string of at most 200 characters`);
    }
    values[field] = value.trim() || null;
  }
  if (values.heard_about && !HEARD_ABOUT_OPTIONS.some((option) => option === values.heard_about)) {
    throw new Error("Invalid heard_about selection");
  }
  return values;
}