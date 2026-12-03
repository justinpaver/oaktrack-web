import { Redis } from '@upstash/redis';
export type Snapshot = { at:number; points:number };
export type Profile = { username:string; userId:number; points:number; history:Snapshot[]; updatedAt:number };
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type PointRequest = {
  id:string;
  userId:number;
  username:string;
  displayName?:string;
  picture?:string|null;
  mode:'set'|'add';
  points:number;
  currentPoints:number;
  note?:string;
  status:RequestStatus;
  submittedAt:number;
  reviewedAt?:number;
  appliedPoints?:number;
};
export const ranks = [{name:'Crew Member',points:100},{name:'Senior Crew Member',points:500},{name:'Team Leader',points:1000},{name:'Assistant Manager',points:2000}];
export function rankFor(points:number){return ranks.filter(r=>points>=r.points).at(-1)||{name:'Not yet ranked',points:0};}
export function nextRank(points:number){return ranks.find(r=>points<r.points)||null;}
export function getRate(p:Profile){if(p.history.length<2)return null;const a=p.history[0],b=p.history.at(-1)!;const hrs=(b.at-a.at)/3600000;if(hrs<.5||b.points<=a.points)return null;return (b.points-a.points)/hrs;}
export function redis(){if(!process.env.UPSTASH_REDIS_REST_URL||!process.env.UPSTASH_REDIS_REST_TOKEN)throw new Error('Redis not configured');return Redis.fromEnv();}
export const KEY='oaktrack:profiles';
export const REQUEST_KEY='oaktrack:requests';
