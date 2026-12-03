import { safeHttpsUrl } from "./sanitize";

export const SOCIAL_PLATFORMS = [
  { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/company", hosts: ["facebook.com", "fb.com"] },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/company/example", hosts: ["linkedin.com"] },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/company", hosts: ["instagram.com"] },
  { key: "twitter", label: "X (Twitter)", placeholder: "https://x.com/company", hosts: ["x.com", "twitter.com"] },
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]["key"];
export type SocialLinks = Partial<Record<SocialPlatform, string>>;

/** Blank is valid; supplied URLs must be HTTPS and belong to the selected platform. */
export function normalizeSocialLink(platform: SocialPlatform, input: string): string | null {
  const value = input.trim();
  if (!value) return "";
  if (value.length > 2048 || /[\s\\]/.test(value)) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  const safe = safeHttpsUrl(candidate);
  if (!safe) return null;
  const url = new URL(safe);
  const hosts = SOCIAL_PLATFORMS.find((entry) => entry.key === platform)?.hosts;
  if (!hosts?.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) return null;
  if (url.port || (url.pathname === "/" && !url.search)) return null;
  return safe.length <= 2048 ? safe : null;
}
