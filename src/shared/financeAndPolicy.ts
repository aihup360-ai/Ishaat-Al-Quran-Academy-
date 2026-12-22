import crypto from 'node:crypto';
import type {
  AttendanceConfirmationSource,
  ClassSessionStatus,
  CurrencyCode,
  PartyAttendanceStatus,
} from './types';

export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const rounded = roundMoney(amount);
  if (currency === 'PKR') {
    return `PKR ${rounded.toLocaleString('en-US', {
      minimumFractionDigits: rounded % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `$${rounded.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface RateResolutionInput {
  teacherDefaultRate: number;
  teacherCurrency: CurrencyCode;
  individualRate?: number | null;
  individualCurrency?: CurrencyCode | null;
}

export interface ResolvedRate {
  rate: number;
  currency: CurrencyCode;
  source: 'individual' | 'teacher_default';
}

export function resolveApplicableHourlyRate(
  input: RateResolutionInput
): ResolvedRate {
  if (
    input.individualRate !== null &&
    input.individualRate !== undefined &&
    Number.isFinite(input.individualRate) &&
    input.individualRate > 0
  ) {
    return {
      rate: roundMoney(input.individualRate),
      currency: input.individualCurrency ?? input.teacherCurrency,
      source: 'individual',
    };
  }
  return {
    rate: roundMoney(input.teacherDefaultRate),
    currency: input.teacherCurrency,
    source: 'teacher_default',
  };
}

export function calculateClassFee(
  hourlyRate: number,
  durationMinutes: number
): number {
  if (hourlyRate < 0 || durationMinutes <= 0) return 0;
  return roundMoney(hourlyRate * (durationMinutes / 60));
}

export interface AttendancePolicyInput {
  scheduledStartUtc: string;
  scheduledDurationMinutes: number;
  actualBillableMinutes?: number | null;
  rateSnapshot: number;
  teacherPresent: boolean;
  studentPresent: boolean;
  studentCancelledInAdvance?: boolean;
  cancellationTimestamp?: string | null;
  hasTeacherEvidence: boolean;
  hasStudentEvidence?: boolean;
  isAdminOverride?: boolean;
}

export interface AttendancePolicyOutcome {
  classStatus: ClassSessionStatus;
  teacherAttendanceStatus: PartyAttendanceStatus;
  studentAttendanceStatus: PartyAttendanceStatus;
  confirmationSource: AttendanceConfirmationSource;
  studentCharged: boolean;
  teacherEarned: boolean;
  billableMinutes: number;
  feeAmount: number;
  teacherEarningAmount: number;
  requiresAdminReview: boolean;
  policyCase: 'CASE_A' | 'CASE_B' | 'CASE_C' | 'CASE_D' | 'EVIDENCE_REQUIRED';
  reason: string;
}

/**
 * Evaluates exact academy attendance & financial policy:
 * - Case C: Teacher absent -> student NOT charged, teacher earns 0 (even if student also absent).
 * - Case B: Student cancelled BEFORE scheduled start -> student NOT charged, teacher earns 0.
 * - Evidence gate: Manual teacher mark without live join/admin verification cannot auto-generate earnings.
 * - Case A: Teacher present (verified evidence) + student absent without prior notice -> student charged full scheduled fee, teacher earns full fee.
 * - Case D: Both present -> completed, fee = rateSnapshot * actualBillableMinutes / 60.
 */
export function evaluateAttendancePolicy(
  input: AttendancePolicyInput
): AttendancePolicyOutcome {
  const scheduledStartMs = new Date(input.scheduledStartUtc).getTime();

  // Server-side verification of whether cancellation happened before class began
  if (input.studentCancelledInAdvance) {
    const cancelMs = input.cancellationTimestamp
      ? new Date(input.cancellationTimestamp).getTime()
      : Date.now();
    const isBeforeStart = Number.isFinite(cancelMs) && cancelMs < scheduledStartMs;

    if (isBeforeStart) {
      return {
        classStatus: 'Student Cancelled in Advance',
        teacherAttendanceStatus: input.teacherPresent ? 'present' : 'pending',
        studentAttendanceStatus: 'cancelled_advance',
        confirmationSource: input.isAdminOverride
          ? 'admin_override'
          : 'student_advance_notice',
        studentCharged: false,
        teacherEarned: false,
        billableMinutes: 0,
        feeAmount: 0,
        teacherEarningAmount: 0,
        requiresAdminReview: false,
        policyCase: 'CASE_B',
        reason:
          'Student informed teacher before scheduled start time. No charge and no teacher earning.',
      };
    }
  }

  // Case C: Teacher absent (even if student is also absent)
  if (!input.teacherPresent) {
    return {
      classStatus: 'Teacher Absent',
      teacherAttendanceStatus: 'absent',
      studentAttendanceStatus: input.studentPresent ? 'present' : 'absent',
      confirmationSource: input.isAdminOverride
        ? 'admin_override'
        : 'teacher_manual_with_evidence',
      studentCharged: false,
      teacherEarned: false,
      billableMinutes: 0,
      feeAmount: 0,
      teacherEarningAmount: 0,
      requiresAdminReview: true,
      policyCase: 'CASE_C',
      reason:
        'Teacher absent. Student is never charged and teacher earns nothing; flagged for admin review.',
    };
  }

  // Evidence verification gate: teacher cannot self-mark present to generate earnings without evidence
  if (!input.hasTeacherEvidence && !input.isAdminOverride) {
    return {
      classStatus: 'Disputed — Pending Admin Review',
      teacherAttendanceStatus: 'present',
      studentAttendanceStatus: input.studentPresent ? 'present' : 'absent',
      confirmationSource: 'teacher_manual_unverified',
      studentCharged: false,
      teacherEarned: false,
      billableMinutes: 0,
      feeAmount: 0,
      teacherEarningAmount: 0,
      requiresAdminReview: true,
      policyCase: 'EVIDENCE_REQUIRED',
      reason:
        'Teacher marked present without live classroom attendance evidence. Held for admin verification before generating fee or earning.',
    };
  }

  // Case A: Teacher present with evidence, student absent without prior notice
  if (input.teacherPresent && !input.studentPresent) {
    const fullScheduledFee = calculateClassFee(
      input.rateSnapshot,
      input.scheduledDurationMinutes
    );
    return {
      classStatus: 'Student Absent — No Prior Notice',
      teacherAttendanceStatus: 'present',
      studentAttendanceStatus: 'absent',
      confirmationSource: input.isAdminOverride
        ? 'admin_override'
        : 'live_classroom_evidence',
      studentCharged: true,
      teacherEarned: true,
      billableMinutes: input.scheduledDurationMinutes,
      feeAmount: fullScheduledFee,
      teacherEarningAmount: fullScheduledFee,
      requiresAdminReview: false,
      policyCase: 'CASE_A',
      reason:
        'Teacher present on time with evidence; student absent without prior notice. Full scheduled fee charged and credited to teacher.',
    };
  }

  // Case D: Both teacher and student present -> Completed
  const billableMinutes =
    input.actualBillableMinutes && input.actualBillableMinutes > 0
      ? input.actualBillableMinutes
      : input.scheduledDurationMinutes;
  const computedFee = calculateClassFee(input.rateSnapshot, billableMinutes);

  return {
    classStatus: 'Completed',
    teacherAttendanceStatus: 'present',
    studentAttendanceStatus: 'present',
    confirmationSource: input.isAdminOverride
      ? 'admin_override'
      : input.hasStudentEvidence
        ? 'live_classroom_evidence'
        : 'teacher_manual_with_evidence',
    studentCharged: true,
    teacherEarned: true,
    billableMinutes,
    feeAmount: computedFee,
    teacherEarningAmount: computedFee,
    requiresAdminReview: false,
    policyCase: 'CASE_D',
    reason:
      'Both teacher and student attended. Completed class fee calculated from snapshotted hourly rate and billable duration.',
  };
}

export interface StudentPaymentEligibilityInput {
  outstandingBalance: number;
  currency: CurrencyCode;
  minPaymentUsd: number;
  pkrPerUsdRate: number;
  lastSuccessfulPaymentAt: string | null;
  earliestUnpaidFeeAt: string | null;
  waitingDays: number;
  now?: Date;
}

export interface StudentPaymentEligibilityResult {
  eligible: boolean;
  outstandingBalance: number;
  currency: CurrencyCode;
  minimumRequiredAmount: number;
  meetsMinimumThreshold: boolean;
  meetsSevenDayCycle: boolean;
  nextEligibleDateIso: string | null;
  daysRemaining: number;
  blockingReason: string | null;
}

export function evaluateStudentPaymentEligibility(
  input: StudentPaymentEligibilityInput
): StudentPaymentEligibilityResult {
  const now = input.now ?? new Date();
  const outstanding = roundMoney(Math.max(0, input.outstandingBalance));
  const minRequired =
    input.currency === 'USD'
      ? roundMoney(input.minPaymentUsd)
      : roundMoney(input.minPaymentUsd * input.pkrPerUsdRate);

  const meetsMinimum = outstanding >= minRequired && outstanding > 0;

  // 7-day cycle starts from last successful payment (or earliest unpaid fee if never paid yet, or immediately eligible once 7 days pass / first cycle)
  let nextEligibleDate: Date | null = null;
  let meetsCycle = true;
  let daysRemaining = 0;

  const anchorIso = input.lastSuccessfulPaymentAt;
  if (anchorIso) {
    const anchor = new Date(anchorIso);
    nextEligibleDate = new Date(
      anchor.getTime() + input.waitingDays * 24 * 60 * 60 * 1000
    );
    if (now.getTime() < nextEligibleDate.getTime()) {
      meetsCycle = false;
      daysRemaining = Math.ceil(
        (nextEligibleDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
      );
    }
  } else if (input.earliestUnpaidFeeAt) {
    const firstFee = new Date(input.earliestUnpaidFeeAt);
    nextEligibleDate = new Date(
      firstFee.getTime() + input.waitingDays * 24 * 60 * 60 * 1000
    );
    if (now.getTime() < nextEligibleDate.getTime()) {
      meetsCycle = false;
      daysRemaining = Math.ceil(
        (nextEligibleDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
      );
    }
  }

  let blockingReason: string | null = null;
  if (outstanding <= 0) {
    blockingReason = 'No outstanding fees due.';
  } else if (!meetsCycle && nextEligibleDate) {
    blockingReason = `Weekly payment cycle opens on ${nextEligibleDate.toISOString().slice(0, 10)} (${daysRemaining} day(s) remaining).`;
  } else if (!meetsMinimum) {
    blockingReason = `Minimum payment is ${formatCurrency(minRequired, input.currency)} (${input.minPaymentUsd} USD equivalent). Accumulate more completed classes before paying.`;
  }

  return {
    eligible: outstanding > 0 && meetsMinimum && meetsCycle,
    outstandingBalance: outstanding,
    currency: input.currency,
    minimumRequiredAmount: minRequired,
    meetsMinimumThreshold: meetsMinimum,
    meetsSevenDayCycle: meetsCycle,
    nextEligibleDateIso: nextEligibleDate ? nextEligibleDate.toISOString() : null,
    daysRemaining,
    blockingReason,
  };
}

export interface TeacherWithdrawalEligibilityInput {
  availableBalance: number;
  currency: CurrencyCode;
  hasActiveRequest: boolean;
  lastPaidOrCycleAnchorAt: string | null;
  waitingDays: number;
  now?: Date;
}

export interface TeacherWithdrawalEligibilityResult {
  eligible: boolean;
  fullWithdrawalAmount: number;
  currency: CurrencyCode;
  nextEligibleDateIso: string | null;
  daysRemaining: number;
  blockingReason: string | null;
}

export function evaluateTeacherWithdrawalEligibility(
  input: TeacherWithdrawalEligibilityInput
): TeacherWithdrawalEligibilityResult {
  const now = input.now ?? new Date();
  const available = roundMoney(Math.max(0, input.availableBalance));

  if (input.hasActiveRequest) {
    return {
      eligible: false,
      fullWithdrawalAmount: available,
      currency: input.currency,
      nextEligibleDateIso: null,
      daysRemaining: 0,
      blockingReason:
        'A withdrawal request is already pending or approved for your available balance.',
    };
  }

  if (available <= 0) {
    return {
      eligible: false,
      fullWithdrawalAmount: 0,
      currency: input.currency,
      nextEligibleDateIso: null,
      daysRemaining: 0,
      blockingReason: 'No available earnings ready for withdrawal.',
    };
  }

  let nextEligibleDate: Date | null = null;
  let daysRemaining = 0;
  let meetsCycle = true;

  if (input.lastPaidOrCycleAnchorAt) {
    const anchor = new Date(input.lastPaidOrCycleAnchorAt);
    nextEligibleDate = new Date(
      anchor.getTime() + input.waitingDays * 24 * 60 * 60 * 1000
    );
    if (now.getTime() < nextEligibleDate.getTime()) {
      meetsCycle = false;
      daysRemaining = Math.ceil(
        (nextEligibleDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
      );
    }
  }

  return {
    eligible: meetsCycle && available > 0,
    fullWithdrawalAmount: available,
    currency: input.currency,
    nextEligibleDateIso: nextEligibleDate ? nextEligibleDate.toISOString() : null,
    daysRemaining,
    blockingReason:
      !meetsCycle && nextEligibleDate
        ? `Next withdrawal window opens on ${nextEligibleDate.toISOString().slice(0, 10)} (${daysRemaining} day(s) remaining).`
        : null,
  };
}

/**
 * Verifies Safepay webhook HMAC-SHA256 signature (`X-SFPY-SIGNATURE`).
 */
export function verifySafepayWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const normalizedIncoming = signatureHeader.replace(/^sha256=/i, '').trim();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(normalizedIncoming, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const CLASSROOM_JOIN_WINDOW_BEFORE_MS = 15 * 60 * 1000;
export const CLASSROOM_JOIN_WINDOW_AFTER_MS = 15 * 60 * 1000;
export const MIN_VERIFIED_PRESENCE_SECONDS = 30;

export function evaluateClassroomJoinWindow(params: {
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  now?: Date;
}): {
  allowed: boolean;
  reason: string;
  windowStartIso: string;
  windowEndIso: string;
} {
  const nowMs = (params.now ?? new Date()).getTime();
  const startMs = new Date(params.scheduledStartUtc).getTime();
  const endMs = new Date(params.scheduledEndUtc).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return {
      allowed: false,
      reason: 'Invalid class schedule window.',
      windowStartIso: params.scheduledStartUtc,
      windowEndIso: params.scheduledEndUtc,
    };
  }
  const windowStartMs = startMs - CLASSROOM_JOIN_WINDOW_BEFORE_MS;
  const windowEndMs = endMs + CLASSROOM_JOIN_WINDOW_AFTER_MS;

  if (nowMs < windowStartMs) {
    return {
      allowed: false,
      reason:
        'Live classroom opens 15 minutes before the scheduled start time.',
      windowStartIso: new Date(windowStartMs).toISOString(),
      windowEndIso: new Date(windowEndMs).toISOString(),
    };
  }
  if (nowMs > windowEndMs) {
    return {
      allowed: false,
      reason:
        'Live classroom attendance window closed 15 minutes after the scheduled end time.',
      windowStartIso: new Date(windowStartMs).toISOString(),
      windowEndIso: new Date(windowEndMs).toISOString(),
    };
  }
  return {
    allowed: true,
    reason: 'Within scheduled live classroom window.',
    windowStartIso: new Date(windowStartMs).toISOString(),
    windowEndIso: new Date(windowEndMs).toISOString(),
  };
}

export function hasVerifiedPresenceEvidence(params: {
  joinTime: string | null | undefined;
  leaveTime?: string | null;
  lastHeartbeatAt?: string | null;
  presenceSeconds?: number | null;
  minSeconds?: number;
}): boolean {
  if (!params.joinTime) return false;
  const joinMs = new Date(params.joinTime).getTime();
  if (!Number.isFinite(joinMs)) return false;

  const minSec = params.minSeconds ?? MIN_VERIFIED_PRESENCE_SECONDS;
  if ((params.presenceSeconds ?? 0) >= minSec) return true;

  if (params.leaveTime) {
    const leaveMs = new Date(params.leaveTime).getTime();
    if (Number.isFinite(leaveMs) && leaveMs - joinMs >= minSec * 1000) {
      return true;
    }
  }
  if (params.lastHeartbeatAt) {
    const hbMs = new Date(params.lastHeartbeatAt).getTime();
    if (Number.isFinite(hbMs) && hbMs - joinMs >= minSec * 1000) {
      return true;
    }
  }
  return false;
}

