import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  OAUTH_STATE_COOKIE,
  homeUrl,
  robloxOAuthConfigured,
  robloxRedirectUri,
  sessionCookieOptions,
} from '@/lib/auth';

export async function GET(req: Request) {
  if (!robloxOAuthConfigured()) {
    const url = homeUrl(req);
    url.searchParams.set('auth_error', 'not_configured');
    return NextResponse.redirect(url);
  }

  const state = randomBytes(24).toString('base64url');
  const authorize = new URL('https://apis.roblox.com/oauth/v1/authorize');
  authorize.searchParams.set('client_id', process.env.ROBLOX_CLIENT_ID!);
  authorize.searchParams.set('redirect_uri', robloxRedirectUri(req));
  authorize.searchParams.set('scope', 'openid profile');
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('prompt', 'login consent select_account');
  authorize.searchParams.set('state', state);

  const response = NextResponse.redirect(authorize);
  response.cookies.set(OAUTH_STATE_COOKIE, state, sessionCookieOptions(600));
  return response;
}
