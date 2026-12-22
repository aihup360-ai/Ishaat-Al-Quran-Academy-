import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatQualificationsSummary,
  getCurrencyInfo,
  mapSpecializationsToCoreSubjectNames,
  resolveCountryDefaults,
  sanitizeCertificateDataUrl,
  sanitizeTeacherAvailabilitySlots,
  sanitizeTeacherQualifications,
  searchCountries,
  TEACHER_SPECIALIZATION_CATALOG,
  validateEmailAddress,
  validateTeacherStep3Profile,
  validateWhatsAppNumber,
} from './countryData';

test('country mapping resolves Pakistan, US, UK, Saudi Arabia, and UAE currencies and timezones accurately', () => {
  const pk = resolveCountryDefaults('Pakistan');
  assert.equal(pk.code, 'PK');
  assert.equal(pk.callingCode, '+92');
  assert.equal(pk.defaultTimezone, 'Asia/Karachi');
  assert.equal(pk.localCurrencyCode, 'PKR');
  assert.equal(pk.localCurrencyName, 'Pakistani Rupee');

  const us = resolveCountryDefaults('United States');
  assert.equal(us.code, 'US');
  assert.equal(us.callingCode, '+1');
  assert.equal(us.defaultTimezone, 'America/New_York');
  assert.equal(us.localCurrencyCode, 'USD');

  const uk = resolveCountryDefaults('United Kingdom');
  assert.equal(uk.code, 'GB');
  assert.equal(uk.callingCode, '+44');
  assert.equal(uk.defaultTimezone, 'Europe/London');
  assert.equal(uk.localCurrencyCode, 'GBP');
  assert.equal(uk.localCurrencyName, 'British Pound');

  const sa = resolveCountryDefaults('Saudi Arabia');
  assert.equal(sa.code, 'SA');
  assert.equal(sa.callingCode, '+966');
  assert.equal(sa.defaultTimezone, 'Asia/Riyadh');
  assert.equal(sa.localCurrencyCode, 'SAR');
  assert.equal(sa.localCurrencyName, 'Saudi Riyal');

  const ae = resolveCountryDefaults('UAE');
  assert.equal(ae.code, 'AE');
  assert.equal(ae.callingCode, '+971');
  assert.equal(ae.defaultTimezone, 'Asia/Dubai');
  assert.equal(ae.localCurrencyCode, 'AED');
  assert.equal(ae.localCurrencyName, 'UAE Dirham');
});

test('country search matches country names, calling codes, and currency codes', () => {
  assert.ok(searchCountries('Saudi').some((c) => c.code === 'SA'));
  assert.ok(searchCountries('+971').some((c) => c.code === 'AE'));
  assert.ok(searchCountries('GBP').some((c) => c.code === 'GB'));
});

test('email and WhatsApp number validators reject malformed values and normalize valid entries', () => {
  assert.equal(validateEmailAddress('student@gmail.com'), true);
  assert.equal(validateEmailAddress('bad-email'), false);
  assert.equal(validateEmailAddress('a@b'), false);

  const validWa = validateWhatsAppNumber('+92', '300-1234567');
  assert.equal(validWa.valid, true);
  assert.equal(validWa.normalized, '+92 3001234567');

  const shortWa = validateWhatsAppNumber('+92', '123');
  assert.equal(shortWa.valid, false);

  assert.equal(getCurrencyInfo('SAR').symbol, 'SAR');
  assert.equal(getCurrencyInfo('GBP').symbol, '£');
});

test('teacher specializations cover Quran and Urdu tracks and map cleanly to core subjects', () => {
  assert.ok(TEACHER_SPECIALIZATION_CATALOG.some((s) => s.label === 'Urdu Language'));
  assert.ok(TEACHER_SPECIALIZATION_CATALOG.some((s) => s.label === 'Urdu Reading and Writing'));
  assert.ok(TEACHER_SPECIALIZATION_CATALOG.some((s) => s.label === 'Urdu Grammar and Conversation'));
  assert.ok(TEACHER_SPECIALIZATION_CATALOG.some((s) => s.label === 'Quran with Tajweed'));

  const mapped = mapSpecializationsToCoreSubjectNames([
    'Quran with Tajweed',
    'Urdu Language',
    'Urdu Grammar and Conversation',
  ]);
  assert.deepEqual(mapped.sort(), ['Islamic Studies', 'Tajweed']);
});

test('teacher qualification, certificate, and availability sanitizers guard bad payloads', () => {
  assert.deepEqual(sanitizeCertificateDataUrl('data:text/html;base64,PHNjcmlwdD4='), {});
  const goodCert = sanitizeCertificateDataUrl('data:image/png;base64,AAAA');
  assert.equal(goodCert.certificateMimeType, 'image/png');

  const quals = sanitizeTeacherQualifications([
    {
      qualificationName: 'Shahadat-ul-Alimiyyah',
      institution: 'Wifaq-ul-Madaris',
      yearCompleted: '2021',
      gradeOrMarks: 'Mumtaz (A+)',
      certificateFileName: 'ijazah.pdf',
      certificateDataUrl: 'data:application/pdf;base64,JVBERi0=',
    },
    { qualificationName: '' },
  ]);
  assert.equal(quals.length, 1);
  assert.match(formatQualificationsSummary(quals), /Shahadat-ul-Alimiyyah.*Wifaq-ul-Madaris.*2021/);

  const slots = sanitizeTeacherAvailabilitySlots(
    [
      { dayOfWeek: 'Monday', startTime: '09:00', endTime: '12:00', timezone: 'Asia/Karachi' },
      { dayOfWeek: 'Tuesday', startTime: '14:00', endTime: '12:00', timezone: 'Asia/Karachi' },
      { dayOfWeek: 'InvalidDay', startTime: '09:00', endTime: '10:00', timezone: 'UTC' },
    ],
    'Asia/Karachi'
  );
  assert.equal(slots.length, 1);
  assert.equal(slots[0].dayOfWeek, 'Monday');

  const errs = validateTeacherStep3Profile({
    specializationsCount: 2,
    qualifications: quals,
    experienceYears: 5,
    onlineExperienceYears: 6,
    languagesCount: 2,
    availabilityCount: 1,
    availableDurationsCount: 2,
    defaultHourlyRate: 8,
    bio: 'Ijazah-certified teacher with experience teaching Tajweed and Urdu.',
  });
  assert.ok(errs.onlineExperienceYears);

  const okErrs = validateTeacherStep3Profile({
    specializationsCount: 2,
    qualifications: quals,
    experienceYears: 5,
    onlineExperienceYears: 3,
    languagesCount: 2,
    availabilityCount: 1,
    availableDurationsCount: 2,
    defaultHourlyRate: 8,
    bio: 'Ijazah-certified teacher with experience teaching Tajweed and Urdu.',
  });
  assert.deepEqual(okErrs, {});
});
