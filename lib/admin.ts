import { timingSafeEqual } from 'node:crypto';

export function adminTokenMatches(token: unknown) {
  const expected = process.env.ADMIN_TOKEN;
  if (typeof token !== 'string' || !token || !expected) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isAdmin(req: Request) {
  return adminTokenMatches(req.headers.get('x-admin-token'));
}
