import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  LogOut,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../api';
import { formatCurrency } from '../shared/financeAndPolicy';
import type { AuthUser, CurrencyCode } from '../shared/types';

interface AdminDashboardProps {
  user: AuthUser;
  onRefreshUser: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  onRefreshUser,
  onLogout,
}) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<
    'overview' | 'policy' | 'bookings' | 'finance' | 'content' | 'logs'
  >('overview');
  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin Attendance Correction Modal
  const [resolveSession, setResolveSession] = useState<any>(null);
  const [resTeacherPresent, setResTeacherPresent] = useState(true);
  const [resStudentPresent, setResStudentPresent] = useState(true);
  const [resCancelAdv, setResCancelAdv] = useState(false);
  const [resMinutes, setResMinutes] = useState(60);
  const [resReason, setResReason] = useState('');

  // Admin Rate Override Form
  const [rateTeacherId, setRateTeacherId] = useState<number>(0);
  const [rateStudentId, setRateStudentId] = useState<string>('');
  const [overrideRate, setOverrideRate] = useState<number>(6);
  const [overrideCurrency, setOverrideCurrency] = useState<CurrencyCode>('USD');
  const [overrideReason, setOverrideReason] = useState('');

  // Enrollment form
  const [enrStudentId, setEnrStudentId] = useState<number>(0);
  const [enrTeacherId, setEnrTeacherId] = useState<number>(0);
  const [enrSubjectId, setEnrSubjectId] = useState<number>(1);

  // Book upload form
  const [bookSubjectId, setBookSubjectId] = useState<number>(1);
  const [bookTitle, setBookTitle] = useState('');
  const [bookDesc, setBookDesc] = useState('');
  const [bookBase64, setBookBase64] = useState('');
  const [bookFileName, setBookFileName] = useState('');

  // Settings form
  const [pkrRateInput, setPkrRateInput] = useState<number>(280);
  const [minUsdInput, setMinUsdInput] = useState<number>(10);
  const [safepayEnvInput, setSafepayEnvInput] = useState<'sandbox' | 'live'>('sandbox');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');

  // Withdrawal inline inputs (no window.prompt)
  const [payoutRefInputs, setPayoutRefInputs] = useState<Record<number, string>>({});
  const [rejectNoteInputs, setRejectNoteInputs] = useState<Record<number, string>>({});

  // Post-payment financial adjustments
  const [adjType, setAdjType] = useState<
    'fee_waiver' | 'payment_credit' | 'refund_request' | 'earning_reversal'
  >('fee_waiver');
  const [adjFeeId, setAdjFeeId] = useState<number>(0);
  const [adjEarningId, setAdjEarningId] = useState<number>(0);
  const [adjPaymentId, setAdjPaymentId] = useState<number>(0);
  const [adjStudentId, setAdjStudentId] = useState<number>(0);
  const [adjAmount, setAdjAmount] = useState<number>(5);
  const [adjCurrency, setAdjCurrency] = useState<CurrencyCode>('USD');
  const [adjReason, setAdjReason] = useState('');
  const [adjAlsoReverseEarning, setAdjAlsoReverseEarning] = useState(false);
  const [adjOverrideWithdrawn, setAdjOverrideWithdrawn] = useState(false);
  const [refundRefInputs, setRefundRefInputs] = useState<Record<number, string>>({});

  async function loadDashboard() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<any>('/api/admin/dashboard');
      setData(res);
      setPkrRateInput(Number(res.settings.pkr_per_usd_rate));
      setMinUsdInput(Number(res.settings.min_payment_usd));
      setSafepayEnvInput(res.settings.safepay_environment);

      const teachers = res.users.filter((u: any) => u.teacher_id);
      const students = res.users.filter((u: any) => u.student_id);
      if (teachers.length > 0 && !rateTeacherId) {
        setRateTeacherId(teachers[0].teacher_id);
        setEnrTeacherId(teachers[0].teacher_id);
      }
      if (students.length > 0 && !enrStudentId) {
        setEnrStudentId(students[0].student_id);
      }
      if (students.length > 0 && !adjStudentId) {
        setAdjStudentId(students[0].student_id);
      }
      const unpaidFee = (res.feeEntries || []).find(
        (f: any) => f.status === 'unpaid' && !f.pending_payment_id
      );
      if (unpaidFee && !adjFeeId) setAdjFeeId(unpaidFee.id);
      const reversibleEarn = (res.earningEntries || []).find(
        (e: any) => e.status === 'available' || e.status === 'withdrawn'
      );
      if (reversibleEarn && !adjEarningId) setAdjEarningId(reversibleEarn.id);
      const paidPayment = (res.payments || []).find((p: any) => p.status === 'paid');
      if (paidPayment && !adjPaymentId) setAdjPaymentId(paidPayment.id);
    } catch (err) {
      setErrorMsg((err as Error).message || 'Failed to load Administrator Command Center.');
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
        Loading Administrator Command Center...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[580px] px-4 py-12">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200 space-y-4">
          <p className="font-semibold">Unable to load Administrator Command Center</p>
          <p className="text-xs opacity-90">
            {errorMsg || 'An unexpected error occurred while loading the administrator dashboard.'}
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

  const teacherUsers = data.users.filter((u: any) => u.teacher_id);
  const studentUsers = data.users.filter((u: any) => u.student_id);
  const ov = data.overview;
  const pkrPerUsd = Number(data.settings.pkr_per_usd_rate || 280);

  async function switchToTeacherMode() {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
        '/api/auth/switch-mode',
        {
          method: 'POST',
          body: JSON.stringify({ mode: 'teacher' }),
        }
      );
      if (res.sessionToken) {
        setSessionToken(res.sessionToken);
      }
      await onRefreshUser();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Unable to switch to Teacher Mode.');
    }
  }

  return (
    <section className="mx-auto max-w-[1400px] min-w-0 w-full px-3 py-4 sm:px-6 sm:py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 border-b border-stone-200 pb-4 dark:border-emerald-950">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-400 truncate">
            Administrator Command Center · Safepay: {String(ov.safepayEnvironment).toUpperCase()}
          </p>
          <h1 className="mt-0.5 font-display text-xl sm:text-2xl lg:text-3xl font-bold text-stone-900 dark:text-stone-50 truncate">
            {user.fullName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user.canTeachAsAdmin && (
            <button
              type="button"
              onClick={() => void switchToTeacherMode()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Teacher Mode
            </button>
          )}
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 dark:border-emerald-900 dark:text-stone-300"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </div>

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

      {/* Navigation */}
      <div className="flex overflow-x-auto no-scrollbar gap-1.5 border-b border-stone-200 pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 md:flex-wrap dark:border-emerald-950">
        {(
          [
            { id: 'overview', label: 'Overview & Financial Totals' },
            {
              id: 'policy',
              label: `Policy Controls & Disputes (${ov.disputedAttendance})`,
            },
            {
              id: 'bookings',
              label: `Bookings (${ov.newBookings}) & Users`,
            },
            {
              id: 'finance',
              label: `Safepay & Withdrawals (${ov.pendingWithdrawals})`,
            },
            { id: 'content', label: 'Books, Exams, CMS & Settings' },
            { id: 'logs', label: 'Email & Audit Logs' },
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

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Active / Total Students', val: `${ov.activeStudents} / ${ov.totalStudents}` },
              { label: 'Active / Total Teachers', val: `${ov.activeTeachers} / ${ov.totalTeachers}` },
              { label: 'New Bookings', val: ov.newBookings },
              { label: 'Upcoming / Completed', val: `${ov.upcomingClasses} / ${ov.completedClasses}` },
              { label: 'Student No-Notice Absences', val: ov.studentAbsencesNoNotice },
              { label: 'Teacher Absences / Disputes', val: `${ov.teacherAbsences} / ${ov.disputedAttendance}` },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-xl border border-stone-200 bg-white p-4 dark:border-emerald-950 dark:bg-[#101C18]"
              >
                <p className="text-[11px] text-stone-500">{k.label}</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-stone-900 dark:text-stone-50">
                  {k.val}
                </p>
              </div>
            ))}
          </div>

          {/* Strictly Separated USD & PKR Financials + Explicit Reference Conversion */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {(['USD', 'PKR'] as CurrencyCode[]).map((cur) => {
              const f = ov.financials[cur];
              return (
                <div
                  key={cur}
                  className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]"
                >
                  <h2 className="font-display text-base font-bold">
                    {cur} Financial Totals (Separated Currency Ledger)
                  </h2>
                  <div className="mt-4 grid grid-cols-2 gap-4 text-xs tabular-nums">
                    <div>
                      <p className="text-stone-500">Total Student Fees Accrued</p>
                      <p className="font-mono-tabular text-base font-bold">
                        {formatCurrency(f.totalStudentFees, cur)}
                      </p>
                    </div>
                    <div>
                      <p className="text-stone-500">Paid / Unpaid / Waived Fees</p>
                      <p className="font-mono-tabular text-base font-bold">
                        {formatCurrency(f.paidStudentFees, cur)} / {formatCurrency(f.outstandingStudentFees, cur)} / {formatCurrency(f.waivedStudentFees || 0, cur)}
                      </p>
                    </div>
                    <div>
                      <p className="text-stone-500">Total Teacher Earnings</p>
                      <p className="font-mono-tabular text-base font-bold text-emerald-800 dark:text-emerald-300">
                        {formatCurrency(f.totalTeacherEarnings, cur)}
                      </p>
                    </div>
                    <div>
                      <p className="text-stone-500">Available / Pending / Withdrawn</p>
                      <p className="font-mono-tabular text-base font-bold">
                        {formatCurrency(f.availableTeacherEarnings, cur)} / {formatCurrency(f.pendingTeacherEarnings || 0, cur)} / {formatCurrency(f.withdrawnTeacherEarnings, cur)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs text-stone-600 dark:border-emerald-950 dark:bg-[#101C18] dark:text-stone-300">
            <strong>Optional Reference Combined Estimate:</strong> Using configured rate{' '}
            <span className="font-mono-tabular font-semibold">1 USD = {pkrPerUsd} PKR</span>{' '}
            ({data.settings.pkr_rate_source}, updated {new Date(data.settings.pkr_rate_updated_at).toLocaleDateString()}):
            combined unpaid student balance ≈{' '}
            <strong className="font-mono-tabular">
              $
              {(
                ov.financials.USD.outstandingStudentFees +
                ov.financials.PKR.outstandingStudentFees / pkrPerUsd
              ).toFixed(2)}{' '}
              USD
            </strong>
            . Individual currency ledgers remain strictly separated for Safepay settlement and teacher payouts.
          </div>
        </div>
      )}

      {/* TAB 2: ADMIN POLICY CONTROLS (PRICING OVERVIEW + DISPUTED/ABSENCE ATTENDANCE) */}
      {tab === 'policy' && (
        <div className="space-y-6">
          {/* Individual Pricing Overview & Admin Override */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7 rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-emerald-950 dark:bg-[#101C18]">
              <h2 className="font-display text-lg font-bold">
                Individual Student Pricing Overview
              </h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                  <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                    <tr>
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Teacher</th>
                      <th className="py-2 pr-4">Default</th>
                      <th className="py-2 pr-4">Individual Rate</th>
                      <th className="py-2 pr-4">Notes</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                    {data.individualRates.map((r: any) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-4 font-semibold">{r.student_name}</td>
                        <td className="py-2.5 pr-4">{r.teacher_name}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular">
                          {formatCurrency(r.default_hourly_rate, r.teacher_currency)}
                        </td>
                        <td className="py-2.5 pr-4 font-mono-tabular font-bold text-emerald-800 dark:text-emerald-300">
                          {formatCurrency(r.hourly_rate, r.currency)}/hr
                        </td>
                        <td className="py-2.5 pr-4 text-stone-500">{r.notes}</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg(null);
                              try {
                                await apiRequest('/api/admin/rates', {
                                  method: 'DELETE',
                                  body: JSON.stringify({
                                    teacherId: r.teacher_id,
                                    studentId: r.student_id,
                                    reason: 'Admin removed individual override; reverted to default rate',
                                  }),
                                });
                                setBanner(`Reset ${r.student_name} / ${r.teacher_name} to default rate.`);
                                await loadDashboard();
                              } catch (err) {
                                setErrorMsg((err as Error).message);
                              }
                            }}
                            className="rounded border border-stone-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-stone-50 dark:border-emerald-800"
                          >
                            Reset Override
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                try {
                  await apiRequest('/api/admin/rates', {
                    method: 'PUT',
                    body: JSON.stringify({
                      teacherId: rateTeacherId,
                      studentId: rateStudentId ? Number(rateStudentId) : null,
                      hourlyRate: overrideRate,
                      currency: overrideCurrency,
                      reason: overrideReason,
                    }),
                  });
                  setOverrideReason('');
                  setBanner('Authorized rate updated for future classes with audit record.');
                  await loadDashboard();
                } catch (err) {
                  setErrorMsg((err as Error).message);
                }
              }}
              className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <h2 className="font-display text-base font-bold">
                Admin Rate Override (Future Classes)
              </h2>
              <select
                value={rateTeacherId}
                onChange={(e) => setRateTeacherId(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {teacherUsers.map((t: any) => (
                  <option key={t.teacher_id} value={t.teacher_id}>
                    {t.full_name} (Default: {formatCurrency(t.default_hourly_rate, t.teacher_currency)}/hr)
                  </option>
                ))}
              </select>
              <select
                value={rateStudentId}
                onChange={(e) => setRateStudentId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <option value="">Update Teacher Default Rate</option>
                {studentUsers.map((s: any) => (
                  <option key={s.student_id} value={s.student_id}>
                    Individual Student: {s.full_name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  required
                  value={overrideRate}
                  onChange={(e) => setOverrideRate(Number(e.target.value))}
                  className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
                <select
                  value={overrideCurrency}
                  onChange={(e) => setOverrideCurrency(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                >
                  <option value="USD">USD</option>
                  <option value="PKR">PKR</option>
                </select>
              </div>
              <input
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Authorized reason (required)..."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Apply Authorized Rate
              </button>
            </form>
          </div>

          {/* Disputed Attendance, Teacher Absence, Student No-Notice & Advance Cancellations */}
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-700" />
              <h2 className="font-display text-lg font-bold">
                Attendance Policy Review, Absences & Disputes
              </h2>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Class # / Date</th>
                    <th className="py-2 pr-4">Participants</th>
                    <th className="py-2 pr-4">Policy Status</th>
                    <th className="py-2 pr-4">Confirmation Source / Evidence</th>
                    <th className="py-2 pr-4">Fee / Earning</th>
                    <th className="py-2 text-right">Admin Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.classes.map((c: any) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4">
                        <p className="font-mono-tabular font-semibold">#{c.id}</p>
                        <p className="text-[11px] text-stone-500">
                          {new Date(c.scheduled_start_utc).toLocaleDateString()}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <p>{c.student_name} ↔ {c.teacher_name}</p>
                        <p className="text-[11px] text-stone-500">{c.subject_name}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="font-semibold">{c.status}</span>
                        {c.dispute_reason && (
                          <p className="text-[11px] text-amber-800 dark:text-amber-400">
                            {c.dispute_reason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[11px]">
                        <p>{c.attendance_confirmation_source || 'Scheduled'}</p>
                        <p className="text-stone-500">
                          T Join: {c.teacher_join_time ? 'Yes' : 'No'} · S Join: {c.student_join_time ? 'Yes' : 'No'}
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        Fee: {formatCurrency(c.fee_amount, c.currency_snapshot)} · Earn:{' '}
                        {formatCurrency(c.earning_amount, c.currency_snapshot)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setResolveSession(c);
                            setResTeacherPresent(true);
                            setResStudentPresent(true);
                            setResCancelAdv(false);
                            setResMinutes(c.duration_minutes);
                            setResReason('');
                          }}
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-[11px] font-semibold hover:bg-stone-50 dark:border-emerald-800"
                        >
                          Review / Correct
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h3 className="font-display text-base font-bold">
              Price & Attendance Correction Audit History
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div>
                <p className="font-semibold text-stone-700 dark:text-stone-300 mb-2">
                  Attendance Corrections
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {data.attendanceAuditLogs.map((a: any) => (
                    <div key={a.id} className="rounded border border-stone-200 p-2.5 dark:border-emerald-900">
                      <p className="font-semibold">
                        Class #{a.class_session_id}: {a.previous_status} → {a.new_status}
                      </p>
                      <p className="text-stone-500">
                        {a.reason} · By {a.actor_name} ({a.changed_by_role})
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="font-semibold text-stone-700 dark:text-stone-300 mb-2">
                  Rate Change Log
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {data.rateChangeHistory.map((r: any) => (
                    <div key={r.id} className="block rounded border border-stone-200 p-2.5 dark:border-emerald-900">
                      <p className="font-semibold">
                        {r.teacher_name} / {r.student_name || 'Default'}:{' '}
                        {r.previous_rate !== null && r.previous_rate !== undefined
                          ? formatCurrency(r.previous_rate, r.previous_currency || r.currency)
                          : '—'}{' '}
                        → {formatCurrency(r.new_rate, r.currency)}
                      </p>
                      <p className="text-stone-500">
                        {r.reason} · By {r.changed_by_name}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BOOKINGS & USERS */}
      {tab === 'bookings' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold">Visitor Trial Bookings</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Booking ID</th>
                    <th className="py-2 pr-4">Student & Contact</th>
                    <th className="py-2 pr-4">Subject & Schedule</th>
                    <th className="py-2 pr-4">Status / Teacher</th>
                    <th className="py-2 text-right">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.bookings.map((b: any) => (
                    <tr key={b.id}>
                      <td className="py-3 pr-4 font-mono-tabular font-semibold">
                        {b.booking_code}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold">{b.student_name}</p>
                        <p className="text-[11px] text-stone-500">
                          {b.email} · {b.whatsapp}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <p>{b.subject_name} ({b.duration_minutes}m)</p>
                        <p className="text-[11px] text-stone-500">
                          {b.preferred_days} @ {b.preferred_time} ({b.timezone})
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold">{b.status}</p>
                        <p className="text-[11px] text-stone-500">
                          {b.assigned_teacher_name || b.preferred_teacher_name || 'Unassigned'}
                        </p>
                      </td>
                      <td className="py-3 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/bookings/${b.id}/decision`, {
                              method: 'POST',
                              body: JSON.stringify({
                                status: 'Approved',
                                assignedTeacherId:
                                  b.preferred_teacher_id || teacherUsers[0]?.teacher_id,
                              }),
                            });
                            setBanner(`Booking ${b.booking_code} approved.`);
                            await loadDashboard();
                          }}
                          className="rounded bg-emerald-800 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/bookings/${b.id}/decision`, {
                              method: 'POST',
                              body: JSON.stringify({ status: 'Rejected' }),
                            });
                            setBanner(`Booking ${b.booking_code} rejected.`);
                            await loadDashboard();
                          }}
                          className="rounded border border-stone-300 px-2.5 py-1.5 text-[11px] font-semibold"
                        >
                          Reject
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-8 rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-emerald-950 dark:bg-[#101C18]">
              <h2 className="font-display text-lg font-bold">Users & Teacher Approvals</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                    <tr>
                      <th className="py-2 pr-4">Name & Email</th>
                      <th className="py-2 pr-4">Role</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                    {data.users.map((u: any) => {
                      let specs: string[] = [];
                      let langs: string[] = [];
                      try {
                        if (u.teaching_specializations_json) {
                          const parsed = JSON.parse(u.teaching_specializations_json);
                          if (Array.isArray(parsed)) specs = parsed;
                        }
                      } catch {
                        // ignore parse error
                      }
                      try {
                        if (u.languages_json) {
                          const parsed = JSON.parse(u.languages_json);
                          if (Array.isArray(parsed)) langs = parsed;
                        }
                      } catch {
                        // ignore parse error
                      }
                      return (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold">{u.full_name}</p>
                          <p className="text-[11px] text-stone-500">{u.email}</p>
                          {u.teacher_id && (
                            <div className="mt-1 space-y-0.5 text-[11px] text-stone-600 dark:text-stone-400">
                              <p>
                                {u.country || '—'} · {u.default_hourly_rate ?? 0} {u.teacher_currency || 'USD'}/hr · Exp: {u.experience_years ?? 0}y total / {u.online_experience_years ?? 0}y online
                              </p>
                              {specs.length > 0 && (
                                <p className="text-emerald-800 dark:text-emerald-300">
                                  Subjects: {specs.join(', ')}
                                </p>
                              )}
                              {u.qualifications && (
                                <p className="truncate max-w-md" title={u.qualifications}>
                                  Qualifications: {u.qualifications}
                                </p>
                              )}
                              {langs.length > 0 && <p>Languages: {langs.join(', ')}</p>}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 uppercase">
                          <span>{u.role}</span>
                          {u.role === 'admin' && Boolean(u.can_teach_as_admin) && (
                            <span className="ml-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              + Teacher
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold">
                          <span>{u.account_status}</span>
                          {u.teacher_id && u.profile_review_status && (
                            <p className="text-[10px] font-normal text-stone-500">
                              Review: {u.profile_review_status}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {u.id !== user.id && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setErrorMsg(null);
                                    try {
                                      await apiRequest(`/api/admin/users/${u.id}/status`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ accountStatus: 'active' }),
                                      });
                                      setBanner(`${u.full_name} marked active.`);
                                      await loadDashboard();
                                    } catch (err) {
                                      setErrorMsg((err as Error).message);
                                    }
                                  }}
                                  className="rounded bg-emerald-800 px-2 py-1 text-[11px] text-white"
                                >
                                  Activate
                                </button>
                                {u.role !== 'admin' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setErrorMsg(null);
                                      try {
                                        await apiRequest(`/api/admin/users/${u.id}/status`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({ accountStatus: 'suspended' }),
                                        });
                                        setBanner(`${u.full_name} suspended.`);
                                        await loadDashboard();
                                      } catch (err) {
                                        setErrorMsg((err as Error).message);
                                      }
                                    }}
                                    className="rounded border border-red-300 px-2 py-1 text-[11px] text-red-700"
                                  >
                                    Suspend
                                  </button>
                                )}
                                {u.role !== 'admin' ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setErrorMsg(null);
                                      try {
                                        await apiRequest(`/api/admin/users/${u.id}/role`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({
                                            role: 'admin',
                                            canTeachAsAdmin: true,
                                            activateAccount: true,
                                          }),
                                        });
                                        setBanner(`${u.email} promoted to Admin + Teacher.`);
                                        await loadDashboard();
                                      } catch (err) {
                                        setErrorMsg((err as Error).message);
                                      }
                                    }}
                                    className="rounded border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                                  >
                                    Make Admin+Teacher
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setErrorMsg(null);
                                      try {
                                        await apiRequest(`/api/admin/users/${u.id}/role`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({
                                            role: 'admin',
                                            canTeachAsAdmin: !Boolean(u.can_teach_as_admin),
                                          }),
                                        });
                                        setBanner(
                                          `Updated Teacher Mode permission for ${u.email}.`
                                        );
                                        await loadDashboard();
                                      } catch (err) {
                                        setErrorMsg((err as Error).message);
                                      }
                                    }}
                                    className="rounded border border-stone-300 px-2 py-1 text-[11px] font-semibold"
                                  >
                                    {Boolean(u.can_teach_as_admin)
                                      ? 'Disable Teacher Mode'
                                      : 'Enable Teacher Mode'}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/api/admin/enrollments', {
                  method: 'POST',
                  body: JSON.stringify({
                    studentId: enrStudentId,
                    teacherId: enrTeacherId,
                    subjectId: enrSubjectId,
                  }),
                });
                setBanner('Student assigned to teacher.');
                await loadDashboard();
              }}
              className="lg:col-span-4 rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <h2 className="font-display text-base font-bold">
                Assign Student to Teacher
              </h2>
              <select
                value={enrStudentId}
                onChange={(e) => setEnrStudentId(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {studentUsers.map((s: any) => (
                  <option key={s.student_id} value={s.student_id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
              <select
                value={enrTeacherId}
                onChange={(e) => setEnrTeacherId(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {teacherUsers.map((t: any) => (
                  <option key={t.teacher_id} value={t.teacher_id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
              <select
                value={enrSubjectId}
                onChange={(e) => setEnrSubjectId(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {data.subjects.map((sub: any) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Create Enrollment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 4: SAFEPAY, TEACHER WITHDRAWALS & POST-PAYMENT ADJUSTMENTS */}
      {tab === 'finance' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold">
              Teacher Withdrawal Requests (Item-Reserved Payout Workflow)
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              Each request atomically reserves exact earning items in Pending. Marking Paid settles ONLY those reserved items; rejecting releases them back to available.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Teacher</th>
                    <th className="py-2 pr-4">Amount & Items</th>
                    <th className="py-2 pr-4">Payout Account</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.withdrawalRequests.map((w: any) => (
                    <tr key={w.id}>
                      <td className="py-3 pr-4 font-semibold">{w.teacher_name}</td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        <p className="font-bold">{formatCurrency(w.amount, w.currency)}</p>
                        <p className="text-[11px] text-stone-500">
                          {w.linked_earning_count ?? 0} reserved earning(s)
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        {w.payout_method} · {w.payout_details}
                      </td>
                      <td className="py-3 pr-4 font-semibold">
                        {w.status}
                        {w.external_reference && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                            Ref: {w.external_reference}
                          </p>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        {w.status !== 'Paid' && w.status !== 'Rejected' && (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                setErrorMsg(null);
                                try {
                                  await apiRequest(`/api/admin/withdrawals/${w.id}/action`, {
                                    method: 'POST',
                                    body: JSON.stringify({ action: 'Approved' }),
                                  });
                                  await loadDashboard();
                                } catch (err) {
                                  setErrorMsg((err as Error).message);
                                }
                              }}
                              className="rounded border border-stone-300 px-2 py-1 text-[11px] font-semibold"
                            >
                              Approve
                            </button>
                            <input
                              value={payoutRefInputs[w.id] ?? `BANK-TX-${w.id}`}
                              onChange={(e) =>
                                setPayoutRefInputs((prev) => ({
                                  ...prev,
                                  [w.id]: e.target.value,
                                }))
                              }
                              aria-label={`Payout reference for withdrawal ${w.id}`}
                              placeholder="External Bank Ref"
                              className="w-32 rounded border border-stone-300 px-2 py-1 text-[11px] dark:border-emerald-900 dark:bg-[#0B1210]"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                setErrorMsg(null);
                                const ref = (payoutRefInputs[w.id] ?? `BANK-TX-${w.id}`).trim();
                                try {
                                  await apiRequest(`/api/admin/withdrawals/${w.id}/action`, {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      action: 'Paid',
                                      externalReference: ref,
                                    }),
                                  });
                                  setBanner('Withdrawal marked Paid and reserved earnings settled.');
                                  await loadDashboard();
                                } catch (err) {
                                  setErrorMsg((err as Error).message);
                                }
                              }}
                              className="rounded bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Mark Paid
                            </button>
                            <input
                              value={rejectNoteInputs[w.id] ?? ''}
                              onChange={(e) =>
                                setRejectNoteInputs((prev) => ({
                                  ...prev,
                                  [w.id]: e.target.value,
                                }))
                              }
                              aria-label={`Rejection reason for withdrawal ${w.id}`}
                              placeholder="Reject reason"
                              className="w-28 rounded border border-stone-300 px-2 py-1 text-[11px] dark:border-emerald-900 dark:bg-[#0B1210]"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                setErrorMsg(null);
                                try {
                                  await apiRequest(`/api/admin/withdrawals/${w.id}/action`, {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      action: 'Rejected',
                                      adminNote:
                                        rejectNoteInputs[w.id] ||
                                        'Rejected by admin; earnings released',
                                    }),
                                  });
                                  setBanner('Withdrawal rejected and reserved earnings released to available.');
                                  await loadDashboard();
                                } catch (err) {
                                  setErrorMsg((err as Error).message);
                                }
                              }}
                              className="rounded border border-red-300 px-2 py-1 text-[11px] font-semibold text-red-700"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold">
              Safepay Student Transactions & Item Reconciliation
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                  <tr>
                    <th className="py-2 pr-4">Receipt #</th>
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 pr-4">Amount & Linked Fees</th>
                    <th className="py-2 pr-4">Environment</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                  {data.payments.map((p: any) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 font-mono-tabular font-semibold">
                        {p.receipt_number}
                      </td>
                      <td className="py-2.5 pr-4">{p.student_name}</td>
                      <td className="py-2.5 pr-4 font-mono-tabular">
                        <p>{formatCurrency(p.amount, p.currency)}</p>
                        <p className="text-[11px] text-stone-500">
                          {p.linked_fee_count ?? 0} linked fee(s) · Sum{' '}
                          {formatCurrency(p.linked_fee_sum ?? p.amount, p.currency)}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4 uppercase">{p.environment}</td>
                      <td className="py-2.5 font-semibold">{p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Post-Payment Financial Adjustments (Waiver / Credit / Refund / Reversal) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                try {
                  await apiRequest('/api/admin/financial-adjustments', {
                    method: 'POST',
                    body: JSON.stringify({
                      adjustmentType: adjType,
                      feeEntryId: adjFeeId || undefined,
                      earningId: adjEarningId || undefined,
                      paymentId: adjPaymentId || undefined,
                      studentId: adjStudentId || undefined,
                      amount: adjAmount,
                      currency: adjCurrency,
                      reason: adjReason,
                      alsoReverseEarning: adjAlsoReverseEarning,
                      overrideWithdrawn: adjOverrideWithdrawn,
                    }),
                  });
                  setAdjReason('');
                  setBanner(`Financial adjustment (${adjType}) recorded with audit log.`);
                  await loadDashboard();
                } catch (err) {
                  setErrorMsg((err as Error).message);
                }
              }}
              className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <h2 className="font-display text-base font-bold">
                Post-Payment Financial Adjustment
              </h2>
              <p className="text-xs text-stone-500">
                Record fee waivers, billing credits, manual refund requests, or audited earning reversals without erasing historical payment records.
              </p>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as any)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <option value="fee_waiver">Fee Waiver (Unpaid Student Fee)</option>
                <option value="payment_credit">Student Payment Credit</option>
                <option value="refund_request">Safepay Manual Refund Request</option>
                <option value="earning_reversal">Teacher Earning Reversal</option>
              </select>

              {adjType === 'fee_waiver' && (
                <>
                  <select
                    value={adjFeeId}
                    onChange={(e) => setAdjFeeId(Number(e.target.value))}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  >
                    {(data.feeEntries || [])
                      .filter((f: any) => f.status === 'unpaid' && !f.pending_payment_id)
                      .map((f: any) => (
                        <option key={f.id} value={f.id}>
                          Fee #{f.id}: {f.student_name} — {formatCurrency(f.amount, f.currency)} (Class #{f.class_session_id})
                        </option>
                      ))}
                  </select>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={adjAlsoReverseEarning}
                      onChange={(e) => setAdjAlsoReverseEarning(e.target.checked)}
                    />
                    Also reverse paired available teacher earning
                  </label>
                </>
              )}

              {adjType === 'payment_credit' && (
                <div className="space-y-2">
                  <select
                    value={adjStudentId}
                    onChange={(e) => setAdjStudentId(Number(e.target.value))}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  >
                    {studentUsers.map((s: any) => (
                      <option key={s.student_id} value={s.student_id}>
                        {s.full_name}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(Number(e.target.value))}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    />
                    <select
                      value={adjCurrency}
                      onChange={(e) => setAdjCurrency(e.target.value as CurrencyCode)}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    >
                      <option value="USD">USD</option>
                      <option value="PKR">PKR</option>
                    </select>
                  </div>
                </div>
              )}

              {adjType === 'refund_request' && (
                <div className="space-y-2">
                  <select
                    value={adjPaymentId}
                    onChange={(e) => setAdjPaymentId(Number(e.target.value))}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  >
                    {(data.payments || [])
                      .filter((p: any) => p.status === 'paid')
                      .map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.receipt_number}: {p.student_name} — {formatCurrency(p.amount, p.currency)}
                        </option>
                      ))}
                  </select>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(Number(e.target.value))}
                    placeholder="Refund amount"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  />
                </div>
              )}

              {adjType === 'earning_reversal' && (
                <>
                  <select
                    value={adjEarningId}
                    onChange={(e) => setAdjEarningId(Number(e.target.value))}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  >
                    {(data.earningEntries || [])
                      .filter((er: any) => er.status !== 'reversed')
                      .map((er: any) => (
                        <option key={er.id} value={er.id}>
                          Earning #{er.id}: {er.teacher_name} — {formatCurrency(er.amount, er.currency)} ({er.status})
                        </option>
                      ))}
                  </select>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={adjOverrideWithdrawn}
                      onChange={(e) => setAdjOverrideWithdrawn(e.target.checked)}
                    />
                    Override safety lock if already withdrawn
                  </label>
                </>
              )}

              <textarea
                required
                rows={2}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Mandatory audit reason (min 4 chars; 10+ for withdrawn override)..."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Record Financial Adjustment
              </button>
            </form>

            <div className="min-w-0 lg:col-span-7 rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-emerald-950 dark:bg-[#101C18]">
              <h2 className="font-display text-base font-bold">
                Financial Adjustments & Refunds Ledger
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                  <thead className="border-b border-stone-200 text-stone-500 dark:border-emerald-950">
                    <tr>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Party & Amount</th>
                      <th className="py-2 pr-3">Reason</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-emerald-950">
                    {(data.financialAdjustments || []).map((fa: any) => (
                      <tr key={fa.id}>
                        <td className="py-2.5 pr-3 font-semibold">{fa.adjustment_type}</td>
                        <td className="py-2.5 pr-3">
                          <p>{fa.student_name || fa.teacher_name || '—'}</p>
                          <p className="font-mono-tabular font-semibold">
                            {formatCurrency(fa.amount, fa.currency)}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 text-stone-500">{fa.reason}</td>
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold">{fa.external_status}</span>
                          {fa.external_reference && (
                            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                              Ref: {fa.external_reference}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          {fa.external_status === 'pending_manual' && (
                            <div className="flex flex-wrap justify-end gap-1">
                              <input
                                value={refundRefInputs[fa.id] ?? `SFPY-REFUND-${fa.id}`}
                                onChange={(e) =>
                                  setRefundRefInputs((prev) => ({
                                    ...prev,
                                    [fa.id]: e.target.value,
                                  }))
                                }
                                placeholder="Refund Ref"
                                className="w-28 rounded border border-stone-300 px-2 py-1 text-[11px] dark:border-emerald-900 dark:bg-[#0B1210]"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  setErrorMsg(null);
                                  try {
                                    await apiRequest(
                                      `/api/admin/financial-adjustments/${fa.id}/refund-status`,
                                      {
                                        method: 'PATCH',
                                        body: JSON.stringify({
                                          externalStatus: 'completed',
                                          externalReference:
                                            refundRefInputs[fa.id] || `SFPY-REFUND-${fa.id}`,
                                        }),
                                      }
                                    );
                                    setBanner('Refund marked completed with external reference.');
                                    await loadDashboard();
                                  } catch (err) {
                                    setErrorMsg((err as Error).message);
                                  }
                                }}
                                className="rounded bg-emerald-800 px-2 py-1 text-[11px] text-white font-semibold"
                              >
                                Complete Refund
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: BOOKS, EXAMS, CMS & SETTINGS */}
      {tab === 'content' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Upload PDF Book */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErrorMsg(null);
              try {
                await apiRequest('/api/admin/books', {
                  method: 'POST',
                  body: JSON.stringify({
                    subjectId: bookSubjectId,
                    title: bookTitle,
                    description: bookDesc,
                    fileBase64: bookBase64,
                    fileName: bookFileName,
                  }),
                });
                setBookTitle('');
                setBookDesc('');
                setBookBase64('');
                setBanner('Book PDF uploaded and published to Reading Classroom.');
                await loadDashboard();
              } catch (err) {
                setErrorMsg((err as Error).message);
              }
            }}
            className="rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-base font-bold">
              Upload Subject Book / PDF (Reading Classroom)
            </h2>
            <select
              value={bookSubjectId}
              onChange={(e) => setBookSubjectId(Number(e.target.value))}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            >
              {data.subjects.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              required
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              placeholder="Book title"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <input
              value={bookDesc}
              onChange={(e) => setBookDesc(e.target.value)}
              placeholder="Short description"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <input
              type="file"
              accept="application/pdf"
              required
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setBookFileName(file.name);
                const reader = new FileReader();
                reader.onload = () => setBookBase64(String(reader.result || ''));
                reader.readAsDataURL(file);
              }}
              className="text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload PDF Book
            </button>
          </form>

          {/* Financial & Safepay Policy Settings + Announcements */}
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/api/admin/settings', {
                  method: 'PATCH',
                  body: JSON.stringify({
                    pkrPerUsdRate: pkrRateInput,
                    minPaymentUsd: minUsdInput,
                    safepayEnvironment: safepayEnvInput,
                  }),
                });
                setBanner('Academy financial & Safepay settings saved.');
                await loadDashboard();
              }}
              className="rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <h2 className="font-display text-base font-bold">
                Platform Financial & Safepay Configuration
              </h2>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-stone-500">PKR per 1 USD</label>
                  <input
                    type="number"
                    value={pkrRateInput}
                    onChange={(e) => setPkrRateInput(Number(e.target.value))}
                    className="mt-1 w-full rounded border border-stone-300 px-2.5 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500">Min USD Payment</label>
                  <input
                    type="number"
                    value={minUsdInput}
                    onChange={(e) => setMinUsdInput(Number(e.target.value))}
                    className="mt-1 w-full rounded border border-stone-300 px-2.5 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500">Safepay Mode</label>
                  <select
                    value={safepayEnvInput}
                    onChange={(e) =>
                      setSafepayEnvInput(e.target.value as 'sandbox' | 'live')
                    }
                    className="mt-1 w-full rounded border border-stone-300 px-2.5 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  >
                    <option value="sandbox">Sandbox</option>
                    <option value="live">Live</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Update Settings
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiRequest<{ sentCount: number }>(
                  '/api/admin/announcements',
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      title: announcementTitle,
                      body: announcementBody,
                      targetRole: 'all',
                    }),
                  }
                );
                setAnnouncementTitle('');
                setAnnouncementBody('');
                setBanner(`Announcement broadcast to ${res.sentCount} users.`);
              }}
              className="rounded-xl border border-stone-200 bg-white p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <h2 className="font-display text-base font-bold">Send Global Announcement</h2>
              <input
                required
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                placeholder="Announcement title"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <input
                required
                value={announcementBody}
                onChange={(e) => setAnnouncementBody(e.target.value)}
                placeholder="Announcement message..."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Send Announcement
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 6: EMAIL & AUDIT LOGS */}
      {tab === 'logs' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-base font-bold">Outbound Email Logs</h2>
            <div className="mt-3 space-y-2 max-h-96 overflow-y-auto text-xs">
              {data.emailLogs.map((e: any) => (
                <div key={e.id} className="rounded border border-stone-200 p-2.5 dark:border-emerald-900">
                  <p className="font-semibold">
                    {e.subject} → {e.recipient_email}
                  </p>
                  <p className="text-stone-500 mt-0.5">{e.body_preview}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-base font-bold">System Audit Logs</h2>
            <div className="mt-3 space-y-2 max-h-96 overflow-y-auto text-xs">
              {data.auditLogs.map((a: any) => (
                <div key={a.id} className="rounded border border-stone-200 p-2.5 dark:border-emerald-900">
                  <p className="font-semibold">
                    {a.action} ({a.entity_type} #{a.entity_id})
                  </p>
                  <p className="text-stone-500">
                    Actor: {a.actor_name || a.actor_role} · {new Date(a.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ADMIN ATTENDANCE RESOLUTION MODAL */}
      {resolveSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErrorMsg(null);
              try {
                const res = await apiRequest<{ outcome: { classStatus: string } }>(
                  `/api/admin/attendance/${resolveSession.id}/resolve`,
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      teacherPresent: resTeacherPresent,
                      studentPresent: resStudentPresent,
                      studentCancelledInAdvance: resCancelAdv,
                      actualBillableMinutes: resMinutes,
                      adminReason: resReason,
                    }),
                  }
                );
                setResolveSession(null);
                setBanner(
                  `Class #${resolveSession.id} resolved as ${res.outcome.classStatus}.`
                );
                await loadDashboard();
              } catch (err) {
                setErrorMsg((err as Error).message);
              }
            }}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 space-y-4 dark:border-emerald-900 dark:bg-[#101C18]"
          >
            <h2 className="font-display text-lg font-bold">
              Admin Attendance Resolution (#{resolveSession.id})
            </h2>
            <p className="text-xs text-stone-500">
              Current status: <strong>{resolveSession.status}</strong>. All corrections recalculate financial entries idempotently and append an immutable audit log.
            </p>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={resTeacherPresent}
                onChange={(e) => setResTeacherPresent(e.target.checked)}
              />
              Teacher Was Present & Verified
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={resStudentPresent}
                onChange={(e) => setResStudentPresent(e.target.checked)}
              />
              Student Was Present
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={resCancelAdv}
                onChange={(e) => setResCancelAdv(e.target.checked)}
              />
              Student Informed Before Scheduled Start (Case B)
            </label>
            <div>
              <label className="block text-xs font-semibold">Billable Minutes</label>
              <input
                type="number"
                min={0}
                max={180}
                value={resMinutes}
                onChange={(e) => setResMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">
                Mandatory Administrative Reason *
              </label>
              <textarea
                required
                rows={2}
                value={resReason}
                onChange={(e) => setResReason(e.target.value)}
                placeholder="Verified video call / student email confirmation..."
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolveSession(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
              >
                Save Correction
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
