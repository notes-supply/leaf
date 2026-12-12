import type { World } from "@sequoia-leaf/world";
import { go, type Seen, seen } from "@sequoia-leaf/world/ride";

/** The standing trap's pose, kept per world and node so steady frames do not replan a zero-length ride. */
const stood = new WeakMap<World, { node: number; seen: Seen }>();

/** Where a trap standing at `node` on `w` is drawn, facing the way a ride from there sets off: kept per world and node. */
export function standingTrap(w: World, node: number): Seen {
  const kept = stood.get(w);
  if (kept !== undefined && kept.node === node) return kept.seen;
  const at = seen(w, go(w, node, node, 0), 0);
  stood.set(w, { node, seen: at });
  return at;
}
