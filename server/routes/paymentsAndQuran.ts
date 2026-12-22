import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import {
  type AuthedRequest,
  createNotification,
  logAudit,
  logEmail,
  rateLimit,
  requireAuth,
} from '../auth';
import { BOOKS_STORAGE_DIR, db } from '../db';
import {
  evaluateClassroomJoinWindow,
  evaluateStudentPaymentEligibility,
  roundMoney,
  verifySafepayWebhookSignature,
} from '../../src/shared/financeAndPolicy';
import {
  ALL_114_SURAHS,
  JUZ_DATA,
  MUSHAF_TOTAL_PAGES,
  clampMushafPage,
  mergeQuranPreferences,
} from '../../src/shared/quranMetadata';
import type { CurrencyCode } from '../../src/shared/types';

export const paymentsAndQuranRouter = Router();

const SANDBOX_FALLBACK_WEBHOOK_SECRET = 'sandbox_local_webhook_verification_secret';

function getSafepayWebhookSecret(env: string): string {
  if (process.env.SAFEPAY_WEBHOOK_SECRET) return process.env.SAFEPAY_WEBHOOK_SECRET;
  return env === 'sandbox' ? SANDBOX_FALLBACK_WEBHOOK_SECRET : '';
}

function releasePaymentFeeReservations(paymentId: number) {
  db.prepare(
    'UPDATE student_fee_entries SET pending_payment_id = NULL WHERE pending_payment_id = ?'
  ).run(paymentId);
}

function expireStalePendingPayments(studentId?: number, currency?: CurrencyCode) {
  const nowIso = new Date().toISOString();
  const rows =
    studentId && currency
      ? (db
          .prepare(
            `SELECT id FROM student_payments
             WHERE student_id = ? AND currency = ? AND status = 'pending' AND expires_at IS NOT NULL AND expires_at < ?`
          )
          .all(studentId, currency, nowIso) as { id: number }[])
      : (db
          .prepare(
            `SELECT id FROM student_payments
             WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at < ?`
          )
          .all(nowIso) as { id: number }[]);

  for (const row of rows) {
    db.prepare(
      "UPDATE student_payments SET status = 'expired' WHERE id = ? AND status = 'pending'"
    ).run(row.id);
    releasePaymentFeeReservations(row.id);
  }
}

function finalizeStudentPaymentSuccess(params: {
  paymentId: number;
  eventId: string;
  eventType: string;
  payloadJson: string;
  signatureVerified: boolean;
  reference: string;
}): { duplicate: boolean; settledFeeIds?: number[] } {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const existingEvent = db
      .prepare('SELECT id FROM payment_transactions WHERE event_id = ?')
      .get(params.eventId);
    if (existingEvent) {
      db.exec('ROLLBACK;');
      return { duplicate: true };
    }

    const payment = db
      .prepare('SELECT * FROM student_payments WHERE id = ?')
      .get(params.paymentId) as Record<string, unknown> | undefined;
    if (!payment) {
      db.exec('ROLLBACK;');
      throw new Error('Payment record not found.');
    }

    db.prepare(
      `INSERT INTO payment_transactions (payment_id, event_id, event_type, payload_json, signature_verified)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      params.paymentId,
      params.eventId,
      params.eventType,
      params.payloadJson,
      params.signatureVerified ? 1 : 0
    );

    if (payment.status === 'paid') {
      db.exec('COMMIT;');
      return { duplicate: true };
    }

    if (['failed', 'cancelled', 'expired'].includes(String(payment.status))) {
      const err = new Error(
        `Cannot finalize payment #${params.paymentId} because its status is ${payment.status}.`
      );
      (err as Error & { statusCode?: number }).statusCode = 409;
      db.exec('ROLLBACK;');
      throw err;
    }

    const linkedItems = db
      .prepare(
        `SELECT spfi.fee_entry_id, spfi.amount AS item_amount, spfi.currency AS item_currency,
                fe.student_id, fe.currency AS fee_currency, fe.amount AS fee_amount,
                fe.status AS fee_status, fe.pending_payment_id
         FROM student_payment_fee_items spfi
         JOIN student_fee_entries fe ON fe.id = spfi.fee_entry_id
         WHERE spfi.payment_id = ?`
      )
      .all(params.paymentId) as {
      fee_entry_id: number;
      item_amount: number;
      item_currency: string;
      student_id: number;
      fee_currency: string;
      fee_amount: number;
      fee_status: string;
      pending_payment_id: number | null;
    }[];

    if (linkedItems.length === 0) {
      const err = new Error('Payment session has no linked fee items to settle.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      db.exec('ROLLBACK;');
      throw err;
    }

    const invalidItem = linkedItems.find(
      (it) =>
        it.student_id !== Number(payment.student_id) ||
        it.fee_currency !== String(payment.currency) ||
        it.fee_status !== 'unpaid' ||
        (it.pending_payment_id !== null && it.pending_payment_id !== params.paymentId)
    );
    if (invalidItem) {
      const err = new Error(
        'One or more linked fee entries are no longer unpaid or belong to another session.'
      );
      (err as Error & { statusCode?: number }).statusCode = 409;
      db.exec('ROLLBACK;');
      throw err;
    }

    const linkedSum = roundMoney(
      linkedItems.reduce((sum, it) => sum + Number(it.fee_amount), 0)
    );
    if (linkedSum !== roundMoney(Number(payment.amount))) {
      const err = new Error(
        `Payment amount mismatch: payment=${payment.amount} vs linkedFees=${linkedSum}.`
      );
      (err as Error & { statusCode?: number }).statusCode = 409;
      db.exec('ROLLBACK;');
      throw err;
    }

    const paidAt = new Date().toISOString();
    db.prepare(
      `UPDATE student_payments
       SET status = 'paid', safepay_reference = ?, paid_at = ?
       WHERE id = ? AND status = 'pending'`
    ).run(params.reference, paidAt, params.paymentId);

    const updFees = db
      .prepare(
        `UPDATE student_fee_entries
         SET status = 'paid', payment_id = ?, pending_payment_id = NULL
         WHERE id IN (SELECT fee_entry_id FROM student_payment_fee_items WHERE payment_id = ?)
           AND student_id = ? AND currency = ? AND status = 'unpaid'`
      )
      .run(
        params.paymentId,
        params.paymentId,
        Number(payment.student_id),
        String(payment.currency)
      );

    if (updFees.changes !== linkedItems.length) {
      throw new Error('Failed to settle the exact linked student fee entries.');
    }

    db.prepare(
      `UPDATE students SET last_successful_payment_at = ? WHERE id = ?`
    ).run(paidAt, Number(payment.student_id));

    const st = db
      .prepare(
        'SELECT u.id AS user_id, u.email, u.full_name FROM students s JOIN users u ON u.id = s.user_id WHERE s.id = ?'
      )
      .get(Number(payment.student_id)) as {
      user_id: number;
      email: string;
      full_name: string;
    };

    createNotification({
      userId: st.user_id,
      type: 'payment',
      title: `Payment Confirmed (${payment.receipt_number})`,
      body: `Your payment of ${payment.amount} ${payment.currency} was verified (${linkedItems.length} fee entry/entries settled). Next 7-day cycle has started.`,
      link: 'dashboard',
    });

    logEmail({
      recipientEmail: st.email,
      subject: `Payment Receipt ${payment.receipt_number} — Ishaat Al Quran Academy`,
      bodyPreview: `Verified payment of ${payment.amount} ${payment.currency} (${payment.environment}). Ref: ${params.reference}.`,
      dedupeKey: `receipt-${payment.receipt_number}`,
    });

    logAudit({
      actorUserId: st.user_id,
      actorRole: 'student',
      action: 'student_payment_finalized',
      entityType: 'student_payments',
      entityId: params.paymentId,
      details: {
        receiptNumber: payment.receipt_number,
        amount: payment.amount,
        currency: payment.currency,
        settledFeeIds: linkedItems.map((it) => it.fee_entry_id),
        eventType: params.eventType,
      },
    });

    db.exec('COMMIT;');
    return {
      duplicate: false,
      settledFeeIds: linkedItems.map((it) => it.fee_entry_id),
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore if already rolled back
    }
    throw err;
  }
}

// 1. Create Safepay checkout session (Server-side full balance calculation + atomic item reservation)
paymentsAndQuranRouter.post(
  '/payments/safepay/create-session',
  requireAuth,
  rateLimit(15, 60_000),
  async (req: AuthedRequest, res) => {
    if (
      req.authUser!.activeMode !== 'student' ||
      !req.authUser!.studentId ||
      req.authUser!.accountStatus !== 'active'
    ) {
      return res.status(403).json({ error: 'Active student account required.' });
    }
    const studentId = req.authUser!.studentId;
    const currency: CurrencyCode = req.body?.currency === 'PKR' ? 'PKR' : 'USD';

    const settings = db
      .prepare('SELECT * FROM admin_settings WHERE id = 1')
      .get() as Record<string, unknown>;
    const env =
      settings.safepay_environment === 'live' && process.env.SAFEPAY_API_KEY
        ? 'live'
        : 'sandbox';
    const receiptNumber = `IQA-RCP-${new Date().getFullYear()}-${crypto
      .randomInt(10000, 99999)
      .toString()}`;
    const hasKeys = Boolean(
      process.env.SAFEPAY_API_KEY && process.env.SAFEPAY_SECRET_KEY
    );
    const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
    let tracker = `track_${env}_${crypto.randomBytes(8).toString('hex')}`;
    let paymentId = 0;
    let reservedAmount = 0;
    let linkedFeeIds: number[] = [];

    db.exec('BEGIN IMMEDIATE;');
    try {
      expireStalePendingPayments(studentId, currency);

      const existingPending = db
        .prepare(
          `SELECT id, receipt_number, amount, currency, environment, safepay_tracker, expires_at
           FROM student_payments
           WHERE student_id = ? AND currency = ? AND status = 'pending'`
        )
        .get(studentId, currency) as Record<string, unknown> | undefined;

      if (existingPending) {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error:
            'You already have an active pending Safepay checkout session for this currency. Please complete or cancel it before starting another.',
          existingPayment: {
            paymentId: Number(existingPending.id),
            receiptNumber: String(existingPending.receipt_number),
            amount: Number(existingPending.amount),
            currency: String(existingPending.currency),
            environment: String(existingPending.environment),
            tracker: String(existingPending.safepay_tracker),
            expiresAt: existingPending.expires_at,
          },
        });
      }

      const student = db
        .prepare('SELECT last_successful_payment_at FROM students WHERE id = ?')
        .get(studentId) as { last_successful_payment_at: string | null };

      const unpaid = db
        .prepare(
          `SELECT id, amount, created_at FROM student_fee_entries
           WHERE student_id = ? AND currency = ? AND status = 'unpaid' AND pending_payment_id IS NULL
           ORDER BY created_at ASC`
        )
        .all(studentId, currency) as { id: number; amount: number; created_at: string }[];

      const outstanding = roundMoney(unpaid.reduce((s, u) => s + Number(u.amount), 0));
      const eligibility = evaluateStudentPaymentEligibility({
        outstandingBalance: outstanding,
        currency,
        minPaymentUsd: Number(settings.min_payment_usd),
        pkrPerUsdRate: Number(settings.pkr_per_usd_rate),
        lastSuccessfulPaymentAt: student.last_successful_payment_at,
        earliestUnpaidFeeAt: unpaid[0]?.created_at ?? null,
        waitingDays: Number(settings.payment_waiting_days),
      });

      if (!eligibility.eligible) {
        db.exec('ROLLBACK;');
        return res.status(400).json({
          error: eligibility.blockingReason || 'Payment not yet eligible.',
        });
      }

      reservedAmount = eligibility.outstandingBalance;
      paymentId = Number(
        db
          .prepare(
            `INSERT INTO student_payments (
              student_id, receipt_number, amount, currency, gateway, environment, safepay_tracker, status, expires_at
            ) VALUES (?, ?, ?, ?, 'safepay', ?, ?, 'pending', ?)`
          )
          .run(
            studentId,
            receiptNumber,
            reservedAmount,
            currency,
            env,
            tracker,
            expiresAt
          ).lastInsertRowid
      );

      const insertItem = db.prepare(
        `INSERT INTO student_payment_fee_items (payment_id, fee_entry_id, amount, currency)
         VALUES (?, ?, ?, ?)`
      );
      const reserveFee = db.prepare(
        `UPDATE student_fee_entries
         SET pending_payment_id = ?
         WHERE id = ? AND student_id = ? AND currency = ? AND status = 'unpaid' AND pending_payment_id IS NULL`
      );

      for (const fee of unpaid) {
        insertItem.run(paymentId, fee.id, Number(fee.amount), currency);
        const upd = reserveFee.run(paymentId, fee.id, studentId, currency);
        if (upd.changes !== 1) {
          throw new Error(`Fee entry #${fee.id} is already reserved by another checkout.`);
        }
        linkedFeeIds.push(fee.id);
      }

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback error
      }
      const msg = (err as Error).message || '';
      if (msg.includes('UNIQUE constraint failed')) {
        return res.status(409).json({
          error: 'Another pending checkout session already exists for this currency.',
        });
      }
      return res.status(409).json({ error: msg });
    }

    let checkoutUrl: string | null = null;
    if (hasKeys) {
      try {
        const baseUrl =
          env === 'live'
            ? 'https://api.getsafepay.com'
            : 'https://sandbox.api.getsafepay.com';
        const sfRes = await fetch(`${baseUrl}/order/v1/init`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-SFPY-MERCHANT-SECRET': process.env.SAFEPAY_SECRET_KEY!,
          },
          body: JSON.stringify({
            client: process.env.SAFEPAY_API_KEY,
            amount: Math.round(reservedAmount * 100),
            currency,
            environment: env,
          }),
        });
        const sfJson = (await sfRes.json()) as {
          data?: { token?: string };
        };
        if (sfRes.ok && sfJson?.data?.token) {
          tracker = sfJson.data.token;
          db.prepare('UPDATE student_payments SET safepay_tracker = ? WHERE id = ?').run(
            tracker,
            paymentId
          );
          const appUrl = process.env.APP_URL || 'http://localhost:3000';
          const checkoutBase =
            env === 'live'
              ? 'https://getsafepay.com/checkout/pay'
              : 'https://sandbox.api.getsafepay.com/checkout/pay';
          checkoutUrl = `${checkoutBase}?env=${env}&beacon=${tracker}&order_id=${receiptNumber}&redirect_url=${encodeURIComponent(appUrl)}&cancel_url=${encodeURIComponent(appUrl)}`;
        }
      } catch (err) {
        console.warn('Safepay API init fallback to local sandbox session:', err);
      }
    }

    res.status(201).json({
      paymentId,
      receiptNumber,
      amount: reservedAmount,
      currency,
      environment: env,
      hasLiveMerchantKeys: hasKeys,
      tracker,
      checkoutUrl,
      expiresAt,
      linkedFeeIds,
    });
  }
);

// Cancel a pending checkout session and release its reserved fee entries
paymentsAndQuranRouter.post(
  '/payments/safepay/:paymentId/cancel',
  requireAuth,
  (req: AuthedRequest, res) => {
    const paymentId = Number(req.params.paymentId);
    db.exec('BEGIN IMMEDIATE;');
    try {
      const payment = db
        .prepare('SELECT * FROM student_payments WHERE id = ?')
        .get(paymentId) as Record<string, unknown> | undefined;
      if (!payment) {
        db.exec('ROLLBACK;');
        return res.status(404).json({ error: 'Payment session not found.' });
      }
      if (
        req.authUser!.activeMode !== 'admin' &&
        (req.authUser!.activeMode !== 'student' ||
          Number(payment.student_id) !== req.authUser!.studentId)
      ) {
        db.exec('ROLLBACK;');
        return res.status(403).json({ error: 'Unauthorized.' });
      }
      if (payment.status !== 'pending') {
        db.exec('ROLLBACK;');
        return res.status(409).json({
          error: `Cannot cancel payment session in ${payment.status} state.`,
        });
      }
      db.prepare(
        "UPDATE student_payments SET status = 'cancelled' WHERE id = ? AND status = 'pending'"
      ).run(paymentId);
      releasePaymentFeeReservations(paymentId);
      db.exec('COMMIT;');
      res.json({ ok: true, status: 'cancelled' });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

// 2. Official Safepay Webhook handler (HMAC-SHA256 signature verification + idempotency + item release)
paymentsAndQuranRouter.post('/payments/safepay/webhook', (req, res) => {
  const settings = db
    .prepare('SELECT safepay_environment FROM admin_settings WHERE id = 1')
    .get() as { safepay_environment: string };
  const secret = getSafepayWebhookSecret(settings.safepay_environment);
  const sig = req.header('X-SFPY-SIGNATURE') || req.header('x-sfpy-signature');
  const rawBody = (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});

  if (!verifySafepayWebhookSignature(rawBody, sig, secret)) {
    return res.status(401).json({ error: 'Invalid Safepay webhook signature.' });
  }

  const data = req.body?.data ?? req.body ?? {};
  const tracker = String(data.tracker || data.token || '');
  const state = String(data.state || req.body?.type || '').toUpperCase();
  const eventId = String(
    req.body?.id || data.event_id || `wh_${tracker}_${state}`
  );

  const payment = db
    .prepare('SELECT * FROM student_payments WHERE safepay_tracker = ?')
    .get(tracker) as Record<string, unknown> | undefined;
  if (!payment) {
    return res.status(404).json({ error: 'Payment session not found.' });
  }

  if (state === 'PAID' || state === 'PAYMENT.SUCCEEDED' || state === 'TRACKER.PAID') {
    try {
      const result = finalizeStudentPaymentSuccess({
        paymentId: Number(payment.id),
        eventId,
        eventType: state,
        payloadJson: rawBody,
        signatureVerified: true,
        reference: String(data.reference || tracker),
      });
      return res.json({ received: true, ...result });
    } catch (err) {
      const status = (err as Error & { statusCode?: number }).statusCode || 409;
      return res.status(status).json({ error: (err as Error).message });
    }
  }

  if (
    [
      'FAILED',
      'PAYMENT.FAILED',
      'CANCELLED',
      'PAYMENT.CANCELLED',
      'EXPIRED',
      'TRACKER.EXPIRED',
    ].includes(state)
  ) {
    const mapped =
      state.includes('FAILED')
        ? 'failed'
        : state.includes('EXPIRED')
          ? 'expired'
          : 'cancelled';
    db.exec('BEGIN IMMEDIATE;');
    try {
      const existingEvent = db
        .prepare('SELECT id FROM payment_transactions WHERE event_id = ?')
        .get(eventId);
      if (existingEvent) {
        db.exec('ROLLBACK;');
        return res.json({ received: true, duplicate: true });
      }
      db.prepare(
        `INSERT INTO payment_transactions (payment_id, event_id, event_type, payload_json, signature_verified)
         VALUES (?, ?, ?, ?, 1)`
      ).run(Number(payment.id), eventId, state, rawBody);

      if (payment.status === 'pending') {
        db.prepare(
          "UPDATE student_payments SET status = ? WHERE id = ? AND status = 'pending'"
        ).run(mapped, Number(payment.id));
        releasePaymentFeeReservations(Number(payment.id));
      }
      db.exec('COMMIT;');
      return res.json({ received: true, status: mapped });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(500).json({ error: (err as Error).message });
    }
  }

  res.json({ received: true });
});

// 3. Sandbox-only test verification route (executes signed server webhook flow when real merchant keys are absent)
paymentsAndQuranRouter.post(
  '/payments/safepay/sandbox-action',
  requireAuth,
  (req: AuthedRequest, res) => {
    const { paymentId, outcome } = req.body ?? {};
    const settings = db
      .prepare('SELECT safepay_environment FROM admin_settings WHERE id = 1')
      .get() as { safepay_environment: string };

    if (settings.safepay_environment !== 'sandbox') {
      return res.status(403).json({
        error: 'Sandbox test actions are disabled when Safepay is in Live mode.',
      });
    }

    const payment = db
      .prepare('SELECT * FROM student_payments WHERE id = ?')
      .get(Number(paymentId)) as Record<string, unknown> | undefined;
    if (!payment) return res.status(404).json({ error: 'Payment not found.' });

    if (
      req.authUser!.activeMode !== 'admin' &&
      (req.authUser!.activeMode !== 'student' ||
        Number(payment.student_id) !== req.authUser!.studentId)
    ) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }

    if (payment.status === 'paid' && outcome === 'paid') {
      return res.json({ status: 'paid', duplicate: true });
    }
    if (payment.status !== 'pending') {
      return res.status(409).json({
        error: `Payment session is already ${payment.status}.`,
      });
    }

    if (outcome === 'paid') {
      const eventPayload = JSON.stringify({
        id: `sandbox_evt_${payment.safepay_tracker}`,
        type: 'PAYMENT.SUCCEEDED',
        data: {
          tracker: payment.safepay_tracker,
          state: 'PAID',
          reference: `sfpy_sbx_${crypto.randomBytes(4).toString('hex')}`,
        },
      });
      const secret = getSafepayWebhookSecret('sandbox');
      const sig = crypto
        .createHmac('sha256', secret)
        .update(eventPayload)
        .digest('hex');
      const verified = verifySafepayWebhookSignature(eventPayload, sig, secret);

      try {
        const result = finalizeStudentPaymentSuccess({
          paymentId: Number(payment.id),
          eventId: `sandbox_evt_${payment.safepay_tracker}`,
          eventType: 'SANDBOX_SIGNED_WEBHOOK_PAID',
          payloadJson: eventPayload,
          signatureVerified: verified,
          reference: `sfpy_sbx_${payment.receipt_number}`,
        });
        return res.json({ status: 'paid', ...result });
      } catch (err) {
        const status = (err as Error & { statusCode?: number }).statusCode || 409;
        return res.status(status).json({ error: (err as Error).message });
      }
    }

    const nextStatus = outcome === 'failed' ? 'failed' : 'cancelled';
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        "UPDATE student_payments SET status = ? WHERE id = ? AND status = 'pending'"
      ).run(nextStatus, Number(payment.id));
      releasePaymentFeeReservations(Number(payment.id));
      db.prepare(
        `INSERT OR IGNORE INTO payment_transactions (payment_id, event_id, event_type, payload_json, signature_verified)
         VALUES (?, ?, ?, ?, 1)`
      ).run(
        Number(payment.id),
        `sandbox_evt_${payment.safepay_tracker}_${nextStatus}`,
        `SANDBOX_${nextStatus.toUpperCase()}`,
        JSON.stringify({ paymentId: payment.id, outcome: nextStatus })
      );
      db.exec('COMMIT;');
      return res.json({ status: nextStatus });
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(500).json({ error: (err as Error).message });
    }
  }
);

// ============ HOLY QURAN READER (Verified Public Sources + Cache + 610-Page IndoPak Mushaf) ============
const ALLOWED_EN_EDITIONS = new Set(['en.sahih', 'en.yusufali', 'en.pickthall']);
const ALLOWED_UR_EDITIONS = new Set(['ur.jalandhry', 'ur.junagarhi']);
const ALLOWED_RECITERS = new Set([
  'ar.alafasy',
  'ar.abdulbasitmurattal',
  'ar.husary',
  'ar.minshawi',
  'ar.mahermuaiqly',
  'ar.shaatree',
]);

interface MushafToken {
  text: string;
  ref: string;
  wordId?: number;
}
interface MushafLine {
  number: number;
  type: 'surah_name' | 'basmallah' | 'ayah';
  centered?: boolean;
  sura?: number;
  tokens?: MushafToken[];
}
interface MushafPaginationItem {
  page: number;
  from: string;
  to: string;
}

let cachedIndopakLines: Record<string, MushafLine[]> | null = null;
let cachedIndopakPagination: MushafPaginationItem[] | null = null;

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const MUSHAF_DATA_DIR = path.resolve(MODULE_DIR, '..', 'data');

function ensureIndopakMushafLoaded() {
  if (!cachedIndopakLines) {
    const linesPath = path.join(MUSHAF_DATA_DIR, 'indopak-lines.json');
    if (fs.existsSync(linesPath)) {
      const parsed = JSON.parse(fs.readFileSync(linesPath, 'utf8')) as {
        pages?: Record<string, MushafLine[]>;
      };
      cachedIndopakLines = parsed.pages ?? {};
    } else {
      cachedIndopakLines = {};
    }
  }
  if (!cachedIndopakPagination) {
    const pagPath = path.join(MUSHAF_DATA_DIR, 'indopak-pagination.json');
    if (fs.existsSync(pagPath)) {
      cachedIndopakPagination = JSON.parse(
        fs.readFileSync(pagPath, 'utf8')
      ) as MushafPaginationItem[];
    } else {
      cachedIndopakPagination = [];
    }
  }
  return {
    pages: cachedIndopakLines,
    pagination: cachedIndopakPagination,
  };
}

function compareVerseKeys(a: string, b: string): number {
  const [sa, aa] = a.split(':').map(Number);
  const [sb, ab] = b.split(':').map(Number);
  if (sa !== sb) return sa - sb;
  return aa - ab;
}

function findIndopakPageForVerse(surahNum: number, ayahNum: number): number {
  const { pagination } = ensureIndopakMushafLoaded();
  const key = `${surahNum}:${ayahNum}`;
  const found = pagination.find(
    (p) => compareVerseKeys(p.from, key) <= 0 && compareVerseKeys(key, p.to) <= 0
  );
  return found?.page ?? 1;
}

function inferJuzFromVerseKey(verseKey: string): number {
  let matched = 1;
  for (const j of JUZ_DATA) {
    const startKey = `${j.surahNumber}:${j.ayahNumber}`;
    if (compareVerseKeys(startKey, verseKey) <= 0) {
      matched = j.juzNumber;
    } else {
      break;
    }
  }
  return matched;
}

async function fetchAndCacheSurahAudioAndText(
  surahNum: number,
  reciter: string,
  script: string,
  enEdition: string,
  urEdition: string
) {
  const safeReciter = ALLOWED_RECITERS.has(reciter) ? reciter : 'ar.alafasy';
  const safeScript = script === 'uthmani' ? 'uthmani' : 'indopak';
  const safeEn = ALLOWED_EN_EDITIONS.has(enEdition) ? enEdition : 'en.sahih';
  const safeUr = ALLOWED_UR_EDITIONS.has(urEdition) ? urEdition : 'ur.jalandhry';
  const cacheKey = `surah_${surahNum}_${safeReciter}_${safeScript}_${safeEn}_${safeUr}`;

  const cached = db
    .prepare('SELECT payload_json, source_name FROM quran_cache WHERE cache_key = ?')
    .get(cacheKey) as { payload_json: string; source_name: string } | undefined;
  if (cached) {
    return {
      source: cached.source_name,
      ...JSON.parse(cached.payload_json),
    };
  }

  const url = `https://api.alquran.cloud/v1/surah/${surahNum}/editions/quran-uthmani,${safeEn},${safeUr},${safeReciter}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(9500) });
  const json = (await resp.json()) as {
    code?: number;
    data?: {
      number: number;
      name: string;
      englishName: string;
      englishNameTranslation: string;
      revelationType: string;
      ayahs: {
        number: number;
        numberInSurah: number;
        juz: number;
        page: number;
        text: string;
        audio?: string;
      }[];
    }[];
  };

  if (resp.ok && Array.isArray(json.data) && json.data.length >= 4) {
    const [ar, en, ur, au] = json.data;
    const wordTimingsByVerse: Record<string, [number, number, number][]> = {};
    const indopakTexts: Record<number, string> = {};

    try {
      if (safeScript === 'indopak') {
        const indopakRes = await fetch(
          `https://api.quran.com/api/v4/quran/verses/indopak?chapter_number=${surahNum}`,
          { signal: AbortSignal.timeout(5000) }
        );
        const indopakJson = (await indopakRes.json()) as {
          verses?: { verse_key: string; text_indopak: string }[];
        };
        if (indopakRes.ok && Array.isArray(indopakJson.verses)) {
          indopakJson.verses.forEach((v, idx) => {
            indopakTexts[idx + 1] = v.text_indopak;
          });
        }
      }
      if (safeReciter === 'ar.alafasy') {
        const segRes = await fetch(
          `https://api.quran.com/api/v4/chapter_recitations/7/${surahNum}?segments=true`,
          { signal: AbortSignal.timeout(5000) }
        );
        const segJson = (await segRes.json()) as {
          audio_file?: {
            timestamps?: {
              verse_key: string;
              segments: [number, number, number][];
            }[];
          };
        };
        if (segRes.ok && Array.isArray(segJson?.audio_file?.timestamps)) {
          for (const t of segJson.audio_file.timestamps) {
            wordTimingsByVerse[t.verse_key] = t.segments || [];
          }
        }
      }
    } catch {
      // Optional enrichment; Ayah-level timing remains accurate
    }

    const ayahs = ar.ayahs.map((a, idx) => {
      const verseKey = `${surahNum}:${a.numberInSurah}`;
      const arabicText = indopakTexts[a.numberInSurah] || a.text;
      return {
        number: a.number,
        numberInSurah: a.numberInSurah,
        juz: a.juz,
        page: a.page,
        indopakPage: findIndopakPageForVerse(surahNum, a.numberInSurah),
        arabic: arabicText,
        words: arabicText.split(/\s+/).filter(Boolean),
        english: en.ayahs[idx]?.text || '',
        urdu: ur.ayahs[idx]?.text || '',
        audio: au.ayahs[idx]?.audio || '',
        hasWordTimings: Boolean(wordTimingsByVerse[verseKey]?.length),
        wordSegments: wordTimingsByVerse[verseKey] || null,
      };
    });

    const payload = {
      surah: {
        number: ar.number,
        name: ar.name,
        englishName: ar.englishName,
        englishNameTranslation: ar.englishNameTranslation,
        revelationType: ar.revelationType,
        ayahCount: ayahs.length,
      },
      ayahs,
    };

    const sourceLabel = 'AlQuran Cloud + Quran.com IndoPak Script';
    db.prepare(
      `INSERT OR REPLACE INTO quran_cache (cache_key, payload_json, source_name)
       VALUES (?, ?, ?)`
    ).run(cacheKey, JSON.stringify(payload), sourceLabel);

    return { source: sourceLabel, ...payload };
  }

  return null;
}

paymentsAndQuranRouter.get('/quran/surahs', async (_req, res) => {
  const cached = db
    .prepare("SELECT payload_json, source_name FROM quran_cache WHERE cache_key = 'surahs_list'")
    .get() as { payload_json: string; source_name: string } | undefined;
  if (cached) {
    return res.json({
      source: cached.source_name,
      surahs: JSON.parse(cached.payload_json),
    });
  }

  try {
    const resp = await fetch('https://api.alquran.cloud/v1/surah', {
      signal: AbortSignal.timeout(7000),
    });
    const json = (await resp.json()) as { code?: number; data?: unknown[] };
    if (resp.ok && Array.isArray(json.data) && json.data.length === 114) {
      db.prepare(
        `INSERT OR REPLACE INTO quran_cache (cache_key, payload_json, source_name)
         VALUES ('surahs_list', ?, 'AlQuran Cloud (api.alquran.cloud)')`
      ).run(JSON.stringify(json.data));
      return res.json({
        source: 'AlQuran Cloud (api.alquran.cloud)',
        surahs: json.data,
      });
    }
  } catch {
    try {
      const resp2 = await fetch('https://api.quran.com/api/v4/chapters', {
        signal: AbortSignal.timeout(7000),
      });
      const json2 = (await resp2.json()) as {
        chapters?: {
          id: number;
          name_arabic: string;
          name_simple: string;
          translated_name?: { name: string };
          verses_count: number;
          revelation_place: string;
        }[];
      };
      if (resp2.ok && Array.isArray(json2.chapters)) {
        const normalized = json2.chapters.map((c) => ({
          number: c.id,
          name: c.name_arabic,
          englishName: c.name_simple,
          englishNameTranslation: c.translated_name?.name || '',
          numberOfAyahs: c.verses_count,
          revelationType: c.revelation_place === 'makkah' ? 'Meccan' : 'Medinan',
        }));
        db.prepare(
          `INSERT OR REPLACE INTO quran_cache (cache_key, payload_json, source_name)
           VALUES ('surahs_list', ?, 'Quran.com Public API (api.quran.com)')`
        ).run(JSON.stringify(normalized));
        return res.json({
          source: 'Quran.com Public API (api.quran.com)',
          surahs: normalized,
        });
      }
    } catch {
      // Fallback below
    }
  }
  res.json({
    source: 'Offline Complete 114 Surahs Metadata',
    surahs: ALL_114_SURAHS,
  });
});

paymentsAndQuranRouter.get('/quran/surah/:number', async (req, res) => {
  const surahNum = Math.min(114, Math.max(1, Number(req.params.number) || 1));
  const reciter = String(req.query.reciter || 'ar.alafasy');
  const script = String(req.query.script || 'indopak');
  const enEdition = String(req.query.enEdition || 'en.sahih');
  const urEdition = String(req.query.urEdition || 'ur.jalandhry');

  try {
    const result = await fetchAndCacheSurahAudioAndText(
      surahNum,
      reciter,
      script,
      enEdition,
      urEdition
    );
    if (result) {
      return res.json(result);
    }
  } catch (err) {
    console.warn('Primary Quran fetch failed:', err);
  }

  if (surahNum === 1) {
    return res.json({
      source: 'Verified Offline Al-Fatihah Fallback',
      surah: {
        number: 1,
        name: 'سُورَةُ ٱلْفَاتِحَةِ',
        englishName: 'Al-Faatiha',
        englishNameTranslation: 'The Opening',
        revelationType: 'Meccan',
        ayahCount: 7,
      },
      ayahs: [
        { number: 1, numberInSurah: 1, juz: 1, page: 1, indopakPage: 1, arabic: 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ', words: ['بِسْمِ', 'اللّٰهِ', 'الرَّحْمٰنِ', 'الرَّحِيْمِ'], english: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.', urdu: 'شروع اللہ کے نام سے جو بڑا مہربان نہایت رحم والا ہے', audio: '', hasWordTimings: false, wordSegments: null },
        { number: 2, numberInSurah: 2, juz: 1, page: 1, indopakPage: 1, arabic: 'اَلْحَمْدُ لِلّٰهِ رَبِّ الْعٰلَمِيْنَ', words: ['اَلْحَمْدُ', 'لِلّٰهِ', 'رَبِّ', 'الْعٰلَمِيْنَ'], english: 'All praise is due to Allah, Lord of the worlds.', urdu: 'سب تعریف اللہ ہی کے لیے ہے جو تمام جہانوں کا پالنے والا ہے', audio: '', hasWordTimings: false, wordSegments: null },
        { number: 3, numberInSurah: 3, juz: 1, page: 1, indopakPage: 1, arabic: 'الرَّحْمٰنِ الرَّحِيْمِ', words: ['الرَّحْمٰنِ', 'الرَّحِيْمِ'], english: 'The Entirely Merciful, the Especially Merciful.', urdu: 'بڑا مہربان نہایت رحم والا', audio: '', hasWordTimings: false, wordSegments: null },
        { number: 4, numberInSurah: 4, juz: 1, page: 1, indopakPage: 1, arabic: 'مٰلِكِ يَوْمِ الدِّيْنِ', words: ['مٰلِكِ', 'يَوْمِ', 'الدِّيْنِ'], english: 'Sovereign of the Day of Recompense.', urdu: 'بدلے کے دن کا مالک ہے', audio: '', hasWordTimings: false, wordSegments: null },
        { number: 5, numberInSurah: 5, juz: 1, page: 1, indopakPage: 1, arabic: 'اِيَّاكَ نَعْبُدُ وَاِيَّاكَ نَسْتَعِيْنُ', words: ['اِيَّاكَ', 'نَعْبُدُ', 'وَاِيَّاكَ', 'نَسْتَعِيْنُ'], english: 'It is You we worship and You we ask for help.', urdu: 'ہم تیری ہی عبادت کرتے ہیں اور تجھی سے مدد چاہتے ہیں', audio: '', hasWordTimings: false, wordSegments: null },
        { number: 6, numberInSurah: 6, juz: 1, page: 1, indopakPage: 1, arabic: 'اِهْدِنَا الصِّرَاطَ الْمُسْتَقِيْمَ', words: ['اِهْدِنَا', 'الصِّرَاطَ', 'الْمُسْتَقِيْمَ'], english: 'Guide us to the straight path.', urdu: 'ہمیں سیدھا راستہ دکھا', audio: '', hasWordTimings: false, wordSegments: null },
        { number: 7, numberInSurah: 7, juz: 1, page: 1, indopakPage: 1, arabic: 'صِرَاطَ الَّذِيْنَ اَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوْبِ عَلَيْهِمْ وَلَا الضَّآلِّيْنَ', words: ['صِرَاطَ', 'الَّذِيْنَ', 'اَنْعَمْتَ', 'عَلَيْهِمْ', 'غَيْرِ', 'الْمَغْضُوْبِ', 'عَلَيْهِمْ', 'وَلَا', 'الضَّآلِّيْنَ'], english: 'The path of those upon whom You have bestowed favor, not of those who have evoked anger or of those who are astray.', urdu: 'ان لوگوں کا راستہ جن پر تو نے انعام کیا، نہ کہ ان کا جن پر غضب ہوا اور نہ گمراہوں کا', audio: '', hasWordTimings: false, wordSegments: null },
      ],
    });
  }

  res.status(503).json({
    error: 'Unable to fetch Surah from external Quran APIs right now.',
  });
});

paymentsAndQuranRouter.get('/quran/mushaf/page/:pageNumber', async (req, res) => {
  const pageNumber = clampMushafPage(Number(req.params.pageNumber) || 1);
  const reciter = String(req.query.reciter || 'ar.alafasy');
  const { pages, pagination } = ensureIndopakMushafLoaded();
  const lines = pages[String(pageNumber)];
  const meta = pagination.find((p) => p.page === pageNumber);

  if (!lines || !meta) {
    return res.status(404).json({ error: `IndoPak Mushaf page ${pageNumber} unavailable.` });
  }

  const verseKeysSet = new Set<string>();
  const surahNumbersSet = new Set<number>();
  for (const line of lines) {
    if (line.sura) surahNumbersSet.add(line.sura);
    for (const tok of line.tokens ?? []) {
      if (tok.ref) {
        verseKeysSet.add(tok.ref);
        const sNum = Number(tok.ref.split(':')[0]);
        if (sNum) surahNumbersSet.add(sNum);
      }
    }
  }
  const surahNumbers = Array.from(surahNumbersSet).sort((a, b) => a - b);
  const verseKeys = Array.from(verseKeysSet);
  const juzNumber = inferJuzFromVerseKey(meta.from);

  // Attach audio URLs for the Surahs appearing on this page in parallel with soft timeout
  const audioByVerse: Record<string, string> = {};
  const textByVerse: Record<string, { english: string; urdu: string; surahName: string }> = {};
  await Promise.all(
    surahNumbers.map(async (sNum) => {
      try {
        const sData = await Promise.race([
          fetchAndCacheSurahAudioAndText(sNum, reciter, 'indopak', 'en.sahih', 'ur.jalandhry'),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
        ]);
        if (sData && Array.isArray(sData.ayahs)) {
          for (const a of sData.ayahs as {
            numberInSurah: number;
            audio?: string;
            english?: string;
            urdu?: string;
          }[]) {
            const vk = `${sNum}:${a.numberInSurah}`;
            if (verseKeysSet.has(vk)) {
              audioByVerse[vk] = a.audio || '';
              textByVerse[vk] = {
                english: a.english || '',
                urdu: a.urdu || '',
                surahName:
                  sData.surah?.englishName || ALL_114_SURAHS[sNum - 1]?.englishName || '',
              };
            }
          }
        }
      } catch {
        // Page layout still renders completely even if audio API fails
      }
    })
  );

  return res.json({
    pageNumber,
    totalPages: MUSHAF_TOTAL_PAGES,
    layoutName: 'IndoPak 15-Line Mushaf (Qudratullah)',
    fromVerse: meta.from,
    toVerse: meta.to,
    juzNumber,
    surahNumbers,
    surahs: surahNumbers.map((n) => ALL_114_SURAHS[n - 1]).filter(Boolean),
    verseKeys,
    lines,
    audioByVerse,
    textByVerse,
  });
});

paymentsAndQuranRouter.get('/quran/books', (_req, res) => {
  const books = db
    .prepare(
      `SELECT b.id, b.subject_id, s.name AS subject_name, b.title, b.description, b.page_count, b.sort_order
       FROM books b
       JOIN subjects s ON s.id = b.subject_id
       WHERE b.is_published = 1
       ORDER BY b.sort_order ASC, b.id ASC`
    )
    .all();
  res.json({ books });
});

paymentsAndQuranRouter.get('/quran/user-data', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.id;
  const bookmarks = db
    .prepare('SELECT * FROM quran_bookmarks WHERE user_id = ? ORDER BY created_at DESC')
    .all(uid);
  const collections = db
    .prepare('SELECT * FROM quran_bookmark_collections WHERE user_id = ? ORDER BY name ASC')
    .all(uid);
  const mushafBookmarks = db
    .prepare('SELECT * FROM quran_mushaf_bookmarks WHERE user_id = ? ORDER BY page_number ASC')
    .all(uid);
  const notes = db
    .prepare('SELECT * FROM quran_notes WHERE user_id = ? ORDER BY updated_at DESC')
    .all(uid);
  const history = db
    .prepare('SELECT * FROM quran_reading_history WHERE user_id = ?')
    .get(uid) as
    | {
        user_id: number;
        surah_number: number;
        ayah_number: number;
        page_number: number;
        last_mushaf_page?: number;
        script_mode: string;
        preferences_json?: string;
        updated_at: string;
      }
    | undefined;
  const recentReads = db
    .prepare(
      'SELECT * FROM quran_recent_reads WHERE user_id = ? ORDER BY visited_at DESC LIMIT 20'
    )
    .all(uid);

  let preferences = mergeQuranPreferences(null);
  if (history?.preferences_json) {
    try {
      preferences = mergeQuranPreferences(JSON.parse(history.preferences_json));
    } catch {
      // default
    }
  }

  res.json({
    bookmarks,
    collections,
    mushafBookmarks,
    notes,
    history: history ?? null,
    recentReads,
    preferences,
  });
});

paymentsAndQuranRouter.post('/quran/collections', requireAuth, (req: AuthedRequest, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!name || name.toLowerCase() === 'all' || name.toLowerCase() === 'unfiled') {
    return res.status(400).json({ error: 'Please enter a valid collection name.' });
  }
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO quran_bookmark_collections (user_id, name) VALUES (?, ?)`
    )
    .run(req.authUser!.id, name);
  const row = db
    .prepare('SELECT * FROM quran_bookmark_collections WHERE user_id = ? AND name = ?')
    .get(req.authUser!.id, name);
  res.json({ ok: true, created: info.changes > 0, collection: row });
});

paymentsAndQuranRouter.delete(
  '/quran/collections/:id',
  requireAuth,
  (req: AuthedRequest, res) => {
    const uid = req.authUser!.id;
    const col = db
      .prepare('SELECT id, name FROM quran_bookmark_collections WHERE id = ? AND user_id = ?')
      .get(Number(req.params.id), uid) as { id: number; name: string } | undefined;
    if (col) {
      db.prepare(
        "UPDATE quran_bookmarks SET collection_name = 'Unfiled' WHERE user_id = ? AND collection_name = ?"
      ).run(uid, col.name);
      db.prepare('DELETE FROM quran_bookmark_collections WHERE id = ? AND user_id = ?').run(
        col.id,
        uid
      );
    }
    res.json({ ok: true });
  }
);

paymentsAndQuranRouter.post('/quran/bookmarks', requireAuth, (req: AuthedRequest, res) => {
  const { surahNumber, ayahNumber, surahName, label, collectionName } = req.body ?? {};
  const sNum = Math.min(114, Math.max(1, Number(surahNumber) || 1));
  const aNum = Math.max(1, Number(ayahNumber) || 1);
  const safeCollection = String(collectionName || 'Unfiled').trim().slice(0, 60) || 'Unfiled';
  if (safeCollection !== 'Unfiled') {
    db.prepare(
      'INSERT OR IGNORE INTO quran_bookmark_collections (user_id, name) VALUES (?, ?)'
    ).run(req.authUser!.id, safeCollection);
  }
  db.prepare(
    `INSERT INTO quran_bookmarks (user_id, surah_number, ayah_number, surah_name, label, collection_name)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, surah_number, ayah_number) DO UPDATE SET
       surah_name = excluded.surah_name,
       label = excluded.label,
       collection_name = excluded.collection_name`
  ).run(
    req.authUser!.id,
    sNum,
    aNum,
    String(surahName || `Surah ${sNum}`),
    String(label || ''),
    safeCollection
  );
  res.json({ ok: true });
});

paymentsAndQuranRouter.delete('/quran/bookmarks/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM quran_bookmarks WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.authUser!.id
  );
  res.json({ ok: true });
});

paymentsAndQuranRouter.post('/quran/mushaf-bookmarks', requireAuth, (req: AuthedRequest, res) => {
  const pageNumber = clampMushafPage(Number(req.body?.pageNumber) || 1);
  const label = String(req.body?.label || `Page ${pageNumber}`).slice(0, 80);
  db.prepare(
    `INSERT INTO quran_mushaf_bookmarks (user_id, page_number, label)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, page_number) DO UPDATE SET
       label = excluded.label`
  ).run(req.authUser!.id, pageNumber, label);
  res.json({ ok: true });
});

paymentsAndQuranRouter.delete(
  '/quran/mushaf-bookmarks/:pageNumber',
  requireAuth,
  (req: AuthedRequest, res) => {
    const pageNumber = clampMushafPage(Number(req.params.pageNumber) || 1);
    db.prepare('DELETE FROM quran_mushaf_bookmarks WHERE user_id = ? AND page_number = ?').run(
      req.authUser!.id,
      pageNumber
    );
    res.json({ ok: true });
  }
);

paymentsAndQuranRouter.post('/quran/notes', requireAuth, (req: AuthedRequest, res) => {
  const { surahNumber, ayahNumber, noteText } = req.body ?? {};
  const sNum = Math.min(114, Math.max(1, Number(surahNumber) || 1));
  const aNum = Math.max(1, Number(ayahNumber) || 1);
  const cleaned = String(noteText || '').trim();
  if (!cleaned) {
    db.prepare(
      'DELETE FROM quran_notes WHERE user_id = ? AND surah_number = ? AND ayah_number = ?'
    ).run(req.authUser!.id, sNum, aNum);
    return res.json({ ok: true, deleted: true });
  }
  db.prepare(
    `INSERT INTO quran_notes (user_id, surah_number, ayah_number, note_text, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, surah_number, ayah_number) DO UPDATE SET
       note_text = excluded.note_text,
       updated_at = datetime('now')`
  ).run(req.authUser!.id, sNum, aNum, cleaned);
  res.json({ ok: true });
});

paymentsAndQuranRouter.delete('/quran/notes/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM quran_notes WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.authUser!.id
  );
  res.json({ ok: true });
});

paymentsAndQuranRouter.post('/quran/history', requireAuth, (req: AuthedRequest, res) => {
  const { surahNumber, ayahNumber, pageNumber, lastMushafPage, scriptMode, skipRecent } =
    req.body ?? {};
  const uid = req.authUser!.id;
  const sNum = Math.min(114, Math.max(1, Number(surahNumber || 1)));
  const aNum = Math.max(1, Number(ayahNumber || 1));
  const pNum = clampMushafPage(Number(pageNumber || findIndopakPageForVerse(sNum, aNum)));
  const mushafPage = clampMushafPage(Number(lastMushafPage || pNum));
  const script = scriptMode === 'uthmani' ? 'uthmani' : 'indopak';

  db.prepare(
    `INSERT INTO quran_reading_history (user_id, surah_number, ayah_number, page_number, last_mushaf_page, script_mode, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       surah_number = excluded.surah_number,
       ayah_number = excluded.ayah_number,
       page_number = excluded.page_number,
       last_mushaf_page = CASE WHEN ? IS NOT NULL THEN excluded.last_mushaf_page ELSE quran_reading_history.last_mushaf_page END,
       script_mode = excluded.script_mode,
       updated_at = datetime('now')`
  ).run(uid, sNum, aNum, pNum, mushafPage, script, lastMushafPage ?? null);

  if (!skipRecent) {
    const surahMeta = ALL_114_SURAHS[sNum - 1];
    db.prepare(
      `INSERT INTO quran_recent_reads (user_id, surah_number, ayah_number, surah_name, surah_arabic_name, visited_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, surah_number) DO UPDATE SET
         ayah_number = excluded.ayah_number,
         surah_name = excluded.surah_name,
         surah_arabic_name = excluded.surah_arabic_name,
         visited_at = datetime('now')`
    ).run(
      uid,
      sNum,
      aNum,
      surahMeta?.englishName || `Surah ${sNum}`,
      surahMeta?.name || ''
    );
  }
  res.json({ ok: true });
});

paymentsAndQuranRouter.patch('/quran/preferences', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.id;
  const existing = db
    .prepare('SELECT preferences_json FROM quran_reading_history WHERE user_id = ?')
    .get(uid) as { preferences_json?: string } | undefined;
  let current = {};
  if (existing?.preferences_json) {
    try {
      current = JSON.parse(existing.preferences_json);
    } catch {
      current = {};
    }
  }
  const merged = mergeQuranPreferences({ ...current, ...(req.body ?? {}) });
  db.prepare(
    `INSERT INTO quran_reading_history (user_id, surah_number, ayah_number, page_number, last_mushaf_page, script_mode, preferences_json, updated_at)
     VALUES (?, 1, 1, 1, 1, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       script_mode = excluded.script_mode,
       preferences_json = excluded.preferences_json,
       updated_at = datetime('now')`
  ).run(uid, merged.script, JSON.stringify(merged));
  res.json({ ok: true, preferences: merged });
});

// ============ BOOKS & READING CLASSROOM ANNOTATIONS ============
paymentsAndQuranRouter.get('/books/:id/file', (req: AuthedRequest, res) => {
  const book = db
    .prepare('SELECT file_name, is_published FROM books WHERE id = ?')
    .get(Number(req.params.id)) as { file_name: string; is_published: number } | undefined;
  if (!book) return res.status(404).json({ error: 'Book not found.' });

  if (!book.is_published) {
    const canViewDraft =
      req.authUser &&
      req.authUser.accountStatus === 'active' &&
      (req.authUser.activeMode === 'admin' || req.authUser.activeMode === 'teacher');
    if (!canViewDraft) {
      return res.status(403).json({ error: 'Unpublished book requires active staff access.' });
    }
  }

  const baseDir = path.resolve(BOOKS_STORAGE_DIR);
  const fullPath = path.resolve(baseDir, book.file_name);
  if (!fullPath.startsWith(baseDir + path.sep)) {
    return res.status(403).json({ error: 'Invalid book file path.' });
  }
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'PDF missing.' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(fullPath)}"`);
  fs.createReadStream(fullPath).pipe(res);
});

paymentsAndQuranRouter.get('/books/:id/annotations', requireAuth, (req: AuthedRequest, res) => {
  const bookId = Number(req.params.id);
  const studentId = Number(req.query.studentId || req.authUser!.studentId || 0);
  const pageNumber = Number(req.query.pageNumber || 1);
  const sessionDate = String(
    req.query.sessionDate || new Date().toISOString().slice(0, 10)
  );
  if (
    req.authUser!.activeMode === 'student' &&
    studentId !== req.authUser!.studentId
  ) {
    return res.status(403).json({ error: 'Cannot view another student’s annotations.' });
  }
  if (req.authUser!.activeMode === 'teacher') {
    const enrolled = db
      .prepare('SELECT id FROM enrollments WHERE teacher_id = ? AND student_id = ? LIMIT 1')
      .get(req.authUser!.teacherId ?? 0, studentId);
    if (!enrolled) {
      return res.status(403).json({ error: 'Student is not assigned to you.' });
    }
  }
  const row = db
    .prepare(
      `SELECT * FROM book_annotations
       WHERE student_id = ? AND book_id = ? AND page_number = ? AND session_date = ?`
    )
    .get(studentId, bookId, pageNumber, sessionDate);
  res.json({ annotation: row ?? null });
});

paymentsAndQuranRouter.post('/books/:id/annotations', requireAuth, (req: AuthedRequest, res) => {
  if (req.authUser!.accountStatus !== 'active') {
    return res.status(403).json({ error: 'Active account required to save annotations.' });
  }
  const bookId = Number(req.params.id);
  const book = db.prepare('SELECT id FROM books WHERE id = ?').get(bookId);
  if (!book) return res.status(404).json({ error: 'Book not found.' });

  const { studentId, subjectId, pageNumber, sessionDate, annotationsJson, teacherReviewNote } =
    req.body ?? {};
  const targetStudentId =
    req.authUser!.activeMode === 'student'
      ? req.authUser!.studentId!
      : Number(studentId);
  if (!targetStudentId || !subjectId) {
    return res.status(400).json({ error: 'Student and subject required.' });
  }

  if (req.authUser!.activeMode === 'teacher') {
    const enrolled = db
      .prepare('SELECT id FROM enrollments WHERE teacher_id = ? AND student_id = ? LIMIT 1')
      .get(req.authUser!.teacherId ?? 0, targetStudentId);
    if (!enrolled) {
      return res.status(403).json({ error: 'Student is not assigned to you.' });
    }
  }

  db.prepare(
    `INSERT INTO book_annotations (
      student_id, subject_id, book_id, page_number, session_date,
      author_user_id, author_role, annotations_json, teacher_review_note, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(student_id, subject_id, book_id, page_number, session_date) DO UPDATE SET
      annotations_json = excluded.annotations_json,
      teacher_review_note = COALESCE(NULLIF(excluded.teacher_review_note, ''), book_annotations.teacher_review_note),
      author_user_id = excluded.author_user_id,
      author_role = excluded.author_role,
      updated_at = datetime('now')`
  ).run(
    targetStudentId,
    Number(subjectId),
    bookId,
    Number(pageNumber || 1),
    String(sessionDate || new Date().toISOString().slice(0, 10)),
    req.authUser!.id,
    req.authUser!.activeMode,
    JSON.stringify(annotationsJson ?? []),
    req.authUser!.activeMode === 'student' ? '' : String(teacherReviewNote || '')
  );
  res.json({ ok: true });
});

// ============ LIVE CLASSROOM EVIDENCE & CHAT ============
paymentsAndQuranRouter.get('/classroom/:classSessionId', requireAuth, (req: AuthedRequest, res) => {
  const classId = Number(req.params.classSessionId);
  const session = db
    .prepare(
      `SELECT cs.*, s.name AS subject_name, su.full_name AS student_name, tu.full_name AS teacher_name,
              st.user_id AS student_user_id, t.user_id AS teacher_user_id
       FROM class_sessions cs
       JOIN subjects s ON s.id = cs.subject_id
       JOIN students st ON st.id = cs.student_id
       JOIN users su ON su.id = st.user_id
       JOIN teachers t ON t.id = cs.teacher_id
       JOIN users tu ON tu.id = t.user_id
       WHERE cs.id = ?`
    )
    .get(classId) as Record<string, unknown> | undefined;
  if (!session) return res.status(404).json({ error: 'Classroom session not found.' });

  const uid = req.authUser!.id;
  if (
    req.authUser!.activeMode !== 'admin' &&
    uid !== Number(session.student_user_id) &&
    uid !== Number(session.teacher_user_id)
  ) {
    return res.status(403).json({ error: 'You are not a participant in this class.' });
  }

  const messages = db
    .prepare('SELECT * FROM classroom_messages WHERE class_session_id = ? ORDER BY id ASC')
    .all(classId);

  const iceServers: { urls: string; username?: string; credential?: string }[] = [
    { urls: process.env.WEBRTC_STUN_URL || 'stun:stun.l.google.com:19302' },
  ];
  if (process.env.WEBRTC_TURN_URL) {
    iceServers.push({
      urls: process.env.WEBRTC_TURN_URL,
      username: process.env.WEBRTC_TURN_USERNAME,
      credential: process.env.WEBRTC_TURN_CREDENTIAL,
    });
  }

  res.json({
    session,
    messages,
    iceServers,
    turnConfigured: Boolean(process.env.WEBRTC_TURN_URL),
  });
});

paymentsAndQuranRouter.post('/classroom/:classSessionId/presence', requireAuth, (req: AuthedRequest, res) => {
  if (req.authUser!.accountStatus !== 'active') {
    return res.status(403).json({ error: 'Active account required to log classroom presence.' });
  }
  const classId = Number(req.params.classSessionId);
  const rawAction = String(req.body?.action || 'join');
  const action: 'join' | 'heartbeat' | 'leave' =
    rawAction === 'leave' ? 'leave' : rawAction === 'heartbeat' ? 'heartbeat' : 'join';

  const session = db
    .prepare(
      `SELECT cs.*, st.user_id AS student_user_id, t.user_id AS teacher_user_id
       FROM class_sessions cs
       JOIN students st ON st.id = cs.student_id
       JOIN teachers t ON t.id = cs.teacher_id
       WHERE cs.id = ?`
    )
    .get(classId) as Record<string, unknown> | undefined;
  if (!session) return res.status(404).json({ error: 'Class not found.' });

  const uid = req.authUser!.id;
  const isTeacher = uid === Number(session.teacher_user_id);
  const isStudent = uid === Number(session.student_user_id);
  if (!isTeacher && !isStudent) {
    return res.status(403).json({ error: 'Only the assigned teacher or student can log class presence.' });
  }

  if (session.status !== 'Scheduled') {
    return res.status(409).json({
      error: `Presence cannot be logged because class session is ${session.status}.`,
    });
  }

  const nowMs = Date.now();
  const windowCheck = evaluateClassroomJoinWindow({
    scheduledStartUtc: String(session.scheduled_start_utc),
    scheduledEndUtc: String(session.scheduled_end_utc),
    now: new Date(nowMs),
  });
  if (!windowCheck.allowed) {
    return res.status(403).json({ error: windowCheck.reason });
  }

  const nowIso = new Date(nowMs).toISOString();
  const prevBeat = isTeacher
    ? (session.teacher_last_heartbeat_at as string | null) || (session.teacher_join_time as string | null)
    : (session.student_last_heartbeat_at as string | null) || (session.student_join_time as string | null);
  const deltaSec =
    action === 'heartbeat' || action === 'leave'
      ? prevBeat
        ? Math.max(0, Math.min(120, Math.round((nowMs - new Date(prevBeat).getTime()) / 1000)))
        : 0
      : 0;

  if (isTeacher) {
    if (action === 'join') {
      db.prepare(
        `UPDATE class_sessions
         SET teacher_join_time = COALESCE(teacher_join_time, ?),
             teacher_last_heartbeat_at = COALESCE(teacher_last_heartbeat_at, ?),
             teacher_attendance_status = 'present'
         WHERE id = ?`
      ).run(nowIso, nowIso, classId);
    } else if (action === 'heartbeat') {
      db.prepare(
        `UPDATE class_sessions
         SET teacher_join_time = COALESCE(teacher_join_time, ?),
             teacher_last_heartbeat_at = ?,
             teacher_presence_seconds = COALESCE(teacher_presence_seconds, 0) + ?,
             teacher_attendance_status = 'present'
         WHERE id = ?`
      ).run(nowIso, nowIso, deltaSec, classId);
    } else {
      db.prepare(
        `UPDATE class_sessions
         SET teacher_leave_time = ?,
             teacher_last_heartbeat_at = ?,
             teacher_presence_seconds = COALESCE(teacher_presence_seconds, 0) + ?
         WHERE id = ?`
      ).run(nowIso, nowIso, deltaSec, classId);
    }
  } else if (isStudent) {
    if (action === 'join') {
      db.prepare(
        `UPDATE class_sessions
         SET student_join_time = COALESCE(student_join_time, ?),
             student_last_heartbeat_at = COALESCE(student_last_heartbeat_at, ?),
             student_attendance_status = 'present'
         WHERE id = ?`
      ).run(nowIso, nowIso, classId);
    } else if (action === 'heartbeat') {
      db.prepare(
        `UPDATE class_sessions
         SET student_join_time = COALESCE(student_join_time, ?),
             student_last_heartbeat_at = ?,
             student_presence_seconds = COALESCE(student_presence_seconds, 0) + ?,
             student_attendance_status = 'present'
         WHERE id = ?`
      ).run(nowIso, nowIso, deltaSec, classId);
    } else {
      db.prepare(
        `UPDATE class_sessions
         SET student_leave_time = ?,
             student_last_heartbeat_at = ?,
             student_presence_seconds = COALESCE(student_presence_seconds, 0) + ?
         WHERE id = ?`
      ).run(nowIso, nowIso, deltaSec, classId);
    }
  }

  const updated = db.prepare('SELECT * FROM class_sessions WHERE id = ?').get(classId);
  res.json({ session: updated });
});

paymentsAndQuranRouter.post('/classroom/:classSessionId/messages', requireAuth, (req: AuthedRequest, res) => {
  const classId = Number(req.params.classSessionId);
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Message cannot be empty.' });

  const session = db
    .prepare(
      `SELECT cs.id, st.user_id AS student_user_id, t.user_id AS teacher_user_id
       FROM class_sessions cs
       JOIN students st ON st.id = cs.student_id
       JOIN teachers t ON t.id = cs.teacher_id
       WHERE cs.id = ?`
    )
    .get(classId) as
    | { id: number; student_user_id: number; teacher_user_id: number }
    | undefined;
  if (!session) return res.status(404).json({ error: 'Classroom session not found.' });

  const uid = req.authUser!.id;
  if (
    req.authUser!.activeMode !== 'admin' &&
    uid !== session.student_user_id &&
    uid !== session.teacher_user_id
  ) {
    return res.status(403).json({ error: 'You are not a participant in this class.' });
  }

  const info = db
    .prepare(
      `INSERT INTO classroom_messages (class_session_id, sender_user_id, sender_name, message)
       VALUES (?, ?, ?, ?)`
    )
    .run(classId, req.authUser!.id, req.authUser!.fullName, message);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

// ============ DIRECT MESSAGING & NOTIFICATIONS ============
paymentsAndQuranRouter.get('/messages', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.id;
  const messages = db
    .prepare(
      `SELECT m.*, su.full_name AS sender_name, su.role AS sender_role,
              ru.full_name AS recipient_name, ru.role AS recipient_role
       FROM chat_messages m
       JOIN users su ON su.id = m.sender_user_id
       JOIN users ru ON ru.id = m.recipient_user_id
       WHERE m.sender_user_id = ? OR m.recipient_user_id = ?
       ORDER BY m.created_at ASC`
    )
    .all(uid, uid);

  let contacts: unknown[] = [];
  if (req.authUser!.activeMode === 'student') {
    contacts = db
      .prepare(
        `SELECT DISTINCT u.id, u.full_name, u.role
         FROM users u
         LEFT JOIN teachers t ON t.user_id = u.id
         LEFT JOIN enrollments e ON e.teacher_id = t.id AND e.student_id = ?
         WHERE u.role = 'admin' OR e.id IS NOT NULL`
      )
      .all(req.authUser!.studentId ?? null);
  } else if (req.authUser!.activeMode === 'teacher') {
    contacts = db
      .prepare(
        `SELECT DISTINCT u.id, u.full_name, u.role
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN enrollments e ON e.student_id = s.id AND e.teacher_id = ?
         WHERE u.role = 'admin' OR e.id IS NOT NULL`
      )
      .all(req.authUser!.teacherId ?? null);
  } else {
    contacts = db
      .prepare('SELECT id, full_name, role FROM users WHERE id != ?')
      .all(uid);
  }

  res.json({ messages, contacts });
});

paymentsAndQuranRouter.post('/messages', requireAuth, (req: AuthedRequest, res) => {
  const recipientUserId = Number(req.body?.recipientUserId);
  const message = String(req.body?.message || '').trim();
  if (!recipientUserId || !message) {
    return res.status(400).json({ error: 'Recipient and message required.' });
  }
  const recipient = db
    .prepare('SELECT id, role FROM users WHERE id = ?')
    .get(recipientUserId) as { id: number; role: string } | undefined;
  if (!recipient) return res.status(404).json({ error: 'Recipient not found.' });

  if (req.authUser!.activeMode === 'student') {
    if (recipient.role === 'student') {
      return res
        .status(403)
        .json({ error: 'Students cannot message other students directly.' });
    }
    if (recipient.role !== 'admin') {
      const assigned = db
        .prepare(
          `SELECT e.id FROM enrollments e
           JOIN teachers t ON t.id = e.teacher_id
           WHERE e.student_id = ? AND t.user_id = ? LIMIT 1`
        )
        .get(req.authUser!.studentId ?? 0, recipientUserId);
      if (!assigned) {
        return res
          .status(403)
          .json({ error: 'Students can only message administrators or their assigned teachers.' });
      }
    }
  } else if (req.authUser!.activeMode === 'teacher' && recipient.role !== 'admin') {
    const assigned = db
      .prepare(
        `SELECT e.id FROM enrollments e
         JOIN students s ON s.id = e.student_id
         WHERE e.teacher_id = ? AND s.user_id = ? LIMIT 1`
      )
      .get(req.authUser!.teacherId ?? 0, recipientUserId);
    if (!assigned) {
      return res
        .status(403)
        .json({ error: 'Teachers can only message administrators or assigned students.' });
    }
  }

  const info = db
    .prepare(
      'INSERT INTO chat_messages (sender_user_id, recipient_user_id, message) VALUES (?, ?, ?)'
    )
    .run(req.authUser!.id, recipientUserId, message);
  createNotification({
    userId: recipientUserId,
    type: 'message',
    title: `New message from ${req.authUser!.fullName}`,
    body: message.slice(0, 120),
    link: 'dashboard',
  });
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

paymentsAndQuranRouter.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.authUser!.id
  );
  res.json({ ok: true });
});

// ============ AI SUPPORT CHATBOT (Gemini Server-Side + FAQ Fallback) ============
paymentsAndQuranRouter.post(
  '/chatbot',
  rateLimit(25, 60_000),
  async (req: AuthedRequest, res) => {
    const message = String(req.body?.message || '').trim();
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
    if (!message) {
      return res.status(400).json({ error: 'Message is required.' });
    }

    const faqs = db
      .prepare('SELECT question, answer, language FROM chatbot_faq ORDER BY sort_order ASC')
      .all() as { question: string; answer: string; language: string }[];
    const settings = db
      .prepare('SELECT academy_name, whatsapp_contact, support_email, trial_classes_count FROM admin_settings WHERE id = 1')
      .get() as Record<string, unknown>;

    // Build strictly scoped user context ONLY if authenticated (never leak other users or admin data)
    let userContext = 'Visitor (not logged in). Only provide public academy information.';
    if (req.authUser) {
      userContext = `Authenticated ${req.authUser.role}: ${req.authUser.fullName}, Country: ${req.authUser.country}, Language: ${req.authUser.preferredLanguage}.`;
      if (req.authUser.role === 'student' && req.authUser.studentId) {
        const unpaidCount = (
          db
            .prepare(
              "SELECT COUNT(*) as c, COALESCE(SUM(amount), 0) as total FROM student_fee_entries WHERE student_id = ? AND status = 'unpaid'"
            )
            .get(req.authUser.studentId) as { c: number; total: number }
        );
        userContext += ` Own unpaid fee entries: ${unpaidCount.c} (raw sum ${unpaidCount.total}; check dashboard for USD vs PKR separation).`;
      } else if (req.authUser.role === 'teacher' && req.authUser.teacherId) {
        const t = db
          .prepare('SELECT default_hourly_rate, currency FROM teachers WHERE id = ?')
          .get(req.authUser.teacherId) as { default_hourly_rate: number; currency: string };
        userContext += ` Own default hourly rate: ${t.default_hourly_rate} ${t.currency}.`;
      }
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const systemInstruction = `You are the polite, concise Support Assistant for ${settings.academy_name}.
Respond in the user's language (English, Urdu, or Roman Urdu). Keep answers short and clear (2-4 sentences).
Rules:
- Never invent booking statuses, payment receipts, or Quranic verses.
- Never reveal another user's private info or admin-only data.
- Escalate unresolved requests to human support (${settings.support_email} or WhatsApp ${settings.whatsapp_contact}).
Academy policy facts:
- ${settings.trialClassesCount} free trial classes available via visitor booking without creating an account.
- Five subjects: Noorani Qaida, Tajweed, Nazra Quran, Hifz-ul-Quran, Islamic Studies.
- Pricing is strictly hourly (teacher default or individual student rate in PKR or USD); no fixed packages or wallets.
- Fees accrue only for completed classes or unnotified student absence when teacher attended; teacher absence = $0 fee and $0 earning; student advance cancellation before start = $0 fee.
- Payments use Safepay after a 7-day cycle (min $10 USD or PKR equivalent).
- User scope: ${userContext}
FAQ reference: ${JSON.stringify(faqs)}`;

        const contents = [
          ...history.map((h: { role: string; text: string }) => ({
            role: h.role === 'model' ? 'model' : 'user',
            parts: [{ text: String(h.text) }],
          })),
          { role: 'user', parts: [{ text: message }] },
        ];

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: { systemInstruction },
        });
        if (response.text) {
          return res.json({
            reply: response.text.trim(),
            provider: 'gemini-4-hydrogen',
          });
        }
      } catch (err) {
        console.warn('Gemini chatbot fallback triggered:', err);
      }
    }

    // Smart deterministic FAQ fallback
    const lower = message.toLowerCase();
    const matched = faqs.find((f) => {
      const words = f.question.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      return words.some((w) => lower.includes(w));
    });
    const fallbackReply = matched
      ? matched.answer
      : `As-salamu alaykum! ${settings.academy_name} offers 3 free trial classes across Noorani Qaida, Tajweed, Nazra Quran, Hifz-ul-Quran, and Islamic Studies with transparent hourly rates (PKR/USD). For personal support, reach us on WhatsApp (${settings.whatsapp_contact}) or email ${settings.support_email}.`;

    res.json({ reply: fallbackReply, provider: 'faq_fallback' });
  }
);
