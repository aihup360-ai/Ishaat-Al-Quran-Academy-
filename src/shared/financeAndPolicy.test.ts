import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  calculateClassFee,
  evaluateAttendancePolicy,
  evaluateClassroomJoinWindow,
  evaluateStudentPaymentEligibility,
  evaluateTeacherWithdrawalEligibility,
  formatCurrency,
  hasVerifiedPresenceEvidence,
  resolveApplicableHourlyRate,
  verifySafepayWebhookSignature,
} from './financeAndPolicy';

test('individual student hourly rate overrides teacher default rate', () => {
  const defaultResolved = resolveApplicableHourlyRate({
    teacherDefaultRate: 6,
    teacherCurrency: 'USD',
    individualRate: null,
  });
  assert.deepEqual(defaultResolved, {
    rate: 6,
    currency: 'USD',
    source: 'teacher_default',
  });

  const customResolved = resolveApplicableHourlyRate({
    teacherDefaultRate: 6,
    teacherCurrency: 'USD',
    individualRate: 8,
    individualCurrency: 'USD',
  });
  assert.deepEqual(customResolved, {
    rate: 8,
    currency: 'USD',
    source: 'individual',
  });
});

test('hourly fee formula calculates 30m, 45m, 60m, and 90m accurately', () => {
  assert.equal(calculateClassFee(8, 60), 8);
  assert.equal(calculateClassFee(8, 30), 4);
  assert.equal(calculateClassFee(8, 45), 6);
  assert.equal(calculateClassFee(8, 90), 12);
  assert.equal(calculateClassFee(1000, 45), 750);
});

test('Case A: Teacher present with evidence + Student absent without prior notice charges student & credits teacher', () => {
  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: '2026-12-10T10:00:00.000Z',
    scheduledDurationMinutes: 60,
    rateSnapshot: 7,
    teacherPresent: true,
    studentPresent: false,
    studentCancelledInAdvance: false,
    hasTeacherEvidence: true,
  });
  assert.equal(outcome.policyCase, 'CASE_A');
  assert.equal(outcome.classStatus, 'Student Absent — No Prior Notice');
  assert.equal(outcome.studentCharged, true);
  assert.equal(outcome.teacherEarned, true);
  assert.equal(outcome.feeAmount, 7);
  assert.equal(outcome.teacherEarningAmount, 7);
});

test('Case B: Student cancelled BEFORE scheduled start does not charge student or pay teacher', () => {
  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: '2026-12-10T10:00:00.000Z',
    scheduledDurationMinutes: 60,
    rateSnapshot: 7,
    teacherPresent: true,
    studentPresent: false,
    studentCancelledInAdvance: true,
    cancellationTimestamp: '2026-12-10T08:30:00.000Z',
    hasTeacherEvidence: true,
  });
  assert.equal(outcome.policyCase, 'CASE_B');
  assert.equal(outcome.classStatus, 'Student Cancelled in Advance');
  assert.equal(outcome.studentCharged, false);
  assert.equal(outcome.teacherEarned, false);
  assert.equal(outcome.feeAmount, 0);
});

test('Late cancellation AFTER scheduled start falls back to Case A no-prior-notice policy', () => {
  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: '2026-12-10T10:00:00.000Z',
    scheduledDurationMinutes: 60,
    rateSnapshot: 7,
    teacherPresent: true,
    studentPresent: false,
    studentCancelledInAdvance: true,
    cancellationTimestamp: '2026-12-10T10:05:00.000Z',
    hasTeacherEvidence: true,
  });
  assert.equal(outcome.policyCase, 'CASE_A');
  assert.equal(outcome.studentCharged, true);
});

test('Case C: Teacher absent never charges student or pays teacher, even if student also absent', () => {
  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: '2026-12-10T10:00:00.000Z',
    scheduledDurationMinutes: 60,
    rateSnapshot: 10,
    teacherPresent: false,
    studentPresent: false,
    hasTeacherEvidence: false,
  });
  assert.equal(outcome.policyCase, 'CASE_C');
  assert.equal(outcome.classStatus, 'Teacher Absent');
  assert.equal(outcome.studentCharged, false);
  assert.equal(outcome.teacherEarned, false);
  assert.equal(outcome.requiresAdminReview, true);
});

test('Manual teacher presence without classroom evidence is held for admin review', () => {
  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: '2026-12-10T10:00:00.000Z',
    scheduledDurationMinutes: 60,
    rateSnapshot: 8,
    teacherPresent: true,
    studentPresent: true,
    hasTeacherEvidence: false,
    isAdminOverride: false,
  });
  assert.equal(outcome.policyCase, 'EVIDENCE_REQUIRED');
  assert.equal(outcome.studentCharged, false);
  assert.equal(outcome.teacherEarned, false);
  assert.equal(outcome.requiresAdminReview, true);
});

test('Case D: Both present with evidence computes fee from snapshotted rate and billable duration', () => {
  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: '2026-12-10T10:00:00.000Z',
    scheduledDurationMinutes: 60,
    actualBillableMinutes: 45,
    rateSnapshot: 8,
    teacherPresent: true,
    studentPresent: true,
    hasTeacherEvidence: true,
    hasStudentEvidence: true,
  });
  assert.equal(outcome.policyCase, 'CASE_D');
  assert.equal(outcome.classStatus, 'Completed');
  assert.equal(outcome.feeAmount, 6);
  assert.equal(outcome.teacherEarningAmount, 6);
});

test('Student 7-day payment eligibility & $10 minimum rule', () => {
  const now = new Date('2026-12-14T12:00:00.000Z');
  // Below $10 minimum
  const belowMin = evaluateStudentPaymentEligibility({
    outstandingBalance: 8,
    currency: 'USD',
    minPaymentUsd: 10,
    pkrPerUsdRate: 278,
    lastSuccessfulPaymentAt: '2026-12-01T12:00:00.000Z',
    earliestUnpaidFeeAt: '2026-12-03T12:00:00.000Z',
    waitingDays: 7,
    now,
  });
  assert.equal(belowMin.eligible, false);
  assert.equal(belowMin.meetsMinimumThreshold, false);

  // Within 7-day waiting period after last payment
  const tooSoon = evaluateStudentPaymentEligibility({
    outstandingBalance: 25,
    currency: 'USD',
    minPaymentUsd: 10,
    pkrPerUsdRate: 278,
    lastSuccessfulPaymentAt: '2026-12-10T12:00:00.000Z',
    earliestUnpaidFeeAt: '2026-12-11T12:00:00.000Z',
    waitingDays: 7,
    now,
  });
  assert.equal(tooSoon.eligible, false);
  assert.equal(tooSoon.meetsSevenDayCycle, false);

  // Eligible on day 8 with PKR equivalent >= 10 USD (2780 PKR)
  const eligiblePkr = evaluateStudentPaymentEligibility({
    outstandingBalance: 3500,
    currency: 'PKR',
    minPaymentUsd: 10,
    pkrPerUsdRate: 278,
    lastSuccessfulPaymentAt: '2026-12-06T12:00:00.000Z',
    earliestUnpaidFeeAt: '2026-12-07T12:00:00.000Z',
    waitingDays: 7,
    now,
  });
  assert.equal(eligiblePkr.eligible, true);
  assert.equal(eligiblePkr.minimumRequiredAmount, 2780);
});

test('Teacher withdrawal eligibility enforces 7-day cycle and prevents duplicate active request', () => {
  const now = new Date('2026-12-14T12:00:00.000Z');
  const dupBlocked = evaluateTeacherWithdrawalEligibility({
    availableBalance: 50,
    currency: 'USD',
    hasActiveRequest: true,
    lastPaidOrCycleAnchorAt: '2026-12-01T12:00:00.000Z',
    waitingDays: 7,
    now,
  });
  assert.equal(dupBlocked.eligible, false);

  const eligible = evaluateTeacherWithdrawalEligibility({
    availableBalance: 50,
    currency: 'USD',
    hasActiveRequest: false,
    lastPaidOrCycleAnchorAt: '2026-12-05T12:00:00.000Z',
    waitingDays: 7,
    now,
  });
  assert.equal(eligible.eligible, true);
  assert.equal(eligible.fullWithdrawalAmount, 50);
});

test('Safepay HMAC-SHA256 webhook signature verification rejects tampered payloads', () => {
  const secret = 'test_webhook_secret_123';
  const payload = JSON.stringify({ tracker: 'track_123', state: 'PAID' });
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(verifySafepayWebhookSignature(payload, sig, secret), true);
  assert.equal(verifySafepayWebhookSignature(payload + ' ', sig, secret), false);
  assert.equal(verifySafepayWebhookSignature(payload, 'invalid', secret), false);
});

test('Classroom join window permits [-15m, +15m] and rejects early/expired attempts', () => {
  const start = '2026-12-15T10:00:00.000Z';
  const end = '2026-12-15T11:00:00.000Z';

  assert.equal(
    evaluateClassroomJoinWindow({
      scheduledStartUtc: start,
      scheduledEndUtc: end,
      now: new Date('2026-12-15T09:40:00.000Z'),
    }).allowed,
    false
  );
  assert.equal(
    evaluateClassroomJoinWindow({
      scheduledStartUtc: start,
      scheduledEndUtc: end,
      now: new Date('2026-12-15T09:46:00.000Z'),
    }).allowed,
    true
  );
  assert.equal(
    evaluateClassroomJoinWindow({
      scheduledStartUtc: start,
      scheduledEndUtc: end,
      now: new Date('2026-12-15T11:14:00.000Z'),
    }).allowed,
    true
  );
  assert.equal(
    evaluateClassroomJoinWindow({
      scheduledStartUtc: start,
      scheduledEndUtc: end,
      now: new Date('2026-12-15T11:16:00.000Z'),
    }).allowed,
    false
  );
});

test('Verified presence evidence requires join timestamp and >=30s heartbeat or leave duration', () => {
  assert.equal(
    hasVerifiedPresenceEvidence({
      joinTime: null,
      presenceSeconds: 120,
    }),
    false
  );
  assert.equal(
    hasVerifiedPresenceEvidence({
      joinTime: '2026-12-15T10:00:00.000Z',
      leaveTime: '2026-12-15T10:00:05.000Z',
      presenceSeconds: 5,
    }),
    false
  );
  assert.equal(
    hasVerifiedPresenceEvidence({
      joinTime: '2026-12-15T10:00:00.000Z',
      lastHeartbeatAt: '2026-12-15T10:00:35.000Z',
      presenceSeconds: 35,
    }),
    true
  );
  assert.equal(
    hasVerifiedPresenceEvidence({
      joinTime: '2026-12-15T10:00:00.000Z',
      leaveTime: '2026-12-15T10:01:00.000Z',
    }),
    true
  );
});

test('formatCurrency formats USD and PKR accurately including zero values', () => {
  assert.equal(formatCurrency(0, 'USD'), '$0.00');
  assert.equal(formatCurrency(0, 'PKR'), 'PKR 0');
  assert.equal(formatCurrency(8.5, 'USD'), '$8.50');
  assert.equal(formatCurrency(1250, 'PKR'), 'PKR 1,250');
});
