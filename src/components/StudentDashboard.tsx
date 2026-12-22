import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  CreditCard,
  Download,
  LogOut,
  Printer,
  Send,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { apiRequest } from '../api';
import { formatCurrency } from '../shared/financeAndPolicy';
import type {
  AuthUser,
  CurrencyCode,
  PublicTeacher,
  SubjectRecord,
} from '../shared/types';
import type { BookItem } from './Classrooms';
import { StudentAccountSettings } from './StudentAccountSettings';

interface StudentDashboardProps {
  user: AuthUser;
  subjects: SubjectRecord[];
  teachers: PublicTeacher[];
  initialBanner?: string | null;
  onClearInitialBanner?: () => void;
  onRefreshUser: () => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenReadingClassroom: (books: BookItem[], lessons: any[]) => void;
  onOpenLiveClassroom: (classId: number, classes: any[]) => void;
  onOpenQuranReader: () => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  user,
  subjects,
  teachers,
  initialBanner,
  onClearInitialBanner,
  onRefreshUser,
  onLogout,
  onOpenReadingClassroom,
  onOpenLiveClassroom,
  onOpenQuranReader,
}) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<
    'overview' | 'rates' | 'progress' | 'fees' | 'messages' | 'profile'
  >('overview');
  const [banner, setBanner] = useState<string | null>(initialBanner ?? null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Advance class booking modal
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookTeacherId, setBookTeacherId] = useState<number>(teachers[0]?.id ?? 1);
  const [bookSubjectId, setBookSubjectId] = useState<number>(subjects[0]?.id ?? 1);
  const [bookDatetime, setBookDatetime] = useState('');
  const [bookDuration, setBookDuration] = useState(60);
  const [bookNotes, setBookNotes] = useState('');

  // Cancel in advance modal
  const [cancelClassId, setCancelClassId] = useState<number | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Safepay modal
  const [safepayModal, setSafepayModal] = useState<{
    paymentId: number;
    receiptNumber: string;
    amount: number;
    currency: CurrencyCode;
    environment: string;
    hasLiveMerchantKeys: boolean;
    checkoutUrl: string | null;
  } | null>(null);
  const [receiptModal, setReceiptModal] = useState<any>(null);

  // Homework / Exam / Review inputs
  const [hwDrafts, setHwDrafts] = useState<Record<number, string>>({});
  const [examDrafts, setExamDrafts] = useState<Record<number, { text: string; audio: string }>>({});
  const [reviewTeacherId, setReviewTeacherId] = useState<number>(teachers[0]?.id ?? 1);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Messages
  const [messagesData, setMessagesData] = useState<{
    messages: any[];
    contacts: { id: number; full_name: string; role: string }[];
  }>({ messages: [], contacts: [] });
  const [chatRecipientId, setChatRecipientId] = useState<number>(0);
  const [chatText, setChatText] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [dashResult, msgsResult] = await Promise.allSettled([
        apiRequest<any>('/api/student/dashboard'),
        apiRequest<{ messages: any[]; contacts: any[] }>('/api/messages'),
      ]);
      if (dashResult.status !== 'fulfilled') {
        throw dashResult.reason;
      }
      const dash = dashResult.value;
      setData(dash);

      if (msgsResult.status === 'fulfilled') {
        const msgs = msgsResult.value;
        setMessagesData(msgs);
        if (msgs.contacts.length > 0 && !chatRecipientId) {
          setChatRecipientId(msgs.contacts[0].id);
        }
      }

      if (dash.teacherRates?.length > 0) {
        setBookTeacherId(dash.teacherRates[0].teacherId);
        setReviewTeacherId(dash.teacherRates[0].teacherId);
      }
    } catch (err) {
      setErrorMsg((err as Error).message || 'Failed to load Student Portal.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, [user.id]);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12 text-sm text-stone-500">
        Loading Student Portal...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[580px] px-4 py-12">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200 space-y-4">
          <p className="font-semibold">Unable to load Student Portal</p>
          <p className="text-xs opacity-90">
            {errorMsg || 'An unexpected error occurred while loading your student dashboard.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              Retry Loading Dashboard
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-100"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const assignedTeachers = Array.from(
    new Map<number, any>(
      (data.teacherRates || []).map((tr: any) => [tr.teacherId, tr])
    ).values()
  );
  const agreedTeacherForBooking = data.teacherRates.find(
    (tr: any) => tr.teacherId === bookTeacherId
  );
  const fallbackTeacherForBooking = teachers.find((t) => t.id === bookTeacherId);
  const previewRate =
    agreedTeacherForBooking?.applicableRate ??
    fallbackTeacherForBooking?.defaultHourlyRate ??
    0;
  const previewCurrency: CurrencyCode =
    agreedTeacherForBooking?.currency ?? fallbackTeacherForBooking?.currency ?? 'USD';
  const previewRateSource = agreedTeacherForBooking
    ? agreedTeacherForBooking.rateSource
    : 'teacher_default';

  async function handleBookAdvanceClass(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        classSessionId: number;
        rateSnapshot: number;
        currencySnapshot: CurrencyCode;
      }>('/api/student/book-class', {
        method: 'POST',
        body: JSON.stringify({
          teacherId: bookTeacherId,
          subjectId: bookSubjectId,
          scheduledStartUtc: new Date(bookDatetime).toISOString(),
          durationMinutes: bookDuration,
          timezone: user.timezone,
          notes: bookNotes,
        }),
      });
      setBookModalOpen(false);
      setBanner(
        `Class #${res.classSessionId} confirmed with rate snapshot ${formatCurrency(
          res.rateSnapshot,
          res.currencySnapshot
        )}/hr.`
      );
      await loadDashboard();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }

  async function handleAdvanceCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelClassId) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/student/classes/${cancelClassId}/cancel-advance`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      setCancelClassId(null);
      setCancelReason('');
      setBanner(
        'Class marked Student Cancelled in Advance ($0 charge). You may reschedule with your teacher.'
      );
      await loadDashboard();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }

  async function startSafepayCheckout(currency: CurrencyCode) {
    setErrorMsg(null);
    try {
      const session = await apiRequest<any>('/api/payments/safepay/create-session', {
        method: 'POST',
        body: JSON.stringify({ currency }),
      });
      setSafepayModal(session);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }

  async function completeSandboxSafepay(outcome: 'paid' | 'failed' | 'cancelled') {
    if (!safepayModal) return;
    try {
      await apiRequest('/api/payments/safepay/sandbox-action', {
        method: 'POST',
        body: JSON.stringify({ paymentId: safepayModal.paymentId, outcome }),
      });
      const paidReceipt = safepayModal.receiptNumber;
      setSafepayModal(null);
      setBanner(
        outcome === 'paid'
          ? `Safepay payment verified (${paidReceipt}). Full outstanding balance settled.`
          : `Safepay checkout marked ${outcome}.`
      );
      await loadDashboard();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }

  return (
    <section className="mx-auto max-w-[1320px] min-w-0 w-full px-3 py-4 sm:px-6 sm:py-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 border-b border-stone-200 pb-4 dark:border-emerald-950 no-print">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 truncate">
            Student Learning Portal · {user.timezone}
          </p>
          <h1 className="mt-0.5 font-display text-xl sm:text-2xl lg:text-3xl font-bold text-stone-900 dark:text-stone-50 truncate">
            As-salamu alaykum, {user.fullName}
          </h1>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenReadingClassroom(data.books, data.lessons)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-100"
          >
            <BookOpen className="h-4 w-4 shrink-0 text-emerald-800 dark:text-emerald-400" />
            <span className="truncate">Reading Room</span>
          </button>
          <button
            type="button"
            onClick={onOpenQuranReader}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-100"
          >
            <span className="truncate">Quran Reader</span>
          </button>
          <button
            type="button"
            onClick={() => setBookModalOpen(true)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
          >
            <CalendarPlus className="h-4 w-4 shrink-0" />
            <span>Book Class</span>
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:text-stone-300"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {banner && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 no-print">
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => {
              setBanner(null);
              onClearInitialBanner?.();
            }}
            className="shrink-0 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300 no-print">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0 text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation (Horizontally swipeable app strip on phones) */}
      <div className="flex overflow-x-auto no-scrollbar gap-1.5 border-b border-stone-200 pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 md:flex-wrap dark:border-emerald-950 no-print">
        {(
          [
            { id: 'overview', label: 'Classes & Schedule' },
            { id: 'rates', label: 'My Teachers & Agreed Rates' },
            { id: 'progress', label: 'Lessons, Hifz, Homework & Exams' },
            { id: 'fees', label: 'Fees & Safepay Payments' },
            { id: 'messages', label: `Messages (${data.notifications.filter((n: any) => !n.is_read).length})` },
            { id: 'profile', label: 'Account Settings' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 whitespace-nowrap min-h-[38px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === t.id
                ? 'bg-emerald-800 text-white'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-emerald-950/60'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & CLASSES */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">Completed / Billable Classes</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-stone-900 dark:text-stone-50">
                {data.stats.completedClassesCount}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">Total Billable Hours</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-stone-900 dark:text-stone-50">
                {data.stats.totalHours} hrs
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">USD Outstanding</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                {formatCurrency(data.ledgers.USD.outstandingBalance, 'USD')}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">PKR Outstanding</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                {formatCurrency(data.ledgers.PKR.outstandingBalance, 'PKR')}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-50">
              Class Sessions & Attendance Records
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2.5 pr-4">Date & Time</th>
                    <th className="py-2.5 pr-4">Subject & Teacher</th>
                    <th className="py-2.5 pr-4">Rate Snapshot</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Fee</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950/60">
                  {data.classes.map((c: any) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-stone-900 dark:text-stone-100">
                          {new Date(c.scheduled_start_utc).toLocaleString()}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {c.duration_minutes} min ({c.scheduled_timezone})
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-stone-900 dark:text-stone-100">
                          {c.subject_name}
                        </p>
                        <p className="text-[11px] text-stone-500">{c.teacher_name}</p>
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {formatCurrency(c.rate_snapshot, c.currency_snapshot)}/hr
                        <p className="text-[11px] text-stone-500">
                          {c.rate_source === 'individual' ? 'Individual Rate' : 'Default Rate'}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="font-semibold text-stone-900 dark:text-stone-100">
                          {c.status}
                        </span>
                        {c.cancellation_reason && (
                          <p className="text-[11px] text-stone-500">
                            Note: {c.cancellation_reason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {c.fee_amount > 0
                          ? `${formatCurrency(c.fee_amount, c.currency_snapshot)} (${c.fee_status})`
                          : '—'}
                      </td>
                      <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                        {c.status === 'Scheduled' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenLiveClassroom(c.id, data.classes)}
                              className="inline-flex items-center gap-1 rounded bg-emerald-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-900"
                            >
                              <Video className="h-3 w-3" />
                              Join Live
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelClassId(c.id)}
                              className="rounded border border-stone-300 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 dark:border-emerald-800 dark:text-stone-300"
                            >
                              Inform / Cancel
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INDIVIDUAL STUDENT RATES (READ-ONLY FOR STUDENT) */}
      {tab === 'rates' && (
        <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
          <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-50">
            My Teachers & Agreed Hourly Rates
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Your agreed individual hourly rate overrides the teacher’s default rate. Only your assigned teacher or an administrator can update future hourly rates.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.teacherRates.map((tr: any) => (
              <div
                key={tr.enrollmentId}
                className="rounded-xl border border-stone-200 bg-[#FAF8F4] p-5 dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                      {tr.teacherName}
                    </h3>
                    <p className="text-xs text-stone-500">
                      Subject: {tr.subjectName} · {tr.scheduleSummary}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-tabular text-lg font-bold text-emerald-900 dark:text-emerald-300">
                      {formatCurrency(tr.applicableRate, tr.currency)}/hr
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-400">
                      {tr.rateSource === 'individual'
                        ? 'Individual Agreed Rate'
                        : 'Teacher Default Rate'}
                    </p>
                  </div>
                </div>
                {tr.rateSource === 'individual' && (
                  <p className="mt-2 text-xs text-stone-500">
                    Teacher Standard Rate: {formatCurrency(tr.teacherDefaultRate, tr.currency)}/hr
                    {tr.rateNotes ? ` · Arrangement: ${tr.rateNotes}` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: PROGRESS, HIFZ, HOMEWORK, EXAMS, PRINTABLE REPORT */}
      {tab === 'progress' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-50">
                Academic Progress, Hifz & Assessments
              </h2>
              <p className="text-xs text-stone-500">
                Print or export your attendance, Sabaq/Sabqi/Manzil, homework, and exam report as PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 no-print"
            >
              <Printer className="h-4 w-4" />
              Download / Print PDF Progress Report
            </button>
          </div>

          {/* Hifz Progress */}
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Hifz Progress (Sabaq / Sabqi / Manzil)
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Sabaq (New)</th>
                    <th className="py-2 pr-4">Sabqi (Recent)</th>
                    <th className="py-2 pr-4">Manzil (Old)</th>
                    <th className="py-2 pr-4">Quality</th>
                    <th className="py-2">Teacher Comments</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.hifzRecords.map((h: any) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-4">{h.record_date}</td>
                      <td className="py-2.5 pr-4 font-semibold">{h.sabaq}</td>
                      <td className="py-2.5 pr-4">{h.sabqi}</td>
                      <td className="py-2.5 pr-4">{h.manzil}</td>
                      <td className="py-2.5 pr-4">{h.memorization_quality}</td>
                      <td className="py-2.5">{h.teacher_comments}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Homework & Exams */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Homework Assignments
              </h3>
              <div className="mt-4 space-y-4">
                {data.homework.map((hw: any) => (
                  <div
                    key={hw.id}
                    className="rounded-lg border border-stone-200 p-4 text-xs dark:border-emerald-900"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>{hw.title} ({hw.subject_name})</span>
                      <span>Status: {hw.status}</span>
                    </div>
                    <p className="mt-1 text-stone-600 dark:text-stone-300">
                      {hw.instructions}
                    </p>
                    <p className="mt-1 text-stone-500">Due: {hw.due_date}</p>
                    {hw.submission_text ? (
                      <p className="mt-2 rounded bg-stone-50 p-2 dark:bg-[#0B1210]">
                        Submitted: {hw.submission_text}
                        {hw.teacher_feedback && ` · Feedback: ${hw.teacher_feedback}`}
                      </p>
                    ) : (
                      <div className="mt-3 flex gap-2 no-print">
                        <input
                          value={hwDrafts[hw.id] || ''}
                          onChange={(e) =>
                            setHwDrafts((prev) => ({ ...prev, [hw.id]: e.target.value }))
                          }
                          placeholder="Enter homework response or notes..."
                          className="flex-1 rounded border border-stone-300 px-2.5 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/student/homework/${hw.id}/submit`, {
                              method: 'POST',
                              body: JSON.stringify({ submissionText: hwDrafts[hw.id] || '' }),
                            });
                            setBanner('Homework submitted.');
                            await loadDashboard();
                          }}
                          className="rounded bg-emerald-800 px-3 py-1.5 font-semibold text-white"
                        >
                          Submit
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Exams & Recitation Assessments
              </h3>
              <div className="mt-4 space-y-4">
                {data.exams.map((ex: any) => (
                  <div
                    key={ex.id}
                    className="rounded-lg border border-stone-200 p-4 text-xs dark:border-emerald-900"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>{ex.title} ({ex.subject_name})</span>
                      <span>
                        {ex.status}
                        {ex.score !== null ? ` · ${ex.score}/${ex.max_score}` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-stone-600 dark:text-stone-300">
                      {ex.instructions}
                    </p>
                    {ex.status === 'Assigned' ? (
                      <div className="mt-3 space-y-2 no-print">
                        <input
                          value={examDrafts[ex.id]?.text || ''}
                          onChange={(e) =>
                            setExamDrafts((prev) => ({
                              ...prev,
                              [ex.id]: {
                                text: e.target.value,
                                audio: prev[ex.id]?.audio || '',
                              },
                            }))
                          }
                          placeholder="Written exam response / recitation reflection..."
                          className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/student/exams/${ex.id}/submit`, {
                              method: 'POST',
                              body: JSON.stringify({
                                responseText: examDrafts[ex.id]?.text || '',
                                audioNote: 'Recitation completed',
                              }),
                            });
                            setBanner('Exam submitted for teacher grading.');
                            await loadDashboard();
                          }}
                          className="rounded bg-emerald-800 px-3 py-1.5 font-semibold text-white"
                        >
                          Submit Exam
                        </button>
                      </div>
                    ) : (
                      ex.feedback && (
                        <p className="mt-2 text-emerald-800 dark:text-emerald-300">
                          Teacher Feedback: {ex.feedback}
                        </p>
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Submit Genuine Teacher Review */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErrorMsg(null);
              try {
                await apiRequest('/api/student/reviews', {
                  method: 'POST',
                  body: JSON.stringify({
                    teacherId: reviewTeacherId,
                    rating: reviewRating,
                    comment: reviewComment,
                  }),
                });
                setReviewComment('');
                setBanner('Teacher review saved.');
              } catch (err) {
                setErrorMsg((err as Error).message);
              }
            }}
            className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18] no-print"
          >
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Leave a Verified Teacher Review (Available After Completing a Class)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <select
                value={reviewTeacherId}
                onChange={(e) => setReviewTeacherId(Number(e.target.value))}
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
              <select
                value={reviewRating}
                onChange={(e) => setReviewRating(Number(e.target.value))}
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} / 5 Stars
                  </option>
                ))}
              </select>
              <input
                required
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share feedback on teaching clarity and Tajweed..."
                className="sm:col-span-2 rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <button
              type="submit"
              className="mt-3 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
            >
              Submit Review
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: FEES & SAFEPAY */}
      {tab === 'fees' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-5 py-3.5 text-xs dark:border-emerald-950 dark:bg-[#101C18]">
            <div>
              <span className="text-stone-500 dark:text-stone-400">
                Monthly Payment Preference:{' '}
              </span>
              <strong className="text-stone-900 dark:text-stone-100">
                {(data.paymentPreference ?? user.paymentPreference) === 'online_safepay'
                  ? 'Online Platform Payment (Safepay)'
                  : 'WhatsApp / Manual Payment'}
              </strong>
              {user.preferredCurrency && (
                <span className="ml-2 text-stone-500 dark:text-stone-400">
                  · Display Currency: <strong>{user.preferredCurrency}</strong>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setTab('profile')}
              className="font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
            >
              Update in Account Settings
            </button>
          </div>

          {(data.pendingCheckouts || []).length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 space-y-3">
              <p className="font-semibold">
                Pending Safepay Checkout Session(s) Detected
              </p>
              {data.pendingCheckouts.map((pc: any) => (
                <div
                  key={pc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/80 p-3 dark:border-amber-900 dark:bg-[#0B1210]"
                >
                  <div>
                    <strong className="font-mono-tabular">{pc.receipt_number}</strong> ·{' '}
                    {formatCurrency(pc.amount, pc.currency)} ({pc.environment})
                  </div>
                  <div className="flex gap-2">
                    {pc.environment === 'sandbox' && (
                      <button
                        type="button"
                        onClick={() =>
                          setSafepayModal({
                            paymentId: pc.id,
                            receiptNumber: pc.receipt_number,
                            amount: pc.amount,
                            currency: pc.currency,
                            environment: pc.environment,
                            hasLiveMerchantKeys: false,
                            checkoutUrl: null,
                          })
                        }
                        className="rounded bg-emerald-800 px-3 py-1 font-semibold text-white"
                      >
                        Resume Sandbox Checkout
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        try {
                          await apiRequest(`/api/payments/safepay/${pc.id}/cancel`, {
                            method: 'POST',
                          });
                          setBanner(`Cancelled pending checkout ${pc.receipt_number}.`);
                          await loadDashboard();
                        } catch (err) {
                          setErrorMsg((err as Error).message);
                        }
                      }}
                      className="rounded border border-stone-300 px-3 py-1 font-semibold"
                    >
                      Cancel Pending Session
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {(['USD', 'PKR'] as CurrencyCode[]).map((cur) => {
              const ledger = data.ledgers[cur];
              const elig = ledger.eligibility;
              return (
                <div
                  key={cur}
                  className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-stone-500">
                        {cur} Fee Ledger (Separated Currency)
                      </p>
                      <p className="mt-1 font-mono-tabular text-3xl font-bold text-emerald-900 dark:text-emerald-300">
                        {formatCurrency(ledger.outstandingBalance, cur)}
                      </p>
                    </div>
                    <span className="text-xs text-stone-500">
                      Safepay: {String(data.safepayEnvironment).toUpperCase()}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-stone-600 dark:text-stone-300">
                    <div>
                      Paid Total:{' '}
                      <strong className="font-mono-tabular">
                        {formatCurrency(ledger.paidTotal, cur)}
                      </strong>
                      {ledger.waivedTotal > 0 && (
                        <span className="ml-2 text-emerald-700 dark:text-emerald-300">
                          (Waived: {formatCurrency(ledger.waivedTotal, cur)})
                        </span>
                      )}
                    </div>
                    <div>
                      Minimum Threshold:{' '}
                      <strong className="font-mono-tabular">
                        {formatCurrency(elig.minimumRequiredAmount ?? 0, cur)}
                      </strong>
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-stone-600 dark:text-stone-400">
                    {elig.eligible
                      ? `Eligible to pay full balance now (${formatCurrency(
                          ledger.outstandingBalance,
                          cur
                        )}).`
                      : elig.blockingReason || 'No outstanding balance.'}
                  </p>

                  {elig.nextEligibleDateIso && !elig.eligible && ledger.outstandingBalance > 0 && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                      Next 7-day cycle date: {new Date(elig.nextEligibleDateIso).toLocaleDateString()}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={!elig.eligible}
                    onClick={() => void startSafepayCheckout(cur)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-40"
                  >
                    <CreditCard className="h-4 w-4" />
                    Pay Full {cur} Balance via Safepay
                  </button>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Fee Entries Ledger (Immutable Rate Snapshots)
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Class Date</th>
                    <th className="py-2 pr-4">Subject / Teacher</th>
                    <th className="py-2 pr-4">Attendance Outcome</th>
                    <th className="py-2 pr-4">Duration × Snapshot Rate</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.feeEntries.map((fe: any) => (
                    <tr key={fe.id}>
                      <td className="py-2.5 pr-4">
                        {new Date(fe.scheduled_start_utc).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 pr-4">
                        {fe.subject_name} · {fe.teacher_name}
                      </td>
                      <td className="py-2.5 pr-4">{fe.class_status}</td>
                      <td className="py-2.5 pr-4 font-mono-tabular">
                        {fe.billable_minutes}m × {formatCurrency(fe.rate_snapshot, fe.currency)}/hr
                      </td>
                      <td className="py-2.5 pr-4 font-mono-tabular font-semibold">
                        {formatCurrency(fe.amount, fe.currency)}
                      </td>
                      <td className="py-2.5 font-semibold">{fe.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Safepay Payment Receipts
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Receipt #</th>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.payments.map((p: any) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 font-mono-tabular font-semibold">
                        {p.receipt_number}
                      </td>
                      <td className="py-2.5 pr-4">
                        {new Date(p.paid_at || p.created_at).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-tabular">
                        {formatCurrency(p.amount, p.currency)}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">{p.status}</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setReceiptModal(p)}
                          className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          View / Print
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {(data.financialAdjustments || []).length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Fee Waivers, Credits & Refund Adjustments
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                  <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                    <tr>
                      <th className="py-2 pr-4">Type</th>
                      <th className="py-2 pr-4">Amount</th>
                      <th className="py-2 pr-4">Reason</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                    {data.financialAdjustments.map((fa: any) => (
                      <tr key={fa.id}>
                        <td className="py-2.5 pr-4 font-semibold">{fa.adjustment_type}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular">
                          {formatCurrency(fa.amount, fa.currency)}
                        </td>
                        <td className="py-2.5 pr-4 text-stone-600 dark:text-stone-400">
                          {fa.reason}
                        </td>
                        <td className="py-2.5 font-semibold">{fa.external_status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: MESSAGES & NOTIFICATIONS */}
      {tab === 'messages' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Direct Messages (Assigned Teachers & Admin)
            </h2>
            <div className="mt-4 max-h-72 overflow-y-auto space-y-2.5">
              {messagesData.messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-lg p-3 text-xs ${
                    m.sender_user_id === user.id
                      ? 'ml-8 bg-emerald-800 text-white'
                      : 'mr-8 bg-stone-100 text-stone-800 dark:bg-[#0B1210] dark:text-stone-200'
                  }`}
                >
                  <p className="font-semibold">
                    {m.sender_name} → {m.recipient_name}
                  </p>
                  <p className="mt-1">{m.message}</p>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!chatRecipientId || !chatText.trim()) return;
                await apiRequest('/api/messages', {
                  method: 'POST',
                  body: JSON.stringify({
                    recipientUserId: chatRecipientId,
                    message: chatText,
                  }),
                });
                setChatText('');
                await loadDashboard();
              }}
              className="mt-4 flex flex-wrap gap-2"
            >
              <select
                value={chatRecipientId}
                onChange={(e) => setChatRecipientId(Number(e.target.value))}
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {messagesData.contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.role})
                  </option>
                ))}
              </select>
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Write a message to your teacher or admin..."
                className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Notifications & Alerts
            </h2>
            <div className="mt-4 space-y-2.5">
              {data.notifications.map((n: any) => (
                <div
                  key={n.id}
                  className="rounded-lg border border-stone-200 p-3 text-xs dark:border-emerald-900"
                >
                  <div className="flex justify-between font-semibold">
                    <span>{n.title}</span>
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/notifications/${n.id}/read`, {
                            method: 'POST',
                          });
                          await loadDashboard();
                        }}
                        className="text-emerald-800 dark:text-emerald-300 underline"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-stone-600 dark:text-stone-400">{n.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: ACCOUNT SETTINGS */}
      {tab === 'profile' && (
        <StudentAccountSettings
          user={user}
          dashboardPaymentPreference={data.paymentPreference}
          dashboardPreferredSchedule={data.preferredSchedule}
          onRefreshUser={onRefreshUser}
          onRefreshDashboard={loadDashboard}
          onBanner={(msg) => setBanner(msg)}
          onError={(msg) => setErrorMsg(msg || null)}
        />
      )}

      {/* BOOK ADVANCE CLASS MODAL (SHOWS AGREED INDIVIDUAL OR DEFAULT RATE BEFORE CONFIRMATION) */}
      {bookModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleBookAdvanceClass}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-emerald-900 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-lg font-bold">Schedule Advance Class</h2>
            {assignedTeachers.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                No assigned teacher found yet. Submit a free trial booking or link an approved Booking ID under Profile first.
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold">Assigned Teacher</label>
                <select
                  value={bookTeacherId}
                  onChange={(e) => setBookTeacherId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                >
                  {assignedTeachers.map((t: any) => (
                    <option key={t.teacherId} value={t.teacherId}>
                      {t.teacherName} ({formatCurrency(t.applicableRate, t.currency)}/hr)
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold">Subject</label>
              <select
                value={bookSubjectId}
                onChange={(e) => setBookSubjectId(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold">Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={bookDatetime}
                  onChange={(e) => setBookDatetime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Duration</label>
                <select
                  value={bookDuration}
                  onChange={(e) => setBookDuration(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                >
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                  <option value={60}>60 minutes</option>
                  <option value={90}>90 minutes</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <p className="font-semibold">
                Agreed Rate (Read-Only): {formatCurrency(previewRate, previewCurrency)}/hr
                ({previewRateSource === 'individual' ? 'Individual Rate' : 'Teacher Default'})
              </p>
              <p className="mt-1">
                Estimated class fee for {bookDuration} min:{' '}
                <strong className="font-mono-tabular">
                  {formatCurrency((previewRate * bookDuration) / 60, previewCurrency)}
                </strong>
              </p>
            </div>

            <input
              value={bookNotes}
              onChange={(e) => setBookNotes(e.target.value)}
              placeholder="Optional topic or Surah focus"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBookModalOpen(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assignedTeachers.length === 0}
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                Confirm Class
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CANCEL IN ADVANCE MODAL */}
      {cancelClassId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleAdvanceCancel}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-emerald-900 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-lg font-bold">
              Inform Teacher & Cancel in Advance
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              Cancelling before the scheduled start time (Case B) carries zero charge and lets you reschedule. Server UTC timestamp will be recorded.
            </p>
            <textarea
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for advance notice..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelClassId(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                Back
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Submit Advance Notice
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SAFEPAY CHECKOUT MODAL */}
      {safepayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-emerald-900 dark:bg-[#101C18]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-700" />
              <h2 className="font-display text-lg font-bold">
                Safepay {safepayModal.environment.toUpperCase()} Checkout
              </h2>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 text-xs space-y-1 dark:border-emerald-900 dark:bg-[#0B1210]">
              <p>Receipt: <strong className="font-mono-tabular">{safepayModal.receiptNumber}</strong></p>
              <p>Full Balance Due: <strong className="font-mono-tabular text-base">{formatCurrency(safepayModal.amount, safepayModal.currency)}</strong></p>
            </div>

            {safepayModal.checkoutUrl ? (
              <a
                href={safepayModal.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="block w-full rounded-lg bg-emerald-800 px-4 py-2.5 text-center text-xs font-semibold text-white"
              >
                Proceed to Hosted Safepay Checkout
              </a>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-stone-600 dark:text-stone-300">
                  Safepay Sandbox Test Checkout: verifies payment via server-side HMAC-SHA256 webhook signature and settles all unpaid entries in this currency.
                </p>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => void completeSandboxSafepay('paid')}
                    className="rounded-lg bg-emerald-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    Authorize & Verify Sandbox Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => void completeSandboxSafepay('failed')}
                    className="rounded-lg border border-red-300 px-4 py-2 text-xs font-semibold text-red-700"
                  >
                    Simulate Failed Payment
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSafepayModal(null)}
              className="w-full rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* RECEIPT MODAL */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-900 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold">
              Ishaat Al Quran Academy — Payment Receipt
            </h2>
            <div className="border-y border-stone-200 py-3 text-xs space-y-1.5 dark:border-emerald-900">
              <p>Receipt #: <strong className="font-mono-tabular">{receiptModal.receipt_number}</strong></p>
              <p>Student: <strong>{user.fullName}</strong> ({user.email})</p>
              <p>Amount Paid: <strong className="font-mono-tabular">{formatCurrency(receiptModal.amount, receiptModal.currency)}</strong></p>
              <p>Gateway: Safepay ({receiptModal.environment}) · Ref: {receiptModal.safepay_reference || receiptModal.safepay_tracker}</p>
              <p>Status: <strong>{receiptModal.status}</strong></p>
              <p>Date: {new Date(receiptModal.paid_at || receiptModal.created_at).toLocaleString()}</p>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
