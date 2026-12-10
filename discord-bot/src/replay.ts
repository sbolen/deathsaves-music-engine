/**
 * Short-lived replay guard for Avrae invocation IDs. The signature endpoint
 * gives us the invocation message ID; remembering it means a copied bridge
 * message cannot fire twice inside the signature's validity window.
 */
export type ReplayGuard = {
  remember: (id: string, now?: number) => boolean;
};

export function createReplayGuard(
  limit = 2_000,
  ttlMs = 10 * 60_000,
): ReplayGuard {
  const seen = new Map<string, number>();

  return {
    remember(id: string, now = Date.now()): boolean {
      if (seen.has(id)) return false;
      seen.set(id, now);

      if (seen.size > limit) {
        for (const [key, at] of seen) {
          if (now - at > ttlMs) seen.delete(key);
        }
      }

      return true;
    },
  };
}
