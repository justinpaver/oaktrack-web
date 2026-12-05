import { NextResponse } from 'next/server';
import { ADMIN_GROUP_ID, ADMIN_MIN_RANK, ADMIN_USER_IDS } from './admin-config';
import { getSession, type SessionUser } from './auth';

type RobloxGroupRoleEntry = {
  group?: { id?: number };
  role?: { rank?: number };
};

export type AdminAccess = {
  isAdmin: boolean;
  checkFailed: boolean;
};

/**
 * Admin access is checked live against Roblox rather than being stored in the
 * session, so a demotion takes effect immediately.
 */
export async function checkAdminAccess(userId: number): Promise<AdminAccess> {
  if (!Number.isInteger(userId) || userId <= 0) return { isAdmin: false, checkFailed: false };
  if (ADMIN_USER_IDS.includes(userId)) return { isAdmin: true, checkFailed: false };

  try {
    const response = await fetch(`https://groups.roblox.com/v1/users/${userId}/groups/roles`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      console.error('Roblox group role check failed', response.status);
      return { isAdmin: false, checkFailed: true };
    }

    const payload = (await response.json()) as { data?: RobloxGroupRoleEntry[] };
    const membership = Array.isArray(payload.data)
      ? payload.data.find((entry) => Number(entry.group?.id) === ADMIN_GROUP_ID)
      : undefined;
    const rank = membership?.role?.rank ?? 0;
    return { isAdmin: rank >= ADMIN_MIN_RANK, checkFailed: false };
  } catch (error) {
    console.error('Roblox group role check failed', error);
    return { isAdmin: false, checkFailed: true };
  }
}

export async function requireAdmin(): Promise<
  { user: SessionUser; response: null } | { user: SessionUser | null; response: NextResponse }
> {
  const user = await getSession();
  if (!user) {
    return {
      user: null,
      response: NextResponse.json({ error: 'Sign in with Roblox first.' }, { status: 401 }),
    };
  }

  const access = await checkAdminAccess(user.userId);
  if (!access.isAdmin) {
    return {
      user,
      response: NextResponse.json(
        {
          error: access.checkFailed
            ? 'Could not verify admin access with Roblox. Try again in a moment.'
            : 'Admin access required.',
        },
        { status: access.checkFailed ? 503 : 403 },
      ),
    };
  }

  return { user, response: null };
}
