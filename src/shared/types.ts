export type UserRole = 'student' | 'teacher' | 'admin';
export type CurrencyCode = 'USD' | 'PKR';

export type SubjectName =
  | 'Noorani Qaida'
  | 'Tajweed'
  | 'Nazra Quran'
  | 'Hifz-ul-Quran'
  | 'Islamic Studies';

export type ClassSessionStatus =
  | 'Scheduled'
  | 'Completed'
  | 'Student Absent — No Prior Notice'
  | 'Student Cancelled in Advance'
  | 'Teacher Absent'
  | 'Cancelled'
  | 'Rescheduled'
  | 'Disputed — Pending Admin Review';

export type PartyAttendanceStatus =
  | 'pending'
  | 'present'
  | 'absent'
  | 'cancelled_advance';

export type AttendanceConfirmationSource =
  | 'live_classroom_evidence'
  | 'teacher_manual_with_evidence'
  | 'teacher_manual_unverified'
  | 'student_advance_notice'
  | 'admin_override';

export type WithdrawalStatus =
  | 'Pending'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Paid';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type PaymentPreference = 'whatsapp_manual' | 'online_safepay';

export interface PreferredScheduleSlot {
  day: string;
  time: string;
}

export interface PreferredSchedule {
  skipped: boolean;
  timezone: string;
  durationMinutes: number;
  slots: PreferredScheduleSlot[];
  notes: string;
}

export interface TeacherQualificationEntry {
  id: string;
  qualificationName: string;
  institution: string;
  yearCompleted: string;
  gradeOrMarks: string;
  certificateFileName?: string;
  certificateMimeType?: string;
  certificateDataUrl?: string;
}

export interface TeacherAvailabilitySlotInput {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  timezone: string;
}

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  activeMode: UserRole;
  canTeachAsAdmin: boolean;
  fullName: string;
  firstName?: string;
  lastName?: string;
  country: string;
  countryCode?: string;
  timezone: string;
  preferredLanguage: string;
  preferredCurrency?: string;
  whatsapp: string;
  whatsappCallingCode?: string;
  whatsappNumber?: string;
  emailNotificationsEnabled?: boolean;
  pendingEmail?: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  accountStatus: 'pending' | 'active' | 'suspended';
  teacherId?: number | null;
  studentId?: number | null;
  paymentPreference?: PaymentPreference;
  preferredSchedule?: PreferredSchedule | null;
}

export interface SubjectRecord {
  id: number;
  name: SubjectName;
  slug: string;
  description: string;
  focusAreas: string[];
}

export interface PublicTeacherReview {
  id: number;
  rating: number;
  comment: string;
  studentName: string;
  studentCountry: string;
  createdAt: string;
}

export interface PublicTeacher {
  id: number;
  userId: number;
  fullName: string;
  avatarUrl: string | null;
  country: string;
  timezone: string;
  bio: string;
  qualifications: string;
  qualificationsList?: TeacherQualificationEntry[];
  experienceYears: number;
  onlineExperienceYears?: number;
  experienceDescription?: string;
  languages: string[];
  subjects: SubjectName[];
  teachingSpecializations?: string[];
  defaultHourlyRate: number;
  currency: CurrencyCode;
  availableDurations: number[];
  availabilitySummary: string;
  availabilitySlots: { day: string; startTime: string; endTime: string }[];
  isAvailable: boolean;
  rating: number | null;
  reviewCount: number;
  completedClassesCount: number;
  totalStudentsCount: number;
  platformJoinedAt: string;
  platformMemberDays: number;
  platformDurationLabel: string;
  platformExperienceLabel:
    | 'New Teacher'
    | 'Experienced Teacher'
    | 'Established Teacher';
  platformExperienceTier: 'new' | 'experienced' | 'established';
  teacherReviews: PublicTeacherReview[];
}

export interface StudentTeacherRateRecord {
  id: number;
  studentId: number;
  studentName: string;
  studentEmail: string;
  teacherId: number;
  teacherName: string;
  teacherDefaultRate: number;
  individualRate: number | null;
  effectiveRate: number;
  rateSource: 'individual' | 'teacher_default';
  currency: CurrencyCode;
  notes: string;
  updatedAt: string;
  updatedByName: string | null;
}

export interface RateChangeHistoryRecord {
  id: number;
  teacherId: number;
  teacherName: string;
  studentId: number | null;
  studentName: string | null;
  previousRate: number | null;
  previousCurrency: CurrencyCode | null;
  newRate: number;
  currency: CurrencyCode;
  reason: string;
  changedByUserId: number;
  changedByName: string;
  changedByRole: UserRole;
  createdAt: string;
}

export interface FinancialAdjustmentRecord {
  id: number;
  adjustmentType:
    | 'fee_waiver'
    | 'payment_credit'
    | 'refund_request'
    | 'refund_completed'
    | 'earning_reversal';
  studentId: number | null;
  teacherId: number | null;
  feeEntryId: number | null;
  earningId: number | null;
  paymentId: number | null;
  amount: number;
  currency: CurrencyCode;
  reason: string;
  externalStatus: 'pending_manual' | 'completed' | 'rejected';
  externalReference: string | null;
  createdByUserId: number;
  createdAt: string;
}

export interface ClassSessionRecord {
  id: number;
  enrollmentId: number | null;
  studentId: number;
  studentName: string;
  teacherId: number;
  teacherName: string;
  subjectId: number;
  subjectName: SubjectName;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  scheduledTimezone: string;
  durationMinutes: number;
  billableMinutes: number;
  rateSnapshot: number;
  currencySnapshot: CurrencyCode;
  rateSource: 'individual' | 'teacher_default';
  status: ClassSessionStatus;
  teacherAttendanceStatus: PartyAttendanceStatus;
  studentAttendanceStatus: PartyAttendanceStatus;
  teacherJoinTime: string | null;
  teacherLeaveTime: string | null;
  studentJoinTime: string | null;
  studentLeaveTime: string | null;
  teacherPresenceSeconds?: number;
  studentPresenceSeconds?: number;
  cancellationTimestamp: string | null;
  cancellationReason: string | null;
  attendanceConfirmationSource: AttendanceConfirmationSource | null;
  disputeStatus: 'none' | 'disputed' | 'resolved';
  disputeReason: string | null;
  completionVerifiedAt: string | null;
  feeAmount: number;
  feeStatus: 'none' | 'unpaid' | 'paid' | 'waived';
  teacherEarningAmount: number;
  teacherEarningStatus: 'none' | 'pending' | 'available' | 'withdrawn' | 'reversed';
  notes: string;
}

export interface AdminSettings {
  academyName: string;
  tagline: string;
  trialClassesCount: number;
  minPaymentUsd: number;
  pkrPerUsdRate: number;
  pkrRateSource: string;
  pkrRateUpdatedAt: string;
  paymentWaitingDays: number;
  withdrawalWaitingDays: number;
  allowPartialPayments: boolean;
  safepayEnvironment: 'sandbox' | 'live';
  safepayConfigured: boolean;
  emailProvider: string;
  emailFromName: string;
  emailFromAddress: string;
  quranPrimarySource: string;
  quranFallbackSource: string;
  heroHeadline: string;
  heroSubheadline: string;
  whatsappContact: string;
  supportEmail: string;
}
