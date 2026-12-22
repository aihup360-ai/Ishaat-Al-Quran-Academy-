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
  evaluateStudentPaymentEligibility,
} from '../../src/shared/financeAndPolicy';
import { getStudentTeacherResolvedRate } from './publicAndAuth';
import type { CurrencyCode } from '../../src/shared/types';

export const studentRouter = Router();
studentRouter.use(requireAuth, requireRole('student'));

function getStudentSummary(studentId: number, userId: number) {
  const studentRow = db
    .prepare('SELECT * FROM students WHERE id = ?')
    .get(studentId) as {
    id: number;
    guardian_name: string | null;
    payment_preference?: 'whatsapp_manual' | 'online_safepay';
    preferred_schedule_json?: string | null;
    last_successful_payment_at: string | null;
  };
  const settings = db
    .prepare('SELECT * FROM admin_settings WHERE id = 1')
    .get() as Record<string, unknown>;

  // Assigned teachers & agreed rates (individual rate overrides teacher default)
  const enrollments = db
    .prepare(
      `SELECT e.id, e.teacher_id, e.subject_id, e.schedule_summary, e.status,
              s.name AS subject_name, tu.id AS teacher_user_id, tu.full_name AS teacher_name,
              tu.avatar_url AS teacher_avatar, t.default_hourly_rate, t.currency AS teacher_currency,
              str.hourly_rate AS individual_rate, str.currency AS individual_currency, str.notes AS rate_notes
       FROM enrollments e
       JOIN subjects s ON s.id = e.subject_id
       JOIN teachers t ON t.id = e.teacher_id
       JOIN users tu ON tu.id = t.user_id
       LEFT JOIN student_teacher_rates str ON str.student_id = e.student_id AND str.teacher_id = e.teacher_id
       WHERE e.student_id = ?`
    )
    .all(studentId) as Record<string, unknown>[];

  const teacherRates = enrollments.map((e) => {
    const resolved = getStudentTeacherResolvedRate(
      studentId,
      Number(e.teacher_id)
    )!;
    return {
      enrollmentId: Number(e.id),
      teacherId: Number(e.teacher_id),
      teacherUserId: Number(e.teacher_user_id),
      teacherName: String(e.teacher_name),
      teacherAvatar: e.teacher_avatar ? String(e.teacher_avatar) : null,
      subjectId: Number(e.subject_id),
      subjectName: String(e.subject_name),
      scheduleSummary: String(e.schedule_summary),
      teacherDefaultRate: Number(e.default_hourly_rate),
      applicableRate: resolved.rate,
      currency: resolved.currency,
      rateSource: resolved.source,
      rateNotes: e.rate_notes ? String(e.rate_notes) : '',
    };
  });

  const classes = db
    .prepare(
      `SELECT cs.*, s.name AS subject_name, tu.full_name AS teacher_name,
              COALESCE(fe.amount, 0) AS fee_amount,
              COALESCE(fe.status, 'none') AS fee_status
       FROM class_sessions cs
       JOIN subjects s ON s.id = cs.subject_id
       JOIN teachers t ON t.id = cs.teacher_id
       JOIN users tu ON tu.id = t.user_id
       LEFT JOIN student_fee_entries fe ON fe.class_session_id = cs.id
       WHERE cs.student_id = ?
       ORDER BY cs.scheduled_start_utc DESC`
    )
    .all(studentId) as Record<string, unknown>[];

  const feeEntries = db
    .prepare(
      `SELECT fe.*, cs.scheduled_start_utc, cs.duration_minutes, cs.billable_minutes,
              cs.rate_snapshot, cs.status AS class_status, s.name AS subject_name,
              tu.full_name AS teacher_name
       FROM student_fee_entries fe
       JOIN class_sessions cs ON cs.id = fe.class_session_id
       JOIN subjects s ON s.id = cs.subject_id
       JOIN teachers t ON t.id = fe.teacher_id
       JOIN users tu ON tu.id = t.user_id
       WHERE fe.student_id = ?
       ORDER BY fe.created_at DESC`
    )
    .all(studentId) as Record<string, unknown>[];

  // Expire any stale pending checkouts for this student first
  const nowIso = new Date().toISOString();
  const stalePayments = db
    .prepare(
      `SELECT id FROM student_payments
       WHERE student_id = ? AND status = 'pending' AND expires_at IS NOT NULL AND expires_at < ?`
    )
    .all(studentId, nowIso) as { id: number }[];
  for (const sp of stalePayments) {
    db.prepare("UPDATE student_payments SET status = 'expired' WHERE id = ? AND status = 'pending'").run(sp.id);
    db.prepare('UPDATE student_fee_entries SET pending_payment_id = NULL WHERE pending_payment_id = ?').run(sp.id);
  }

  const payments = db
    .prepare(
      `SELECT * FROM student_payments
       WHERE student_id = ?
       ORDER BY created_at DESC`
    )
    .all(studentId) as Record<string, unknown>[];

  const pendingCheckouts = payments.filter((p) => p.status === 'pending');

  const financialAdjustments = db
    .prepare(
      `SELECT fa.*, cu.full_name AS created_by_name
       FROM financial_adjustments fa
       JOIN users cu ON cu.id = fa.created_by_user_id
       WHERE fa.student_id = ?
       ORDER BY fa.created_at DESC`
    )
    .all(studentId);

  // Separate USD & PKR ledgers cleanly — never mix currencies without explicit conversion!
  const buildCurrencyLedger = (currency: CurrencyCode) => {
    const entries = feeEntries.filter((f) => f.currency === currency);
    const unpaid = entries.filter((f) => f.status === 'unpaid');
    const paid = entries.filter((f) => f.status === 'paid');
    const waived = entries.filter((f) => f.status === 'waived');
    const outstandingBalance = unpaid.reduce((s, f) => s + Number(f.amount), 0);
    const paidTotal = paid.reduce((s, f) => s + Number(f.amount), 0);
    const waivedTotal = waived.reduce((s, f) => s + Number(f.amount), 0);
    const earliestUnpaid =
      unpaid.length > 0 ? String(unpaid[unpaid.length - 1].created_at) : null;

    const eligibility = evaluateStudentPaymentEligibility({
      outstandingBalance,
      currency,
      minPaymentUsd: Number(settings.min_payment_usd),
      pkrPerUsdRate: Number(settings.pkr_per_usd_rate),
      lastSuccessfulPaymentAt: studentRow.last_successful_payment_at,
      earliestUnpaidFeeAt: earliestUnpaid,
      waitingDays: Number(settings.payment_waiting_days),
    });

    return {
      currency,
      totalAccumulated: outstandingBalance + paidTotal,
      paidTotal,
      waivedTotal,
      outstandingBalance,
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
      `SELECT l.*, s.name AS subject_name, tu.full_name AS teacher_name, b.title AS book_title
       FROM lessons l
       JOIN subjects s ON s.id = l.subject_id
       JOIN teachers t ON t.id = l.teacher_id
       JOIN users tu ON tu.id = t.user_id
       LEFT JOIN books b ON b.id = l.book_id
       WHERE l.student_id = ?
       ORDER BY l.updated_at DESC`
    )
    .all(studentId);

  const hifzRecords = db
    .prepare(
      `SELECT h.*, tu.full_name AS teacher_name
       FROM hifz_records h
       JOIN teachers t ON t.id = h.teacher_id
       JOIN users tu ON tu.id = t.user_id
       WHERE h.student_id = ?
       ORDER BY h.record_date DESC, h.id DESC`
    )
    .all(studentId);

  const homework = db
    .prepare(
      `SELECT hw.*, s.name AS subject_name, tu.full_name AS teacher_name,
              hs.submission_text, hs.teacher_feedback, hs.submitted_at, hs.reviewed_at
       FROM homework hw
       JOIN subjects s ON s.id = hw.subject_id
       JOIN teachers t ON t.id = hw.teacher_id
       JOIN users tu ON tu.id = t.user_id
       LEFT JOIN homework_submissions hs ON hs.homework_id = hw.id
       WHERE hw.student_id = ?
       ORDER BY hw.due_date ASC`
    )
    .all(studentId);

  const exams = db
    .prepare(
      `SELECT es.*, ex.title, ex.exam_type, ex.instructions, ex.max_score,
              s.name AS subject_name, tu.full_name AS teacher_name
       FROM exam_submissions es
       JOIN exams ex ON ex.id = es.exam_id
       JOIN subjects s ON s.id = ex.subject_id
       JOIN teachers t ON t.id = es.assigned_by_teacher_id
       JOIN users tu ON tu.id = t.user_id
       WHERE es.student_id = ?
       ORDER BY es.id DESC`
    )
    .all(studentId);

  const assignedSubjectIds = new Set(enrollments.map((e) => Number(e.subject_id)));
  const allPublishedBooks = db
    .prepare(
      `SELECT b.*, s.name AS subject_name
       FROM books b
       JOIN subjects s ON s.id = b.subject_id
       WHERE b.is_published = 1
       ORDER BY b.subject_id ASC, b.sort_order ASC`
    )
    .all() as Record<string, unknown>[];
  const books = allPublishedBooks.filter(
    (b) =>
      assignedSubjectIds.size === 0 ||
      assignedSubjectIds.has(Number(b.subject_id))
  );

  const notifications = db
    .prepare(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
    )
    .all(userId);

  let preferredSchedule = null;
  if (studentRow.preferred_schedule_json) {
    try {
      preferredSchedule = JSON.parse(studentRow.preferred_schedule_json);
    } catch {
      preferredSchedule = null;
    }
  }

  return {
    guardianName: studentRow.guardian_name,
    paymentPreference:
      studentRow.payment_preference === 'online_safepay'
        ? 'online_safepay'
        : 'whatsapp_manual',
    preferredSchedule,
    lastSuccessfulPaymentAt: studentRow.last_successful_payment_at,
    stats: {
      completedClassesCount: completedClasses.length,
      totalHours: Number((totalMinutes / 60).toFixed(2)),
    },
    teacherRates,
    ledgers: {
      USD: buildCurrencyLedger('USD'),
      PKR: buildCurrencyLedger('PKR'),
    },
    classes,
    feeEntries,
    payments,
    pendingCheckouts,
    financialAdjustments,
    lessons,
    hifzRecords,
    homework,
    exams,
    books,
    notifications,
    safepayEnvironment: settings.safepay_environment,
  };
}

studentRouter.get('/dashboard', (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let studentId = req.authUser!.studentId;
  if (!studentId && req.authUser!.role === 'student') {
    studentId = ensureRoleProfileRow(req.authUser!.id, 'student', false).studentId;
  }
  if (!studentId) return res.status(404).json({ error: 'Student profile missing.' });
  res.json(getStudentSummary(studentId, req.authUser!.id));
});

// Book an advance class with enrollment verification, student+teacher overlap prevention & rate snapshot
studentRouter.post('/book-class', (req: AuthedRequest, res) => {
  const studentId = req.authUser!.studentId!;
  const { teacherId, subjectId, scheduledStartUtc, durationMinutes, timezone, notes } =
    req.body ?? {};

  const tid = Number(teacherId);
  const sid = Number(subjectId);
  const duration = Number(durationMinutes || 60);
  if (!tid || !sid || !scheduledStartUtc || ![30, 45, 60, 90].includes(duration)) {
    return res.status(400).json({ error: 'Teacher, subject, valid start time, and duration are required.' });
  }

  const startDate = new Date(String(scheduledStartUtc));
  if (Number.isNaN(startDate.getTime()) || startDate.getTime() < Date.now() - 60_000) {
    return res.status(400).json({ error: 'Please select a valid future date and time.' });
  }
  const endDate = new Date(startDate.getTime() + duration * 60_000);
  const startIso = startDate.toISOString();
  const endIso = endDate.toISOString();

  // Verify teacher exists, is active, and is available to teach (including authorized dual-role Admin+Teacher)
  const teacherRow = db
    .prepare(
      `SELECT t.id, t.user_id, t.is_available
       FROM teachers t
       JOIN users u ON u.id = t.user_id
       WHERE t.id = ?
         AND u.account_status = 'active'
         AND (u.role = 'teacher' OR (u.role = 'admin' AND u.can_teach_as_admin = 1))`
    )
    .get(tid) as { id: number; user_id: number; is_available: number } | undefined;

  if (!teacherRow || !teacherRow.is_available) {
    return res.status(404).json({ error: 'Selected teacher is not currently active or available.' });
  }

  // Verify student is genuinely assigned/enrolled with this teacher (from approved booking or admin assignment)
  const activeAssignment = db
    .prepare(
      `SELECT id FROM enrollments
       WHERE student_id = ? AND teacher_id = ? AND status = 'active'
       LIMIT 1`
    )
    .get(studentId, tid);
  if (!activeAssignment) {
    return res.status(403).json({
      error:
        'You can only book scheduled classes with teachers assigned to your account via an approved booking or admin enrollment.',
    });
  }

  // Verify subject exists and is taught by this teacher (or already enrolled for this subject)
  const teachesSubject = db
    .prepare(
      `SELECT 1 FROM teacher_subjects WHERE teacher_id = ? AND subject_id = ?
       UNION
       SELECT 1 FROM enrollments WHERE student_id = ? AND teacher_id = ? AND subject_id = ? AND status = 'active'`
    )
    .get(tid, sid, studentId, tid, sid);
  if (!teachesSubject) {
    return res.status(400).json({
      error: 'The selected teacher does not teach this subject.',
    });
  }

  const resolvedRate = getStudentTeacherResolvedRate(studentId, tid);
  if (!resolvedRate) {
    return res.status(404).json({ error: 'Teacher pricing profile not found.' });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    // 1. Prevent duplicate double-submit
    const duplicate = db
      .prepare(
        `SELECT id FROM class_sessions
         WHERE student_id = ? AND teacher_id = ? AND scheduled_start_utc = ? AND status = 'Scheduled'`
      )
      .get(studentId, tid, startIso);
    if (duplicate) {
      db.exec('ROLLBACK;');
      return res.status(409).json({
        error: 'This exact class time slot is already booked.',
      });
    }

    // 2. Prevent student double booking / overlapping schedules
    const studentOverlap = db
      .prepare(
        `SELECT id FROM class_sessions
         WHERE student_id = ?
           AND status = 'Scheduled'
           AND scheduled_start_utc < ?
           AND scheduled_end_utc > ?`
      )
      .get(studentId, endIso, startIso);
    if (studentOverlap) {
      db.exec('ROLLBACK;');
      return res.status(409).json({
        error: 'You already have another scheduled class overlapping this time slot.',
      });
    }

    // 3. Prevent teacher double booking / overlapping schedules
    const teacherOverlap = db
      .prepare(
        `SELECT id FROM class_sessions
         WHERE teacher_id = ?
           AND status = 'Scheduled'
           AND scheduled_start_utc < ?
           AND scheduled_end_utc > ?`
      )
      .get(tid, endIso, startIso);
    if (teacherOverlap) {
      db.exec('ROLLBACK;');
      return res.status(409).json({
        error: 'The selected teacher already has a scheduled class overlapping this time slot.',
      });
    }

    db.prepare(
      `INSERT OR IGNORE INTO enrollments (student_id, teacher_id, subject_id, schedule_summary)
       VALUES (?, ?, ?, ?)`
    ).run(studentId, tid, sid, `${duration} min booked session`);

    const enrollment = db
      .prepare(
        'SELECT id FROM enrollments WHERE student_id = ? AND teacher_id = ? AND subject_id = ?'
      )
      .get(studentId, tid, sid) as { id: number };

    const info = db
      .prepare(
        `INSERT INTO class_sessions (
          enrollment_id, student_id, teacher_id, subject_id,
          scheduled_start_utc, scheduled_end_utc, scheduled_timezone,
          duration_minutes, rate_snapshot, currency_snapshot, rate_source, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', ?)`
      )
      .run(
        enrollment.id,
        studentId,
        tid,
        sid,
        startIso,
        endIso,
        String(timezone || req.authUser!.timezone || 'UTC'),
        duration,
        resolvedRate.rate,
        resolvedRate.currency,
        resolvedRate.source,
        notes ? String(notes).trim() : ''
      );

    createNotification({
      userId: teacherRow.user_id,
      type: 'schedule',
      title: 'New Class Scheduled',
      body: `${req.authUser!.fullName} scheduled a ${duration}-minute class (${resolvedRate.rate} ${resolvedRate.currency}/hr).`,
    });

    db.exec('COMMIT;');
    res.status(201).json({
      classSessionId: Number(info.lastInsertRowid),
      rateSnapshot: resolvedRate.rate,
      currencySnapshot: resolvedRate.currency,
      rateSource: resolvedRate.source,
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

// Case B: Student informs teacher BEFORE scheduled class -> Student Cancelled in Advance (No charge, no earning)
studentRouter.post('/classes/:id/cancel-advance', (req: AuthedRequest, res) => {
  const studentId = req.authUser!.studentId!;
  const classId = Number(req.params.id);
  const reason = String(req.body?.reason || '').trim();
  if (!reason) {
    return res.status(400).json({ error: 'Please provide a cancellation reason.' });
  }

  const session = db
    .prepare('SELECT * FROM class_sessions WHERE id = ? AND student_id = ?')
    .get(classId, studentId) as Record<string, unknown> | undefined;
  if (!session) return res.status(404).json({ error: 'Class session not found.' });
  if (session.status !== 'Scheduled') {
    return res.status(400).json({ error: 'Only scheduled classes can be cancelled.' });
  }

  const nowIso = new Date().toISOString();
  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: String(session.scheduled_start_utc),
    scheduledDurationMinutes: Number(session.duration_minutes),
    rateSnapshot: Number(session.rate_snapshot),
    teacherPresent: false,
    studentPresent: false,
    studentCancelledInAdvance: true,
    cancellationTimestamp: nowIso,
    hasTeacherEvidence: false,
  });

  if (outcome.policyCase !== 'CASE_B') {
    return res.status(400).json({
      error:
        'Cancellation occurred after the scheduled start time and cannot be marked as Student Cancelled in Advance.',
    });
  }

  db.prepare(
    `UPDATE class_sessions
     SET status = ?, student_attendance_status = ?, cancellation_timestamp = ?,
         cancellation_reason = ?, attendance_confirmation_source = ?
     WHERE id = ?`
  ).run(
    outcome.classStatus,
    outcome.studentAttendanceStatus,
    nowIso,
    reason,
    outcome.confirmationSource,
    classId
  );

  db.prepare(
    `INSERT INTO attendance_audit_logs (class_session_id, changed_by_user_id, changed_by_role, previous_status, new_status, reason)
     VALUES (?, ?, 'student', 'Scheduled', ?, ?)`
  ).run(classId, req.authUser!.id, outcome.classStatus, reason);

  const teacher = db
    .prepare('SELECT user_id FROM teachers WHERE id = ?')
    .get(Number(session.teacher_id)) as { user_id: number };
  createNotification({
    userId: teacher.user_id,
    type: 'cancellation',
    title: 'Class Cancelled in Advance by Student',
    body: `${req.authUser!.fullName} notified in advance: "${reason}". No charge applied; ready to reschedule.`,
  });

  res.json({ status: outcome.classStatus, feeAmount: 0 });
});

studentRouter.post('/homework/:id/submit', (req: AuthedRequest, res) => {
  const studentId = req.authUser!.studentId!;
  const homeworkId = Number(req.params.id);
  const { submissionText, attachmentName } = req.body ?? {};
  if (!submissionText) {
    return res.status(400).json({ error: 'Submission text is required.' });
  }
  const hw = db
    .prepare('SELECT id, teacher_id, title FROM homework WHERE id = ? AND student_id = ?')
    .get(homeworkId, studentId) as { id: number; teacher_id: number; title: string } | undefined;
  if (!hw) return res.status(404).json({ error: 'Homework not found.' });

  db.prepare(
    `INSERT INTO homework_submissions (homework_id, student_id, submission_text, attachment_name)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(homework_id) DO UPDATE SET
       submission_text = excluded.submission_text,
       attachment_name = excluded.attachment_name,
       submitted_at = datetime('now')`
  ).run(homeworkId, studentId, String(submissionText), attachmentName ?? null);

  db.prepare("UPDATE homework SET status = 'Submitted' WHERE id = ?").run(homeworkId);
  res.json({ ok: true });
});

studentRouter.post('/exams/:submissionId/submit', (req: AuthedRequest, res) => {
  const studentId = req.authUser!.studentId!;
  const submissionId = Number(req.params.submissionId);
  const { responseText, audioNote } = req.body ?? {};
  if (!responseText && !audioNote) {
    return res.status(400).json({ error: 'Please provide your written or recitation submission.' });
  }
  const sub = db
    .prepare('SELECT id FROM exam_submissions WHERE id = ? AND student_id = ?')
    .get(submissionId, studentId);
  if (!sub) return res.status(404).json({ error: 'Exam assignment not found.' });

  db.prepare(
    `UPDATE exam_submissions
     SET response_text = ?, audio_note = ?, status = 'Submitted', submitted_at = datetime('now')
     WHERE id = ?`
  ).run(String(responseText || ''), String(audioNote || ''), submissionId);

  res.json({ ok: true });
});

studentRouter.post('/reviews', (req: AuthedRequest, res) => {
  const studentId = req.authUser!.studentId!;
  const { teacherId, rating, comment } = req.body ?? {};
  const numRating = Number(rating);
  if (!teacherId || !comment || numRating < 1 || numRating > 5) {
    return res.status(400).json({ error: 'Valid teacher, rating (1-5), and comment required.' });
  }

  // Only genuine eligible students with at least one verified completed class can review
  const verifiedClass = db
    .prepare(
      "SELECT id FROM class_sessions WHERE student_id = ? AND teacher_id = ? AND status = 'Completed' LIMIT 1"
    )
    .get(studentId, Number(teacherId));
  if (!verifiedClass) {
    return res.status(403).json({
      error: 'Reviews can only be submitted after completing a verified class with this teacher.',
    });
  }

  db.prepare(
    `INSERT INTO reviews (teacher_id, student_id, rating, comment, is_approved)
     VALUES (?, ?, ?, ?, 1)
     ON CONFLICT(teacher_id, student_id) DO UPDATE SET
       rating = excluded.rating,
       comment = excluded.comment`
  ).run(Number(teacherId), studentId, numRating, String(comment).trim());

  res.json({ ok: true });
});

studentRouter.get('/progress-report', (req: AuthedRequest, res) => {
  const studentId = req.authUser!.studentId!;
  const summary = getStudentSummary(studentId, req.authUser!.id);
  res.json({
    generatedAt: new Date().toISOString(),
    student: req.authUser,
    ...summary,
  });
});
