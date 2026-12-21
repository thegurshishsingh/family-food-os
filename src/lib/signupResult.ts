// When an email is already registered, sign-up answers with a user that has no identities and sends no email.
export function isExistingAccountSignup(data: { user?: { identities?: unknown[] | null } | null; session?: unknown } | null | undefined): boolean {
  const user = data?.user;
  if (!user || data?.session) return false;
  return Array.isArray(user.identities) && user.identities.length === 0;
}

export function loginHrefFor(email: string): string {
  const trimmed = email.trim();
  return trimmed ? `/login?email=${encodeURIComponent(trimmed)}` : "/login";
}

// We cannot see whether a resend really went out, so the message must not claim it did.
export function resendToastCopy(email: string): { title: string; description: string } {
  return {
    title: "Check your inbox",
    description: `If ${email} still needs confirming, a new link is on its way. Already confirmed? Log in instead.`,
  };
}
