-- Ishaat Al Quran Academy — PostgreSQL / Supabase Complete Schema & Row Level Security (RLS)
-- Mirrors the live relational schema in server/db.ts with full role-based SELECT/INSERT/UPDATE/DELETE policies.

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
  can_teach_as_admin BOOLEAN NOT NULL DEFAULT FALSE,
  full_name TEXT NOT NULL,
  first_name TEXT,
  last_name TEXT,
  country TEXT NOT NULL DEFAULT 'Pakistan',
  country_code TEXT NOT NULL DEFAULT 'PK',
  timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
  preferred_language TEXT NOT NULL DEFAULT 'English',
  preferred_currency TEXT NOT NULL DEFAULT 'PKR',
  whatsapp TEXT NOT NULL DEFAULT '',
  whatsapp_calling_code TEXT NOT NULL DEFAULT '+92',
  whatsapp_number TEXT NOT NULL DEFAULT '',
  email_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  pending_email TEXT,
  email_change_token TEXT,
  email_change_expires_at TIMESTAMPTZ,
  avatar_url TEXT,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  account_status TEXT NOT NULL DEFAULT 'pending' CHECK (account_status IN ('pending', 'active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS students (
  id BIGSERIAL PRIMARY KEY,
  profile_id UUID UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  guardian_name TEXT,
  payment_preference TEXT NOT NULL DEFAULT 'whatsapp_manual' CHECK (payment_preference IN ('whatsapp_manual', 'online_safepay')),
  preferred_schedule_json JSONB,
  last_successful_payment_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teachers (
  id BIGSERIAL PRIMARY KEY,
  profile_id UUID UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  bio TEXT NOT NULL DEFAULT '',
  qualifications TEXT NOT NULL DEFAULT '',
  qualifications_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  experience_years INTEGER NOT NULL DEFAULT 1,
  online_experience_years INTEGER NOT NULL DEFAULT 0,
  experience_description TEXT NOT NULL DEFAULT '',
  languages TEXT[] NOT NULL DEFAULT ARRAY['English', 'Urdu'],
  teaching_specializations JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_hourly_rate NUMERIC(10, 2) NOT NULL DEFAULT 6.00 CHECK (default_hourly_rate > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'PKR')),
  available_durations INTEGER[] NOT NULL DEFAULT ARRAY[30, 45, 60],
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  profile_review_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (profile_review_status IN ('pending_review', 'approved', 'under_review', 'rejected')),
  last_withdrawal_paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subjects (
  id BIGSERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL,
  focus_areas TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  sort_order INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS bookings (
  id BIGSERIAL PRIMARY KEY,
  booking_code TEXT UNIQUE NOT NULL,
  student_name TEXT NOT NULL,
  guardian_name TEXT,
  email TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  country TEXT NOT NULL,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  preferred_teacher_id BIGINT REFERENCES teachers(id),
  assigned_teacher_id BIGINT REFERENCES teachers(id),
  linked_student_id BIGINT REFERENCES students(id),
  preferred_days TEXT NOT NULL,
  preferred_time TEXT NOT NULL,
  timezone TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
  notes TEXT NOT NULL DEFAULT '',
  agreed_hourly_rate NUMERIC(10, 2),
  currency TEXT CHECK (currency IN ('USD', 'PKR')),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
  admin_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS enrollments (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  schedule_summary TEXT NOT NULL DEFAULT 'Flexible schedule',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, teacher_id, subject_id)
);

CREATE TABLE IF NOT EXISTS student_teacher_rates (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  hourly_rate NUMERIC(10, 2) NOT NULL CHECK (hourly_rate > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  notes TEXT NOT NULL DEFAULT '',
  updated_by_profile_id UUID NOT NULL REFERENCES profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, teacher_id)
);

CREATE TABLE IF NOT EXISTS rate_change_history (
  id BIGSERIAL PRIMARY KEY,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  student_id BIGINT REFERENCES students(id) ON DELETE CASCADE,
  previous_rate NUMERIC(10, 2),
  previous_currency TEXT CHECK (previous_currency IS NULL OR previous_currency IN ('USD', 'PKR')),
  new_rate NUMERIC(10, 2) NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  reason TEXT NOT NULL DEFAULT '',
  changed_by_profile_id UUID NOT NULL REFERENCES profiles(id),
  changed_by_role TEXT NOT NULL CHECK (changed_by_role IN ('teacher', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS class_sessions (
  id BIGSERIAL PRIMARY KEY,
  enrollment_id BIGINT REFERENCES enrollments(id) ON DELETE SET NULL,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  scheduled_start_utc TIMESTAMPTZ NOT NULL,
  scheduled_end_utc TIMESTAMPTZ NOT NULL,
  scheduled_timezone TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  billable_minutes INTEGER NOT NULL DEFAULT 0 CHECK (billable_minutes >= 0),
  rate_snapshot NUMERIC(10, 2) NOT NULL CHECK (rate_snapshot > 0),
  currency_snapshot TEXT NOT NULL CHECK (currency_snapshot IN ('USD', 'PKR')),
  rate_source TEXT NOT NULL CHECK (rate_source IN ('individual', 'teacher_default')),
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN (
    'Scheduled', 'Completed', 'Student Absent — No Prior Notice',
    'Student Cancelled in Advance', 'Teacher Absent', 'Cancelled',
    'Rescheduled', 'Disputed — Pending Admin Review'
  )),
  teacher_attendance_status TEXT NOT NULL DEFAULT 'pending' CHECK (teacher_attendance_status IN ('pending', 'present', 'absent', 'cancelled_advance')),
  student_attendance_status TEXT NOT NULL DEFAULT 'pending' CHECK (student_attendance_status IN ('pending', 'present', 'absent', 'cancelled_advance')),
  teacher_join_time TIMESTAMPTZ,
  teacher_leave_time TIMESTAMPTZ,
  student_join_time TIMESTAMPTZ,
  student_leave_time TIMESTAMPTZ,
  teacher_last_heartbeat_at TIMESTAMPTZ,
  student_last_heartbeat_at TIMESTAMPTZ,
  teacher_presence_seconds INTEGER NOT NULL DEFAULT 0 CHECK (teacher_presence_seconds >= 0),
  student_presence_seconds INTEGER NOT NULL DEFAULT 0 CHECK (student_presence_seconds >= 0),
  cancellation_timestamp TIMESTAMPTZ,
  cancellation_reason TEXT,
  attendance_confirmation_source TEXT,
  dispute_status TEXT NOT NULL DEFAULT 'none' CHECK (dispute_status IN ('none', 'disputed', 'resolved')),
  dispute_reason TEXT,
  completion_verified_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (scheduled_end_utc > scheduled_start_utc)
);

CREATE TABLE IF NOT EXISTS attendance_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  class_session_id BIGINT NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  changed_by_profile_id UUID NOT NULL REFERENCES profiles(id),
  changed_by_role TEXT NOT NULL,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_payments (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  receipt_number TEXT UNIQUE NOT NULL,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  gateway TEXT NOT NULL DEFAULT 'safepay',
  environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'live')),
  safepay_tracker TEXT UNIQUE,
  safepay_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled', 'expired')),
  expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_student_payments_one_pending
  ON student_payments(student_id, currency) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS student_fee_entries (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  class_session_id BIGINT UNIQUE NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'waived')),
  payment_id BIGINT REFERENCES student_payments(id) ON DELETE SET NULL,
  pending_payment_id BIGINT REFERENCES student_payments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_payment_fee_items (
  id BIGSERIAL PRIMARY KEY,
  payment_id BIGINT NOT NULL REFERENCES student_payments(id) ON DELETE CASCADE,
  fee_entry_id BIGINT NOT NULL REFERENCES student_fee_entries(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (payment_id, fee_entry_id)
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id BIGSERIAL PRIMARY KEY,
  payment_id BIGINT NOT NULL REFERENCES student_payments(id) ON DELETE CASCADE,
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id BIGSERIAL PRIMARY KEY,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  payout_method TEXT NOT NULL DEFAULT 'Bank Transfer / IBAN',
  payout_details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Under Review', 'Approved', 'Rejected', 'Paid')),
  admin_note TEXT NOT NULL DEFAULT '',
  reviewed_by_profile_id UUID REFERENCES profiles(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teacher_earnings (
  id BIGSERIAL PRIMARY KEY,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_session_id BIGINT UNIQUE NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('pending', 'available', 'withdrawn', 'reversed')),
  withdrawal_request_id BIGINT REFERENCES withdrawal_requests(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS withdrawal_request_items (
  id BIGSERIAL PRIMARY KEY,
  withdrawal_request_id BIGINT NOT NULL REFERENCES withdrawal_requests(id) ON DELETE CASCADE,
  earning_id BIGINT NOT NULL REFERENCES teacher_earnings(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (withdrawal_request_id, earning_id)
);

CREATE TABLE IF NOT EXISTS teacher_payouts (
  id BIGSERIAL PRIMARY KEY,
  withdrawal_request_id BIGINT UNIQUE NOT NULL REFERENCES withdrawal_requests(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  external_reference TEXT NOT NULL,
  paid_by_profile_id UUID NOT NULL REFERENCES profiles(id),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_adjustments (
  id BIGSERIAL PRIMARY KEY,
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('fee_waiver', 'payment_credit', 'refund_request', 'refund_completed', 'earning_reversal')),
  student_id BIGINT REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT REFERENCES teachers(id) ON DELETE CASCADE,
  fee_entry_id BIGINT REFERENCES student_fee_entries(id) ON DELETE CASCADE,
  earning_id BIGINT REFERENCES teacher_earnings(id) ON DELETE CASCADE,
  payment_id BIGINT REFERENCES student_payments(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'PKR')),
  reason TEXT NOT NULL,
  external_status TEXT NOT NULL DEFAULT 'completed' CHECK (external_status IN ('pending_manual', 'completed', 'rejected')),
  external_reference TEXT,
  idempotency_key TEXT UNIQUE,
  created_by_profile_id UUID NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS books (
  id BIGSERIAL PRIMARY KEY,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL,
  page_count INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 1,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by_profile_id UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS book_annotations (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  book_id BIGINT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL,
  session_date TEXT NOT NULL,
  author_profile_id UUID NOT NULL REFERENCES profiles(id),
  author_role TEXT NOT NULL,
  annotations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  teacher_review_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, subject_id, book_id, page_number, session_date)
);

CREATE TABLE IF NOT EXISTS lessons (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  book_id BIGINT REFERENCES books(id),
  current_page INTEGER NOT NULL DEFAULT 1,
  lesson_title TEXT NOT NULL,
  sabaq TEXT NOT NULL DEFAULT '',
  sabqi TEXT NOT NULL DEFAULT '',
  manzil TEXT NOT NULL DEFAULT '',
  tajweed_observations TEXT NOT NULL DEFAULT '',
  teacher_notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hifz_records (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  record_date TEXT NOT NULL,
  sabaq TEXT NOT NULL,
  sabqi TEXT NOT NULL,
  manzil TEXT NOT NULL,
  surah_ayah_range TEXT NOT NULL,
  memorization_quality TEXT NOT NULL DEFAULT 'Good',
  teacher_comments TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS homework (
  id BIGSERIAL PRIMARY KEY,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'Submitted', 'Reviewed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS homework_submissions (
  id BIGSERIAL PRIMARY KEY,
  homework_id BIGINT UNIQUE NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  submission_text TEXT NOT NULL,
  attachment_name TEXT,
  teacher_feedback TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS exams (
  id BIGSERIAL PRIMARY KEY,
  subject_id BIGINT NOT NULL REFERENCES subjects(id),
  created_by_profile_id UUID NOT NULL REFERENCES profiles(id),
  title TEXT NOT NULL,
  exam_type TEXT NOT NULL CHECK (exam_type IN ('written', 'recitation', 'quiz')),
  instructions TEXT NOT NULL,
  max_score INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exam_submissions (
  id BIGSERIAL PRIMARY KEY,
  exam_id BIGINT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  assigned_by_teacher_id BIGINT NOT NULL REFERENCES teachers(id),
  response_text TEXT NOT NULL DEFAULT '',
  audio_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'Submitted', 'Graded')),
  score INTEGER,
  feedback TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ,
  graded_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS classroom_messages (
  id BIGSERIAL PRIMARY KEY,
  class_session_id BIGINT NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  sender_profile_id UUID NOT NULL REFERENCES profiles(id),
  sender_name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_profile_id UUID REFERENCES profiles(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helper functions for RLS policies
CREATE OR REPLACE FUNCTION public.is_academy_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin' AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS BIGINT
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT s.id FROM students s
  JOIN profiles p ON p.id = s.profile_id
  WHERE p.id = auth.uid() AND p.account_status = 'active';
$$;

CREATE OR REPLACE FUNCTION public.current_teacher_id()
RETURNS BIGINT
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT t.id FROM teachers t
  JOIN profiles p ON p.id = t.profile_id
  WHERE p.id = auth.uid() AND p.account_status = 'active';
$$;

-- Enable Row Level Security (RLS) on ALL tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_teacher_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_change_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_fee_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_payment_fee_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE withdrawal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE withdrawal_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE books ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE hifz_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE homework ENABLE ROW LEVEL SECURITY;
ALTER TABLE homework_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE classroom_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "Users select own profile or admin" ON profiles
  FOR SELECT USING (auth.uid() = id OR public.is_academy_admin());
CREATE POLICY "Users update own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND email = (SELECT p.email FROM profiles p WHERE p.id = auth.uid())
    AND role = (SELECT p.role FROM profiles p WHERE p.id = auth.uid())
    AND can_teach_as_admin = (SELECT p.can_teach_as_admin FROM profiles p WHERE p.id = auth.uid())
    AND account_status = (SELECT p.account_status FROM profiles p WHERE p.id = auth.uid())
    AND email_verified = (SELECT p.email_verified FROM profiles p WHERE p.id = auth.uid())
    AND pending_email IS NOT DISTINCT FROM (SELECT p.pending_email FROM profiles p WHERE p.id = auth.uid())
    AND email_change_token IS NOT DISTINCT FROM (SELECT p.email_change_token FROM profiles p WHERE p.id = auth.uid())
  );
CREATE POLICY "Admins manage profiles" ON profiles
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

-- STUDENTS & TEACHERS
CREATE POLICY "Students view own record or assigned teacher/admin" ON students
  FOR SELECT USING (
    profile_id = auth.uid()
    OR public.is_academy_admin()
    OR EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = students.id AND e.teacher_id = public.current_teacher_id())
  );
CREATE POLICY "Students update own preferences" ON students
  FOR UPDATE USING (profile_id = auth.uid())
  WITH CHECK (
    profile_id = auth.uid()
    AND last_successful_payment_at IS NOT DISTINCT FROM (SELECT s.last_successful_payment_at FROM students s WHERE s.profile_id = auth.uid())
  );
CREATE POLICY "Admins manage students" ON students
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Active teachers publicly readable; own teacher editable" ON teachers
  FOR SELECT USING (
    profile_id = auth.uid()
    OR public.is_academy_admin()
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = teachers.profile_id AND p.account_status = 'active')
  );
CREATE POLICY "Teachers update own profile" ON teachers
  FOR UPDATE USING (profile_id = auth.uid()) WITH CHECK (profile_id = auth.uid());
CREATE POLICY "Admins manage teachers" ON teachers
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

-- SUBJECTS
CREATE POLICY "Subjects readable by all" ON subjects FOR SELECT USING (TRUE);
CREATE POLICY "Admins manage subjects" ON subjects FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

-- BOOKINGS & ENROLLMENTS
CREATE POLICY "Students view own linked bookings; admins manage all" ON bookings
  FOR SELECT USING (linked_student_id = public.current_student_id() OR public.is_academy_admin());
CREATE POLICY "Admins manage bookings" ON bookings
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Participants select enrollments" ON enrollments
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR teacher_id = public.current_teacher_id()
    OR public.is_academy_admin()
  );
CREATE POLICY "Admins manage enrollments" ON enrollments
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

-- INDIVIDUAL PRICING & HISTORY (Students are READ-ONLY)
CREATE POLICY "Select student_teacher_rates" ON student_teacher_rates
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR teacher_id = public.current_teacher_id()
    OR public.is_academy_admin()
  );
CREATE POLICY "Teachers insert/update/delete assigned student rates" ON student_teacher_rates
  FOR ALL USING (
    public.is_academy_admin()
    OR (
      teacher_id = public.current_teacher_id()
      AND EXISTS (SELECT 1 FROM enrollments e WHERE e.teacher_id = student_teacher_rates.teacher_id AND e.student_id = student_teacher_rates.student_id AND e.status = 'active')
    )
  ) WITH CHECK (
    public.is_academy_admin()
    OR (
      teacher_id = public.current_teacher_id()
      AND EXISTS (SELECT 1 FROM enrollments e WHERE e.teacher_id = student_teacher_rates.teacher_id AND e.student_id = student_teacher_rates.student_id AND e.status = 'active')
    )
  );

CREATE POLICY "Select rate_change_history" ON rate_change_history
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR teacher_id = public.current_teacher_id()
    OR public.is_academy_admin()
  );
CREATE POLICY "Teachers and admins append rate_change_history" ON rate_change_history
  FOR INSERT WITH CHECK (
    public.is_academy_admin()
    OR (teacher_id = public.current_teacher_id() AND changed_by_profile_id = auth.uid())
  );

-- CLASS SESSIONS & ATTENDANCE AUDIT LOGS
CREATE POLICY "Participants select class_sessions" ON class_sessions
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR teacher_id = public.current_teacher_id()
    OR public.is_academy_admin()
  );
CREATE POLICY "Students insert scheduled sessions with enrolled teacher" ON class_sessions
  FOR INSERT WITH CHECK (
    public.is_academy_admin()
    OR (
      student_id = public.current_student_id()
      AND status = 'Scheduled'
      AND EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = class_sessions.student_id AND e.teacher_id = class_sessions.teacher_id AND e.status = 'active')
    )
  );
CREATE POLICY "Teachers and admins update class_sessions; students advance-cancel own" ON class_sessions
  FOR UPDATE USING (
    public.is_academy_admin()
    OR teacher_id = public.current_teacher_id()
    OR (student_id = public.current_student_id() AND status = 'Scheduled')
  )
  WITH CHECK (
    public.is_academy_admin()
    OR teacher_id = public.current_teacher_id()
    OR (
      student_id = public.current_student_id()
      AND status IN ('Scheduled', 'Student Cancelled in Advance')
    )
  );

CREATE POLICY "View attendance_audit_logs" ON attendance_audit_logs
  FOR SELECT USING (
    public.is_academy_admin()
    OR EXISTS (
      SELECT 1 FROM class_sessions cs
      WHERE cs.id = attendance_audit_logs.class_session_id
        AND (cs.student_id = public.current_student_id() OR cs.teacher_id = public.current_teacher_id())
    )
  );
CREATE POLICY "Insert attendance_audit_logs" ON attendance_audit_logs
  FOR INSERT WITH CHECK (changed_by_profile_id = auth.uid() OR public.is_academy_admin());

-- FEES, PAYMENTS & TRANSACTIONS
CREATE POLICY "Students view own fee entries; teachers/admins view scoped" ON student_fee_entries
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR teacher_id = public.current_teacher_id()
    OR public.is_academy_admin()
  );
CREATE POLICY "Admins manage fee entries" ON student_fee_entries
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Students view/create own payments; admins manage" ON student_payments
  FOR SELECT USING (student_id = public.current_student_id() OR public.is_academy_admin());
CREATE POLICY "Students create own pending payments" ON student_payments
  FOR INSERT WITH CHECK (student_id = public.current_student_id() AND status = 'pending');
CREATE POLICY "Admins manage student_payments" ON student_payments
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "View payment fee items" ON student_payment_fee_items
  FOR SELECT USING (
    public.is_academy_admin()
    OR EXISTS (SELECT 1 FROM student_payments sp WHERE sp.id = student_payment_fee_items.payment_id AND sp.student_id = public.current_student_id())
  );
CREATE POLICY "Admins manage payment fee items" ON student_payment_fee_items
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Admins and owning student view payment_transactions" ON payment_transactions
  FOR SELECT USING (
    public.is_academy_admin()
    OR EXISTS (SELECT 1 FROM student_payments sp WHERE sp.id = payment_transactions.payment_id AND sp.student_id = public.current_student_id())
  );
CREATE POLICY "Admins manage payment_transactions" ON payment_transactions
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

-- TEACHER EARNINGS, WITHDRAWALS & PAYOUTS
CREATE POLICY "Teachers view own earnings; admins manage" ON teacher_earnings
  FOR SELECT USING (teacher_id = public.current_teacher_id() OR public.is_academy_admin());
CREATE POLICY "Admins manage teacher_earnings" ON teacher_earnings
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Teachers select/insert own withdrawals; admins manage" ON withdrawal_requests
  FOR SELECT USING (teacher_id = public.current_teacher_id() OR public.is_academy_admin());
CREATE POLICY "Teachers create pending withdrawals" ON withdrawal_requests
  FOR INSERT WITH CHECK (teacher_id = public.current_teacher_id() AND status = 'Pending');
CREATE POLICY "Admins manage withdrawal_requests" ON withdrawal_requests
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "View withdrawal_request_items" ON withdrawal_request_items
  FOR SELECT USING (
    public.is_academy_admin()
    OR EXISTS (SELECT 1 FROM withdrawal_requests wr WHERE wr.id = withdrawal_request_items.withdrawal_request_id AND wr.teacher_id = public.current_teacher_id())
  );
CREATE POLICY "Admins manage withdrawal_request_items" ON withdrawal_request_items
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Teachers view own payouts; admins manage" ON teacher_payouts
  FOR SELECT USING (teacher_id = public.current_teacher_id() OR public.is_academy_admin());
CREATE POLICY "Admins manage teacher_payouts" ON teacher_payouts
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

-- FINANCIAL ADJUSTMENTS
CREATE POLICY "Students/teachers view own adjustments; admins manage all" ON financial_adjustments
  FOR SELECT USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR teacher_id = public.current_teacher_id()
  );
CREATE POLICY "Admins manage financial_adjustments" ON financial_adjustments
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

-- BOOKS & ANNOTATIONS
CREATE POLICY "Published books readable; unpublished only teachers/admins" ON books
  FOR SELECT USING (is_published = TRUE OR public.current_teacher_id() IS NOT NULL OR public.is_academy_admin());
CREATE POLICY "Admins manage books" ON books
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Participants select/write book_annotations" ON book_annotations
  FOR SELECT USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = book_annotations.student_id AND e.teacher_id = public.current_teacher_id())
  );
CREATE POLICY "Participants insert/update book_annotations" ON book_annotations
  FOR ALL USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = book_annotations.student_id AND e.teacher_id = public.current_teacher_id())
  ) WITH CHECK (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = book_annotations.student_id AND e.teacher_id = public.current_teacher_id())
  );

-- LESSONS, HIFZ, HOMEWORK, EXAMS, CLASSROOM CHAT & AUDIT LOGS
CREATE POLICY "Lessons scoped to student, teacher, admin" ON lessons
  FOR ALL USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR (teacher_id = public.current_teacher_id() AND EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = lessons.student_id AND e.teacher_id = lessons.teacher_id))
  );

CREATE POLICY "Hifz scoped to student, teacher, admin" ON hifz_records
  FOR ALL USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR (teacher_id = public.current_teacher_id() AND EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = hifz_records.student_id AND e.teacher_id = hifz_records.teacher_id))
  );

CREATE POLICY "Homework scoped to student, teacher, admin" ON homework
  FOR ALL USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR (teacher_id = public.current_teacher_id() AND EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = homework.student_id AND e.teacher_id = homework.teacher_id))
  );

CREATE POLICY "Homework submissions scoped" ON homework_submissions
  FOR ALL USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR EXISTS (SELECT 1 FROM homework h WHERE h.id = homework_submissions.homework_id AND h.teacher_id = public.current_teacher_id())
  );

CREATE POLICY "Exams readable by authenticated; admins manage" ON exams
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins manage exams" ON exams
  FOR ALL USING (public.is_academy_admin()) WITH CHECK (public.is_academy_admin());

CREATE POLICY "Exam submissions scoped" ON exam_submissions
  FOR ALL USING (
    public.is_academy_admin()
    OR student_id = public.current_student_id()
    OR assigned_by_teacher_id = public.current_teacher_id()
  );

CREATE POLICY "Classroom messages scoped to session participants" ON classroom_messages
  FOR ALL USING (
    public.is_academy_admin()
    OR EXISTS (
      SELECT 1 FROM class_sessions cs
      WHERE cs.id = classroom_messages.class_session_id
        AND (cs.student_id = public.current_student_id() OR cs.teacher_id = public.current_teacher_id())
    )
  );

CREATE POLICY "Only admins view audit_logs" ON audit_logs
  FOR SELECT USING (public.is_academy_admin());
CREATE POLICY "Admins insert audit_logs" ON audit_logs
  FOR INSERT WITH CHECK (public.is_academy_admin());
