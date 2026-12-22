import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  Headphones,
  MessageSquare,
  Star,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../api';
import { formatCurrency } from '../shared/financeAndPolicy';
import {
  OFFICIAL_ACADEMY_EMAIL,
  OFFICIAL_ACADEMY_NAME,
  OFFICIAL_ACADEMY_WHATSAPP,
  buildWhatsAppHref,
} from '../shared/teacherProfileStats';
import type { PublicTeacher, SubjectRecord } from '../shared/types';
import type { PublicRoute } from './NavbarAndFooter';
import { TeacherProfileModal } from './TeacherProfileModal';

interface PublicPagesProps {
  route: PublicRoute;
  settings: Record<string, unknown>;
  subjects: SubjectRecord[];
  teachers: PublicTeacher[];
  reviews: {
    id: number;
    rating: number;
    comment: string;
    student_name: string;
    student_country: string;
    teacher_name: string;
  }[];
  faqs: { id: number; question: string; answer: string; language: string }[];
  onNavigate: (r: PublicRoute, teacherId?: number) => void;
}

export const PublicPages: React.FC<PublicPagesProps> = ({
  route,
  settings,
  subjects,
  teachers,
  reviews,
  faqs,
  onNavigate,
}) => {
  const [teacherSearch, setTeacherSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [selectedTeacherModal, setSelectedTeacherModal] =
    useState<PublicTeacher | null>(null);

  // Contact form state
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [contactSent, setContactSent] = useState(false);

  const filteredTeachers = teachers.filter((t) => {
    const matchesSearch =
      !teacherSearch.trim() ||
      t.fullName.toLowerCase().includes(teacherSearch.toLowerCase()) ||
      t.languages.some((l) =>
        l.toLowerCase().includes(teacherSearch.toLowerCase())
      );
    const matchesSubject =
      subjectFilter === 'all' ||
      t.subjects.includes(subjectFilter as SubjectRecord['name']);
    return matchesSearch && matchesSubject;
  });

  if (route === 'home') {
    return (
      <div>
        {/* Hero Section */}
        <section className="islamic-lattice-bg border-b border-stone-200/80 dark:border-emerald-950">
          <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 lg:py-20">
            <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-400">
                  {String(settings.tagline || 'Learn · Recite · Grow')} · {Number(settings.trialClassesCount || 3)} Free Trial Classes
                </p>
                <h1 className="mt-3 font-display text-4xl sm:text-5xl font-bold tracking-tight text-stone-950 dark:text-stone-50 [text-wrap:balance]">
                  {String(
                    settings.heroHeadline ||
                      'Authentic One-on-One Quran Education for Every Household'
                  )}
                </h1>
                <p className="mt-5 text-base sm:text-lg text-stone-600 dark:text-stone-300 leading-relaxed max-w-xl">
                  {String(
                    settings.heroSubheadline ||
                      'Study Noorani Qaida, Tajweed, Nazra, Hifz-ul-Quran, and Islamic Studies with verified teachers. Pay only for completed hourly classes in PKR or USD.'
                  )}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('booking')}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-6 py-3.5 text-sm font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap"
                  >
                    <span>Book {Number(settings.trialClassesCount || 3)} Free Trial Classes</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('quran')}
                    className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-5 py-3.5 text-sm font-semibold text-stone-800 hover:bg-stone-50 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-100 whitespace-nowrap"
                  >
                    <BookOpen className="h-4 w-4 text-emerald-800 dark:text-emerald-400" />
                    <span>Open Holy Quran Reader</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[280px] overflow-hidden rounded-2xl border border-stone-200 bg-emerald-950 dark:border-emerald-900">
                  <img
                    src="/src/assets/images/hero_academy_sanctuary_1797266784070.jpg"
                    alt="Sunlit Quran study room with open Mushaf on carved walnut stand"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* 4-column summary strip directly below hero */}
            <div className="mt-12 grid grid-cols-2 gap-6 border-t border-stone-200/90 pt-8 sm:grid-cols-4 dark:border-emerald-950">
              <div>
                <p className="font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                  5 Subjects
                </p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Qaida, Tajweed, Nazra, Hifz & Islamic Studies
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                  PKR / USD
                </p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Agreed individual hourly rates, no monthly lock-in
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                  114 Surahs
                </p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Indo-Pak & Uthmani Mushaf with audio & sync
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-bold text-emerald-900 dark:text-emerald-300">
                  2 Classrooms
                </p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Dedicated Reading Workspace & Live Video Room
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Five Core Subjects (No course-package pricing!) */}
        <section className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
                Five Structured Quran & Islamic Learning Tracks
              </h2>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 max-w-2xl">
                Subjects organize your books, lessons, homework, and Hifz records. Tuition is calculated strictly from your teacher’s agreed hourly rate and actual completed class hours.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap"
            >
              Explore Curriculum Details
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {subjects.map((sub, idx) => (
              <div
                key={sub.id}
                className={`rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18] ${
                  idx === 3 ? 'lg:col-span-2' : ''
                }`}
              >
                <p className="font-mono-tabular text-xs font-semibold text-amber-700 dark:text-amber-400">
                  0{idx + 1}. Subject Track
                </p>
                <h3 className="mt-2 font-display text-xl font-bold text-stone-900 dark:text-stone-50">
                  {sub.name}
                </h3>
                <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {sub.description}
                </p>
                <p className="mt-4 text-xs text-stone-500 dark:text-stone-400">
                  {sub.focusAreas.join(' · ')}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Find a Teacher Preview */}
        <section className="border-y border-stone-200 bg-white py-16 dark:border-emerald-950 dark:bg-[#0E1815]">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
                  Qualified Quran Teachers
                </h2>
                <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
                  Teachers set transparent default hourly rates in PKR or USD and may arrange individual student rates for special timings or discounts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('teachers')}
                className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap"
              >
                View All Teachers
              </button>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
              {teachers.slice(0, 4).map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col sm:flex-row gap-5 rounded-xl border border-stone-200 bg-[#FAF8F4] p-6 dark:border-emerald-900 dark:bg-[#101C18]"
                >
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-stone-200 bg-emerald-900/10 dark:border-emerald-900">
                    {t.avatarUrl ? (
                      <img
                        src={t.avatarUrl}
                        alt={t.fullName}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-display text-xl font-bold text-emerald-800 dark:text-emerald-300">
                        {t.fullName.charAt(0)}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-lg font-bold text-stone-900 dark:text-stone-50">
                        {t.fullName}
                      </h3>
                      <span className="font-mono-tabular text-sm font-bold text-emerald-800 dark:text-emerald-300">
                        {formatCurrency(t.defaultHourlyRate, t.currency)}/hr
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                      {t.subjects.join(' · ')} · {t.experienceYears} yrs teaching exp · {t.languages.join(', ')}
                    </p>
                    <p className="mt-1 text-xs font-medium text-emerald-900 dark:text-emerald-300 font-mono-tabular">
                      {t.completedClassesCount} completed class{t.completedClassesCount === 1 ? '' : 'es'} · {t.totalStudentsCount} student{t.totalStudentsCount === 1 ? '' : 's'} · {t.platformExperienceLabel}
                    </p>
                    <p className="mt-2.5 text-sm text-stone-600 dark:text-stone-300 line-clamp-2">
                      {t.bio}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs text-stone-600 dark:text-stone-400">
                        <Star
                          className={`h-3.5 w-3.5 ${
                            t.reviewCount > 0 && t.rating !== null
                              ? 'text-amber-600 fill-amber-500'
                              : 'text-stone-400'
                          }`}
                        />
                        {t.reviewCount > 0 && t.rating !== null
                          ? `${t.rating.toFixed(1)} (${t.reviewCount} review${t.reviewCount === 1 ? '' : 's'})`
                          : 'No reviews yet'}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedTeacherModal(t)}
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-white dark:border-emerald-800 dark:text-stone-200"
                        >
                          View Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate('booking', t.id)}
                          className="rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          Book Trial
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Quran Reader Feature Showcase */}
        <section className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-stone-200 dark:border-emerald-900">
                <img
                  src="/src/assets/images/quran_reader_showcase_1797266784708.jpg"
                  alt="Holy Quran manuscript with headphones and study notebook"
                  referrerPolicy="no-referrer"
                  className="w-full h-auto object-cover"
                />
              </div>
            </div>
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-400">
                Public Access · Verified Script & Recitation
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
                Built-In Holy Quran Reader with Audio Highlighting
              </h2>
              <p className="mt-3 text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed">
                Read all 114 Surahs in Indo-Pak or Uthmani script, toggle 15-line Mushaf flow, listen Ayah-by-Ayah with synchronized highlighting, repeat memorization ranges, and enable optional assistive Recitation Feedback.
              </p>
              <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-stone-700 dark:text-stone-300">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  English & Urdu translations
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  Ayah & word-segment sync
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  Bookmarks & personal notes
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  Assistive Recitation Feedback ON/OFF
                </li>
              </ul>
              <button
                type="button"
                onClick={() => onNavigate('quran')}
                className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
              >
                <Headphones className="h-4 w-4" />
                <span>Launch Quran Reader</span>
              </button>
            </div>
          </div>
        </section>

        {/* How Learning & Attendance Billing Works */}
        <section className="border-t border-stone-200 bg-white py-16 dark:border-emerald-950 dark:bg-[#0E1815]">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
              How Attendance-Verified Hourly Learning Works
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-4">
              {[
                {
                  icon: CalendarCheck,
                  title: '01. Book Without Account',
                  body: 'Pick your subject, preferred teacher, and timezone for 3 free trial classes and receive an instant Booking ID.',
                },
                {
                  icon: UserCheck,
                  title: '02. Agree Individual Rate',
                  body: 'Your teacher’s default rate applies unless an individual hourly rate (PKR or USD) is agreed for your schedule.',
                },
                {
                  icon: BookOpen,
                  title: '03. Dual Classrooms',
                  body: 'Meet in the Live Video Classroom and annotate Qaida/Quran pages together in the separate Reading Classroom.',
                },
                {
                  icon: MessageSquare,
                  title: '04. Fair Weekly Safepay',
                  body: 'Only verified completed classes (or unnotified student absences) accrue fees. Pay after 7 days via Safepay.',
                },
              ].map((step) => (
                <div
                  key={step.title}
                  className="rounded-xl border border-stone-200 bg-[#FAF8F4] p-5 dark:border-emerald-900 dark:bg-[#101C18]"
                >
                  <step.icon className="h-5 w-5 text-emerald-800 dark:text-emerald-400" />
                  <h3 className="mt-3 font-display text-base font-bold text-stone-900 dark:text-stone-100">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                    {step.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Reviews & FAQ */}
        <section className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
                Verified Student Feedback
              </h2>
              <div className="mt-5 space-y-4">
                {reviews.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]"
                  >
                    <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                      “{r.comment}”
                    </p>
                    <p className="mt-3 text-xs text-stone-500">
                      {r.student_name} ({r.student_country}) · Teacher: {r.teacher_name} · {r.rating}/5
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
                  Frequently Asked Questions
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
                >
                  All FAQs
                </button>
              </div>
              <div className="mt-5 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white dark:divide-emerald-950 dark:border-emerald-950 dark:bg-[#101C18]">
                {faqs.slice(0, 4).map((f) => (
                  <div key={f.id} className="p-5">
                    <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      {f.question}
                    </h3>
                    <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                      {f.answer}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Teacher Detail Modal */}
        {selectedTeacherModal && (
          <TeacherProfileModal
            teacher={selectedTeacherModal}
            onClose={() => setSelectedTeacherModal(null)}
            onBook={() => {
              const id = selectedTeacherModal.id;
              setSelectedTeacherModal(null);
              onNavigate('booking', id);
            }}
          />
        )}
      </div>
    );
  }

  if (route === 'teachers') {
    return (
      <section className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6">
        <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">
          Find a Quran Teacher
        </h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          Browse verified scholars, view their default hourly rates (PKR or USD), languages, and availability.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <input
            value={teacherSearch}
            onChange={(e) => setTeacherSearch(e.target.value)}
            placeholder="Search by teacher name or language..."
            className="w-full sm:w-72 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm dark:border-emerald-900 dark:bg-[#101C18]"
          />
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm dark:border-emerald-900 dark:bg-[#101C18]"
          >
            <option value="all">All 5 Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {filteredTeachers.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <div className="flex items-start gap-4">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-stone-200 dark:border-emerald-900">
                  {t.avatarUrl ? (
                    <img
                      src={t.avatarUrl}
                      alt={t.fullName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-emerald-900/10 font-display text-lg font-bold text-emerald-800">
                      {t.fullName.charAt(0)}
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-50">
                      {t.fullName}
                    </h2>
                    <span className="font-mono-tabular text-sm font-bold text-emerald-800 dark:text-emerald-300">
                      {formatCurrency(t.defaultHourlyRate, t.currency)}/hr
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    {t.qualifications} · {t.experienceYears} yrs teaching exp · {t.country}
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-300 font-mono-tabular">
                    {t.completedClassesCount} completed class{t.completedClassesCount === 1 ? '' : 'es'} · {t.totalStudentsCount} student{t.totalStudentsCount === 1 ? '' : 's'} ·{' '}
                    {t.reviewCount > 0 && t.rating !== null
                      ? `${t.rating.toFixed(1)} ★ (${t.reviewCount})`
                      : 'No reviews yet'}{' '}
                    · {t.platformExperienceLabel} ({t.platformDurationLabel})
                  </p>
                  <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                    {t.bio}
                  </p>
                  <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">
                    Subjects: {t.subjects.join(' · ')}
                  </p>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    Availability: {t.availabilitySummary} ({t.timezone})
                  </p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTeacherModal(t)}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:border-emerald-800 dark:text-stone-200"
                    >
                      Full Profile & Reviews
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('booking', t.id)}
                      className="rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                    >
                      Book Trial Class
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {selectedTeacherModal && (
          <TeacherProfileModal
            teacher={selectedTeacherModal}
            onClose={() => setSelectedTeacherModal(null)}
            onBook={() => {
              const id = selectedTeacherModal.id;
              setSelectedTeacherModal(null);
              onNavigate('booking', id);
            }}
          />
        )}
      </section>
    );
  }

  if (route === 'courses') {
    return (
      <section className="mx-auto max-w-[1100px] px-4 py-12 sm:px-6">
        <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">
          Courses & Subjects
        </h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          Ishaat Al Quran Academy organizes all learning into five focused subjects. There are no fixed course packages or subscriptions—tuition is strictly hourly based on completed classes.
        </p>

        <div className="mt-8 space-y-5">
          {subjects.map((sub, i) => (
            <div
              key={sub.id}
              className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-stone-900 dark:text-stone-50">
                  0{i + 1}. {sub.name}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('booking')}
                  className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
                >
                  Book a Trial in {sub.name}
                </button>
              </div>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                {sub.description}
              </p>
              <p className="mt-3 text-xs text-stone-500">
                Key modules: {sub.focusAreas.join(' · ')}
              </p>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (route === 'about' || route === 'how-it-works') {
    return (
      <section className="mx-auto max-w-[960px] px-4 py-12 sm:px-6 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">
            {route === 'about'
              ? 'About Ishaat Al Quran Academy'
              : 'How Online Learning & Fair Billing Work'}
          </h1>
          <p className="mt-3 text-base text-stone-600 dark:text-stone-300 leading-relaxed">
            Ishaat Al Quran Academy connects international families with vetted Quran teachers for personal one-on-one instruction across Noorani Qaida, Tajweed, Nazra Quran, Hifz-ul-Quran, and Islamic Studies.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
              Individual Student Hourly Pricing
            </h2>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              Each teacher sets a default rate (PKR or USD) and may assign an individual hourly rate per student for special schedules or discounts. Confirmed classes store an immutable rate snapshot—future rate changes never modify past completed classes.
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
              Verified Attendance Policy
            </h2>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              Both teacher and student attendance are tracked separately using live classroom join logs. Teacher absences never charge students; advance cancellations before start are free; unnotified absences when the teacher attended preserve fair teacher compensation.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (route === 'faq') {
    return (
      <section className="mx-auto max-w-[900px] px-4 py-12 sm:px-6">
        <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">
          Frequently Asked Questions
        </h1>
        <div className="mt-6 space-y-4">
          {faqs.map((f) => (
            <div
              key={f.id}
              className="rounded-xl border border-stone-200 bg-white p-5 dark:border-emerald-950 dark:bg-[#101C18]"
            >
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                {f.question}
              </h2>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                {f.answer}
              </p>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (route === 'contact') {
    const contactWhatsapp = String(
      settings.whatsappContact || OFFICIAL_ACADEMY_WHATSAPP
    );
    const contactSupportEmail = String(
      settings.supportEmail || OFFICIAL_ACADEMY_EMAIL
    );
    const contactAcademyName = String(
      settings.academyName || OFFICIAL_ACADEMY_NAME
    );

    return (
      <section className="mx-auto max-w-[780px] px-4 py-12 sm:px-6">
        <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">
          Contact & Support
        </h1>
        <p className="mt-1 text-sm font-medium text-stone-700 dark:text-stone-300">
          {contactAcademyName}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-stone-600 dark:text-stone-300">
          <span>
            WhatsApp:{' '}
            <a
              href={buildWhatsAppHref(contactWhatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
            >
              {contactWhatsapp}
            </a>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Email:{' '}
            <a
              href={`mailto:${contactSupportEmail}`}
              className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline break-all"
            >
              {contactSupportEmail}
            </a>
          </span>
        </div>
        {contactSent ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-white p-6 dark:border-emerald-800 dark:bg-[#101C18]">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              Support ticket submitted. Academy administration will reply by email.
            </p>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/public/contact', {
                method: 'POST',
                body: JSON.stringify({
                  email: contactEmail,
                  subject: contactSubject,
                  message: contactMsg,
                }),
              });
              setContactSent(true);
            }}
            className="mt-6 space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-emerald-950 dark:bg-[#101C18]"
          >
            <div>
              <label className="block text-xs font-semibold">Email *</label>
              <input
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Subject *</label>
              <input
                required
                value={contactSubject}
                onChange={(e) => setContactSubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Message *</label>
              <textarea
                rows={4}
                required
                value={contactMsg}
                onChange={(e) => setContactMsg(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Send Message
            </button>
          </form>
        )}
      </section>
    );
  }

  // Policy Pages
  const policyTitle: Record<string, string> = {
    privacy: 'Privacy Policy',
    terms: 'Terms and Conditions',
    'refund-policy': 'Refund and Cancellation Policy',
    'fee-policy': 'Fee and Payment Policy',
  };

  return (
    <section className="mx-auto max-w-[900px] px-4 py-12 sm:px-6 space-y-5">
      <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">
        {policyTitle[route] || 'Academy Policy'}
      </h1>
      <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4 text-sm text-stone-700 dark:border-emerald-950 dark:bg-[#101C18] dark:text-stone-300 leading-relaxed">
        <p>
          <strong>1. Hourly Pricing & Individual Student Rates:</strong> Every teacher sets a default hourly rate in PKR or USD and may assign an individual hourly rate per student. Confirmed classes snapshot the applicable rate so past completed fee records are never retroactively altered.
        </p>
        <p>
          <strong>2. Attendance & Absence Policy:</strong> Completed classes are charged as Applicable Hourly Rate × Billable Hours. If the teacher is absent (Case C) or both are absent, the student is never charged and the teacher earns nothing. If the student informs the teacher before the scheduled start time (Case B), the class is marked Student Cancelled in Advance with zero charge and can be rescheduled. If the teacher attends on time with verified evidence and the student is absent without prior notice (Case A), the full scheduled fee applies and the teacher earns their fee.
        </p>
        <p>
          <strong>3. Weekly Safepay Payment Cycle:</strong> Accumulated fees become payable 7 days after your last successful payment once the outstanding balance meets the USD 10 minimum (or configured PKR equivalent). Students pay their full eligible balance through Safepay’s secure checkout.
        </p>
        <p>
          <strong>4. Privacy & Quran Integrity:</strong> Student and teacher private records are strictly isolated by role-based access control. Quranic Arabic text is loaded strictly from verified public Quran sources without alteration.
        </p>
      </div>
    </section>
  );
};

