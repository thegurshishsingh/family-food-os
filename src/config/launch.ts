export const PUBLIC_SIGNUP_OPEN = true;

export const STUDY_CAPACITY = 15;
export const PUBLIC_LAUNCH_DATE = "December 18";
export const PUBLIC_LAUNCH_ISO_DATE = "2026-12-18";

export const STUDY_JOIN_HREF = "/real-week-project#join";
export const STUDY_SIGNUP_EMAIL_KEY = "ffos_study_signup_email";
export const STUDY_MODE_KEY = "ffos_study_mode";

/** Every piece of public copy that differs between the closed (study) and open (trial) states. */
export function launchCopy(open: boolean) {
  return open
    ? {
        label: "Start your free trial",
        shortLabel: "Start free",
        href: "/signup",
        heroPill: "Now open · Founding rate $4.99/mo + tax for families who join by Jan 31" as string | null,
        heroLine: "14 days free · 5-minute setup · Cancel before day 15 and pay nothing",
        trustRow: "14 days free · Add a card to start your trial · Cancel anytime",
      }
    : {
        label: "Join the founding study",
        shortLabel: "Join the founding study",
        href: STUDY_JOIN_HREF,
        heroPill: null as string | null,
        heroLine: `Open to everyone on ${PUBLIC_LAUNCH_DATE}. Our first ${STUDY_CAPACITY} families start now, free.`,
        trustRow: "Set up in 5 minutes · Cancel anytime",
      };
}

/**
 * Lovable editor/preview addresses only: id-preview--… on lovable.app, and lovableproject.com hosts.
 * The published *.lovable.app address is public, so it is NOT a preview host.
 */
export function isPreviewHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (host.startsWith("id-preview--") && host.endsWith(".lovable.app")) return true;
  return host === "lovableproject.com" || host.endsWith(".lovableproject.com");
}

/**
 * Whether sign-up is open on this address: the launch flag, or a Lovable editor/preview address.
 * familyfoodos.com, www.familyfoodos.com and the published *.lovable.app address follow the flag only.
 */
export function isSignupOpen(flag: boolean, hostname: string): boolean {
  return flag || isPreviewHost(hostname);
}

/** The sign-up state the site actually runs in. Use this, not the raw flag, in pages. */
export const SIGNUP_OPEN = isSignupOpen(
  PUBLIC_SIGNUP_OPEN,
  typeof window === "undefined" ? "" : window.location.hostname,
);

const copy = launchCopy(SIGNUP_OPEN);
export const PRIMARY_CTA_LABEL = copy.label;
export const PRIMARY_CTA_SHORT_LABEL = copy.shortLabel;
export const PRIMARY_CTA_HREF = copy.href;
export const HERO_PILL = copy.heroPill;
export const HERO_LINE = copy.heroLine;
export const FINAL_CTA_TRUST_ROW = copy.trustRow;

/** When sign-up is open the study page sends visitors home, keeping their query string. */
export function realWeekProjectRedirect(open: boolean, search: string): string | null {
  return open ? `/${search}` : null;
}
