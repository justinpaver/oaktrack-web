import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';
import { redis, KEY, Profile } from '@/lib/db';

export async function GET() {
  try {
    const db = redis();
    const list = await db.hgetall<Record<string, Profile>>(KEY);
    return NextResponse.json(Object.values(list || {}).sort((a, b) => b.points - a.points));
  } catch {
    return NextResponse.json({ error: 'Database unavailable. Configure Upstash Redis.' }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;
  try {
    const { username, points, mode = 'set' } = await req.json();
    if (typeof username !== 'string' || !Number.isInteger(points) || points < 0) {
      return NextResponse.json({ error: 'Enter a valid username and non-negative integer points.' }, { status: 400 });
    }
    const r = await fetch('https://users.roblox.com/v1/usernames/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }),
    });
    if (!r.ok) return NextResponse.json({ error: 'Roblox lookup failed.' }, { status: 502 });
    const data = await r.json();
    const u = data.data?.[0];
    if (!u) return NextResponse.json({ error: 'Username not found.' }, { status: 404 });
    const db = redis();
    const old = await db.hget<Profile>(KEY, String(u.id));
    const newPoints = mode === 'add' ? (old?.points || 0) + points : points;
    const now = Date.now();
    const profile: Profile = {
      ...(old ?? {}),
      username: u.name,
      userId: u.id,
      points: newPoints,
      history: [...(old?.history || []), { at: now, points: newPoints }].slice(-100),
      updatedAt: now,
    };
    await db.hset(KEY, { [String(u.id)]: profile });
    return NextResponse.json(profile);
  } catch {
    return NextResponse.json({ error: 'Could not save profile.' }, { status: 500 });
  }
}
