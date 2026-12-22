import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  type AuthedRequest,
  createNotification,
  ensureRoleProfileRow,
  getAuthUserById,
  logAudit,
  logEmail,
  requireAuth,
  requireRole,
} from '../auth';
import { BOOKS_STORAGE_DIR, db } from '../db';
import { countPdfPages } from '../pdfHelper';
import { evaluateAttendancePolicy, roundMoney } from '../../src/shared/financeAndPolicy';
import { getStudentTeacherResolvedRate } from './publicAndAuth';
import type { CurrencyCode } from '../../src/shared/types';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('admin'));

adminRouter.get('/dashboard', (_req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const settings = db
    .prepare('SELECT * FROM admin_settings WHERE id = 1')
    .get() as Record<string, unknown>;

  const users = db
    .prepare(
      `SELECT u.id, u.email, u.role, u.can_teach_as_admin, u.full_name, u.country, u.timezone,
              u.preferred_language, u.whatsapp, u.email_verified, u.account_status, u.created_at,
              s.id AS student_id, t.id AS teacher_id, t.default_hourly_rate, t.currency AS teacher_currency,
              t.qualifications, t.qualifications_json, t.experience_years, t.online_experience_years,
              t.experience_description, t.teaching_specializations_json, t.languages_json,
              t.bio, t.profile_review_status
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       LEFT JOIN teachers t ON t.user_id = u.id
       ORDER BY u.id ASC`
    )
    .all() as Record<string, unknown>[];

  const bookings = db
    .prepare(
      `SELECT b.*, sub.name AS subject_name,
              ptu.full_name AS preferred_teacher_name,
              atu.full_name AS assigned_teacher_name
       FROM bookings b
       JOIN subjects sub ON sub.id = b.subject_id
       LEFT JOIN teachers pt ON pt.id = b.preferred_teacher_id
       LEFT JOIN users ptu ON ptu.id = pt.user_id
       LEFT JOIN teachers at ON at.id = b.assigned_teacher_id
       LEFT JOIN users atu ON atu.id = at.user_id
       ORDER BY b.created_at DESC`
    )
    .all();

  const enrollments = db
    .prepare(
      `SELECT e.*, su.full_name AS student_name, tu.full_name AS teacher_name, sub.name AS subject_name
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       JOIN users su ON su.id = s.user_id
       JOIN teachers t ON t.id = e.teacher_id
       JOIN users tu ON tu.id = t.user_id
       JOIN subjects sub ON sub.id = e.subject_id
       ORDER BY e.id DESC`
    )
    .all();

  // Individual Student Pricing Overview & Teacher Default Rates
  const individualRates = db
    .prepare(
      `SELECT str.*, su.full_name AS student_name, su.email AS student_email,
              tu.full_name AS teacher_name, t.default_hourly_rate, t.currency AS teacher_currency,
              uu.full_name AS updated_by_name
       FROM student_teacher_rates str
       JOIN students s ON s.id = str.student_id
       JOIN users su ON su.id = s.user_id
       JOIN teachers t ON t.id = str.teacher_id
       JOIN users tu ON tu.id = t.user_id
       JOIN users uu ON uu.id = str.updated_by_user_id
       ORDER BY str.updated_at DESC`
    )
    .all();

  const rateChangeHistory = db
    .prepare(
      `SELECT rch.*, tu.full_name AS teacher_name, su.full_name AS student_name, cu.full_name AS changed_by_name
       FROM rate_change_history rch
       JOIN teachers t ON t.id = rch.teacher_id
       JOIN users tu ON tu.id = t.user_id
       LEFT JOIN students s ON s.id = rch.student_id
       LEFT JOIN users su ON su.id = s.user_id
       JOIN users cu ON cu.id = rch.changed_by_user_id
       ORDER BY rch.created_at DESC
       LIMIT 100`
    )
    .all();

  const classes = db
    .prepare(
      `SELECT cs.*, sub.name AS subject_name, su.full_name AS student_name, tu.full_name AS teacher_name,
              COALESCE(fe.amount, 0) AS fee_amount, COALESCE(fe.status, 'none') AS fee_status,
              COALESCE(te.amount, 0) AS earning_amount, COALESCE(te.status, 'none') AS earning_status
       FROM class_sessions cs
       JOIN subjects sub ON sub.id = cs.subject_id
       JOIN students s ON s.id = cs.student_id
       JOIN users su ON su.id = s.user_id
       JOIN teachers t ON t.id = cs.teacher_id
       JOIN users tu ON tu.id = t.user_id
       LEFT JOIN student_fee_entries fe ON fe.class_session_id = cs.id
       LEFT JOIN teacher_earnings te ON te.class_session_id = cs.id
       ORDER BY cs.scheduled_start_utc DESC`
    )
    .all() as Record<string, unknown>[];

  const attendanceAuditLogs = db
    .prepare(
      `SELECT aal.*, u.full_name AS actor_name
       FROM attendance_audit_logs aal
       JOIN users u ON u.id = aal.changed_by_user_id
       ORDER BY aal.created_at DESC
       LIMIT 100`
    )
    .all();

  const payments = db
    .prepare(
      `SELECT sp.*, su.full_name AS student_name, su.email AS student_email,
              (SELECT COUNT(*) FROM student_payment_fee_items spfi WHERE spfi.payment_id = sp.id) AS linked_fee_count,
              (SELECT COALESCE(SUM(spfi.amount), 0) FROM student_payment_fee_items spfi WHERE spfi.payment_id = sp.id) AS linked_fee_sum
       FROM student_payments sp
       JOIN students s ON s.id = sp.student_id
       JOIN users su ON su.id = s.user_id
       ORDER BY sp.created_at DESC`
    )
    .all();

  const withdrawalRequests = db
    .prepare(
      `SELECT wr.*, tu.full_name AS teacher_name, tu.email AS teacher_email,
              tp.external_reference, tp.paid_at,
              (SELECT COUNT(*) FROM withdrawal_request_items wri WHERE wri.withdrawal_request_id = wr.id) AS linked_earning_count
       FROM withdrawal_requests wr
       JOIN teachers t ON t.id = wr.teacher_id
       JOIN users tu ON tu.id = t.user_id
       LEFT JOIN teacher_payouts tp ON tp.withdrawal_request_id = wr.id
       ORDER BY wr.requested_at DESC`
    )
    .all();

  const feeEntries = db
    .prepare(
      `SELECT fe.*, su.full_name AS student_name, tu.full_name AS teacher_name,
              cs.scheduled_start_utc, cs.status AS class_status
       FROM student_fee_entries fe
       JOIN students s ON s.id = fe.student_id
       JOIN users su ON su.id = s.user_id
       JOIN teachers t ON t.id = fe.teacher_id
       JOIN users tu ON tu.id = t.user_id
       JOIN class_sessions cs ON cs.id = fe.class_session_id
       ORDER BY fe.created_at DESC`
    )
    .all() as Record<string, unknown>[];

  const earningEntries = db
    .prepare(
      `SELECT te.*, tu.full_name AS teacher_name, su.full_name AS student_name,
              cs.scheduled_start_utc, cs.status AS class_status
       FROM teacher_earnings te
       JOIN teachers t ON t.id = te.teacher_id
       JOIN users tu ON tu.id = t.user_id
       JOIN students s ON s.id = te.student_id
       JOIN users su ON su.id = s.user_id
       JOIN class_sessions cs ON cs.id = te.class_session_id
       ORDER BY te.created_at DESC`
    )
    .all() as Record<string, unknown>[];

  const financialAdjustments = db
    .prepare(
      `SELECT fa.*, su.full_name AS student_name, tu.full_name AS teacher_name,
              cu.full_name AS created_by_name
       FROM financial_adjustments fa
       LEFT JOIN students s ON s.id = fa.student_id
       LEFT JOIN users su ON su.id = s.user_id
       LEFT JOIN teachers t ON t.id = fa.teacher_id
       LEFT JOIN users tu ON tu.id = t.user_id
       JOIN users cu ON cu.id = fa.created_by_user_id
       ORDER BY fa.created_at DESC
       LIMIT 100`
    )
    .all();

  const sumByCurrency = (rows: Record<string, unknown>[], cur: CurrencyCode, status?: string) =>
    roundMoney(
      rows
        .filter((r) => r.currency === cur && (!status || r.status === status))
        .reduce((acc, r) => acc + Number(r.amount), 0)
    );

  const books = db
    .prepare(
      `SELECT b.*, s.name AS subject_name FROM books b JOIN subjects s ON s.id = b.subject_id ORDER BY b.subject_id, b.sort_order`
    )
    .all();

  const exams = db
    .prepare(
      `SELECT ex.*, s.name AS subject_name FROM exams ex JOIN subjects s ON s.id = ex.subject_id ORDER BY ex.id DESC`
    )
    .all();

  const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort_order ASC').all();
  const faqs = db.prepare('SELECT * FROM chatbot_faq ORDER BY sort_order ASC').all();
  const reviews = db
    .prepare(
      `SELECT r.*, su.full_name AS student_name, tu.full_name AS teacher_name
       FROM reviews r
       JOIN students s ON s.id = r.student_id JOIN users su ON su.id = s.user_id
       JOIN teachers t ON t.id = r.teacher_id JOIN users tu ON tu.id = t.user_id
       ORDER BY r.created_at DESC`
    )
    .all();
  const emailLogs = db
    .prepare('SELECT * FROM email_logs ORDER BY created_at DESC LIMIT 50')
    .all();
  const auditLogs = db
    .prepare(
      `SELECT al.*, u.full_name AS actor_name
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    )
    .all();

  const isTeacherCapable = (u: Record<string, unknown>) =>
    u.role === 'teacher' || (u.role === 'admin' && Boolean(u.can_teach_as_admin));

  res.json({
    overview: {
      totalStudents: users.filter((u) => u.role === 'student').length,
      activeStudents: users.filter(
        (u) => u.role === 'student' && u.account_status === 'active'
      ).length,
      totalTeachers: users.filter(isTeacherCapable).length,
      activeTeachers: users.filter(
        (u) => isTeacherCapable(u) && u.account_status === 'active'
      ).length,
      newBookings: (bookings as { status: string }[]).filter((b) => b.status === 'Pending')
        .length,
      upcomingClasses: classes.filter((c) => c.status === 'Scheduled').length,
      completedClasses: classes.filter((c) => c.status === 'Completed').length,
      cancelledClasses: classes.filter((c) =>
        String(c.status).includes('Cancelled')
      ).length,
      teacherAbsences: classes.filter((c) => c.status === 'Teacher Absent').length,
      studentAbsencesNoNotice: classes.filter(
        (c) => c.status === 'Student Absent — No Prior Notice'
      ).length,
      disputedAttendance: classes.filter(
        (c) =>
          c.dispute_status === 'disputed' ||
          c.status === 'Disputed — Pending Admin Review'
      ).length,
      pendingWithdrawals: (withdrawalRequests as { status: string }[]).filter((w) =>
        ['Pending', 'Under Review', 'Approved'].includes(w.status)
      ).length,
      financials: {
        USD: {
          totalStudentFees: sumByCurrency(feeEntries, 'USD'),
          paidStudentFees: sumByCurrency(feeEntries, 'USD', 'paid'),
          outstandingStudentFees: sumByCurrency(feeEntries, 'USD', 'unpaid'),
          waivedStudentFees: sumByCurrency(feeEntries, 'USD', 'waived'),
          totalTeacherEarnings: roundMoney(
            earningEntries
              .filter((r) => r.currency === 'USD' && r.status !== 'reversed')
              .reduce((acc, r) => acc + Number(r.amount), 0)
          ),
          pendingTeacherEarnings: sumByCurrency(earningEntries, 'USD', 'pending'),
          availableTeacherEarnings: sumByCurrency(earningEntries, 'USD', 'available'),
          withdrawnTeacherEarnings: sumByCurrency(earningEntries, 'USD', 'withdrawn'),
        },
        PKR: {
          totalStudentFees: sumByCurrency(feeEntries, 'PKR'),
          paidStudentFees: sumByCurrency(feeEntries, 'PKR', 'paid'),
          outstandingStudentFees: sumByCurrency(feeEntries, 'PKR', 'unpaid'),
          waivedStudentFees: sumByCurrency(feeEntries, 'PKR', 'waived'),
          totalTeacherEarnings: roundMoney(
            earningEntries
              .filter((r) => r.currency === 'PKR' && r.status !== 'reversed')
              .reduce((acc, r) => acc + Number(r.amount), 0)
          ),
          pendingTeacherEarnings: sumByCurrency(earningEntries, 'PKR', 'pending'),
          availableTeacherEarnings: sumByCurrency(earningEntries, 'PKR', 'available'),
          withdrawnTeacherEarnings: sumByCurrency(earningEntries, 'PKR', 'withdrawn'),
        },
      },
      safepayEnvironment: settings.safepay_environment,
    },
    settings,
    users,
    bookings,
    enrollments,
    individualRates,
    rateChangeHistory,
    classes,
    attendanceAuditLogs,
    payments,
    feeEntries,
    earningEntries,
    withdrawalRequests,
    financialAdjustments,
    books,
    exams,
    subjects,
    faqs,
    reviews,
    emailLogs,
    auditLogs,
  });
});

adminRouter.patch('/users/:id/status', (req: AuthedRequest, res) => {
  const userId = Number(req.params.id);
  const { accountStatus } = req.body ?? {};
  if (!['pending', 'active', 'suspended'].includes(String(accountStatus))) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  if (userId === req.authUser!.id && accountStatus === 'suspended') {
    return res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
  }
  const existing = db
    .prepare('SELECT id, email, full_name, role, account_status FROM users WHERE id = ?')
    .get(userId) as
    | { id: number; email: string; full_name: string; role: string; account_status: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'User account not found.' });

  db.prepare("UPDATE users SET account_status = ?, updated_at = datetime('now') WHERE id = ?").run(
    String(accountStatus),
    userId
  );

  if (existing.role === 'teacher') {
    const nextReviewStatus =
      accountStatus === 'active'
        ? 'approved'
        : accountStatus === 'suspended'
          ? 'rejected'
          : 'pending_review';
    db.prepare(
      "UPDATE teachers SET profile_review_status = ?, updated_at = datetime('now') WHERE user_id = ?"
    ).run(nextReviewStatus, userId);

    if (accountStatus === 'active' && existing.account_status !== 'active') {
      createNotification({
        userId,
        type: 'account_status',
        title: 'Teacher Application Approved',
        body: 'Alhamdulillah! Your teacher application has been approved by Academy Administration. Your public profile and classroom controls are now active.',
        link: 'dashboard',
      });
      logEmail({
        recipientEmail: existing.email,
        subject: 'Teacher Account Approved — Ishaat Al Quran Academy',
        bodyPreview: `Assalamu Alaykum ${existing.full_name}, your teacher application has been approved and your account is now active.`,
      });
    }
  }

  logAudit({
    actorUserId: req.authUser!.id,
    actorRole: 'admin',
    action: 'user_status_updated',
    entityType: 'users',
    entityId: userId,
    details: { accountStatus, previousStatus: existing.account_status },
  });
  res.json({ ok: true });
});

adminRouter.patch('/users/:id/role', (req: AuthedRequest, res) => {
  const userId = Number(req.params.id);
  const { role, canTeachAsAdmin, activateAccount } = req.body ?? {};
  if (!['student', 'teacher', 'admin'].includes(String(role))) {
    return res.status(400).json({ error: 'Invalid role. Must be student, teacher, or admin.' });
  }
  const nextRole = String(role) as 'student' | 'teacher' | 'admin';
  const nextCanTeach = nextRole === 'admin' && Boolean(canTeachAsAdmin);

  if (userId === req.authUser!.id && nextRole !== 'admin') {
    return res.status(400).json({
      error: 'You cannot remove your own administrator role while logged in.',
    });
  }

  const existing = db
    .prepare('SELECT id, email, role, can_teach_as_admin, account_status FROM users WHERE id = ?')
    .get(userId) as
    | {
        id: number;
        email: string;
        role: string;
        can_teach_as_admin: number;
        account_status: string;
      }
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'User account not found.' });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const nextStatus =
      activateAccount && existing.account_status === 'pending'
        ? 'active'
        : existing.account_status;

    db.prepare(
      `UPDATE users
       SET role = ?, can_teach_as_admin = ?, account_status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextRole, nextCanTeach ? 1 : 0, nextStatus, userId);

    ensureRoleProfileRow(userId, nextRole, nextCanTeach);

    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'user_role_updated',
      entityType: 'users',
      entityId: userId,
      details: {
        email: existing.email,
        previousRole: existing.role,
        previousCanTeachAsAdmin: Boolean(existing.can_teach_as_admin),
        newRole: nextRole,
        newCanTeachAsAdmin: nextCanTeach,
        accountStatus: nextStatus,
      },
    });
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: (err as Error).message });
  }

  res.json({ ok: true, user: getAuthUserById(userId) });
});

adminRouter.post('/bookings/:id/decision', (req: AuthedRequest, res) => {
  const bookingId = Number(req.params.id);
  const { status, assignedTeacherId, adminNotes } = req.body ?? {};
  if (!['Approved', 'Rejected', 'Cancelled', 'Pending'].includes(String(status))) {
    return res.status(400).json({ error: 'Invalid booking status.' });
  }

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as
    | Record<string, unknown>
    | undefined;
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });

  let agreedRate = booking.agreed_hourly_rate;
  let currency = booking.currency;
  const teacherId = assignedTeacherId
    ? Number(assignedTeacherId)
    : booking.preferred_teacher_id
      ? Number(booking.preferred_teacher_id)
      : null;

  if (teacherId) {
    const teacher = db
      .prepare('SELECT default_hourly_rate, currency FROM teachers WHERE id = ?')
      .get(teacherId) as { default_hourly_rate: number; currency: CurrencyCode } | undefined;
    if (teacher) {
      agreedRate = teacher.default_hourly_rate;
      currency = teacher.currency;
    }
  }

  db.prepare(
    `UPDATE bookings
     SET status = ?, assigned_teacher_id = ?, agreed_hourly_rate = ?, currency = ?,
         admin_notes = COALESCE(?, admin_notes), updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(status),
    teacherId,
    agreedRate !== undefined && agreedRate !== null ? Number(agreedRate) : null,
    currency ? String(currency) : null,
    adminNotes !== undefined ? String(adminNotes) : null,
    bookingId
  );

  logEmail({
    recipientEmail: String(booking.email),
    subject: `Booking ${booking.booking_code} Update: ${status}`,
    bodyPreview: `Your booking ${booking.booking_code} status is now ${status}.`,
  });

  logAudit({
    actorUserId: req.authUser!.id,
    actorRole: 'admin',
    action: 'booking_decision',
    entityType: 'bookings',
    entityId: bookingId,
    details: { status, assignedTeacherId: teacherId },
  });

  res.json({ ok: true });
});

adminRouter.post('/enrollments', (req: AuthedRequest, res) => {
  const { studentId, teacherId, subjectId, scheduleSummary } = req.body ?? {};
  if (!studentId || !teacherId || !subjectId) {
    return res.status(400).json({ error: 'Student, teacher, and subject are required.' });
  }
  db.prepare(
    `INSERT OR IGNORE INTO enrollments (student_id, teacher_id, subject_id, schedule_summary)
     VALUES (?, ?, ?, ?)`
  ).run(
    Number(studentId),
    Number(teacherId),
    Number(subjectId),
    String(scheduleSummary || 'Assigned by Admin')
  );
  res.status(201).json({ ok: true });
});

// Admin can authorize and update teacher default rate OR individual student rate with full history log
adminRouter.put('/rates', (req: AuthedRequest, res) => {
  const { teacherId, studentId, hourlyRate, currency, reason } = req.body ?? {};
  const numericRate = Number(hourlyRate);
  const cur: CurrencyCode = currency === 'PKR' ? 'PKR' : 'USD';
  if (!teacherId || !Number.isFinite(numericRate) || numericRate <= 0 || !reason) {
    return res
      .status(400)
      .json({ error: 'Teacher, positive hourly rate, currency, and reason are required.' });
  }

  if (studentId) {
    const resolvedBefore = getStudentTeacherResolvedRate(
      Number(studentId),
      Number(teacherId)
    );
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
      Number(studentId),
      Number(teacherId),
      numericRate,
      cur,
      String(reason),
      req.authUser!.id
    );
    db.prepare(
      `INSERT INTO rate_change_history (teacher_id, student_id, previous_rate, previous_currency, new_rate, currency, reason, changed_by_user_id, changed_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin')`
    ).run(
      Number(teacherId),
      Number(studentId),
      resolvedBefore?.rate ?? null,
      resolvedBefore?.currency ?? null,
      numericRate,
      cur,
      String(reason),
      req.authUser!.id
    );
  } else {
    const t = db
      .prepare('SELECT default_hourly_rate, currency FROM teachers WHERE id = ?')
      .get(Number(teacherId)) as
      | { default_hourly_rate: number; currency: CurrencyCode }
      | undefined;
    if (!t) return res.status(404).json({ error: 'Teacher not found.' });
    db.prepare(
      'UPDATE teachers SET default_hourly_rate = ?, currency = ? WHERE id = ?'
    ).run(numericRate, cur, Number(teacherId));
    db.prepare(
      `INSERT INTO rate_change_history (teacher_id, student_id, previous_rate, previous_currency, new_rate, currency, reason, changed_by_user_id, changed_by_role)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'admin')`
    ).run(
      Number(teacherId),
      t.default_hourly_rate,
      t.currency,
      numericRate,
      cur,
      String(reason),
      req.authUser!.id
    );
  }

  logAudit({
    actorUserId: req.authUser!.id,
    actorRole: 'admin',
    action: 'admin_rate_override',
    entityType: 'pricing',
    entityId: `${teacherId}:${studentId ?? 'default'}`,
    details: { hourlyRate: numericRate, currency: cur, reason },
  });

  res.json({ ok: true });
});

// Admin removal of individual student rate override (reverts future classes to teacher default)
adminRouter.delete('/rates', (req: AuthedRequest, res) => {
  const teacherId = Number(req.body?.teacherId || req.query.teacherId || 0);
  const studentId = Number(req.body?.studentId || req.query.studentId || 0);
  const reason = String(
    req.body?.reason ||
      req.query.reason ||
      'Admin removed individual rate override; reverted to teacher default rate'
  ).trim();
  if (!teacherId || !studentId) {
    return res.status(400).json({ error: 'teacherId and studentId are required.' });
  }

  const existing = db
    .prepare(
      'SELECT hourly_rate, currency FROM student_teacher_rates WHERE student_id = ? AND teacher_id = ?'
    )
    .get(studentId, teacherId) as
    | { hourly_rate: number; currency: CurrencyCode }
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Individual rate override not found.' });
  }

  const teacher = db
    .prepare('SELECT default_hourly_rate, currency FROM teachers WHERE id = ?')
    .get(teacherId) as { default_hourly_rate: number; currency: CurrencyCode };

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      'DELETE FROM student_teacher_rates WHERE student_id = ? AND teacher_id = ?'
    ).run(studentId, teacherId);

    db.prepare(
      `INSERT INTO rate_change_history (teacher_id, student_id, previous_rate, previous_currency, new_rate, currency, reason, changed_by_user_id, changed_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin')`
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

    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'admin_individual_rate_removed',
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
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

// Admin Policy Control: Attendance Dispute Review & Authorized Correction
adminRouter.post('/attendance/:classSessionId/resolve', (req: AuthedRequest, res) => {
  const classId = Number(req.params.classSessionId);
  const {
    teacherPresent,
    studentPresent,
    studentCancelledInAdvance,
    actualBillableMinutes,
    adminReason,
  } = req.body ?? {};

  if (!adminReason || String(adminReason).trim().length < 3) {
    return res
      .status(400)
      .json({ error: 'A clear administrative reason is required for attendance corrections.' });
  }

  const session = db
    .prepare('SELECT * FROM class_sessions WHERE id = ?')
    .get(classId) as Record<string, unknown> | undefined;
  if (!session) return res.status(404).json({ error: 'Class session not found.' });

  const existingFee = db
    .prepare('SELECT * FROM student_fee_entries WHERE class_session_id = ?')
    .get(classId) as { id: number; status: string } | undefined;
  const existingEarning = db
    .prepare('SELECT * FROM teacher_earnings WHERE class_session_id = ?')
    .get(classId) as { id: number; status: string } | undefined;

  if (
    existingFee?.status === 'paid' ||
    existingEarning?.status === 'withdrawn' ||
    existingEarning?.status === 'pending'
  ) {
    return res.status(409).json({
      error:
        'Cannot automatically overwrite a class whose fee is paid or whose earning is withdrawn/reserved. Use Post-Payment Financial Adjustments instead.',
    });
  }

  const cancelTs = session.cancellation_timestamp
    ? String(session.cancellation_timestamp)
    : new Date(new Date(String(session.scheduled_start_utc)).getTime() - 60000).toISOString();

  const outcome = evaluateAttendancePolicy({
    scheduledStartUtc: String(session.scheduled_start_utc),
    scheduledDurationMinutes: Number(session.duration_minutes),
    actualBillableMinutes:
      actualBillableMinutes !== undefined
        ? Number(actualBillableMinutes)
        : Number(session.duration_minutes),
    rateSnapshot: Number(session.rate_snapshot),
    teacherPresent: Boolean(teacherPresent),
    studentPresent: Boolean(studentPresent),
    studentCancelledInAdvance: Boolean(studentCancelledInAdvance),
    cancellationTimestamp: cancelTs,
    hasTeacherEvidence: true,
    hasStudentEvidence: Boolean(studentPresent),
    isAdminOverride: true,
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
           cancellation_reason = CASE WHEN ? = 'CASE_B' THEN ? ELSE cancellation_reason END,
           attendance_confirmation_source = 'admin_override',
           dispute_status = 'resolved',
           dispute_reason = ?,
           completion_verified_at = ?
       WHERE id = ?`
    ).run(
      outcome.classStatus,
      outcome.teacherAttendanceStatus,
      outcome.studentAttendanceStatus,
      outcome.billableMinutes,
      outcome.policyCase,
      cancelTs,
      outcome.policyCase,
      String(adminReason).trim(),
      String(adminReason).trim(),
      outcome.studentCharged ? new Date().toISOString() : null,
      classId
    );

    if (outcome.studentCharged && outcome.feeAmount > 0) {
      db.prepare(
        `INSERT INTO student_fee_entries (student_id, teacher_id, class_session_id, amount, currency, status)
         VALUES (?, ?, ?, ?, ?, 'unpaid')
         ON CONFLICT(class_session_id) DO UPDATE SET
           amount = excluded.amount,
           status = 'unpaid',
           pending_payment_id = NULL`
      ).run(
        Number(session.student_id),
        Number(session.teacher_id),
        classId,
        outcome.feeAmount,
        String(session.currency_snapshot)
      );
    } else {
      db.prepare('DELETE FROM student_fee_entries WHERE class_session_id = ?').run(classId);
    }

    if (outcome.teacherEarned && outcome.teacherEarningAmount > 0) {
      db.prepare(
        `INSERT INTO teacher_earnings (teacher_id, student_id, class_session_id, amount, currency, status)
         VALUES (?, ?, ?, ?, ?, 'available')
         ON CONFLICT(class_session_id) DO UPDATE SET
           amount = excluded.amount,
           status = 'available',
           withdrawal_request_id = NULL`
      ).run(
        Number(session.teacher_id),
        Number(session.student_id),
        classId,
        outcome.teacherEarningAmount,
        String(session.currency_snapshot)
      );
    } else {
      db.prepare('DELETE FROM teacher_earnings WHERE class_session_id = ?').run(classId);
    }

    db.prepare(
      `INSERT INTO attendance_audit_logs (class_session_id, changed_by_user_id, changed_by_role, previous_status, new_status, reason)
       VALUES (?, ?, 'admin', ?, ?, ?)`
    ).run(
      classId,
      req.authUser!.id,
      String(session.status),
      outcome.classStatus,
      String(adminReason).trim()
    );

    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: 'admin_attendance_resolved',
      entityType: 'class_sessions',
      entityId: classId,
      details: {
        previousStatus: session.status,
        newStatus: outcome.classStatus,
        feeAmount: outcome.feeAmount,
        adminReason,
      },
    });

    db.exec('COMMIT;');
    res.json({ outcome });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

// Admin reviews, approves, rejects, or marks manual payout as Paid (settles ONLY linked/reserved earnings!)
adminRouter.post('/withdrawals/:id/action', (req: AuthedRequest, res) => {
  const wrId = Number(req.params.id);
  const { action, adminNote, externalReference } = req.body ?? {};
  if (!['Under Review', 'Approved', 'Rejected', 'Paid'].includes(String(action))) {
    return res.status(400).json({ error: 'Invalid withdrawal action.' });
  }

  if (action === 'Paid' && (!externalReference || String(externalReference).trim().length < 2)) {
    return res
      .status(400)
      .json({ error: 'External bank/payout transaction reference is required when marking Paid.' });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const wr = db
      .prepare('SELECT * FROM withdrawal_requests WHERE id = ?')
      .get(wrId) as Record<string, unknown> | undefined;
    if (!wr) {
      db.exec('ROLLBACK;');
      return res.status(404).json({ error: 'Withdrawal request not found.' });
    }
    if (wr.status === 'Paid' || wr.status === 'Rejected') {
      db.exec('ROLLBACK;');
      return res.status(409).json({ error: `Request is already ${wr.status}.` });
    }

    if (action === 'Paid') {
      const linkedItems = db
        .prepare(
          `SELECT wi.earning_id, wi.amount AS item_amount, wi.currency AS item_currency,
                  te.amount AS earning_amount, te.currency AS earning_currency, te.status AS earning_status, te.withdrawal_request_id
           FROM withdrawal_request_items wi
           JOIN teacher_earnings te ON te.id = wi.earning_id
           WHERE wi.withdrawal_request_id = ?`
        )
        .all(wrId) as {
        earning_id: number;
        item_amount: number;
        item_currency: string;
        earning_amount: number;
        earning_currency: string;
        earning_status: string;
        withdrawal_request_id: number | null;
      }[];

      if (linkedItems.length === 0) {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error: 'Withdrawal request has no reserved earning line items to settle.',
        });
      }

      const invalid = linkedItems.find(
        (it) =>
          it.earning_currency !== wr.currency ||
          it.earning_status !== 'pending' ||
          it.withdrawal_request_id !== wrId
      );
      if (invalid) {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error: 'One or more reserved earnings are no longer valid for this withdrawal.',
        });
      }

      const sumItems = roundMoney(
        linkedItems.reduce((acc, it) => acc + Number(it.earning_amount), 0)
      );
      if (sumItems !== roundMoney(Number(wr.amount))) {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error: `Withdrawal amount mismatch (${wr.amount} vs reserved ${sumItems}).`,
        });
      }

      db.prepare(
        `INSERT INTO teacher_payouts (withdrawal_request_id, teacher_id, amount, currency, external_reference, paid_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        wrId,
        Number(wr.teacher_id),
        Number(wr.amount),
        String(wr.currency),
        String(externalReference).trim(),
        req.authUser!.id
      );

      const upd = db
        .prepare(
          `UPDATE teacher_earnings
           SET status = 'withdrawn'
           WHERE withdrawal_request_id = ? AND teacher_id = ? AND status = 'pending'`
        )
        .run(wrId, Number(wr.teacher_id));
      if (upd.changes !== linkedItems.length) {
        throw new Error('Failed to settle exact reserved teacher earnings.');
      }

      db.prepare(
        `UPDATE teachers SET last_withdrawal_paid_at = datetime('now') WHERE id = ?`
      ).run(Number(wr.teacher_id));
    } else if (action === 'Rejected') {
      // Release ONLY earnings reserved for this withdrawal back to available
      db.prepare(
        `UPDATE teacher_earnings
         SET status = 'available', withdrawal_request_id = NULL
         WHERE withdrawal_request_id = ? AND teacher_id = ? AND status = 'pending'`
      ).run(wrId, Number(wr.teacher_id));
    }

    db.prepare(
      `UPDATE withdrawal_requests
       SET status = ?, admin_note = COALESCE(?, admin_note), reviewed_by_user_id = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(action),
      adminNote !== undefined ? String(adminNote) : null,
      req.authUser!.id,
      wrId
    );

    const teacherUser = db
      .prepare('SELECT user_id FROM teachers WHERE id = ?')
      .get(Number(wr.teacher_id)) as { user_id: number };
    createNotification({
      userId: teacherUser.user_id,
      type: 'withdrawal',
      title: `Withdrawal Request ${action}`,
      body:
        action === 'Paid'
          ? `Your payout of ${wr.amount} ${wr.currency} has been marked Paid (Ref: ${externalReference}).`
          : action === 'Rejected'
            ? `Your withdrawal request was rejected and reserved earnings returned to available. ${adminNote || ''}`
            : `Status updated to ${action}. ${adminNote || ''}`,
      link: 'dashboard',
    });

    logAudit({
      actorUserId: req.authUser!.id,
      actorRole: 'admin',
      action: `withdrawal_${String(action).toLowerCase().replace(/\s+/g, '_')}`,
      entityType: 'withdrawal_requests',
      entityId: wrId,
      details: { amount: wr.amount, currency: wr.currency, externalReference, adminNote },
    });

    db.exec('COMMIT;');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

// Post-Payment Financial Adjustments: Fee Waiver, Payment Credit, Refund Request/Tracking, Teacher Earning Reversal
adminRouter.post('/financial-adjustments', (req: AuthedRequest, res) => {
  const {
    adjustmentType,
    feeEntryId,
    earningId,
    paymentId,
    studentId,
    amount,
    currency,
    reason,
    alsoReverseEarning,
    overrideWithdrawn,
    idempotencyKey,
  } = req.body ?? {};

  if (!reason || String(reason).trim().length < 4) {
    return res
      .status(400)
      .json({ error: 'A clear administrative reason (min 4 characters) is required.' });
  }
  const cleanReason = String(reason).trim();

  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT id FROM financial_adjustments WHERE idempotency_key = ?')
      .get(String(idempotencyKey));
    if (existing) {
      return res.status(409).json({ error: 'Duplicate financial adjustment request blocked.' });
    }
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (adjustmentType === 'fee_waiver') {
      const fid = Number(feeEntryId);
      const fee = db
        .prepare('SELECT * FROM student_fee_entries WHERE id = ?')
        .get(fid) as Record<string, unknown> | undefined;
      if (!fee) {
        db.exec('ROLLBACK;');
        return res.status(404).json({ error: 'Fee entry not found.' });
      }
      if (fee.status !== 'unpaid') {
        db.exec('ROLLBACK;');
        return res.status(409).json({ error: `Fee entry is already ${fee.status}.` });
      }
      if (fee.pending_payment_id) {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error: 'Fee entry is locked inside a pending Safepay checkout session.',
        });
      }

      db.prepare("UPDATE student_fee_entries SET status = 'waived' WHERE id = ?").run(fid);
      const adjInfo = db
        .prepare(
          `INSERT INTO financial_adjustments (
            adjustment_type, student_id, teacher_id, fee_entry_id, amount, currency,
            reason, external_status, idempotency_key, created_by_user_id
          ) VALUES ('fee_waiver', ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`
        )
        .run(
          Number(fee.student_id),
          Number(fee.teacher_id),
          fid,
          Number(fee.amount),
          String(fee.currency),
          cleanReason,
          idempotencyKey ? String(idempotencyKey) : null,
          req.authUser!.id
        );

      if (alsoReverseEarning) {
        const earn = db
          .prepare('SELECT * FROM teacher_earnings WHERE class_session_id = ?')
          .get(Number(fee.class_session_id)) as Record<string, unknown> | undefined;
        if (earn && earn.status === 'available') {
          db.prepare("UPDATE teacher_earnings SET status = 'reversed' WHERE id = ?").run(
            Number(earn.id)
          );
          db.prepare(
            `INSERT INTO financial_adjustments (
              adjustment_type, student_id, teacher_id, earning_id, amount, currency,
              reason, external_status, created_by_user_id
            ) VALUES ('earning_reversal', ?, ?, ?, ?, ?, ?, 'completed', ?)`
          ).run(
            Number(earn.student_id),
            Number(earn.teacher_id),
            Number(earn.id),
            Number(earn.amount),
            String(earn.currency),
            `Paired with fee waiver: ${cleanReason}`,
            req.authUser!.id
          );
        }
      }

      logAudit({
        actorUserId: req.authUser!.id,
        actorRole: 'admin',
        action: 'financial_adjustment_fee_waiver',
        entityType: 'student_fee_entries',
        entityId: fid,
        details: { amount: fee.amount, currency: fee.currency, reason: cleanReason },
      });

      db.exec('COMMIT;');
      return res.status(201).json({ adjustmentId: Number(adjInfo.lastInsertRowid) });
    }

    if (adjustmentType === 'earning_reversal') {
      const eid = Number(earningId);
      const earn = db
        .prepare('SELECT * FROM teacher_earnings WHERE id = ?')
        .get(eid) as Record<string, unknown> | undefined;
      if (!earn) {
        db.exec('ROLLBACK;');
        return res.status(404).json({ error: 'Teacher earning not found.' });
      }
      if (earn.status === 'reversed') {
        db.exec('ROLLBACK;');
        return res.status(409).json({ error: 'Teacher earning is already reversed.' });
      }
      if (earn.status === 'pending') {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error: 'Teacher earning is currently reserved inside a pending withdrawal request. Reject the withdrawal first.',
        });
      }
      if (earn.status === 'withdrawn' && (!overrideWithdrawn || cleanReason.length < 10)) {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error:
            'Already-withdrawn earnings cannot be reversed without explicit override and a detailed administrative reason (min 10 chars).',
        });
      }

      db.prepare("UPDATE teacher_earnings SET status = 'reversed' WHERE id = ?").run(eid);
      const adjInfo = db
        .prepare(
          `INSERT INTO financial_adjustments (
            adjustment_type, student_id, teacher_id, earning_id, amount, currency,
            reason, external_status, idempotency_key, created_by_user_id
          ) VALUES ('earning_reversal', ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`
        )
        .run(
          Number(earn.student_id),
          Number(earn.teacher_id),
          eid,
          Number(earn.amount),
          String(earn.currency),
          cleanReason,
          idempotencyKey ? String(idempotencyKey) : null,
          req.authUser!.id
        );

      logAudit({
        actorUserId: req.authUser!.id,
        actorRole: 'admin',
        action: 'financial_adjustment_earning_reversal',
        entityType: 'teacher_earnings',
        entityId: eid,
        details: {
          previousStatus: earn.status,
          amount: earn.amount,
          currency: earn.currency,
          reason: cleanReason,
        },
      });

      db.exec('COMMIT;');
      return res.status(201).json({ adjustmentId: Number(adjInfo.lastInsertRowid) });
    }

    if (adjustmentType === 'refund_request') {
      const pid = Number(paymentId);
      const payment = db
        .prepare('SELECT * FROM student_payments WHERE id = ?')
        .get(pid) as Record<string, unknown> | undefined;
      if (!payment) {
        db.exec('ROLLBACK;');
        return res.status(404).json({ error: 'Payment not found.' });
      }
      if (payment.status !== 'paid') {
        db.exec('ROLLBACK;');
        return res.status(409).json({ error: 'Only paid transactions can be refunded.' });
      }
      const reqAmount = roundMoney(Number(amount || payment.amount));
      if (!Number.isFinite(reqAmount) || reqAmount <= 0 || reqAmount > Number(payment.amount)) {
        db.exec('ROLLBACK;');
        return res.status(400).json({ error: 'Refund amount must be positive and not exceed paid amount.' });
      }
      const priorRefunds = db
        .prepare(
          `SELECT COALESCE(SUM(amount), 0) AS total
           FROM financial_adjustments
           WHERE payment_id = ? AND adjustment_type IN ('refund_request', 'refund_completed') AND external_status != 'rejected'`
        )
        .get(pid) as { total: number };
      if (roundMoney(Number(priorRefunds.total) + reqAmount) > roundMoney(Number(payment.amount))) {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error: 'Cumulative refund requests cannot exceed the original paid transaction amount.',
        });
      }

      const adjInfo = db
        .prepare(
          `INSERT INTO financial_adjustments (
            adjustment_type, student_id, payment_id, amount, currency,
            reason, external_status, idempotency_key, created_by_user_id
          ) VALUES ('refund_request', ?, ?, ?, ?, ?, 'pending_manual', ?, ?)`
        )
        .run(
          Number(payment.student_id),
          pid,
          reqAmount,
          String(payment.currency),
          cleanReason,
          idempotencyKey ? String(idempotencyKey) : null,
          req.authUser!.id
        );

      logAudit({
        actorUserId: req.authUser!.id,
        actorRole: 'admin',
        action: 'financial_adjustment_refund_requested',
        entityType: 'student_payments',
        entityId: pid,
        details: { amount: reqAmount, currency: payment.currency, reason: cleanReason },
      });

      db.exec('COMMIT;');
      return res.status(201).json({
        adjustmentId: Number(adjInfo.lastInsertRowid),
        externalStatus: 'pending_manual',
      });
    }

    if (adjustmentType === 'payment_credit') {
      const sid = Number(studentId);
      const cur: CurrencyCode = currency === 'PKR' ? 'PKR' : 'USD';
      const amt = roundMoney(Number(amount));
      if (!sid || !Number.isFinite(amt) || amt <= 0) {
        db.exec('ROLLBACK;');
        return res.status(400).json({ error: 'Student and positive credit amount required.' });
      }
      const adjInfo = db
        .prepare(
          `INSERT INTO financial_adjustments (
            adjustment_type, student_id, amount, currency,
            reason, external_status, idempotency_key, created_by_user_id
          ) VALUES ('payment_credit', ?, ?, ?, ?, 'completed', ?, ?)`
        )
        .run(
          sid,
          amt,
          cur,
          cleanReason,
          idempotencyKey ? String(idempotencyKey) : null,
          req.authUser!.id
        );

      logAudit({
        actorUserId: req.authUser!.id,
        actorRole: 'admin',
        action: 'financial_adjustment_payment_credit',
        entityType: 'students',
        entityId: sid,
        details: { amount: amt, currency: cur, reason: cleanReason },
      });

      db.exec('COMMIT;');
      return res.status(201).json({ adjustmentId: Number(adjInfo.lastInsertRowid) });
    }

    db.exec('ROLLBACK;');
    return res.status(400).json({ error: 'Unsupported adjustmentType.' });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

adminRouter.patch('/financial-adjustments/:id/refund-status', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { externalStatus, externalReference } = req.body ?? {};
  if (!['completed', 'rejected'].includes(String(externalStatus))) {
    return res.status(400).json({ error: 'externalStatus must be completed or rejected.' });
  }
  const adj = db
    .prepare('SELECT * FROM financial_adjustments WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  if (!adj) return res.status(404).json({ error: 'Adjustment record not found.' });
  if (adj.external_status !== 'pending_manual') {
    return res.status(409).json({ error: 'Adjustment is no longer pending manual action.' });
  }
  if (externalStatus === 'completed' && !externalReference) {
    return res.status(400).json({ error: 'External Safepay/bank refund reference is required.' });
  }

  db.prepare(
    `UPDATE financial_adjustments
     SET external_status = ?,
         adjustment_type = CASE WHEN ? = 'completed' THEN 'refund_completed' ELSE adjustment_type END,
         external_reference = COALESCE(?, external_reference)
     WHERE id = ?`
  ).run(
    String(externalStatus),
    String(externalStatus),
    externalReference ? String(externalReference).trim() : null,
    id
  );

  logAudit({
    actorUserId: req.authUser!.id,
    actorRole: 'admin',
    action: `financial_adjustment_refund_${externalStatus}`,
    entityType: 'financial_adjustments',
    entityId: id,
    details: { externalReference },
  });

  res.json({ ok: true });
});

adminRouter.post('/books', (req: AuthedRequest, res) => {
  const { subjectId, title, description, fileBase64, fileName, sortOrder } =
    req.body ?? {};
  if (!subjectId || !title || !fileBase64) {
    return res
      .status(400)
      .json({ error: 'Subject, title, and PDF file content are required.' });
  }
  const cleanB64 = String(fileBase64).replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.subarray(0, 4).toString('utf8').includes('%PDF')) {
    return res.status(400).json({ error: 'Uploaded file must be a valid PDF document.' });
  }
  const safeName = `${Date.now()}-${String(fileName || 'book.pdf').replace(
    /[^a-zA-Z0-9._-]/g,
    '_'
  )}`;
  fs.writeFileSync(path.join(BOOKS_STORAGE_DIR, safeName), buffer);
  const pageCount = countPdfPages(buffer);

  const info = db
    .prepare(
      `INSERT INTO books (subject_id, title, description, file_name, page_count, sort_order, is_published, uploaded_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(
      Number(subjectId),
      String(title).trim(),
      String(description || '').trim(),
      safeName,
      pageCount,
      Number(sortOrder || 1),
      req.authUser!.id
    );

  res.status(201).json({ bookId: Number(info.lastInsertRowid), pageCount });
});

adminRouter.patch('/books/:id', (req: AuthedRequest, res) => {
  const bookId = Number(req.params.id);
  const { isPublished, title, description, sortOrder } = req.body ?? {};
  db.prepare(
    `UPDATE books
     SET is_published = COALESCE(?, is_published),
         title = COALESCE(?, title),
         description = COALESCE(?, description),
         sort_order = COALESCE(?, sort_order)
     WHERE id = ?`
  ).run(
    isPublished !== undefined ? (isPublished ? 1 : 0) : null,
    title !== undefined ? String(title) : null,
    description !== undefined ? String(description) : null,
    sortOrder !== undefined ? Number(sortOrder) : null,
    bookId
  );
  res.json({ ok: true });
});

adminRouter.post('/exams', (req: AuthedRequest, res) => {
  const { subjectId, title, examType, instructions, maxScore } = req.body ?? {};
  if (!subjectId || !title || !instructions) {
    return res.status(400).json({ error: 'Subject, title, and instructions required.' });
  }
  const info = db
    .prepare(
      `INSERT INTO exams (subject_id, created_by_user_id, title, exam_type, instructions, max_score)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(subjectId),
      req.authUser!.id,
      String(title),
      ['written', 'recitation', 'quiz'].includes(String(examType))
        ? String(examType)
        : 'written',
      String(instructions),
      Number(maxScore || 100)
    );
  res.status(201).json({ examId: Number(info.lastInsertRowid) });
});

adminRouter.post('/faqs', (req: AuthedRequest, res) => {
  const { question, answer, language } = req.body ?? {};
  if (!question || !answer) {
    return res.status(400).json({ error: 'Question and answer required.' });
  }
  const info = db
    .prepare('INSERT INTO chatbot_faq (question, answer, language) VALUES (?, ?, ?)')
    .run(String(question), String(answer), String(language || 'English'));
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

adminRouter.patch('/reviews/:id', (req: AuthedRequest, res) => {
  const { isApproved } = req.body ?? {};
  db.prepare('UPDATE reviews SET is_approved = ? WHERE id = ?').run(
    isApproved ? 1 : 0,
    Number(req.params.id)
  );
  res.json({ ok: true });
});

adminRouter.patch('/settings', (req: AuthedRequest, res) => {
  const s = req.body ?? {};
  db.prepare(
    `UPDATE admin_settings
     SET academy_name = COALESCE(?, academy_name),
         tagline = COALESCE(?, tagline),
         trial_classes_count = COALESCE(?, trial_classes_count),
         min_payment_usd = COALESCE(?, min_payment_usd),
         pkr_per_usd_rate = COALESCE(?, pkr_per_usd_rate),
         pkr_rate_updated_at = datetime('now'),
         payment_waiting_days = COALESCE(?, payment_waiting_days),
         withdrawal_waiting_days = COALESCE(?, withdrawal_waiting_days),
         allow_partial_payments = COALESCE(?, allow_partial_payments),
         safepay_environment = COALESCE(?, safepay_environment),
         hero_headline = COALESCE(?, hero_headline),
         hero_subheadline = COALESCE(?, hero_subheadline),
         whatsapp_contact = COALESCE(?, whatsapp_contact),
         support_email = COALESCE(?, support_email)
     WHERE id = 1`
  ).run(
    s.academyName ?? null,
    s.tagline ?? null,
    s.trialClassesCount !== undefined ? Number(s.trialClassesCount) : null,
    s.minPaymentUsd !== undefined ? Number(s.minPaymentUsd) : null,
    s.pkrPerUsdRate !== undefined ? Number(s.pkrPerUsdRate) : null,
    s.paymentWaitingDays !== undefined ? Number(s.paymentWaitingDays) : null,
    s.withdrawalWaitingDays !== undefined ? Number(s.withdrawalWaitingDays) : null,
    s.allowPartialPayments !== undefined ? (s.allowPartialPayments ? 1 : 0) : null,
    s.safepayEnvironment === 'live' || s.safepayEnvironment === 'sandbox'
      ? s.safepayEnvironment
      : null,
    s.heroHeadline ?? null,
    s.heroSubheadline ?? null,
    s.whatsappContact ?? null,
    s.supportEmail ?? null
  );
  logAudit({
    actorUserId: req.authUser!.id,
    actorRole: 'admin',
    action: 'admin_settings_updated',
    entityType: 'admin_settings',
    entityId: 1,
    details: s,
  });
  res.json({ ok: true });
});

adminRouter.post('/announcements', (req: AuthedRequest, res) => {
  const { title, body, targetRole } = req.body ?? {};
  if (!title || !body) {
    return res.status(400).json({ error: 'Title and message body required.' });
  }
  const users = (
    targetRole && targetRole !== 'all'
      ? db.prepare('SELECT id FROM users WHERE role = ?').all(String(targetRole))
      : db.prepare('SELECT id FROM users').all()
  ) as { id: number }[];
  for (const u of users) {
    createNotification({
      userId: u.id,
      type: 'announcement',
      title: String(title),
      body: String(body),
    });
  }
  res.json({ sentCount: users.length });
});
