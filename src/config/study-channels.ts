import { SIGNUP_OPEN } from "@/config/launch";

export const STUDY_CHANNELS: Record<string, { source: string; medium: string }> = {
  fb: { source: "facebook", medium: "group" },
  nd: { source: "nextdoor", medium: "community" },
  li: { source: "linkedin", medium: "social" },
  x: { source: "x", medium: "social" },
  rd: { source: "reddit", medium: "community" },
  tx: { source: "direct_message", medium: "personal" },
  em: { source: "email", medium: "personal" },
  qr: { source: "flyer", medium: "print" },
  ig: { source: "instagram", medium: "social" },
};

export function studyChannelTarget(code: string, group: string | null, open: boolean = SIGNUP_OPEN) {
  const channel = Object.prototype.hasOwnProperty.call(STUDY_CHANNELS, code) ? STUDY_CHANNELS[code] : undefined;
  const params = new URLSearchParams({
    utm_source: channel?.source ?? "other",
    utm_campaign: open ? "launch" : "founding_study",
  });
  if (channel) params.set("utm_medium", channel.medium);
  if (group) params.set("utm_content", group.slice(0, 200));
  return `${open ? "/" : "/real-week-project"}?${params}`;
}