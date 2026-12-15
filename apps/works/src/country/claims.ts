import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";

/** The map, gate finder and nearby yards all ask for the same list. A later answer
 * replaces the whole list, including any sites given up since the last read. */
const listeners = new Set<(body: unknown) => void>();
const claims: { at: number; asked: number; shown: number; body: unknown } = {
  at: -Infinity,
  asked: 0,
  shown: 0,
  body: null,
};

export function onClaims(receive: (body: unknown) => void): () => void {
  listeners.add(receive);
  return () => listeners.delete(receive);
}

export async function refreshClaims(prepare?: (body: unknown) => Promise<unknown> | undefined): Promise<unknown> {
  const id = ++claims.asked;
  claims.at = performance.now();
  const { status, body } = await ask("/v1/game/world");
  if (status !== 200 || !isRecord(body) || !Array.isArray(body.claims)) return null;
  if (prepare && id >= claims.shown) await prepare(body);
  // A read begun before a claim can finish after the read that followed it.
  if (id < claims.shown) return claims.body;
  claims.shown = id;
  claims.body = body;
  for (const receive of listeners) receive(body);
  return body;
}

/** Share one half-minute clock while either a map card or a nearby yard is visible. */
export function keepClaims(now: number): void {
  if (now - claims.at > 30_000) void refreshClaims();
}
