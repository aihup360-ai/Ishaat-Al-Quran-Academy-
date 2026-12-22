import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  Globe,
  Lock,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../api';
import {
  ALL_TIMEZONE_OPTIONS,
  getCurrencyInfo,
  resolveCountryDefaults,
  SCHEDULE_DAYS,
  SCHEDULE_DURATIONS,
  searchCountries,
  SUPPORTED_CURRENCIES,
  validateEmailAddress,
  validateWhatsAppNumber,
  type CountryMetadata,
} from '../shared/countryData';
import type {
  AuthUser,
  PaymentPreference,
  PreferredSchedule,
  PreferredScheduleSlot,
} from '../shared/types';

interface StudentAccountSettingsProps {
  user: AuthUser;
  dashboardPaymentPreference?: PaymentPreference;
  dashboardPreferredSchedule?: PreferredSchedule | null;
  onRefreshUser: () => Promise<void>;
  onRefreshDashboard: () => Promise<void>;
  onBanner: (msg: string) => void;
  onError: (msg: string) => void;
}

export const StudentAccountSettings: React.FC<StudentAccountSettingsProps> = ({
  user,
  dashboardPaymentPreference,
  dashboardPreferredSchedule,
  onRefreshUser,
  onRefreshDashboard,
  onBanner,
  onError,
}) => {
  const initialCountry = useMemo(
    () => resolveCountryDefaults(user.countryCode || user.country),
    [user.countryCode, user.country]
  );

  // Profile & Contact state
  const [firstName, setFirstName] = useState(
    user.firstName || user.fullName.split(' ')[0] || ''
  );
  const [lastName, setLastName] = useState(
    user.lastName ?? user.fullName.split(' ').slice(1).join(' ')
  );
  const [selectedCountry, setSelectedCountry] = useState<CountryMetadata>(initialCountry);
  const [countrySearch, setCountrySearch] = useState('');
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const countryDropdownRef = useRef<HTMLDivElement>(null);

  const [timezone, setTimezone] = useState(user.timezone || initialCountry.defaultTimezone);
  const [preferredCurrency, setPreferredCurrency] = useState(
    user.preferredCurrency || initialCountry.localCurrencyCode
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    user.preferredLanguage || 'English'
  );
  const [whatsappCallingCode, setWhatsappCallingCode] = useState(
    user.whatsappCallingCode || initialCountry.callingCode
  );
  const [whatsappNumber, setWhatsappNumber] = useState(
    user.whatsappNumber || user.whatsapp.replace(/^\+\d+\s*/, '') || ''
  );
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState<boolean>(
    user.emailNotificationsEnabled ?? true
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Preferred Schedule state
  const effectiveSchedule = dashboardPreferredSchedule ?? user.preferredSchedule ?? null;
  const [scheduleSkipped, setScheduleSkipped] = useState<boolean>(
    effectiveSchedule?.skipped ?? false
  );
  const [scheduleSlots, setScheduleSlots] = useState<PreferredScheduleSlot[]>(
    effectiveSchedule?.slots ?? []
  );
  const [scheduleDuration, setScheduleDuration] = useState<number>(
    effectiveSchedule?.durationMinutes ?? 60
  );
  const [scheduleNotes, setScheduleNotes] = useState<string>(
    effectiveSchedule?.notes ?? ''
  );
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Monthly Payment Preference state
  const [paymentPreference, setPaymentPreference] = useState<PaymentPreference>(
    dashboardPaymentPreference ?? user.paymentPreference ?? 'whatsapp_manual'
  );
  const [savingPaymentPref, setSavingPaymentPref] = useState(false);

  // Verified Primary Email Change state
  const [newEmail, setNewEmail] = useState('');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [emailVerificationCode, setEmailVerificationCode] = useState('');
  const [sandboxCodePreview, setSandboxCodePreview] = useState<string | null>(null);
  const [emailStepBusy, setEmailStepBusy] = useState(false);

  // Booking ID & Password state
  const [linkCode, setLinkCode] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    setFirstName(user.firstName || user.fullName.split(' ')[0] || '');
    setLastName(user.lastName ?? user.fullName.split(' ').slice(1).join(' '));
    const resolved = resolveCountryDefaults(user.countryCode || user.country);
    setSelectedCountry(resolved);
    setTimezone(user.timezone || resolved.defaultTimezone);
    setPreferredCurrency(user.preferredCurrency || resolved.localCurrencyCode);
    setPreferredLanguage(user.preferredLanguage || 'English');
    setWhatsappCallingCode(user.whatsappCallingCode || resolved.callingCode);
    setWhatsappNumber(
      user.whatsappNumber || user.whatsapp.replace(/^\+\d+\s*/, '') || ''
    );
    setEmailNotificationsEnabled(user.emailNotificationsEnabled ?? true);
  }, [user]);

  useEffect(() => {
    const pref = dashboardPaymentPreference ?? user.paymentPreference;
    if (pref) setPaymentPreference(pref);
  }, [dashboardPaymentPreference, user.paymentPreference]);

  useEffect(() => {
    const sched = dashboardPreferredSchedule ?? user.preferredSchedule;
    if (sched) {
      setScheduleSkipped(Boolean(sched.skipped));
      setScheduleSlots(Array.isArray(sched.slots) ? sched.slots : []);
      setScheduleDuration(Number(sched.durationMinutes || 60));
      setScheduleNotes(String(sched.notes || ''));
    }
  }, [dashboardPreferredSchedule, user.preferredSchedule]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        countryDropdownRef.current &&
        !countryDropdownRef.current.contains(e.target as Node)
      ) {
        setCountryMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredCountries = useMemo(
    () => searchCountries(countrySearch),
    [countrySearch]
  );

  const timezoneChoices = useMemo(() => {
    const countryIds = new Set(selectedCountry.timezones.map((t) => t.id));
    const existingInChoices =
      countryIds.has(timezone) ||
      ALL_TIMEZONE_OPTIONS.some((t) => t.id === timezone);
    const list = [
      ...selectedCountry.timezones,
      ...ALL_TIMEZONE_OPTIONS.filter((t) => !countryIds.has(t.id)),
    ];
    if (timezone && !existingInChoices) {
      list.unshift({ id: timezone, label: timezone });
    }
    return list;
  }, [selectedCountry, timezone]);

  function handleSelectCountry(country: CountryMetadata) {
    setSelectedCountry(country);
    setCountryMenuOpen(false);
    setCountrySearch('');
    setTimezone(country.defaultTimezone);
    setPreferredCurrency(country.localCurrencyCode);
    setWhatsappCallingCode(country.callingCode);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    if (!firstName.trim() || !lastName.trim()) {
      onError('First name and last name are required.');
      return;
    }
    const waCheck = validateWhatsAppNumber(whatsappCallingCode, whatsappNumber);
    if (!waCheck.valid) {
      onError(waCheck.error || 'Please enter a valid WhatsApp number.');
      return;
    }
    setSavingProfile(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          fullName: `${firstName.trim()} ${lastName.trim()}`.trim(),
          country: selectedCountry.name,
          countryCode: selectedCountry.code,
          timezone,
          preferredLanguage,
          preferredCurrency,
          whatsappCallingCode: waCheck.normalizedCallingCode,
          whatsappNumber: waCheck.normalizedLocal,
          whatsapp: waCheck.normalized,
          emailNotificationsEnabled,
        }),
      });
      await onRefreshUser();
      await onRefreshDashboard();
      onBanner('Account location, contact, and currency preferences updated.');
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    setSavingSchedule(true);
    try {
      const payload: PreferredSchedule = {
        skipped: scheduleSkipped || (scheduleSlots.length === 0 && !scheduleNotes.trim()),
        timezone,
        durationMinutes: scheduleDuration,
        slots: scheduleSkipped ? [] : scheduleSlots,
        notes: scheduleSkipped ? '' : scheduleNotes.trim(),
      };
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferredSchedule: payload }),
      });
      await onRefreshUser();
      await onRefreshDashboard();
      onBanner('Preferred class schedule saved.');
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleSavePaymentPreference(nextPref: PaymentPreference) {
    setPaymentPreference(nextPref);
    setSavingPaymentPref(true);
    onError('');
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ paymentPreference: nextPref }),
      });
      await onRefreshUser();
      await onRefreshDashboard();
      onBanner(
        `Monthly payment preference set to ${
          nextPref === 'online_safepay'
            ? 'Online Platform Payment (Safepay)'
            : 'WhatsApp / Manual Payment'
        }. Historical invoices and balances remain unchanged.`
      );
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingPaymentPref(false);
    }
  }

  async function handleRequestEmailChange(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    if (!validateEmailAddress(newEmail)) {
      onError('Please enter a valid new email address.');
      return;
    }
    if (!emailChangePassword) {
      onError('Please enter your current password to confirm this email change.');
      return;
    }
    setEmailStepBusy(true);
    try {
      const res = await apiRequest<{
        pendingEmail: string;
        verificationCodePreview?: string;
      }>('/api/auth/request-email-change', {
        method: 'POST',
        body: JSON.stringify({
          newEmail: newEmail.trim().toLowerCase(),
          currentPassword: emailChangePassword,
        }),
      });
      setSandboxCodePreview(res.verificationCodePreview ?? null);
      setEmailChangePassword('');
      await onRefreshUser();
      onBanner(
        `Verification code generated for ${res.pendingEmail}. Confirm with the 6-digit code to update your primary email.`
      );
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setEmailStepBusy(false);
    }
  }

  async function handleConfirmEmailChange(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    if (!emailVerificationCode.trim()) {
      onError('Enter the verification code sent to your new email.');
      return;
    }
    setEmailStepBusy(true);
    try {
      const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
        '/api/auth/confirm-email-change',
        {
          method: 'POST',
          body: JSON.stringify({ verificationCode: emailVerificationCode.trim() }),
        }
      );
      if (res.sessionToken) {
        setSessionToken(res.sessionToken);
      }
      setNewEmail('');
      setEmailVerificationCode('');
      setSandboxCodePreview(null);
      await onRefreshUser();
      onBanner(`Primary email verified and updated to ${res.user.email}.`);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setEmailStepBusy(false);
    }
  }

  const activeCurrency = getCurrencyInfo(preferredCurrency);
  const selectedDaysSet = new Set(scheduleSlots.map((s) => s.day));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT COLUMN: Profile, Country/Timezone/Currency & Preferred Class Schedule */}
      <div className="lg:col-span-7 space-y-6">
        <form
          onSubmit={handleSaveProfile}
          className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4 dark:border-emerald-950 dark:bg-[#101C18]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-emerald-950">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-50">
                Account Information, Location & Currency
              </h2>
            </div>
            <span className="text-[11px] font-medium text-stone-500">
              {activeCurrency.code} ({activeCurrency.symbol})
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-first-name"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                First Name
              </label>
              <input
                id="settings-first-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div>
              <label
                htmlFor="settings-last-name"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Last Name
              </label>
              <input
                id="settings-last-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
          </div>

          {/* Searchable Country Picker */}
          <div ref={countryDropdownRef} className="relative">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Country (auto-updates Time Zone, Currency & Calling Code)
            </label>
            <button
              type="button"
              id="settings-country-trigger"
              onClick={() => setCountryMenuOpen((o) => !o)}
              className="mt-1 flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-left text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            >
              <span className="flex items-center gap-2 truncate">
                <span className="text-base leading-none">{selectedCountry.flag}</span>
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {selectedCountry.name}
                </span>
                <span className="text-stone-500">
                  ({selectedCountry.callingCode} · {selectedCountry.localCurrencyCode})
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-stone-500" />
            </button>

            {countryMenuOpen && (
              <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-stone-200 bg-white shadow-xl dark:border-emerald-900 dark:bg-[#101C18]">
                <div className="border-b border-stone-200 p-2 dark:border-emerald-950">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder="Search country..."
                      autoFocus
                      className="w-full rounded-lg border border-stone-200 bg-stone-50 py-1.5 pl-8 pr-2.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    />
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto p-1">
                  {filteredCountries.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => handleSelectCountry(c)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                        selectedCountry.code === c.code
                          ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'hover:bg-stone-100 dark:hover:bg-emerald-950/40'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span>{c.flag}</span>
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-stone-500">
                        {c.callingCode} · {c.localCurrencyCode}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-timezone"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Time Zone
              </label>
              <select
                id="settings-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {timezoneChoices.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="settings-currency"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Preferred Currency
              </label>
              <select
                id="settings-currency"
                value={preferredCurrency}
                onChange={(e) => setPreferredCurrency(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {SUPPORTED_CURRENCIES.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.code} — {cur.name} ({cur.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <label
                htmlFor="settings-calling-code"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Code
              </label>
              <input
                id="settings-calling-code"
                value={whatsappCallingCode}
                onChange={(e) => setWhatsappCallingCode(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono-tabular text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div className="sm:col-span-6">
              <label
                htmlFor="settings-whatsapp-number"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                WhatsApp Number
              </label>
              <input
                id="settings-whatsapp-number"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono-tabular text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div className="sm:col-span-3">
              <label
                htmlFor="settings-language"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Language
              </label>
              <select
                id="settings-language"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <option value="English">English</option>
                <option value="Urdu">Urdu</option>
                <option value="Arabic">Arabic</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]">
            <input
              type="checkbox"
              checked={emailNotificationsEnabled}
              onChange={(e) => setEmailNotificationsEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-800"
            />
            <span>
              Send class reminders and academy alerts to <strong>{user.email}</strong>
            </span>
          </label>

          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[42px] rounded-lg bg-emerald-800 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            {savingProfile ? 'Saving Changes...' : 'Save Account Settings'}
          </button>
        </form>

        {/* Preferred Class Schedule Editor */}
        <form
          onSubmit={handleSaveSchedule}
          className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4 dark:border-emerald-950 dark:bg-[#101C18]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-emerald-950">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-50">
                Preferred Class Schedule
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-stone-500">
              <Clock className="h-3.5 w-3.5" />
              {timezone}
            </span>
          </div>

          <p className="text-xs text-stone-600 dark:text-stone-400">
            Your weekly availability preference helps teachers coordinate upcoming sessions. Confirmed classes appear under <strong>Classes & Schedule</strong>.
          </p>

          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {SCHEDULE_DAYS.map((day) => {
              const active = selectedDaysSet.has(day) && !scheduleSkipped;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    setScheduleSkipped(false);
                    setScheduleSlots((prev) =>
                      prev.some((s) => s.day === day)
                        ? prev.filter((s) => s.day !== day)
                        : [...prev, { day, time: '18:00' }]
                    );
                  }}
                  className={`min-h-[38px] rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                    active
                      ? 'border-emerald-700 bg-emerald-800 text-white'
                      : 'border-stone-300 bg-white text-stone-700 dark:border-emerald-900 dark:bg-[#0B1210] dark:text-stone-300'
                  }`}
                >
                  {day.slice(0, 3)}
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Time Slots ({timezone})
              </span>
              <button
                type="button"
                onClick={() => {
                  setScheduleSkipped(false);
                  const nextDay =
                    SCHEDULE_DAYS.find((d) => !scheduleSlots.some((s) => s.day === d)) ||
                    'Monday';
                  setScheduleSlots((prev) => [...prev, { day: nextDay, time: '19:00' }]);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-700/40 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:text-emerald-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Slot
              </button>
            </div>

            {scheduleSlots.length === 0 || scheduleSkipped ? (
              <p className="rounded-lg border border-dashed border-stone-300 px-3 py-3 text-center text-xs text-stone-500 dark:border-emerald-900">
                No fixed preferred slots set (flexible schedule).
              </p>
            ) : (
              scheduleSlots.map((slot, idx) => (
                <div
                  key={`${slot.day}-${idx}`}
                  className="grid grid-cols-12 items-center gap-2 rounded-lg border border-stone-200 p-2 dark:border-emerald-900"
                >
                  <select
                    value={slot.day}
                    onChange={(e) =>
                      setScheduleSlots((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, day: e.target.value } : item
                        )
                      )
                    }
                    className="col-span-6 sm:col-span-5 min-h-[38px] rounded-md border border-stone-300 bg-stone-50 px-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  >
                    {SCHEDULE_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={slot.time}
                    onChange={(e) =>
                      setScheduleSlots((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, time: e.target.value } : item
                        )
                      )
                    }
                    className="col-span-4 sm:col-span-5 min-h-[38px] rounded-md border border-stone-300 bg-stone-50 px-2 font-mono-tabular text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  />
                  <button
                    type="button"
                    aria-label="Remove schedule slot"
                    onClick={() =>
                      setScheduleSlots((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-2 inline-flex min-h-[38px] items-center justify-center rounded-md text-stone-500 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Preferred Duration
              </label>
              <select
                value={scheduleDuration}
                onChange={(e) => setScheduleDuration(Number(e.target.value))}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {SCHEDULE_DURATIONS.map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Notes
              </label>
              <input
                value={scheduleNotes}
                onChange={(e) => {
                  setScheduleSkipped(false);
                  setScheduleNotes(e.target.value);
                }}
                placeholder="Preferred timing notes..."
                className="mt-1 min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setScheduleSkipped(true);
                setScheduleSlots([]);
              }}
              className="text-xs font-semibold text-stone-600 hover:underline dark:text-stone-400"
            >
              Clear / Set Flexible Schedule
            </button>
            <button
              type="submit"
              disabled={savingSchedule}
              className="min-h-[40px] rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {savingSchedule ? 'Saving...' : 'Save Schedule Preference'}
            </button>
          </div>
        </form>
      </div>

      {/* RIGHT COLUMN: Monthly Payment Preference, Verified Email Change, Booking Link & Password */}
      <div className="lg:col-span-5 space-y-6">
        {/* Monthly Fee Payment Preference */}
        <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]">
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-emerald-950">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-50">
                Monthly Payment Preference
              </h2>
            </div>
            {savingPaymentPref && (
              <span className="text-[11px] text-emerald-700">Saving...</span>
            )}
          </div>

          <p className="text-xs text-stone-600 dark:text-stone-400">
            Preference only — changing this never modifies historical fee ledgers or settled Safepay receipts.
          </p>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={savingPaymentPref}
              onClick={() => void handleSavePaymentPreference('whatsapp_manual')}
              className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all ${
                paymentPreference === 'whatsapp_manual'
                  ? 'border-emerald-700 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/50'
                  : 'border-stone-200 hover:border-stone-300 dark:border-emerald-900'
              }`}
            >
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-stone-50">
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  WhatsApp / Manual Payment
                </p>
                <p className="mt-1 text-[11px] text-stone-600 dark:text-stone-400">
                  Coordinate monthly fee settlement manually via WhatsApp or bank transfer.
                </p>
              </div>
              {paymentPreference === 'whatsapp_manual' && (
                <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              )}
            </button>

            <button
              type="button"
              disabled={savingPaymentPref}
              onClick={() => void handleSavePaymentPreference('online_safepay')}
              className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all ${
                paymentPreference === 'online_safepay'
                  ? 'border-emerald-700 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/50'
                  : 'border-stone-200 hover:border-stone-300 dark:border-emerald-900'
              }`}
            >
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-stone-50">
                  <CreditCard className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Online Platform Payment (Safepay)
                </p>
                <p className="mt-1 text-[11px] text-stone-600 dark:text-stone-400">
                  Pay monthly balances online directly through Safepay checkout when available.
                </p>
              </div>
              {paymentPreference === 'online_safepay' && (
                <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              )}
            </button>
          </div>
        </div>

        {/* Primary Email & Secure Email Change */}
        <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4 dark:border-emerald-950 dark:bg-[#101C18]">
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-emerald-950">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-50">
                Primary Email Address
              </h2>
            </div>
            {!user.emailVerified ? (
              <button
                type="button"
                onClick={async () => {
                  await apiRequest('/api/auth/verify-email', { method: 'POST' });
                  await onRefreshUser();
                  onBanner('Primary email marked verified.');
                }}
                className="text-xs font-semibold text-emerald-800 underline dark:text-emerald-300"
              >
                Verify Email
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Verified
              </span>
            )}
          </div>

          <p className="text-xs text-stone-700 dark:text-stone-300">
            Current login email: <strong className="break-all">{user.email}</strong>
          </p>

          <form onSubmit={handleRequestEmailChange} className="space-y-2.5">
            <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
              Change Primary Email (Requires Password & Verification Code)
            </p>
            <input
              id="settings-new-email"
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="New primary email (e.g. new.address@gmail.com)"
              className="min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <input
              id="settings-email-current-password"
              type="password"
              value={emailChangePassword}
              onChange={(e) => setEmailChangePassword(e.target.value)}
              placeholder="Current password to authorize change"
              className="min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <button
              type="submit"
              disabled={emailStepBusy}
              className="min-h-[38px] rounded-lg border border-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/50 disabled:opacity-50"
            >
              Send Verification Code
            </button>
          </form>

          {user.pendingEmail && (
            <form
              onSubmit={handleConfirmEmailChange}
              className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5 dark:border-amber-900 dark:bg-amber-950/30"
            >
              <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                Pending verification for: <span className="break-all">{user.pendingEmail}</span>
              </p>
              {sandboxCodePreview && (
                <p className="text-[11px] text-amber-900 dark:text-amber-300">
                  Sandbox email verification code:{' '}
                  <strong className="font-mono-tabular">{sandboxCodePreview}</strong>
                </p>
              )}
              <div className="flex gap-2">
                <input
                  id="settings-email-verification-code"
                  value={emailVerificationCode}
                  onChange={(e) => setEmailVerificationCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  className="min-h-[38px] flex-1 rounded-lg border border-stone-300 bg-white px-3 font-mono-tabular text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
                <button
                  type="submit"
                  disabled={emailStepBusy}
                  className="min-h-[38px] rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  Confirm Change
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Link Approved Booking ID */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            onError('');
            try {
              await apiRequest('/api/student/link-booking', {
                method: 'POST',
                body: JSON.stringify({ bookingCode: linkCode }),
              });
              setLinkCode('');
              onBanner('Approved Booking ID linked to your student account.');
              await onRefreshDashboard();
            } catch (err) {
              onError((err as Error).message);
            }
          }}
          className="rounded-xl border border-stone-200 bg-white p-5 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
        >
          <h2 className="font-display text-sm font-bold">
            Link Existing Approved Booking ID
          </h2>
          <div className="flex gap-2">
            <input
              required
              value={linkCode}
              onChange={(e) => setLinkCode(e.target.value)}
              placeholder="IQA-BK-2026-1042"
              className="min-h-[40px] flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
            >
              Link
            </button>
          </div>
        </form>

        {/* Change Password */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            onError('');
            try {
              await apiRequest('/api/auth/change-password', {
                method: 'POST',
                body: JSON.stringify({ currentPassword, newPassword }),
              });
              setCurrentPassword('');
              setNewPassword('');
              onBanner('Password updated.');
            } catch (err) {
              onError((err as Error).message);
            }
          }}
          className="rounded-xl border border-stone-200 bg-white p-5 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="font-display text-sm font-bold">Change Password</h2>
          </div>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
          />
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 6 chars)"
            className="min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
          />
          <button
            type="submit"
            className="min-h-[40px] rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold hover:bg-stone-50 dark:border-emerald-900 dark:hover:bg-emerald-950/60"
          >
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
};
