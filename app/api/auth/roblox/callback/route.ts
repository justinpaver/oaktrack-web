import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE,
  createSessionToken,
  homeUrl,
  robloxOAuthConfigured,
  sessionCookieOptions,
} from '@/lib/auth';

type RobloxUserInfo = {
  sub?: string;
  name?: string;
  nickname?: string;
  preferred_username?: string;
  picture?: string | null;
};

function fail(req: Request, reason: string) {
  const url = homeUrl(req);
  url.searchParams.set('auth_error', reason);
  const response = NextResponse.redirect(url);
  response.cookies.delete(OAUTH_STATE_COOKIE);
  return response;
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const oauthError = params.get('error');
  if (oauthError) return fail(req, params.get('error_description') || oauthError);
  if (!robloxOAuthConfigured()) return fail(req, 'not_configured');

  const code = params.get('code');
  const state = params.get('state');
  const expectedState = (await cookies()).get(OAUTH_STATE_COOKIE)?.value;
  if (!code || !state || !expectedState || state !== expectedState) return fail(req, 'invalid_state');

  try {
    const tokenResponse = await fetch('https://apis.roblox.com/oauth/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: process.env.ROBLOX_CLIENT_ID!,
        client_secret: process.env.ROBLOX_CLIENT_SECRET!,
      }),
      cache: 'no-store',
    });
    if (!tokenResponse.ok) {
      console.error('Roblox token exchange failed', tokenResponse.status, await tokenResponse.text());
      return fail(req, 'token_exchange_failed');
    }
    const tokens = (await tokenResponse.json()) as { access_token?: string };
    if (!tokens.access_token) return fail(req, 'token_exchange_failed');

    const userResponse = await fetch('https://apis.roblox.com/oauth/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      cache: 'no-store',
    });
    if (!userResponse.ok) {
      console.error('Roblox userinfo failed', userResponse.status, await userResponse.text());
      return fail(req, 'profile_unavailable');
    }
    const info = (await userResponse.json()) as RobloxUserInfo;
    const userId = Number(info.sub);
    if (!Number.isInteger(userId) || userId <= 0 || !info.preferred_username) return fail(req, 'invalid_profile');

    const successUrl = homeUrl(req);
    successUrl.searchParams.set('auth', 'success');
    const response = NextResponse.redirect(successUrl);
    response.cookies.set(
      SESSION_COOKIE,
      createSessionToken({
        userId,
        username: info.preferred_username,
        displayName: info.name || info.nickname || info.preferred_username,
        picture: typeof info.picture === 'string' && info.picture.startsWith('https://') ? info.picture : null,
      }),
      sessionCookieOptions(),
    );
    response.cookies.delete(OAUTH_STATE_COOKIE);
    return response;
  } catch (error) {
    console.error('Roblox OAuth callback failed', error);
    return fail(req, 'oauth_failed');
  }
}
