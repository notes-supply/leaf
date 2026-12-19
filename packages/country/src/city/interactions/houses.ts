import { actorAt, floorAt, PLACES, type Store, teacherAt } from "@sequoia-leaf/core/places.ts";
import { TILE_PX as T } from "@sequoia-leaf/factory";
import type { Point } from "@sequoia-leaf/world";
import { type Building, door, type Shop } from "@sequoia-leaf/world/city";

import { signOffset } from "../green.ts";
import { along, plan } from "../plan.ts";
import { activity, distance, near, offset, over, route, target } from "./kind.ts";

export const shopTrail = (store: Store, town?: number) =>
  town === undefined
    ? (PLACES[store].guide?.trail ?? -1000 - PLACES[store].order)
    : -100000 - town * 256 - PLACES[store].order;
export const shopAddress = (shop: Shop) => (shop.town === undefined ? shop.use : shop.town + "/" + shop.use);
const feet = (x: number, y: number) => ({ x: x * T, y: y * T });
export const threshold = (b: Building) => feet(door(b).x, door(b).y);
export function hostAt(b: Shop, floor = 0): Point {
  const p = plan(b, floor);
  return { x: b.x * T + along(p, p.host), y: b.y * T + 52 };
}
export function stairs(b: Shop): Point {
  const p = plan(b, 0);
  return { x: b.x * T + along(p, p.stairs), y: b.y * T + 48 };
}

/** A sign and the door alongside it have independent paint and footprints. */
export const doors = activity({
  building({ add, streets }, shop) {
    const d = threshold(shop),
      sign = { x: shop.x * T + signOffset(shop), y: d.y };
    const place = PLACES[shop.use];
    const trail = shopTrail(shop.use, shop.town);
    const address = shopAddress(shop);
    add(
      target(d, {
        action: "enter",
        address,
        trail,
        kerb: offset(d, 0, 28),
        label: "Enter " + place.name,
        name: place.name,
        destination: offset(d, 0, -30),
        glyph: offset(d, 0, 13),
        aim: offset(d, 0, -8),
        footprint: T * Math.max(shop.w, shop.h) + 20,
        priority: 30,
        available: () => streets.active(shop),
        hit: (p) => p.x >= shop.x * T && p.x < (shop.x + shop.w) * T && p.y >= shop.y * T && p.y < d.y,
        score: (w) =>
          Math.abs(d.x - w.body.x) < (shop.w * T) / 2 && Math.abs(w.body.y - d.y) < T * 5.5
            ? distance(w.body, d)
            : Infinity,
        // Walking through the opening is what reveals the interior.
        use: () => {},
      }),
    );
    add(
      target(sign, {
        action: "read",
        label: "Read " + place.name,
        shop,
        above: offset(sign, 0, -44),
        caption: "Read",
        glyph: offset(sign, 0, -43),
        destination: offset(sign, 0, 12),
        priority: -2,
        available: () => streets.active(shop),
        hit: over(offset(sign, 0, -27), 14, 13, 13),
        score: (w) =>
          Math.abs(w.body.x - sign.x) < 21 && Math.abs(w.body.y - sign.y) < 27
            ? distance(sign, w.body) - 0.25
            : Infinity,
        arrived: (w) => distance(w.body, sign) < 33,
        use: () => ({
          who: place.name,
          text: place.sign.words,
          object: true,
          offers: route("Enter " + place.name, address, streets),
        }),
      }),
    );
  },
});
export const rooms = activity({
  building({ add, streets }, inside) {
    const d = threshold(inside),
      s = stairs(inside),
      place = PLACES[inside.use];
    add(
      target(d, {
        action: "leave",
        label: "Back outside",
        inside,
        caption: "Leave",
        glyph: offset(d, 0, 11),
        destination: offset(d, 0, 30),
        hit: (p) => p.y >= d.y - 10,
        score: (w) => near(d, w.body, 19),
        use: () => {},
      }),
    );
    for (let floor = 0; floor < inside.floors; floor++) {
      const actor = actorAt(inside.use, floor);
      const h = hostAt(inside, floor);
      add(
        target(h, {
          action: "talk",
          label: "Talk to " + actor.name,
          name: actor.name,
          kerb: offset(d, 0, 28),
          inside,
          shop: inside,
          floor,
          bench: floor ? undefined : teacherAt(inside.use),
          services: floorAt(inside.use, floor).services ?? (floor ? undefined : place.services),
          destination: offset(h, 0, 33),
          priority: 1,
          hit: (p) => distance(offset(h, 0, -8), p) < 25 || (!floor && over(h, 37, 26, 26)(p)),
          score: (w) => 100 + distance(w.body, h),
          arrived: (w) => distance(w.body, h) < 48,
          use: ({ visit }) => {
            const person = inside.town === undefined ? actor.name : inside.town + "/" + actor.name;
            const again = visit.met.has(person);
            visit.met.add(person);
            return actor.greet({
              visit,
              again,
              stage: streets.age(inside.town),
              town: inside.town === undefined ? undefined : streets.towns[inside.town]?.name,
              say: (text, replies) => ({ who: actor.name, text, ...(replies ? { replies } : {}) }),
            });
          },
        }),
      );
      for (const by of [-1, 1] as const) {
        if (floor + by < 0 || floor + by >= inside.floors) continue;
        add(
          target(s, {
            action: by === 1 ? "up" : "down",
            label: by === 1 ? "Upstairs" : "Downstairs",
            inside,
            floor,
            destination: s,
            glyph: offset(s, 0, by === 1 ? -15 : 23),
            available: (w, pt) =>
              !floor || floor === inside.floors - 1 || (pt ? pt.y > s.y : w.body.y > s.y + 11) === (by === -1),
            hit: over(s, 18, 33, 33),
            score: (w) => near(s, w.body, 44),
            arrived: (w) => Math.abs(w.body.x - s.x) < 15 && Math.abs(w.body.y - s.y) < 16,
            use: (w) => w.takeStairs(by),
          }),
        );
      }
    }
  },
});
