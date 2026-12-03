import { NextResponse } from 'next/server';
import { SESSION_COOKIE, getSession, robloxOAuthConfigured } from '@/lib/auth';

export async function GET() {
  const user = await getSession();
  return NextResponse.json({ user, oauthConfigured: robloxOAuthConfigured() });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
