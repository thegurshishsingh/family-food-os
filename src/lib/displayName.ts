const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Return a real human display name, or null when missing or when a legacy
 * trigger copied the user's email address into display_name.
 */
export function getCleanDisplayName(displayName?: string | null, email?: string | null): string | null {
  const trimmed = (displayName ?? "").trim();
  if (!trimmed) return null;
  if (email && trimmed.toLowerCase() === email.trim().toLowerCase()) return null;
  if (EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

/**
 * Return 1–2 uppercase initials derived strictly from the user's real name,
 * never from an email address. Returns null when no real name is set.
 */
export function getNameInitials(displayName?: string | null, email?: string | null): string | null {
  const clean = getCleanDisplayName(displayName, email);
  if (!clean) return null;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}