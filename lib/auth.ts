import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'oaktrack_session';
export const OAUTH_STATE_COOKIE = 'oaktrack_oauth_state';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

export type SessionUser = {
  userId: number;
  username: string;
  displayName: string;
  picture: string | null;
};

type SessionPayload = SessionUser & { iat: number; exp: number };

function sessionSecret() {
  // SESSION_SECRET is required. The old admin password (ADMIN_TOKEN) is deliberately
  // not used here: knowing it must not allow someone to forge an admin session.
  return process.env.SESSION_SECRET || '';
}

function base64Url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url');
}

function signature(data: string) {
  return createHmac('sha256', sessionSecret()).update(data).digest('base64url');
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createSessionToken(user: SessionUser, maxAge = SESSION_MAX_AGE) {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = { ...user, iat: now, exp: now + maxAge };
  const data = base64Url(JSON.stringify(payload));
  return `${data}.${signature(data)}`;
}

export function verifySessionToken(token: string | null | undefined): SessionUser | null {
  if (!token || !sessionSecret()) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig || !safeEqual(sig, signature(data))) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload || !Number.isInteger(payload.userId) || typeof payload.username !== 'string' || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      userId: payload.userId,
      username: payload.username,
      displayName: typeof payload.displayName === 'string' ? payload.displayName : payload.username,
      picture: typeof payload.picture === 'string' ? payload.picture : null,
    };
  } catch {
    return null;
  }
}

export async function getSession() {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export function sessionCookieOptions(maxAge = SESSION_MAX_AGE) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

export function robloxOAuthConfigured() {
  return Boolean(process.env.ROBLOX_CLIENT_ID && process.env.ROBLOX_CLIENT_SECRET && process.env.SESSION_SECRET);
}

export function robloxRedirectUri(req: Request) {
  return process.env.ROBLOX_REDIRECT_URI || new URL('/api/auth/roblox/callback', req.url).toString();
}

export function homeUrl(req: Request) {
  return new URL('/', req.url);
}
