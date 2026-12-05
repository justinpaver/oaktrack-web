import { KEY, PointRequest, Profile, REQUEST_KEY, redis } from './db';

export const MAX_REQUEST_POINTS = 1_000_000;

export async function allRequests() {
  const list = await redis().hgetall<Record<string, PointRequest>>(REQUEST_KEY);
  return Object.values(list || {});
}

export async function requestsForUser(userId: number) {
  const list = await allRequests();
  return list
    .filter((request) => request.userId === userId)
    .sort((a, b) => b.submittedAt - a.submittedAt)
    .slice(0, 10);
}

export type AdminPointRequest = PointRequest & {
  tracked: boolean;
  currentPoints: number;
  resultingPoints: number;
};

export async function pendingRequestsForAdmin(): Promise<AdminPointRequest[]> {
  const db = redis();
  const [requestList, profileList] = await Promise.all([
    db.hgetall<Record<string, PointRequest>>(REQUEST_KEY),
    db.hgetall<Record<string, Profile>>(KEY),
  ]);
  return Object.values(requestList || {})
    .filter((request) => request.status === 'pending')
    .map((request) => {
      const profile = profileList?.[String(request.userId)];
      const currentPoints = profile?.points ?? 0;
      return {
        ...request,
        tracked: Boolean(profile),
        currentPoints,
        resultingPoints: request.mode === 'add' ? currentPoints + request.points : request.points,
      };
    })
    .sort((a, b) => a.submittedAt - b.submittedAt);
}

export async function applyPointRequest(request: PointRequest): Promise<PointRequest> {
  const db = redis();
  const key = String(request.userId);
  const old = await db.hget<Profile>(KEY, key);
  const now = Date.now();
  const points = request.mode === 'add' ? (old?.points ?? 0) + request.points : request.points;
  const profile: Profile = {
    ...(old ?? {}),
    username: request.username,
    userId: request.userId,
    points,
    history: [...(old?.history ?? []), { at: now, points }].slice(-100),
    updatedAt: now,
  };
  await db.hset(KEY, { [key]: profile });
  const updated: PointRequest = { ...request, status: 'approved', reviewedAt: now, appliedPoints: points };
  await db.hset(REQUEST_KEY, { [request.id]: updated });
  return updated;
}
