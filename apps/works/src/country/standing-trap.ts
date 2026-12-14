import type { World } from "@sequoia-leaf/world";
import { go, type Seen } from "@sequoia-leaf/world/ride";

/** The standing trap's pose, kept per world and node so steady frames do not replan a zero-length ride. */
const stood = new WeakMap<World, { node: number; seen: Seen }>();

/** Where a trap standing at `node` on `w` is drawn, facing the way a ride from there sets off: kept per world and node. */
export function standingTrap(w: World, node: number): Seen {
  const kept = stood.get(w);
  if (kept !== undefined && kept.node === node) return kept.seen;
  // Only the departure heading is needed. Asking for a ride back to the same node
  // builds the quickest path tree for the whole country just to stand still.
  const point = w.nodes[node];
  if (!point) throw new Error("no node for the standing trap");
  const { heading } = go(w, node, node, 0).from;
  const at = {
    x: point.x,
    y: point.y,
    heading: Math.atan2(Math.sin(heading), Math.cos(heading)),
    speed: 0,
    wheel: 0,
    arrived: true,
  };
  stood.set(w, { node, seen: at });
  return at;
}
