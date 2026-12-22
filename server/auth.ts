import crypto from 'node:crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { db } from './db';
import type { AuthUser, UserRole } from '../src/shared/types';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export const SESSION_COOKIE_NAME = 'iqa_session';

interface SessionPayload {
  userId: number;
  activeMode: UserRole;
  exp: number;
}

export function isSecureRequest(req?: Request): boolean {
  if (!req) return process.env.NODE_ENV === 'production';
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  return (
    Boolean(req.secure) ||
    forwardedProto === 'https' ||
    origin.startsWith('https://')
  );
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed.userId || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(req?: Request): CookieOptions {
  const secure = isSecureRequest(req);
  if (secure) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    } as CookieOptions;
  }
  return {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export function setSessionCookie(
  res: Response,
  userId: number,
  activeMode: UserRole,
  req?: Request
): string {
  const token = signSessionToken({
    userId,
    activeMode,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req));
  return token;
}

export function clearSessionCookie(res: Response, req?: Request) {
  const opts = getSessionCookieOptions(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    path: opts.path,
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    ...(opts.partitioned ? { partitioned: true } : {}),
  } as CookieOptions);
}

export function ensureRoleProfileRow(
  userId: number,
  role: UserRole,
  canTeachAsAdmin: boolean
): { studentId: number | null; teacherId: number | null } {
  if (role === 'student') {
    db.prepare('INSERT OR IGNORE INTO students (user_id) VALUES (?)').run(userId);
  }
  if (role === 'teacher' || (role === 'admin' && canTeachAsAdmin)) {
    db.prepare(
      `INSERT OR IGNORE INTO teachers (user_id, bio, qualifications, experience_years, default_hourly_rate, currency)
       VALUES (?, '', '', 1, 6.0, 'USD')`
    ).run(userId);
  }
  const st = db
    .prepare('SELECT id FROM students WHERE user_id = ?')
    .get(userId) as { id: number } | undefined;
  const tc = db
    .prepare('SELECT id FROM teachers WHERE user_id = ?')
    .get(userId) as { id: number } | undefined;
  return {
    studentId: st?.id ?? null,
    teacherId: tc?.id ?? null,
  };
}

export function getAuthUserById(
  userId: number,
  activeModeOverride?: UserRole
): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.role, u.can_teach_as_admin, u.full_name, u.first_name, u.last_name,
              u.country, u.country_code, u.timezone, u.preferred_language, u.preferred_currency,
              u.whatsapp, u.whatsapp_calling_code, u.whatsapp_number,
              u.email_notifications_enabled, u.pending_email,
              u.avatar_url, u.email_verified, u.account_status,
              s.id AS student_id, s.payment_preference, s.preferred_schedule_json,
              t.id AS teacher_id
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       LEFT JOIN teachers t ON t.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) return null;
  const role = row.role as UserRole;
  const canTeach = Boolean(row.can_teach_as_admin);
  let activeMode: UserRole = role;
  if (
    role === 'admin' &&
    canTeach &&
    (activeModeOverride === 'teacher' || activeModeOverride === 'admin')
  ) {
    activeMode = activeModeOverride;
  }

  let parsedSchedule = null;
  if (row.preferred_schedule_json) {
    try {
      parsedSchedule = JSON.parse(String(row.preferred_schedule_json));
    } catch {
      parsedSchedule = null;
    }
  }

  return {
    id: Number(row.id),
    email: String(row.email),
    role,
    activeMode,
    canTeachAsAdmin: canTeach,
    fullName: String(row.full_name),
    firstName: row.first_name ? String(row.first_name) : String(row.full_name).split(' ')[0] || '',
    lastName: row.last_name
      ? String(row.last_name)
      : String(row.full_name).split(' ').slice(1).join(' '),
    country: String(row.country),
    countryCode: row.country_code ? String(row.country_code) : 'PK',
    timezone: String(row.timezone),
    preferredLanguage: String(row.preferred_language),
    preferredCurrency: row.preferred_currency ? String(row.preferred_currency) : 'PKR',
    whatsapp: String(row.whatsapp),
    whatsappCallingCode: row.whatsapp_calling_code
      ? String(row.whatsapp_calling_code)
      : '+92',
    whatsappNumber: row.whatsapp_number ? String(row.whatsapp_number) : '',
    emailNotificationsEnabled:
      row.email_notifications_enabled === undefined
        ? true
        : Boolean(row.email_notifications_enabled),
    pendingEmail: row.pending_email ? String(row.pending_email) : null,
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    emailVerified: Boolean(row.email_verified),
    accountStatus: row.account_status as AuthUser['accountStatus'],
    studentId: row.student_id ? Number(row.student_id) : null,
    teacherId: row.teacher_id ? Number(row.teacher_id) : null,
    paymentPreference:
      row.payment_preference === 'online_safepay' ? 'online_safepay' : 'whatsapp_manual',
    preferredSchedule: parsedSchedule,
  };
}

export function authenticateCookieHeader(
  cookieHeader: string | undefined
): AuthUser | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key !== SESSION_COOKIE_NAME) continue;
    const rawVal = part.slice(idx + 1).trim();
    let token = rawVal;
    try {
      token = decodeURIComponent(rawVal);
    } catch {
      token = rawVal;
    }
    const payload = verifySessionToken(token);
    if (!payload) return null;
    const user = getAuthUserById(payload.userId, payload.activeMode);
    if (!user || user.accountStatus === 'suspended') return null;
    return user;
  }
  return null;
}

export interface AuthedRequest extends Request {
  authUser?: AuthUser;
  authTransport?: 'bearer' | 'cookie';
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function attachOptionalAuth(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
) {
  const bearerToken = extractBearerToken(req);
  if (bearerToken) {
    const payload = verifySessionToken(bearerToken);
    if (payload) {
      const user = getAuthUserById(payload.userId, payload.activeMode);
      if (user && user.accountStatus !== 'suspended') {
        req.authUser = user;
        req.authTransport = 'bearer';
        return next();
      }
    }
  }

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string') {
    const payload = verifySessionToken(cookieToken);
    if (payload) {
      const user = getAuthUserById(payload.userId, payload.activeMode);
      if (user && user.accountStatus !== 'suspended') {
        req.authUser = user;
        req.authTransport = 'cookie';
      }
    }
  }
  next();
}

export function verifyCsrfForCookieMutations(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }
  if (req.path === '/payments/safepay/webhook') {
    return next();
  }
  if (!req.authUser || req.authTransport !== 'cookie') {
    return next();
  }
  if (req.headers['x-requested-with']) {
    return next();
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    try {
      const originHost = new URL(origin).host;
      const expectedHost = String(
        req.get('x-forwarded-host') || req.get('host') || ''
      )
        .split(',')[0]
        .trim();
      if (expectedHost && originHost !== expectedHost) {
        return res.status(403).json({
          error: 'Cross-origin request rejected by CSRF protection.',
        });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
  }
  next();
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.authUser.accountStatus === 'suspended') {
    return res.status(403).json({ error: 'Your account has been suspended.' });
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.authUser.accountStatus === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended.' });
    }

    const effectiveRole =
      req.authUser.role === 'admin' && req.authUser.canTeachAsAdmin
        ? req.authUser.activeMode
        : req.authUser.role;

    if (!roles.includes(effectiveRole)) {
      return res
        .status(403)
        .json({ error: 'Insufficient permissions for this active role mode.' });
    }
    next();
  };
}

export function logAudit(params: {
  actorUserId: number | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: Record<string, unknown>;
}) {
  db.prepare(
    `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    params.actorUserId,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId !== undefined && params.entityId !== null
      ? String(params.entityId)
      : null,
    JSON.stringify(params.details ?? {})
  );
}

export function createNotification(params: {
  userId: number;
  type: string;
  title: string;
  body: string;
  link?: string;
}) {
  db.prepare(
    `INSERT INTO notifications (user_id, type, title, body, link)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    params.userId,
    params.type,
    params.title,
    params.body,
    params.link ?? null
  );
}

export function logEmail(params: {
  recipientEmail: string;
  subject: string;
  bodyPreview: string;
  status?: 'logged_sandbox' | 'sent' | 'failed';
  dedupeKey?: string | null;
}) {
  if (params.dedupeKey) {
    const existing = db
      .prepare('SELECT id FROM email_logs WHERE dedupe_key = ?')
      .get(params.dedupeKey);
    if (existing) return;
  }
  const settings = db
    .prepare('SELECT email_provider FROM admin_settings WHERE id = 1')
    .get() as { email_provider?: string } | undefined;
  const provider = settings?.email_provider || 'log';
  const status =
    params.status ?? (provider === 'log' ? 'logged_sandbox' : 'sent');

  db.prepare(
    `INSERT INTO email_logs (recipient_email, subject, body_preview, provider, status, dedupe_key)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    params.recipientEmail,
    params.subject,
    params.bodyPreview,
    provider,
    status,
    params.dedupeKey ?? null
  );
}

// Simple in-memory rate limiter for auth, booking, payment, and chatbot routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res
        .status(429)
        .json({ error: 'Too many requests. Please wait a moment and retry.' });
    }
    bucket.count += 1;
    next();
  };
}
