import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  type AuthedRequest,
  clearSessionCookie,
  createNotification,
  ensureRoleProfileRow,
  getAuthUserById,
  logAudit,
  logEmail,
  rateLimit,
  requireAuth,
  setSessionCookie,
} from '../auth';
import { db } from '../db';
import { resolveApplicableHourlyRate } from '../../src/shared/financeAndPolicy';
import {
  formatQualificationsSummary,
  getCurrencyInfo,
  mapSpecializationsToCoreSubjectNames,
  resolveCountryDefaults,
  sanitizeSpecializations,
  sanitizeTeacherAvailabilitySlots,
  sanitizeTeacherQualifications,
  SUPPORTED_CURRENCIES,
  validateEmailAddress,
  validateWhatsAppNumber,
} from '../../src/shared/countryData';
import type {
  CurrencyCode,
  PaymentPreference,
  PreferredSchedule,
  TeacherQualificationEntry,
} from '../../src/shared/types';
import {
  computePlatformMembership,
  formatPublicReviewerName,
} from '../../src/shared/teacherProfileStats';

function sanitizePreferredSchedule(raw: unknown, fallbackTz: string): PreferredSchedule | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const skipped = Boolean(obj.skipped);
  const timezone = String(obj.timezone || fallbackTz || 'UTC').trim().slice(0, 80);
  const rawDuration = Number(obj.durationMinutes || 60);
  const durationMinutes = [30, 45, 60, 90].includes(rawDuration) ? rawDuration : 60;
  const notes = String(obj.notes || '').trim().slice(0, 600);
  const rawSlots = Array.isArray(obj.slots) ? obj.slots : [];
  const slots = rawSlots
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({
      day: String((s as Record<string, unknown>).day || '').trim().slice(0, 24),
      time: String((s as Record<string, unknown>).time || '').trim().slice(0, 24),
    }))
    .filter((s) => s.day.length > 0 && s.time.length > 0)
    .slice(0, 21);

  return {
    skipped,
    timezone,
    durationMinutes,
    slots,
    notes,
  };
}

export const publicAndAuthRouter = Router();

publicAndAuthRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

function buildPublicTeachersList(singleTeacherId?: number) {
  const whereIdClause = singleTeacherId ? 'AND t.id = ?' : '';
  const sql = `SELECT t.id, t.user_id, u.full_name, u.avatar_url, u.country, u.timezone,
              u.created_at AS user_created_at, t.created_at AS teacher_created_at,
              t.bio, t.qualifications, t.qualifications_json, t.experience_years,
              t.online_experience_years, t.experience_description, t.languages_json,
              t.teaching_specializations_json,
              t.default_hourly_rate, t.currency, t.available_durations_json, t.is_available
       FROM teachers t
       JOIN users u ON u.id = t.user_id
       WHERE u.account_status = 'active'
         AND (u.role = 'teacher' OR (u.role = 'admin' AND u.can_teach_as_admin = 1))
         ${whereIdClause}
       ORDER BY t.id ASC`;
  const teachers = (
    singleTeacherId ? db.prepare(sql).all(singleTeacherId) : db.prepare(sql).all()
  ) as Record<string, unknown>[];

  const teacherSubjectsStmt = db.prepare(
    `SELECT s.name FROM teacher_subjects ts
     JOIN subjects s ON s.id = ts.subject_id
     WHERE ts.teacher_id = ?`
  );
  const availStmt = db.prepare(
    'SELECT day_of_week, start_time, end_time FROM teacher_availability WHERE teacher_id = ?'
  );
  const ratingStmt = db.prepare(
    'SELECT AVG(rating) AS avg_rating, COUNT(*) AS cnt FROM reviews WHERE teacher_id = ? AND is_approved = 1'
  );
  const classStatsStmt = db.prepare(
    `SELECT COUNT(*) AS completed_classes,
            COUNT(DISTINCT student_id) AS total_students
     FROM class_sessions
     WHERE teacher_id = ?
       AND status = 'Completed'`
  );
  const teacherReviewsStmt = db.prepare(
    `SELECT r.id, r.rating, r.comment, r.created_at,
            su.full_name AS student_name, su.country AS student_country
     FROM reviews r
     JOIN students s ON s.id = r.student_id
     JOIN users su ON su.id = s.user_id
     WHERE r.teacher_id = ? AND r.is_approved = 1
     ORDER BY r.created_at DESC
     LIMIT 25`
  );

  return teachers.map((t) => {
    const tid = Number(t.id);
    const subjRows = teacherSubjectsStmt.all(tid) as { name: string }[];
    const availRows = availStmt.all(tid) as {
      day_of_week: string;
      start_time: string;
      end_time: string;
    }[];
    const ratingRow = ratingStmt.get(tid) as {
      avg_rating: number | null;
      cnt: number;
    };
    const classStatsRow = classStatsStmt.get(tid) as {
      completed_classes: number;
      total_students: number;
    };
    const rawTeacherReviews = teacherReviewsStmt.all(tid) as {
      id: number;
      rating: number;
      comment: string;
      created_at: string;
      student_name: string;
      student_country: string;
    }[];

    let parsedQuals: TeacherQualificationEntry[] = [];
    try {
      const rawQ = JSON.parse(String(t.qualifications_json || '[]'));
      if (Array.isArray(rawQ)) {
        parsedQuals = rawQ.map((q) => ({
          id: String(q.id || ''),
          qualificationName: String(q.qualificationName || ''),
          institution: String(q.institution || ''),
          yearCompleted: String(q.yearCompleted || ''),
          gradeOrMarks: String(q.gradeOrMarks || ''),
          certificateFileName: q.certificateFileName ? String(q.certificateFileName) : undefined,
        }));
      }
    } catch {
      parsedQuals = [];
    }
    let parsedSpecs: string[] = [];
    try {
      const rawS = JSON.parse(String(t.teaching_specializations_json || '[]'));
      if (Array.isArray(rawS)) parsedSpecs = rawS.map((s) => String(s));
    } catch {
      parsedSpecs = [];
    }

    const reviewCount = Number(ratingRow?.cnt || 0);
    const rating =
      reviewCount > 0 && ratingRow?.avg_rating !== null
        ? Number(Number(ratingRow.avg_rating).toFixed(1))
        : null;
    const platformMembership = computePlatformMembership(
      String(t.user_created_at || t.teacher_created_at || '')
    );

    return {
      id: tid,
      userId: Number(t.user_id),
      fullName: String(t.full_name),
      avatarUrl: t.avatar_url ? String(t.avatar_url) : null,
      country: String(t.country),
      timezone: String(t.timezone),
      bio: String(t.bio),
      qualifications: String(t.qualifications),
      qualificationsList: parsedQuals,
      experienceYears: Number(t.experience_years),
      onlineExperienceYears: Number(t.online_experience_years || 0),
      experienceDescription: String(t.experience_description || ''),
      languages: JSON.parse(String(t.languages_json || '[]')),
      subjects: subjRows.map((s) => s.name),
      teachingSpecializations: parsedSpecs.length > 0 ? parsedSpecs : subjRows.map((s) => s.name),
      defaultHourlyRate: Number(t.default_hourly_rate),
      currency: String(t.currency),
      availableDurations: JSON.parse(
        String(t.available_durations_json || '[30,45,60]')
      ),
      availabilitySummary:
        availRows.length > 0
          ? `${availRows.map((a) => a.day_of_week.slice(0, 3)).join(', ')} (${availRows[0].start_time}–${availRows[0].end_time})`
          : 'Flexible hours',
      availabilitySlots: availRows.map((a) => ({
        day: a.day_of_week,
        startTime: a.start_time,
        endTime: a.end_time,
      })),
      isAvailable: Boolean(t.is_available),
      rating,
      reviewCount,
      completedClassesCount: Number(classStatsRow?.completed_classes || 0),
      totalStudentsCount: Number(classStatsRow?.total_students || 0),
      platformJoinedAt: platformMembership.joinedAtIso,
      platformMemberDays: platformMembership.memberDays,
      platformDurationLabel: platformMembership.durationLabel,
      platformExperienceLabel: platformMembership.experienceLabel,
      platformExperienceTier: platformMembership.experienceTier,
      teacherReviews: rawTeacherReviews.map((rev) => ({
        id: Number(rev.id),
        rating: Number(rev.rating),
        comment: String(rev.comment),
        studentName: formatPublicReviewerName(rev.student_name),
        studentCountry: String(rev.student_country || ''),
        createdAt: String(rev.created_at),
      })),
    };
  });
}

publicAndAuthRouter.get('/public/overview', (_req, res) => {
  const settings = db
    .prepare('SELECT * FROM admin_settings WHERE id = 1')
    .get() as Record<string, unknown>;
  const subjects = db
    .prepare('SELECT * FROM subjects ORDER BY sort_order ASC')
    .all() as Record<string, unknown>[];

  const enrichedTeachers = buildPublicTeachersList();

  const reviews = db
    .prepare(
      `SELECT r.id, r.rating, r.comment, r.created_at,
              su.full_name AS student_name, su.country AS student_country,
              tu.full_name AS teacher_name
       FROM reviews r
       JOIN students s ON s.id = r.student_id
       JOIN users su ON su.id = s.user_id
       JOIN teachers t ON t.id = r.teacher_id
       JOIN users tu ON tu.id = t.user_id
       WHERE r.is_approved = 1
       ORDER BY r.created_at DESC
       LIMIT 12`
    )
    .all() as Record<string, unknown>[];

  const faqs = db
    .prepare('SELECT * FROM chatbot_faq ORDER BY sort_order ASC')
    .all();

  res.json({
    settings: {
      academyName: settings.academy_name,
      tagline: settings.tagline,
      trialClassesCount: settings.trial_classes_count,
      minPaymentUsd: settings.min_payment_usd,
      pkrPerUsdRate: settings.pkr_per_usd_rate,
      pkrRateSource: settings.pkr_rate_source,
      pkrRateUpdatedAt: settings.pkr_rate_updated_at,
      paymentWaitingDays: settings.payment_waiting_days,
      withdrawalWaitingDays: settings.withdrawal_waiting_days,
      allowPartialPayments: Boolean(settings.allow_partial_payments),
      safepayEnvironment: settings.safepay_environment,
      safepayConfigured: Boolean(
        process.env.SAFEPAY_API_KEY && process.env.SAFEPAY_SECRET_KEY
      ),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      quranPrimarySource: settings.quran_primary_source,
      quranFallbackSource: settings.quran_fallback_source,
      heroHeadline: settings.hero_headline,
      heroSubheadline: settings.hero_subheadline,
      whatsappContact: settings.whatsapp_contact,
      supportEmail: settings.support_email,
    },
    subjects: subjects.map((s) => ({
      id: Number(s.id),
      name: s.name,
      slug: s.slug,
      description: s.description,
      focusAreas: JSON.parse(String(s.focus_areas_json || '[]')),
    })),
    teachers: enrichedTeachers,
    reviews: reviews.map((r) => ({
      ...r,
      student_name: formatPublicReviewerName(String(r.student_name || '')),
    })),
    faqs,
  });
});

publicAndAuthRouter.get('/public/teachers/:id', (req, res) => {
  const teacherId = Number(req.params.id);
  if (!Number.isInteger(teacherId) || teacherId <= 0) {
    return res.status(400).json({ error: 'Invalid teacher ID.' });
  }
  const list = buildPublicTeachersList(teacherId);
  if (list.length === 0) {
    return res.status(404).json({ error: 'Teacher profile not found.' });
  }
  res.json({ teacher: list[0] });
});

// Visitor booking WITHOUT automatic account creation
publicAndAuthRouter.post(
  '/public/bookings',
  rateLimit(20, 60_000),
  (req, res) => {
    const {
      studentName,
      guardianName,
      email,
      whatsapp,
      country,
      subjectId,
      preferredTeacherId,
      preferredDays,
      preferredTime,
      timezone,
      durationMinutes,
      notes,
    } = req.body ?? {};

    if (
      !studentName ||
      !email ||
      !whatsapp ||
      !country ||
      !subjectId ||
      !preferredDays ||
      !preferredTime ||
      !timezone
    ) {
      return res
        .status(400)
        .json({ error: 'Please complete all required booking fields.' });
    }

    const emailTrimmed = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const duration = Number(durationMinutes || 60);
    if (![30, 45, 60, 90].includes(duration)) {
      return res.status(400).json({ error: 'Invalid class duration selected.' });
    }

    let agreedRate: number | null = null;
    let currency: CurrencyCode | null = null;
    if (preferredTeacherId) {
      const teacher = db
        .prepare(
          `SELECT t.id, t.default_hourly_rate, t.currency
           FROM teachers t
           JOIN users u ON u.id = t.user_id
           WHERE t.id = ?
             AND u.account_status = 'active'
             AND (u.role = 'teacher' OR (u.role = 'admin' AND u.can_teach_as_admin = 1))`
        )
        .get(Number(preferredTeacherId)) as
        | { id: number; default_hourly_rate: number; currency: CurrencyCode }
        | undefined;
      if (!teacher) {
        return res.status(400).json({ error: 'Selected teacher is not active or does not exist.' });
      }
      agreedRate = teacher.default_hourly_rate;
      currency = teacher.currency;
    }

    const bookingCode = `IQA-BK-${new Date().getFullYear()}-${crypto
      .randomInt(1000, 9999)
      .toString()}`;

    const info = db
      .prepare(
        `INSERT INTO bookings (
          booking_code, student_name, guardian_name, email, whatsapp, country,
          subject_id, preferred_teacher_id, preferred_days, preferred_time, timezone,
          duration_minutes, notes, agreed_hourly_rate, currency, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`
      )
      .run(
        bookingCode,
        String(studentName).trim(),
        guardianName ? String(guardianName).trim() : null,
        emailTrimmed,
        String(whatsapp).trim(),
        String(country).trim(),
        Number(subjectId),
        preferredTeacherId ? Number(preferredTeacherId) : null,
        String(preferredDays).trim(),
        String(preferredTime).trim(),
        String(timezone).trim(),
        duration,
        notes ? String(notes).trim() : '',
        agreedRate,
        currency
      );

    logEmail({
      recipientEmail: emailTrimmed,
      subject: `Booking Received (${bookingCode}) — Ishaat Al Quran Academy`,
      bodyPreview: `As-salamu alaykum ${studentName}, your class request (${bookingCode}) has been received and is pending teacher assignment.`,
      dedupeKey: `booking-created-${bookingCode}`,
    });

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin'")
      .all() as { id: number }[];
    for (const admin of admins) {
      createNotification({
        userId: admin.id,
        type: 'booking',
        title: `New Class Booking: ${bookingCode}`,
        body: `${studentName} (${country}) requested ${preferredDays} at ${preferredTime} (${timezone}).`,
        link: 'dashboard',
      });
    }

    res.status(201).json({
      bookingId: Number(info.lastInsertRowid),
      bookingCode,
      status: 'Pending',
      agreedHourlyRate: agreedRate,
      currency,
    });
  }
);

publicAndAuthRouter.get('/public/bookings/lookup', (req, res) => {
  const code = String(req.query.bookingCode || '').trim().toUpperCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!code || !email) {
    return res
      .status(400)
      .json({ error: 'Booking ID and email address are required.' });
  }
  const row = db
    .prepare(
      `SELECT b.booking_code, b.student_name, b.status, b.preferred_days, b.preferred_time,
              b.timezone, b.duration_minutes, b.agreed_hourly_rate, b.currency, b.created_at,
              s.name AS subject_name, tu.full_name AS assigned_teacher_name
       FROM bookings b
       JOIN subjects s ON s.id = b.subject_id
       LEFT JOIN teachers t ON t.id = COALESCE(b.assigned_teacher_id, b.preferred_teacher_id)
       LEFT JOIN users tu ON tu.id = t.user_id
       WHERE UPPER(b.booking_code) = ? AND LOWER(b.email) = ?`
    )
    .get(code, email);

  if (!row) {
    return res.status(404).json({ error: 'No matching booking found.' });
  }
  res.json({ booking: row });
});

publicAndAuthRouter.post(
  '/public/contact',
  rateLimit(10, 60_000),
  (req, res) => {
    const { email, subject, message } = req.body ?? {};
    if (!email || !subject || !message) {
      return res
        .status(400)
        .json({ error: 'Email, subject, and message are required.' });
    }
    const info = db
      .prepare(
        'INSERT INTO support_tickets (user_id, email, subject, message) VALUES (?, ?, ?, ?)'
      )
      .run(
        (req as AuthedRequest).authUser?.id ?? null,
        String(email).trim(),
        String(subject).trim(),
        String(message).trim()
      );
    res.status(201).json({ ticketId: Number(info.lastInsertRowid) });
  }
);

// Auth: Register strictly Student or Teacher only
publicAndAuthRouter.post(
  '/auth/register',
  rateLimit(15, 60_000),
  (req, res) => {
    const {
      role,
      firstName,
      lastName,
      fullName,
      email,
      password,
      confirmPassword,
      country,
      countryCode,
      timezone,
      preferredLanguage,
      preferredCurrency,
      whatsapp,
      whatsappCallingCode,
      whatsappNumber,
      guardianName,
      bookingCode,
      preferredSchedule,
      paymentPreference,
      bio,
      qualifications,
      qualificationsList,
      experienceYears,
      onlineExperienceYears,
      experienceDescription,
      languages,
      teachingSpecializations,
      availability,
      availabilitySlots,
      availableDurations,
      defaultHourlyRate,
      currency,
      subjectIds,
    } = req.body ?? {};

    if (role !== 'student' && role !== 'teacher') {
      return res.status(403).json({
        error: 'Only Student and Teacher registrations are permitted publicly.',
      });
    }

    const cleanFirst = firstName !== undefined ? String(firstName).trim() : '';
    const cleanLast = lastName !== undefined ? String(lastName).trim() : '';
    const computedFullName =
      cleanFirst || cleanLast
        ? `${cleanFirst} ${cleanLast}`.trim()
        : String(fullName || '').trim();

    const nameParts = computedFullName.split(/\s+/).filter(Boolean);
    const resolvedFirstName = cleanFirst || nameParts[0] || '';
    const resolvedLastName =
      cleanLast || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');

    if (
      !computedFullName ||
      !validateEmailAddress(String(email || '')) ||
      !password ||
      String(password).length < 6
    ) {
      return res.status(400).json({
        error: 'Full name, valid email address, and password (min 6 characters) are required.',
      });
    }
    if (confirmPassword !== undefined && String(confirmPassword) !== String(password)) {
      return res.status(400).json({
        error: 'Password and confirmation password do not match.',
      });
    }

    const emailNormalized = String(email).trim().toLowerCase();
    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(emailNormalized);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const countryMeta = resolveCountryDefaults(
      String(countryCode || country || 'Pakistan')
    );
    const resolvedCountryName = country ? String(country).trim() : countryMeta.name;
    const resolvedCountryCode = countryMeta.code;
    const resolvedTimezone = String(timezone || countryMeta.defaultTimezone).trim();
    const resolvedCurrencyCode = (() => {
      const candidate = String(preferredCurrency || countryMeta.localCurrencyCode)
        .trim()
        .toUpperCase();
      return SUPPORTED_CURRENCIES.some((c) => c.code === candidate)
        ? candidate
        : countryMeta.localCurrencyCode;
    })();

    let resolvedCallingCode = String(whatsappCallingCode || countryMeta.callingCode).trim();
    let resolvedWaNumber = String(whatsappNumber || '').trim();
    let resolvedWhatsapp = String(whatsapp || '').trim();

    if (whatsappNumber !== undefined) {
      const waCheck = validateWhatsAppNumber(resolvedCallingCode, resolvedWaNumber);
      if (!waCheck.valid) {
        return res.status(400).json({
          error: waCheck.error || 'Please provide a valid WhatsApp number.',
        });
      }
      resolvedCallingCode = waCheck.normalizedCallingCode;
      resolvedWaNumber = waCheck.normalizedLocal;
      resolvedWhatsapp = waCheck.normalized;
    } else if (resolvedWhatsapp) {
      const match = /^(\+\d{1,4})[\s-]*(.*)$/.exec(resolvedWhatsapp);
      if (match) {
        resolvedCallingCode = match[1];
        resolvedWaNumber = match[2].trim();
      } else {
        resolvedWaNumber = resolvedWhatsapp;
      }
    }

    const resolvedPaymentPref: PaymentPreference =
      paymentPreference === 'online_safepay' ? 'online_safepay' : 'whatsapp_manual';
    const sanitizedSchedule = sanitizePreferredSchedule(
      preferredSchedule,
      resolvedTimezone
    );

    const passwordHash = bcrypt.hashSync(String(password), 10);
    const verificationToken = crypto.randomBytes(20).toString('hex');
    const accountStatus = role === 'teacher' ? 'pending' : 'active';

    const tx = db.prepare('BEGIN');
    const commit = db.prepare('COMMIT');
    const rollback = db.prepare('ROLLBACK');
    tx.run();
    try {
      const userId = Number(
        db
          .prepare(
            `INSERT INTO users (
              email, password_hash, role, full_name, first_name, last_name,
              country, country_code, timezone, preferred_language, preferred_currency,
              whatsapp, whatsapp_calling_code, whatsapp_number,
              email_notifications_enabled, email_verified, verification_token, account_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
          )
          .run(
            emailNormalized,
            passwordHash,
            role,
            computedFullName,
            resolvedFirstName,
            resolvedLastName,
            resolvedCountryName,
            resolvedCountryCode,
            resolvedTimezone,
            String(preferredLanguage || 'English').trim(),
            resolvedCurrencyCode,
            resolvedWhatsapp,
            resolvedCallingCode,
            resolvedWaNumber,
            verificationToken,
            accountStatus
          ).lastInsertRowid
      );

      if (role === 'student') {
        const studentId = Number(
          db
            .prepare(
              `INSERT INTO students (
                user_id, guardian_name, payment_preference, preferred_schedule_json, updated_at
              ) VALUES (?, ?, ?, ?, datetime('now'))`
            )
            .run(
              userId,
              guardianName ? String(guardianName).trim() : null,
              resolvedPaymentPref,
              sanitizedSchedule ? JSON.stringify(sanitizedSchedule) : null
            )
            .lastInsertRowid
        );

        // Link approved visitor booking if provided and email matches
        if (bookingCode) {
          const booking = db
            .prepare(
              `SELECT * FROM bookings
               WHERE UPPER(booking_code) = ? AND LOWER(email) = ? AND status = 'Approved' AND linked_student_id IS NULL`
            )
            .get(String(bookingCode).trim().toUpperCase(), emailNormalized) as
            | Record<string, unknown>
            | undefined;

          if (booking && booking.assigned_teacher_id) {
            db.prepare('UPDATE bookings SET linked_student_id = ? WHERE id = ?').run(
              studentId,
              Number(booking.id)
            );
            db.prepare(
              `INSERT OR IGNORE INTO enrollments (student_id, teacher_id, subject_id, schedule_summary)
               VALUES (?, ?, ?, ?)`
            ).run(
              studentId,
              Number(booking.assigned_teacher_id),
              Number(booking.subject_id),
              `${booking.preferred_days} · ${booking.preferred_time} (${booking.duration_minutes}m)`
            );
          }
        }
      } else {
        const cur: CurrencyCode = currency === 'PKR' ? 'PKR' : 'USD';
        const rate = Math.max(1, Number(defaultHourlyRate || (cur === 'PKR' ? 1000 : 6)));
        const sanitizedQuals = sanitizeTeacherQualifications(qualificationsList);
        const qualsSummary = formatQualificationsSummary(
          sanitizedQuals,
          qualifications ? String(qualifications) : ''
        );
        const totalExp = Math.max(0, Math.round(Number(experienceYears ?? 1)));
        const onlineExp = Math.max(
          0,
          Math.min(totalExp, Math.round(Number(onlineExperienceYears ?? 0)))
        );
        const expDesc = String(experienceDescription || '').trim().slice(0, 1200);
        const cleanedLanguages = Array.isArray(languages)
          ? languages
              .map((l) => String(l || '').trim().slice(0, 40))
              .filter(Boolean)
              .slice(0, 12)
          : [String(preferredLanguage || 'English').trim()];
        if (cleanedLanguages.length === 0) cleanedLanguages.push('English');

        const cleanedSpecs = sanitizeSpecializations(teachingSpecializations);
        const cleanedDurations = Array.isArray(availableDurations)
          ? availableDurations
              .map((d) => Number(d))
              .filter((d) => [30, 45, 60, 90].includes(d))
          : [30, 45, 60];
        const finalDurations = cleanedDurations.length > 0 ? cleanedDurations : [30, 45, 60];

        const teacherId = Number(
          db
            .prepare(
              `INSERT INTO teachers (
                user_id, bio, qualifications, qualifications_json,
                experience_years, online_experience_years, experience_description,
                languages_json, teaching_specializations_json,
                default_hourly_rate, currency, available_durations_json,
                profile_review_status, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', datetime('now'))`
            )
            .run(
              userId,
              String(bio || '').trim().slice(0, 1500),
              qualsSummary,
              JSON.stringify(sanitizedQuals),
              totalExp,
              onlineExp,
              expDesc,
              JSON.stringify(cleanedLanguages),
              JSON.stringify(cleanedSpecs),
              rate,
              cur,
              JSON.stringify(finalDurations)
            ).lastInsertRowid
        );

        // Link core subject IDs from explicit IDs + mapped teaching specializations
        const coreSubjectIds = new Set<number>(
          Array.isArray(subjectIds)
            ? subjectIds.map((s) => Number(s)).filter((n) => Number.isFinite(n) && n > 0)
            : []
        );
        if (cleanedSpecs.length > 0) {
          const coreNames = mapSpecializationsToCoreSubjectNames(cleanedSpecs);
          const findSubj = db.prepare('SELECT id FROM subjects WHERE name = ?');
          for (const cname of coreNames) {
            const row = findSubj.get(cname) as { id: number } | undefined;
            if (row) coreSubjectIds.add(Number(row.id));
          }
        }
        if (coreSubjectIds.size === 0) coreSubjectIds.add(1);
        const linkSubj = db.prepare(
          'INSERT OR IGNORE INTO teacher_subjects (teacher_id, subject_id) VALUES (?, ?)'
        );
        for (const sid of coreSubjectIds) {
          linkSubj.run(teacherId, sid);
        }

        const sanitizedSlots = sanitizeTeacherAvailabilitySlots(
          availability ?? availabilitySlots,
          resolvedTimezone
        );
        if (sanitizedSlots.length > 0) {
          const insAvail = db.prepare(
            'INSERT INTO teacher_availability (teacher_id, day_of_week, start_time, end_time, timezone) VALUES (?, ?, ?, ?, ?)'
          );
          for (const slot of sanitizedSlots) {
            insAvail.run(
              teacherId,
              slot.dayOfWeek,
              slot.startTime,
              slot.endTime,
              slot.timezone || resolvedTimezone
            );
          }
        }

        // Notify active academy administrators that a new teacher application awaits review
        const admins = db
          .prepare("SELECT id FROM users WHERE role = 'admin' AND account_status = 'active'")
          .all() as { id: number }[];
        for (const adm of admins) {
          createNotification({
            userId: adm.id,
            type: 'teacher_application',
            title: 'New Teacher Application Pending Review',
            body: `${computedFullName} (${resolvedCountryName}) submitted a teacher application for ${cleanedSpecs.slice(0, 3).join(', ') || 'Quran teaching'}.`,
            link: 'dashboard',
          });
        }
      }

      logEmail({
        recipientEmail: emailNormalized,
        subject:
          role === 'teacher'
            ? 'Teacher Application Received (Pending Review) — Ishaat Al Quran Academy'
            : 'Welcome & verify your email — Ishaat Al Quran Academy',
        bodyPreview:
          role === 'teacher'
            ? `Teacher application submitted for ${computedFullName}. Status: Pending Review. Verification code: ${verificationToken}`
            : `Account created for ${computedFullName}. Verification code: ${verificationToken}`,
        dedupeKey: `verify-${userId}`,
      });

      logAudit({
        actorUserId: userId,
        actorRole: role,
        action: role === 'student' ? 'student_registered' : 'teacher_application_submitted',
        entityType: 'user',
        entityId: userId,
        details: {
          countryCode: resolvedCountryCode,
          timezone: resolvedTimezone,
          preferredCurrency: resolvedCurrencyCode,
          accountStatus,
          paymentPreference: role === 'student' ? resolvedPaymentPref : undefined,
        },
      });

      commit.run();
      const sessionToken = setSessionCookie(res, userId, role, req);
      const authUser = getAuthUserById(userId, role);
      res.status(201).json({
        user: authUser,
        sessionToken,
        verificationTokenPreview: verificationToken,
      });
    } catch (err) {
      rollback.run();
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

publicAndAuthRouter.post('/auth/login', rateLimit(60, 60_000), (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const row = db
    .prepare('SELECT id, password_hash, role, can_teach_as_admin, account_status FROM users WHERE email = ?')
    .get(String(email).trim().toLowerCase()) as
    | {
        id: number;
        password_hash: string;
        role: 'student' | 'teacher' | 'admin';
        can_teach_as_admin: number;
        account_status: string;
      }
    | undefined;

  if (!row || !bcrypt.compareSync(String(password), row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (row.account_status === 'suspended') {
    return res.status(403).json({ error: 'Account is suspended. Contact academy administration.' });
  }

  ensureRoleProfileRow(row.id, row.role, Boolean(row.can_teach_as_admin));
  const sessionToken = setSessionCookie(res, row.id, row.role, req);
  const authUser = getAuthUserById(row.id, row.role);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ user: authUser, sessionToken });
});

publicAndAuthRouter.post('/auth/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

publicAndAuthRouter.get('/auth/me', (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ user: req.authUser ?? null });
});

publicAndAuthRouter.post('/auth/verify-email', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE users SET email_verified = 1, verification_token = NULL WHERE id = ?').run(
    req.authUser!.id
  );
  res.json({ user: getAuthUserById(req.authUser!.id, req.authUser!.activeMode) });
});

publicAndAuthRouter.post('/auth/forgot-password', rateLimit(10, 60_000), (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
    | { id: number }
    | undefined;
  if (user) {
    const token = crypto.randomBytes(16).toString('hex');
    const expires = new Date(Date.now() + 3600_000).toISOString();
    db.prepare('UPDATE users SET reset_token = ?, reset_expires_at = ? WHERE id = ?').run(
      token,
      expires,
      user.id
    );
    logEmail({
      recipientEmail: email,
      subject: 'Password Reset Request — Ishaat Al Quran Academy',
      bodyPreview: `Your password reset token is: ${token}`,
    });
  }
  res.json({
    message:
      'If an account exists for that email, a password reset link has been logged/sent.',
  });
});

publicAndAuthRouter.post('/auth/reset-password', (req, res) => {
  const { token, newPassword } = req.body ?? {};
  if (!token || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Valid reset token and password (min 6 chars) required.' });
  }
  const user = db
    .prepare('SELECT id, reset_expires_at FROM users WHERE reset_token = ?')
    .get(String(token)) as { id: number; reset_expires_at: string } | undefined;
  if (!user || new Date(user.reset_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Reset token is invalid or expired.' });
  }
  const hash = bcrypt.hashSync(String(newPassword), 10);
  db.prepare(
    'UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires_at = NULL WHERE id = ?'
  ).run(hash, user.id);
  res.json({ ok: true });
});

publicAndAuthRouter.patch('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const {
    firstName,
    lastName,
    fullName,
    country,
    countryCode,
    timezone,
    preferredLanguage,
    preferredCurrency,
    whatsappCallingCode,
    whatsappNumber,
    whatsapp,
    emailNotificationsEnabled,
    paymentPreference,
    preferredSchedule,
    guardianName,
    email: attemptedEmail,
  } = req.body ?? {};

  if (
    attemptedEmail !== undefined &&
    String(attemptedEmail).trim().toLowerCase() !== req.authUser!.email.toLowerCase()
  ) {
    return res.status(400).json({
      error:
        'Primary email cannot be changed directly. Use the verified email change flow with password confirmation.',
    });
  }

  let nextFirst: string | null =
    firstName !== undefined ? String(firstName).trim() : null;
  let nextLast: string | null =
    lastName !== undefined ? String(lastName).trim() : null;
  let nextFull: string | null =
    fullName !== undefined ? String(fullName).trim() : null;

  if ((nextFirst !== null || nextLast !== null) && !nextFull) {
    const f = nextFirst ?? req.authUser!.firstName ?? '';
    const l = nextLast ?? req.authUser!.lastName ?? '';
    nextFull = `${f} ${l}`.trim() || req.authUser!.fullName;
  } else if (nextFull && nextFirst === null && nextLast === null) {
    const parts = nextFull.split(/\s+/).filter(Boolean);
    nextFirst = parts[0] || '';
    nextLast = parts.length > 1 ? parts.slice(1).join(' ') : '';
  }

  let nextCountryCode: string | null = null;
  let nextCountryName: string | null = country ? String(country).trim() : null;
  if (countryCode || country) {
    const meta = resolveCountryDefaults(String(countryCode || country));
    nextCountryCode = meta.code;
    if (!nextCountryName) nextCountryName = meta.name;
  }

  let nextCurrency: string | null = null;
  if (preferredCurrency !== undefined) {
    const code = String(preferredCurrency).trim().toUpperCase();
    if (!SUPPORTED_CURRENCIES.some((c) => c.code === code)) {
      return res.status(400).json({ error: 'Unsupported currency preference.' });
    }
    nextCurrency = getCurrencyInfo(code).code;
  }

  let nextCallingCode: string | null =
    whatsappCallingCode !== undefined ? String(whatsappCallingCode).trim() : null;
  let nextWaNumber: string | null =
    whatsappNumber !== undefined ? String(whatsappNumber).trim() : null;
  let nextWhatsapp: string | null =
    whatsapp !== undefined ? String(whatsapp).trim() : null;

  if (whatsappNumber !== undefined || whatsappCallingCode !== undefined) {
    const codeToCheck =
      nextCallingCode ?? req.authUser!.whatsappCallingCode ?? '+92';
    const numToCheck = nextWaNumber ?? req.authUser!.whatsappNumber ?? '';
    const check = validateWhatsAppNumber(codeToCheck, numToCheck);
    if (!check.valid) {
      return res.status(400).json({ error: check.error || 'Invalid WhatsApp number.' });
    }
    nextCallingCode = check.normalizedCallingCode;
    nextWaNumber = check.normalizedLocal;
    nextWhatsapp = check.normalized;
  }

  const nextNotif =
    emailNotificationsEnabled !== undefined
      ? emailNotificationsEnabled
        ? 1
        : 0
      : null;

  if (
    paymentPreference !== undefined &&
    paymentPreference !== 'whatsapp_manual' &&
    paymentPreference !== 'online_safepay'
  ) {
    return res.status(400).json({ error: 'Invalid payment preference option.' });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `UPDATE users
       SET full_name = COALESCE(?, full_name),
           first_name = COALESCE(?, first_name),
           last_name = COALESCE(?, last_name),
           country = COALESCE(?, country),
           country_code = COALESCE(?, country_code),
           timezone = COALESCE(?, timezone),
           preferred_language = COALESCE(?, preferred_language),
           preferred_currency = COALESCE(?, preferred_currency),
           whatsapp = COALESCE(?, whatsapp),
           whatsapp_calling_code = COALESCE(?, whatsapp_calling_code),
           whatsapp_number = COALESCE(?, whatsapp_number),
           email_notifications_enabled = COALESCE(?, email_notifications_enabled),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextFull,
      nextFirst,
      nextLast,
      nextCountryName,
      nextCountryCode,
      timezone ? String(timezone).trim() : null,
      preferredLanguage ? String(preferredLanguage).trim() : null,
      nextCurrency,
      nextWhatsapp,
      nextCallingCode,
      nextWaNumber,
      nextNotif,
      req.authUser!.id
    );

    if (req.authUser!.role === 'student' && req.authUser!.studentId) {
      const sanitizedSched =
        preferredSchedule !== undefined
          ? sanitizePreferredSchedule(
              preferredSchedule,
              timezone ? String(timezone).trim() : req.authUser!.timezone
            )
          : undefined;

      db.prepare(
        `UPDATE students
         SET guardian_name = COALESCE(?, guardian_name),
             payment_preference = COALESCE(?, payment_preference),
             preferred_schedule_json = CASE WHEN ? = 1 THEN ? ELSE preferred_schedule_json END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        guardianName !== undefined ? String(guardianName).trim() : null,
        paymentPreference ?? null,
        sanitizedSched !== undefined ? 1 : 0,
        sanitizedSched !== undefined ? JSON.stringify(sanitizedSched) : null,
        req.authUser!.studentId
      );

      if (
        paymentPreference !== undefined ||
        nextCurrency !== null ||
        sanitizedSched !== undefined
      ) {
        logAudit({
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          action: 'student_preferences_updated',
          entityType: 'student',
          entityId: req.authUser!.studentId,
          details: {
            preferredCurrency: nextCurrency ?? req.authUser!.preferredCurrency,
            paymentPreference: paymentPreference ?? req.authUser!.paymentPreference,
            scheduleUpdated: sanitizedSched !== undefined,
          },
        });
      }
    }

    db.exec('COMMIT;');
    res.json({ user: getAuthUserById(req.authUser!.id, req.authUser!.activeMode) });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

// Secure verified primary email change flow (never alters billing ownership or skips verification)
publicAndAuthRouter.post(
  '/auth/request-email-change',
  requireAuth,
  rateLimit(10, 60_000),
  (req: AuthedRequest, res) => {
    const { newEmail, currentPassword } = req.body ?? {};
    const normalizedNew = String(newEmail || '').trim().toLowerCase();

    if (!validateEmailAddress(normalizedNew)) {
      return res.status(400).json({ error: 'Please enter a valid new email address.' });
    }
    if (normalizedNew === req.authUser!.email.toLowerCase()) {
      return res
        .status(400)
        .json({ error: 'New email address must be different from your current email.' });
    }
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required to change your email.' });
    }

    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(req.authUser!.id) as { password_hash: string };
    if (!bcrypt.compareSync(String(currentPassword), row.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const duplicate = db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(normalizedNew, req.authUser!.id);
    if (duplicate) {
      return res
        .status(409)
        .json({ error: 'Another account is already registered with that email address.' });
    }

    const code = String(crypto.randomInt(100000, 999999));
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();

    db.prepare(
      `UPDATE users
       SET pending_email = ?, email_change_token = ?, email_change_expires_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(normalizedNew, codeHash, expiresAt, req.authUser!.id);

    const settings = db
      .prepare('SELECT email_provider FROM admin_settings WHERE id = 1')
      .get() as { email_provider?: string } | undefined;
    const isSandbox = (settings?.email_provider || 'log') === 'log';

    logEmail({
      recipientEmail: normalizedNew,
      subject: 'Confirm your new primary email — Ishaat Al Quran Academy',
      bodyPreview: `Email change verification code for ${normalizedNew}: ${code} (expires in 30 minutes).`,
    });

    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'email_change_requested',
      entityType: 'user',
      entityId: req.authUser!.id,
      details: { pendingEmail: normalizedNew },
    });

    res.json({
      pendingEmail: normalizedNew,
      expiresAt,
      verificationCodePreview: isSandbox ? code : undefined,
      user: getAuthUserById(req.authUser!.id, req.authUser!.activeMode),
    });
  }
);

publicAndAuthRouter.post(
  '/auth/confirm-email-change',
  requireAuth,
  rateLimit(15, 60_000),
  (req: AuthedRequest, res) => {
    const code = String(req.body?.verificationCode || '').trim();
    if (!code) {
      return res.status(400).json({ error: 'Verification code is required.' });
    }

    const row = db
      .prepare(
        'SELECT email, pending_email, email_change_token, email_change_expires_at FROM users WHERE id = ?'
      )
      .get(req.authUser!.id) as
      | {
          email: string;
          pending_email: string | null;
          email_change_token: string | null;
          email_change_expires_at: string | null;
        }
      | undefined;

    if (!row?.pending_email || !row.email_change_token || !row.email_change_expires_at) {
      return res
        .status(400)
        .json({ error: 'No pending email change request was found. Request a new code first.' });
    }
    if (new Date(row.email_change_expires_at).getTime() < Date.now()) {
      return res
        .status(400)
        .json({ error: 'Verification code has expired. Please request a new email change.' });
    }

    const incomingHash = crypto.createHash('sha256').update(code).digest('hex');
    const a = Buffer.from(incomingHash, 'utf8');
    const b = Buffer.from(row.email_change_token, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(400).json({ error: 'Invalid verification code.' });
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      const duplicate = db
        .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
        .get(row.pending_email, req.authUser!.id);
      if (duplicate) {
        db.exec('ROLLBACK;');
        return res
          .status(409)
          .json({ error: 'That email address was just claimed by another account.' });
      }

      db.prepare(
        `UPDATE users
         SET email = ?, email_verified = 1, pending_email = NULL,
             email_change_token = NULL, email_change_expires_at = NULL,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(row.pending_email, req.authUser!.id);

      logAudit({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: 'primary_email_changed',
        entityType: 'user',
        entityId: req.authUser!.id,
        details: { previousEmail: row.email, newEmail: row.pending_email },
      });

      db.exec('COMMIT;');
      const sessionToken = setSessionCookie(
        res,
        req.authUser!.id,
        req.authUser!.activeMode,
        req
      );
      res.json({
        user: getAuthUserById(req.authUser!.id, req.authUser!.activeMode),
        sessionToken,
      });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

publicAndAuthRouter.post('/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (!currentPassword || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Current password and new password (6+ chars) required.' });
  }
  const row = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(req.authUser!.id) as { password_hash: string };
  if (!bcrypt.compareSync(String(currentPassword), row.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    bcrypt.hashSync(String(newPassword), 10),
    req.authUser!.id
  );
  logAudit({
    actorUserId: req.authUser!.id,
    actorRole: req.authUser!.role,
    action: 'password_changed',
    entityType: 'user',
    entityId: req.authUser!.id,
  });
  res.json({ ok: true });
});

// Admin Mode / Teacher Mode switch for authorized dual-role admin
publicAndAuthRouter.post('/auth/switch-mode', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'admin' || !user.canTeachAsAdmin) {
    return res
      .status(403)
      .json({ error: 'Mode switching is only enabled for authorized Admin+Teacher accounts.' });
  }
  const targetMode = req.body?.mode === 'teacher' ? 'teacher' : 'admin';
  if (targetMode === 'teacher') {
    ensureRoleProfileRow(user.id, 'admin', true);
  }
  const sessionToken = setSessionCookie(res, user.id, targetMode, req);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ user: getAuthUserById(user.id, targetMode), sessionToken });
});

publicAndAuthRouter.post('/student/link-booking', requireAuth, (req: AuthedRequest, res) => {
  if (req.authUser!.role !== 'student' || !req.authUser!.studentId) {
    return res.status(403).json({ error: 'Student account required.' });
  }
  const code = String(req.body?.bookingCode || '').trim().toUpperCase();
  const booking = db
    .prepare(
      `SELECT * FROM bookings
       WHERE UPPER(booking_code) = ? AND LOWER(email) = ? AND status = 'Approved'`
    )
    .get(code, req.authUser!.email.toLowerCase()) as Record<string, unknown> | undefined;

  if (!booking) {
    return res.status(404).json({
      error: 'No approved booking found matching this Booking ID and your account email.',
    });
  }
  db.prepare('UPDATE bookings SET linked_student_id = ? WHERE id = ?').run(
    req.authUser!.studentId,
    Number(booking.id)
  );
  if (booking.assigned_teacher_id) {
    db.prepare(
      `INSERT OR IGNORE INTO enrollments (student_id, teacher_id, subject_id, schedule_summary)
       VALUES (?, ?, ?, ?)`
    ).run(
      req.authUser!.studentId,
      Number(booking.assigned_teacher_id),
      Number(booking.subject_id),
      `${booking.preferred_days} · ${booking.preferred_time}`
    );
  }
  res.json({ linked: true });
});

// Helper used across route modules to compute snapshotted rate for a student+teacher pair
export function getStudentTeacherResolvedRate(studentId: number, teacherId: number) {
  const teacher = db
    .prepare('SELECT default_hourly_rate, currency FROM teachers WHERE id = ?')
    .get(teacherId) as { default_hourly_rate: number; currency: CurrencyCode } | undefined;
  if (!teacher) return null;
  const custom = db
    .prepare(
      'SELECT hourly_rate, currency FROM student_teacher_rates WHERE student_id = ? AND teacher_id = ?'
    )
    .get(studentId, teacherId) as
    | { hourly_rate: number; currency: CurrencyCode }
    | undefined;
  return resolveApplicableHourlyRate({
    teacherDefaultRate: teacher.default_hourly_rate,
    teacherCurrency: teacher.currency,
    individualRate: custom?.hourly_rate ?? null,
    individualCurrency: custom?.currency ?? null,
  });
}
