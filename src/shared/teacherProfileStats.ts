export type PlatformExperienceLabel =
  | 'New Teacher'
  | 'Experienced Teacher'
  | 'Established Teacher';

export type PlatformExperienceTier = 'new' | 'experienced' | 'established';

export interface PlatformMembershipInfo {
  joinedAtIso: string;
  memberDays: number;
  durationLabel: string;
  experienceLabel: PlatformExperienceLabel;
  experienceTier: PlatformExperienceTier;
}

export const OFFICIAL_ACADEMY_NAME = 'Ishaat Al Quran Academy';
export const OFFICIAL_ACADEMY_WHATSAPP = '+92 315 8765022';
export const OFFICIAL_ACADEMY_EMAIL = 'ishaatalquranacademy@gmail.com';

/**
 * Parses SQLite UTC timestamps ("YYYY-MM-DD HH:MM:SS") or ISO-8601 strings reliably as UTC Dates.
 */
export function parsePlatformTimestamp(raw: string | null | undefined, fallbackNow = new Date()): Date {
  if (!raw || typeof raw !== 'string') return fallbackNow;
  const trimmed = raw.trim();
  if (!trimmed) return fallbackNow;

  // SQLite datetime('now') produces "YYYY-MM-DD HH:MM:SS" in UTC without 'T' or 'Z'
  const normalized =
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)
      ? `${trimmed.replace(' ', 'T')}Z`
      : trimmed;

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? fallbackNow : parsed;
}

/**
 * Computes consistent platform membership duration & tier label from original account registration date.
 * Thresholds applied equally across all teachers:
 * - New Teacher: < 90 days on the platform
 * - Experienced Teacher: 90 to < 365 days on the platform
 * - Established Teacher: >= 365 days on the platform
 */
export function computePlatformMembership(
  joinedAtRaw: string | null | undefined,
  now = new Date()
): PlatformMembershipInfo {
  const joinedDate = parsePlatformTimestamp(joinedAtRaw, now);
  const diffMs = Math.max(0, now.getTime() - joinedDate.getTime());
  const memberDays = Math.floor(diffMs / 86_400_000);

  let durationLabel: string;
  if (memberDays < 7) {
    durationLabel = 'Joined recently';
  } else if (memberDays < 60) {
    durationLabel = `Member for ${memberDays} day${memberDays === 1 ? '' : 's'}`;
  } else if (memberDays < 365) {
    const months = Math.max(2, Math.floor(memberDays / 30));
    durationLabel = `Member for ${months} month${months === 1 ? '' : 's'}`;
  } else {
    const years = Math.floor(memberDays / 365);
    durationLabel = `Member for ${years} year${years === 1 ? '' : 's'}`;
  }

  let experienceLabel: PlatformExperienceLabel;
  let experienceTier: PlatformExperienceTier;
  if (memberDays < 90) {
    experienceLabel = 'New Teacher';
    experienceTier = 'new';
  } else if (memberDays < 365) {
    experienceLabel = 'Experienced Teacher';
    experienceTier = 'experienced';
  } else {
    experienceLabel = 'Established Teacher';
    experienceTier = 'established';
  }

  return {
    joinedAtIso: joinedDate.toISOString(),
    memberDays,
    durationLabel,
    experienceLabel,
    experienceTier,
  };
}

/**
 * Formats a student reviewer name for public teacher profiles without exposing full identity details.
 * Example: "Zainab Fatima" -> "Zainab F."
 */
export function formatPublicReviewerName(fullName: string | null | undefined): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Verified Student';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

/**
 * Builds a clean https://wa.me/<digits> URL from a formatted WhatsApp contact number.
 */
export function buildWhatsAppHref(whatsappNumber: string | null | undefined): string {
  const digits = String(whatsappNumber || OFFICIAL_ACADEMY_WHATSAPP).replace(/\D/g, '');
  return `https://wa.me/${digits || '923158765022'}`;
}
