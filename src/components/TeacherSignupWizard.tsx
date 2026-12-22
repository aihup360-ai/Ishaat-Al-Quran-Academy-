import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Languages,
  Mail,
  MessageCircle,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../api';
import {
  ALL_TIMEZONE_OPTIONS,
  COUNTRIES,
  resolveCountryDefaults,
  SCHEDULE_DAYS,
  SCHEDULE_DURATIONS,
  searchCountries,
  TEACHER_LANGUAGE_OPTIONS,
  TEACHER_SPECIALIZATION_CATALOG,
  validateEmailAddress,
  validateTeacherStep3Profile,
  validateWhatsAppNumber,
  type CountryMetadata,
} from '../shared/countryData';
import type {
  AuthUser,
  CurrencyCode,
  TeacherAvailabilitySlotInput,
  TeacherQualificationEntry,
} from '../shared/types';

interface TeacherSignupWizardProps {
  onSuccess: (user: AuthUser, welcomeMessage?: string) => void;
  onSwitchToLogin: () => void;
}

const DRAFT_STORAGE_KEY = 'iqa_teacher_signup_draft_v1';

const STEP_META = [
  { id: 1, label: 'Account' },
  { id: 2, label: 'Location & Contact' },
  { id: 3, label: 'Teaching Profile' },
  { id: 4, label: 'Review & Submit' },
] as const;

function createEmptyQualification(idx: number): TeacherQualificationEntry {
  return {
    id: `qual-${Date.now()}-${idx}`,
    qualificationName: '',
    institution: '',
    yearCompleted: '',
    gradeOrMarks: '',
  };
}

export const TeacherSignupWizard: React.FC<TeacherSignupWizardProps> = ({
  onSuccess,
  onSwitchToLogin,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<1 | 2 | 3 | 4>(1);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  // Step 1 — Account Information
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [step1Attempted, setStep1Attempted] = useState(false);

  // Step 2 — Country, Time Zone & Contact
  const [selectedCountry, setSelectedCountry] = useState<CountryMetadata>(COUNTRIES[0]);
  const [countrySearch, setCountrySearch] = useState('');
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const countryDropdownRef = useRef<HTMLDivElement>(null);

  const [timezone, setTimezone] = useState(COUNTRIES[0].defaultTimezone);
  const [timezoneCustomized, setTimezoneCustomized] = useState(false);
  const [whatsappCallingCode, setWhatsappCallingCode] = useState(COUNTRIES[0].callingCode);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [step2Attempted, setStep2Attempted] = useState(false);

  // Step 3 — Teaching Profile & Availability
  const [specializations, setSpecializations] = useState<string[]>([
    'Quran with Tajweed',
    'Quran Reading / Nazra',
  ]);
  const [qualificationsList, setQualificationsList] = useState<TeacherQualificationEntry[]>([
    createEmptyQualification(1),
  ]);
  const [experienceYears, setExperienceYears] = useState<number>(3);
  const [onlineExperienceYears, setOnlineExperienceYears] = useState<number>(1);
  const [experienceDescription, setExperienceDescription] = useState('');
  const [languages, setLanguages] = useState<string[]>(['English', 'Urdu']);
  const [customLangInput, setCustomLangInput] = useState('');
  const [availabilitySlots, setAvailabilitySlots] = useState<TeacherAvailabilitySlotInput[]>([
    { dayOfWeek: 'Monday', startTime: '17:00', endTime: '20:00', timezone: COUNTRIES[0].defaultTimezone },
    { dayOfWeek: 'Wednesday', startTime: '17:00', endTime: '20:00', timezone: COUNTRIES[0].defaultTimezone },
  ]);
  const [availableDurations, setAvailableDurations] = useState<number[]>([30, 45, 60]);
  const [defaultHourlyRate, setDefaultHourlyRate] = useState<number>(6);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [bio, setBio] = useState('');
  const [certUploadError, setCertUploadError] = useState<string | null>(null);
  const [step3Attempted, setStep3Attempted] = useState(false);

  // Step 4 — Submission & Confirmation
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedUser, setSubmittedUser] = useState<AuthUser | null>(null);

  // Restore non-sensitive registration draft on mount (never stores passwords)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, any>;
      if (typeof d.firstName === 'string') setFirstName(d.firstName);
      if (typeof d.lastName === 'string') setLastName(d.lastName);
      if (typeof d.email === 'string') setEmail(d.email);
      if (typeof d.countryCode === 'string') {
        const meta = resolveCountryDefaults(d.countryCode);
        setSelectedCountry(meta);
        setTimezone(typeof d.timezone === 'string' && d.timezone ? d.timezone : meta.defaultTimezone);
        setWhatsappCallingCode(
          typeof d.whatsappCallingCode === 'string' && d.whatsappCallingCode
            ? d.whatsappCallingCode
            : meta.callingCode
        );
      }
      if (typeof d.timezoneCustomized === 'boolean') setTimezoneCustomized(d.timezoneCustomized);
      if (typeof d.whatsappNumber === 'string') setWhatsappNumber(d.whatsappNumber);
      if (typeof d.preferredLanguage === 'string') setPreferredLanguage(d.preferredLanguage);
      if (Array.isArray(d.specializations) && d.specializations.length > 0) {
        setSpecializations(d.specializations);
      }
      if (Array.isArray(d.qualificationsList) && d.qualificationsList.length > 0) {
        setQualificationsList(d.qualificationsList);
      }
      if (typeof d.experienceYears === 'number') setExperienceYears(d.experienceYears);
      if (typeof d.onlineExperienceYears === 'number') setOnlineExperienceYears(d.onlineExperienceYears);
      if (typeof d.experienceDescription === 'string') {
        setExperienceDescription(d.experienceDescription);
      }
      if (Array.isArray(d.languages) && d.languages.length > 0) setLanguages(d.languages);
      if (Array.isArray(d.availabilitySlots) && d.availabilitySlots.length > 0) {
        setAvailabilitySlots(d.availabilitySlots);
      }
      if (Array.isArray(d.availableDurations) && d.availableDurations.length > 0) {
        setAvailableDurations(d.availableDurations);
      }
      if (typeof d.defaultHourlyRate === 'number') setDefaultHourlyRate(d.defaultHourlyRate);
      if (d.currency === 'USD' || d.currency === 'PKR') setCurrency(d.currency);
      if (typeof d.bio === 'string') setBio(d.bio);
      setDraftNotice(
        'Saved application draft restored (re-enter password in Step 1 before final submission).'
      );
    } catch {
      // Ignore malformed draft
    }
  }, []);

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

  function saveDraftToLocalStorage(showToast = true) {
    try {
      const safeQuals = qualificationsList.map((q) => ({
        ...q,
        // Avoid filling localStorage quota with large PDFs; keep metadata & small images
        certificateDataUrl:
          q.certificateDataUrl && q.certificateDataUrl.length <= 120_000
            ? q.certificateDataUrl
            : undefined,
      }));
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          firstName,
          lastName,
          email,
          countryCode: selectedCountry.code,
          timezone,
          timezoneCustomized,
          whatsappCallingCode,
          whatsappNumber,
          preferredLanguage,
          specializations,
          qualificationsList: safeQuals,
          experienceYears,
          onlineExperienceYears,
          experienceDescription,
          languages,
          availabilitySlots,
          availableDurations,
          defaultHourlyRate,
          currency,
          bio,
          savedAt: new Date().toISOString(),
        })
      );
      if (showToast) {
        setDraftNotice(
          'Registration progress saved locally on this device. You can safely continue later.'
        );
      }
    } catch {
      if (showToast) {
        setDraftNotice('Draft could not be stored in browser storage (file attachment may exceed quota).');
      }
    }
  }

  function clearSavedDraft() {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setDraftNotice(null);
  }

  // Step 1 Validation
  const step1Errors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!firstName.trim()) errs.firstName = 'First name is required.';
    if (!lastName.trim()) errs.lastName = 'Last name is required.';
    if (!email.trim()) {
      errs.email = 'Gmail or email address is required.';
    } else if (!validateEmailAddress(email)) {
      errs.email = 'Enter a valid email address (e.g. teacher@gmail.com).';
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
    if (!waValidation.valid) {
      errs.whatsapp = waValidation.error || 'Enter a valid WhatsApp number.';
    }
    return errs;
  }, [selectedCountry, timezone, waValidation]);

  const isStep2Valid = Object.keys(step2Errors).length === 0;

  // Step 3 Validation
  const validAvailabilitySlots = useMemo(
    () => availabilitySlots.filter((s) => s.dayOfWeek && s.startTime && s.endTime && s.startTime < s.endTime),
    [availabilitySlots]
  );

  const step3Errors = useMemo(() => {
    const base = validateTeacherStep3Profile({
      specializationsCount: specializations.length,
      qualifications: qualificationsList,
      experienceYears,
      onlineExperienceYears,
      languagesCount: languages.length,
      availabilityCount: validAvailabilitySlots.length,
      availableDurationsCount: availableDurations.length,
      defaultHourlyRate,
      bio,
    });
    if (availabilitySlots.some((s) => s.startTime >= s.endTime)) {
      base.availability = 'Each availability slot must have an end time later than its start time.';
    }
    return base;
  }, [
    specializations.length,
    qualificationsList,
    experienceYears,
    onlineExperienceYears,
    languages.length,
    validAvailabilitySlots.length,
    availabilitySlots,
    availableDurations.length,
    defaultHourlyRate,
    bio,
  ]);

  const isStep3Valid = Object.keys(step3Errors).length === 0;

  function selectCountry(countryMeta: CountryMetadata) {
    setSelectedCountry(countryMeta);
    setCountryMenuOpen(false);
    setCountrySearch('');
    setWhatsappCallingCode(countryMeta.callingCode);
    if (!timezoneCustomized) {
      setTimezone(countryMeta.defaultTimezone);
      setAvailabilitySlots((prev) =>
        prev.map((slot) => ({ ...slot, timezone: countryMeta.defaultTimezone }))
      );
    }
  }

  function goToStep(target: 1 | 2 | 3 | 4) {
    if (submittedUser) return;
    if (target <= maxReachedStep) {
      setSubmitError(null);
      setStep(target);
    }
  }

  function handleStep1Continue(e: React.FormEvent) {
    e.preventDefault();
    setStep1Attempted(true);
    if (!isStep1Valid) return;
    saveDraftToLocalStorage(false);
    setStep(2);
    setMaxReachedStep((prev) => (prev < 2 ? 2 : prev));
  }

  function handleStep2Continue(e: React.FormEvent) {
    e.preventDefault();
    setStep2Attempted(true);
    if (!isStep2Valid) return;
    saveDraftToLocalStorage(false);
    setStep(3);
    setMaxReachedStep((prev) => (prev < 3 ? 3 : prev));
  }

  function handleStep3Continue(e: React.FormEvent) {
    e.preventDefault();
    setStep3Attempted(true);
    if (!isStep3Valid) return;
    saveDraftToLocalStorage(false);
    setStep(4);
    setMaxReachedStep(4);
  }

  function toggleSpecialization(label: string) {
    setSpecializations((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }

  function toggleLanguage(lang: string) {
    setLanguages((prev) =>
      prev.includes(lang) ? prev.filter((item) => item !== lang) : [...prev, lang]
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

  function addQualification() {
    setQualificationsList((prev) => [
      ...prev,
      createEmptyQualification(prev.length + 1),
    ]);
  }

  function removeQualification(id: string) {
    setQualificationsList((prev) => (prev.length > 1 ? prev.filter((q) => q.id !== id) : prev));
  }

  function handleCertificateUpload(qualId: string, file: File | null) {
    setCertUploadError(null);
    if (!file) return;
    const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setCertUploadError('Certificates must be PDF, PNG, JPG, or WEBP.');
      return;
    }
    if (file.size > 320 * 1024) {
      setCertUploadError('Certificate file must be 320 KB or smaller.');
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
      const exists = prev.some((s) => s.dayOfWeek === day);
      if (exists) {
        return prev.filter((s) => s.dayOfWeek !== day);
      }
      return [
        ...prev,
        { dayOfWeek: day, startTime: '17:00', endTime: '20:00', timezone },
      ];
    });
  }

  function addAvailabilitySlot() {
    const unused =
      SCHEDULE_DAYS.find((d) => !availabilitySlots.some((s) => s.dayOfWeek === d)) ||
      'Saturday';
    setAvailabilitySlots((prev) => [
      ...prev,
      { dayOfWeek: unused, startTime: '18:00', endTime: '21:00', timezone },
    ]);
  }

  function updateAvailabilitySlot(
    idx: number,
    patch: Partial<TeacherAvailabilitySlotInput>
  ) {
    setAvailabilitySlots((prev) =>
      prev.map((slot, i) => (i === idx ? { ...slot, ...patch, timezone } : slot))
    );
  }

  function removeAvailabilitySlot(idx: number) {
    setAvailabilitySlots((prev) => prev.filter((_, i) => i !== idx));
  }

  function toggleDuration(min: number) {
    setAvailableDurations((prev) => {
      if (prev.includes(min)) {
        return prev.length > 1 ? prev.filter((d) => d !== min) : prev;
      }
      return [...prev, min].sort((a, b) => a - b);
    });
  }

  async function handleSubmitApplication() {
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
    if (!isStep3Valid) {
      setStep3Attempted(true);
      setStep(3);
      return;
    }

    setSubmitting(true);
    try {
      const cleanQuals = qualificationsList.filter((q) => q.qualificationName.trim().length > 0);
      const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            role: 'teacher',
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
            whatsappCallingCode: waValidation.normalizedCallingCode,
            whatsappNumber: waValidation.normalizedLocal,
            whatsapp: waValidation.normalized,
            teachingSpecializations: specializations,
            qualificationsList: cleanQuals,
            experienceYears,
            onlineExperienceYears,
            experienceDescription: experienceDescription.trim(),
            languages,
            availability: validAvailabilitySlots.map((s) => ({
              ...s,
              timezone,
            })),
            availableDurations,
            defaultHourlyRate,
            currency,
            bio: bio.trim(),
          }),
        }
      );

      clearSavedDraft();
      setSessionToken(res.sessionToken ?? null);
      setSubmittedUser(res.user);
    } catch (err) {
      const msg = (err as Error).message || 'Unable to submit your teacher application.';
      setSubmitError(msg);
      if (msg.toLowerCase().includes('already exists')) {
        setStep1Attempted(true);
        setStep(1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  // Final Confirmation Screen after successful submission
  if (submittedUser) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 sm:p-8 text-center dark:border-emerald-800 dark:bg-emerald-950/30">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-800 text-white">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            Status: Pending Review ({submittedUser.accountStatus})
          </p>
          <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
            Teacher Application Submitted
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-stone-600 dark:text-stone-300">
            JazakAllah Khair, <strong>{submittedUser.fullName}</strong>. Your application under{' '}
            <strong>{submittedUser.email}</strong> has been received and queued for Academy
            Administration verification.
          </p>

          <div className="mx-auto mt-5 max-w-lg rounded-xl border border-stone-200 bg-white p-4 text-left text-xs space-y-2 dark:border-emerald-900 dark:bg-[#0B1210]">
            <p className="font-semibold text-stone-900 dark:text-stone-100">
              What happens next:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-stone-600 dark:text-stone-300">
              <li>
                Academy Administration reviews your qualifications, subjects ({specializations.slice(0, 3).join(', ')}), and availability.
              </li>
              <li>
                You can open your Teacher Workspace now to track application status or update your profile & availability in Account Settings.
              </li>
              <li>
                Public teacher listing, student assignments, and classroom billing unlock once Administration activates your account.
              </li>
            </ul>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() =>
                onSuccess(
                  submittedUser,
                  `Application submitted! Your teacher account (${submittedUser.email}) is currently Pending Admin Review.`
                )
              }
              className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Open Teacher Workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedDaysSet = new Set(availabilitySlots.map((s) => s.dayOfWeek));
  const quranCatalog = TEACHER_SPECIALIZATION_CATALOG.filter(
    (c) => c.category === 'Quran & Islamic Studies'
  );
  const urduCatalog = TEACHER_SPECIALIZATION_CATALOG.filter(
    (c) => c.category === 'Urdu Language'
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
          Teacher Application · Step {step} of 4
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
          Apply as a Qualified Teacher
        </h1>
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Complete your account setup, contact & time zone, qualifications, and weekly teaching availability in four guided steps.
        </p>
      </div>

      {/* Step Progress Indicator */}
      <nav aria-label="Teacher registration steps" className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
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
              className={`group flex flex-col items-start rounded-xl border p-2.5 sm:p-3 text-left transition min-w-0 ${
                isCurrent
                  ? 'border-emerald-700 bg-emerald-50/80 dark:border-emerald-500 dark:bg-emerald-950/50'
                  : isCompleted
                    ? 'border-emerald-300 bg-white hover:border-emerald-500 dark:border-emerald-800 dark:bg-[#0B1210]'
                    : 'border-stone-200 bg-stone-50/70 opacity-70 dark:border-emerald-950 dark:bg-[#0B1210]/60'
              } ${isClickable ? 'cursor-pointer' : 'cursor-not-allowed'}`}
            >
              <div className="flex items-center gap-1.5 w-full">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    isCurrent
                      ? 'bg-emerald-800 text-white'
                      : isCompleted
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-200 text-stone-600 dark:bg-emerald-950 dark:text-stone-400'
                  }`}
                >
                  {isCompleted ? <Check className="h-3 w-3" /> : item.id}
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 hidden sm:inline">
                  Step {item.id}
                </span>
              </div>
              <span className="mt-1.5 w-full truncate text-[11px] sm:text-xs font-semibold text-stone-800 dark:text-stone-100">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {draftNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <span>{draftNotice}</span>
          <button
            type="button"
            onClick={clearSavedDraft}
            className="font-semibold underline hover:no-underline"
          >
            Clear Draft
          </button>
        </div>
      )}

      {submitError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {submitError}
        </div>
      )}

      {/* STEP 1 — Account Information */}
      {step === 1 && (
        <form onSubmit={handleStep1Continue} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="t-reg-first-name"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                First Name *
              </label>
              <input
                id="t-reg-first-name"
                type="text"
                autoComplete="given-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="e.g. Hafiz Salman"
                className="mt-1 w-full min-h-[44px] rounded-lg border border-stone-300 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              {step1Attempted && step1Errors.firstName && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {step1Errors.firstName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="t-reg-last-name"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Last Name *
              </label>
              <input
                id="t-reg-last-name"
                type="text"
                autoComplete="family-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="e.g. Qureshi"
                className="mt-1 w-full min-h-[44px] rounded-lg border border-stone-300 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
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
              htmlFor="t-reg-email"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Gmail / Email Address *
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="t-reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@gmail.com"
                className="w-full min-h-[44px] rounded-lg border border-stone-300 pl-9 pr-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
              Used for login, application review updates, and verified account notifications.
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
                htmlFor="t-reg-password"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Password (min 6 characters) *
              </label>
              <div className="relative mt-1">
                <input
                  id="t-reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
                  className="w-full min-h-[44px] rounded-lg border border-stone-300 pl-3 pr-10 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-emerald-950"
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
                htmlFor="t-reg-confirm-password"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Confirm Password *
              </label>
              <div className="relative mt-1">
                <input
                  id="t-reg-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[44px] rounded-lg border border-stone-300 pl-3 pr-10 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-emerald-950"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {confirmPassword.length > 0 && confirmPassword === password && (
                <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                  Passwords match.
                </p>
              )}
              {step1Attempted && step1Errors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {step1Errors.confirmPassword}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onSwitchToLogin}
                className="text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
              >
                Already registered? Sign in
              </button>
              <button
                type="button"
                onClick={() => saveDraftToLocalStorage(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Continue to Location & Contact
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 2 — Country, Time Zone & Contact Information */}
      {step === 2 && (
        <form onSubmit={handleStep2Continue} noValidate className="space-y-4">
          {/* Read-only Step 1 Email confirmation */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 dark:border-emerald-900 dark:bg-[#0B1210]">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                Notification & Login Email (from Step 1)
              </p>
              <p className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                {email.trim().toLowerCase()}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-white dark:border-emerald-800 dark:text-stone-200"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Email
            </button>
          </div>

          {/* Searchable Country Picker */}
          <div ref={countryDropdownRef} className="relative">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Country of Residence *
            </label>
            <button
              type="button"
              aria-expanded={countryMenuOpen}
              onClick={() => setCountryMenuOpen((o) => !o)}
              className="mt-1 flex w-full min-h-[44px] items-center justify-between rounded-lg border border-stone-300 bg-white px-3 py-2 text-left text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
            >
              <span className="flex items-center gap-2 truncate">
                <span className="text-base leading-none">{selectedCountry.flag}</span>
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {selectedCountry.name}
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  ({selectedCountry.callingCode} · {selectedCountry.defaultTimezone})
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-stone-500" />
            </button>

            {countryMenuOpen && (
              <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-stone-200 bg-white shadow-xl dark:border-emerald-800 dark:bg-[#101C18]">
                <div className="border-b border-stone-200 p-2 dark:border-emerald-900">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder="Search country or calling code (+92, UK, Saudi)..."
                      className="w-full rounded-lg border border-stone-200 bg-stone-50 pl-8 pr-3 py-1.5 text-xs focus:border-emerald-700 focus:outline-none dark:border-emerald-900 dark:bg-[#0B1210]"
                      autoFocus
                    />
                  </div>
                </div>
                <ul className="max-h-56 overflow-y-auto p-1 text-xs">
                  {filteredCountries.map((c) => (
                    <li key={c.code}>
                      <button
                        type="button"
                        onClick={() => selectCountry(c)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/60 ${
                          c.code === selectedCountry.code
                            ? 'bg-emerald-50 font-semibold dark:bg-emerald-950/60'
                            : ''
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="text-base">{c.flag}</span>
                          <span>{c.name}</span>
                        </span>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400">
                          {c.callingCode} · {c.defaultTimezone}
                        </span>
                      </button>
                    </li>
                  ))}
                  {filteredCountries.length === 0 && (
                    <li className="px-3 py-4 text-center text-stone-500">
                      No matching country found.
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="t-reg-timezone"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Time Zone *
              </label>
              <div className="relative mt-1">
                <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <select
                  id="t-reg-timezone"
                  value={timezone}
                  onChange={(e) => {
                    const nextTz = e.target.value;
                    setTimezone(nextTz);
                    setTimezoneCustomized(true);
                    setAvailabilitySlots((prev) =>
                      prev.map((slot) => ({ ...slot, timezone: nextTz }))
                    );
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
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
              <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                Auto-selected from {selectedCountry.name}; adjust manually if needed.
              </p>
            </div>

            <div>
              <label
                htmlFor="t-reg-language"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Primary Portal Language
              </label>
              <select
                id="t-reg-language"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <option value="English">English</option>
                <option value="Urdu">Urdu</option>
                <option value="Arabic">Arabic</option>
              </select>
            </div>
          </div>

          {/* WhatsApp Calling Code + Local Number */}
          <div>
            <label
              htmlFor="t-reg-wa-number"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              WhatsApp Number (for academy coordination) *
            </label>
            <div className="mt-1 flex gap-2">
              <div className="w-28 shrink-0">
                <input
                  aria-label="WhatsApp country calling code"
                  value={whatsappCallingCode}
                  onChange={(e) => setWhatsappCallingCode(e.target.value)}
                  placeholder="+92"
                  className="w-full min-h-[44px] rounded-lg border border-stone-300 px-3 py-2 text-center font-mono-tabular text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
              <div className="relative flex-1">
                <MessageCircle className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="t-reg-wa-number"
                  type="tel"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="300 1234567"
                  className="w-full min-h-[44px] rounded-lg border border-stone-300 pl-9 pr-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
            </div>
            {step2Attempted && step2Errors.whatsapp && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {step2Errors.whatsapp}
              </p>
            )}
            <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
              Email & WhatsApp notification preferences remain editable anytime inside Teacher Account Settings.
            </p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 dark:border-emerald-900 dark:text-stone-200"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => saveDraftToLocalStorage(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Continue to Teaching Profile
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 3 — Teaching Profile, Qualifications, Languages & Availability */}
      {step === 3 && (
        <form onSubmit={handleStep3Continue} noValidate className="space-y-6">
          {/* 1. Teaching Subjects */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-emerald-900 dark:bg-[#0B1210]">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-800 dark:text-emerald-400" />
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Teaching Subjects *
              </h2>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                Quran & Islamic Studies
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {quranCatalog.map((item) => {
                  const active = specializations.includes(item.label);
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => toggleSpecialization(item.label)}
                      className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : 'border-stone-300 bg-white text-stone-700 hover:border-emerald-600 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                Urdu Language & Literacy
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {urduCatalog.map((item) => {
                  const active = specializations.includes(item.label);
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => toggleSpecialization(item.label)}
                      className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : 'border-stone-300 bg-white text-stone-700 hover:border-emerald-600 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {step3Attempted && step3Errors.subjects && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {step3Errors.subjects}
              </p>
            )}
          </div>

          {/* 2. Qualifications & Certifications */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-emerald-900 dark:bg-[#0B1210]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-800 dark:text-emerald-400" />
                <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  Qualifications & Certifications *
                </h2>
              </div>
              <button
                type="button"
                onClick={addQualification}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Qualification
              </button>
            </div>

            {certUploadError && (
              <p className="text-xs text-red-600 dark:text-red-400">{certUploadError}</p>
            )}

            <div className="space-y-3">
              {qualificationsList.map((qual, idx) => (
                <div
                  key={qual.id}
                  className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-3 dark:border-emerald-900 dark:bg-[#101C18]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                      Credential #{idx + 1}
                    </span>
                    {qualificationsList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeQualification(qual.id)}
                        aria-label={`Remove qualification ${idx + 1}`}
                        className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                        Qualification / Certificate Name *
                      </label>
                      <input
                        value={qual.qualificationName}
                        onChange={(e) =>
                          updateQualification(qual.id, { qualificationName: e.target.value })
                        }
                        placeholder="e.g. Ijazah in Hafs an Asim / Shahadat-ul-Alimiyyah"
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                        Issuing Institution / Madrasah / University *
                      </label>
                      <input
                        value={qual.institution}
                        onChange={(e) =>
                          updateQualification(qual.id, { institution: e.target.value })
                        }
                        placeholder="e.g. Wifaq-ul-Madaris / Jamia Darul Uloom"
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                        Year Completed
                      </label>
                      <input
                        value={qual.yearCompleted}
                        onChange={(e) =>
                          updateQualification(qual.id, { yearCompleted: e.target.value })
                        }
                        placeholder="e.g. 2021"
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                        Grade / Marks / Distinction
                      </label>
                      <input
                        value={qual.gradeOrMarks}
                        onChange={(e) =>
                          updateQualification(qual.id, { gradeOrMarks: e.target.value })
                        }
                        placeholder="e.g. Mumtaz (A+) / 92%"
                        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-emerald-800 dark:text-stone-200 dark:hover:bg-emerald-950/60">
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {qual.certificateFileName
                          ? `Attached: ${qual.certificateFileName}`
                          : 'Attach Certificate (Optional PDF/Image <= 320 KB)'}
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
                    {qual.certificateFileName && (
                      <button
                        type="button"
                        onClick={() =>
                          updateQualification(qual.id, {
                            certificateFileName: undefined,
                            certificateMimeType: undefined,
                            certificateDataUrl: undefined,
                          })
                        }
                        className="text-xs text-red-600 hover:underline"
                      >
                        Remove file
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {step3Attempted && step3Errors.qualifications && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {step3Errors.qualifications}
              </p>
            )}
          </div>

          {/* 3. Teaching Experience & Hourly Pricing */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-emerald-900 dark:bg-[#0B1210]">
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Teaching Experience & Default Hourly Rate
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="t-reg-total-exp"
                  className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300"
                >
                  Total Experience (Years) *
                </label>
                <input
                  id="t-reg-total-exp"
                  type="number"
                  min={0}
                  max={60}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Math.max(0, Number(e.target.value)))}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                />
                {step3Attempted && step3Errors.experienceYears && (
                  <p className="mt-1 text-[11px] text-red-600">{step3Errors.experienceYears}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="t-reg-online-exp"
                  className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300"
                >
                  Online Teaching (Years) *
                </label>
                <input
                  id="t-reg-online-exp"
                  type="number"
                  min={0}
                  max={60}
                  value={onlineExperienceYears}
                  onChange={(e) => setOnlineExperienceYears(Math.max(0, Number(e.target.value)))}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                />
                {step3Attempted && step3Errors.onlineExperienceYears && (
                  <p className="mt-1 text-[11px] text-red-600">
                    {step3Errors.onlineExperienceYears}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="t-reg-rate"
                  className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300"
                >
                  Default Hourly Rate *
                </label>
                <input
                  id="t-reg-rate"
                  type="number"
                  step="0.5"
                  min={1}
                  value={defaultHourlyRate}
                  onChange={(e) => setDefaultHourlyRate(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                />
                {step3Attempted && step3Errors.defaultHourlyRate && (
                  <p className="mt-1 text-[11px] text-red-600">{step3Errors.defaultHourlyRate}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="t-reg-currency"
                  className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300"
                >
                  Rate Currency *
                </label>
                <select
                  id="t-reg-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="PKR">PKR (Rs)</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="t-reg-exp-summary"
                className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300"
              >
                Short Experience Description
              </label>
              <textarea
                id="t-reg-exp-summary"
                rows={2}
                value={experienceDescription}
                onChange={(e) => setExperienceDescription(e.target.value)}
                placeholder="Summarize institutions taught at, student age groups (kids/adults), and Tajweed or Urdu teaching background..."
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
              />
            </div>
          </div>

          {/* 4. Languages Spoken */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-emerald-900 dark:bg-[#0B1210]">
            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-emerald-800 dark:text-emerald-400" />
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Teaching Languages *
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {TEACHER_LANGUAGE_OPTIONS.map((lang) => {
                const active = languages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLanguage(lang)}
                    className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : 'border-stone-300 bg-white text-stone-700 hover:border-emerald-600 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
              {languages
                .filter((l) => !(TEACHER_LANGUAGE_OPTIONS as readonly string[]).includes(l))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => toggleLanguage(custom)}
                    className="min-h-[34px] rounded-lg border border-emerald-800 bg-emerald-800 px-3 py-1 text-xs font-semibold text-white"
                  >
                    {custom} ×
                  </button>
                ))}
            </div>
            <div className="flex gap-2 max-w-xs">
              <input
                value={customLangInput}
                onChange={(e) => setCustomLangInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomLanguage();
                  }
                }}
                placeholder="Add another language..."
                className="flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
              />
              <button
                type="button"
                onClick={addCustomLanguage}
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold hover:bg-white dark:border-emerald-800"
              >
                Add
              </button>
            </div>
            {step3Attempted && step3Errors.languages && (
              <p className="text-xs text-red-600 dark:text-red-400">{step3Errors.languages}</p>
            )}
          </div>

          {/* 5. Weekly Availability & Durations */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-emerald-900 dark:bg-[#0B1210]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                  <Calendar className="h-4 w-4 text-emerald-800 dark:text-emerald-400" />
                  Weekly Class Availability *
                </h2>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Times are recorded in your selected time zone: <strong>{timezone}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={addAvailabilitySlot}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Time Slot
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SCHEDULE_DAYS.map((day) => {
                const active = selectedDaysSet.has(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleAvailabilityDay(day)}
                    className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      active
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : 'border-stone-300 bg-white text-stone-700 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200'
                    }`}
                  >
                    {day.slice(0, 3)}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              {availabilitySlots.map((slot, idx) => (
                <div
                  key={`${slot.dayOfWeek}-${idx}`}
                  className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 rounded-lg border border-stone-200 bg-white p-2.5 dark:border-emerald-900 dark:bg-[#101C18]"
                >
                  <select
                    aria-label={`Availability day ${idx + 1}`}
                    value={slot.dayOfWeek}
                    onChange={(e) =>
                      updateAvailabilitySlot(idx, { dayOfWeek: e.target.value })
                    }
                    className="sm:col-span-4 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                  >
                    {SCHEDULE_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <div className="sm:col-span-3 flex items-center gap-1">
                    <span className="text-[11px] text-stone-500">From</span>
                    <input
                      aria-label={`Start time ${idx + 1}`}
                      type="time"
                      value={slot.startTime}
                      onChange={(e) =>
                        updateAvailabilitySlot(idx, { startTime: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-1">
                    <span className="text-[11px] text-stone-500">To</span>
                    <input
                      aria-label={`End time ${idx + 1}`}
                      type="time"
                      value={slot.endTime}
                      onChange={(e) =>
                        updateAvailabilitySlot(idx, { endTime: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeAvailabilitySlot(idx)}
                      aria-label={`Delete availability slot ${idx + 1}`}
                      className="rounded-lg p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Preferred Class Durations *
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {SCHEDULE_DURATIONS.map((mins) => {
                  const active = availableDurations.includes(mins);
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => toggleDuration(mins)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                        active
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : 'border-stone-300 bg-white text-stone-700 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-200'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {mins} min
                    </button>
                  );
                })}
              </div>
            </div>

            {step3Attempted && step3Errors.availability && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {step3Errors.availability}
              </p>
            )}
          </div>

          {/* 6. Teaching Introduction */}
          <div>
            <label
              htmlFor="t-reg-bio"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Teaching Introduction * ({bio.trim().length} characters)
            </label>
            <textarea
              id="t-reg-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Introduce yourself to parents and students: your Tajweed/Hifz/Urdu teaching style, patience with beginners, and focus on consistent progress..."
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            {step3Attempted && step3Errors.bio && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{step3Errors.bio}</p>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 dark:border-emerald-900 dark:text-stone-200"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => saveDraftToLocalStorage(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Review Application
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 4 — Review & Submit Application */}
      {step === 4 && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-emerald-900 dark:bg-[#0B1210]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                1. Account & Contact Details
              </h2>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Account
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
              <div>
                <span className="text-stone-500">Full Name:</span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {firstName.trim()} {lastName.trim()}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Gmail / Email:</span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {email.trim().toLowerCase()}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Country & Timezone:</span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {selectedCountry.flag} {selectedCountry.name} ({timezone})
                </strong>
              </div>
              <div>
                <span className="text-stone-500">WhatsApp:</span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {waValidation.normalized}
                </strong>{' '}
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="ml-2 text-emerald-800 underline dark:text-emerald-300"
                >
                  Edit
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-emerald-900 dark:bg-[#0B1210]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                2. Subjects, Experience, Qualifications & Availability
              </h2>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Profile
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <span className="text-stone-500">Subjects Taught:</span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {specializations.join(', ')}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Experience & Rate:</span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {experienceYears} yrs total · {onlineExperienceYears} yrs online · Default Rate{' '}
                  {defaultHourlyRate} {currency}/hr
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Languages:</span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {languages.join(', ')}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Qualifications:</span>
                <ul className="mt-1 space-y-1">
                  {qualificationsList
                    .filter((q) => q.qualificationName.trim())
                    .map((q) => (
                      <li
                        key={q.id}
                        className="flex flex-wrap items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-emerald-950 dark:bg-[#101C18]"
                      >
                        <FileText className="h-3.5 w-3.5 text-emerald-700" />
                        <strong>{q.qualificationName}</strong>
                        {q.institution && <span>· {q.institution}</span>}
                        {q.yearCompleted && <span>({q.yearCompleted})</span>}
                        {q.gradeOrMarks && <span className="text-emerald-800 dark:text-emerald-300">[{q.gradeOrMarks}]</span>}
                        {q.certificateFileName && (
                          <span className="text-[11px] text-stone-500">
                            · Cert: {q.certificateFileName}
                          </span>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
              <div>
                <span className="text-stone-500">
                  Availability ({timezone} · {availableDurations.join('/')} min):
                </span>{' '}
                <strong className="text-stone-900 dark:text-stone-100">
                  {validAvailabilitySlots
                    .map((s) => `${s.dayOfWeek} ${s.startTime}–${s.endTime}`)
                    .join(' · ')}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Teaching Introduction:</span>
                <p className="mt-1 rounded-lg border border-stone-200 bg-white p-2.5 text-stone-700 dark:border-emerald-950 dark:bg-[#101C18] dark:text-stone-200">
                  {bio.trim()}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            <strong>Approval Policy:</strong> Submitted applications are created with{' '}
            <strong>Pending Review</strong> status. Teaching privileges, public teacher directory
            visibility, and student bookings activate only after Academy Administration reviews and
            approves your credentials.
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 dark:border-emerald-900 dark:text-stone-200"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Teaching Profile
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitApplication()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? 'Submitting Application...' : 'Submit Teacher Application'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
