import { NextResponse } from 'next/server';
import { adminTokenMatches } from '@/lib/admin';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!adminTokenMatches(body?.token)) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true });
}
