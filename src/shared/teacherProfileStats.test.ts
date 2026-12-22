import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICIAL_ACADEMY_EMAIL,
  OFFICIAL_ACADEMY_WHATSAPP,
  buildWhatsAppHref,
  computePlatformMembership,
  formatPublicReviewerName,
} from './teacherProfileStats';

test('computePlatformMembership formats recent, day, month, and year durations consistently', () => {
  const now = new Date('2026-12-18T12:00:00.000Z');

  // 2 days -> Joined recently + New Teacher
  const recent = computePlatformMembership('2026-12-16 10:00:00', now);
  assert.equal(recent.memberDays, 2);
  assert.equal(recent.durationLabel, 'Joined recently');
  assert.equal(recent.experienceLabel, 'New Teacher');
  assert.equal(recent.experienceTier, 'new');

  // 30 days -> Member for 30 days + New Teacher (< 90 days)
  const thirtyDays = computePlatformMembership(
    new Date(now.getTime() - 30 * 86_400_000).toISOString(),
    now
  );
  assert.equal(thirtyDays.memberDays, 30);
  assert.equal(thirtyDays.durationLabel, 'Member for 30 days');
  assert.equal(thirtyDays.experienceLabel, 'New Teacher');

  // 180 days -> Member for 6 months + Experienced Teacher (90–364 days)
  const sixMonths = computePlatformMembership(
    new Date(now.getTime() - 180 * 86_400_000).toISOString(),
    now
  );
  assert.equal(sixMonths.memberDays, 180);
  assert.equal(sixMonths.durationLabel, 'Member for 6 months');
  assert.equal(sixMonths.experienceLabel, 'Experienced Teacher');
  assert.equal(sixMonths.experienceTier, 'experienced');

  // 400 days -> Member for 1 year + Established Teacher (>= 365 days)
  const overOneYear = computePlatformMembership(
    new Date(now.getTime() - 400 * 86_400_000).toISOString(),
    now
  );
  assert.equal(overOneYear.memberDays, 400);
  assert.equal(overOneYear.durationLabel, 'Member for 1 year');
  assert.equal(overOneYear.experienceLabel, 'Established Teacher');
  assert.equal(overOneYear.experienceTier, 'established');
});

test('formatPublicReviewerName protects student last name on public teacher profiles', () => {
  assert.equal(formatPublicReviewerName('Zainab Fatima'), 'Zainab F.');
  assert.equal(formatPublicReviewerName('Muhammad Tariq Mahmood'), 'Muhammad M.');
  assert.equal(formatPublicReviewerName('Hamza'), 'Hamza');
  assert.equal(formatPublicReviewerName(''), 'Verified Student');
});

test('official academy contact constants and WhatsApp link formatting are accurate', () => {
  assert.equal(OFFICIAL_ACADEMY_WHATSAPP, '+92 315 8765022');
  assert.equal(OFFICIAL_ACADEMY_EMAIL, 'ishaatalquranacademy@gmail.com');
  assert.equal(buildWhatsAppHref(OFFICIAL_ACADEMY_WHATSAPP), 'https://wa.me/923158765022');
});
