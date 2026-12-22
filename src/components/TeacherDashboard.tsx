import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  DollarSign,
  LogOut,
  Send,
  Video,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../api';
import { formatCurrency } from '../shared/financeAndPolicy';
import type { AuthUser, CurrencyCode, SubjectRecord } from '../shared/types';
import type { BookItem } from './Classrooms';
import { TeacherAccountSettings } from './TeacherAccountSettings';

interface TeacherDashboardProps {
  user: AuthUser;
  subjects: SubjectRecord[];
  onRefreshUser: () => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenReadingClassroom: (
    books: BookItem[],
    lessons: any[],
    students: { studentId: number; fullName: string }[]
  ) => void;
  onOpenLiveClassroom: (classId: number, classes: any[]) => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  user,
  subjects,
  onRefreshUser,
  onLogout,
  onOpenReadingClassroom,
  onOpenLiveClassroom,
}) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<
    'overview' | 'pricing' | 'teaching' | 'earnings' | 'profile' | 'messages'
  >('overview');
  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Attendance modal state
  const [attModalClass, setAttModalClass] = useState<any>(null);
  const [teacherPresent, setTeacherPresent] = useState(true);
  const [studentPresent, setStudentPresent] = useState(true);
  const [studentCancelledInAdvance, setStudentCancelledInAdvance] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  const [billableMinutes, setBillableMinutes] = useState(60);
  const [attNotes, setAttNotes] = useState('');

  // Individual student rate editor
  const [rateEditStudent, setRateEditStudent] = useState<any>(null);
  const [newIndRate, setNewIndRate] = useState<number>(6);
  const [newIndCurrency, setNewIndCurrency] = useState<CurrencyCode>('USD');
  const [newIndReason, setNewIndReason] = useState('');

  // Teaching logs forms
  const [teachStudentId, setTeachStudentId] = useState<number>(0);
  const [teachSubjectId, setTeachSubjectId] = useState<number>(subjects[0]?.id ?? 1);
  const [lessonTitle, setLessonTitle] = useState('');
  const [sabaq, setSabaq] = useState('');
  const [sabqi, setSabqi] = useState('');
  const [manzil, setManzil] = useState('');
  const [hwTitle, setHwTitle] = useState('');
  const [hwInst, setHwInst] = useState('');
  const [hwFeedbackDrafts, setHwFeedbackDrafts] = useState<Record<number, string>>({});
  const [examAssignId, setExamAssignId] = useState<number>(0);
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<number, { score: number; feedback: string }>
  >({});

  // Withdrawal request
  const [wdCurrency, setWdCurrency] = useState<CurrencyCode>('USD');
  const [wdMethod, setWdMethod] = useState('Bank Transfer / IBAN');
  const [wdDetails, setWdDetails] = useState('');

  // Messages
  const [messagesData, setMessagesData] = useState<{
    messages: any[];
    contacts: { id: number; full_name: string; role: string }[];
  }>({ messages: [], contacts: [] });
  const [chatRecipientId, setChatRecipientId] = useState(0);
  const [chatText, setChatText] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [dashResult, msgsResult] = await Promise.allSettled([
        apiRequest<any>('/api/teacher/dashboard'),
        apiRequest<{ messages: any[]; contacts: any[] }>('/api/messages'),
      ]);
      if (dashResult.status !== 'fulfilled') {
        throw dashResult.reason;
      }
      const dash = dashResult.value;
      setData(dash);
      if (dash.students.length > 0 && !teachStudentId) {
        setTeachStudentId(dash.students[0].studentId);
      }
      if (dash.availableExams.length > 0 && !examAssignId) {
        setExamAssignId(dash.availableExams[0].id);
      }
      if (msgsResult.status === 'fulfilled') {
        const msgs = msgsResult.value;
        setMessagesData(msgs);
        if (msgs.contacts.length > 0 && !chatRecipientId) {
          setChatRecipientId(msgs.contacts[0].id);
        }
      }
    } catch (err) {
      setErrorMsg((err as Error).message || 'Failed to load Teacher Portal.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, [user.id, user.activeMode]);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12 text-sm text-stone-500">
        Loading Teacher Portal...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[580px] px-4 py-12">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200 space-y-4">
          <p className="font-semibold">Unable to load Teacher Portal</p>
          <p className="text-xs opacity-90">
            {errorMsg || 'An unexpected error occurred while loading your teacher dashboard.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              Retry Loading Dashboard
            </button>
            {user.role === 'admin' && user.canTeachAsAdmin && (
              <button
                type="button"
                onClick={() => void handleSwitchToAdminMode()}
                className="rounded-lg border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
              >
                Admin Mode
              </button>
            )}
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

  async function submitAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!attModalClass) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ outcome: { classStatus: string; reason: string } }>(
        `/api/teacher/classes/${attModalClass.id}/attendance`,
        {
          method: 'POST',
          body: JSON.stringify({
            teacherPresent: studentCancelledInAdvance ? false : teacherPresent,
            studentPresent: studentCancelledInAdvance ? false : studentPresent,
            studentCancelledInAdvance,
            cancellationReason: studentCancelledInAdvance ? cancellationReason : undefined,
            actualBillableMinutes: studentCancelledInAdvance ? 0 : billableMinutes,
            notes: attNotes,
          }),
        }
      );
      setAttModalClass(null);
      setStudentCancelledInAdvance(false);
      setCancellationReason('');
      setBanner(`${res.outcome.classStatus}: ${res.outcome.reason}`);
      await loadDashboard();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }

  async function saveIndividualRate(e: React.FormEvent) {
    e.preventDefault();
    if (!rateEditStudent) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/teacher/students/${rateEditStudent.studentId}/rate`, {
        method: 'PUT',
        body: JSON.stringify({
          hourlyRate: newIndRate,
          currency: newIndCurrency,
          reason: newIndReason,
          notes: newIndReason,
        }),
      });
      setRateEditStudent(null);
      setNewIndReason('');
      setBanner(
        `Individual future hourly rate updated to ${formatCurrency(
          newIndRate,
          newIndCurrency
        )}/hr (past completed classes unchanged).`
      );
      await loadDashboard();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }

  async function handleSwitchToAdminMode() {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
        '/api/auth/switch-mode',
        {
          method: 'POST',
          body: JSON.stringify({ mode: 'admin' }),
        }
      );
      if (res.sessionToken) {
        setSessionToken(res.sessionToken);
      }
      await onRefreshUser();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Unable to switch to Admin Mode.');
    }
  }

  return (
    <section className="mx-auto max-w-[1360px] min-w-0 w-full px-3 py-4 sm:px-6 sm:py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 border-b border-stone-200 pb-4 dark:border-emerald-950">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 truncate">
            Teacher Workspace · Default Rate: {formatCurrency(data.profile.defaultHourlyRate, data.profile.currency)}/hr
          </p>
          <h1 className="mt-0.5 font-display text-xl sm:text-2xl lg:text-3xl font-bold text-stone-900 dark:text-stone-50 truncate">
            {user.fullName}
          </h1>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          {user.canTeachAsAdmin && (
            <button
              type="button"
              onClick={() => void handleSwitchToAdminMode()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-amber-600 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Admin Mode</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onOpenReadingClassroom(
                data.books,
                data.lessons,
                data.students.map((s: any) => ({
                  studentId: s.studentId,
                  fullName: s.fullName,
                }))
              )
            }
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-100"
          >
            <BookOpen className="h-4 w-4 shrink-0 text-emerald-800 dark:text-emerald-400" />
            <span className="truncate">Reading Room</span>
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 dark:border-emerald-900 dark:text-stone-300"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {data.accountStatus && data.accountStatus !== 'active' && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>
            Account Status ({data.accountStatus}
            {data.profile?.profileReviewStatus ? ` · Review: ${data.profile.profileReviewStatus}` : ''}
            ):
          </strong>{' '}
          Your teacher account is awaiting administrator activation. You can update your Account Settings, qualifications, and availability, while attendance recording, pricing overrides, and withdrawal requests unlock once activated.
        </div>
      )}

      {banner && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs (Swipeable on mobile, clean wrap on tablet+) */}
      <div className="flex overflow-x-auto no-scrollbar gap-1.5 border-b border-stone-200 pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 md:flex-wrap dark:border-emerald-950">
        {(
          [
            { id: 'overview', label: 'Schedule & Attendance' },
            { id: 'pricing', label: 'Students & Individual Pricing' },
            { id: 'teaching', label: 'Lessons, Hifz, Homework & Exams' },
            { id: 'earnings', label: 'Earnings & Withdrawals' },
            { id: 'profile', label: 'Account Settings' },
            { id: 'messages', label: 'Messages & Alerts' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 whitespace-nowrap min-h-[38px] rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === t.id
                ? 'bg-emerald-800 text-white'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-emerald-950/60'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: SCHEDULE & ATTENDANCE */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">Assigned Students</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold">
                {data.students.length}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">Completed / Billable</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold">
                {data.stats.completedClassesCount} ({data.stats.totalTeachingHours}h)
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">Available USD Earnings</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                {formatCurrency(data.earningsSummary.USD.available, 'USD')}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]">
              <p className="text-xs text-stone-500">Available PKR Earnings</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                {formatCurrency(data.earningsSummary.PKR.available, 'PKR')}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold">
              Class Sessions & Attendance Recording
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              Live classroom join logs verify teacher attendance. Manual completion without live classroom join evidence is routed to Admin Review rather than generating unverified earnings.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2.5 pr-4">Date & Student</th>
                    <th className="py-2.5 pr-4">Subject</th>
                    <th className="py-2.5 pr-4">Rate Snapshot</th>
                    <th className="py-2.5 pr-4">Live Evidence</th>
                    <th className="py-2.5 pr-4">Status & Earning</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.classes.map((c: any) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold">
                          {new Date(c.scheduled_start_utc).toLocaleString()}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {c.student_name} · {c.duration_minutes}m
                        </p>
                      </td>
                      <td className="py-3 pr-4">{c.subject_name}</td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {formatCurrency(c.rate_snapshot, c.currency_snapshot)}/hr
                        <p className="text-[11px] text-stone-500">
                          {c.rate_source === 'individual' ? 'Individual' : 'Default'}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-[11px]">
                        <p>T: {c.teacher_join_time ? 'Joined' : 'No join log'}</p>
                        <p>S: {c.student_join_time ? 'Joined' : 'No join log'}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold">{c.status}</p>
                        <p className="font-mono-tabular text-[11px] text-emerald-800 dark:text-emerald-300">
                          {c.earning_amount > 0
                            ? `${formatCurrency(c.earning_amount, c.currency_snapshot)} (${c.earning_status})`
                            : formatCurrency(0, c.currency_snapshot)}
                        </p>
                      </td>
                      <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                        {c.status === 'Scheduled' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenLiveClassroom(c.id, data.classes)}
                              className="inline-flex items-center gap-1 rounded bg-emerald-800 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                            >
                              <Video className="h-3 w-3" />
                              Live Room
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAttModalClass(c);
                                setTeacherPresent(true);
                                setStudentPresent(Boolean(c.student_join_time));
                                setStudentCancelledInAdvance(false);
                                setCancellationReason('');
                                setBillableMinutes(c.duration_minutes);
                                setAttNotes('');
                              }}
                              className="rounded border border-stone-300 px-2.5 py-1.5 text-[11px] font-semibold dark:border-emerald-800"
                            >
                              Mark Attendance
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

      {/* TAB 2: ASSIGNED STUDENTS & INDIVIDUAL HOURLY PRICING */}
      {tab === 'pricing' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold">
              Assigned Students & Individual Hourly Rates
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              Your default rate is {formatCurrency(data.profile.defaultHourlyRate, data.profile.currency)}/hr. You can set a higher or lower individual rate per student for late-night timings, schedule difficulty, or discounts. Changes apply only to future bookings.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2.5 pr-4">Student</th>
                    <th className="py-2.5 pr-4">Subjects</th>
                    <th className="py-2.5 pr-4">Default Rate</th>
                    <th className="py-2.5 pr-4">Applicable Rate</th>
                    <th className="py-2.5 pr-4">Arrangement Reason</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.students.map((st: any) => (
                    <tr key={st.studentId}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-stone-900 dark:text-stone-100">
                          {st.fullName}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {st.country} · {st.timezone}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        {st.enrollments.map((e: any) => e.subject_name).join(', ')}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {formatCurrency(st.teacherDefaultRate, data.profile.currency)}/hr
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        <span className="font-bold text-emerald-900 dark:text-emerald-300">
                          {formatCurrency(st.effectiveRate, st.currency)}/hr
                        </span>
                        <p className="text-[11px] text-stone-500">
                          {st.rateSource === 'individual' ? 'Individual Rate' : 'Using Default'}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-stone-600 dark:text-stone-400">
                        {st.rateNotes || 'Standard schedule'}
                      </td>
                      <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setRateEditStudent(st);
                            setNewIndRate(st.effectiveRate);
                            setNewIndCurrency(st.currency);
                            setNewIndReason(st.rateNotes || '');
                          }}
                          className="rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-900"
                        >
                          Edit Future Rate
                        </button>
                        {st.rateSource === 'individual' && (
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg(null);
                              try {
                                await apiRequest(`/api/teacher/students/${st.studentId}/rate`, {
                                  method: 'DELETE',
                                  body: JSON.stringify({
                                    reason: 'Reverted future classes to teacher default rate',
                                  }),
                                });
                                setBanner(`${st.fullName} reverted to default rate for future classes.`);
                                await loadDashboard();
                              } catch (err) {
                                setErrorMsg((err as Error).message);
                              }
                            }}
                            className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 dark:border-emerald-800 dark:text-stone-300"
                          >
                            Reset Default
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold">Price Change History</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 pr-4">Previous → New</th>
                    <th className="py-2 pr-4">Reason</th>
                    <th className="py-2">Changed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.rateHistory.map((h: any) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-4">
                        {new Date(h.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 pr-4">
                        {h.student_name || 'Teacher Default Rate'}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-tabular">
                        {h.previous_rate !== null && h.previous_rate !== undefined
                          ? formatCurrency(h.previous_rate, h.previous_currency || h.currency)
                          : '—'}{' '}
                        → <strong>{formatCurrency(h.new_rate, h.currency)}/hr</strong>
                      </td>
                      <td className="py-2.5 pr-4">{h.reason}</td>
                      <td className="py-2.5">
                        {h.changed_by_name} ({h.changed_by_role})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TEACHING TOOLS */}
      {tab === 'teaching' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Log Lesson & Hifz */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/teacher/lessons', {
                method: 'POST',
                body: JSON.stringify({
                  studentId: teachStudentId,
                  subjectId: teachSubjectId,
                  lessonTitle,
                  sabaq,
                  sabqi,
                  manzil,
                }),
              });
              if (sabaq) {
                await apiRequest('/api/teacher/hifz', {
                  method: 'POST',
                  body: JSON.stringify({
                    studentId: teachStudentId,
                    sabaq,
                    sabqi,
                    manzil,
                    surahAyahRange: sabaq,
                    memorizationQuality: 'Good',
                  }),
                });
              }
              setLessonTitle('');
              setSabaq('');
              setBanner('Lesson & Hifz progress recorded.');
              await loadDashboard();
            }}
            className="rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-base font-bold">Log Lesson / Hifz Sabaq</h2>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={teachStudentId}
                onChange={(e) => setTeachStudentId(Number(e.target.value))}
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {data.students.map((s: any) => (
                  <option key={s.studentId} value={s.studentId}>
                    {s.fullName}
                  </option>
                ))}
              </select>
              <select
                value={teachSubjectId}
                onChange={(e) => setTeachSubjectId(Number(e.target.value))}
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              value={lessonTitle}
              onChange={(e) => setLessonTitle(e.target.value)}
              placeholder="Lesson title (e.g. Surah Al-Mulk Ayah 1-10)"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                value={sabaq}
                onChange={(e) => setSabaq(e.target.value)}
                placeholder="Sabaq"
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <input
                value={sabqi}
                onChange={(e) => setSabqi(e.target.value)}
                placeholder="Sabqi"
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <input
                value={manzil}
                onChange={(e) => setManzil(e.target.value)}
                placeholder="Manzil"
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
            >
              Save Lesson Record
            </button>
          </form>

          {/* Assign Homework & Exam */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/teacher/homework', {
                method: 'POST',
                body: JSON.stringify({
                  studentId: teachStudentId,
                  subjectId: teachSubjectId,
                  title: hwTitle,
                  instructions: hwInst,
                }),
              });
              setHwTitle('');
              setHwInst('');
              setBanner('Homework assigned.');
              await loadDashboard();
            }}
            className="rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-base font-bold">Assign Homework & Exams</h2>
            <input
              required
              value={hwTitle}
              onChange={(e) => setHwTitle(e.target.value)}
              placeholder="Homework title"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <textarea
              required
              rows={2}
              value={hwInst}
              onChange={(e) => setHwInst(e.target.value)}
              placeholder="Instructions..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Assign Homework
              </button>
              <select
                value={examAssignId}
                onChange={(e) => setExamAssignId(Number(e.target.value))}
                className="rounded-lg border border-stone-300 px-2.5 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {data.availableExams.map((ex: any) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest('/api/teacher/exams/assign', {
                    method: 'POST',
                    body: JSON.stringify({
                      examId: examAssignId,
                      studentId: teachStudentId,
                    }),
                  });
                  setBanner('Exam assigned to student.');
                  await loadDashboard();
                }}
                className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
              >
                Assign Selected Exam
              </button>
            </div>
          </form>

          {/* Review Homework & Grade Exams */}
          <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold">Student Homework Submissions</h3>
            {data.homework.map((hw: any) => (
              <div
                key={hw.id}
                className="rounded-lg border border-stone-200 p-3 text-xs dark:border-emerald-900"
              >
                <p className="font-semibold">
                  {hw.student_name}: {hw.title} ({hw.status})
                </p>
                {hw.submission_text && <p className="mt-1">{hw.submission_text}</p>}
                {hw.status === 'Submitted' && (
                  <div className="mt-2 flex gap-2">
                    <input
                      value={hwFeedbackDrafts[hw.id] || ''}
                      onChange={(e) =>
                        setHwFeedbackDrafts((p) => ({ ...p, [hw.id]: e.target.value }))
                      }
                      placeholder="Review feedback..."
                      className="flex-1 rounded border border-stone-300 px-2 py-1 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/teacher/homework/${hw.id}/review`, {
                          method: 'POST',
                          body: JSON.stringify({
                            teacherFeedback: hwFeedbackDrafts[hw.id] || 'Good work',
                          }),
                        });
                        setBanner('Homework reviewed.');
                        await loadDashboard();
                      }}
                      className="rounded bg-emerald-800 px-3 py-1 text-white font-semibold"
                    >
                      Mark Reviewed
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold">Exam Grading Queue</h3>
            {data.examSubmissions.map((es: any) => (
              <div
                key={es.id}
                className="rounded-lg border border-stone-200 p-3 text-xs dark:border-emerald-900"
              >
                <p className="font-semibold">
                  {es.student_name}: {es.title} ({es.status})
                </p>
                {es.response_text && <p className="mt-1">Response: {es.response_text}</p>}
                {es.status === 'Submitted' && (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="number"
                      min={0}
                      max={es.max_score}
                      value={gradeDrafts[es.id]?.score ?? 90}
                      onChange={(e) =>
                        setGradeDrafts((p) => ({
                          ...p,
                          [es.id]: {
                            score: Number(e.target.value),
                            feedback: p[es.id]?.feedback || '',
                          },
                        }))
                      }
                      className="w-16 rounded border border-stone-300 px-2 py-1 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    />
                    <input
                      value={gradeDrafts[es.id]?.feedback || ''}
                      onChange={(e) =>
                        setGradeDrafts((p) => ({
                          ...p,
                          [es.id]: {
                            score: p[es.id]?.score ?? 90,
                            feedback: e.target.value,
                          },
                        }))
                      }
                      placeholder="Exam feedback..."
                      className="flex-1 rounded border border-stone-300 px-2 py-1 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/teacher/exams/${es.id}/grade`, {
                          method: 'POST',
                          body: JSON.stringify(
                            gradeDrafts[es.id] || { score: 90, feedback: 'Well done' }
                          ),
                        });
                        setBanner('Exam graded.');
                        await loadDashboard();
                      }}
                      className="rounded bg-emerald-800 px-3 py-1 text-white font-semibold"
                    >
                      Grade
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: EARNINGS & WITHDRAWAL REQUESTS */}
      {tab === 'earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {(['USD', 'PKR'] as CurrencyCode[]).map((cur) => {
              const sum = data.earningsSummary[cur];
              const elig = sum.eligibility;
              return (
                <div
                  key={cur}
                  className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]"
                >
                  <div className="flex justify-between">
                    <div>
                      <p className="text-xs font-semibold text-stone-500">
                        {cur} Available for Full Withdrawal
                      </p>
                      <p className="mt-1 font-mono-tabular text-3xl font-bold text-emerald-900 dark:text-emerald-300">
                        {formatCurrency(sum.available, cur)}
                      </p>
                    </div>
                    <DollarSign className="h-5 w-5 text-emerald-700" />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-stone-600 dark:text-stone-400">
                    <div>Gross: {formatCurrency(sum.gross, cur)}</div>
                    <div>Pending: {formatCurrency(sum.pending, cur)}</div>
                    <div>Withdrawn: {formatCurrency(sum.withdrawn, cur)}</div>
                  </div>
                  <p className="mt-3 text-xs text-stone-500">
                    {elig.eligible
                      ? `7-day cycle met. Submitting reserves these exact available earnings (${formatCurrency(
                          elig.fullWithdrawalAmount,
                          cur
                        )}) in Pending until Admin marks payout Paid or Rejected.`
                      : elig.blockingReason || 'No available balance yet.'}
                  </p>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErrorMsg(null);
              try {
                const res = await apiRequest<{ amount: number; currency: CurrencyCode }>(
                  '/api/teacher/withdrawals',
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      currency: wdCurrency,
                      payoutMethod: wdMethod,
                      payoutDetails: wdDetails,
                    }),
                  }
                );
                setWdDetails('');
                setBanner(
                  `Full-balance withdrawal request submitted for ${formatCurrency(
                    res.amount,
                    res.currency
                  )}. Pending Admin review & manual transfer.`
                );
                await loadDashboard();
              } catch (err) {
                setErrorMsg((err as Error).message);
              }
            }}
            className="rounded-xl border border-stone-200 bg-white p-6 space-y-4 dark:border-emerald-950 dark:bg-[#101C18]"
          >
            <h3 className="font-display text-base font-bold">
              Submit Full-Balance Withdrawal Request (No Partial Withdrawals)
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={wdCurrency}
                onChange={(e) => setWdCurrency(e.target.value as CurrencyCode)}
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <option value="USD">
                  USD ({formatCurrency(data.earningsSummary.USD.available, 'USD')})
                </option>
                <option value="PKR">
                  PKR ({formatCurrency(data.earningsSummary.PKR.available, 'PKR')})
                </option>
              </select>
              <input
                value={wdMethod}
                onChange={(e) => setWdMethod(e.target.value)}
                placeholder="Payout Method (IBAN / Bank / Wise)"
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <input
                required
                value={wdDetails}
                onChange={(e) => setWdDetails(e.target.value)}
                placeholder="Account title + IBAN / Wallet number"
                className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <button
              type="submit"
              disabled={!data.earningsSummary[wdCurrency].eligibility.eligible}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              Request Full {wdCurrency} Withdrawal
            </button>
          </form>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold">Withdrawal History</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Method / Account</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Admin Note / Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.withdrawalRequests.map((w: any) => (
                    <tr key={w.id}>
                      <td className="py-2.5 pr-4">
                        {new Date(w.requested_at).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-tabular font-semibold">
                        {formatCurrency(w.amount, w.currency)}
                      </td>
                      <td className="py-2.5 pr-4">
                        {w.payout_method} · {w.payout_details}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">{w.status}</td>
                      <td className="py-2.5">
                        {w.external_reference || w.admin_note || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: ACCOUNT SETTINGS */}
      {tab === 'profile' && (
        <TeacherAccountSettings
          user={user}
          dashboardProfile={data.profile}
          onRefreshUser={onRefreshUser}
          onRefreshDashboard={loadDashboard}
          onBanner={(m) => setBanner(m || null)}
          onError={(m) => setErrorMsg(m || null)}
        />
      )}

      {/* TAB 6: MESSAGES & NOTIFICATIONS */}
      {tab === 'messages' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-base font-bold">Direct Messages</h2>
            <div className="mt-4 max-h-64 overflow-y-auto space-y-2">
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
              className="mt-4 flex gap-2"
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
                placeholder="Write a message..."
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
            <h2 className="font-display text-base font-bold">Notifications</h2>
            <div className="mt-3 space-y-2">
              {data.notifications.map((n: any) => (
                <div
                  key={n.id}
                  className="rounded-lg border border-stone-200 p-3 text-xs dark:border-emerald-900"
                >
                  <p className="font-semibold">{n.title}</p>
                  <p className="mt-0.5 text-stone-500">{n.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ATTENDANCE VERIFICATION MODAL */}
      {attModalClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitAttendance}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-emerald-900 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-lg font-bold">
              Record Separate Teacher & Student Attendance
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-300">
              Class #{attModalClass.id} with {attModalClass.student_name} · Live teacher join log:{' '}
              <strong>
                {attModalClass.teacher_join_time ? 'Present (Joined)' : 'Missing (Manual check routes to Admin Review)'}
              </strong>
            </p>
            <label className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <input
                type="checkbox"
                checked={studentCancelledInAdvance}
                onChange={(e) => setStudentCancelledInAdvance(e.target.checked)}
              />
              Student Cancelled in Advance (Case B — prior to start time, $0 charge)
            </label>
            {studentCancelledInAdvance ? (
              <div>
                <label className="block text-xs font-semibold">
                  Advance Cancellation Reason (before scheduled start) *
                </label>
                <input
                  required
                  value={cancellationReason}
                  onChange={(e) => setCancellationReason(e.target.value)}
                  placeholder="Student informed before scheduled start time..."
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
            ) : (
              <>
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={teacherPresent}
                    onChange={(e) => setTeacherPresent(e.target.checked)}
                  />
                  Teacher Attended & Available
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={studentPresent}
                    onChange={(e) => setStudentPresent(e.target.checked)}
                  />
                  Student Attended
                </label>
                <div>
                  <label className="block text-xs font-semibold">Billable Minutes</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={billableMinutes}
                    onChange={(e) => setBillableMinutes(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  />
                </div>
              </>
            )}
            <input
              value={attNotes}
              onChange={(e) => setAttNotes(e.target.value)}
              placeholder="Attendance notes..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAttModalClass(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Finalize Attendance
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT INDIVIDUAL STUDENT HOURLY RATE MODAL */}
      {rateEditStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={saveIndividualRate}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-emerald-900 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-lg font-bold">
              Set Individual Rate: {rateEditStudent.fullName}
            </h2>
            <p className="text-xs text-stone-500">
              Overrides your default rate ({formatCurrency(rateEditStudent.teacherDefaultRate, data.profile.currency)}/hr) for future classes only. Past completed fee records remain untouched.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold">Hourly Rate</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  required
                  value={newIndRate}
                  onChange={(e) => setNewIndRate(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Currency</label>
                <select
                  value={newIndCurrency}
                  onChange={(e) => setNewIndCurrency(e.target.value as CurrencyCode)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="PKR">PKR (Rs)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold">
                Reason (schedule difficulty, late-night timing, discount, etc.) *
              </label>
              <input
                required
                value={newIndReason}
                onChange={(e) => setNewIndReason(e.target.value)}
                placeholder="e.g. Late-night North America schedule"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRateEditStudent(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Save Individual Rate
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
