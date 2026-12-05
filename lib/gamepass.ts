// [PERMANENT] Double Staff Points in the Oaktrack universe.
export const GAMEPASS_ID = 1883471213;

export type GamepassOwnership = 'owns' | 'does-not-own' | 'unknown';

type GamepassItem = { id?: number };

/**
 * Roblox exposes gamepass ownership publicly unless the user's inventory is
 * private. A 200 response is authoritative: a matching item means they own it,
 * an empty list means they do not. Everything else is left as unknown so the
 * user can still self-report when Roblox cannot be asked.
 */
export async function checkGamepassOwnership(userId: number): Promise<GamepassOwnership> {
  if (!Number.isInteger(userId) || userId <= 0) return 'unknown';

  try {
    const response = await fetch(
      `https://inventory.roblox.com/v1/users/${userId}/items/GamePass/${GAMEPASS_ID}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      },
    );

    // Private inventory, a terminated account, or a rate limit: we cannot tell.
    if (!response.ok) {
      if (response.status !== 403 && response.status !== 429) {
        console.error('Roblox gamepass check failed', response.status);
      }
      return 'unknown';
    }

    const payload = (await response.json()) as { data?: GamepassItem[] };
    if (!Array.isArray(payload.data)) return 'unknown';

    return payload.data.some((item) => Number(item.id) === GAMEPASS_ID) ? 'owns' : 'does-not-own';
  } catch (error) {
    console.error('Roblox gamepass check failed', error);
    return 'unknown';
  }
}
