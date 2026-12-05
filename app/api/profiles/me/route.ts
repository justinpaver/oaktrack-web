import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { KEY, Profile, redis } from '@/lib/db';
import { checkGamepassOwnership } from '@/lib/gamepass';

function parseGamepassDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(at)) return null;
  if (at < Date.UTC(2006, 0, 1) || at > Date.now() + 24 * 60 * 60 * 1000) return null;
  return at;
}

export async function PATCH(req: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Sign in with Roblox first.' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const gamepass = body?.gamepass === true;
  let gamepassSince: number | null = null;

  if (gamepass) {
    const suppliedDate = body?.since;
    const parsedDate = parseGamepassDate(suppliedDate);
    if (suppliedDate !== undefined && suppliedDate !== null && suppliedDate !== '' && parsedDate === null) {
      return NextResponse.json({ error: 'Enter a valid date for when your 2x gamepass started.' }, { status: 400 });
    }

    // A public inventory gives a definitive answer, so do not let the saved
    // estimate claim a gamepass Roblox says the account does not own.
    const ownership = await checkGamepassOwnership(user.userId);
    if (ownership === 'does-not-own') {
      return NextResponse.json(
        {
          error:
            'Roblox does not show the permanent 2x Points gamepass on this account. If you just bought it, wait a moment and try again.',
        },
        { status: 400 },
      );
    }

    gamepassSince = parsedDate ?? Date.now();
  }

  try {
    const db = redis();
    const key = String(user.userId);
    const profile = await db.hget<Profile>(KEY, key);
    if (!profile) {
      return NextResponse.json(
        { error: 'Your points are not tracked yet. Submit a point request first.' },
        { status: 404 },
      );
    }

    const updated: Profile = { ...profile, gamepassSince };
    await db.hset(KEY, { [key]: updated });
    return NextResponse.json({ profile: updated });
  } catch {
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }
}
