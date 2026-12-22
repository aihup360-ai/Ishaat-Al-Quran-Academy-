import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';

const ORIGINAL_CWD = process.cwd();
let tempDir = '';
let baseUrl = '';
let wsBaseUrl = '';
let httpServer: http.Server;
let wss: WebSocketServer;
let db: typeof import('../server/db').db;

async function apiFetch(
  pathname: string,
  options: RequestInit & { cookie?: string } = {}
): Promise<{ status: number; data: any; headers: Headers; setCookie?: string }> {
  const headers = new Headers(options.headers || {});
  if (options.cookie) {
    headers.set('cookie', options.cookie);
  }
  if (options.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers,
  });
  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    // non-json response (e.g., PDF)
  }
  const rawSetCookie = res.headers.get('set-cookie') ?? undefined;
  const cookiePair = rawSetCookie ? rawSetCookie.split(';')[0] : undefined;
  return { status: res.status, data, headers: res.headers, setCookie: cookiePair };
}

async function loginAs(email: string, password: string): Promise<string> {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  assert.ok(res.setCookie, `Missing session cookie for ${email}`);
  return res.setCookie!;
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iqa-int-'));
  const dataDir = path.join(tempDir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const preFixBackup = '/tmp/ishaat_academy_pre_fix.db';
  const sourceDb = fs.existsSync(preFixBackup)
    ? preFixBackup
    : path.join(ORIGINAL_CWD, 'data', 'ishaat_academy.db');
  if (fs.existsSync(sourceDb)) {
    fs.copyFileSync(sourceDb, path.join(dataDir, 'ishaat_academy.db'));
  }

  const srcBooksDir = path.join(ORIGINAL_CWD, 'data', 'books');
  if (fs.existsSync(srcBooksDir)) {
    fs.cpSync(srcBooksDir, path.join(dataDir, 'books'), { recursive: true });
  }

  process.env.NO_AUTO_START = '1';
  process.env.SESSION_SECRET = 'test_session_secret_32_chars_long_123';
  process.chdir(tempDir);

  const dbMod = await import('../server/db');
  db = dbMod.db;
  dbMod.runMigrations();
  dbMod.seedDatabaseIfEmpty();

  const serverMod = await import('../server');
  const { attachClassroomWebSocket } = await import('../server/wsClassroom');
  const app = serverMod.createApiApp();
  httpServer = http.createServer(app);
  wss = new WebSocketServer({ server: httpServer, path: '/ws/classroom' });
  attachClassroomWebSocket(wss);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = httpServer.address();
  assert.ok(addr && typeof addr === 'object');
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => {
    try {
      wss?.close();
    } catch {
      // ignore
    }
    if (httpServer) {
      httpServer.close(() => resolve());
    } else {
      resolve();
    }
  });
  try {
    db?.close();
  } catch {
    // ignore
  }
  process.chdir(ORIGINAL_CWD);
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('1. Pre-fix DB v2 migration integrity, preserved records, and CHECK constraints', () => {
  const migrations = db
    .prepare('SELECT version FROM schema_migrations ORDER BY version ASC')
    .all() as { version: number }[];
  assert.ok(
    migrations.some((m) => m.version === 2),
    'v2 migration should be recorded in schema_migrations'
  );

  const fkIssues = db.prepare('PRAGMA foreign_key_check').all();
  assert.equal(fkIssues.length, 0, `Foreign key check failed: ${JSON.stringify(fkIssues)}`);

  const counts = {
    users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
    sessions: (db.prepare('SELECT COUNT(*) AS c FROM class_sessions').get() as { c: number }).c,
    fees: (db.prepare('SELECT COUNT(*) AS c FROM student_fee_entries').get() as { c: number }).c,
    earnings: (db.prepare('SELECT COUNT(*) AS c FROM teacher_earnings').get() as { c: number }).c,
    payments: (db.prepare('SELECT COUNT(*) AS c FROM student_payments').get() as { c: number }).c,
  };
  assert.ok(counts.users >= 6);
  assert.ok(counts.sessions >= 9);
  assert.ok(counts.fees >= 4);
  assert.ok(counts.earnings >= 4);
  assert.ok(counts.payments >= 1);

  // Strict DB CHECK constraints: reject negative fee
  assert.throws(() => {
    db.prepare(
      `INSERT INTO student_fee_entries (student_id, teacher_id, class_session_id, amount, currency, status)
       VALUES (1, 1, 999999, -5, 'USD', 'unpaid')`
    ).run();
  });

  // Strict DB CHECK constraints: reject end <= start
  assert.throws(() => {
    db.prepare(
      `INSERT INTO class_sessions (
        student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
        scheduled_timezone, duration_minutes, rate_snapshot, currency_snapshot, rate_source
      ) VALUES (1, 1, 1, '2026-12-20T10:00:00.000Z', '2026-12-20T09:00:00.000Z', 'UTC', 60, 5, 'USD', 'individual')`
    ).run();
  });

  // Strict DB CHECK constraints: reject invalid payment status
  assert.throws(() => {
    db.prepare(
      `INSERT INTO student_payments (student_id, receipt_number, amount, currency, safepay_tracker, status)
       VALUES (1, 'BAD-RCP-1', 10, 'USD', 'bad_trk_1', 'bogus_status')`
    ).run();
  });
});

test('2. Individual student pricing, previous_currency history, rate override deletion & historical snapshot immutability', async () => {
  const tariqCookie = await loginAs('tariq@ishaatalquran.academy', 'Teacher123!');
  const zainabCookie = await loginAs('student@ishaatalquran.academy', 'Student123!');

  // Create a future session at Zainab's current $5/hr individual rate
  const futureStart = new Date(Date.now() + 72 * 3600_000).toISOString();
  const book1 = await apiFetch('/api/student/book-class', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      teacherId: 1,
      subjectId: 4,
      scheduledStartUtc: futureStart,
      durationMinutes: 60,
      timezone: 'America/New_York',
    }),
  });
  assert.equal(book1.status, 201);
  assert.equal(book1.data.rateSnapshot, 5);
  assert.equal(book1.data.currencySnapshot, 'USD');

  // Update Zainab's future rate to 2100 PKR
  const upd = await apiFetch('/api/teacher/students/1/rate', {
    method: 'PUT',
    cookie: tariqCookie,
    body: JSON.stringify({
      hourlyRate: 2100,
      currency: 'PKR',
      reason: 'Switched future arrangement to PKR',
    }),
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.previousRate, 5);
  assert.equal(upd.data.previousCurrency, 'USD');

  // Verify old session snapshot is untouched
  const oldSession = db
    .prepare('SELECT rate_snapshot, currency_snapshot FROM class_sessions WHERE id = ?')
    .get(book1.data.classSessionId) as { rate_snapshot: number; currency_snapshot: string };
  assert.equal(oldSession.rate_snapshot, 5);
  assert.equal(oldSession.currency_snapshot, 'USD');

  // Verify rate_change_history recorded previous_currency = USD -> PKR
  const latestLog = db
    .prepare('SELECT previous_rate, previous_currency, new_rate, currency FROM rate_change_history ORDER BY id DESC LIMIT 1')
    .get() as { previous_rate: number; previous_currency: string; new_rate: number; currency: string };
  assert.equal(latestLog.previous_rate, 5);
  assert.equal(latestLog.previous_currency, 'USD');
  assert.equal(latestLog.new_rate, 2100);
  assert.equal(latestLog.currency, 'PKR');

  // Remove override and revert to teacher default ($6/hr USD)
  const del = await apiFetch('/api/teacher/students/1/rate', {
    method: 'DELETE',
    cookie: tariqCookie,
    body: JSON.stringify({ reason: 'Revert back to default rate for test' }),
  });
  assert.equal(del.status, 200);
  assert.equal(del.data.revertedToRate, 6);
  assert.equal(del.data.currency, 'USD');

  // Restore Zainab's $5/hr rate so seeded behavior stays consistent for subsequent tests
  await apiFetch('/api/teacher/students/1/rate', {
    method: 'PUT',
    cookie: tariqCookie,
    body: JSON.stringify({
      hourlyRate: 5,
      currency: 'USD',
      reason: 'Restore $5/hr individual rate',
    }),
  });
});

test('3. Student booking validation: unauthorized teacher 403, student/teacher overlaps 409, dual-role teacher visible & bookable', async () => {
  const pub = await apiFetch('/api/public/overview');
  assert.equal(pub.status, 200);
  const dualTeacher = (pub.data.teachers as any[]).find(
    (t) => t.fullName.includes('Yusuf Qureshi')
  );
  assert.ok(dualTeacher, 'Dual-role Admin+Teacher must appear in /api/public/overview');

  const zainabCookie = await loginAs('student@ishaatalquran.academy', 'Student123!');
  const hamzaCookie = await loginAs('hamza@ishaatalquran.academy', 'Student123!');
  const adminCookie = await loginAs('admin@ishaatalquran.academy', 'Admin123!');

  // Zainab is NOT enrolled with dualTeacher -> must fail 403
  const slot1 = new Date(Date.now() + 96 * 3600_000).toISOString();
  const unauthBook = await apiFetch('/api/student/book-class', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      teacherId: dualTeacher.id,
      subjectId: 2,
      scheduledStartUtc: slot1,
      durationMinutes: 60,
    }),
  });
  assert.equal(unauthBook.status, 403);

  // Enroll Zainab with dualTeacher and confirm booking works
  const enrollRes = await apiFetch('/api/admin/enrollments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      studentId: 1,
      teacherId: dualTeacher.id,
      subjectId: 2,
      scheduleSummary: 'Test dual-role booking',
    }),
  });
  assert.equal(enrollRes.status, 201);

  const dualBook = await apiFetch('/api/student/book-class', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      teacherId: dualTeacher.id,
      subjectId: 2,
      scheduledStartUtc: slot1,
      durationMinutes: 60,
    }),
  });
  assert.equal(dualBook.status, 201);

  // Student overlap check: Zainab tries to book another teacher (Tariq) at the same time -> 409
  const studentOverlap = await apiFetch('/api/student/book-class', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      teacherId: 1,
      subjectId: 4,
      scheduledStartUtc: slot1,
      durationMinutes: 60,
    }),
  });
  assert.equal(studentOverlap.status, 409);

  // Teacher overlap & duplicate slot: Zainab books Tariq at slot2, then Hamza tries Tariq overlapping slot2 -> 409
  const slot2 = new Date(Date.now() + 120 * 3600_000).toISOString();
  const zSlot2 = await apiFetch('/api/student/book-class', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      teacherId: 1,
      subjectId: 4,
      scheduledStartUtc: slot2,
      durationMinutes: 60,
    }),
  });
  assert.equal(zSlot2.status, 201);

  const dupSlot2 = await apiFetch('/api/student/book-class', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      teacherId: 1,
      subjectId: 4,
      scheduledStartUtc: slot2,
      durationMinutes: 60,
    }),
  });
  assert.equal(dupSlot2.status, 409);

  const teacherOverlap = await apiFetch('/api/student/book-class', {
    method: 'POST',
    cookie: hamzaCookie,
    body: JSON.stringify({
      teacherId: 1,
      subjectId: 2,
      scheduledStartUtc: new Date(new Date(slot2).getTime() + 15 * 60_000).toISOString(),
      durationMinutes: 60,
    }),
  });
  assert.equal(teacherOverlap.status, 409);
});

test('4. Classroom presence window, >=30s evidence verification, attendance timing gates & Case B audit timestamps', async () => {
  const tariqCookie = await loginAs('tariq@ishaatalquran.academy', 'Teacher123!');
  const zainabCookie = await loginAs('student@ishaatalquran.academy', 'Student123!');
  const adminCookie = await loginAs('admin@ishaatalquran.academy', 'Admin123!');

  // Too-early scheduled session (3 hours ahead): presence must return 403
  const earlyId = Number(
    db
      .prepare(
        `INSERT INTO class_sessions (
          student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
          scheduled_timezone, duration_minutes, rate_snapshot, currency_snapshot, rate_source, status
        ) VALUES (1, 1, 4, ?, ?, 'UTC', 60, 5, 'USD', 'individual', 'Scheduled')`
      )
      .run(
        new Date(Date.now() + 3 * 3600_000).toISOString(),
        new Date(Date.now() + 4 * 3600_000).toISOString()
      ).lastInsertRowid
  );
  const earlyPresence = await apiFetch(`/api/classroom/${earlyId}/presence`, {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({ action: 'join' }),
  });
  assert.equal(earlyPresence.status, 403);

  // Post-start class cannot be marked Case B by teacher
  const startedId = Number(
    db
      .prepare(
        `INSERT INTO class_sessions (
          student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
          scheduled_timezone, duration_minutes, rate_snapshot, currency_snapshot, rate_source, status
        ) VALUES (1, 1, 4, ?, ?, 'UTC', 60, 5, 'USD', 'individual', 'Scheduled')`
      )
      .run(
        new Date(Date.now() - 20 * 60_000).toISOString(),
        new Date(Date.now() + 40 * 60_000).toISOString()
      ).lastInsertRowid
  );
  const lateCaseB = await apiFetch(`/api/teacher/classes/${startedId}/attendance`, {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({
      teacherPresent: false,
      studentPresent: false,
      studentCancelledInAdvance: true,
      cancellationReason: 'Too late',
    }),
  });
  assert.equal(lateCaseB.status, 400);

  // Join-only (<30s) inside window routes to Disputed — Pending Admin Review with $0 fee/earning
  const joinOnly = await apiFetch(`/api/classroom/${startedId}/presence`, {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({ action: 'join' }),
  });
  assert.equal(joinOnly.status, 200);

  const markShort = await apiFetch(`/api/teacher/classes/${startedId}/attendance`, {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({
      teacherPresent: true,
      studentPresent: true,
    }),
  });
  assert.equal(markShort.status, 200);
  assert.equal(markShort.data.outcome.policyCase, 'EVIDENCE_REQUIRED');
  assert.equal(markShort.data.outcome.classStatus, 'Disputed — Pending Admin Review');
  assert.equal(markShort.data.outcome.feeAmount, 0);

  // Admin resolves disputed session as Case B -> populates cancellation_timestamp & cancellation_reason
  const adminCaseB = await apiFetch(`/api/admin/attendance/${startedId}/resolve`, {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      teacherPresent: false,
      studentPresent: false,
      studentCancelledInAdvance: true,
      adminReason: 'Student sent prior WhatsApp notice before class',
    }),
  });
  assert.equal(adminCaseB.status, 200);
  const resolvedRow = db
    .prepare('SELECT status, cancellation_timestamp, cancellation_reason FROM class_sessions WHERE id = ?')
    .get(startedId) as {
    status: string;
    cancellation_timestamp: string | null;
    cancellation_reason: string | null;
  };
  assert.equal(resolvedRow.status, 'Student Cancelled in Advance');
  assert.ok(resolvedRow.cancellation_timestamp);
  assert.equal(resolvedRow.cancellation_reason, 'Student sent prior WhatsApp notice before class');

  // Verified join + heartbeat (>=30s) -> Case D succeeds and creates fee + earning
  const verifiedId = Number(
    db
      .prepare(
        `INSERT INTO class_sessions (
          student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
          scheduled_timezone, duration_minutes, rate_snapshot, currency_snapshot, rate_source, status
        ) VALUES (1, 1, 4, ?, ?, 'UTC', 60, 5, 'USD', 'individual', 'Scheduled')`
      )
      .run(
        new Date(Date.now() - 35 * 60_000).toISOString(),
        new Date(Date.now() + 25 * 60_000).toISOString()
      ).lastInsertRowid
  );
  await apiFetch(`/api/classroom/${verifiedId}/presence`, {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({ action: 'join' }),
  });
  await apiFetch(`/api/classroom/${verifiedId}/presence`, {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({ action: 'join' }),
  });
  // Backdate join timestamps by 65 seconds and send heartbeat to simulate real 65s live presence
  db.prepare(
    `UPDATE class_sessions
     SET teacher_join_time = ?, teacher_last_heartbeat_at = ?,
         student_join_time = ?, student_last_heartbeat_at = ?
     WHERE id = ?`
  ).run(
    new Date(Date.now() - 65_000).toISOString(),
    new Date(Date.now() - 65_000).toISOString(),
    new Date(Date.now() - 65_000).toISOString(),
    new Date(Date.now() - 65_000).toISOString(),
    verifiedId
  );
  await apiFetch(`/api/classroom/${verifiedId}/presence`, {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({ action: 'heartbeat' }),
  });
  await apiFetch(`/api/classroom/${verifiedId}/presence`, {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({ action: 'heartbeat' }),
  });

  const markVerified = await apiFetch(`/api/teacher/classes/${verifiedId}/attendance`, {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({
      teacherPresent: true,
      studentPresent: true,
      actualBillableMinutes: 60,
    }),
  });
  assert.equal(markVerified.status, 200);
  assert.equal(markVerified.data.outcome.policyCase, 'CASE_D');
  assert.equal(markVerified.data.outcome.feeAmount, 5);
});

test('5. Safepay over-settlement, concurrency guard, HMAC verification & failure/duplicate webhooks', async () => {
  const zainabCookie = await loginAs('student@ishaatalquran.academy', 'Student123!');

  // Ensure last payment is >7 days ago and Zainab deterministically has >=$10 unpaid USD fees
  db.prepare("UPDATE students SET last_successful_payment_at = datetime('now', '-10 days') WHERE id = 1").run();
  for (let i = 0; i < 2; i++) {
    const csId = Number(
      db
        .prepare(
          `INSERT INTO class_sessions (
            student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
            scheduled_timezone, duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source, status
          ) VALUES (1, 1, 4, ?, ?, 'UTC', 60, 60, 5, 'USD', 'individual', 'Completed')`
        )
        .run(
          new Date(Date.now() - (20 + i * 2) * 3600_000).toISOString(),
          new Date(Date.now() - (19 + i * 2) * 3600_000).toISOString()
        ).lastInsertRowid
    );
    db.prepare(
      `INSERT INTO student_fee_entries (student_id, teacher_id, class_session_id, amount, currency, status)
       VALUES (1, 1, ?, 5.0, 'USD', 'unpaid')`
    ).run(csId);
  }

  // Concurrent create-session race test -> one 201, one 409
  const [c1, c2] = await Promise.all([
    apiFetch('/api/payments/safepay/create-session', {
      method: 'POST',
      cookie: zainabCookie,
      body: JSON.stringify({ currency: 'USD' }),
    }),
    apiFetch('/api/payments/safepay/create-session', {
      method: 'POST',
      cookie: zainabCookie,
      body: JSON.stringify({ currency: 'USD' }),
    }),
  ]);
  const statuses = [c1.status, c2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const created = c1.status === 201 ? c1.data : c2.data;
  const linkedFeeIds: number[] = created.linkedFeeIds;
  assert.ok(linkedFeeIds.length >= 2);

  // Cancelled webhook releases pending_payment_id so a new checkout can be created
  const webhookSecret = 'sandbox_local_webhook_verification_secret';
  const cancelBody = JSON.stringify({
    id: `evt_cancel_${created.tracker}`,
    type: 'PAYMENT.CANCELLED',
    data: { tracker: created.tracker, state: 'CANCELLED' },
  });
  const badSigRes = await apiFetch('/api/payments/safepay/webhook', {
    method: 'POST',
    headers: { 'X-SFPY-SIGNATURE': 'bad_sig' },
    body: cancelBody,
  });
  assert.equal(badSigRes.status, 401);

  const cancelSig = crypto.createHmac('sha256', webhookSecret).update(cancelBody).digest('hex');
  const cancelRes = await apiFetch('/api/payments/safepay/webhook', {
    method: 'POST',
    headers: { 'X-SFPY-SIGNATURE': cancelSig },
    body: cancelBody,
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.status, 'cancelled');

  // Recreate checkout session cleanly
  const session2 = await apiFetch('/api/payments/safepay/create-session', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({ currency: 'USD' }),
  });
  assert.equal(session2.status, 201);
  const originalLinkedIds: number[] = session2.data.linkedFeeIds;

  // CRITICAL REGRESSION: Add a brand-new unpaid fee AFTER checkout was created!
  const postCheckoutSessionId = Number(
    db
      .prepare(
        `INSERT INTO class_sessions (
          student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
          scheduled_timezone, duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source, status
        ) VALUES (1, 1, 4, ?, ?, 'UTC', 60, 60, 5, 'USD', 'individual', 'Completed')`
      )
      .run(
        new Date(Date.now() - 4 * 3600_000).toISOString(),
        new Date(Date.now() - 3 * 3600_000).toISOString()
      ).lastInsertRowid
  );
  const postCheckoutFeeId = Number(
    db
      .prepare(
        `INSERT INTO student_fee_entries (student_id, teacher_id, class_session_id, amount, currency, status)
         VALUES (1, 1, ?, 5.0, 'USD', 'unpaid')`
      )
      .run(postCheckoutSessionId).lastInsertRowid
  );

  // Confirm Safepay webhook PAID
  const paidBody = JSON.stringify({
    id: `evt_paid_${session2.data.tracker}`,
    type: 'PAYMENT.SUCCEEDED',
    data: { tracker: session2.data.tracker, state: 'PAID', reference: 'sfpy_ref_test_1' },
  });
  const paidSig = crypto.createHmac('sha256', webhookSecret).update(paidBody).digest('hex');
  const paidRes = await apiFetch('/api/payments/safepay/webhook', {
    method: 'POST',
    headers: { 'X-SFPY-SIGNATURE': paidSig },
    body: paidBody,
  });
  assert.equal(paidRes.status, 200);
  assert.equal(paidRes.data.duplicate, false);

  // Duplicate webhook replay must return duplicate: true
  const dupRes = await apiFetch('/api/payments/safepay/webhook', {
    method: 'POST',
    headers: { 'X-SFPY-SIGNATURE': paidSig },
    body: paidBody,
  });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.data.duplicate, true);

  // Verify ONLY original linked fee IDs are 'paid', and postCheckoutFeeId remains 'unpaid'!
  for (const fid of originalLinkedIds) {
    const f = db
      .prepare('SELECT status, payment_id FROM student_fee_entries WHERE id = ?')
      .get(fid) as { status: string; payment_id: number | null };
    assert.equal(f.status, 'paid');
    assert.equal(f.payment_id, session2.data.paymentId);
  }
  const newFeeAfter = db
    .prepare('SELECT status, payment_id FROM student_fee_entries WHERE id = ?')
    .get(postCheckoutFeeId) as { status: string; payment_id: number | null };
  assert.equal(newFeeAfter.status, 'unpaid');
  assert.equal(newFeeAfter.payment_id, null);
});

test('6. Teacher withdrawal over-settlement regression & rejection release', async () => {
  const tariqCookie = await loginAs('tariq@ishaatalquran.academy', 'Teacher123!');
  const adminCookie = await loginAs('admin@ishaatalquran.academy', 'Admin123!');

  // Ensure Tariq is past the 7-day cycle
  db.prepare("UPDATE teachers SET last_withdrawal_paid_at = datetime('now', '-10 days') WHERE id = 1").run();

  const wr1 = await apiFetch('/api/teacher/withdrawals', {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({
      currency: 'USD',
      payoutMethod: 'Bank Transfer / IBAN',
      payoutDetails: 'PK12HABB0001234567890',
    }),
  });
  assert.equal(wr1.status, 201);
  const reservedIds: number[] = wr1.data.reservedEarningIds;
  assert.ok(reservedIds.length >= 1);

  // CRITICAL REGRESSION: Add a brand-new 'available' earning AFTER the withdrawal request was created!
  const extraClassId = Number(
    db
      .prepare(
        `INSERT INTO class_sessions (
          student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
          scheduled_timezone, duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source, status
        ) VALUES (2, 1, 2, ?, ?, 'UTC', 60, 60, 8, 'USD', 'individual', 'Completed')`
      )
      .run(
        new Date(Date.now() - 2 * 3600_000).toISOString(),
        new Date(Date.now() - 1 * 3600_000).toISOString()
      ).lastInsertRowid
  );
  const newEarningId = Number(
    db
      .prepare(
        `INSERT INTO teacher_earnings (teacher_id, student_id, class_session_id, amount, currency, status)
         VALUES (1, 2, ?, 8.0, 'USD', 'available')`
      )
      .run(extraClassId).lastInsertRowid
  );

  // Admin marks wr1 Paid -> ONLY reservedIds become 'withdrawn'; newEarningId MUST stay 'available'!
  const payWr = await apiFetch(`/api/admin/withdrawals/${wr1.data.withdrawalRequestId}/action`, {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      action: 'Paid',
      externalReference: 'BANK-WIRE-889911',
      adminNote: 'Settled exact reserved balance',
    }),
  });
  assert.equal(payWr.status, 200);

  for (const eid of reservedIds) {
    const row = db
      .prepare('SELECT status, withdrawal_request_id FROM teacher_earnings WHERE id = ?')
      .get(eid) as { status: string; withdrawal_request_id: number | null };
    assert.equal(row.status, 'withdrawn');
    assert.equal(row.withdrawal_request_id, wr1.data.withdrawalRequestId);
  }
  const untouched = db
    .prepare('SELECT status, withdrawal_request_id FROM teacher_earnings WHERE id = ?')
    .get(newEarningId) as { status: string; withdrawal_request_id: number | null };
  assert.equal(untouched.status, 'available');
  assert.equal(untouched.withdrawal_request_id, null);

  // Now simulate next cycle and test Rejection releasing reserved earning back to 'available'
  db.prepare("UPDATE teachers SET last_withdrawal_paid_at = datetime('now', '-8 days') WHERE id = 1").run();
  const wr2 = await apiFetch('/api/teacher/withdrawals', {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({
      currency: 'USD',
      payoutMethod: 'Wise',
      payoutDetails: 'tariq@wise.example',
    }),
  });
  assert.equal(wr2.status, 201);

  const rejWr = await apiFetch(`/api/admin/withdrawals/${wr2.data.withdrawalRequestId}/action`, {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      action: 'Rejected',
      adminNote: 'Invalid Wise IBAN formatting',
    }),
  });
  assert.equal(rejWr.status, 200);

  const released = db
    .prepare('SELECT status, withdrawal_request_id FROM teacher_earnings WHERE id = ?')
    .get(newEarningId) as { status: string; withdrawal_request_id: number | null };
  assert.equal(released.status, 'available');
  assert.equal(released.withdrawal_request_id, null);
});

test('7. Post-payment financial adjustments: waiver, payment credit, refund tracking, earning reversal', async () => {
  const adminCookie = await loginAs('admin@ishaatalquran.academy', 'Admin123!');

  // Pick an unpaid fee (created in test 5) and waive it
  const unpaidFee = db
    .prepare("SELECT id, amount FROM student_fee_entries WHERE status = 'unpaid' AND pending_payment_id IS NULL LIMIT 1")
    .get() as { id: number; amount: number };
  assert.ok(unpaidFee);

  const waiveRes = await apiFetch('/api/admin/financial-adjustments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      adjustmentType: 'fee_waiver',
      feeEntryId: unpaidFee.id,
      reason: 'Scholarship fee waiver test',
      idempotencyKey: 'test-waive-1',
    }),
  });
  assert.equal(waiveRes.status, 201);

  const waivedFee = db
    .prepare('SELECT status FROM student_fee_entries WHERE id = ?')
    .get(unpaidFee.id) as { status: string };
  assert.equal(waivedFee.status, 'waived');

  // Duplicate idempotencyKey blocked 409
  const dupWaive = await apiFetch('/api/admin/financial-adjustments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      adjustmentType: 'fee_waiver',
      feeEntryId: unpaidFee.id,
      reason: 'Scholarship fee waiver test',
      idempotencyKey: 'test-waive-1',
    }),
  });
  assert.equal(dupWaive.status, 409);

  // Payment credit
  const creditRes = await apiFetch('/api/admin/financial-adjustments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      adjustmentType: 'payment_credit',
      studentId: 1,
      amount: 5,
      currency: 'USD',
      reason: 'Goodwill student balance credit',
    }),
  });
  assert.equal(creditRes.status, 201);

  // Paid payment refund request & over-refund guard
  const paidPayment = db
    .prepare("SELECT id, amount FROM student_payments WHERE status = 'paid' LIMIT 1")
    .get() as { id: number; amount: number };
  assert.ok(paidPayment);

  const refundReq = await apiFetch('/api/admin/financial-adjustments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      adjustmentType: 'refund_request',
      paymentId: paidPayment.id,
      amount: paidPayment.amount,
      reason: 'Full paid invoice refund request',
    }),
  });
  assert.equal(refundReq.status, 201);

  // Second refund exceeding paid amount -> 409
  const overRefund = await apiFetch('/api/admin/financial-adjustments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      adjustmentType: 'refund_request',
      paymentId: paidPayment.id,
      amount: 1,
      reason: 'Over-refund attempt',
    }),
  });
  assert.equal(overRefund.status, 409);

  // Complete manual refund
  const completeRefund = await apiFetch(
    `/api/admin/financial-adjustments/${refundReq.data.adjustmentId}/refund-status`,
    {
      method: 'PATCH',
      cookie: adminCookie,
      body: JSON.stringify({
        externalStatus: 'completed',
        externalReference: 'SFPY-REFUND-001',
      }),
    }
  );
  assert.equal(completeRefund.status, 200);

  // Withdrawn earning reversal requires overrideWithdrawn + >=10 char reason
  const withdrawnEarn = db
    .prepare("SELECT id FROM teacher_earnings WHERE status = 'withdrawn' LIMIT 1")
    .get() as { id: number };
  assert.ok(withdrawnEarn);

  const blockedRev = await apiFetch('/api/admin/financial-adjustments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      adjustmentType: 'earning_reversal',
      earningId: withdrawnEarn.id,
      reason: 'Short',
    }),
  });
  assert.equal(blockedRev.status, 409);

  const okRev = await apiFetch('/api/admin/financial-adjustments', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({
      adjustmentType: 'earning_reversal',
      earningId: withdrawnEarn.id,
      reason: 'Verified manual reversal with audit justification',
      overrideWithdrawn: true,
    }),
  });
  assert.equal(okRev.status, 201);
});

test('8. Authorization, IDOR, activeMode separation & WebSocket /ws/classroom security', async () => {
  const adminCookie = await loginAs('admin@ishaatalquran.academy', 'Admin123!');
  const tariqCookie = await loginAs('tariq@ishaatalquran.academy', 'Teacher123!');
  const zainabCookie = await loginAs('student@ishaatalquran.academy', 'Student123!');
  const hamzaCookie = await loginAs('hamza@ishaatalquran.academy', 'Student123!');

  // Dual-mode Admin+Teacher: in 'admin' mode -> /api/teacher/dashboard 403
  const adminCallsTeacher = await apiFetch('/api/teacher/dashboard', { cookie: adminCookie });
  assert.equal(adminCallsTeacher.status, 403);

  // Switch to 'teacher' mode -> /api/admin/dashboard 403, /api/teacher/dashboard 200
  const switchRes = await apiFetch('/api/auth/switch-mode', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({ mode: 'teacher' }),
  });
  assert.equal(switchRes.status, 200);
  const adminAsTeacherCookie = switchRes.setCookie!;
  assert.ok(adminAsTeacherCookie);

  const teacherModeCallsAdmin = await apiFetch('/api/admin/dashboard', {
    cookie: adminAsTeacherCookie,
  });
  assert.equal(teacherModeCallsAdmin.status, 403);

  const teacherModeCallsTeacher = await apiFetch('/api/teacher/dashboard', {
    cookie: adminAsTeacherCookie,
  });
  assert.equal(teacherModeCallsTeacher.status, 200);

  // Unassigned student IDOR checks: Hamza (student 2) cannot access Zainab (student 1)'s classroom, annotations, or Amina's lessons
  const zainabSession = db
    .prepare('SELECT id FROM class_sessions WHERE student_id = 1 AND teacher_id = 1 LIMIT 1')
    .get() as { id: number };
  const hamzaInZainabRoom = await apiFetch(`/api/classroom/${zainabSession.id}/messages`, {
    method: 'POST',
    cookie: hamzaCookie,
    body: JSON.stringify({ message: 'Sneaking into Zainab class' }),
  });
  assert.equal(hamzaInZainabRoom.status, 403);

  const hamzaReadsZainabNotes = await apiFetch('/api/books/1/annotations?studentId=1&pageNumber=1', {
    cookie: hamzaCookie,
  });
  assert.equal(hamzaReadsZainabNotes.status, 403);

  // Tariq (teacher 1) cannot create lesson for student not enrolled with him (let's create an isolated student 999 or temporary student)
  const extraUserId = Number(
    db
      .prepare(
        `INSERT INTO users (email, password_hash, role, full_name, country, timezone, account_status)
         VALUES ('unassigned@example.com', 'hash', 'student', 'Unassigned Student', 'UK', 'UTC', 'active')`
      )
      .run().lastInsertRowid
  );
  const unassignedStudentId = Number(
    db.prepare('INSERT INTO students (user_id) VALUES (?)').run(extraUserId).lastInsertRowid
  );
  const tariqCrossLesson = await apiFetch('/api/teacher/lessons', {
    method: 'POST',
    cookie: tariqCookie,
    body: JSON.stringify({
      studentId: unassignedStudentId,
      subjectId: 2,
      lessonTitle: 'Unauthorized lesson',
    }),
  });
  assert.equal(tariqCrossLesson.status, 403);

  // Unpublished book rejected for student/anonymous
  const draftBookId = Number(
    db
      .prepare(
        `INSERT INTO books (subject_id, title, description, file_name, page_count, sort_order, is_published, uploaded_by_user_id)
         VALUES (1, 'Draft Book', 'Unpublished', 'noorani-qaida-foundations.pdf', 1, 99, 0, 1)`
      )
      .run().lastInsertRowid
  );
  const studentDraftBook = await apiFetch(`/api/books/${draftBookId}/file`, {
    cookie: zainabCookie,
  });
  assert.equal(studentDraftBook.status, 403);

  // WebSocket /ws/classroom security:
  // A) No cookie -> closes with 4001
  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws/classroom`);
    ws.on('close', (code) => {
      try {
        assert.equal(code, 4001);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
    ws.on('error', () => {
      // handled on close
    });
  });

  // B) Hamza tries joining Zainab's room -> closes with 4003
  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws/classroom`, {
      headers: { cookie: hamzaCookie },
    });
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'join', roomId: `class-${zainabSession.id}` }));
    });
    ws.on('close', (code) => {
      try {
        assert.equal(code, 4003);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  });

  // C) Zainab joins her own room -> peers payload uses server-verified userId/name/role (ignores spoofed fields)
  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws/classroom`, {
      headers: { cookie: zainabCookie },
    });
    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          roomId: `class-${zainabSession.id}`,
          userId: 9999,
          role: 'admin',
          name: 'Spoofed Admin',
        })
      );
    });
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'peers') {
        try {
          assert.equal(msg.peers.length, 1);
          assert.equal(msg.peers[0].role, 'student');
          assert.equal(msg.peers[0].name, 'Zainab Fatima');
          ws.close();
          resolve();
        } catch (err) {
          ws.close();
          reject(err);
        }
      }
    });
    ws.on('error', reject);
  });
});

test('10. Quran Reader 114 Surahs, 610-Page IndoPak Mushaf, Books & User Isolation', async () => {
  const zainabCookie = await loginAs('student@ishaatalquran.academy', 'Student123!');
  const hamzaCookie = await loginAs('hamza@ishaatalquran.academy', 'Student123!');

  // 1. All 114 Surahs + Published Books
  const surahsRes = await apiFetch('/api/quran/surahs');
  assert.equal(surahsRes.status, 200);
  assert.equal(surahsRes.data.surahs.length, 114);

  const booksRes = await apiFetch('/api/quran/books');
  assert.equal(booksRes.status, 200);
  assert.ok(booksRes.data.books.length >= 1);

  // 2. 610-page 15-line IndoPak Mushaf boundaries & structure
  const p1 = await apiFetch('/api/quran/mushaf/page/1');
  assert.equal(p1.status, 200);
  assert.equal(p1.data.totalPages, 610);
  assert.ok(p1.data.lines.length >= 8);
  assert.equal(p1.data.fromVerse, '1:1');

  const p3 = await apiFetch('/api/quran/mushaf/page/3');
  assert.equal(p3.status, 200);
  assert.equal(p3.data.lines.length, 15);

  const p610 = await apiFetch('/api/quran/mushaf/page/610');
  assert.equal(p610.status, 200);
  assert.ok(p610.data.lines.length >= 10);
  assert.equal(p610.data.toVerse, '114:6');

  // 3. Unauthenticated cannot write user data
  const unauthPref = await apiFetch('/api/quran/preferences', {
    method: 'PATCH',
    body: JSON.stringify({ arabicFontSize: 40 }),
  });
  assert.equal(unauthPref.status, 401);

  // 4. Zainab creates collection, bookmarks 114:1, bookmarks Mushaf p.610, adds note, updates history & prefs
  const colRes = await apiFetch('/api/quran/collections', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({ name: 'Evening Memorization' }),
  });
  assert.equal(colRes.status, 200);

  const bmRes = await apiFetch('/api/quran/bookmarks', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      surahNumber: 114,
      ayahNumber: 1,
      surahName: 'An-Naas',
      collectionName: 'Evening Memorization',
    }),
  });
  assert.equal(bmRes.status, 200);

  const mbRes = await apiFetch('/api/quran/mushaf-bookmarks', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({ pageNumber: 610, label: 'Juz 30 End' }),
  });
  assert.equal(mbRes.status, 200);

  const noteRes = await apiFetch('/api/quran/notes', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({
      surahNumber: 114,
      ayahNumber: 1,
      noteText: 'Practise clear Qalqalah & Madd',
    }),
  });
  assert.equal(noteRes.status, 200);

  await apiFetch('/api/quran/history', {
    method: 'POST',
    cookie: zainabCookie,
    body: JSON.stringify({ surahNumber: 114, ayahNumber: 2, lastMushafPage: 610 }),
  });

  const prefRes = await apiFetch('/api/quran/preferences', {
    method: 'PATCH',
    cookie: zainabCookie,
    body: JSON.stringify({
      arabicFontSize: 44,
      screenZoom: 1.4,
      mushafReciteHintDismissed: true,
    }),
  });
  assert.equal(prefRes.status, 200);
  assert.equal(prefRes.data.preferences.arabicFontSize, 44);
  assert.equal(prefRes.data.preferences.screenZoom, 1.4);
  assert.equal(prefRes.data.preferences.mushafReciteHintDismissed, true);

  // 5. Verify Zainab's persisted user data
  const zainabData = await apiFetch('/api/quran/user-data', { cookie: zainabCookie });
  assert.equal(zainabData.status, 200);
  assert.ok(zainabData.data.collections.some((c: any) => c.name === 'Evening Memorization'));
  assert.ok(
    zainabData.data.bookmarks.some(
      (b: any) =>
        b.surah_number === 114 &&
        b.ayah_number === 1 &&
        b.collection_name === 'Evening Memorization'
    )
  );
  assert.ok(zainabData.data.mushafBookmarks.some((m: any) => m.page_number === 610));
  assert.ok(zainabData.data.notes.some((n: any) => n.note_text.includes('Qalqalah')));
  assert.ok(zainabData.data.recentReads.some((r: any) => r.surah_number === 114));
  assert.equal(zainabData.data.history.last_mushaf_page, 610);
  assert.equal(zainabData.data.preferences.arabicFontSize, 44);
  assert.equal(zainabData.data.preferences.mushafReciteHintDismissed, true);

  // 6. Verify strict per-user isolation: Hamza sees NONE of Zainab's collections/bookmarks/notes/history/prefs
  const hamzaData = await apiFetch('/api/quran/user-data', { cookie: hamzaCookie });
  assert.equal(hamzaData.status, 200);
  assert.equal(
    hamzaData.data.collections.some((c: any) => c.name === 'Evening Memorization'),
    false
  );
  assert.equal(
    hamzaData.data.bookmarks.some((b: any) => b.surah_number === 114 && b.ayah_number === 1),
    false
  );
  assert.equal(hamzaData.data.mushafBookmarks.length, 0);
  assert.equal(hamzaData.data.notes.length, 0);
  assert.equal(hamzaData.data.preferences.arabicFontSize, 32);
  assert.equal(hamzaData.data.preferences.mushafReciteHintDismissed, false);
});

test('11. HTTPS cross-site iframe cookies, Bearer fallback, CSRF check & Admin role assignment', async () => {
  // 1. Over X-Forwarded-Proto: https (AI Studio proxy), cookie uses HttpOnly; Secure; Partitioned; SameSite=None
  const httpsLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'x-forwarded-proto': 'https' },
    body: JSON.stringify({
      email: 'student@ishaatalquran.academy',
      password: 'Student123!',
    }),
  });
  assert.equal(httpsLogin.status, 200);
  assert.ok(httpsLogin.data.sessionToken, 'Login must return in-memory sessionToken');
  const rawCookie = httpsLogin.headers.get('set-cookie') || '';
  assert.match(rawCookie, /HttpOnly/i);
  assert.match(rawCookie, /Secure/i);
  assert.match(rawCookie, /Partitioned/i);
  assert.match(rawCookie, /SameSite=None/i);

  // 2. Bearer token authentication works even when cookies are blocked/omitted
  const studentBearer = `Bearer ${httpsLogin.data.sessionToken}`;
  const meWithBearer = await apiFetch('/api/auth/me', {
    headers: { Authorization: studentBearer },
  });
  assert.equal(meWithBearer.status, 200);
  assert.equal(meWithBearer.data.user.role, 'student');

  const dashWithBearer = await apiFetch('/api/student/dashboard', {
    headers: { Authorization: studentBearer },
  });
  assert.equal(dashWithBearer.status, 200);
  assert.ok(dashWithBearer.data.ledgers);

  // 3. Cross-origin cookie-only POST without X-Requested-With is blocked by CSRF protection
  const csrfBlocked = await apiFetch('/api/auth/profile', {
    method: 'PATCH',
    cookie: httpsLogin.setCookie,
    headers: { Origin: 'https://evil.example.com' },
    body: JSON.stringify({ fullName: 'CSRF Hijack' }),
  });
  assert.equal(csrfBlocked.status, 403);

  // 4. Public registration MUST reject admin role
  const pubAdminReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'admin',
      fullName: 'Fake Admin',
      email: 'fakeadmin@example.com',
      password: 'Password123!',
    }),
  });
  assert.equal(pubAdminReg.status, 403);

  // 5. Register a standard user via public student signup, verify non-admin cannot promote
  const regRes = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'student',
      fullName: 'Candidate User',
      email: 'candidate.admin@example.com',
      password: 'Password123!',
    }),
  });
  assert.equal(regRes.status, 201);
  const candidateId = regRes.data.user.id;
  const candidateToken = `Bearer ${regRes.data.sessionToken}`;

  const selfEscalate = await apiFetch(`/api/admin/users/${candidateId}/role`, {
    method: 'PATCH',
    headers: { Authorization: candidateToken },
    body: JSON.stringify({ role: 'admin', canTeachAsAdmin: true }),
  });
  assert.equal(selfEscalate.status, 403);

  // 6. Authenticated Admin logs in and assigns Admin + Teacher permission
  const adminLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'admin@ishaatalquran.academy',
      password: 'Admin123!',
    }),
  });
  assert.equal(adminLogin.status, 200);
  const adminBearer = `Bearer ${adminLogin.data.sessionToken}`;

  // Admin cannot demote self
  const selfDemote = await apiFetch(`/api/admin/users/${adminLogin.data.user.id}/role`, {
    method: 'PATCH',
    headers: { Authorization: adminBearer },
    body: JSON.stringify({ role: 'student', canTeachAsAdmin: false }),
  });
  assert.equal(selfDemote.status, 400);

  const promoteRes = await apiFetch(`/api/admin/users/${candidateId}/role`, {
    method: 'PATCH',
    headers: { Authorization: adminBearer },
    body: JSON.stringify({ role: 'admin', canTeachAsAdmin: true, activateAccount: true }),
  });
  assert.equal(promoteRes.status, 200);
  assert.equal(promoteRes.data.user.role, 'admin');
  assert.equal(promoteRes.data.user.canTeachAsAdmin, true);
  assert.ok(promoteRes.data.user.teacherId, 'Teacher profile auto-created for Admin+Teacher');

  // 7. Promoted user logs in -> opens Admin Dashboard, switches to Teacher Mode -> opens Teacher Dashboard
  const candLogin2 = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'candidate.admin@example.com',
      password: 'Password123!',
    }),
  });
  assert.equal(candLogin2.status, 200);
  assert.equal(candLogin2.data.user.activeMode, 'admin');
  const candBearer2 = `Bearer ${candLogin2.data.sessionToken}`;

  const candAdminDash = await apiFetch('/api/admin/dashboard', {
    headers: { Authorization: candBearer2 },
  });
  assert.equal(candAdminDash.status, 200);

  const candSwitch = await apiFetch('/api/auth/switch-mode', {
    method: 'POST',
    headers: { Authorization: candBearer2 },
    body: JSON.stringify({ mode: 'teacher' }),
  });
  assert.equal(candSwitch.status, 200);
  assert.equal(candSwitch.data.user.activeMode, 'teacher');
  const candTeacherBearer = `Bearer ${candSwitch.data.sessionToken}`;

  const candTeacherDash = await apiFetch('/api/teacher/dashboard', {
    headers: { Authorization: candTeacherBearer },
  });
  assert.equal(candTeacherDash.status, 200);
});

test('12. Multi-step student signup wizard, account settings, and verified primary email change', async () => {
  // 1. Validation rejections: mismatched passwords & invalid WhatsApp
  const mismatchRes = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'student',
      firstName: 'Omar',
      lastName: 'Farooq',
      email: 'omar.wizard@example.com',
      password: 'Password123!',
      confirmPassword: 'PasswordMismatch!',
      country: 'Pakistan',
      countryCode: 'PK',
      whatsappCallingCode: '+92',
      whatsappNumber: '300 1234567',
    }),
  });
  assert.equal(mismatchRes.status, 400);

  const badWaRes = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'student',
      firstName: 'Omar',
      lastName: 'Farooq',
      email: 'omar.wizard@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      country: 'Pakistan',
      countryCode: 'PK',
      whatsappCallingCode: '+92',
      whatsappNumber: '123',
    }),
  });
  assert.equal(badWaRes.status, 400);

  // 2. Successful full 4-step wizard payload with preferred schedule & online payment preference
  const regOk = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'student',
      firstName: 'Omar',
      lastName: 'Farooq',
      email: 'omar.wizard@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      country: 'Saudi Arabia',
      countryCode: 'SA',
      timezone: 'Asia/Riyadh',
      preferredCurrency: 'SAR',
      preferredLanguage: 'Arabic',
      whatsappCallingCode: '+966',
      whatsappNumber: '50 123 4567',
      preferredSchedule: {
        skipped: false,
        timezone: 'Asia/Riyadh',
        durationMinutes: 45,
        slots: [
          { day: 'Monday', time: '19:30' },
          { day: 'Thursday', time: '19:30' },
        ],
        notes: 'Prefer evening Tajweed classes',
      },
      paymentPreference: 'online_safepay',
    }),
  });
  assert.equal(regOk.status, 201);
  assert.equal(regOk.data.user.firstName, 'Omar');
  assert.equal(regOk.data.user.lastName, 'Farooq');
  assert.equal(regOk.data.user.countryCode, 'SA');
  assert.equal(regOk.data.user.preferredCurrency, 'SAR');
  assert.equal(regOk.data.user.paymentPreference, 'online_safepay');
  assert.equal(regOk.data.user.preferredSchedule.slots.length, 2);

  // Verify preferred schedule does NOT create any billed/scheduled class_sessions
  const createdSessions = db
    .prepare('SELECT COUNT(*) as c FROM class_sessions WHERE student_id = ?')
    .get(regOk.data.user.studentId) as { c: number };
  assert.equal(createdSessions.c, 0);

  // 3. Duplicate email rejected cleanly with 409
  const dupReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'student',
      firstName: 'Another',
      lastName: 'Student',
      email: 'omar.wizard@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      country: 'Pakistan',
      countryCode: 'PK',
      whatsappCallingCode: '+92',
      whatsappNumber: '300 9876543',
    }),
  });
  assert.equal(dupReg.status, 409);

  // 4. Skipped schedule + WhatsApp/manual payment signup
  const skipReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'student',
      firstName: 'Maryam',
      lastName: 'Noor',
      email: 'maryam.skip@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      country: 'United Kingdom',
      countryCode: 'GB',
      timezone: 'Europe/London',
      preferredCurrency: 'GBP',
      whatsappCallingCode: '+44',
      whatsappNumber: '7700 900456',
      preferredSchedule: {
        skipped: true,
        timezone: 'Europe/London',
        durationMinutes: 60,
        slots: [],
        notes: '',
      },
      paymentPreference: 'whatsapp_manual',
    }),
  });
  assert.equal(skipReg.status, 201);
  assert.equal(skipReg.data.user.preferredSchedule.skipped, true);
  assert.equal(skipReg.data.user.paymentPreference, 'whatsapp_manual');

  // 5. Account Settings updates (PATCH /api/auth/profile) + direct email tamper blocked
  const omarBearer = `Bearer ${regOk.data.sessionToken}`;
  const blockEmailPatch = await apiFetch('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: omarBearer },
    body: JSON.stringify({ email: 'bypass@example.com' }),
  });
  assert.equal(blockEmailPatch.status, 400);

  const patchOk = await apiFetch('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: omarBearer },
    body: JSON.stringify({
      firstName: 'Omar',
      lastName: 'Al-Farooq',
      country: 'UAE',
      countryCode: 'AE',
      timezone: 'Asia/Dubai',
      preferredCurrency: 'AED',
      whatsappCallingCode: '+971',
      whatsappNumber: '50 765 4321',
      emailNotificationsEnabled: false,
      paymentPreference: 'whatsapp_manual',
    }),
  });
  assert.equal(patchOk.status, 200);
  assert.equal(patchOk.data.user.preferredCurrency, 'AED');
  assert.equal(patchOk.data.user.paymentPreference, 'whatsapp_manual');
  assert.equal(patchOk.data.user.emailNotificationsEnabled, false);

  // Dashboard endpoint also reflects updated preferences
  const omarDash = await apiFetch('/api/student/dashboard', {
    headers: { Authorization: omarBearer },
  });
  assert.equal(omarDash.status, 200);
  assert.equal(omarDash.data.paymentPreference, 'whatsapp_manual');

  // 6. Verified Primary Email Change flow
  const badPwReq = await apiFetch('/api/auth/request-email-change', {
    method: 'POST',
    headers: { Authorization: omarBearer },
    body: JSON.stringify({
      newEmail: 'omar.new@example.com',
      currentPassword: 'WrongPassword!',
    }),
  });
  assert.equal(badPwReq.status, 401);

  const dupEmailReq = await apiFetch('/api/auth/request-email-change', {
    method: 'POST',
    headers: { Authorization: omarBearer },
    body: JSON.stringify({
      newEmail: 'maryam.skip@example.com',
      currentPassword: 'Password123!',
    }),
  });
  assert.equal(dupEmailReq.status, 409);

  const validEmailReq = await apiFetch('/api/auth/request-email-change', {
    method: 'POST',
    headers: { Authorization: omarBearer },
    body: JSON.stringify({
      newEmail: 'omar.new@example.com',
      currentPassword: 'Password123!',
    }),
  });
  assert.equal(validEmailReq.status, 200);
  assert.ok(validEmailReq.data.verificationCodePreview);

  const badCodeConfirm = await apiFetch('/api/auth/confirm-email-change', {
    method: 'POST',
    headers: { Authorization: omarBearer },
    body: JSON.stringify({ verificationCode: '000000' }),
  });
  assert.equal(badCodeConfirm.status, 400);

  const confirmEmailRes = await apiFetch('/api/auth/confirm-email-change', {
    method: 'POST',
    headers: { Authorization: omarBearer },
    body: JSON.stringify({ verificationCode: validEmailReq.data.verificationCodePreview }),
  });
  assert.equal(confirmEmailRes.status, 200);
  assert.equal(confirmEmailRes.data.user.email, 'omar.new@example.com');
  assert.equal(confirmEmailRes.data.user.emailVerified, true);

  // Old email cannot log in; new email succeeds
  const oldLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'omar.wizard@example.com', password: 'Password123!' }),
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'omar.new@example.com', password: 'Password123!' }),
  });
  assert.equal(newLogin.status, 200);
  assert.equal(newLogin.data.user.id, regOk.data.user.id);
});

test('13. 4-Step Teacher Signup Wizard, Pending Restrictions, Account Settings & Admin Approval', async () => {
  // 1. Validation & security guards on public teacher signup
  const adminRoleAttempt = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'admin',
      firstName: 'Fake',
      lastName: 'Admin',
      email: 'fake.admin.teacher@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      country: 'Pakistan',
      whatsappCallingCode: '+92',
      whatsappNumber: '3001234567',
    }),
  });
  assert.equal(adminRoleAttempt.status, 403);

  const mismatchRes = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'teacher',
      firstName: 'Zaid',
      lastName: 'Qari',
      email: 'zaid.qari@example.com',
      password: 'Password123!',
      confirmPassword: 'MismatchPassword!',
      country: 'Pakistan',
      whatsappCallingCode: '+92',
      whatsappNumber: '300 1122334',
      teachingSpecializations: ['Quran with Tajweed', 'Urdu Language'],
      qualificationsList: [
        {
          id: 'q1',
          qualificationName: 'Shahadat-ul-Alamiyyah & Ijazah in Hafs',
          institution: 'Jamia Darul Uloom',
          yearCompleted: '2020',
          gradeOrMarks: 'Distinction',
        },
      ],
      languages: ['English', 'Urdu', 'Arabic'],
      defaultHourlyRate: 9,
      currency: 'USD',
      availabilitySlots: [{ dayOfWeek: 'Monday', startTime: '17:00', endTime: '20:00', timezone: 'Asia/Karachi' }],
      availableDurations: [30, 45, 60],
      bio: 'Experienced Tajweed and Urdu instructor with structured daily lesson plans.',
    }),
  });
  assert.equal(mismatchRes.status, 400);

  // 2. Successful 4-step Teacher signup payload including Quran & Urdu tracks
  const regTeacher = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'teacher',
      firstName: 'Zaid',
      lastName: 'Qari',
      email: 'zaid.qari@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      country: 'Pakistan',
      countryCode: 'PK',
      timezone: 'Asia/Karachi',
      preferredLanguage: 'Urdu',
      whatsappCallingCode: '+92',
      whatsappNumber: '300 5544332',
      teachingSpecializations: ['Quran with Tajweed', 'Hifz-ul-Quran', 'Urdu Language'],
      qualificationsList: [
        {
          id: 'q1',
          qualificationName: 'Ijazah in Qiraat & Tajweed',
          institution: 'Jamia Ashrafia Lahore',
          yearCompleted: '2019',
          gradeOrMarks: 'Mumtaz',
        },
        {
          id: 'q2',
          qualificationName: 'MA Urdu & Islamic Studies',
          institution: 'Punjab University',
          yearCompleted: '2021',
          gradeOrMarks: '3.8 CGPA',
        },
      ],
      experienceYears: 6,
      onlineExperienceYears: 4,
      experienceDescription: 'Taught children and adults across UK, US, and Gulf timezones.',
      languages: ['English', 'Urdu', 'Arabic'],
      defaultHourlyRate: 9.5,
      currency: 'USD',
      availabilitySlots: [
        { dayOfWeek: 'Monday', startTime: '17:00', endTime: '21:00', timezone: 'Asia/Karachi' },
        { dayOfWeek: 'Wednesday', startTime: '17:00', endTime: '21:00', timezone: 'Asia/Karachi' },
      ],
      availableDurations: [30, 45, 60],
      bio: 'Patient Tajweed, Hifz, and Urdu teacher dedicated to clear pronunciation and steady revision.',
    }),
  });
  assert.equal(regTeacher.status, 201);
  assert.equal(regTeacher.data.user.role, 'teacher');
  assert.equal(regTeacher.data.user.accountStatus, 'pending');
  assert.equal(regTeacher.data.user.firstName, 'Zaid');
  assert.equal(regTeacher.data.user.lastName, 'Qari');
  const teacherBearer = `Bearer ${regTeacher.data.sessionToken}`;
  const teacherUserId = regTeacher.data.user.id;
  const teacherId = regTeacher.data.user.teacherId;
  assert.ok(teacherId > 0);

  // Duplicate email rejected cleanly with 409
  const dupTeacher = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      role: 'teacher',
      firstName: 'Another',
      lastName: 'Teacher',
      email: 'zaid.qari@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      country: 'Pakistan',
      whatsappCallingCode: '+92',
      whatsappNumber: '300 9988776',
    }),
  });
  assert.equal(dupTeacher.status, 409);

  // 3. Pending teacher is NOT publicly listed in overview until Admin activation
  const pubBefore = await apiFetch('/api/public/overview');
  assert.equal(pubBefore.status, 200);
  const listedBefore = pubBefore.data.teachers.some((t: any) => t.id === teacherId);
  assert.equal(listedBefore, false);

  // 4. Pending teacher can view dashboard & update Account Settings, while gated endpoints remain 403
  const pendingDash = await apiFetch('/api/teacher/dashboard', {
    headers: { Authorization: teacherBearer },
  });
  assert.equal(pendingDash.status, 200);
  assert.equal(pendingDash.data.accountStatus, 'pending');
  assert.equal(pendingDash.data.profile.profileReviewStatus, 'pending_review');
  assert.equal(pendingDash.data.profile.qualificationsList.length, 2);
  assert.ok(pendingDash.data.profile.teachingSpecializations.includes('Urdu Language'));
  assert.equal(pendingDash.data.profile.availability.length, 2);

  // Gated actions blocked while pending
  const blockedRateOverride = await apiFetch('/api/teacher/students/1/rate', {
    method: 'PUT',
    headers: { Authorization: teacherBearer },
    body: JSON.stringify({ hourlyRate: 12, currency: 'USD', reason: 'Pending check' }),
  });
  assert.equal(blockedRateOverride.status, 403);

  const blockedWithdrawal = await apiFetch('/api/teacher/withdrawals', {
    method: 'POST',
    headers: { Authorization: teacherBearer },
    body: JSON.stringify({ currency: 'USD', payoutMethod: 'IBAN', payoutDetails: 'PK00TEST' }),
  });
  assert.equal(blockedWithdrawal.status, 403);

  // Pending teacher updates personal & teaching profile
  const patchPersonal = await apiFetch('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: teacherBearer },
    body: JSON.stringify({
      firstName: 'Zaid',
      lastName: 'Al-Qari',
      country: 'United Arab Emirates',
      countryCode: 'AE',
      timezone: 'Asia/Dubai',
      whatsappCallingCode: '+971',
      whatsappNumber: '50 321 9876',
      emailNotificationsEnabled: false,
    }),
  });
  assert.equal(patchPersonal.status, 200);
  assert.equal(patchPersonal.data.user.countryCode, 'AE');

  const patchTeaching = await apiFetch('/api/teacher/profile', {
    method: 'PATCH',
    headers: { Authorization: teacherBearer },
    body: JSON.stringify({
      defaultHourlyRate: 11,
      currency: 'USD',
      rateChangeReason: 'Updated rate after adding Urdu Grammar track',
      teachingSpecializations: ['Quran with Tajweed', 'Urdu Grammar and Conversation'],
      languages: ['English', 'Urdu', 'Arabic'],
      experienceYears: 7,
      onlineExperienceYears: 5,
      availability: [
        { dayOfWeek: 'Tuesday', startTime: '18:00', endTime: '21:00', timezone: 'Asia/Dubai' },
      ],
      availableDurations: [45, 60],
      bio: 'Updated bio with Urdu Grammar and Tajweed focus.',
    }),
  });
  assert.equal(patchTeaching.status, 200);

  // Verified Email Change on Teacher Account Settings
  const reqEmail = await apiFetch('/api/auth/request-email-change', {
    method: 'POST',
    headers: { Authorization: teacherBearer },
    body: JSON.stringify({
      newEmail: 'zaid.verified@example.com',
      currentPassword: 'Password123!',
    }),
  });
  assert.equal(reqEmail.status, 200);
  assert.ok(reqEmail.data.verificationCodePreview);

  const confirmEmail = await apiFetch('/api/auth/confirm-email-change', {
    method: 'POST',
    headers: { Authorization: teacherBearer },
    body: JSON.stringify({ verificationCode: reqEmail.data.verificationCodePreview }),
  });
  assert.equal(confirmEmail.status, 200);
  assert.equal(confirmEmail.data.user.email, 'zaid.verified@example.com');

  // 5. Admin inspects pending teacher and approves account -> active + approved + publicly visible
  const adminCookie = await loginAs('admin@ishaatalquran.academy', 'Admin123!');
  const adminDash = await apiFetch('/api/admin/dashboard', { cookie: adminCookie });
  assert.equal(adminDash.status, 200);
  const teacherRow = adminDash.data.users.find((u: any) => u.id === teacherUserId);
  assert.ok(teacherRow);
  assert.equal(teacherRow.account_status, 'pending');
  assert.ok(String(teacherRow.teaching_specializations_json).includes('Urdu Grammar and Conversation'));

  const approveRes = await apiFetch(`/api/admin/users/${teacherUserId}/status`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: JSON.stringify({ accountStatus: 'active' }),
  });
  assert.equal(approveRes.status, 200);

  const dashAfter = await apiFetch('/api/teacher/dashboard', {
    headers: { Authorization: teacherBearer },
  });
  assert.equal(dashAfter.status, 200);
  assert.equal(dashAfter.data.accountStatus, 'active');
  assert.equal(dashAfter.data.profile.profileReviewStatus, 'approved');

  const pubAfter = await apiFetch('/api/public/overview');
  assert.equal(pubAfter.status, 200);
  const listedAfter = pubAfter.data.teachers.some((t: any) => t.id === teacherId);
  assert.equal(listedAfter, true);
});

test('15. Teacher Profile verified statistics, privacy masking, honest empty ratings & official Academy contact settings', async () => {
  const pub = await apiFetch('/api/public/overview');
  assert.equal(pub.status, 200);
  assert.equal(pub.data.settings.academyName, 'Ishaat Al Quran Academy');
  assert.equal(pub.data.settings.whatsappContact, '+92 315 8765022');
  assert.equal(pub.data.settings.supportEmail, 'ishaatalquranacademy@gmail.com');

  const tariqBefore = (pub.data.teachers as any[]).find((t) =>
    t.fullName.includes('Tariq Mahmood')
  );
  assert.ok(tariqBefore);
  const initialCompleted = tariqBefore.completedClassesCount;
  const initialStudents = tariqBefore.totalStudentsCount;
  assert.ok(initialCompleted >= 4, `Expected >=4 completed classes, got ${initialCompleted}`);
  assert.ok(initialStudents >= 2, `Expected >=2 unique students, got ${initialStudents}`);
  assert.ok(tariqBefore.reviewCount >= 1);
  assert.equal(tariqBefore.rating, 5);
  assert.ok(Array.isArray(tariqBefore.teacherReviews) && tariqBefore.teacherReviews.length >= 1);
  assert.equal(tariqBefore.teacherReviews[0].studentName, 'Zainab F.');
  assert.ok(['New Teacher', 'Experienced Teacher', 'Established Teacher'].includes(tariqBefore.platformExperienceLabel));
  assert.ok(typeof tariqBefore.platformDurationLabel === 'string' && tariqBefore.platformDurationLabel.length > 0);

  // Confirm no private student emails or phones leak into public teacher profile
  const serialized = JSON.stringify(tariqBefore);
  assert.equal(serialized.includes('student@ishaatalquran.academy'), false);
  assert.equal(serialized.includes('hamza@ishaatalquran.academy'), false);

  // Create a distinct student with Cancelled, Absent, Scheduled, and Disputed sessions with Tariq -> MUST NOT count!
  const nonCompletedUserId = Number(
    db
      .prepare(
        `INSERT INTO users (email, password_hash, role, full_name, country, timezone, account_status)
         VALUES ('noncompleted.student@example.com', 'hash', 'student', 'NonCompleted Student', 'Canada', 'UTC', 'active')`
      )
      .run().lastInsertRowid
  );
  const nonCompletedStudentId = Number(
    db.prepare('INSERT INTO students (user_id) VALUES (?)').run(nonCompletedUserId).lastInsertRowid
  );
  for (const st of [
    'Cancelled',
    'Student Absent — No Prior Notice',
    'Teacher Absent',
    'Scheduled',
    'Disputed — Pending Admin Review',
  ]) {
    db.prepare(
      `INSERT INTO class_sessions (
        student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
        scheduled_timezone, duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source, status
      ) VALUES (?, ?, 2, ?, ?, 'UTC', 60, 0, 6, 'USD', 'teacher_default', ?)`
    ).run(
      nonCompletedStudentId,
      tariqBefore.id,
      new Date(Date.now() - 10 * 3600_000).toISOString(),
      new Date(Date.now() - 9 * 3600_000).toISOString(),
      st
    );
  }

  // Single teacher endpoint & exclusion check
  const tariqRes = await apiFetch(`/api/public/teachers/${tariqBefore.id}`);
  assert.equal(tariqRes.status, 200);
  assert.equal(tariqRes.data.teacher.completedClassesCount, initialCompleted);
  assert.equal(tariqRes.data.teacher.totalStudentsCount, initialStudents);

  // Add TWO completed classes for that new student -> completedClassesCount +2, totalStudentsCount +1 (unique!)
  for (let i = 0; i < 2; i++) {
    db.prepare(
      `INSERT INTO class_sessions (
        student_id, teacher_id, subject_id, scheduled_start_utc, scheduled_end_utc,
        scheduled_timezone, duration_minutes, billable_minutes, rate_snapshot, currency_snapshot, rate_source, status
      ) VALUES (?, ?, 2, ?, ?, 'UTC', 60, 60, 6, 'USD', 'teacher_default', 'Completed')`
    ).run(
      nonCompletedStudentId,
      tariqBefore.id,
      new Date(Date.now() - (5 + i * 2) * 3600_000).toISOString(),
      new Date(Date.now() - (4 + i * 2) * 3600_000).toISOString()
    );
  }
  const tariqAfter = await apiFetch(`/api/public/teachers/${tariqBefore.id}`);
  assert.equal(tariqAfter.status, 200);
  assert.equal(tariqAfter.data.teacher.completedClassesCount, initialCompleted + 2);
  assert.equal(tariqAfter.data.teacher.totalStudentsCount, initialStudents + 1);

  // Ustadha Amina (no completed classes & no reviews) must return 0 / null rating (no fake 5.0!)
  const amina = (pub.data.teachers as any[]).find((t) =>
    t.fullName.includes('Amina Siddiqui')
  );
  assert.ok(amina);
  assert.equal(amina.completedClassesCount, 0);
  assert.equal(amina.totalStudentsCount, 0);
  assert.equal(amina.reviewCount, 0);
  assert.equal(amina.rating, null);
  assert.equal(amina.teacherReviews.length, 0);

  // 404 & 400 checks on /api/public/teachers/:id
  const notFound = await apiFetch('/api/public/teachers/999999');
  assert.equal(notFound.status, 404);
  const badId = await apiFetch('/api/public/teachers/abc');
  assert.equal(badId.status, 400);
});


