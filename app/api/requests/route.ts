import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { KEY, PointRequest, Profile, REQUEST_KEY, redis } from '@/lib/db';
import { MAX_REQUEST_POINTS, requestsForUser } from '@/lib/requests';

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Sign in with Roblox first.' }, { status: 401 });
  try {
    return NextResponse.json(await requestsForUser(user.userId));
  } catch {
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Sign in with Roblox first.' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const mode = body?.mode === 'add' ? 'add' : 'set';
  const points = typeof body?.points === 'number' ? body.points : Number(body?.points);
  if (!Number.isInteger(points) || points < 0 || points > MAX_REQUEST_POINTS) {
    return NextResponse.json({ error: `Enter a whole number of points between 0 and ${MAX_REQUEST_POINTS.toLocaleString()}.` }, { status: 400 });
  }
  if (mode === 'add' && points < 1) {
    return NextResponse.json({ error: 'Enter at least 1 point to add.' }, { status: 400 });
  }
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 280) : '';

  try {
    const db = redis();
    const profile = await db.hget<Profile>(KEY, String(user.userId));
    const requestList = await db.hgetall<Record<string, PointRequest>>(REQUEST_KEY);
    const pending = Object.values(requestList || {}).find(
      (request) => request.userId === user.userId && request.status === 'pending',
    );
    const now = Date.now();
    const request: PointRequest = {
      id: pending?.id ?? randomUUID(),
      userId: user.userId,
      username: user.username,
      displayName: user.displayName,
      picture: user.picture,
      mode,
      points,
      currentPoints: profile?.points ?? 0,
      note,
      status: 'pending',
      submittedAt: now,
    };
    await db.hset(REQUEST_KEY, { [request.id]: request });
    return NextResponse.json({ request, updated: Boolean(pending) }, { status: pending ? 200 : 201 });
  } catch {
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }
}
