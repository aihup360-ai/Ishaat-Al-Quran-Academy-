import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  Globe,
  Mail,
  MessageCircle,
  Plus,
  Search,
  SkipForward,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../api';
import {
  ALL_TIMEZONE_OPTIONS,
  COUNTRIES,
  getCurrencyInfo,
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
  PreferredScheduleSlot,
} from '../shared/types';

interface StudentSignupWizardProps {
  onSuccess: (user: AuthUser, welcomeMessage?: string) => void;
  onSwitchToLogin: () => void;
}

const STEP_META = [
  { id: 1, label: 'Account' },
  { id: 2, label: 'Location & Contact' },
  { id: 3, label: 'Schedule' },
  { id: 4, label: 'Payment & Review' },
] as const;

export const StudentSignupWizard: React.FC<StudentSignupWizardProps> = ({
  onSuccess,
  onSwitchToLogin,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1 — Account Information
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [step1Attempted, setStep1Attempted] = useState(false);

  // Step 2 — Country, Time Zone, Currency & Contact Information
  const [selectedCountry, setSelectedCountry] = useState<CountryMetadata>(COUNTRIES[0]);
  const [countrySearch, setCountrySearch] = useState('');
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const countryDropdownRef = useRef<HTMLDivElement>(null);

  const [timezone, setTimezone] = useState(COUNTRIES[0].defaultTimezone);
  const [timezoneCustomized, setTimezoneCustomized] = useState(false);
  const [preferredCurrency, setPreferredCurrency] = useState(COUNTRIES[0].localCurrencyCode);
  const [currencyCustomized, setCurrencyCustomized] = useState(false);
  const [whatsappCallingCode, setWhatsappCallingCode] = useState(COUNTRIES[0].callingCode);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('English');

  // Optional Guardian / Trial Booking linking disclosure
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [bookingCode, setBookingCode] = useState('');
  const [step2Attempted, setStep2Attempted] = useState(false);

  // Step 3 — Class Schedule (Optional)
  const [scheduleSkipped, setScheduleSkipped] = useState(false);
  const [scheduleSlots, setScheduleSlots] = useState<PreferredScheduleSlot[]>([
    { day: 'Monday', time: '18:00' },
    { day: 'Wednesday', time: '18:00' },
  ]);
  const [scheduleDuration, setScheduleDuration] = useState<number>(60);
  const [scheduleNotes, setScheduleNotes] = useState('');

  // Step 4 — Payment Preference & Submission
  const [paymentPreference, setPaymentPreference] =
    useState<PaymentPreference>('whatsapp_manual');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        countryDropdownRef.current &&
        !countryDropdownRef.current.contains(e.target as Node)
      ) {
        setCountryMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const filteredCountries = useMemo(
    () => searchCountries(countrySearch),
    [countrySearch]
  );

  // Step 1 Validation
  const step1Errors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!firstName.trim()) errs.firstName = 'First name is required.';
    if (!lastName.trim()) errs.lastName = 'Last name is required.';
    if (!email.trim()) {
      errs.email = 'Gmail or email address is required.';
    } else if (!validateEmailAddress(email)) {
      errs.email = 'Enter a valid email address (e.g. name@gmail.com).';
    }
    if (!password) {
      errs.password = 'Password is required.';
    } else if (password.length < 6) {
      errs.password = 'Password must be at least 6 characters.';
    }
    if (!confirmPassword) {
      errs.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      errs.confirmPassword = 'Passwords do not match.';
    }
    return errs;
  }, [firstName, lastName, email, password, confirmPassword]);

  const isStep1Valid = Object.keys(step1Errors).length === 0;

  // Step 2 Validation
  const waValidation = useMemo(
    () => validateWhatsAppNumber(whatsappCallingCode, whatsappNumber),
    [whatsappCallingCode, whatsappNumber]
  );

  const step2Errors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!selectedCountry) errs.country = 'Please select your country.';
    if (!timezone.trim()) errs.timezone = 'Please select your time zone.';
    if (!preferredCurrency.trim()) errs.currency = 'Please select your preferred currency.';
    if (!waValidation.valid) {
      errs.whatsapp = waValidation.error || 'Enter a valid WhatsApp number.';
    }
    return errs;
  }, [selectedCountry, timezone, preferredCurrency, waValidation]);

  const isStep2Valid = Object.keys(step2Errors).length === 0;

  // Merge country-specific timezones at top of full list
  const timezoneChoices = useMemo(() => {
    const countryIds = new Set(selectedCountry.timezones.map((t) => t.id));
    return [
      ...selectedCountry.timezones,
      ...ALL_TIMEZONE_OPTIONS.filter((t) => !countryIds.has(t.id)),
    ];
  }, [selectedCountry]);

  const activeCurrencyInfo = useMemo(
    () => getCurrencyInfo(preferredCurrency),
    [preferredCurrency]
  );

  function handleSelectCountry(country: CountryMetadata) {
    setSelectedCountry(country);
    setCountryMenuOpen(false);
    setCountrySearch('');
    setWhatsappCallingCode(country.callingCode);
    if (!timezoneCustomized || !country.timezones.some((t) => t.id === timezone)) {
      setTimezone(country.defaultTimezone);
      setTimezoneCustomized(false);
    }
    if (!currencyCustomized) {
      setPreferredCurrency(country.localCurrencyCode);
    }
  }

  function goToStep(target: 1 | 2 | 3 | 4) {
    setSubmitError(null);
    if (target <= maxReachedStep) {
      setStep(target);
      return;
    }
    if (target >= 2 && !isStep1Valid) {
      setStep1Attempted(true);
      setStep(1);
      return;
    }
    if (target >= 3 && !isStep2Valid) {
      setStep2Attempted(true);
      setStep(2);
      return;
    }
    setStep(target);
    setMaxReachedStep((prev) => (target > prev ? target : prev));
  }

  function handleStep1Continue(e: React.FormEvent) {
    e.preventDefault();
    setStep1Attempted(true);
    if (!isStep1Valid) return;
    setStep(2);
    setMaxReachedStep((prev) => (prev < 2 ? 2 : prev));
  }

  function handleStep2Continue(e: React.FormEvent) {
    e.preventDefault();
    setStep2Attempted(true);
    if (!isStep2Valid) return;
    setStep(3);
    setMaxReachedStep((prev) => (prev < 3 ? 3 : prev));
  }

  function togglePreferredDay(day: string) {
    setScheduleSkipped(false);
    setScheduleSlots((prev) => {
      const hasDay = prev.some((s) => s.day === day);
      if (hasDay) {
        return prev.filter((s) => s.day !== day);
      }
      return [...prev, { day, time: '18:00' }];
    });
  }

  function addTimeSlot() {
    setScheduleSkipped(false);
    const unusedDay =
      SCHEDULE_DAYS.find((d) => !scheduleSlots.some((s) => s.day === d)) || 'Saturday';
    setScheduleSlots((prev) => [...prev, { day: unusedDay, time: '19:00' }]);
  }

  function updateSlot(index: number, patch: Partial<PreferredScheduleSlot>) {
    setScheduleSkipped(false);
    setScheduleSlots((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, ...patch } : slot))
    );
  }

  function removeSlot(index: number) {
    setScheduleSlots((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSkipSchedule() {
    setScheduleSkipped(true);
    setStep(4);
    setMaxReachedStep(4);
  }

  function handleContinueSchedule() {
    setScheduleSkipped(scheduleSlots.length === 0 && !scheduleNotes.trim());
    setStep(4);
    setMaxReachedStep(4);
  }

  async function handleCreateAccount() {
    setSubmitError(null);
    if (!isStep1Valid) {
      setStep1Attempted(true);
      setStep(1);
      return;
    }
    if (!isStep2Valid) {
      setStep2Attempted(true);
      setStep(2);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            role: 'student',
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            fullName: `${firstName.trim()} ${lastName.trim()}`.trim(),
            email: email.trim().toLowerCase(),
            password,
            confirmPassword,
            country: selectedCountry.name,
            countryCode: selectedCountry.code,
            timezone,
            preferredLanguage,
            preferredCurrency,
            whatsappCallingCode: waValidation.normalizedCallingCode,
            whatsappNumber: waValidation.normalizedLocal,
            whatsapp: waValidation.normalized,
            guardianName: guardianName.trim() || undefined,
            bookingCode: bookingCode.trim() || undefined,
            preferredSchedule: {
              skipped: scheduleSkipped,
              timezone,
              durationMinutes: scheduleDuration,
              slots: scheduleSkipped ? [] : scheduleSlots,
              notes: scheduleSkipped ? '' : scheduleNotes.trim(),
            },
            paymentPreference,
          }),
        }
      );

      setSessionToken(res.sessionToken ?? null);
      onSuccess(
        res.user,
        `Welcome, ${res.user.firstName || res.user.fullName}! Your student account has been created and your location, schedule, and payment preferences are saved.`
      );
    } catch (err) {
      setSubmitError((err as Error).message || 'Unable to create your student account.');
    } finally {
      setSubmitting(false);
    }
  }

  const selectedDaysSet = new Set(scheduleSlots.map((s) => s.day));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
          Student Enrollment · Step {step} of 4
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
          Create Your Student Account
        </h1>
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Set up your login credentials, local timezone and currency, optional class preferences, and payment preference in four guided steps.
        </p>
      </div>

      {/* Step Progress Indicator */}
      <nav aria-label="Registration steps" className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
        {STEP_META.map((item) => {
          const isCurrent = step === item.id;
          const isCompleted = step > item.id;
          const isClickable = item.id <= maxReachedStep;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!isClickable}
              onClick={() => goToStep(item.id)}
              className={`group flex flex-col items-start rounded-xl border p-2.5 sm:p-3 text-left transition-all ${
                isCurrent
                  ? 'border-emerald-700 bg-emerald-50/90 shadow-xs dark:border-emerald-500 dark:bg-emerald-950/60'
                  : isCompleted
                    ? 'border-emerald-200 bg-white hover:border-emerald-400 dark:border-emerald-900 dark:bg-[#0B1210]'
                    : 'border-stone-200 bg-stone-50/70 opacity-65 dark:border-emerald-950 dark:bg-[#0B1210]/60'
              } disabled:cursor-not-allowed`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${
                    isCurrent
                      ? 'bg-emerald-800 text-white dark:bg-emerald-600'
                      : isCompleted
                        ? 'bg-emerald-700 text-white'
                        : 'bg-stone-200 text-stone-600 dark:bg-emerald-950 dark:text-stone-400'
                  }`}
                >
                  {isCompleted ? <Check className="h-3.5 w-3.5" /> : item.id}
                </span>
                <span
                  className={`hidden sm:inline text-[11px] font-medium ${
                    isCurrent
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {isCompleted ? 'Done' : isCurrent ? 'Active' : ''}
                </span>
              </div>
              <span
                className={`mt-1.5 w-full truncate text-[11px] sm:text-xs font-semibold ${
                  isCurrent
                    ? 'text-emerald-950 dark:text-white'
                    : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* STEP 1 — ACCOUNT INFORMATION */}
      {step === 1 && (
        <form onSubmit={handleStep1Continue} noValidate className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4 sm:p-5 dark:border-emerald-900 dark:bg-[#0B1210] space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
              <UserCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Step 1 — Account Information</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="signup-first-name"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  First Name *
                </label>
                <input
                  id="signup-first-name"
                  type="text"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="e.g. Abdullah"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none dark:border-emerald-900 dark:bg-[#101C18]"
                />
                {step1Attempted && step1Errors.firstName && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {step1Errors.firstName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-last-name"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Last Name *
                </label>
                <input
                  id="signup-last-name"
                  type="text"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="e.g. Rehman"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none dark:border-emerald-900 dark:bg-[#101C18]"
                />
                {step1Attempted && step1Errors.lastName && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {step1Errors.lastName}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Gmail / Email Address *
              </label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@gmail.com"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none dark:border-emerald-900 dark:bg-[#101C18]"
              />
              <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                This primary email is used for sign-in, class alerts, and account verification.
              </p>
              {step1Attempted && step1Errors.email && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {step1Errors.email}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Password (min 6 characters) *
                </label>
                <div className="relative mt-1">
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 text-sm focus:border-emerald-700 focus:outline-none dark:border-emerald-900 dark:bg-[#101C18]"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-emerald-950"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {step1Attempted && step1Errors.password && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {step1Errors.password}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-confirm-password"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Confirm Password *
                </label>
                <div className="relative mt-1">
                  <input
                    id="signup-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 text-sm focus:border-emerald-700 focus:outline-none dark:border-emerald-900 dark:bg-[#101C18]"
                  />
                  <button
                    type="button"
                    aria-label={
                      showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                    }
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-emerald-950"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {step1Attempted && step1Errors.confirmPassword && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {step1Errors.confirmPassword}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onSwitchToLogin}
              className="text-xs font-semibold text-stone-600 hover:text-emerald-800 dark:text-stone-400 dark:hover:text-emerald-300"
            >
              Already have an account? Sign In
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              <span>Continue to Location & Contact</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 2 — COUNTRY, TIME ZONE, CURRENCY & CONTACT */}
      {step === 2 && (
        <form onSubmit={handleStep2Continue} noValidate className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4 sm:p-5 dark:border-emerald-900 dark:bg-[#0B1210] space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
              <Globe className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Step 2 — Country, Time Zone, Currency & Contact</span>
            </div>

            {/* Searchable Country Dropdown */}
            <div ref={countryDropdownRef} className="relative">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Select Your Country *
              </label>
              <button
                type="button"
                id="signup-country-trigger"
                onClick={() => setCountryMenuOpen((o) => !o)}
                className="mt-1 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-left text-sm dark:border-emerald-900 dark:bg-[#101C18]"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <span className="text-lg leading-none">{selectedCountry.flag}</span>
                  <span className="font-medium text-stone-900 dark:text-stone-100">
                    {selectedCountry.name}
                  </span>
                  <span className="text-xs text-stone-500">
                    ({selectedCountry.callingCode} · {selectedCountry.localCurrencyCode})
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-stone-500" />
              </button>

              {countryMenuOpen && (
                <div className="absolute left-0 right-0 z-30 mt-1.5 rounded-xl border border-stone-200 bg-white shadow-xl dark:border-emerald-900 dark:bg-[#101C18]">
                  <div className="border-b border-stone-200 p-2 dark:border-emerald-950">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                      <input
                        id="signup-country-search"
                        type="text"
                        value={countrySearch}
                        onChange={(e) => setCountrySearch(e.target.value)}
                        placeholder="Search country, currency, or +code..."
                        autoFocus
                        className="w-full rounded-lg border border-stone-200 bg-stone-50 py-2 pl-8 pr-3 text-xs focus:border-emerald-700 focus:outline-none dark:border-emerald-900 dark:bg-[#0B1210]"
                      />
                    </div>
                  </div>
                  <div className="max-h-60 overflow-y-auto p-1">
                    {filteredCountries.length === 0 ? (
                      <p className="px-3 py-4 text-center text-xs text-stone-500">
                        No matching country found.
                      </p>
                    ) : (
                      filteredCountries.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => handleSelectCountry(c)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                            selectedCountry.code === c.code
                              ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                              : 'text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-emerald-950/40'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span className="text-base leading-none">{c.flag}</span>
                            <span className="truncate">{c.name}</span>
                          </span>
                          <span className="shrink-0 font-mono-tabular text-[11px] text-stone-500">
                            {c.callingCode} · {c.localCurrencyCode}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Auto-detected summary strip */}
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              Auto-detected for <strong>{selectedCountry.name}</strong>: Time Zone{' '}
              <strong className="font-mono-tabular">{selectedCountry.defaultTimezone}</strong> ·
              Currency{' '}
              <strong>
                {selectedCountry.localCurrencyName} ({selectedCountry.localCurrencyCode})
              </strong>{' '}
              · Calling Code{' '}
              <strong className="font-mono-tabular">{selectedCountry.callingCode}</strong>. You may adjust any of these below.
            </div>

            {/* Time Zone + Currency + Preferred Language */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="signup-timezone"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Time Zone *
                </label>
                <select
                  id="signup-timezone"
                  value={timezone}
                  onChange={(e) => {
                    setTimezone(e.target.value);
                    setTimezoneCustomized(true);
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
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
                  htmlFor="signup-currency"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Preferred Display Currency *
                </label>
                <select
                  id="signup-currency"
                  value={preferredCurrency}
                  onChange={(e) => {
                    setPreferredCurrency(e.target.value);
                    setCurrencyCustomized(true);
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                >
                  {SUPPORTED_CURRENCIES.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.code} — {cur.name} ({cur.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* WhatsApp Number with Calling Code */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label
                  htmlFor="signup-calling-code"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Calling Code *
                </label>
                <input
                  id="signup-calling-code"
                  type="text"
                  value={whatsappCallingCode}
                  onChange={(e) => setWhatsappCallingCode(e.target.value)}
                  placeholder="+92"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono-tabular text-sm dark:border-emerald-900 dark:bg-[#101C18]"
                />
              </div>

              <div className="sm:col-span-5">
                <label
                  htmlFor="signup-whatsapp-number"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  WhatsApp Number *
                </label>
                <input
                  id="signup-whatsapp-number"
                  type="tel"
                  autoComplete="tel-national"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="300 1234567"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 font-mono-tabular text-sm dark:border-emerald-900 dark:bg-[#101C18]"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="signup-language"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Language
                </label>
                <select
                  id="signup-language"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                >
                  <option value="English">English</option>
                  <option value="Urdu">Urdu</option>
                  <option value="Arabic">Arabic</option>
                </select>
              </div>
            </div>
            {step2Attempted && step2Errors.whatsapp && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {step2Errors.whatsapp}
              </p>
            )}

            {/* Notification Email Confirmation (Reuses Step 1 Gmail) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3.5 py-2.5 text-xs dark:border-emerald-900 dark:bg-[#101C18]">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div className="min-w-0">
                  <p className="font-semibold text-stone-800 dark:text-stone-200">
                    Notification Email
                  </p>
                  <p className="break-all text-stone-600 dark:text-stone-400">
                    Using your registered account email: <strong>{email.trim()}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="shrink-0 text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
              >
                Edit email
              </button>
            </div>

            {/* Subtle Optional Guardian / Existing Booking Link */}
            <div className="border-t border-stone-200 pt-3 dark:border-emerald-950">
              <button
                type="button"
                onClick={() => setExtrasOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    extrasOpen ? 'rotate-180' : ''
                  }`}
                />
                <span>
                  Optional: Parent / Guardian Name or Existing Approved Trial Booking ID
                </span>
              </button>

              {extrasOpen && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="signup-guardian"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                    >
                      Parent / Guardian Name
                    </label>
                    <input
                      id="signup-guardian"
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder="Optional for younger students"
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="signup-booking-code"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                    >
                      Approved Booking ID
                    </label>
                    <input
                      id="signup-booking-code"
                      value={bookingCode}
                      onChange={(e) => setBookingCode(e.target.value)}
                      placeholder="e.g. IQA-BK-2026-1042"
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:text-stone-200 dark:hover:bg-emerald-950/60"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              <span>Continue to Class Schedule</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 3 — CLASS SCHEDULE (OPTIONAL) */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4 sm:p-5 dark:border-emerald-900 dark:bg-[#0B1210] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                <Calendar className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>Step 3 — Preferred Class Schedule (Optional)</span>
              </div>
              <button
                type="button"
                onClick={handleSkipSchedule}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>Skip This Step</span>
              </button>
            </div>

            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <p>
                All times below are saved in your local time zone:{' '}
                <strong className="font-mono-tabular">{timezone}</strong>. This records your weekly preference for academy coordination — it is <strong>not</strong> a confirmed class booking or billed session.
              </p>
            </div>

            {/* Preferred Days */}
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Preferred Days of the Week
              </label>
              <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-7">
                {SCHEDULE_DAYS.map((day) => {
                  const active = selectedDaysSet.has(day) && !scheduleSkipped;
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => togglePreferredDay(day)}
                      className={`min-h-[42px] rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-emerald-700 bg-emerald-800 text-white'
                          : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-300'
                      }`}
                    >
                      {day.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Preferred Time Slots */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Preferred Time Slots ({timezone})
                </label>
                <button
                  type="button"
                  onClick={addTimeSlot}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/40 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-[#101C18] dark:text-emerald-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Time Slot</span>
                </button>
              </div>

              {scheduleSlots.length === 0 ? (
                <p className="rounded-lg border border-dashed border-stone-300 px-3 py-4 text-center text-xs text-stone-500 dark:border-emerald-900">
                  No time slots selected. Select days above, add a time slot, or skip this step.
                </p>
              ) : (
                <div className="space-y-2">
                  {scheduleSlots.map((slot, index) => (
                    <div
                      key={`${slot.day}-${index}`}
                      className="grid grid-cols-12 items-center gap-2 rounded-lg border border-stone-200 bg-white p-2 dark:border-emerald-900 dark:bg-[#101C18]"
                    >
                      <select
                        aria-label={`Slot ${index + 1} day`}
                        value={slot.day}
                        onChange={(e) => updateSlot(index, { day: e.target.value })}
                        className="col-span-6 sm:col-span-5 min-h-[40px] rounded-md border border-stone-300 bg-stone-50 px-2.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                      >
                        {SCHEDULE_DAYS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`Slot ${index + 1} local time`}
                        type="time"
                        value={slot.time}
                        onChange={(e) => updateSlot(index, { time: e.target.value })}
                        className="col-span-4 sm:col-span-5 min-h-[40px] rounded-md border border-stone-300 bg-stone-50 px-2.5 font-mono-tabular text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                      />
                      <button
                        type="button"
                        aria-label={`Remove slot ${index + 1}`}
                        onClick={() => removeSlot(index)}
                        className="col-span-2 inline-flex min-h-[40px] items-center justify-center rounded-md text-stone-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Preferred Class Duration */}
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Preferred Class Duration
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SCHEDULE_DURATIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setScheduleDuration(mins)}
                    className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      scheduleDuration === mins
                        ? 'border-emerald-700 bg-emerald-800 text-white'
                        : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-300'
                    }`}
                  >
                    {mins} minutes
                  </button>
                ))}
              </div>
            </div>

            {/* Additional Scheduling Notes */}
            <div>
              <label
                htmlFor="signup-schedule-notes"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Additional Scheduling Notes (Optional)
              </label>
              <textarea
                id="signup-schedule-notes"
                rows={2}
                value={scheduleNotes}
                onChange={(e) => setScheduleNotes(e.target.value)}
                placeholder="e.g. Prefer classes after Maghrib, looking for Tajweed or Hifz revision..."
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:text-stone-200 dark:hover:bg-emerald-950/60"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSkipSchedule}
                className="min-h-[44px] rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:text-stone-200"
              >
                Skip for Now
              </button>
              <button
                type="button"
                onClick={handleContinueSchedule}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
              >
                <span>Save Schedule & Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4 — PAYMENT PREFERENCE & REGISTRATION SUMMARY */}
      {step === 4 && (
        <div className="space-y-5">
          {/* Monthly Fee Payment Preference */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4 sm:p-5 dark:border-emerald-900 dark:bg-[#0B1210] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
              <CreditCard className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Step 4 — Monthly Fee Payment Preference</span>
            </div>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Choose how you prefer to settle monthly fees once you have completed classes. No payment is charged today and no card details are collected during signup.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentPreference('whatsapp_manual')}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-all ${
                  paymentPreference === 'whatsapp_manual'
                    ? 'border-emerald-700 bg-white ring-1 ring-emerald-700 dark:border-emerald-500 dark:bg-[#101C18]'
                    : 'border-stone-200 bg-white/80 hover:border-stone-300 dark:border-emerald-900 dark:bg-[#101C18]/60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-900 dark:text-stone-50">
                    <MessageCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    Option 1 — WhatsApp / Manual Payment
                  </span>
                  <span
                    className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                      paymentPreference === 'whatsapp_manual'
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-stone-400'
                    }`}
                  >
                    {paymentPreference === 'whatsapp_manual' && (
                      <Check className="h-2.5 w-2.5" />
                    )}
                  </span>
                </div>
                <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">
                  Coordinate monthly fee payments manually with academy administration via WhatsApp or direct bank transfer.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPaymentPreference('online_safepay')}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-all ${
                  paymentPreference === 'online_safepay'
                    ? 'border-emerald-700 bg-white ring-1 ring-emerald-700 dark:border-emerald-500 dark:bg-[#101C18]'
                    : 'border-stone-200 bg-white/80 hover:border-stone-300 dark:border-emerald-900 dark:bg-[#101C18]/60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-900 dark:text-stone-50">
                    <CreditCard className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    Option 2 — Online Platform Payment
                  </span>
                  <span
                    className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                      paymentPreference === 'online_safepay'
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-stone-400'
                    }`}
                  >
                    {paymentPreference === 'online_safepay' && (
                      <Check className="h-2.5 w-2.5" />
                    )}
                  </span>
                </div>
                <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">
                  Pay monthly fee invoices online through the platform via Safepay checkout when available for your billed currency.
                </p>
              </button>
            </div>
          </div>

          {/* Complete Registration Summary Card */}
          <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 dark:border-emerald-900 dark:bg-[#101C18] space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-emerald-950">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-50">
                Registration Summary
              </h2>
              <span className="text-[11px] font-medium text-stone-500">
                Review before creating your account
              </span>
            </div>

            <div className="divide-y divide-stone-100 text-xs dark:divide-emerald-950">
              <div className="flex items-start justify-between gap-3 py-2.5">
                <div>
                  <p className="text-stone-500 dark:text-stone-400">Account Details</p>
                  <p className="mt-0.5 font-semibold text-stone-900 dark:text-stone-100">
                    {firstName.trim()} {lastName.trim()}
                  </p>
                  <p className="text-stone-600 dark:text-stone-300">{email.trim().toLowerCase()}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
              </div>

              <div className="flex items-start justify-between gap-3 py-2.5">
                <div className="space-y-0.5">
                  <p className="text-stone-500 dark:text-stone-400">
                    Location, Contact & Currency
                  </p>
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {selectedCountry.flag} {selectedCountry.name} ·{' '}
                    <span className="font-mono-tabular">{timezone}</span>
                  </p>
                  <p className="text-stone-600 dark:text-stone-300">
                    WhatsApp:{' '}
                    <span className="font-mono-tabular font-medium">
                      {waValidation.normalized || `${whatsappCallingCode} ${whatsappNumber}`}
                    </span>{' '}
                    · Currency:{' '}
                    <strong>
                      {activeCurrencyInfo.code} — {activeCurrencyInfo.name} ({activeCurrencyInfo.symbol})
                    </strong>
                  </p>
                  {guardianName.trim() && (
                    <p className="text-stone-500">Guardian: {guardianName.trim()}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
              </div>

              <div className="flex items-start justify-between gap-3 py-2.5">
                <div>
                  <p className="text-stone-500 dark:text-stone-400">
                    Preferred Class Schedule
                  </p>
                  {scheduleSkipped || scheduleSlots.length === 0 ? (
                    <p className="mt-0.5 font-medium text-stone-700 dark:text-stone-300">
                      Skipped for now (can be updated anytime in Account Settings)
                    </p>
                  ) : (
                    <div className="mt-0.5 space-y-0.5">
                      <p className="font-semibold text-stone-900 dark:text-stone-100">
                        {scheduleSlots.map((s) => `${s.day} ${s.time}`).join(' · ')} ({scheduleDuration} min)
                      </p>
                      {scheduleNotes.trim() && (
                        <p className="text-stone-600 dark:text-stone-400">
                          Notes: {scheduleNotes.trim()}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
              </div>

              <div className="py-2.5">
                <p className="text-stone-500 dark:text-stone-400">
                  Monthly Fee Payment Preference
                </p>
                <p className="mt-0.5 font-semibold text-stone-900 dark:text-stone-100">
                  {paymentPreference === 'online_safepay'
                    ? 'Online Platform Payment (Safepay)'
                    : 'WhatsApp / Manual Payment Coordination'}
                </p>
              </div>
            </div>
          </div>

          {submitError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200 space-y-2">
              <p className="font-semibold">{submitError}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-md bg-white px-3 py-1.5 font-semibold text-red-900 border border-red-300 hover:bg-red-100 dark:bg-[#101C18] dark:text-red-200 dark:border-red-800"
                >
                  Edit Account Email (Step 1)
                </button>
                <button
                  type="button"
                  onClick={onSwitchToLogin}
                  className="rounded-md bg-emerald-800 px-3 py-1.5 font-semibold text-white hover:bg-emerald-900"
                >
                  Sign In Instead
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:text-stone-200 dark:hover:bg-emerald-950/60"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCreateAccount()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {submitting ? 'Creating Account...' : 'Create My Account'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
