/** Draw recent visits from the roster. Between messages colleagues walk the
 * same paths as you do. A faraway first sighting starts where Leaf last saw them. */
import { absolute, type Building, canStand, type Colleague, LIMITS, type Tile } from "@sequoia-leaf/core/interiors.ts";
import type { Solid } from "@sequoia-leaf/factory";
import { INK, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bake, lookFor, paintSkin } from "@sequoia-leaf/kit/skin.ts";
import { write } from "@sequoia-leaf/kit/text.ts";

import { TILE } from "../art/belts.ts";
import { squaresOf } from "../figure/way.ts";
import type { figures } from "../interiors/floor.ts";
import { walker } from "../interiors/visit.ts";
import type { Actor } from "./scene.ts";

export function colleagues(canvas: ReturnType<typeof figures>, mine: Actor) {
  function meet(guest: Tile, name: string) {
    const who = walker(guest.x * TILE + 8, guest.y * TILE + 10);
    const body = bake(paintSkin(lookFor(name)));
    const label = name.length > 12 ? name.slice(0, 11) + "…" : name;
    return {
      who,
      spot: guest,
      get y() {
        return who.drawY;
      },
      draw() {
        canvas.figure(who, body);
        write(canvas.g, label, who.drawX, who.drawY - 35, { align: "center", edge: INK, colour: WATER[3] });
      },
    };
  }
  const peers = new Map<string, ReturnType<typeof meet>>();
  const area = squaresOf(LIMITS.across, LIMITS.across);
  const solo = [mine];
  return {
    clear: () => peers.clear(),
    here(plan: Building, level: number, people: readonly Colleague[], solid: Solid, name: (id: string) => string) {
      const current = new Set<string>();
      for (const guest of people) {
        const room = plan.rooms[guest.room];
        if (!room || room.plot.level !== level || !canStand(plan, guest)) continue;
        const p = absolute(room.plot, guest);
        current.add(guest.player);
        const had = peers.get(guest.player);
        if (had && had.spot.x === p.x && had.spot.y === p.y) continue;
        const x = p.x * TILE + 8,
          y = p.y * TILE + 10;
        if (!had || Math.hypot(x - had.who.drawX, y - had.who.drawY) > 9 * TILE || !had.who.goTo(solid, x, y, area)) {
          peers.set(guest.player, meet(p, name(guest.player)));
        } else had.spot = p;
      }
      for (const id of peers.keys()) if (!current.has(id)) peers.delete(id);
    },
    step(dt: number, solid: Solid) {
      if (!peers.size) return solo;
      for (const { who } of peers.values()) who.step(dt / 1000, solid);
      return [...peers.values(), mine].toSorted((a, b) => a.y - b.y);
    },
  };
}
