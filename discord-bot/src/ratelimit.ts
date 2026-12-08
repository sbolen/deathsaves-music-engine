/**
 * Per-guild and per-user command rate limits. The map is swept lazily so a
 * long-running bot does not accumulate a key for every user who ever typed.
 */
const lastCall = new Map<string, number>();
const SWEEP_AFTER = 5_000;
const STALE_MS = 5 * 60_000;

export function allow(key: string, intervalMs: number, now = Date.now()): boolean {
  if (intervalMs <= 0) return true;

  const previous = lastCall.get(key);
  if (previous !== undefined && now - previous < intervalMs) return false;

  lastCall.set(key, now);

  if (lastCall.size > SWEEP_AFTER) {
    for (const [staleKey, at] of lastCall) {
      if (now - at > STALE_MS) lastCall.delete(staleKey);
    }
  }

  return true;
}

export function resetRateLimits(): void {
  lastCall.clear();
}
