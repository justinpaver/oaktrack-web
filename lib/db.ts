import { Redis } from '@upstash/redis';
export type Snapshot = { at: number; points: number };
export type Profile = {
  username: string;
  userId: number;
  points: number;
  history: Snapshot[];
  updatedAt: number;
  // Timestamp when the permanent 2x Points gamepass became active. Absent/null means no gamepass.
  gamepassSince?: number | null;
};
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type PointRequest = {
  id: string;
  userId: number;
  username: string;
  displayName?: string;
  picture?: string | null;
  mode: 'set' | 'add';
  points: number;
  currentPoints: number;
  note?: string;
  status: RequestStatus;
  submittedAt: number;
  reviewedAt?: number;
  appliedPoints?: number;
};
export function redis() {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    throw new Error('Redis not configured');
  }
  return Redis.fromEnv();
}
export const KEY = 'oaktrack:profiles';
export const REQUEST_KEY = 'oaktrack:requests';
