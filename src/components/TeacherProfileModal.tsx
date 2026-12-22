import React, { useEffect } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Globe,
  GraduationCap,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { formatCurrency } from '../shared/financeAndPolicy';
import type { PublicTeacher } from '../shared/types';

interface TeacherProfileModalProps {
  teacher: PublicTeacher;
  onClose: () => void;
  onBook: () => void;
}

function formatReviewDate(raw: string): string {
  const parsed = new Date(raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const TeacherProfileModal: React.FC<TeacherProfileModalProps> = ({
  teacher,
  onClose,
  onBook,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const hasReviews = teacher.reviewCount > 0 && teacher.rating !== null;
  const specializations =
    teacher.teachingSpecializations && teacher.teachingSpecializations.length > 0
      ? teacher.teachingSpecializations
      : teacher.subjects;
  const durationsLabel = (
    teacher.availableDurations && teacher.availableDurations.length > 0
      ? teacher.availableDurations
      : [30, 45, 60]
  )
    .map((d) => `${d} min`)
    .join(' · ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-profile-modal-title"
      data-testid="teacher-profile-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-stone-200 bg-[#FAF8F4] shadow-2xl dark:border-emerald-900 dark:bg-[#0E1815]">
        {/* Sticky Top Bar */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-stone-200/90 bg-[#FAF8F4]/95 px-4 py-3.5 sm:px-6 backdrop-blur-sm dark:border-emerald-900/80 dark:bg-[#0E1815]/95">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
              Verified Quran Educator Profile
            </p>
            <p className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
              {teacher.fullName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close teacher profile"
            data-testid="close-teacher-profile"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-emerald-800 dark:bg-[#101C18] dark:text-stone-200 dark:hover:bg-emerald-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-6">
          {/* Hero Identity Header */}
          <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 dark:border-emerald-900 dark:bg-[#101C18]">
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              <div className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-xl border border-stone-200 bg-emerald-900/10 dark:border-emerald-800">
                {teacher.avatarUrl ? (
                  <img
                    src={teacher.avatarUrl}
                    alt={teacher.fullName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-2xl font-bold text-emerald-800 dark:text-emerald-300">
                    {teacher.fullName.charAt(0)}
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2
                      id="teacher-profile-modal-title"
                      className="font-display text-2xl sm:text-3xl font-bold text-stone-950 dark:text-stone-50"
                    >
                      {teacher.fullName}
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-stone-600 dark:text-stone-300">
                      <span className="inline-flex items-center gap-1">
                        <Globe className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                        {teacher.country}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{teacher.timezone}</span>
                      <span aria-hidden="true" className="hidden sm:inline">·</span>
                      <span
                        className={`w-full sm:w-auto ${
                          teacher.isAvailable
                            ? 'font-medium text-emerald-800 dark:text-emerald-300'
                            : 'font-medium text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {teacher.isAvailable
                          ? 'Accepting new students'
                          : 'Limited availability'}
                      </span>
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                      {formatCurrency(teacher.defaultHourlyRate, teacher.currency)}
                      <span className="text-xs font-normal text-stone-500 dark:text-stone-400">
                        /hr
                      </span>
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      Default hourly rate
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-xs sm:text-sm text-stone-600 dark:text-stone-300">
                  <strong className="font-semibold text-stone-900 dark:text-stone-100">
                    Languages:
                  </strong>{' '}
                  {teacher.languages.join(' · ')}
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <strong className="font-semibold text-stone-900 dark:text-stone-100">
                    Subjects:
                  </strong>{' '}
                  {teacher.subjects.join(' · ')}
                </p>
              </div>
            </div>

            {/* 4 Verified Platform KPI Strip */}
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-px overflow-hidden rounded-xl border border-stone-200 bg-stone-200 dark:border-emerald-900 dark:bg-emerald-900/80">
              <div className="bg-[#FAF8F4] p-3.5 sm:p-4 dark:bg-[#0B1210]" data-testid="kpi-completed-classes">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>Completed Classes</span>
                </div>
                <p className="mt-1.5 font-mono-tabular text-xl sm:text-2xl font-bold text-stone-950 dark:text-stone-50">
                  {teacher.completedClassesCount}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  Verified classes taught
                </p>
              </div>

              <div className="bg-[#FAF8F4] p-3.5 sm:p-4 dark:bg-[#0B1210]" data-testid="kpi-total-students">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  <Users className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>Total Students</span>
                </div>
                <p className="mt-1.5 font-mono-tabular text-xl sm:text-2xl font-bold text-stone-950 dark:text-stone-50">
                  {teacher.totalStudentsCount}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  Unique students taught
                </p>
              </div>

              <div className="bg-[#FAF8F4] p-3.5 sm:p-4 dark:bg-[#0B1210]" data-testid="kpi-student-reviews">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  <Star className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>Student Reviews</span>
                </div>
                <p
                  className={
                    hasReviews
                      ? 'mt-1.5 font-mono-tabular text-xl sm:text-2xl font-bold text-stone-950 dark:text-stone-50'
                      : 'mt-1.5 text-base sm:text-lg font-bold text-stone-950 dark:text-stone-50 leading-tight'
                  }
                >
                  {hasReviews ? `${teacher.rating!.toFixed(1)} ★` : 'No reviews yet'}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  {teacher.reviewCount} verified review
                  {teacher.reviewCount === 1 ? '' : 's'}
                </p>
              </div>

              <div className="bg-[#FAF8F4] p-3.5 sm:p-4 dark:bg-[#0B1210]" data-testid="kpi-platform-experience">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  <Award className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>On This Platform</span>
                </div>
                <p className="mt-1.5 text-base sm:text-lg font-bold text-stone-950 dark:text-stone-50 leading-tight">
                  {teacher.platformExperienceLabel}
                </p>
                <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                  {teacher.platformDurationLabel}
                </p>
              </div>
            </div>
          </div>

          {/* Preply-Style Two-Column Body + Booking Sidebar */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Main Profile Details */}
            <div className="lg:col-span-8 space-y-5">
              {/* About the Teacher */}
              <section className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-900 dark:bg-[#101C18]">
                <h3 className="font-display text-lg font-bold text-stone-900 dark:text-stone-50">
                  About the Teacher
                </h3>
                <p className="mt-2.5 text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                  {teacher.bio}
                </p>
              </section>

              {/* Teaching Background & Qualifications (Explicitly separate from platform tenure) */}
              <section className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-900 dark:bg-[#101C18] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-2 font-display text-lg font-bold text-stone-900 dark:text-stone-50">
                    <GraduationCap className="h-5 w-5 text-emerald-800 dark:text-emerald-400" />
                    <span>Teaching Background & Qualifications</span>
                  </h3>
                  <span className="font-mono-tabular text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    {teacher.experienceYears} yr{teacher.experienceYears === 1 ? '' : 's'} total teaching
                    {teacher.onlineExperienceYears && teacher.onlineExperienceYears > 0
                      ? ` · ${teacher.onlineExperienceYears} yr${teacher.onlineExperienceYears === 1 ? '' : 's'} online`
                      : ''}
                  </span>
                </div>

                {teacher.experienceDescription && (
                  <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                    {teacher.experienceDescription}
                  </p>
                )}

                {teacher.qualificationsList && teacher.qualificationsList.length > 0 ? (
                  <div className="divide-y divide-stone-200 dark:divide-emerald-900/70 rounded-lg border border-stone-200 dark:border-emerald-900/80">
                    {teacher.qualificationsList.map((q, idx) => (
                      <div key={q.id || idx} className="p-3.5 text-sm">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-semibold text-stone-900 dark:text-stone-100">
                            {q.qualificationName}
                          </p>
                          {q.yearCompleted && (
                            <span className="font-mono-tabular text-xs text-stone-500 dark:text-stone-400">
                              Completed {q.yearCompleted}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                          {[q.institution, q.gradeOrMarks ? `Grade: ${q.gradeOrMarks}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {q.certificateFileName && (
                          <p className="mt-1 text-[11px] text-emerald-800 dark:text-emerald-400">
                            Verified certificate attached ({q.certificateFileName})
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-stone-700 dark:text-stone-300">
                    {teacher.qualifications}
                  </p>
                )}
              </section>

              {/* Subjects, Specializations & Availability */}
              <section className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-900 dark:bg-[#101C18] space-y-4">
                <h3 className="inline-flex items-center gap-2 font-display text-lg font-bold text-stone-900 dark:text-stone-50">
                  <BookOpen className="h-5 w-5 text-emerald-800 dark:text-emerald-400" />
                  <span>Subjects, Specializations & Weekly Availability</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                      Academy Subjects
                    </p>
                    <p className="mt-1 text-stone-800 dark:text-stone-200">
                      {teacher.subjects.join(' · ')}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                      Teaching Specializations
                    </p>
                    <p className="mt-1 text-stone-800 dark:text-stone-200">
                      {specializations.join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="border-t border-stone-200 pt-4 dark:border-emerald-900/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Weekly Schedule ({teacher.timezone})</span>
                    </p>
                    <p className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-300">
                      <Clock className="h-3.5 w-3.5" />
                      <span>Class lengths: {durationsLabel}</span>
                    </p>
                  </div>

                  {teacher.availabilitySlots && teacher.availabilitySlots.length > 0 ? (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {teacher.availabilitySlots.map((slot, idx) => (
                        <div
                          key={`${slot.day}-${idx}`}
                          className="flex items-center justify-between rounded-lg border border-stone-200 bg-[#FAF8F4] px-3 py-2 text-xs dark:border-emerald-900/80 dark:bg-[#0B1210]"
                        >
                          <span className="font-semibold text-stone-800 dark:text-stone-200">
                            {slot.day}
                          </span>
                          <span className="font-mono-tabular text-stone-600 dark:text-stone-400">
                            {slot.startTime} – {slot.endTime}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                      {teacher.availabilitySummary}
                    </p>
                  )}
                </div>
              </section>

              {/* Verified Student Reviews */}
              <section
                data-testid="teacher-reviews-section"
                className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-900 dark:bg-[#101C18] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-stone-900 dark:text-stone-50">
                    Student Reviews ({teacher.reviewCount})
                  </h3>
                  {hasReviews && (
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700 dark:text-amber-400 font-mono-tabular">
                      <Star className="h-4 w-4 fill-amber-500 text-amber-600" />
                      {teacher.rating!.toFixed(1)} average rating
                    </span>
                  )}
                </div>

                {teacher.teacherReviews && teacher.teacherReviews.length > 0 ? (
                  <div className="space-y-3">
                    {teacher.teacherReviews.map((rev) => {
                      const dateText = formatReviewDate(rev.createdAt);
                      return (
                        <article
                          key={rev.id}
                          className="rounded-lg border border-stone-200 bg-[#FAF8F4] p-4 dark:border-emerald-900/80 dark:bg-[#0B1210]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1" aria-label={`${rev.rating} out of 5 stars`}>
                              {Array.from({ length: 5 }).map((_, starIdx) => (
                                <Star
                                  key={starIdx}
                                  className={`h-3.5 w-3.5 ${
                                    starIdx < rev.rating
                                      ? 'fill-amber-500 text-amber-600'
                                      : 'text-stone-300 dark:text-stone-700'
                                  }`}
                                />
                              ))}
                              <span className="ml-1.5 font-mono-tabular text-xs font-semibold text-stone-700 dark:text-stone-300">
                                {rev.rating.toFixed(1)}
                              </span>
                            </div>
                            {dateText && (
                              <span className="text-[11px] text-stone-500 dark:text-stone-400">
                                {dateText}
                              </span>
                            )}
                          </div>
                          <p className="mt-2 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                            “{rev.comment}”
                          </p>
                          <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                            {rev.studentName}
                            {rev.studentCountry ? ` · ${rev.studentCountry}` : ''} · Verified Student
                          </p>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-stone-300 bg-[#FAF8F4] p-4 text-sm text-stone-600 dark:border-emerald-900 dark:bg-[#0B1210] dark:text-stone-400">
                    No student reviews yet. Complete classes with {teacher.fullName} to share verified feedback.
                  </div>
                )}
              </section>
            </div>

            {/* Right Sticky Summary & Booking Card */}
            <aside className="lg:col-span-4 lg:sticky lg:top-20 rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-900 dark:bg-[#101C18] space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Hourly Tuition
                </p>
                <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                  {formatCurrency(teacher.defaultHourlyRate, teacher.currency)}
                  <span className="text-sm font-normal text-stone-500 dark:text-stone-400">
                    /hr
                  </span>
                </p>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Individual student rates can be arranged for custom timings or discounts.
                </p>
              </div>

              <ul className="space-y-2.5 border-t border-stone-200 pt-4 text-xs text-stone-700 dark:border-emerald-900/70 dark:text-stone-300">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>3 Free Trial Classes before regular hourly billing</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>Flexible session durations: {durationsLabel}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>Attendance-verified hourly classes only</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>Includes Live Video Room & Quran Reading Workspace</span>
                </li>
              </ul>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={onBook}
                  data-testid="modal-book-trial-btn"
                  className="w-full rounded-lg bg-emerald-800 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors"
                >
                  Book Trial with {teacher.fullName}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-emerald-800 dark:text-stone-300 dark:hover:bg-emerald-950/60"
                >
                  Back to Teachers
                </button>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
};
