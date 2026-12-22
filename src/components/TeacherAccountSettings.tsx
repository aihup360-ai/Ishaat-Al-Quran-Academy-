import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Globe,
  Languages,
  Lock,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../api';
import {
  ALL_TIMEZONE_OPTIONS,
  resolveCountryDefaults,
  SCHEDULE_DAYS,
  SCHEDULE_DURATIONS,
  searchCountries,
  TEACHER_LANGUAGE_OPTIONS,
  TEACHER_SPECIALIZATION_CATALOG,
  validateEmailAddress,
  validateWhatsAppNumber,
  type CountryMetadata,
} from '../shared/countryData';
import type {
  AuthUser,
  CurrencyCode,
  TeacherAvailabilitySlotInput,
  TeacherQualificationEntry,
} from '../shared/types';

interface TeacherAccountSettingsProps {
  user: AuthUser;
  dashboardProfile: {
    teacherId: number;
    bio: string;
    qualifications: string;
    qualificationsList?: TeacherQualificationEntry[];
    experienceYears: number;
    onlineExperienceYears?: number;
    experienceDescription?: string;
    languages: string[];
    teachingSpecializations?: string[];
    defaultHourlyRate: number;
    currency: CurrencyCode;
    availableDurations?: number[];
    isAvailable?: boolean;
    profileReviewStatus?: string;
    subjects?: { id: number; name: string }[];
    availability?: { day_of_week: string; start_time: string; end_time: string; timezone: string }[];
  };
  onRefreshUser: () => Promise<void>;
  onRefreshDashboard: () => Promise<void>;
  onBanner: (msg: string) => void;
  onError: (msg: string) => void;
}

export const TeacherAccountSettings: React.FC<TeacherAccountSettingsProps> = ({
  user,
  dashboardProfile,
  onRefreshUser,
  onRefreshDashboard,
  onBanner,
  onError,
}) => {
  const initialCountry = useMemo(
    () => resolveCountryDefaults(user.countryCode || user.country),
    [user.countryCode, user.country]
  );

  // Personal & Contact Settings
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
  const [savingPersonal, setSavingPersonal] = useState(false);

  // Teaching Profile & Availability
  const [specializations, setSpecializations] = useState<string[]>(
    dashboardProfile.teachingSpecializations && dashboardProfile.teachingSpecializations.length > 0
      ? dashboardProfile.teachingSpecializations
      : (dashboardProfile.subjects || []).map((s) => s.name)
  );
  const [qualificationsList, setQualificationsList] = useState<TeacherQualificationEntry[]>(
    dashboardProfile.qualificationsList && dashboardProfile.qualificationsList.length > 0
      ? dashboardProfile.qualificationsList
      : [
          {
            id: 'qual-1',
            qualificationName: dashboardProfile.qualifications || '',
            institution: '',
            yearCompleted: '',
            gradeOrMarks: '',
          },
        ]
  );
  const [experienceYears, setExperienceYears] = useState<number>(
    Number(dashboardProfile.experienceYears || 0)
  );
  const [onlineExperienceYears, setOnlineExperienceYears] = useState<number>(
    Number(dashboardProfile.onlineExperienceYears || 0)
  );
  const [experienceDescription, setExperienceDescription] = useState<string>(
    dashboardProfile.experienceDescription || ''
  );
  const [languages, setLanguages] = useState<string[]>(
    dashboardProfile.languages && dashboardProfile.languages.length > 0
      ? dashboardProfile.languages
      : ['English']
  );
  const [customLangInput, setCustomLangInput] = useState('');
  const [availabilitySlots, setAvailabilitySlots] = useState<TeacherAvailabilitySlotInput[]>(
    (dashboardProfile.availability || []).map((a) => ({
      dayOfWeek: a.day_of_week,
      startTime: a.start_time,
      endTime: a.end_time,
      timezone: a.timezone || user.timezone || 'UTC',
    }))
  );
  const [availableDurations, setAvailableDurations] = useState<number[]>(
    dashboardProfile.availableDurations && dashboardProfile.availableDurations.length > 0
      ? dashboardProfile.availableDurations
      : [30, 45, 60]
  );
  const [defaultRate, setDefaultRate] = useState<number>(
    Number(dashboardProfile.defaultHourlyRate || 6)
  );
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>(
    dashboardProfile.currency || 'USD'
  );
  const [rateReason, setRateReason] = useState('');
  const [bio, setBio] = useState(dashboardProfile.bio || '');
  const [isAvailable, setIsAvailable] = useState<boolean>(
    dashboardProfile.isAvailable ?? true
  );
  const [savingTeaching, setSavingTeaching] = useState(false);

  // Verified Email Change & Password
  const [newEmail, setNewEmail] = useState('');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [emailVerificationCode, setEmailVerificationCode] = useState('');
  const [sandboxCodePreview, setSandboxCodePreview] = useState<string | null>(null);
  const [emailStepBusy, setEmailStepBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    setFirstName(user.firstName || user.fullName.split(' ')[0] || '');
    setLastName(user.lastName ?? user.fullName.split(' ').slice(1).join(' '));
    const resolved = resolveCountryDefaults(user.countryCode || user.country);
    setSelectedCountry(resolved);
    setTimezone(user.timezone || resolved.defaultTimezone);
    setPreferredLanguage(user.preferredLanguage || 'English');
    setWhatsappCallingCode(user.whatsappCallingCode || resolved.callingCode);
    setWhatsappNumber(
      user.whatsappNumber || user.whatsapp.replace(/^\+\d+\s*/, '') || ''
    );
    setEmailNotificationsEnabled(user.emailNotificationsEnabled ?? true);
  }, [user]);

  useEffect(() => {
    setSpecializations(
      dashboardProfile.teachingSpecializations &&
        dashboardProfile.teachingSpecializations.length > 0
        ? dashboardProfile.teachingSpecializations
        : (dashboardProfile.subjects || []).map((s) => s.name)
    );
    if (dashboardProfile.qualificationsList && dashboardProfile.qualificationsList.length > 0) {
      setQualificationsList(dashboardProfile.qualificationsList);
    }
    setExperienceYears(Number(dashboardProfile.experienceYears || 0));
    setOnlineExperienceYears(Number(dashboardProfile.onlineExperienceYears || 0));
    setExperienceDescription(dashboardProfile.experienceDescription || '');
    setLanguages(
      dashboardProfile.languages && dashboardProfile.languages.length > 0
        ? dashboardProfile.languages
        : ['English']
    );
    setAvailabilitySlots(
      (dashboardProfile.availability || []).map((a) => ({
        dayOfWeek: a.day_of_week,
        startTime: a.start_time,
        endTime: a.end_time,
        timezone: a.timezone || user.timezone || 'UTC',
      }))
    );
    if (dashboardProfile.availableDurations && dashboardProfile.availableDurations.length > 0) {
      setAvailableDurations(dashboardProfile.availableDurations);
    }
    setDefaultRate(Number(dashboardProfile.defaultHourlyRate || 6));
    setDefaultCurrency(dashboardProfile.currency || 'USD');
    setBio(dashboardProfile.bio || '');
    setIsAvailable(dashboardProfile.isAvailable ?? true);
  }, [dashboardProfile, user.timezone]);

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

  function selectCountry(c: CountryMetadata) {
    setSelectedCountry(c);
    setCountryMenuOpen(false);
    setCountrySearch('');
    setTimezone(c.defaultTimezone);
    setWhatsappCallingCode(c.callingCode);
    setAvailabilitySlots((prev) =>
      prev.map((slot) => ({ ...slot, timezone: c.defaultTimezone }))
    );
  }

  async function savePersonalContact(e: React.FormEvent) {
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
    setSavingPersonal(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          country: selectedCountry.name,
          countryCode: selectedCountry.code,
          timezone,
          preferredLanguage,
          whatsappCallingCode: waCheck.normalizedCallingCode,
          whatsappNumber: waCheck.normalizedLocal,
          whatsapp: waCheck.normalized,
          emailNotificationsEnabled,
        }),
      });
      await Promise.all([onRefreshUser(), onRefreshDashboard()]);
      onBanner('Personal profile, timezone, WhatsApp, and notification preferences saved.');
    } catch (err) {
      onError((err as Error).message || 'Failed to save personal settings.');
    } finally {
      setSavingPersonal(false);
    }
  }

  function toggleSpecialization(label: string) {
    setSpecializations((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }

  function toggleLanguage(lang: string) {
    setLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  }

  function addCustomLanguage() {
    const clean = customLangInput.trim();
    if (!clean) return;
    if (!languages.some((l) => l.toLowerCase() === clean.toLowerCase())) {
      setLanguages((prev) => [...prev, clean]);
    }
    setCustomLangInput('');
  }

  function updateQualification(id: string, patch: Partial<TeacherQualificationEntry>) {
    setQualificationsList((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...patch } : q))
    );
  }

  function handleCertificateUpload(qualId: string, file: File | null) {
    if (!file) return;
    const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      onError('Certificates must be PDF, PNG, JPG, or WEBP.');
      return;
    }
    if (file.size > 320 * 1024) {
      onError('Certificate file must be 320 KB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateQualification(qualId, {
          certificateFileName: file.name,
          certificateMimeType: file.type,
          certificateDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  }

  function toggleAvailabilityDay(day: string) {
    setAvailabilitySlots((prev) => {
      if (prev.some((s) => s.dayOfWeek === day)) {
        return prev.filter((s) => s.dayOfWeek !== day);
      }
      return [...prev, { dayOfWeek: day, startTime: '17:00', endTime: '20:00', timezone }];
    });
  }

  function toggleDuration(mins: number) {
    setAvailableDurations((prev) => {
      if (prev.includes(mins)) {
        return prev.length > 1 ? prev.filter((d) => d !== mins) : prev;
      }
      return [...prev, mins].sort((a, b) => a - b);
    });
  }

  async function saveTeachingProfile(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    if (onlineExperienceYears > experienceYears) {
      onError('Online teaching experience cannot exceed total teaching experience.');
      return;
    }
    if (availabilitySlots.some((s) => s.startTime >= s.endTime)) {
      onError('Each availability slot must have an end time later than its start time.');
      return;
    }
    setSavingTeaching(true);
    try {
      const cleanQuals = qualificationsList.filter(
        (q) => q.qualificationName.trim().length > 0
      );
      const res = await apiRequest<{ ok: boolean; profileReviewStatus?: string }>(
        '/api/teacher/profile',
        {
          method: 'PATCH',
          body: JSON.stringify({
            bio,
            qualificationsList: cleanQuals,
            experienceYears,
            onlineExperienceYears,
            experienceDescription,
            languages,
            teachingSpecializations: specializations,
            availableDurations,
            availability: availabilitySlots.map((s) => ({ ...s, timezone })),
            defaultHourlyRate: defaultRate,
            currency: defaultCurrency,
            isAvailable,
            rateChangeReason: rateReason,
          }),
        }
      );
      setRateReason('');
      await onRefreshDashboard();
      if (res.profileReviewStatus === 'under_review') {
        onBanner(
          'Teaching profile saved. Credential edits were flagged for Academy Administration review.'
        );
      } else {
        onBanner('Teaching profile, qualifications, availability, and default rate updated.');
      }
    } catch (err) {
      onError((err as Error).message || 'Failed to update teaching profile.');
    } finally {
      setSavingTeaching(false);
    }
  }

  async function handleRequestEmailChange(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    if (!validateEmailAddress(newEmail)) {
      onError('Enter a valid new email address.');
      return;
    }
    if (!emailChangePassword) {
      onError('Enter your current password to request a primary email change.');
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
        res.verificationCodePreview
          ? `Verification code issued for ${res.pendingEmail}: ${res.verificationCodePreview}`
          : `Verification code sent to ${res.pendingEmail}.`
      );
    } catch (err) {
      onError((err as Error).message || 'Could not request email change.');
    } finally {
      setEmailStepBusy(false);
    }
  }

  async function handleConfirmEmailChange(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    if (!emailVerificationCode.trim()) {
      onError('Enter the verification code.');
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
      if (res.sessionToken) setSessionToken(res.sessionToken);
      setEmailVerificationCode('');
      setNewEmail('');
      setSandboxCodePreview(null);
      await onRefreshUser();
      onBanner(`Primary email verified & updated to ${res.user.email}.`);
    } catch (err) {
      onError((err as Error).message || 'Invalid or expired verification code.');
    } finally {
      setEmailStepBusy(false);
    }
  }

  const selectedDaysSet = new Set(availabilitySlots.map((s) => s.dayOfWeek));
  const reviewLabel =
    dashboardProfile.profileReviewStatus === 'approved'
      ? 'Approved Teacher Profile'
      : dashboardProfile.profileReviewStatus === 'under_review'
        ? 'Credential Edit Under Admin Review'
        : 'Application Pending Admin Review';

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 dark:border-emerald-950 dark:bg-[#101C18]">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Teacher Verification & Listing Status
          </p>
          <p className="mt-0.5 text-sm font-bold text-stone-900 dark:text-stone-100">
            {reviewLabel} · Account Status: <span className="uppercase">{user.accountStatus}</span>
          </p>
        </div>
        <label className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold dark:border-emerald-900 dark:bg-[#0B1210]">
          <input
            type="checkbox"
            checked={isAvailable}
            onChange={(e) => setIsAvailable(e.target.checked)}
          />
          Accepting New Students
        </label>
      </div>

      {/* SECTION 1: Personal, Contact & Notification Settings */}
      <form
        onSubmit={savePersonalContact}
        className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 space-y-4 dark:border-emerald-950 dark:bg-[#101C18]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold">
              Personal, Location & Notification Settings
            </h2>
            <p className="text-xs text-stone-500">
              Keep your name, country, local timezone, WhatsApp contact, and email alerts up to date.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold">First Name *</label>
            <input
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="mt-1 w-full min-h-[42px] rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Last Name *</label>
            <input
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="mt-1 w-full min-h-[42px] rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div ref={countryDropdownRef} className="relative">
            <label className="block text-xs font-semibold">Country</label>
            <button
              type="button"
              onClick={() => setCountryMenuOpen((o) => !o)}
              className="mt-1 flex w-full min-h-[42px] items-center justify-between rounded-lg border border-stone-300 bg-white px-3 py-2 text-left text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            >
              <span className="flex items-center gap-2 truncate">
                <span>{selectedCountry.flag}</span>
                <span className="font-semibold">{selectedCountry.name}</span>
              </span>
              <ChevronDown className="h-4 w-4 text-stone-500" />
            </button>
            {countryMenuOpen && (
              <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-stone-200 bg-white shadow-xl dark:border-emerald-800 dark:bg-[#101C18]">
                <div className="border-b border-stone-200 p-2 dark:border-emerald-900">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                    <input
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder="Search country..."
                      className="w-full rounded-lg border border-stone-200 bg-stone-50 pl-8 pr-2 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                      autoFocus
                    />
                  </div>
                </div>
                <ul className="max-h-52 overflow-y-auto p-1 text-xs">
                  {filteredCountries.map((c) => (
                    <li key={c.code}>
                      <button
                        type="button"
                        onClick={() => selectCountry(c)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
                      >
                        <span>
                          {c.flag} {c.name}
                        </span>
                        <span className="text-[11px] text-stone-500">{c.callingCode}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold">Time Zone</label>
            <div className="relative mt-1">
              <Globe className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white pl-8 pr-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                {selectedCountry.timezones.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
                {ALL_TIMEZONE_OPTIONS.filter(
                  (tz) => !selectedCountry.timezones.some((cTz) => cTz.id === tz.id)
                ).map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold">WhatsApp Number *</label>
            <div className="mt-1 flex gap-2">
              <input
                value={whatsappCallingCode}
                onChange={(e) => setWhatsappCallingCode(e.target.value)}
                className="w-24 min-h-[42px] rounded-lg border border-stone-300 px-2.5 py-2 text-center font-mono-tabular text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <div className="relative flex-1">
                <MessageCircle className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-stone-300 pl-8 pr-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold">Portal Language</label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="mt-1 w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            >
              <option value="English">English</option>
              <option value="Urdu">Urdu</option>
              <option value="Arabic">Arabic</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs dark:border-emerald-900 dark:bg-[#0B1210]">
          <input
            type="checkbox"
            checked={emailNotificationsEnabled}
            onChange={(e) => setEmailNotificationsEnabled(e.target.checked)}
          />
          <span>
            Receive class reminders, student assignments, and payout email notifications
          </span>
        </label>

        <button
          type="submit"
          disabled={savingPersonal}
          className="min-h-[42px] rounded-lg bg-emerald-800 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
        >
          {savingPersonal ? 'Saving...' : 'Save Personal & Contact Settings'}
        </button>
      </form>

      {/* SECTION 2: Teaching Profile, Qualifications, Experience, Subjects & Availability */}
      <form
        onSubmit={saveTeachingProfile}
        className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 space-y-5 dark:border-emerald-950 dark:bg-[#101C18]"
      >
        <div>
          <h2 className="font-display text-lg font-bold">
            Teaching Subjects, Credentials, Availability & Default Rate
          </h2>
          <p className="text-xs text-stone-500">
            Default hourly rate changes apply to future classes only; past completed lessons remain locked to their snapshotted rates.
          </p>
        </div>

        {/* Subjects */}
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
            <BookOpen className="h-3.5 w-3.5 text-emerald-700" />
            Teaching Subjects
          </p>
          <div className="flex flex-wrap gap-2">
            {TEACHER_SPECIALIZATION_CATALOG.map((item) => {
              const active = specializations.includes(item.label);
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => toggleSpecialization(item.label)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    active
                      ? 'border-emerald-800 bg-emerald-800 text-white'
                      : 'border-stone-300 bg-stone-50 text-stone-700 dark:border-emerald-900 dark:bg-[#0B1210] dark:text-stone-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Structured Qualifications */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
              <Award className="h-3.5 w-3.5 text-emerald-700" />
              Qualifications & Certificates
            </p>
            <button
              type="button"
              onClick={() =>
                setQualificationsList((prev) => [
                  ...prev,
                  {
                    id: `qual-${Date.now()}-${prev.length + 1}`,
                    qualificationName: '',
                    institution: '',
                    yearCompleted: '',
                    gradeOrMarks: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Qualification
            </button>
          </div>

          <div className="space-y-2.5">
            {qualificationsList.map((qual, idx) => (
              <div
                key={qual.id}
                className="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-2.5 dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-stone-600 dark:text-stone-300">
                    Credential #{idx + 1}
                  </span>
                  {qualificationsList.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQualificationsList((prev) => prev.filter((q) => q.id !== qual.id))
                      }
                      className="text-xs text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    value={qual.qualificationName}
                    onChange={(e) =>
                      updateQualification(qual.id, { qualificationName: e.target.value })
                    }
                    placeholder="Qualification / Certificate Name"
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                  />
                  <input
                    value={qual.institution}
                    onChange={(e) =>
                      updateQualification(qual.id, { institution: e.target.value })
                    }
                    placeholder="Issuing Institution"
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                  />
                  <input
                    value={qual.yearCompleted}
                    onChange={(e) =>
                      updateQualification(qual.id, { yearCompleted: e.target.value })
                    }
                    placeholder="Year Completed (e.g. 2021)"
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                  />
                  <input
                    value={qual.gradeOrMarks}
                    onChange={(e) =>
                      updateQualification(qual.id, { gradeOrMarks: e.target.value })
                    }
                    placeholder="Grade / Marks / Distinction"
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {qual.certificateFileName
                      ? `Certificate: ${qual.certificateFileName}`
                      : 'Upload / Replace Certificate (PDF/Image <= 320 KB)'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) =>
                      handleCertificateUpload(qual.id, e.target.files?.[0] ?? null)
                    }
                  />
                </label>
              </div>
            ))}
          </div>
        </div>

        {/* Experience & Rate */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold">Total Experience (Yrs)</label>
            <input
              type="number"
              min={0}
              value={experienceYears}
              onChange={(e) => setExperienceYears(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Online Experience (Yrs)</label>
            <input
              type="number"
              min={0}
              value={onlineExperienceYears}
              onChange={(e) => setOnlineExperienceYears(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Default Hourly Rate</label>
            <input
              type="number"
              step="0.5"
              min={0.5}
              value={defaultRate}
              onChange={(e) => setDefaultRate(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Default Currency</label>
            <select
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            >
              <option value="USD">USD ($)</option>
              <option value="PKR">PKR (Rs)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold">Experience Summary</label>
            <textarea
              rows={2}
              value={experienceDescription}
              onChange={(e) => setExperienceDescription(e.target.value)}
              placeholder="Summary of teaching experience..."
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">
              Reason (if updating default hourly rate)
            </label>
            <textarea
              rows={2}
              value={rateReason}
              onChange={(e) => setRateReason(e.target.value)}
              placeholder="Optional note for rate change history..."
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
          </div>
        </div>

        {/* Languages */}
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
            <Languages className="h-3.5 w-3.5 text-emerald-700" />
            Languages Spoken
          </p>
          <div className="flex flex-wrap gap-1.5">
            {TEACHER_LANGUAGE_OPTIONS.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => toggleLanguage(lang)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  languages.includes(lang)
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-stone-300 bg-stone-50 text-stone-700 dark:border-emerald-900 dark:bg-[#0B1210] dark:text-stone-200'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
          <div className="flex gap-2 max-w-xs">
            <input
              value={customLangInput}
              onChange={(e) => setCustomLangInput(e.target.value)}
              placeholder="Add custom language..."
              className="flex-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <button
              type="button"
              onClick={addCustomLanguage}
              className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold"
            >
              Add
            </button>
          </div>
        </div>

        {/* Weekly Availability */}
        <div className="space-y-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3.5 dark:border-emerald-900 dark:bg-[#0B1210]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold">
                <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                Weekly Availability ({timezone})
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setAvailabilitySlots((prev) => [
                  ...prev,
                  {
                    dayOfWeek:
                      SCHEDULE_DAYS.find((d) => !prev.some((s) => s.dayOfWeek === d)) ||
                      'Saturday',
                    startTime: '18:00',
                    endTime: '21:00',
                    timezone,
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Slot
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SCHEDULE_DAYS.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleAvailabilityDay(day)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  selectedDaysSet.has(day)
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-stone-300 bg-white text-stone-700 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200'
                }`}
              >
                {day.slice(0, 3)}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {availabilitySlots.map((slot, idx) => (
              <div
                key={`${slot.dayOfWeek}-${idx}`}
                className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 rounded-lg border border-stone-200 bg-white p-2 dark:border-emerald-900 dark:bg-[#101C18]"
              >
                <select
                  value={slot.dayOfWeek}
                  onChange={(e) =>
                    setAvailabilitySlots((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, dayOfWeek: e.target.value } : s))
                    )
                  }
                  className="sm:col-span-4 rounded border border-stone-300 px-2 py-1 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                >
                  {SCHEDULE_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  value={slot.startTime}
                  onChange={(e) =>
                    setAvailabilitySlots((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, startTime: e.target.value } : s))
                    )
                  }
                  className="sm:col-span-3 rounded border border-stone-300 px-2 py-1 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
                <input
                  type="time"
                  value={slot.endTime}
                  onChange={(e) =>
                    setAvailabilitySlots((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, endTime: e.target.value } : s))
                    )
                  }
                  className="sm:col-span-3 rounded border border-stone-300 px-2 py-1 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setAvailabilitySlots((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded p-1 text-stone-500 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {SCHEDULE_DURATIONS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => toggleDuration(mins)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  availableDurations.includes(mins)
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-stone-300 bg-white text-stone-700 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200'
                }`}
              >
                <Clock className="h-3 w-3" />
                {mins} min
              </button>
            ))}
          </div>
        </div>

        {/* Bio */}
        <div>
          <label className="block text-xs font-semibold">Teaching Introduction</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Your teaching biography..."
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
          />
        </div>

        <button
          type="submit"
          disabled={savingTeaching}
          className="min-h-[42px] rounded-lg bg-emerald-800 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
        >
          {savingTeaching ? 'Saving...' : 'Save Teaching Profile, Availability & Rate'}
        </button>
      </form>

      {/* SECTION 3: Verified Primary Email & Password Security */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 space-y-4 dark:border-emerald-950 dark:bg-[#101C18]">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-emerald-800 dark:text-emerald-400" />
            <h2 className="font-display text-base font-bold">
              Verified Primary Email Change
            </h2>
          </div>
          <p className="text-xs text-stone-500">
            Current email: <strong className="text-stone-800 dark:text-stone-100">{user.email}</strong>{' '}
            ({user.emailVerified ? 'Verified' : 'Unverified'})
          </p>

          <form onSubmit={handleRequestEmailChange} className="space-y-3">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="New primary email address"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <input
              type="password"
              value={emailChangePassword}
              onChange={(e) => setEmailChangePassword(e.target.value)}
              placeholder="Current password confirmation"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <button
              type="submit"
              disabled={emailStepBusy}
              className="min-h-[40px] rounded-lg border border-emerald-700 px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
            >
              Send Verification Code
            </button>
          </form>

          {(user.pendingEmail || sandboxCodePreview) && (
            <form
              onSubmit={handleConfirmEmailChange}
              className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2.5 dark:border-amber-800 dark:bg-amber-950/30"
            >
              <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                Pending verification for: {user.pendingEmail || newEmail}
              </p>
              {sandboxCodePreview && (
                <p className="text-[11px] font-mono-tabular text-emerald-900 dark:text-emerald-300">
                  Sandbox Code Preview: <strong>{sandboxCodePreview}</strong>
                </p>
              )}
              <div className="flex gap-2">
                <input
                  value={emailVerificationCode}
                  onChange={(e) => setEmailVerificationCode(e.target.value)}
                  placeholder="6-digit verification code"
                  className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                />
                <button
                  type="submit"
                  disabled={emailStepBusy}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirm
                </button>
              </div>
            </form>
          )}
        </div>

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
              onBanner('Account password updated securely.');
            } catch (err) {
              onError((err as Error).message || 'Could not update password.');
            }
          }}
          className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 space-y-3 dark:border-emerald-950 dark:bg-[#101C18]"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-800 dark:text-emerald-400" />
            <h2 className="font-display text-base font-bold">Change Password</h2>
          </div>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
          />
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 6 characters)"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
          />
          <button
            type="submit"
            className="min-h-[40px] rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
          >
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
};
