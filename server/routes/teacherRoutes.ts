import { Router } from 'express';
import {
  type AuthedRequest,
  createNotification,
  ensureRoleProfileRow,
  logAudit,
  requireAuth,
  requireRole,
} from '../auth';
import { db } from '../db';
import {
  evaluateAttendancePolicy,
  evaluateTeacherWithdrawalEligibility,
  hasVerifiedPresenceEvidence,
  resolveApplicableHourlyRate,
} from '../../src/shared/financeAndPolicy';
import {
  formatQualificationsSummary,
  mapSpecializationsToCoreSubjectNames,
  sanitizeSpecializations,
  sanitizeTeacherAvailabilitySlots,
  sanitizeTeacherQualifications,
} from '../../src/shared/countryData';
import type { CurrencyCode, TeacherQualificationEntry } from '../../src/shared/types';

export const teacherRouter = Router();
teacherRouter.use(requireAuth, requireRole('teacher'));

function ensureTeacherId(req: AuthedRequest): number | null {
  return req.authUser?.teacherId ?? null;
}

function ensureActiveTeacher(req: AuthedRequest, res: import('express').Response): number | null {
  const teacherId = ensureTeacherId(req);
  if (!teacherId) {
    res.status(404).json({ error: 'Teacher profile missing.' });
    return null;
  }
  if (req.authUser!.accountStatus !== 'active') {
    res.status(403).json({
      error: 'Your teacher account is pending administrator approval and cannot perform this action yet.',
    });
    return null;
  }
  return teacherId;
}

function isStudentAssignedToTeacher(teacherId: number, studentId: number): boolean {
  const row = db
    .prepare('SELECT id FROM enrollments WHERE teacher_id = ? AND student_id = ? LIMIT 1')
    .get(teacherId, studentId);
  return Boolean(row);
}

teacherRouter.get('/dashboard', (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let teacherId = ensureTeacherId(req);
  if (
    !teacherId &&
    (req.authUser!.role === 'teacher' ||
      (req.authUser!.role === 'admin' && req.authUser!.canTeachAsAdmin))
  ) {
    teacherId = ensureRoleProfileRow(
      req.authUser!.id,
      req.authUser!.role,
      req.authUser!.canTeachAsAdmin
    ).teacherId;
  }
  if (!teacherId) return res.status(404).json({ error: 'Teacher profile missing.' });

  const teacher = db
    .prepare('SELECT * FROM teachers WHERE id = ?')
    .get(teacherId) as Record<string, unknown>;
  const settings = db
    .prepare('SELECT * FROM admin_settings WHERE id = 1')
    .get() as Record<string, unknown>;

  const subjects = db
    .prepare(
      `SELECT s.id, s.name FROM teacher_subjects ts
       JOIN subjects s ON s.id = ts.subject_id
       WHERE ts.teacher_id = ?`
    )
    .all(teacherId);

  const availability = db
    .prepare('SELECT * FROM teacher_availability WHERE teacher_id = ?')
    .all(teacherId);

  // Strictly scoped to students assigned to this teacher via enrollments
  const assignedStudents = db
    .prepare(
      `SELECT DISTINCT s.id AS student_id, u.id AS user_id, u.full_name, u.email,
              u.country, u.timezone, u.preferred_language, u.whatsapp,
              str.hourly_rate AS individual_rate, str.currency AS individual_currency,
              str.notes AS rate_notes, str.updated_at AS rate_updated_at
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       JOIN users u ON u.id = s.user_id
       LEFT JOIN student_teacher_rates str ON str.student_id = s.id AND str.teacher_id = e.teacher_id
       WHERE e.teacher_id = ?
       ORDER BY u.full_name ASC`
    )
    .all(teacherId) as Record<string, unknown>[];

  const teacherDefaultRate = Number(teacher.default_hourly_rate);
  const teacherCurrency = String(teacher.currency) as CurrencyCode;

  const studentsWithRates = assignedStudents.map((st) => {
    const resolved = resolveApplicableHourlyRate({
      teacherDefaultRate,
      teacherCurrency,
      individualRate: st.individual_rate !== null ? Number(st.individual_rate) : null,
      individualCurrency: st.individual_currency
        ? (String(st.individual_currency) as CurrencyCode)
        : null,
    });
    const enrollments = db
      .prepare(
        `SELECT s.name AS subject_name, e.subject_id, e.schedule_summary
         FROM enrollments e JOIN subjects s ON s.id = e.subject_id
         WHERE e.student_id = ? AND e.teacher_id = ?`
      )
      .all(Number(st.student_id), teacherId);

    return {
      studentId: Number(st.student_id),
      userId: Number(st.user_id),
      fullName: String(st.full_name),
      email: String(st.email),
      country: String(st.country),
      timezone: String(st.timezone),
      preferredLanguage: String(st.preferred_language),
      whatsapp: String(st.whatsapp),
      teacherDefaultRate,
      individualRate: st.individual_rate !== null ? Number(st.individual_rate) : null,
      effectiveRate: resolved.rate,
      currency: resolved.currency,
      rateSource: resolved.source,
      rateNotes: st.rate_notes ? String(st.rate_notes) : '',
      rateUpdatedAt: st.rate_updated_at ? String(st.rate_updated_at) : null,
      enrollments,
    };
  });

  const rateHistory = db
    .prepare(
      `SELECT rch.*, su.full_name AS student_name, cu.full_name AS changed_by_name
       FROM rate_change_history rch
       LEFT JOIN students s ON s.id = rch.student_id
       LEFT JOIN users su ON su.id = s.user_id
       JOIN users cu ON cu.id = rch.changed_by_user_id
       WHERE rch.teacher_id = ?
       ORDER BY rch.created_at DESC
       LIMIT 40`
    )
    .all(teacherId);

  const classes = db
    .prepare(
      `SELECT cs.*, s.name AS subject_name, su.full_name AS student_name,
              COALESCE(te.amount, 0) AS earning_amount,
              COALESCE(te.status, 'none') AS earning_status
       FROM class_sessions cs
       JOIN subjects s ON s.id = cs.subject_id
       JOIN students st ON st.id = cs.student_id
       JOIN users su ON su.id = st.user_id
       LEFT JOIN teacher_earnings te ON te.class_session_id = cs.id
       WHERE cs.teacher_id = ?
       ORDER BY cs.scheduled_start_utc DESC`
    )
    .all(teacherId) as Record<string, unknown>[];

  const earningsRows = db
    .prepare(
      `SELECT te.*, cs.scheduled_start_utc, cs.billable_minutes, cs.rate_snapshot, cs.status AS class_status,
              su.full_name AS student_name, s.name AS subject_name
       FROM teacher_earnings te
       JOIN class_sessions cs ON cs.id = te.class_session_id
       JOIN students st ON st.id = te.student_id
       JOIN users su ON su.id = st.user_id
       JOIN subjects s ON s.id = cs.subject_id
       WHERE te.teacher_id = ?
       ORDER BY te.created_at DESC`
    )
    .all(teacherId) as Record<string, unknown>[];

  const withdrawalRequests = db
    .prepare(
      `SELECT wr.*, tp.external_reference, tp.paid_at
       FROM withdrawal_requests wr
       LEFT JOIN teacher_payouts tp ON tp.withdrawal_request_id = wr.id
       WHERE wr.teacher_id = ?
       ORDER BY wr.requested_at DESC`
    )
    .all(teacherId) as Record<string, unknown>[];

  const buildEarningsSummary = (cur: CurrencyCode) => {
    const rows = earningsRows.filter((e) => e.currency === cur);
    const gross = rows
      .filter((e) => e.status !== 'reversed')
      .reduce((s, e) => s + Number(e.amount), 0);
    const pending = rows
      .filter((e) => e.status === 'pending')
      .reduce((s, e) => s + Number(e.amount), 0);
    const available = rows
      .filter((e) => e.status === 'available')
      .reduce((s, e) => s + Number(e.amount), 0);
    const withdrawn = rows
      .filter((e) => e.status === 'withdrawn')
      .reduce((s, e) => s + Number(e.amount), 0);
    const hasActiveRequest = withdrawalRequests.some(
      (w) =>
        w.currency === cur &&
        ['Pending', 'Under Review', 'Approved'].includes(String(w.status))
    );
    const earliestAvailable = rows
      .filter((e) => e.status === 'available')
      .at(-1)?.created_at as string | undefined;

    const anchor =
      (teacher.last_withdrawal_paid_at as string | null) ??
      earliestAvailable ??
      null;

    const eligibility = evaluateTeacherWithdrawalEligibility({
      availableBalance: available,
      currency: cur,
      hasActiveRequest,
      lastPaidOrCycleAnchorAt: anchor,
      waitingDays: Number(settings.withdrawal_waiting_days),
    });

    return {
      currency: cur,
      gross,
      pending,
      available,
      withdrawn,
      eligibility,
    };
  };

  const completedClasses = classes.filter(
    (c) =>
      c.status === 'Completed' || c.status === 'Student Absent — No Prior Notice'
  );
  const totalMinutes = completedClasses.reduce(
    (sum, c) => sum + Number(c.billable_minutes || 0),
    0
  );

  const lessons = db
    .prepare(
      `SELECT l.*, su.full_name AS student_name, s.name AS subject_name, b.title AS book_title
       FROM lessons l
       JOIN students st ON st.id = l.student_id
       JOIN users su ON su.id = st.user_id
       JOIN subjects s ON s.id = l.subject_id
       LEFT JOIN books b ON b.id = l.book_id
       WHERE l.teacher_id = ?
       ORDER BY l.updated_at DESC`
    )
    .all(teacherId);

  const hifzRecords = db
    .prepare(
      `SELECT h.*, su.full_name AS student_name
       FROM hifz_records h
       JOIN students st ON st.id = h.student_id
       JOIN users su ON su.id = st.user_id
       WHERE h.teacher_id = ?
       ORDER BY h.record_date DESC, h.id DESC`
    )
    .all(teacherId);

  const homework = db
    .prepare(
      `SELECT hw.*, su.full_name AS student_name, s.name AS subject_name,
              hs.id AS submission_id, hs.submission_text, hs.teacher_feedback, hs.submitted_at
       FROM homework hw
       JOIN students st ON st.id = hw.student_id
       JOIN users su ON su.id = st.user_id
       JOIN subjects s ON s.id = hw.subject_id
       LEFT JOIN homework_submissions hs ON hs.homework_id = hw.id
       WHERE hw.teacher_id = ?
       ORDER BY hw.created_at DESC`
    )
    .all(teacherId);

  const examSubmissions = db
    .prepare(
      `SELECT es.*, ex.title, ex.exam_type, ex.max_score, su.full_name AS student_name, s.name AS subject_name
       FROM exam_submissions es
       JOIN exams ex ON ex.id = es.exam_id
       JOIN subjects s ON s.id = ex.subject_id
       JOIN students st ON st.id = es.student_id
       JOIN users su ON su.id = st.user_id
       WHERE es.assigned_by_teacher_id = ?
       ORDER BY es.id DESC`
    )
    .all(teacherId);

  const availableExams = db
    .prepare(
      `SELECT ex.*, s.name AS subject_name FROM exams ex JOIN subjects s ON s.id = ex.subject_id ORDER BY ex.id DESC`
    )
    .all();

  const books = db
    .prepare(
      `SELECT b.*, s.name AS subject_name FROM books b JOIN subjects s ON s.id = b.subject_id WHERE b.is_published = 1 ORDER BY b.subject_id, b.sort_order`
    )
    .all();

  const notifications = db
    .prepare(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
    )
    .all(req.authUser!.id);

  let parsedQuals: TeacherQualificationEntry[] = [];
  try {
    const rawQ = JSON.parse(String(teacher.qualifications_json || '[]'));
    if (Array.isArray(rawQ)) parsedQuals = rawQ;
  } catch {
    parsedQuals = [];
  }
  let parsedSpecs: string[] = [];
  try {
    const rawS = JSON.parse(String(teacher.teaching_specializations_json || '[]'));
    if (Array.isArray(rawS)) parsedSpecs = rawS.map((s) => String(s));
  } catch {
    parsedSpecs = [];
  }

  res.json({
    accountStatus: req.authUser!.accountStatus,
    profile: {
      teacherId,
      bio: teacher.bio,
      qualifications: teacher.qualifications,
      qualificationsList: parsedQuals,
      experienceYears: Number(teacher.experience_years || 0),
      onlineExperienceYears: Number(teacher.online_experience_years || 0),
      experienceDescription: String(teacher.experience_description || ''),
      languages: JSON.parse(String(teacher.languages_json || '[]')),
      teachingSpecializations:
        parsedSpecs.length > 0
          ? parsedSpecs
          : (subjects as { name: string }[]).map((s) => s.name),
      defaultHourlyRate: teacherDefaultRate,
      currency: teacherCurrency,
      availableDurations: JSON.parse(
        String(teacher.available_durations_json || '[30,45,60]')
      ),
      isAvailable: Boolean(teacher.is_available),
      profileReviewStatus: String(
        teacher.profile_review_status ||
          (req.authUser!.accountStatus === 'active' ? 'approved' : 'pending_review')
      ),
      subjects,
      availability,
    },
    stats: {
      completedClassesCount: completedClasses.length,
      totalTeachingHours: Number((totalMinutes / 60).toFixed(2)),
    },
    students: studentsWithRates,
    rateHistory,
    classes,
    earnings: earningsRows,
    earningsSummary: {
      USD: buildEarningsSummary('USD'),
      PKR: buildEarningsSummary('PKR'),
    },
    withdrawalRequests,
    lessons,
    hifzRecords,
    homework,
    examSubmissions,
    availableExams,
    books,
    notifications,
  });
});

// Update teacher profile, credentials, availability, and default hourly rate (never modifies past classes or bypasses admin approval)
teacherRouter.patch('/profile', (req: AuthedRequest, res) => {
  const teacherId = ensureTeacherId(req);
  if (!teacherId) {
    return res.status(404).json({ error: 'Teacher profile missing.' });
  }
  if (req.authUser!.accountStatus === 'suspended') {
    return res.status(403).json({ error: 'Suspended accounts cannot modify profile settings.' });
  }

  const {
    bio,
    qualifications,
    qualificationsList,
    experienceYears,
    onlineExperienceYears,
    experienceDescription,
    languages,
    teachingSpecializations,
    availableDurations,
    defaultHourlyRate,
    currency,
    isAvailable,
    subjectIds,
    availability,
    rateChangeReason,
  } = req.body ?? {};

  const current = db
    .prepare(
      'SELECT default_hourly_rate, currency, qualifications, qualifications_json, experience_years, profile_review_status FROM teachers WHERE id = ?'
    )
    .get(teacherId) as {
    default_hourly_rate: number;
    currency: CurrencyCode;
    qualifications: string;
    qualifications_json: string;
    experience_years: number;
    profile_review_status: string;
  };

  const nextRate =
    defaultHourlyRate !== undefined
      ? Math.max(0.5, Number(defaultHourlyRate))
      : current.default_hourly_rate;
  const nextCurrency: CurrencyCode =
    currency === 'PKR' || currency === 'USD' ? currency : current.currency;

  const sanitizedQuals =
    qualificationsList !== undefined
      ? sanitizeTeacherQualifications(qualificationsList)
      : null;
  const nextQualSummary =
    sanitizedQuals !== null
      ? formatQualificationsSummary(
          sanitizedQuals,
          qualifications !== undefined ? String(qualifications) : current.qualifications
        )
      : qualifications !== undefined
        ? String(qualifications)
        : null;

  const nextTotalExp =
    experienceYears !== undefined ? Math.max(0, Math.round(Number(experienceYears))) : null;
  const effectiveTotalExp = nextTotalExp ?? Number(current.experience_years || 0);
  const nextOnlineExp =
    onlineExperienceYears !== undefined
      ? Math.max(0, Math.min(effectiveTotalExp, Math.round(Number(onlineExperienceYears))))
      : null;

  const cleanedSpecs =
    teachingSpecializations !== undefined
      ? sanitizeSpecializations(teachingSpecializations)
      : null;

  const cleanedDurations =
    availableDurations !== undefined && Array.isArray(availableDurations)
      ? availableDurations
          .map((d) => Number(d))
          .filter((d) => [30, 45, 60, 90].includes(d))
      : null;

  const cleanedLangs =
    languages !== undefined && Array.isArray(languages)
      ? languages.map((l) => String(l || '').trim().slice(0, 40)).filter(Boolean).slice(0, 12)
      : null;

  // Detect credential changes so active teachers trigger admin review status on credentials without breaking pending lock
  const qualChanged =
    (sanitizedQuals !== null &&
      JSON.stringify(sanitizedQuals) !== String(current.qualifications_json || '[]')) ||
    (nextQualSummary !== null && nextQualSummary !== current.qualifications);

  let nextReviewStatus = current.profile_review_status || 'pending_review';
  if (req.authUser!.accountStatus === 'pending') {
    nextReviewStatus = 'pending_review';
  } else if (qualChanged) {
    nextReviewStatus = 'under_review';
  }

  db.prepare(
    `UPDATE teachers
     SET bio = COALESCE(?, bio),
         qualifications = COALESCE(?, qualifications),
         qualifications_json = COALESCE(?, qualifications_json),
         experience_years = COALESCE(?, experience_years),
         online_experience_years = COALESCE(?, online_experience_years),
         experience_description = COALESCE(?, experience_description),
         languages_json = COALESCE(?, languages_json),
         teaching_specializations_json = COALESCE(?, teaching_specializations_json),
         available_durations_json = COALESCE(?, available_durations_json),
         default_hourly_rate = ?,
         currency = ?,
         is_available = COALESCE(?, is_available),
         profile_review_status = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    bio !== undefined ? String(bio).trim().slice(0, 1500) : null,
    nextQualSummary,
    sanitizedQuals !== null ? JSON.stringify(sanitizedQuals) : null,
    nextTotalExp,
    nextOnlineExp,
    experienceDescription !== undefined
      ? String(experienceDescription).trim().slice(0, 1200)
      : null,
    cleanedLangs ? JSON.stringify(cleanedLangs) : null,
    cleanedSpecs ? JSON.stringify(cleanedSpecs) : null,
    cleanedDurations && cleanedDurations.length > 0 ? JSON.stringify(cleanedDurations) : null,
    nextRate,
    nextCurrency,
    isAvailable !== undefined ? (isAvailable ? 1 : 0) : null,
    nextReviewStatus,
    teacherId
  );

  if (nextRate !== current.default_hourly_rate || nextCurrency !== current.currency) {
    db.prepare(
      `INSERT INTO rate_change_history (teacher_id, student_id, previous_rate, previous_currency, new_rate, currency, reason, changed_by_user_id, changed_by_role)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'teacher')`
    ).run(
      teacherId,
      current.default_hourly_rate,
      current.currency,
      nextRate,
      nextCurrency,
      String(rateChangeReason || 'Updated teacher default hourly rate for future students/classes'),
      req.authUser!.id
    );
  }

  if (Array.isArray(subjectIds) || cleanedSpecs !== null) {
    const coreIds = new Set<number>(
      Array.isArray(subjectIds)
        ? subjectIds.map((s) => Number(s)).filter((n) => Number.isFinite(n) && n > 0)
        : []
    );
    if (cleanedSpecs && cleanedSpecs.length > 0) {
      const coreNames = mapSpecializationsToCoreSubjectNames(cleanedSpecs);
      const findSubj = db.prepare('SELECT id FROM subjects WHERE name = ?');
      for (const cname of coreNames) {
        const row = findSubj.get(cname) as { id: number } | undefined;
        if (row) coreIds.add(Number(row.id));
      }
    }
    if (coreIds.size > 0) {
      db.prepare('DELETE FROM teacher_subjects WHERE teacher_id = ?').run(teacherId);
      const ins = db.prepare(
        'INSERT OR IGNORE INTO teacher_subjects (teacher_id, subject_id) VALUES (?, ?)'
      );
      for (const sid of coreIds) ins.run(teacherId, sid);
    }
  }

  if (Array.isArray(availability)) {
    const slots = sanitizeTeacherAvailabilitySlots(
      availability,
      req.authUser!.timezone || 'UTC'
    );
    db.prepare('DELETE FROM teacher_availability WHERE teacher_id = ?').run(teacherId);
    const ins = db.prepare(
      'INSERT INTO teacher_availability (teacher_id, day_of_week, start_time, end_time, timezone) VALUES (?, ?, ?, ?, ?)'
    );
    for (const slot of slots) {
      ins.run(
        teacherId,
        slot.dayOfWeek,
        slot.startTime,
        slot.endTime,
        slot.timezone || req.authUser!.timezone || 'UTC'
      );
    }
  }

  if (req.authUser!.accountStatus === 'pending') {
    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'teacher',
      action: 'teacher_pending_profile_updated',
      entityType: 'teacher',
      entityId: teacherId,
      details: { qualificationUpdated: qualChanged },
    });
  } else if (qualChanged) {
    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'teacher_qualifications_updated',
      entityType: 'teacher',
      entityId: teacherId,
      details: { profileReviewStatus: nextReviewStatus },
    });
    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND account_status = 'active'")
      .all() as { id: number }[];
    for (const adm of admins) {
      createNotification({
        userId: adm.id,
        type: 'teacher_application',
        title: 'Teacher Credentials Updated',
        body: `${req.authUser!.fullName} updated their qualifications for review.`,
        link: 'dashboard',
      });
    }
  }

  res.json({ ok: true, profileReviewStatus: nextReviewStatus });
});

// Set or update individual student hourly rate (applies to future classes only; logs full history)
teacherRouter.put('/students/:studentId/rate', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;

  const studentId = Number(req.params.studentId);
  const { hourlyRate, currency, notes, reason } = req.body ?? {};
  const numericRate = Number(hourlyRate);
  const cur: CurrencyCode = currency === 'PKR' ? 'PKR' : 'USD';

  if (!Number.isFinite(numericRate) || numericRate <= 0) {
    return res.status(400).json({ error: 'Hourly rate must be greater than zero.' });
  }

  if (!isStudentAssignedToTeacher(teacherId, studentId)) {
    return res.status(403).json({
      error: 'You can only configure individual pricing for students assigned to you.',
    });
  }

  const teacher = db
    .prepare('SELECT default_hourly_rate, currency FROM teachers WHERE id = ?')
    .get(teacherId) as { default_hourly_rate: number; currency: CurrencyCode };
  const existing = db
    .prepare(
      'SELECT hourly_rate, currency FROM student_teacher_rates WHERE student_id = ? AND teacher_id = ?'
    )
    .get(studentId, teacherId) as
    | { hourly_rate: number; currency: CurrencyCode }
    | undefined;

  const prevRate = existing ? existing.hourly_rate : teacher.default_hourly_rate;
  const prevCurrency = existing ? existing.currency : teacher.currency;

  db.prepare(
    `INSERT INTO student_teacher_rates (student_id, teacher_id, hourly_rate, currency, notes, updated_by_user_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(student_id, teacher_id) DO UPDATE SET
       hourly_rate = excluded.hourly_rate,
       currency = excluded.currency,
       notes = excluded.notes,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_at = datetime('now')`
  ).run(
    studentId,
    teacherId,
    numericRate,
    cur,
    String(notes || ''),
    req.authUser!.id
  );

  db.prepare(
    `INSERT INTO rate_change_history (teacher_id, student_id, previous_rate, previous_currency, new_rate, currency, reason, changed_by_user_id, changed_by_role)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'teacher')`
  ).run(
    teacherId,
    studentId,
    prevRate,
    prevCurrency,
    numericRate,
    cur,
    String(reason || notes || 'Individual student rate agreed'),
    req.authUser!.id
  );

  const studentUser = db
    .prepare('SELECT user_id FROM students WHERE id = ?')
    .get(studentId) as { user_id: number };
  createNotification({
    userId: studentUser.user_id,
    type: 'pricing',
    title: 'Agreed Hourly Rate Updated',
    body: `${req.authUser!.fullName} updated your future individual hourly rate to ${numericRate} ${cur}/hr.`,
    link: 'dashboard',
  });

  logAudit({
    actorUserId: req.authUser!.id,
    actorRole: 'teacher',
    action: 'individual_student_rate_updated',
    entityType: 'student_teacher_rates',
    entityId: `${studentId}:${teacherId}`,
    details: { previousRate: prevRate, previousCurrency: prevCurrency, newRate: numericRate, currency: cur },
  });

  res.json({
    ok: true,
    previousRate: prevRate,
    previousCurrency: prevCurrency,
    newRate: numericRate,
    currency: cur,
  });
});

// Remove individual student rate override and revert future classes to teacher default rate
teacherRouter.delete('/students/:studentId/rate', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;

  const studentId = Number(req.params.studentId);
  if (!isStudentAssignedToTeacher(teacherId, studentId)) {
    return res.status(403).json({
      error: 'You can only manage pricing for students assigned to you.',
    });
  }

  const existing = db
    .prepare(
      'SELECT hourly_rate, currency FROM student_teacher_rates WHERE student_id = ? AND teacher_id = ?'
    )
    .get(studentId, teacherId) as
    | { hourly_rate: number; currency: CurrencyCode }
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'No individual rate override found for this student.' });
  }

  const teacher = db
    .prepare('SELECT default_hourly_rate, currency FROM teachers WHERE id = ?')
    .get(teacherId) as { default_hourly_rate: number; currency: CurrencyCode };

  const reason = String(
    req.body?.reason || 'Removed individual student override; reverted to teacher default rate'
  ).trim();

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      'DELETE FROM student_teacher_rates WHERE student_id = ? AND teacher_id = ?'
    ).run(studentId, teacherId);

    db.prepare(
      `INSERT INTO rate_change_history (teacher_id, student_id, previous_rate, previous_currency, new_rate, currency, reason, changed_by_user_id, changed_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'teacher')`
    ).run(
      teacherId,
      studentId,
      existing.hourly_rate,
      existing.currency,
      teacher.default_hourly_rate,
      teacher.currency,
      reason,
      req.authUser!.id
    );

    const studentUser = db
      .prepare('SELECT user_id FROM students WHERE id = ?')
      .get(studentId) as { user_id: number };
    createNotification({
      userId: studentUser.user_id,
      type: 'pricing',
      title: 'Reverted to Teacher Default Rate',
      body: `${req.authUser!.fullName} removed the individual override; future classes use default rate ${teacher.default_hourly_rate} ${teacher.currency}/hr.`,
      link: 'dashboard',
    });

    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'teacher',
      action: 'individual_student_rate_removed',
      entityType: 'student_teacher_rates',
      entityId: `${studentId}:${teacherId}`,
      details: {
        previousRate: existing.hourly_rate,
        previousCurrency: existing.currency,
        revertedToRate: teacher.default_hourly_rate,
        revertedToCurrency: teacher.currency,
        reason,
      },
    });
    db.exec('COMMIT;');
    res.json({
      ok: true,
      revertedToRate: teacher.default_hourly_rate,
      currency: teacher.currency,
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

// Teacher records attendance (enforces Cases A/B/C/D + Attendance Evidence Verification + Timing Gate + Zero Duplicate Fee/Earning)
teacherRouter.post('/classes/:id/attendance', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;

  const classId = Number(req.params.id);
  const {
    teacherPresent,
    studentPresent,
    studentCancelledInAdvance,
    cancellationReason,
    actualBillableMinutes,
    notes,
  } = req.body ?? {};

  const session = db
    .prepare('SELECT * FROM class_sessions WHERE id = ? AND teacher_id = ?')
    .get(classId, teacherId) as Record<string, unknown> | undefined;
  if (!session) return res.status(404).json({ error: 'Class session not found.' });

  if (session.status !== 'Scheduled') {
    return res.status(409).json({
      error: `Attendance has already been finalized (${session.status}). Contact an administrator for corrections.`,
    });
  }

  const nowMs = Date.now();
  const startMs = new Date(String(session.scheduled_start_utc)).getTime();
  const nowIso = new Date(nowMs).toISOString();

  if (studentCancelledInAdvance) {
    if (nowMs >= startMs) {
      return res.status(400).json({
        error:
          'Student Cancelled in Advance (Case B) can only be marked prior to the scheduled class start time.',
      });
    }
    if (!cancellationReason || String(cancellationReason).trim().length < 2) {
      return res.status(400).json({
        error: 'Please provide a cancellation reason for Case B advance notice.',
      });
    }
  } else if (nowMs < startMs) {
    return res.status(400).json({
      error:
        'Attendance cannot be finalized before the scheduled class start time. Use advance cancellation (Case B) if the student notified beforehand.',
    });
  }

  // Verify genuine live classroom presence evidence (join timestamp + duration/heartbeat >= 30s)
  const hasTeacherEvidence = hasVerifiedPresenceEvidence({
    joinTime: session.teacher_join_time ? String(session.teacher_join_time) : null,
    leaveTime: session.teacher_leave_time ? String(session.teacher_leave_time) : null,
    lastHeartbeatAt: session.teacher_last_heartbeat_at
      ? String(session.teacher_last_heartbeat_at)
      : null,
    presenceSeconds: Number(session.teacher_presence_seconds || 0),
  });
  const hasStudentEvidence = hasVerifiedPresenceEvidence({
    joinTime: session.student_join_time ? String(session.student_join_time) : null,
    leaveTime: session.student_leave_time ? String(session.student_leave_time) : null,
    lastHeartbeatAt: session.student_last_heartbeat_at
      ? String(session.student_last_heartbeat_at)
      : null,
    presenceSeconds: Number(session.student_presence_seconds || 0),
  });

  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: String(session.scheduled_start_utc),
    scheduledDurationMinutes: Number(session.duration_minutes),
    actualBillableMinutes:
      actualBillableMinutes !== undefined
        ? Number(actualBillableMinutes)
        : undefined,
    rateSnapshot: Number(session.rate_snapshot),
    teacherPresent: Boolean(teacherPresent),
    studentPresent: Boolean(studentPresent),
    studentCancelledInAdvance: Boolean(studentCancelledInAdvance),
    cancellationTimestamp: session.cancellation_timestamp
      ? String(session.cancellation_timestamp)
      : nowIso,
    hasTeacherEvidence,
    hasStudentEvidence,
    isAdminOverride: false,
  });

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `UPDATE class_sessions
       SET status = ?,
           teacher_attendance_status = ?,
           student_attendance_status = ?,
           billable_minutes = ?,
           cancellation_timestamp = CASE WHEN ? = 'CASE_B' THEN COALESCE(cancellation_timestamp, ?) ELSE cancellation_timestamp END,
           cancellation_reason = COALESCE(?, cancellation_reason),
           attendance_confirmation_source = ?,
           dispute_status = ?,
           dispute_reason = ?,
           completion_verified_at = ?,
           notes = COALESCE(?, notes)
       WHERE id = ? AND status = 'Scheduled'`
    ).run(
      outcome.classStatus,
      outcome.teacherAttendanceStatus,
      outcome.studentAttendanceStatus,
      outcome.billableMinutes,
      outcome.policyCase,
      nowIso,
      cancellationReason ? String(cancellationReason).trim() : null,
      outcome.confirmationSource,
      outcome.requiresAdminReview ? 'disputed' : 'none',
      outcome.requiresAdminReview ? outcome.reason : null,
      outcome.studentCharged ? nowIso : null,
      notes ? String(notes) : null,
      classId
    );

    if (outcome.studentCharged && outcome.feeAmount > 0) {
      db.prepare(
        `INSERT INTO student_fee_entries (student_id, teacher_id, class_session_id, amount, currency, status)
         VALUES (?, ?, ?, ?, ?, 'unpaid')`
      ).run(
        Number(session.student_id),
        teacherId,
        classId,
        outcome.feeAmount,
        String(session.currency_snapshot)
      );
    }

    if (outcome.teacherEarned && outcome.teacherEarningAmount > 0) {
      db.prepare(
        `INSERT INTO teacher_earnings (teacher_id, student_id, class_session_id, amount, currency, status)
         VALUES (?, ?, ?, ?, ?, 'available')`
      ).run(
        teacherId,
        Number(session.student_id),
        classId,
        outcome.teacherEarningAmount,
        String(session.currency_snapshot)
      );
    }

    db.prepare(
      `INSERT INTO attendance_audit_logs (class_session_id, changed_by_user_id, changed_by_role, previous_status, new_status, reason)
       VALUES (?, ?, 'teacher', 'Scheduled', ?, ?)`
    ).run(classId, req.authUser!.id, outcome.classStatus, outcome.reason);

    const studentUser = db
      .prepare('SELECT user_id FROM students WHERE id = ?')
      .get(Number(session.student_id)) as { user_id: number };
    createNotification({
      userId: studentUser.user_id,
      type: 'attendance',
      title: `Class Attendance: ${outcome.classStatus}`,
      body: outcome.studentCharged
        ? `${outcome.reason} Fee added: ${outcome.feeAmount} ${session.currency_snapshot}.`
        : outcome.reason,
      link: 'dashboard',
    });

    if (outcome.requiresAdminReview) {
      const admins = db
        .prepare("SELECT id FROM users WHERE role = 'admin'")
        .all() as { id: number }[];
      for (const a of admins) {
        createNotification({
          userId: a.id,
          type: 'dispute',
          title: `Attendance Verification Needed (#${classId})`,
          body: outcome.reason,
          link: 'dashboard',
        });
      }
    }

    db.exec('COMMIT;');
    res.json({ outcome });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(409).json({ error: (err as Error).message });
  }
});

// Lessons, Hifz, Homework, Exams (strictly verified against enrollments ownership)
teacherRouter.post('/lessons', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;
  const {
    studentId,
    subjectId,
    bookId,
    currentPage,
    lessonTitle,
    sabaq,
    sabqi,
    manzil,
    tajweedObservations,
    teacherNotes,
  } = req.body ?? {};
  const sid = Number(studentId);
  if (!sid || !subjectId || !lessonTitle) {
    return res.status(400).json({ error: 'Student, subject, and lesson title required.' });
  }
  if (!isStudentAssignedToTeacher(teacherId, sid)) {
    return res.status(403).json({ error: 'Student is not enrolled with you.' });
  }
  const info = db
    .prepare(
      `INSERT INTO lessons (student_id, teacher_id, subject_id, book_id, current_page, lesson_title, sabaq, sabqi, manzil, tajweed_observations, teacher_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      sid,
      teacherId,
      Number(subjectId),
      bookId ? Number(bookId) : null,
      Number(currentPage || 1),
      String(lessonTitle),
      String(sabaq || ''),
      String(sabqi || ''),
      String(manzil || ''),
      String(tajweedObservations || ''),
      String(teacherNotes || '')
    );
  res.status(201).json({ lessonId: Number(info.lastInsertRowid) });
});

teacherRouter.post('/hifz', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;
  const {
    studentId,
    recordDate,
    sabaq,
    sabqi,
    manzil,
    surahAyahRange,
    memorizationQuality,
    teacherComments,
  } = req.body ?? {};
  const sid = Number(studentId);
  if (!sid || !sabaq || !surahAyahRange) {
    return res.status(400).json({ error: 'Student, Sabaq, and Surah/Ayah range required.' });
  }
  if (!isStudentAssignedToTeacher(teacherId, sid)) {
    return res.status(403).json({ error: 'Student is not enrolled with you.' });
  }
  const info = db
    .prepare(
      `INSERT INTO hifz_records (student_id, teacher_id, record_date, sabaq, sabqi, manzil, surah_ayah_range, memorization_quality, teacher_comments)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      sid,
      teacherId,
      String(recordDate || new Date().toISOString().slice(0, 10)),
      String(sabaq),
      String(sabqi || ''),
      String(manzil || ''),
      String(surahAyahRange),
      String(memorizationQuality || 'Good'),
      String(teacherComments || '')
    );
  res.status(201).json({ hifzRecordId: Number(info.lastInsertRowid) });
});

teacherRouter.post('/homework', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;
  const { studentId, subjectId, title, instructions, dueDate } = req.body ?? {};
  const sid = Number(studentId);
  if (!sid || !subjectId || !title || !instructions) {
    return res.status(400).json({ error: 'Student, subject, title, and instructions required.' });
  }
  if (!isStudentAssignedToTeacher(teacherId, sid)) {
    return res.status(403).json({ error: 'Student is not enrolled with you.' });
  }
  const info = db
    .prepare(
      `INSERT INTO homework (student_id, teacher_id, subject_id, title, instructions, due_date)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      sid,
      teacherId,
      Number(subjectId),
      String(title),
      String(instructions),
      String(dueDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10))
    );
  const st = db.prepare('SELECT user_id FROM students WHERE id = ?').get(sid) as {
    user_id: number;
  };
  createNotification({
    userId: st.user_id,
    type: 'homework',
    title: `New Homework Assigned: ${title}`,
    body: String(instructions).slice(0, 140),
    link: 'dashboard',
  });
  res.status(201).json({ homeworkId: Number(info.lastInsertRowid) });
});

teacherRouter.post('/homework/:id/review', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;
  const homeworkId = Number(req.params.id);
  const hw = db
    .prepare('SELECT id FROM homework WHERE id = ? AND teacher_id = ?')
    .get(homeworkId, teacherId);
  if (!hw) {
    return res.status(403).json({ error: 'Homework not found or not assigned by you.' });
  }
  const { teacherFeedback } = req.body ?? {};
  db.prepare(
    `UPDATE homework_submissions
     SET teacher_feedback = ?, reviewed_at = datetime('now')
     WHERE homework_id = ?`
  ).run(String(teacherFeedback || 'Reviewed by teacher'), homeworkId);
  db.prepare("UPDATE homework SET status = 'Reviewed' WHERE id = ? AND teacher_id = ?").run(
    homeworkId,
    teacherId
  );
  res.json({ ok: true });
});

teacherRouter.post('/exams/assign', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;
  const { examId, studentId } = req.body ?? {};
  const sid = Number(studentId);
  if (!examId || !sid) {
    return res.status(400).json({ error: 'Exam and student required.' });
  }
  if (!isStudentAssignedToTeacher(teacherId, sid)) {
    return res.status(403).json({ error: 'Student is not enrolled with you.' });
  }
  const exam = db.prepare('SELECT id FROM exams WHERE id = ?').get(Number(examId));
  if (!exam) return res.status(404).json({ error: 'Exam not found.' });
  const info = db
    .prepare(
      `INSERT INTO exam_submissions (exam_id, student_id, assigned_by_teacher_id, status)
       VALUES (?, ?, ?, 'Assigned')`
    )
    .run(Number(examId), sid, teacherId);
  res.status(201).json({ submissionId: Number(info.lastInsertRowid) });
});

teacherRouter.post('/exams/:submissionId/grade', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;
  const submissionId = Number(req.params.submissionId);
  const sub = db
    .prepare('SELECT id FROM exam_submissions WHERE id = ? AND assigned_by_teacher_id = ?')
    .get(submissionId, teacherId);
  if (!sub) return res.status(403).json({ error: 'Exam submission not found or not assigned by you.' });
  const { score, feedback } = req.body ?? {};
  db.prepare(
    `UPDATE exam_submissions
     SET score = ?, feedback = ?, status = 'Graded', graded_at = datetime('now')
     WHERE id = ? AND assigned_by_teacher_id = ?`
  ).run(Number(score ?? 0), String(feedback || ''), submissionId, teacherId);
  res.json({ ok: true });
});

// Teacher full-balance withdrawal request (atomically reserves exact teacher_earnings rows!)
teacherRouter.post('/withdrawals', (req: AuthedRequest, res) => {
  const teacherId = ensureActiveTeacher(req, res);
  if (!teacherId) return;
  const { currency, payoutMethod, payoutDetails } = req.body ?? {};
  const cur: CurrencyCode = currency === 'PKR' ? 'PKR' : 'USD';
  if (!payoutDetails || String(payoutDetails).trim().length < 3) {
    return res.status(400).json({ error: 'Please provide payout account details (e.g., IBAN / Bank / Wise).' });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const teacher = db
      .prepare('SELECT last_withdrawal_paid_at FROM teachers WHERE id = ?')
      .get(teacherId) as { last_withdrawal_paid_at: string | null };
    const settings = db
      .prepare('SELECT withdrawal_waiting_days FROM admin_settings WHERE id = 1')
      .get() as { withdrawal_waiting_days: number };

    const availableRows = db
      .prepare(
        `SELECT id, amount, created_at FROM teacher_earnings
         WHERE teacher_id = ? AND currency = ? AND status = 'available' AND withdrawal_request_id IS NULL
         ORDER BY created_at ASC`
      )
      .all(teacherId, cur) as { id: number; amount: number; created_at: string }[];

    const availableBalance = availableRows.reduce((s, r) => s + Number(r.amount), 0);
    const activeReq = db
      .prepare(
        `SELECT id FROM withdrawal_requests
         WHERE teacher_id = ? AND currency = ? AND status IN ('Pending', 'Under Review', 'Approved')`
      )
      .get(teacherId, cur);

    const eligibility = evaluateTeacherWithdrawalEligibility({
      availableBalance,
      currency: cur,
      hasActiveRequest: Boolean(activeReq),
      lastPaidOrCycleAnchorAt:
        teacher.last_withdrawal_paid_at ?? availableRows[0]?.created_at ?? null,
      waitingDays: Number(settings.withdrawal_waiting_days),
    });

    if (!eligibility.eligible) {
      db.exec('ROLLBACK;');
      return res.status(400).json({
        error: eligibility.blockingReason || 'Not currently eligible for withdrawal.',
      });
    }

    const info = db
      .prepare(
        `INSERT INTO withdrawal_requests (teacher_id, amount, currency, payout_method, payout_details, status)
         VALUES (?, ?, ?, ?, ?, 'Pending')`
      )
      .run(
        teacherId,
        eligibility.fullWithdrawalAmount,
        cur,
        String(payoutMethod || 'Bank Transfer / IBAN'),
        String(payoutDetails).trim()
      );
    const wrId = Number(info.lastInsertRowid);

    const insertItem = db.prepare(
      `INSERT INTO withdrawal_request_items (withdrawal_request_id, earning_id, amount, currency)
       VALUES (?, ?, ?, ?)`
    );
    const reserveEarning = db.prepare(
      `UPDATE teacher_earnings
       SET status = 'pending', withdrawal_request_id = ?
       WHERE id = ? AND teacher_id = ? AND status = 'available' AND withdrawal_request_id IS NULL`
    );

    for (const row of availableRows) {
      insertItem.run(wrId, row.id, Number(row.amount), cur);
      const upd = reserveEarning.run(wrId, row.id, teacherId);
      if (upd.changes !== 1) {
        throw new Error(`Failed to reserve earning #${row.id} for withdrawal.`);
      }
    }

    const admins = db
      .prepare("SELECT id FROM users WHERE role = 'admin'")
      .all() as { id: number }[];
    for (const a of admins) {
      createNotification({
        userId: a.id,
        type: 'withdrawal',
        title: 'New Teacher Withdrawal Request',
        body: `${req.authUser!.fullName} requested full available payout of ${eligibility.fullWithdrawalAmount} ${cur} (${availableRows.length} earning item(s) reserved).`,
        link: 'dashboard',
      });
    }

    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'teacher',
      action: 'withdrawal_requested',
      entityType: 'withdrawal_requests',
      entityId: wrId,
      details: {
        amount: eligibility.fullWithdrawalAmount,
        currency: cur,
        earningIds: availableRows.map((r) => r.id),
      },
    });

    db.exec('COMMIT;');
    res.status(201).json({
      withdrawalRequestId: wrId,
      amount: eligibility.fullWithdrawalAmount,
      currency: cur,
      reservedEarningIds: availableRows.map((r) => r.id),
      status: 'Pending',
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});
