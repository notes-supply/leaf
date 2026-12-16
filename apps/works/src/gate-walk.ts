/** The walk from the home depot, through its gate, to its town. All points are in home pixels. */
import { deckAt, NONE, redwoodAt } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { groundOf, type Site } from "@sequoia-leaf/world";

import type { Walker } from "./actors.ts";
import { TILE } from "./art/belts.ts";
import { countryGroundAt, countryShown, joined } from "./country-behind.ts";
import { pointOn, wayOf } from "./country/carts.ts";
import { hidesFolk, squaresOf } from "./country/squares.ts";
import { GATE_VERGE, tellGate } from "./figure/gate.ts";
import { doorOf } from "./figure/you.ts";
import { laneTd } from "./lane.ts";
import { layout } from "./layout.ts";
import { eyeX, eyeY, S } from "./state.ts";
import { framing } from "./view/camera.ts";
import { worldKnown } from "./world-known.ts";
import { homeAt } from "./yours.ts";

/** No people on the plan or specks on a high-density screen. Apply to words and presses too. */
export function walkerOrigin(): Pt | null {
  if (S.view.z < Math.max(1, S.view.dpr) || S.world.inside || deckAt(S.site)) return null;
  if (framing.map && !countryShown()) return null;
  if (!framing.map && S.site !== null) return null;
  return homeAt();
}

/** The whole picture, including the ground under the interface, with room for a hat and a parcel. */
export function inPicture(p: Pt, o: Pt | null = walkerOrigin()): boolean {
  if (o === null) return false;
  const x = p.x + o.x - eyeX();
  const y = p.y + o.y - eyeY();
  return x >= -32 && x <= S.view.w + 32 && y >= -32 && y <= S.view.h + 32;
}

export interface Walk {
  readonly site: Site | null;
  readonly gate: Pt;
  readonly door: Pt;
  readonly sill: Pt;
  /** A point on the country road, in these same pixels. */
  readonly road: ((tiles: number) => Pt) | null;
  readonly length: number;
  /** Door to the inside of the gate. The lane continues a little past the arch. */
  readonly lane: readonly Pt[];
}

/** Wait for the claim. The fence south of the depot is a real gate only in a yard played alone. */
export function gateWalk(): Walk | null {
  const { land } = S.home;
  const sited = land.id !== undefined && (framing.map || deckAt(S.site));
  const site = sited ? joined.home() : null;
  if (site === undefined || (framing.map && (!site || !countryShown()))) return null;
  // Building at an outpost can mean the home's land has never been in view.
  if (site) tellGate(land, site.gate.x - site.x, site.gate.y - site.y);
  const L = layout(S.home);
  const gate = site ? { x: (site.gate.x - site.x) * TILE, y: (site.gate.y - site.y) * TILE } : L.gate;
  const door = doorOf(land);
  const lane: Pt[] = [door];
  const trunk = L.lane.ways[0]?.at;
  if (trunk) {
    // Points three pixels apart, from beyond the gate to the door.
    for (let k = trunk.length - 2; k >= 0; k -= 8) {
      const p = { x: trunk[k] ?? 0, y: trunk[k + 1] ?? 0 };
      if (Math.hypot(p.x - gate.x, p.y - gate.y) < TILE) break;
      lane.push(p);
    }
  }
  const last = lane.at(-1) ?? gate;
  const sill = Math.hypot(last.x - gate.x, last.y - gate.y) < 2 * TILE ? last : gate;
  const world = worldKnown.now;
  const way = world && site && wayOf(world, { site: site.id, town: site.town, to: null });
  const road =
    way && site
      ? (n: number) => {
          const p = pointOn(way, n);
          return { x: (p.x - site.x) * TILE, y: (p.y - site.y) * TILE };
        }
      : null;
  return { site, gate, sill, door, lane, road, length: way?.total ?? Infinity };
}

/** Places beside the lane, clear of the arch, the parked trap and the gate sign. */
export function waitingPlaces(walk: Walk): Pt[] {
  const { gate, site, road } = walk;
  // The painted road curves across tile boundaries. Keep both boots off its verge.
  const approach = road ? Array.from({ length: 6 }, (_, i) => road(i)) : [];
  const { land, kind } = S.home;
  const { lane } = layout(S.home);
  const places: Pt[] = [];
  const face = site?.faces ?? "s";
  const inward = (x: number, y: number) => (face === "n" ? y : face === "s" ? -y : face === "w" ? x : -x);
  // A gnome's shoulders and hat need 11 pixels across and 13 to the next row.
  for (let dy = -65; dy <= GATE_VERGE; dy += 13) {
    for (let dx = -66; dx <= GATE_VERGE; dx += 11) {
      if (Math.hypot(dx, dy) > GATE_VERGE || (Math.abs(dx) < 22 && dy < 14 && dy > -32)) continue;
      if (site) {
        const side = site.faces;
        if ((side === "n" || side === "s") && dx > 16 && dy >= -24 && dy <= (side === "s" ? 24 : 6)) continue;
        if ((side === "e" || side === "w") && dy < -10 && dy > -48 && (side === "e" ? dx < 0 : dx > 0)) continue;
      }
      const x = gate.x + dx;
      const y = gate.y + dy;
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      const i = tx < 0 || ty < 0 || tx >= land.w || ty >= land.h ? -1 : ty * land.w + tx;
      if (laneTd(lane, x, y) < 5 || approach.some((p) => Math.hypot(p.x - x, p.y - y) < TILE + 5)) continue;
      if (site) {
        const byte = countryGroundAt(site.x + tx, site.y + ty);
        const ground = byte === undefined ? undefined : groundOf(byte).ground;
        if (ground === "road") continue;
        if ((land.plot[i] ?? NONE) === NONE && ground !== "grass" && ground !== "field" && ground !== "sand") continue;
      }
      if (i >= 0 && (land.water[i] || redwoodAt(S.home, i) || kind[i] !== NONE)) continue;
      places.push({ x, y });
    }
  }
  // Settle just inside the arch first, spilling out onto the verge only when it is busy.
  const distance = (p: Pt) => {
    const dx = p.x - gate.x;
    const dy = p.y - gate.y;
    return Math.hypot(dx, dy) + Math.min(2 * TILE, Math.max(0, 1.5 * TILE - inward(dx, dy)));
  };
  return places.toSorted((a, b) => distance(a) - distance(b));
}

export interface Stretch {
  path: Pt[];
  hidden: Walker["hidden"];
}

/**
 * A named sender has no address on the board. The home town sends someone by the
 * same road as the carts. Take the whole walk from a nearby square (six seconds
 * at three tiles a second), otherwise as far as the first point beyond the view.
 * Keep walking if the member follows a departing gnome with the camera.
 */
export function* stretches({ site, gate, road, length }: Walk): Generator<Stretch, undefined> {
  let leg: Pt[] = [];
  let o = walkerOrigin();
  for (let at = 1; at < length; at++) {
    // A yard played alone has one lane, south to the edge of its picture.
    const p = road ? road(at) : { x: gate.x, y: gate.y + at * TILE };
    leg.push(p);
    if (length > 18 && leg.length >= 6 && !inPicture(p, o)) {
      yield { path: leg, hidden: null };
      if (!inPicture(p)) return;
      leg = [];
      o = walkerOrigin();
    }
  }
  const world = worldKnown.now;
  if (!road || !world || !site) return;
  leg.push(road(length));
  // As for the townsfolk, the awning hides whoever steps under it.
  const stands = squaresOf(world)[site.town]?.stands ?? [];
  const stall =
    stands.find((s) => s.kind === "stall" || s.kind === "pavilion") ?? stands.find((s) => s.kind === "shed");
  if (stall) {
    const x = (stall.x + stall.w / 2 - site.x) * TILE;
    const y = (stall.y + stall.h - site.y) * TILE;
    leg.push({ x, y: y + TILE }, { x, y: y - TILE / 2 });
  }
  const behind = hidesFolk(stands);
  yield { path: leg, hidden: (p) => behind({ x: site.x + p.x / TILE, y: site.y + p.y / TILE }) };
}
