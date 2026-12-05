export type Rank = { name: string; points: number };

export const ranks: Rank[] = [
  { name: 'Crew Member', points: 100 },
  { name: 'Senior Crew Member', points: 500 },
  { name: 'Team Leader', points: 1000 },
  { name: 'Assistant Manager', points: 2000 },
];

// The group is UK based, so 2x Point Saturdays are treated as Europe/London Saturdays.
export const POINTS_TIMEZONE = 'Europe/London';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Recent point additions say more about someone's current pace than old ones.
const RATE_WINDOW_DAYS = 28;
const RATE_HALF_LIFE_DAYS = 14;
const MIN_HISTORY_HOURS = 0.5;

export type ProgressProfile = {
  points: number;
  history: { at: number; points: number }[];
  gamepassSince?: number | null;
};

export type PromotionEstimate =
  | { status: 'max'; rank: Rank }
  | { status: 'insufficient-history' }
  | { status: 'insufficient-rate' }
  | {
      status: 'ready';
      target: Rank;
      remaining: number;
      eta: number;
      hours: number;
      updates: number;
      observationDays: number;
      baseRatePerHour: number;
      gamepass: boolean;
    };

export function rankFor(points: number): Rank {
  return ranks.filter((rank) => points >= rank.points).at(-1) ?? { name: 'Not yet ranked', points: 0 };
}

export function nextRank(points: number): Rank | null {
  return ranks.find((rank) => points < rank.points) ?? null;
}

export function gamepassActiveAt(profile: ProgressProfile, at: number) {
  return (
    typeof profile.gamepassSince === 'number' &&
    Number.isFinite(profile.gamepassSince) &&
    profile.gamepassSince <= at
  );
}

const localDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: POINTS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const estimateDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: POINTS_TIMEZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function localDateKey(at: number) {
  const parts = localDateFormatter.formatToParts(new Date(at));
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  return `${year}-${month}-${day}`;
}

function createSaturdayLookup() {
  const cache = new Map<string, boolean>();
  return (at: number) => {
    const key = localDateKey(at);
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const isSaturday = new Date(`${key}T12:00:00Z`).getUTCDay() === 6;
    cache.set(key, isSaturday);
    return isSaturday;
  };
}

/**
 * The best date for an HTML date input, using the group's timezone.
 */
export function dateInputValue(at: number | null | undefined) {
  return at !== null && at !== undefined ? localDateKey(at) : '';
}

/**
 * Highlights the most recent point additions and normalises each addition for the
 * multiplier that was active when it was recorded. That way a permanent 2x gamepass
 * or a 2x Saturday in the past is not counted twice when projecting forwards.
 */
export function estimatePromotion(profile: ProgressProfile, now = Date.now()): PromotionEstimate {
  const target = nextRank(profile.points);
  if (!target) return { status: 'max', rank: rankFor(profile.points) };

  const history = profile.history
    .filter((snapshot) => Number.isFinite(snapshot.at) && Number.isFinite(snapshot.points))
    .slice()
    .sort((a, b) => a.at - b.at);

  if (history.length < 2) return { status: 'insufficient-history' };

  // Prefer point updates from the last four weeks. If there are not enough of
  // them, fall back to the most recent snapshots and then the full history.
  const recentCutoff = now - RATE_WINDOW_DAYS * DAY;
  const recentHistory = history.filter((snapshot) => snapshot.at >= recentCutoff);
  let rateHistory = recentHistory.length >= 2 ? recentHistory : history.slice(-2);
  if (rateHistory[rateHistory.length - 1].at - rateHistory[0].at < MIN_HISTORY_HOURS * HOUR) {
    rateHistory = history;
  }
  if (rateHistory[rateHistory.length - 1].at - rateHistory[0].at < MIN_HISTORY_HOURS * HOUR) {
    return { status: 'insufficient-history' };
  }

  const isSaturday = createSaturdayLookup();
  const multiplierAt = (at: number) => (gamepassActiveAt(profile, at) || isSaturday(at) ? 2 : 1);

  let weightedBasePoints = 0;
  let weightedHours = 0;
  let updates = 0;
  let earliestUpdateAt = rateHistory[0].at;

  for (let index = 1; index < rateHistory.length; index += 1) {
    const previous = rateHistory[index - 1];
    const current = rateHistory[index];
    const delta = current.points - previous.points;
    const hours = (current.at - previous.at) / HOUR;
    if (!Number.isFinite(delta) || delta <= 0 || !Number.isFinite(hours) || hours <= 0) continue;

    const ageDays = Math.max(0, (now - current.at) / DAY);
    const recencyWeight = Math.pow(0.5, ageDays / RATE_HALF_LIFE_DAYS);
    if (!Number.isFinite(recencyWeight) || recencyWeight <= 0) continue;

    // Points can be approved in a batch after being earned over several days.
    // Spread the addition across its interval and use the time-weighted average
    // multiplier, rather than assuming the whole batch was earned on the approval day.
    const multiplierHours = multiplierIntegral(profile, previous.at, current.at, multiplierAt);
    if (!Number.isFinite(multiplierHours) || multiplierHours <= 0) continue;

    weightedBasePoints += delta * (hours / multiplierHours) * recencyWeight;
    weightedHours += hours * recencyWeight;
    updates += 1;
    earliestUpdateAt = Math.min(earliestUpdateAt, previous.at);
  }

  if (updates === 0 || weightedHours <= 0) return { status: 'insufficient-rate' };

  const baseRatePerHour = weightedBasePoints / weightedHours;
  if (!Number.isFinite(baseRatePerHour) || baseRatePerHour <= 0) return { status: 'insufficient-rate' };

  const remaining = target.points - profile.points;
  if (remaining <= 0) return { status: 'max', rank: rankFor(profile.points) };

  const eta = projectEta(profile, baseRatePerHour, remaining, now, multiplierAt);
  if (eta === null || !Number.isFinite(eta) || eta <= now) return { status: 'insufficient-rate' };

  return {
    status: 'ready',
    target,
    remaining,
    eta,
    hours: (eta - now) / HOUR,
    updates,
    observationDays: Math.max(1, Math.round((now - earliestUpdateAt) / DAY)),
    baseRatePerHour,
    gamepass: gamepassActiveAt(profile, now),
  };
}

/**
 * Returns the integral of the multiplier over [startAt, endAt), in
 * multiplier-hours. For example, 24 weekday hours contribute 24, while
 * 24 Saturday hours contribute 48.
 */
function multiplierIntegral(
  profile: ProgressProfile,
  startAt: number,
  endAt: number,
  multiplierAt: (at: number) => number,
) {
  if (!(endAt > startAt)) return 0;

  const CHUNK_HOURS = 6;
  let total = 0;
  let cursor = startAt;

  while (cursor < endAt) {
    const chunkEnd = Math.min(cursor + CHUNK_HOURS * HOUR, endAt);
    const midpoint = cursor + (chunkEnd - cursor) / 2;
    total += ((chunkEnd - cursor) / HOUR) * multiplierAt(midpoint);
    cursor = chunkEnd;
  }

  return total;
}

function projectEta(
  profile: ProgressProfile,
  baseRatePerHour: number,
  remaining: number,
  now: number,
  multiplierAt: (at: number) => number,
) {
  const requiredWeightedHours = remaining / baseRatePerHour;

  // A permanent gamepass is active forever once it starts, so there is no calendar
  // simulation to do.
  if (gamepassActiveAt(profile, now)) {
    return now + (requiredWeightedHours / 2) * HOUR;
  }

  // No gamepass (yet): only Saturdays are boosted. Step through the calendar in
  // six-hour chunks, using the middle of each chunk to decide whether it is a
  // Saturday. That keeps the ETA within about three hours without a huge loop.
  const CHUNK_HOURS = 6;
  const MAX_CHUNKS = 365 * 200 * 4;
  let weightedHours = 0;
  let cursor = now;

  for (let chunk = 0; chunk < MAX_CHUNKS; chunk += 1) {
    const multiplier = multiplierAt(cursor + (CHUNK_HOURS * HOUR) / 2);
    const chunkWeightedHours = multiplier * CHUNK_HOURS;

    if (weightedHours + chunkWeightedHours >= requiredWeightedHours) {
      return cursor + ((requiredWeightedHours - weightedHours) / multiplier) * HOUR;
    }

    weightedHours += chunkWeightedHours;
    cursor += CHUNK_HOURS * HOUR;
  }

  return null;
}

export function formatEstimate(estimate: PromotionEstimate) {
  switch (estimate.status) {
    case 'max':
      return 'Highest configured rank reached';
    case 'insufficient-history':
      return 'Not enough tracking history yet';
    case 'insufficient-rate':
      return 'Not enough point activity recorded yet';
    case 'ready': {
      let duration: string;
      if (estimate.hours < 1) {
        duration = 'Less than 1 hour';
      } else if (estimate.hours < 24) {
        const hours = Math.max(1, Math.round(estimate.hours));
        duration = `About ${hours} hour${hours === 1 ? '' : 's'}`;
      } else {
        const days = Math.ceil(estimate.hours / 24);
        duration = `About ${days} day${days === 1 ? '' : 's'}`;
      }
      return `${duration} (around ${estimateDateFormatter.format(new Date(estimate.eta))})`;
    }
  }
}
