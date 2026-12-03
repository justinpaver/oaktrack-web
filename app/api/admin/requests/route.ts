import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { PointRequest, REQUEST_KEY, redis } from '@/lib/db';
import { applyPointRequest, pendingRequestsForAdmin } from '@/lib/requests';

export async function GET(req: Request) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await pendingRequestsForAdmin());
  } catch {
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }
}

export async function POST(req: Request) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const action = body?.action;
  try {
    const db = redis();

    if (action === 'approve-all') {
      const requestList = await db.hgetall<Record<string, PointRequest>>(REQUEST_KEY);
      const pending = Object.values(requestList || {})
        .filter((request) => request.status === 'pending')
        .sort((a, b) => a.submittedAt - b.submittedAt);
      for (const request of pending) await applyPointRequest(request);
      return NextResponse.json({ approved: pending.length });
    }

    const id = typeof body?.id === 'string' ? body.id : '';
    if (!id) return NextResponse.json({ error: 'Request ID required.' }, { status: 400 });
    const request = await db.hget<PointRequest>(REQUEST_KEY, id);
    if (!request) return NextResponse.json({ error: 'Request not found.' }, { status: 404 });
    if (request.status !== 'pending') return NextResponse.json({ error: 'This request has already been reviewed.' }, { status: 409 });

    if (action === 'approve') {
      return NextResponse.json({ request: await applyPointRequest(request) });
    }
    if (action === 'reject') {
      const rejected: PointRequest = { ...request, status: 'rejected', reviewedAt: Date.now() };
      await db.hset(REQUEST_KEY, { [id]: rejected });
      return NextResponse.json({ request: rejected });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Could not review request.' }, { status: 500 });
  }
}
