import React, { useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import { apiRequest } from '../api';
import { formatCurrency } from '../shared/financeAndPolicy';
import type { PublicTeacher, SubjectRecord } from '../shared/types';

interface BookingViewProps {
  subjects: SubjectRecord[];
  teachers: PublicTeacher[];
  initialTeacherId?: number | null;
  onGoRegister: () => void;
}

export const BookingPage: React.FC<BookingViewProps> = ({
  subjects,
  teachers,
  initialTeacherId = null,
  onGoRegister,
}) => {
  const [tab, setTab] = useState<'book' | 'lookup'>('book');
  const [studentName, setStudentName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [country, setCountry] = useState('United States');
  const [subjectId, setSubjectId] = useState<number>(subjects[0]?.id ?? 1);
  const [preferredTeacherId, setPreferredTeacherId] = useState<string>(
    initialTeacherId ? String(initialTeacherId) : ''
  );
  const [preferredDays, setPreferredDays] = useState('Monday, Wednesday, Friday');
  const [preferredTime, setPreferredTime] = useState('18:00');
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<{
    bookingCode: string;
    status: string;
    agreedHourlyRate: number | null;
    currency: 'USD' | 'PKR' | null;
  } | null>(null);

  // Lookup state
  const [lookupCode, setLookupCode] = useState('');
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupResult, setLookupResult] = useState<Record<string, unknown> | null>(
    null
  );
  const [lookupError, setLookupError] = useState<string | null>(null);

  const selectedTeacher = teachers.find(
    (t) => String(t.id) === preferredTeacherId
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        bookingId: number;
        bookingCode: string;
        status: string;
        agreedHourlyRate: number | null;
        currency: 'USD' | 'PKR' | null;
      }>('/api/public/bookings', {
        method: 'POST',
        body: JSON.stringify({
          studentName,
          guardianName: guardianName || null,
          email,
          whatsapp,
          country,
          subjectId,
          preferredTeacherId: preferredTeacherId ? Number(preferredTeacherId) : null,
          preferredDays,
          preferredTime,
          timezone,
          durationMinutes,
          notes,
        }),
      });
      setCreatedBooking(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = await apiRequest<{ booking: Record<string, unknown> }>(
        `/api/public/bookings/lookup?bookingCode=${encodeURIComponent(
          lookupCode
        )}&email=${encodeURIComponent(lookupEmail)}`
      );
      setLookupResult(res.booking);
    } catch (err) {
      setLookupError((err as Error).message);
    }
  }

  return (
    <section className="mx-auto w-full min-w-0 max-w-[1000px] px-3 py-6 sm:px-6 sm:py-12">
      <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 pb-5 sm:pb-6 dark:border-emerald-950">
        <div>
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            No account required to book
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
            Book Your Quran Classes
          </h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 max-w-2xl">
            Request your 3 free trial classes or regular weekly schedule. Submitting a booking does not create an account automatically—you can register later and link your approved Booking ID.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-stone-100 p-1 dark:bg-emerald-950/60 shrink-0">
          <button
            type="button"
            onClick={() => setTab('book')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'book'
                ? 'bg-white text-emerald-900 shadow-sm dark:bg-emerald-800 dark:text-white'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-300'
            }`}
          >
            New Booking
          </button>
          <button
            type="button"
            onClick={() => setTab('lookup')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'lookup'
                ? 'bg-white text-emerald-900 shadow-sm dark:bg-emerald-800 dark:text-white'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-300'
            }`}
          >
            Check Booking Status
          </button>
        </div>
      </div>

      {tab === 'lookup' ? (
        <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            Track Your Booking Status
          </h2>
          <form onSubmit={handleLookup} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                Booking ID
              </label>
              <input
                required
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="IQA-BK-2026-1042"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                Email Address
              </label>
              <input
                type="email"
                required
                value={lookupEmail}
                onChange={(e) => setLookupEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
              >
                <Search className="h-4 w-4" />
                Check Status
              </button>
            </div>
          </form>

          {lookupError && (
            <p className="mt-4 text-sm text-red-700 dark:text-red-400">{lookupError}</p>
          )}
          {lookupResult && (
            <div className="mt-6 rounded-lg border border-stone-200 bg-stone-50 p-4 dark:border-emerald-900 dark:bg-[#0B1210]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                  {String(lookupResult.booking_code)}
                </span>
                <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Status: {String(lookupResult.status)}
                </span>
              </div>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                Student: {String(lookupResult.student_name)} · Subject: {String(lookupResult.subject_name)} · Schedule: {String(lookupResult.preferred_days)} at {String(lookupResult.preferred_time)} ({String(lookupResult.timezone)})
              </p>
              {lookupResult.assigned_teacher_name ? (
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
                  Teacher: {String(lookupResult.assigned_teacher_name)}
                  {lookupResult.agreed_hourly_rate
                    ? ` · Rate: ${formatCurrency(
                        Number(lookupResult.agreed_hourly_rate),
                        (lookupResult.currency as 'USD' | 'PKR') || 'USD'
                      )}/hr`
                    : ''}
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : createdBooking ? (
        <div className="rounded-xl border border-emerald-200 bg-white p-8 dark:border-emerald-800 dark:bg-[#101C18]">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
                Booking Saved Successfully
              </h2>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                Your request has been saved to our database. Please keep your Booking ID for tracking or linking when you register as a student.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-lg border border-stone-200 bg-stone-50 p-4 dark:border-emerald-900 dark:bg-[#0B1210]">
                <div>
                  <p className="text-xs text-stone-500">Booking ID</p>
                  <p className="font-mono-tabular text-base font-bold text-emerald-900 dark:text-emerald-300">
                    {createdBooking.bookingCode}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500">Status</p>
                  <p className="text-base font-semibold text-stone-900 dark:text-stone-100">
                    {createdBooking.status}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500">Teacher Default Rate</p>
                  <p className="font-mono-tabular text-base font-semibold text-stone-900 dark:text-stone-100">
                    {createdBooking.agreedHourlyRate && createdBooking.currency
                      ? `${formatCurrency(createdBooking.agreedHourlyRate, createdBooking.currency)}/hr`
                      : 'Assigned on review'}
                  </p>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setCreatedBooking(null)}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:border-emerald-800 dark:text-stone-200"
                >
                  Submit Another Booking
                </button>
                <button
                  type="button"
                  onClick={onGoRegister}
                  className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
                >
                  Create Student Account Later
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 dark:border-emerald-950 dark:bg-[#101C18]"
        >
          {error && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Student Name *
              </label>
              <input
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g. Abdullah Tariq"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Parent / Guardian Name (optional)
              </label>
              <input
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder="For younger learners"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Email Address *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="family@example.com"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                WhatsApp Number (with country code) *
              </label>
              <input
                required
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+1 555 234 5678"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Country *
              </label>
              <input
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Subject / Course *
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Preferred Teacher (optional)
              </label>
              <select
                value={preferredTeacherId}
                onChange={(e) => setPreferredTeacherId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <option value="">Academy Assigns Best Match</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName} — {formatCurrency(t.defaultHourlyRate, t.currency)}/hr ({t.subjects.join(', ')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Class Duration *
              </label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <option value={30}>30 minutes (50% of hourly rate)</option>
                <option value={45}>45 minutes (75% of hourly rate)</option>
                <option value={60}>60 minutes (100% of hourly rate)</option>
                <option value={90}>90 minutes (150% of hourly rate)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Preferred Days *
              </label>
              <input
                required
                value={preferredDays}
                onChange={(e) => setPreferredDays(e.target.value)}
                placeholder="Mon, Tue, Wed, Thu, Fri"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Preferred Time *
                </label>
                <input
                  type="time"
                  required
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Timezone *
                </label>
                <input
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
            </div>
          </div>

          <div className="mt-5">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Additional Notes / Learning Goals
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Current reading level, age group, or schedule considerations..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>

          {selectedTeacher && (
            <div className="mt-5 rounded-lg border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700 dark:border-emerald-900 dark:bg-[#0B1210] dark:text-stone-300">
              Agreed Rate Preview for <strong>{selectedTeacher.fullName}</strong>: standard default is{' '}
              <span className="font-mono-tabular font-semibold">
                {formatCurrency(selectedTeacher.defaultHourlyRate, selectedTeacher.currency)}/hr
              </span>{' '}
              ({formatCurrency(
                (selectedTeacher.defaultHourlyRate * durationMinutes) / 60,
                selectedTeacher.currency
              )}{' '}
              per {durationMinutes}-min completed class). Individual rates are confirmed before regular billing begins after your 3 free trial classes.
            </div>
          )}

          <div className="mt-6 flex items-center justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-800 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Saving Booking...' : 'Submit Booking Request'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
