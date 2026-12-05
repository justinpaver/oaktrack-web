import { NextResponse } from 'next/server';
import { checkAdminAccess } from '@/lib/admin';
import { SESSION_COOKIE, getSession, robloxOAuthConfigured } from '@/lib/auth';
import { checkGamepassOwnership, type GamepassOwnership } from '@/lib/gamepass';

export async function GET() {
  const user = await getSession();
  let isAdmin = false;
  let adminCheckFailed = false;
  let gamepassOwnership: GamepassOwnership | null = null;

  if (user) {
    // These two checks are independent, so ask Roblox in parallel.
    const [access, gamepass] = await Promise.all([
      checkAdminAccess(user.userId),
      checkGamepassOwnership(user.userId),
    ]);
    isAdmin = access.isAdmin;
    adminCheckFailed = access.checkFailed;
    gamepassOwnership = gamepass;
  }

  return NextResponse.json({
    user,
    oauthConfigured: robloxOAuthConfigured(),
    isAdmin,
    adminCheckFailed,
    gamepassOwnership,
  });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
