import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import { countPdfPages, generateAcademyBookPdf } from './pdfHelper';
import { resolveCountryDefaults } from '../src/shared/countryData';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const BOOKS_DIR = path.join(DATA_DIR, 'books');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BOOKS_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'ishaat_academy.db');
export const BOOKS_STORAGE_DIR = BOOKS_DIR;

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set<number>(
    (
      db.prepare('SELECT version FROM schema_migrations').all() as {
        version: number;
      }[]
    ).map((r) => r.version)
  );

  if (!applied.has(1)) {
    db.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
        can_teach_as_admin INTEGER NOT NULL DEFAULT 0,
        full_name TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'Pakistan',
        timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
        preferred_language TEXT NOT NULL DEFAULT 'English',
        whatsapp TEXT NOT NULL DEFAULT '',
        avatar_url TEXT,
        email_verified INTEGER NOT NULL DEFAULT 0,
        verification_token TEXT,
        reset_token TEXT,
        reset_expires_at TEXT,
        account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('pending', 'active', 'suspended')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        guardian_name TEXT,
        last_successful_payment_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE teachers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        bio TEXT NOT NULL DEFAULT '',
        qualifications TEXT NOT NULL DEFAULT '',
        experience_years INTEGER NOT NULL DEFAULT 1,
        languages_json TEXT NOT NULL DEFAULT '["English","Urdu"]',
        default_hourly_rate REAL NOT NULL DEFAULT 6.0,
        currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'PKR')),
        available_durations_json TEXT NOT NULL DEFAULT '[30,45,60]',
        is_available INTEGER NOT NULL DEFAULT 1,
        last_withdrawal_paid_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE subjects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        description TEXT NOT NULL,
        focus_areas_json TEXT NOT NULL DEFAULT '[]',
        sort_order INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE teacher_subjects (
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        PRIMARY KEY (teacher_id, subject_id)
      );

      CREATE TABLE teacher_availability (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        day_of_week TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'Asia/Karachi'
      );

      -- Core Individual Student Hourly Pricing + History
      CREATE TABLE student_teacher_rates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        hourly_rate REAL NOT NULL CHECK (hourly_rate > 0),
        currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
        notes TEXT NOT NULL DEFAULT '',
        updated_by_user_id INTEGER NOT NULL REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (student_id, teacher_id)
      );

      CREATE TABLE rate_change_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
        previous_rate REAL,
        new_rate REAL NOT NULL,
        currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
        reason TEXT NOT NULL DEFAULT '',
        changed_by_user_id INTEGER NOT NULL REFERENCES users(id),
        changed_by_role TEXT NOT NULL CHECK (changed_by_role IN ('teacher', 'admin')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_code TEXT UNIQUE NOT NULL,
        student_name TEXT NOT NULL,
        guardian_name TEXT,
        email TEXT NOT NULL,
        whatsapp TEXT NOT NULL,
        country TEXT NOT NULL,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        preferred_teacher_id INTEGER REFERENCES teachers(id),
        assigned_teacher_id INTEGER REFERENCES teachers(id),
        linked_student_id INTEGER REFERENCES students(id),
        preferred_days TEXT NOT NULL,
        preferred_time TEXT NOT NULL,
        timezone TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL DEFAULT 60,
        notes TEXT NOT NULL DEFAULT '',
        agreed_hourly_rate REAL,
        currency TEXT CHECK (currency IN ('USD', 'PKR')),
        status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
        admin_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE enrollments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        schedule_summary TEXT NOT NULL DEFAULT 'Flexible schedule',
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (student_id, teacher_id, subject_id)
      );

      CREATE TABLE class_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        scheduled_start_utc TEXT NOT NULL,
        scheduled_end_utc TEXT NOT NULL,
        scheduled_timezone TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        billable_minutes INTEGER NOT NULL DEFAULT 0,
        rate_snapshot REAL NOT NULL,
        currency_snapshot TEXT NOT NULL CHECK (currency_snapshot IN ('USD', 'PKR')),
        rate_source TEXT NOT NULL CHECK (rate_source IN ('individual', 'teacher_default')),
        status TEXT NOT NULL DEFAULT 'Scheduled',
        teacher_attendance_status TEXT NOT NULL DEFAULT 'pending',
        student_attendance_status TEXT NOT NULL DEFAULT 'pending',
        teacher_join_time TEXT,
        teacher_leave_time TEXT,
        student_join_time TEXT,
        student_leave_time TEXT,
        cancellation_timestamp TEXT,
        cancellation_reason TEXT,
        attendance_confirmation_source TEXT,
        dispute_status TEXT NOT NULL DEFAULT 'none' CHECK (dispute_status IN ('none', 'disputed', 'resolved')),
        dispute_reason TEXT,
        completion_verified_at TEXT,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX idx_class_sessions_teacher_time ON class_sessions (teacher_id, scheduled_start_utc, scheduled_end_utc);
      CREATE INDEX idx_class_sessions_student ON class_sessions (student_id, scheduled_start_utc);

      CREATE TABLE attendance_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        class_session_id INTEGER NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
        changed_by_user_id INTEGER NOT NULL REFERENCES users(id),
        changed_by_role TEXT NOT NULL,
        previous_status TEXT NOT NULL,
        new_status TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE student_fee_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        class_session_id INTEGER UNIQUE NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
        amount REAL NOT NULL CHECK (amount >= 0),
        currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
        status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'waived')),
        payment_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE student_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        receipt_number TEXT UNIQUE NOT NULL,
        amount REAL NOT NULL CHECK (amount > 0),
        currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
        gateway TEXT NOT NULL DEFAULT 'safepay',
        environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'live')),
        safepay_tracker TEXT UNIQUE,
        safepay_reference TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled')),
        paid_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE payment_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_id INTEGER NOT NULL REFERENCES student_payments(id) ON DELETE CASCADE,
        event_id TEXT UNIQUE NOT NULL,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        signature_verified INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE teacher_earnings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        class_session_id INTEGER UNIQUE NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
        amount REAL NOT NULL CHECK (amount >= 0),
        currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
        status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('pending', 'available', 'withdrawn', 'reversed')),
        withdrawal_request_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE withdrawal_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        amount REAL NOT NULL CHECK (amount > 0),
        currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
        payout_method TEXT NOT NULL DEFAULT 'Bank Transfer / IBAN',
        payout_details TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Under Review', 'Approved', 'Rejected', 'Paid')),
        admin_note TEXT NOT NULL DEFAULT '',
        reviewed_by_user_id INTEGER REFERENCES users(id),
        requested_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE teacher_payouts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        withdrawal_request_id INTEGER UNIQUE NOT NULL REFERENCES withdrawal_requests(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        amount REAL NOT NULL CHECK (amount > 0),
        currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
        external_reference TEXT NOT NULL,
        paid_by_user_id INTEGER NOT NULL REFERENCES users(id),
        paid_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE books (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        file_name TEXT NOT NULL,
        page_count INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 1,
        is_published INTEGER NOT NULL DEFAULT 1,
        uploaded_by_user_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE book_annotations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        page_number INTEGER NOT NULL,
        session_date TEXT NOT NULL,
        author_user_id INTEGER NOT NULL REFERENCES users(id),
        author_role TEXT NOT NULL,
        annotations_json TEXT NOT NULL,
        teacher_review_note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (student_id, subject_id, book_id, page_number, session_date)
      );

      CREATE TABLE lessons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        book_id INTEGER REFERENCES books(id),
        current_page INTEGER NOT NULL DEFAULT 1,
        lesson_title TEXT NOT NULL,
        sabaq TEXT NOT NULL DEFAULT '',
        sabqi TEXT NOT NULL DEFAULT '',
        manzil TEXT NOT NULL DEFAULT '',
        tajweed_observations TEXT NOT NULL DEFAULT '',
        teacher_notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE hifz_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        record_date TEXT NOT NULL,
        sabaq TEXT NOT NULL,
        sabqi TEXT NOT NULL,
        manzil TEXT NOT NULL,
        surah_ayah_range TEXT NOT NULL,
        memorization_quality TEXT NOT NULL DEFAULT 'Good',
        teacher_comments TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE homework (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        title TEXT NOT NULL,
        instructions TEXT NOT NULL,
        due_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'Submitted', 'Reviewed')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE homework_submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        homework_id INTEGER UNIQUE NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        submission_text TEXT NOT NULL,
        attachment_name TEXT,
        teacher_feedback TEXT NOT NULL DEFAULT '',
        submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
        reviewed_at TEXT
      );

      CREATE TABLE exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL REFERENCES subjects(id),
        created_by_user_id INTEGER NOT NULL REFERENCES users(id),
        title TEXT NOT NULL,
        exam_type TEXT NOT NULL CHECK (exam_type IN ('written', 'recitation', 'quiz')),
        instructions TEXT NOT NULL,
        max_score INTEGER NOT NULL DEFAULT 100,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE exam_submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        assigned_by_teacher_id INTEGER NOT NULL REFERENCES teachers(id),
        response_text TEXT NOT NULL DEFAULT '',
        audio_note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'Submitted', 'Graded')),
        score INTEGER,
        feedback TEXT NOT NULL DEFAULT '',
        submitted_at TEXT,
        graded_at TEXT
      );

      CREATE TABLE quran_bookmarks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        surah_number INTEGER NOT NULL,
        ayah_number INTEGER NOT NULL,
        surah_name TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (user_id, surah_number, ayah_number)
      );

      CREATE TABLE quran_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        surah_number INTEGER NOT NULL,
        ayah_number INTEGER NOT NULL,
        note_text TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (user_id, surah_number, ayah_number)
      );

      CREATE TABLE quran_reading_history (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        surah_number INTEGER NOT NULL,
        ayah_number INTEGER NOT NULL,
        page_number INTEGER NOT NULL DEFAULT 1,
        script_mode TEXT NOT NULL DEFAULT 'indopak',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE classroom_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        class_session_id INTEGER NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
        sender_user_id INTEGER NOT NULL REFERENCES users(id),
        sender_name TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        is_flagged INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        link TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE email_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recipient_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        body_preview TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'log',
        status TEXT NOT NULL DEFAULT 'logged_sandbox',
        dedupe_key TEXT UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment TEXT NOT NULL,
        is_approved INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (teacher_id, student_id)
      );

      CREATE TABLE chatbot_faq (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'English',
        sort_order INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE support_tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id),
        email TEXT NOT NULL,
        subject TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE admin_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        academy_name TEXT NOT NULL DEFAULT 'Ishaat Al Quran Academy',
        tagline TEXT NOT NULL DEFAULT 'Learn · Recite · Grow',
        trial_classes_count INTEGER NOT NULL DEFAULT 3,
        min_payment_usd REAL NOT NULL DEFAULT 10.0,
        pkr_per_usd_rate REAL NOT NULL DEFAULT 278.5,
        pkr_rate_source TEXT NOT NULL DEFAULT 'Academy Configured Reference Rate',
        pkr_rate_updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        payment_waiting_days INTEGER NOT NULL DEFAULT 7,
        withdrawal_waiting_days INTEGER NOT NULL DEFAULT 7,
        allow_partial_payments INTEGER NOT NULL DEFAULT 0,
        safepay_environment TEXT NOT NULL DEFAULT 'sandbox',
        email_provider TEXT NOT NULL DEFAULT 'log',
        email_from_name TEXT NOT NULL DEFAULT 'Ishaat Al Quran Academy',
        email_from_address TEXT NOT NULL DEFAULT 'noreply@ishaatalquran.academy',
        quran_primary_source TEXT NOT NULL DEFAULT 'AlQuran Cloud (api.alquran.cloud)',
        quran_fallback_source TEXT NOT NULL DEFAULT 'Quran.com Public API (api.quran.com)',
        hero_headline TEXT NOT NULL DEFAULT 'Authentic One-on-One Quran Education for Every Household',
        hero_subheadline TEXT NOT NULL DEFAULT 'Study Noorani Qaida, Tajweed, Nazra, Hifz-ul-Quran, and Islamic Studies with certified scholars on transparent hourly schedules.',
        whatsapp_contact TEXT NOT NULL DEFAULT '+92 315 8765022',
        support_email TEXT NOT NULL DEFAULT 'ishaatalquranacademy@gmail.com'
      );

      CREATE TABLE audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_user_id INTEGER REFERENCES users(id),
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE quran_cache (
        cache_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        source_name TEXT NOT NULL,
        cached_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
      1,
      'initial_academy_schema_with_individual_pricing_and_attendance_policy'
    );
  }

  if (!applied.has(2)) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      // 1. Rebuild class_sessions with strict CHECK constraints + live heartbeat/presence duration columns
      const csCols = (
        db.prepare('PRAGMA table_info(class_sessions)').all() as { name: string }[]
      ).map((c) => c.name);
      const hasPresenceCols = csCols.includes('teacher_presence_seconds');

      db.exec(`
        CREATE TABLE class_sessions_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
          student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
          subject_id INTEGER NOT NULL REFERENCES subjects(id),
          scheduled_start_utc TEXT NOT NULL,
          scheduled_end_utc TEXT NOT NULL,
          scheduled_timezone TEXT NOT NULL,
          duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
          billable_minutes INTEGER NOT NULL DEFAULT 0 CHECK (billable_minutes >= 0),
          rate_snapshot REAL NOT NULL CHECK (rate_snapshot > 0),
          currency_snapshot TEXT NOT NULL CHECK (currency_snapshot IN ('USD', 'PKR')),
          rate_source TEXT NOT NULL CHECK (rate_source IN ('individual', 'teacher_default')),
          status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN (
            'Scheduled',
            'Completed',
            'Student Absent — No Prior Notice',
            'Student Cancelled in Advance',
            'Teacher Absent',
            'Cancelled',
            'Rescheduled',
            'Disputed — Pending Admin Review'
          )),
          teacher_attendance_status TEXT NOT NULL DEFAULT 'pending' CHECK (teacher_attendance_status IN ('pending', 'present', 'absent', 'cancelled_advance')),
          student_attendance_status TEXT NOT NULL DEFAULT 'pending' CHECK (student_attendance_status IN ('pending', 'present', 'absent', 'cancelled_advance')),
          teacher_join_time TEXT,
          teacher_leave_time TEXT,
          student_join_time TEXT,
          student_leave_time TEXT,
          teacher_last_heartbeat_at TEXT,
          student_last_heartbeat_at TEXT,
          teacher_presence_seconds INTEGER NOT NULL DEFAULT 0 CHECK (teacher_presence_seconds >= 0),
          student_presence_seconds INTEGER NOT NULL DEFAULT 0 CHECK (student_presence_seconds >= 0),
          cancellation_timestamp TEXT,
          cancellation_reason TEXT,
          attendance_confirmation_source TEXT,
          dispute_status TEXT NOT NULL DEFAULT 'none' CHECK (dispute_status IN ('none', 'disputed', 'resolved')),
          dispute_reason TEXT,
          completion_verified_at TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          CHECK (scheduled_end_utc > scheduled_start_utc)
        );

        INSERT INTO class_sessions_new (
          id, enrollment_id, student_id, teacher_id, subject_id,
          scheduled_start_utc, scheduled_end_utc, scheduled_timezone,
          duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source,
          status, teacher_attendance_status, student_attendance_status,
          teacher_join_time, teacher_leave_time, student_join_time, student_leave_time,
          teacher_last_heartbeat_at, student_last_heartbeat_at,
          teacher_presence_seconds, student_presence_seconds,
          cancellation_timestamp, cancellation_reason, attendance_confirmation_source,
          dispute_status, dispute_reason, completion_verified_at, notes, created_at
        )
        SELECT
          id, enrollment_id, student_id, teacher_id, subject_id,
          scheduled_start_utc, scheduled_end_utc, scheduled_timezone,
          duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source,
          status, teacher_attendance_status, student_attendance_status,
          teacher_join_time, teacher_leave_time, student_join_time, student_leave_time,
          ${hasPresenceCols ? 'teacher_last_heartbeat_at' : 'COALESCE(teacher_leave_time, teacher_join_time)'},
          ${hasPresenceCols ? 'student_last_heartbeat_at' : 'COALESCE(student_leave_time, student_join_time)'},
          ${
            hasPresenceCols
              ? 'teacher_presence_seconds'
              : "CASE WHEN teacher_join_time IS NOT NULL AND teacher_leave_time IS NOT NULL THEN MAX(0, CAST((julianday(teacher_leave_time) - julianday(teacher_join_time)) * 86400 AS INTEGER)) ELSE 0 END"
          },
          ${
            hasPresenceCols
              ? 'student_presence_seconds'
              : "CASE WHEN student_join_time IS NOT NULL AND student_leave_time IS NOT NULL THEN MAX(0, CAST((julianday(student_leave_time) - julianday(student_join_time)) * 86400 AS INTEGER)) ELSE 0 END"
          },
          cancellation_timestamp, cancellation_reason, attendance_confirmation_source,
          dispute_status, dispute_reason, completion_verified_at, notes, created_at
        FROM class_sessions;

        DROP TABLE class_sessions;
        ALTER TABLE class_sessions_new RENAME TO class_sessions;
        CREATE INDEX idx_class_sessions_teacher_time ON class_sessions (teacher_id, scheduled_start_utc, scheduled_end_utc);
        CREATE INDEX idx_class_sessions_student ON class_sessions (student_id, scheduled_start_utc);
      `);

      // 2. Add previous_currency to rate_change_history
      const rchCols = (
        db.prepare('PRAGMA table_info(rate_change_history)').all() as { name: string }[]
      ).map((c) => c.name);
      if (!rchCols.includes('previous_currency')) {
        db.exec(
          "ALTER TABLE rate_change_history ADD COLUMN previous_currency TEXT CHECK (previous_currency IS NULL OR previous_currency IN ('USD', 'PKR'));"
        );
      }
      db.exec(
        'UPDATE rate_change_history SET previous_currency = currency WHERE previous_rate IS NOT NULL AND previous_currency IS NULL;'
      );

      // 3. Rebuild student_payments to add 'expired' status, expires_at, and concurrent-pending unique guard
      const spCols = (
        db.prepare('PRAGMA table_info(student_payments)').all() as { name: string }[]
      ).map((c) => c.name);
      const hasExpiresAt = spCols.includes('expires_at');
      db.exec(`
        CREATE TABLE student_payments_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          receipt_number TEXT UNIQUE NOT NULL,
          amount REAL NOT NULL CHECK (amount > 0),
          currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
          gateway TEXT NOT NULL DEFAULT 'safepay',
          environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'live')),
          safepay_tracker TEXT UNIQUE,
          safepay_reference TEXT,
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled', 'expired')),
          expires_at TEXT,
          paid_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO student_payments_new (
          id, student_id, receipt_number, amount, currency, gateway, environment,
          safepay_tracker, safepay_reference, status, expires_at, paid_at, created_at
        )
        SELECT
          id, student_id, receipt_number, amount, currency, gateway, environment,
          safepay_tracker, safepay_reference, status,
          ${hasExpiresAt ? 'expires_at' : 'NULL'},
          paid_at, created_at
        FROM student_payments;

        DROP TABLE student_payments;
        ALTER TABLE student_payments_new RENAME TO student_payments;
        CREATE UNIQUE INDEX idx_student_payments_one_pending
          ON student_payments(student_id, currency)
          WHERE status = 'pending';
      `);

      // 4. Add pending_payment_id reservation column to student_fee_entries + student_payment_fee_items join table
      const sfeCols = (
        db.prepare('PRAGMA table_info(student_fee_entries)').all() as { name: string }[]
      ).map((c) => c.name);
      if (!sfeCols.includes('pending_payment_id')) {
        db.exec(
          'ALTER TABLE student_fee_entries ADD COLUMN pending_payment_id INTEGER REFERENCES student_payments(id) ON DELETE SET NULL;'
        );
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS student_payment_fee_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          payment_id INTEGER NOT NULL REFERENCES student_payments(id) ON DELETE CASCADE,
          fee_entry_id INTEGER NOT NULL REFERENCES student_fee_entries(id) ON DELETE CASCADE,
          amount REAL NOT NULL CHECK (amount >= 0),
          currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (payment_id, fee_entry_id)
        );

        INSERT OR IGNORE INTO student_payment_fee_items (payment_id, fee_entry_id, amount, currency)
        SELECT payment_id, id, amount, currency
        FROM student_fee_entries
        WHERE payment_id IS NOT NULL;
      `);

      // 5. Create withdrawal_request_items join table
      db.exec(`
        CREATE TABLE IF NOT EXISTS withdrawal_request_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          withdrawal_request_id INTEGER NOT NULL REFERENCES withdrawal_requests(id) ON DELETE CASCADE,
          earning_id INTEGER NOT NULL REFERENCES teacher_earnings(id) ON DELETE CASCADE,
          amount REAL NOT NULL CHECK (amount >= 0),
          currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (withdrawal_request_id, earning_id)
        );
      `);

      // 6. Create financial_adjustments ledger for post-payment waivers, credits, refunds, and earning reversals
      db.exec(`
        CREATE TABLE IF NOT EXISTS financial_adjustments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('fee_waiver', 'payment_credit', 'refund_request', 'refund_completed', 'earning_reversal')),
          student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
          teacher_id INTEGER REFERENCES teachers(id) ON DELETE CASCADE,
          fee_entry_id INTEGER REFERENCES student_fee_entries(id) ON DELETE CASCADE,
          earning_id INTEGER REFERENCES teacher_earnings(id) ON DELETE CASCADE,
          payment_id INTEGER REFERENCES student_payments(id) ON DELETE CASCADE,
          amount REAL NOT NULL CHECK (amount > 0),
          currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
          reason TEXT NOT NULL,
          external_status TEXT NOT NULL DEFAULT 'completed' CHECK (external_status IN ('pending_manual', 'completed', 'rejected')),
          external_reference TEXT,
          idempotency_key TEXT UNIQUE,
          created_by_user_id INTEGER NOT NULL REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);

      // 7. Performance & financial query indexes
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_fee_entries_student_status
          ON student_fee_entries(student_id, currency, status);
        CREATE INDEX IF NOT EXISTS idx_teacher_earnings_teacher_status
          ON teacher_earnings(teacher_id, currency, status);
        CREATE INDEX IF NOT EXISTS idx_enrollments_teacher_student
          ON enrollments(teacher_id, student_id);
        CREATE INDEX IF NOT EXISTS idx_withdrawals_teacher_currency_status
          ON withdrawal_requests(teacher_id, currency, status);
        CREATE INDEX IF NOT EXISTS idx_payment_fee_items_fee
          ON student_payment_fee_items(fee_entry_id);
        CREATE INDEX IF NOT EXISTS idx_withdrawal_items_earning
          ON withdrawal_request_items(earning_id);
      `);

      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        2,
        'financial_item_links_constraints_presence_heartbeat_adjustments_indexes'
      );

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }

    const fkViolations = db.prepare('PRAGMA foreign_key_check').all();
    if (fkViolations.length > 0) {
      throw new Error(
        `SQLite foreign_key_check failed after migration v2: ${JSON.stringify(fkViolations)}`
      );
    }
  }

  if (!applied.has(3)) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const bmCols = (
        db.prepare('PRAGMA table_info(quran_bookmarks)').all() as { name: string }[]
      ).map((c) => c.name);
      if (!bmCols.includes('collection_name')) {
        db.exec(
          "ALTER TABLE quran_bookmarks ADD COLUMN collection_name TEXT NOT NULL DEFAULT 'Unfiled';"
        );
      }

      const histCols = (
        db.prepare('PRAGMA table_info(quran_reading_history)').all() as { name: string }[]
      ).map((c) => c.name);
      if (!histCols.includes('last_mushaf_page')) {
        db.exec(
          'ALTER TABLE quran_reading_history ADD COLUMN last_mushaf_page INTEGER NOT NULL DEFAULT 1;'
        );
      }
      if (!histCols.includes('preferences_json')) {
        db.exec(
          "ALTER TABLE quran_reading_history ADD COLUMN preferences_json TEXT NOT NULL DEFAULT '{}';"
        );
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS quran_bookmark_collections (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (user_id, name)
        );

        CREATE TABLE IF NOT EXISTS quran_mushaf_bookmarks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          page_number INTEGER NOT NULL CHECK (page_number >= 1 AND page_number <= 610),
          label TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (user_id, page_number)
        );

        CREATE TABLE IF NOT EXISTS quran_recent_reads (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          surah_number INTEGER NOT NULL CHECK (surah_number >= 1 AND surah_number <= 114),
          ayah_number INTEGER NOT NULL DEFAULT 1,
          surah_name TEXT NOT NULL DEFAULT '',
          surah_arabic_name TEXT NOT NULL DEFAULT '',
          visited_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (user_id, surah_number)
        );

        CREATE INDEX IF NOT EXISTS idx_quran_recent_reads_user_time
          ON quran_recent_reads(user_id, visited_at DESC);
      `);

      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        3,
        'quran_collections_mushaf_bookmarks_recent_reads_preferences'
      );

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  if (!applied.has(4)) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const userCols = (
        db.prepare('PRAGMA table_info(users)').all() as { name: string }[]
      ).map((c) => c.name);

      if (!userCols.includes('first_name')) {
        db.exec('ALTER TABLE users ADD COLUMN first_name TEXT;');
      }
      if (!userCols.includes('last_name')) {
        db.exec('ALTER TABLE users ADD COLUMN last_name TEXT;');
      }
      if (!userCols.includes('country_code')) {
        db.exec("ALTER TABLE users ADD COLUMN country_code TEXT NOT NULL DEFAULT 'PK';");
      }
      if (!userCols.includes('whatsapp_calling_code')) {
        db.exec("ALTER TABLE users ADD COLUMN whatsapp_calling_code TEXT NOT NULL DEFAULT '+92';");
      }
      if (!userCols.includes('whatsapp_number')) {
        db.exec("ALTER TABLE users ADD COLUMN whatsapp_number TEXT NOT NULL DEFAULT '';");
      }
      if (!userCols.includes('preferred_currency')) {
        db.exec("ALTER TABLE users ADD COLUMN preferred_currency TEXT NOT NULL DEFAULT 'PKR';");
      }
      if (!userCols.includes('email_notifications_enabled')) {
        db.exec(
          'ALTER TABLE users ADD COLUMN email_notifications_enabled INTEGER NOT NULL DEFAULT 1;'
        );
      }
      if (!userCols.includes('pending_email')) {
        db.exec('ALTER TABLE users ADD COLUMN pending_email TEXT;');
      }
      if (!userCols.includes('email_change_token')) {
        db.exec('ALTER TABLE users ADD COLUMN email_change_token TEXT;');
      }
      if (!userCols.includes('email_change_expires_at')) {
        db.exec('ALTER TABLE users ADD COLUMN email_change_expires_at TEXT;');
      }

      const studentCols = (
        db.prepare('PRAGMA table_info(students)').all() as { name: string }[]
      ).map((c) => c.name);

      if (!studentCols.includes('payment_preference')) {
        db.exec(
          "ALTER TABLE students ADD COLUMN payment_preference TEXT NOT NULL DEFAULT 'whatsapp_manual' CHECK (payment_preference IN ('whatsapp_manual', 'online_safepay'));"
        );
      }
      if (!studentCols.includes('preferred_schedule_json')) {
        db.exec('ALTER TABLE students ADD COLUMN preferred_schedule_json TEXT;');
      }
      if (!studentCols.includes('updated_at')) {
        db.exec("ALTER TABLE students ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';");
        db.exec("UPDATE students SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at = '';");
      }

      // Safely backfill structured profile columns on existing users without altering login credentials or roles
      const existingUsers = db
        .prepare(
          'SELECT id, full_name, country, whatsapp, first_name, last_name FROM users'
        )
        .all() as {
        id: number;
        full_name: string;
        country: string;
        whatsapp: string;
        first_name: string | null;
        last_name: string | null;
      }[];

      const updateUserStmt = db.prepare(
        `UPDATE users
         SET first_name = ?, last_name = ?, country_code = ?, whatsapp_calling_code = ?,
             whatsapp_number = ?, preferred_currency = ?
         WHERE id = ?`
      );

      for (const u of existingUsers) {
        const parts = String(u.full_name || '').trim().split(/\s+/).filter(Boolean);
        const firstName = u.first_name ?? (parts[0] || 'User');
        const lastName = u.last_name ?? (parts.length > 1 ? parts.slice(1).join(' ') : '');
        const meta = resolveCountryDefaults(u.country);
        const rawWa = String(u.whatsapp || '').trim();
        let callingCode = meta.callingCode;
        let waNumber = rawWa;
        if (rawWa.startsWith('+')) {
          const stripped = rawWa.replace(/\s+/g, ' ');
          if (stripped.startsWith(`${meta.callingCode} `)) {
            waNumber = stripped.slice(meta.callingCode.length).trim();
          } else {
            const m = /^(\+\d{1,4})[\s-]*(.*)$/.exec(stripped);
            if (m) {
              callingCode = m[1];
              waNumber = m[2].trim();
            }
          }
        }
        updateUserStmt.run(
          firstName,
          lastName,
          meta.code,
          callingCode,
          waNumber,
          meta.localCurrencyCode,
          u.id
        );
      }

      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        4,
        'student_signup_wizard_preferences_and_email_change'
      );

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  if (!applied.has(5)) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const teacherCols = (
        db.prepare('PRAGMA table_info(teachers)').all() as { name: string }[]
      ).map((c) => c.name);

      if (!teacherCols.includes('online_experience_years')) {
        db.exec(
          'ALTER TABLE teachers ADD COLUMN online_experience_years INTEGER NOT NULL DEFAULT 0;'
        );
      }
      if (!teacherCols.includes('experience_description')) {
        db.exec(
          "ALTER TABLE teachers ADD COLUMN experience_description TEXT NOT NULL DEFAULT '';"
        );
      }
      if (!teacherCols.includes('qualifications_json')) {
        db.exec(
          "ALTER TABLE teachers ADD COLUMN qualifications_json TEXT NOT NULL DEFAULT '[]';"
        );
      }
      if (!teacherCols.includes('teaching_specializations_json')) {
        db.exec(
          "ALTER TABLE teachers ADD COLUMN teaching_specializations_json TEXT NOT NULL DEFAULT '[]';"
        );
      }
      if (!teacherCols.includes('profile_review_status')) {
        db.exec(
          "ALTER TABLE teachers ADD COLUMN profile_review_status TEXT NOT NULL DEFAULT 'pending_review';"
        );
      }
      if (!teacherCols.includes('updated_at')) {
        db.exec("ALTER TABLE teachers ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';");
        db.exec(
          "UPDATE teachers SET updated_at = COALESCE(created_at, datetime('now')) WHERE updated_at = '';"
        );
      }

      // Safely backfill structured fields for existing teachers without altering credentials or rates
      const existingTeachers = db
        .prepare(
          `SELECT t.id, t.qualifications, t.experience_years, t.online_experience_years,
                  t.qualifications_json, t.teaching_specializations_json, u.account_status
           FROM teachers t
           JOIN users u ON u.id = t.user_id`
        )
        .all() as {
        id: number;
        qualifications: string;
        experience_years: number;
        online_experience_years: number;
        qualifications_json: string;
        teaching_specializations_json: string;
        account_status: string;
      }[];

      const subjByTeacherStmt = db.prepare(
        `SELECT s.name FROM teacher_subjects ts
         JOIN subjects s ON s.id = ts.subject_id
         WHERE ts.teacher_id = ?`
      );
      const updTeacherStmt = db.prepare(
        `UPDATE teachers
         SET qualifications_json = ?,
             teaching_specializations_json = ?,
             online_experience_years = ?,
             profile_review_status = ?
         WHERE id = ?`
      );

      for (const t of existingTeachers) {
        let parsedQuals: unknown[] = [];
        try {
          parsedQuals = JSON.parse(String(t.qualifications_json || '[]'));
        } catch {
          parsedQuals = [];
        }
        if (!Array.isArray(parsedQuals) || parsedQuals.length === 0) {
          const textQuals = String(t.qualifications || '')
            .split('·')
            .map((s) => s.trim())
            .filter(Boolean);
          parsedQuals = textQuals.map((q, idx) => ({
            id: `seed-${t.id}-${idx + 1}`,
            qualificationName: q,
            institution: 'Certified Islamic Institution',
            yearCompleted: '',
            gradeOrMarks: 'Verified',
          }));
        }

        let parsedSpecs: string[] = [];
        try {
          parsedSpecs = JSON.parse(String(t.teaching_specializations_json || '[]'));
        } catch {
          parsedSpecs = [];
        }
        if (!Array.isArray(parsedSpecs) || parsedSpecs.length === 0) {
          const rows = subjByTeacherStmt.all(t.id) as { name: string }[];
          parsedSpecs = rows.map((r) =>
            r.name === 'Tajweed'
              ? 'Quran with Tajweed'
              : r.name === 'Nazra Quran'
                ? 'Quran Reading / Nazra'
                : r.name === 'Islamic Studies'
                  ? 'Basic Islamic Studies'
                  : r.name
          );
        }

        const onlineExp =
          t.online_experience_years > 0
            ? t.online_experience_years
            : Math.max(0, Math.min(Number(t.experience_years || 0), 3));
        const reviewStatus = t.account_status === 'active' ? 'approved' : 'pending_review';

        updTeacherStmt.run(
          JSON.stringify(parsedQuals),
          JSON.stringify(parsedSpecs),
          onlineExp,
          reviewStatus,
          t.id
        );
      }

      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        5,
        'teacher_signup_wizard_qualifications_specializations_and_review_status'
      );

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  if (!applied.has(6)) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE admin_settings
         SET academy_name = 'Ishaat Al Quran Academy',
             whatsapp_contact = '+92 315 8765022',
             support_email = 'ishaatalquranacademy@gmail.com'
         WHERE id = 1`
      ).run();
      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
        6,
        'official_academy_contact_info'
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}

export function seedDatabaseIfEmpty() {
  const userCount = (
    db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }
  ).c;
  if (userCount > 0) return;

  // Admin settings singleton
  db.prepare('INSERT INTO admin_settings (id) VALUES (1)').run();

  // Exact 5 Main Subjects
  const subjectsData = [
    {
      name: 'Noorani Qaida',
      slug: 'noorani-qaida',
      description:
        'Foundational Arabic alphabet, makharij, harakaat, and word joining for beginners and children.',
      focus: ['Letters & Makharij', 'Harakaat & Tanween', 'Madd & Sukoon', 'Reading Readiness'],
      order: 1,
    },
    {
      name: 'Tajweed',
      slug: 'tajweed',
      description:
        'Articulation rules, Noon & Meem Sakinah, Qalqalah, Madd, and melodic mastery of Quranic recitation.',
      focus: ['Makharij & Sifaat', 'Noon Sakinah Rules', 'Madd Categories', 'Live Recitation Drills'],
      order: 2,
    },
    {
      name: 'Nazra Quran',
      slug: 'nazra-quran',
      description:
        'Fluent sight-reading of the complete 30 Juz Holy Quran using Indo-Pak 15-line Mushaf guidance.',
      focus: ['Daily Sabaq', 'Fluency & Pauses', 'Manzil Revision', 'Pronunciation Checks'],
      order: 3,
    },
    {
      name: 'Hifz-ul-Quran',
      slug: 'hifz-ul-quran',
      description:
        'Structured memorization combining daily Sabaq, recent Sabqi, and long-term Manzil retention.',
      focus: ['Daily Sabaq', 'Recent Sabqi', 'Manzil Cycles', 'Surah & Ayah Tracking'],
      order: 4,
    },
    {
      name: 'Islamic Studies',
      slug: 'islamic-studies',
      description:
        'Essential Aqeedah, Seerah, daily Duas, Salah rulings, and Islamic character development.',
      focus: ['Aqeedah & Fiqh Basics', 'Prophetic Seerah', 'Daily Sunnah Duas', 'Quizzes & Reflections'],
      order: 5,
    },
  ];
  const subjectIds: Record<string, number> = {};
  const insertSubject = db.prepare(
    'INSERT INTO subjects (name, slug, description, focus_areas_json, sort_order) VALUES (?, ?, ?, ?, ?)'
  );
  for (const s of subjectsData) {
    const info = insertSubject.run(
      s.name,
      s.slug,
      s.description,
      JSON.stringify(s.focus),
      s.order
    );
    subjectIds[s.name] = Number(info.lastInsertRowid);
  }

  const hash = (pw: string) => bcrypt.hashSync(pw, 10);

  // Users: Admin (dual-mode capable), Teachers, Students
  const insertUser = db.prepare(`
    INSERT INTO users (email, password_hash, role, can_teach_as_admin, full_name, country, timezone, preferred_language, whatsapp, avatar_url, email_verified, account_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const adminUserId = Number(
    insertUser.run(
      'admin@ishaatalquran.academy',
      hash('Admin123!'),
      'admin',
      1,
      'Maulana Yusuf Qureshi',
      'Pakistan',
      'Asia/Karachi',
      'English',
      '+92 300 1122334',
      '/src/assets/images/teacher_portrait_1_1797266785598.jpg',
      'active'
    ).lastInsertRowid
  );

  const tariqUserId = Number(
    insertUser.run(
      'tariq@ishaatalquran.academy',
      hash('Teacher123!'),
      'teacher',
      0,
      'Qari Tariq Mahmood',
      'Pakistan',
      'Asia/Karachi',
      'English',
      '+92 321 4455667',
      '/src/assets/images/teacher_portrait_1_1797266785598.jpg',
      'active'
    ).lastInsertRowid
  );

  const aminaUserId = Number(
    insertUser.run(
      'amina@ishaatalquran.academy',
      hash('Teacher123!'),
      'teacher',
      0,
      'Ustadha Amina Siddiqui',
      'Pakistan',
      'Asia/Karachi',
      'Urdu',
      '+92 333 7788990',
      '/src/assets/images/teacher_portrait_2_1797266785370.jpg',
      'active'
    ).lastInsertRowid
  );

  const bilalUserId = Number(
    insertUser.run(
      'bilal@ishaatalquran.academy',
      hash('Teacher123!'),
      'teacher',
      0,
      'Hafiz Bilal Hassan',
      'United Kingdom',
      'Europe/London',
      'English',
      '+44 7700 900123',
      null,
      'pending'
    ).lastInsertRowid
  );

  const zainabUserId = Number(
    insertUser.run(
      'student@ishaatalquran.academy',
      hash('Student123!'),
      'student',
      0,
      'Zainab Fatima',
      'United States',
      'America/New_York',
      'English',
      '+1 555 234 5678',
      null,
      'active'
    ).lastInsertRowid
  );

  const hamzaUserId = Number(
    insertUser.run(
      'hamza@ishaatalquran.academy',
      hash('Student123!'),
      'student',
      0,
      'Hamza Ali',
      'Canada',
      'America/Toronto',
      'English',
      '+1 416 555 0199',
      null,
      'active'
    ).lastInsertRowid
  );

  const ayeshaUserId = Number(
    insertUser.run(
      'ayesha@ishaatalquran.academy',
      hash('Student123!'),
      'student',
      0,
      'Ayesha Khan',
      'Pakistan',
      'Asia/Karachi',
      'Urdu',
      '+92 345 9988776',
      null,
      'active'
    ).lastInsertRowid
  );

  // Teacher profiles
  const insertTeacher = db.prepare(`
    INSERT INTO teachers (user_id, bio, qualifications, experience_years, languages_json, default_hourly_rate, currency, available_durations_json, is_available, last_withdrawal_paid_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const daysAgoIso = (days: number, hourUtc = 14) => {
    const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    d.setUTCHours(hourUtc, 0, 0, 0);
    return d.toISOString();
  };
  const hoursFromNowIso = (hours: number) =>
    new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

  const tariqId = Number(
    insertTeacher.run(
      tariqUserId,
      'Ijazah-certified Qari specializing in Tajweed correction, Indo-Pak Nazra fluency, and structured Hifz-ul-Quran retention for international youth and adults.',
      'Ijazah in Hafs an Asim · Wifaq-ul-Madaris Alimiyyah',
      9,
      JSON.stringify(['English', 'Urdu', 'Arabic']),
      6.0,
      'USD',
      JSON.stringify([30, 45, 60]),
      1,
      daysAgoIso(10)
    ).lastInsertRowid
  );

  const aminaId = Number(
    insertTeacher.run(
      aminaUserId,
      'Dedicated female Quran educator for sisters and young children. Warm, patient pacing in Noorani Qaida, Tajweed rules, and foundational Islamic Studies.',
      'Aalimah Certification · Tajweed & Qiraat Diploma',
      7,
      JSON.stringify(['Urdu', 'English']),
      1200,
      'PKR',
      JSON.stringify([30, 45, 60]),
      1,
      daysAgoIso(11)
    ).lastInsertRowid
  );

  const bilalId = Number(
    insertTeacher.run(
      bilalUserId,
      'Hafiz and Tajweed mentor focusing on weekend revision tracks and competitive Hifz strengthening.',
      'Hifz-ul-Quran · Tajweed Teaching Certificate',
      5,
      JSON.stringify(['English', 'Arabic']),
      8.0,
      'USD',
      JSON.stringify([45, 60, 90]),
      1,
      null
    ).lastInsertRowid
  );

  const adminTeacherId = Number(
    insertTeacher.run(
      adminUserId,
      'Academy Principal & Senior Qiraat Supervisor offering advanced Tajweed and Hifz evaluations.',
      'Dars-e-Nizami · Ijazah in Ten Qiraat',
      15,
      JSON.stringify(['English', 'Urdu', 'Arabic']),
      10.0,
      'USD',
      JSON.stringify([30, 60]),
      1,
      null
    ).lastInsertRowid
  );

  // Teacher subjects
  const linkSubject = db.prepare(
    'INSERT INTO teacher_subjects (teacher_id, subject_id) VALUES (?, ?)'
  );
  linkSubject.run(tariqId, subjectIds['Tajweed']);
  linkSubject.run(tariqId, subjectIds['Nazra Quran']);
  linkSubject.run(tariqId, subjectIds['Hifz-ul-Quran']);
  linkSubject.run(aminaId, subjectIds['Noorani Qaida']);
  linkSubject.run(aminaId, subjectIds['Tajweed']);
  linkSubject.run(aminaId, subjectIds['Islamic Studies']);
  linkSubject.run(bilalId, subjectIds['Hifz-ul-Quran']);
  linkSubject.run(adminTeacherId, subjectIds['Tajweed']);

  // Availability
  const addAvail = db.prepare(
    'INSERT INTO teacher_availability (teacher_id, day_of_week, start_time, end_time, timezone) VALUES (?, ?, ?, ?, ?)'
  );
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
    addAvail.run(tariqId, day, '08:00', '22:00', 'Asia/Karachi');
    addAvail.run(aminaId, day, '09:00', '20:00', 'Asia/Karachi');
  }
  addAvail.run(tariqId, 'Saturday', '10:00', '18:00', 'Asia/Karachi');

  // Student profiles
  const insertStudent = db.prepare(`
    INSERT INTO students (user_id, guardian_name, last_successful_payment_at)
    VALUES (?, ?, ?)
  `);
  const zainabId = Number(
    insertStudent.run(zainabUserId, 'Salman Fatima (Father)', daysAgoIso(12))
      .lastInsertRowid
  );
  const hamzaId = Number(
    insertStudent.run(hamzaUserId, null, daysAgoIso(9)).lastInsertRowid
  );
  const ayeshaId = Number(
    insertStudent.run(ayeshaUserId, 'Tariq Khan', daysAgoIso(14)).lastInsertRowid
  );

  // Individual Student Hourly Rates (Demonstrating exact override rules!)
  // Tariq default = $6/hr; Zainab = $5/hr (discount), Hamza = $8/hr (late-night slot), Ayesha = uses default $6/hr
  // Amina default = 1200 PKR/hr; Zainab = 1000 PKR/hr
  const insertRate = db.prepare(`
    INSERT INTO student_teacher_rates (student_id, teacher_id, hourly_rate, currency, notes, updated_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertRate.run(
    zainabId,
    tariqId,
    5.0,
    'USD',
    'Consistent 5-day sibling/long-term student rate.',
    tariqUserId
  );
  insertRate.run(
    hamzaId,
    tariqId,
    8.0,
    'USD',
    'Late-night North America EST schedule slot.',
    tariqUserId
  );
  insertRate.run(
    zainabId,
    aminaId,
    1000,
    'PKR',
    'Agreed introductory PKR arrangement for Islamic Studies.',
    aminaUserId
  );

  // Rate Change History log
  const insertRateHistory = db.prepare(`
    INSERT INTO rate_change_history (teacher_id, student_id, previous_rate, new_rate, currency, reason, changed_by_user_id, changed_by_role, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertRateHistory.run(
    tariqId,
    zainabId,
    6.0,
    5.0,
    'USD',
    'Agreed 5-classes/week individual student rate.',
    tariqUserId,
    'teacher',
    daysAgoIso(20)
  );
  insertRateHistory.run(
    tariqId,
    hamzaId,
    6.0,
    8.0,
    'USD',
    'Late-night EST slot adjustment agreed with student.',
    tariqUserId,
    'teacher',
    daysAgoIso(15)
  );

  // Enrollments
  const insertEnrollment = db.prepare(`
    INSERT INTO enrollments (student_id, teacher_id, subject_id, schedule_summary)
    VALUES (?, ?, ?, ?)
  `);
  const eZainabHifz = Number(
    insertEnrollment.run(
      zainabId,
      tariqId,
      subjectIds['Hifz-ul-Quran'],
      'Mon–Fri · 60 min · $5.00/hr'
    ).lastInsertRowid
  );
  const eZainabIslamic = Number(
    insertEnrollment.run(
      zainabId,
      aminaId,
      subjectIds['Islamic Studies'],
      'Sat · 45 min · PKR 1,000/hr'
    ).lastInsertRowid
  );
  const eHamzaTajweed = Number(
    insertEnrollment.run(
      hamzaId,
      tariqId,
      subjectIds['Tajweed'],
      'Tue & Thu · 60 min · $8.00/hr'
    ).lastInsertRowid
  );
  const eAyeshaNazra = Number(
    insertEnrollment.run(
      ayeshaId,
      tariqId,
      subjectIds['Nazra Quran'],
      'Mon, Wed, Fri · 60 min · $6.00/hr (Default)'
    ).lastInsertRowid
  );

  // Seed Class Sessions covering Cases A, B, C, D, Evidence Required, and Upcoming
  const insertSession = db.prepare(`
    INSERT INTO class_sessions (
      enrollment_id, student_id, teacher_id, subject_id,
      scheduled_start_utc, scheduled_end_utc, scheduled_timezone,
      duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source,
      status, teacher_attendance_status, student_attendance_status,
      teacher_join_time, teacher_leave_time, student_join_time, student_leave_time,
      cancellation_timestamp, cancellation_reason, attendance_confirmation_source,
      dispute_status, dispute_reason, completion_verified_at, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertFee = db.prepare(`
    INSERT INTO student_fee_entries (student_id, teacher_id, class_session_id, amount, currency, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEarning = db.prepare(`
    INSERT INTO teacher_earnings (teacher_id, student_id, class_session_id, amount, currency, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // 1. Zainab Completed Class 1 (Case D) - $5.00 unpaid
  const cs1 = Number(
    insertSession.run(
      eZainabHifz,
      zainabId,
      tariqId,
      subjectIds['Hifz-ul-Quran'],
      daysAgoIso(5, 15),
      daysAgoIso(5, 16),
      'America/New_York',
      60,
      60,
      5.0,
      'USD',
      'individual',
      'Completed',
      'present',
      'present',
      daysAgoIso(5, 15),
      daysAgoIso(5, 16),
      daysAgoIso(5, 15),
      daysAgoIso(5, 16),
      null,
      null,
      'live_classroom_evidence',
      'none',
      null,
      daysAgoIso(5, 16),
      'Surah Al-Mulk verses 1-15 memorized with accurate Madd.'
    ).lastInsertRowid
  );
  insertFee.run(zainabId, tariqId, cs1, 5.0, 'USD', 'unpaid', daysAgoIso(5, 16));
  insertEarning.run(tariqId, zainabId, cs1, 5.0, 'USD', 'available', daysAgoIso(5, 16));

  // 2. Zainab Completed Class 2 (Case D) - $5.00 unpaid
  const cs2 = Number(
    insertSession.run(
      eZainabHifz,
      zainabId,
      tariqId,
      subjectIds['Hifz-ul-Quran'],
      daysAgoIso(3, 15),
      daysAgoIso(3, 16),
      'America/New_York',
      60,
      60,
      5.0,
      'USD',
      'individual',
      'Completed',
      'present',
      'present',
      daysAgoIso(3, 15),
      daysAgoIso(3, 16),
      daysAgoIso(3, 15),
      daysAgoIso(3, 16),
      null,
      null,
      'live_classroom_evidence',
      'none',
      null,
      daysAgoIso(3, 16),
      'Surah Al-Mulk verses 16-30 & Sabqi review.'
    ).lastInsertRowid
  );
  insertFee.run(zainabId, tariqId, cs2, 5.0, 'USD', 'unpaid', daysAgoIso(3, 16));
  insertEarning.run(tariqId, zainabId, cs2, 5.0, 'USD', 'available', daysAgoIso(3, 16));

  // 3. Zainab Student Absent — No Prior Notice (Case A) - $5.00 unpaid (Teacher present with live evidence)
  const cs3 = Number(
    insertSession.run(
      eZainabHifz,
      zainabId,
      tariqId,
      subjectIds['Hifz-ul-Quran'],
      daysAgoIso(2, 15),
      daysAgoIso(2, 16),
      'America/New_York',
      60,
      60,
      5.0,
      'USD',
      'individual',
      'Student Absent — No Prior Notice',
      'present',
      'absent',
      daysAgoIso(2, 15),
      daysAgoIso(2, 16),
      null,
      null,
      null,
      null,
      'live_classroom_evidence',
      'none',
      null,
      daysAgoIso(2, 16),
      'Teacher waited in live classroom for 20 mins; no prior cancellation notice received.'
    ).lastInsertRowid
  );
  insertFee.run(zainabId, tariqId, cs3, 5.0, 'USD', 'unpaid', daysAgoIso(2, 16));
  insertEarning.run(tariqId, zainabId, cs3, 5.0, 'USD', 'available', daysAgoIso(2, 16));

  // 4. Zainab Student Cancelled in Advance (Case B) - $0 fee, $0 earning
  insertSession.run(
    eZainabHifz,
    zainabId,
    tariqId,
    subjectIds['Hifz-ul-Quran'],
    daysAgoIso(4, 15),
    daysAgoIso(4, 16),
    'America/New_York',
    60,
    0,
    5.0,
    'USD',
    'individual',
    'Student Cancelled in Advance',
    'pending',
    'cancelled_advance',
    null,
    null,
    null,
    null,
    daysAgoIso(4, 11),
    'Family travel schedule; informed 4 hours prior.',
    'student_advance_notice',
    'none',
    null,
    null,
    'Eligible for complimentary reschedule.'
  );

  // 5. Hamza Teacher Absent (Case C) - $0 fee, $0 earning (flagged for Admin review)
  insertSession.run(
    eHamzaTajweed,
    hamzaId,
    tariqId,
    subjectIds['Tajweed'],
    daysAgoIso(6, 23),
    daysAgoIso(5, 0),
    'America/Toronto',
    60,
    0,
    8.0,
    'USD',
    'individual',
    'Teacher Absent',
    'absent',
    'present',
    null,
    null,
    daysAgoIso(6, 23),
    null,
    null,
    null,
    'live_classroom_evidence',
    'disputed',
    'Teacher experienced power outage; student offered replacement class.',
    null,
    'No charge applied.'
  );

  // 6. Hamza Completed Class (Case D) - $8.00 unpaid (shows $8/hr individual rate)
  const cs6 = Number(
    insertSession.run(
      eHamzaTajweed,
      hamzaId,
      tariqId,
      subjectIds['Tajweed'],
      daysAgoIso(2, 23),
      daysAgoIso(1, 0),
      'America/Toronto',
      60,
      60,
      8.0,
      'USD',
      'individual',
      'Completed',
      'present',
      'present',
      daysAgoIso(2, 23),
      daysAgoIso(1, 0),
      daysAgoIso(2, 23),
      daysAgoIso(1, 0),
      null,
      null,
      'live_classroom_evidence',
      'none',
      null,
      daysAgoIso(1, 0),
      'Noon Sakinah Idgham & Ikhfa practice.'
    ).lastInsertRowid
  );
  insertFee.run(hamzaId, tariqId, cs6, 8.0, 'USD', 'unpaid', daysAgoIso(1, 0));
  insertEarning.run(tariqId, hamzaId, cs6, 8.0, 'USD', 'available', daysAgoIso(1, 0));

  // 7. Ayesha Disputed — Pending Admin Review (Teacher marked manually without live classroom evidence)
  insertSession.run(
    eAyeshaNazra,
    ayeshaId,
    tariqId,
    subjectIds['Nazra Quran'],
    daysAgoIso(1, 12),
    daysAgoIso(1, 13),
    'Asia/Karachi',
    60,
    0,
    6.0,
    'USD',
    'teacher_default',
    'Disputed — Pending Admin Review',
    'present',
    'present',
    null,
    null,
    null,
    null,
    null,
    null,
    'teacher_manual_unverified',
    'disputed',
    'Teacher marked session completed manually without WebRTC live join logs; awaiting admin verification.',
    null,
    'Held for admin policy check.'
  );

  // 8 & 9. Upcoming Scheduled Sessions for Zainab (USD & PKR) ready for classrooms
  insertSession.run(
    eZainabHifz,
    zainabId,
    tariqId,
    subjectIds['Hifz-ul-Quran'],
    hoursFromNowIso(2),
    hoursFromNowIso(3),
    'America/New_York',
    60,
    0,
    5.0,
    'USD',
    'individual',
    'Scheduled',
    'pending',
    'pending',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    'none',
    null,
    null,
    'Scheduled Hifz Sabaq & Manzil session.'
  );

  insertSession.run(
    eZainabIslamic,
    zainabId,
    aminaId,
    subjectIds['Islamic Studies'],
    hoursFromNowIso(26),
    hoursFromNowIso(26.75),
    'America/New_York',
    45,
    0,
    1000,
    'PKR',
    'individual',
    'Scheduled',
    'pending',
    'pending',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    'none',
    null,
    null,
    'Seerah & Daily Duas lesson.'
  );

  // Seed one historical paid student payment & receipt
  const paidSession = Number(
    insertSession.run(
      eZainabHifz,
      zainabId,
      tariqId,
      subjectIds['Hifz-ul-Quran'],
      daysAgoIso(14, 15),
      daysAgoIso(14, 16),
      'America/New_York',
      120,
      120,
      5.0,
      'USD',
      'individual',
      'Completed',
      'present',
      'present',
      daysAgoIso(14, 15),
      daysAgoIso(14, 16),
      daysAgoIso(14, 15),
      daysAgoIso(14, 16),
      null,
      null,
      'live_classroom_evidence',
      'none',
      null,
      daysAgoIso(14, 16),
      'Earlier double revision block.'
    ).lastInsertRowid
  );
  const payId = Number(
    db
      .prepare(
        `INSERT INTO student_payments (student_id, receipt_number, amount, currency, gateway, environment, safepay_tracker, safepay_reference, status, paid_at)
         VALUES (?, ?, ?, ?, 'safepay', 'sandbox', ?, ?, 'paid', ?)`
      )
      .run(
        zainabId,
        'IQA-RCP-2026-0001',
        10.0,
        'USD',
        'track_seed_0001',
        'sfpy_ref_seed_0001',
        daysAgoIso(12)
      ).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO student_fee_entries (student_id, teacher_id, class_session_id, amount, currency, status, payment_id, created_at)
     VALUES (?, ?, ?, ?, 'USD', 'paid', ?, ?)`
  ).run(zainabId, tariqId, paidSession, 10.0, payId, daysAgoIso(14, 16));
  insertEarning.run(
    tariqId,
    zainabId,
    paidSession,
    10.0,
    'USD',
    'withdrawn',
    daysAgoIso(14, 16)
  );

  // Sample Visitor Booking (Pending Admin Review)
  db.prepare(`
    INSERT INTO bookings (booking_code, student_name, guardian_name, email, whatsapp, country, subject_id, preferred_teacher_id, preferred_days, preferred_time, timezone, duration_minutes, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
  `).run(
    'IQA-BK-2026-1042',
    'Omar Farooq',
    'Dr. Farooq Ahmed',
    'omar.family@example.com',
    '+44 7911 123456',
    'United Kingdom',
    subjectIds['Noorani Qaida'],
    aminaId,
    'Mon, Wed, Fri',
    '17:00',
    'Europe/London',
    45,
    'Beginner 8-year-old student requesting 3 free trial classes first.'
  );

  // Built-in Authentic Multi-Page Study Books (Real PDF files generated on disk)
  const booksSpec = [
    {
      subject: 'Noorani Qaida',
      title: 'Noorani Qaida — Foundations & Makharij',
      desc: 'Structured introductory primer covering Arabic letters, joint forms, and Harakaat.',
      fileName: 'noorani-qaida-foundations.pdf',
      pages: [
        {
          heading: 'Lesson 1: Mufradaat (Individual Letters)',
          lines: [
            'Focus on accurate points of articulation (Makharij) from the throat, tongue, and lips.',
            'Practice differentiating heavy (Tafkheem) letters: Kha, Saad, Daad, Taa, Zaa, Ghayn, Qaaf.',
            'Daily drill: Read each letter slowly with clear breath control.',
          ],
        },
        {
          heading: 'Lesson 2: Murakkabaat (Compound Letter Shapes)',
          lines: [
            'Recognize initial, medial, and final shapes when Arabic letters connect.',
            'Watch carefully for dots above vs below Ba, Ta, Tha, Noon, and Ya.',
          ],
        },
        {
          heading: 'Lesson 3: Harakaat (Fathah, Kasrah, Dammah)',
          lines: [
            'Keep short vowels crisp without stretching into Madd letters.',
            'Teacher note: Use highlighter tool to mark letters needing extra repetition.',
          ],
        },
      ],
    },
    {
      subject: 'Tajweed',
      title: 'Tajweed Rules & Practical Drills',
      desc: 'Concise reference covering Noon Sakinah, Meem Sakinah, Qalqalah, and Madd timings.',
      fileName: 'tajweed-rules-drills.pdf',
      pages: [
        {
          heading: 'Unit 1: Noon Sakinah & Tanween (4 Rules)',
          lines: [
            '1. Izhar (Clear pronunciation) before throat letters: Hamza, Ha, Ayn, Haa, Ghayn, Kha.',
            '2. Idgham (Merging) into Yarmaloon (Ya, Ra, Meem, Lam, Waw, Noon).',
            '3. Iqlab (Conversion to Meem with Ghunnah) before Ba.',
            '4. Ikhfa (Concealment with nasal Ghunnah of 2 counts) before the remaining 15 letters.',
          ],
        },
        {
          heading: 'Unit 2: Qalqalah & Madd Rules',
          lines: [
            'Qalqalah letters (Qutb Jad): Qaf, Ta, Ba, Jeem, Dal when carrying Sukoon.',
            'Madd Asli: 2 counts natural elongation; Madd Muttasil / Munfasil: 4-5 counts.',
          ],
        },
      ],
    },
    {
      subject: 'Islamic Studies',
      title: 'Islamic Studies — Seerah & Daily Adab',
      desc: 'Guided youth and adult curriculum covering pillars of Iman, Seerah milestones, and daily Duas.',
      fileName: 'islamic-studies-seerah.pdf',
      pages: [
        {
          heading: 'Chapter 1: Pillars of Islam & Iman',
          lines: [
            'Understanding Tawheed, Prophethood, Revelation, Angels, Qadr, and the Day of Judgment.',
            'Practical reflection: How daily Salah structures our time and mindfulness.',
          ],
        },
        {
          heading: 'Chapter 2: Mercy & Integrity in the Seerah',
          lines: [
            'Lessons from Makkah & Madinah: truthfulness (As-Sadiq), trustworthiness (Al-Amin).',
            'Homework exercise: Memorize the morning and evening supplications.',
          ],
        },
      ],
    },
  ];

  const insertBook = db.prepare(`
    INSERT INTO books (subject_id, title, description, file_name, page_count, sort_order, is_published, uploaded_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const bookIds: Record<string, number> = {};
  booksSpec.forEach((b, idx) => {
    const buf = generateAcademyBookPdf(b.title, b.subject, b.pages);
    fs.writeFileSync(path.join(BOOKS_DIR, b.fileName), buf);
    const pages = countPdfPages(buf);
    const info = insertBook.run(
      subjectIds[b.subject],
      b.title,
      b.desc,
      b.fileName,
      pages,
      idx + 1,
      adminUserId
    );
    bookIds[b.title] = Number(info.lastInsertRowid);
  });

  // Lessons, Hifz Records, Homework, Exams, Reviews, FAQs
  db.prepare(`
    INSERT INTO lessons (student_id, teacher_id, subject_id, book_id, current_page, lesson_title, sabaq, sabqi, manzil, tajweed_observations, teacher_notes)
    VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
  `).run(
    zainabId,
    tariqId,
    subjectIds['Hifz-ul-Quran'],
    null,
    'Juz 29 · Surah Al-Mulk Memorization',
    'Surah Al-Mulk (Ayah 1–30)',
    'Surah Al-Qalam (Ayah 1–20)',
    'Juz 30 Complete Review',
    'Maintain 2-count Ghunnah on Noon Mushaddadah.',
    'Excellent retention pace; continue 15 minutes Manzil before Fajr.'
  );

  db.prepare(`
    INSERT INTO hifz_records (student_id, teacher_id, record_date, sabaq, sabqi, manzil, surah_ayah_range, memorization_quality, teacher_comments)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    zainabId,
    tariqId,
    new Date().toISOString().slice(0, 10),
    'Al-Mulk 16-30',
    'Al-Mulk 1-15',
    'Surah An-Naba to An-Nas',
    'Surah 67:16–30',
    'Excellent',
    'Smooth transitions and steady breath control.'
  );

  db.prepare(`
    INSERT INTO homework (student_id, teacher_id, subject_id, title, instructions, due_date, status)
    VALUES (?, ?, ?, ?, ?, ?, 'Assigned')
  `).run(
    zainabId,
    tariqId,
    subjectIds['Hifz-ul-Quran'],
    'Revise Surah Al-Mulk & Submit Audio Check',
    'Recite Surah Al-Mulk verses 1–30 three times using the Holy Quran Reader with Recitation Feedback enabled, then write any challenging words below.',
    new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );

  const examId = Number(
    db
      .prepare(
        `INSERT INTO exams (subject_id, created_by_user_id, title, exam_type, instructions, max_score)
         VALUES (?, ?, ?, 'recitation', ?, 100)`
      )
      .run(
        subjectIds['Hifz-ul-Quran'],
        adminUserId,
        'Juz 30 & Surah Al-Mulk Assessment',
        'Recite selected passages from Juz Amma and explain 3 Tajweed rules applied.'
      ).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO exam_submissions (exam_id, student_id, assigned_by_teacher_id, status)
     VALUES (?, ?, ?, 'Assigned')`
  ).run(examId, zainabId, tariqId);

  db.prepare(`
    INSERT INTO reviews (teacher_id, student_id, rating, comment, is_approved)
    VALUES (?, ?, 5, ?, 1)
  `).run(
    tariqId,
    zainabId,
    'Clear Tajweed explanations and punctual classes every week. The agreed hourly pricing and attendance records are completely transparent.'
  );

  const faqs = [
    {
      q: 'How do hourly fees and individual student rates work?',
      a: 'Each teacher sets a default hourly rate in PKR or USD and may agree an individual hourly rate per student. You are only charged after a class is completed (or if missed without prior notice when the teacher attended), calculated as Applicable Hourly Rate × Class Duration in hours.',
      lang: 'English',
    },
    {
      q: 'What happens if a teacher is absent or if I cancel before class?',
      a: 'If the teacher is absent for any reason, the student is never charged and the teacher earns nothing. If the student informs the teacher before the scheduled start time, the class is marked Student Cancelled in Advance with zero charge and can be rescheduled.',
      lang: 'English',
    },
    {
      q: 'When can I pay my balance via Safepay?',
      a: 'Completed class fees accumulate in your dashboard. You become eligible to pay the full outstanding balance 7 days after your last successful payment, once the balance reaches at least USD 10 (or its configured PKR equivalent).',
      lang: 'English',
    },
    {
      q: 'Kya main account banaye baghair trial class book kar sakta hoon?',
      a: 'Ji haan! Aap "Book Trial" form ke zariye baghair account banaye 3 free trial classes ke liye booking submit kar sakte hain. Booking ID milne ke baad admin teacher assign kar dete hain.',
      lang: 'Roman Urdu',
    },
  ];
  const insertFaq = db.prepare(
    'INSERT INTO chatbot_faq (question, answer, language, sort_order) VALUES (?, ?, ?, ?)'
  );
  faqs.forEach((f, idx) => insertFaq.run(f.q, f.a, f.lang, idx + 1));

  // Initial notifications
  db.prepare(
    'INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?)'
  ).run(
    zainabUserId,
    'attendance',
    'Missed Class Fee Recorded (No Prior Notice)',
    'Your Hifz-ul-Quran class 2 days ago was marked Student Absent — No Prior Notice because Qari Tariq Mahmood attended on time. Fee $5.00 added.',
    'dashboard'
  );
  db.prepare(
    'INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?)'
  ).run(
    adminUserId,
    'dispute',
    'Attendance Record Flagged for Review',
    '2 classes need admin review: Hamza Ali (Teacher Absent) and Ayesha Khan (Manual mark without live join evidence).',
    'dashboard'
  );
}
