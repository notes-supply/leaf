import { type Beast, specimens } from "@sequoia-leaf/core/field.ts";
import type { Point, Site } from "@sequoia-leaf/world";
import { WEST_GATE } from "@sequoia-leaf/world/city";

import type { Streets } from "./walk.ts";

/** All positions sent to a traveller are in the same art pixels as their feet. */
export interface Clearing extends Point {
  id: number;
  name: string;
  beast: Beast;
  danger: boolean;
  radius: number;
  post: Point;
}
export interface Gate extends Point {
  site: number;
  name: string;
}
/** Stop on the near side of the nest, just within reach of the shortest tool. */
export function enterClearing(p: Clearing, from: Point = p.post): Point {
  const a = Math.atan2(from.y - p.y, from.x - p.x);
  return { x: p.x + 35 * Math.cos(a), y: p.y + 35 * Math.sin(a) };
}

export const hints: Record<Beast, string> = {
  burr: "Watch for the raised bristles. Step aside when it digs in.",
  moth: "The light gathers where you stood. Keep moving.",
  hart: "Wait for the antlers to dip, then dodge across the charge.",
  bell: "Count two chimes. Watch the second ring.",
};
export function trailWords(p: Clearing): string {
  const beast = specimens[p.beast];
  return (
    (p.danger ? "Red flags. Other travellers can strike you inside. " : "") +
    beast.name +
    " country. " +
    hints[p.beast] +
    " Find " +
    beast.sample.toLowerCase() +
    " here."
  );
}

export function approach(s: Streets, site: Site): Gate | null {
  const dx = site.faces === "w" ? -1 : site.faces === "e" ? 1 : 0;
  const dy = site.faces === "n" ? -1 : site.faces === "s" ? 1 : 0;
  for (let n = 1; n <= 12; n++) {
    for (let i = 0; i < n * 2 - 1; i++) {
      const side = Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1);
      const x = Math.floor(site.gate.x) + dx * n + dy * side;
      const y = Math.floor(site.gate.y) + dy * n + dx * side;
      if (!s.ground(x, y) && s.clear(x, y)) return { site: site.id, name: site.name, x: x * 16 + 8, y: y * 16 + 8 };
    }
  }
  return null;
}

/** Radius along one bearing. The artist, the warning and the server use the same irregular boundary. */
export function rim(place: Clearing, a: number): number {
  return (
    place.radius *
    (1 + 0.079 * Math.sin(3 * a + place.id) + 0.05 * Math.cos(5 * a - place.id * 2) + 0.022 * Math.sin(9 * a))
  );
}
export function edge(place: Clearing, at: Point): number {
  const x = at.x - place.x,
    y = at.y - place.y;
  return Math.hypot(x, y) - rim(place, Math.atan2(y, x));
}
export const near = (places: readonly Clearing[], at: Point, pad = 0): Clearing | undefined =>
  places.find(
    (p) =>
      Math.abs(p.x - at.x) < p.radius * 1.16 + pad &&
      Math.abs(p.y - at.y) < p.radius * 1.16 + pad &&
      edge(p, at) <= pad,
  );

/** Outside a marked clearing, a spar still needs a stretch of free ground. The gate, houses,
 * public roads and working towns all have a verge on which nobody can be challenged. */
export function openLand(streets: Streets, at: Point): boolean {
  const x = Math.floor(at.x / 16),
    y = Math.floor(at.y / 16);
  if (streets.residential(x, y)) return false;
  if (streets.towns.some(({ square: q }) => x >= q.x - 14 && x < q.x + q.w + 14 && y >= q.y - 14 && y < q.y + q.h + 14))
    return false;
  if (Math.abs(x - WEST_GATE.x) < 23 && Math.abs(y - WEST_GATE.y) < 20) return false;
  for (let v = y - 2; v <= y + 2; v++) for (let u = x - 2; u <= x + 2; u++) if (!streets.wild(u, v)) return false;
  return true;
}

/** A survey seeks existing clearings, leaving every site, cart lane and stand alone.
 * The sign is on the approach from town, outside the reach of the creatures. */
export function ranges(streets: Streets): Clearing[] {
  const out: Clearing[] = [];
  function plot(name: string, beast: Beast, danger: boolean, home: Point, dx: number, dy: number) {
    const ox = Math.round(home.x + dx),
      oy = Math.round(home.y + dy);
    const test = (x: number, y: number, r: number) => {
      if (out.some((p) => Math.hypot(x - p.x / 16, y - p.y / 16) < r + p.radius / 16 + 25)) return false;
      if (
        streets.towns.some(
          ({ square: q }) => x >= q.x - r - 16 && x < q.x + q.w + r + 16 && y >= q.y - r - 16 && y < q.y + q.h + r + 16,
        )
      )
        return false;
      if (Math.hypot(x - WEST_GATE.x, y - WEST_GATE.y) < r + 27) return false;
      // Check the whole clearing, the extra depth of its scallops and a safe path round it.
      const turf = Math.ceil(r * 1.16) + 1;
      const m = turf + 2;
      if (!streets.meadow(x, y)) return false;
      for (let j = -m; j <= m; j++) {
        const extent = Math.ceil(Math.sqrt(m * m - j * j));
        for (let i = -extent; i <= extent; i++) {
          if (i * i + j * j <= turf * turf ? !streets.meadow(x + i, y + j) : !streets.wild(x + i, y + j)) return false;
        }
      }
      return true;
    };
    const sizes = danger ? [15, 11, 9] : beast === "bell" ? [13, 10] : beast === "burr" ? [6] : [10, 8];
    for (const r of sizes) {
      // Widen the last search instead of squeezing the fight into a garden.
      const distance = r === sizes.at(-1) ? 300 : 180;
      for (let d = 0; d <= distance; d += 4) {
        const checks = Math.max(1, Math.ceil(d * 1.27));
        for (let i = 0; i < checks; i++) {
          const a = (2 * Math.PI * i) / checks + 0.83;
          const x = ox + Math.round(d * Math.cos(a)),
            y = oy + Math.round(d * Math.sin(a));
          if (!test(x, y, r)) continue;
          const cx = x * 16 + 8,
            cy = y * 16 + 8;
          const angle = Math.atan2(home.y - y, home.x - x);
          const clearing: Clearing = {
            id: out.length,
            name,
            beast,
            danger,
            radius: r * 16,
            x: cx,
            y: cy,
            post: { x: 0, y: 0 },
          };
          const away = rim(clearing, angle) + 44;
          clearing.post = { x: Math.round(cx + away * Math.cos(angle)), y: Math.round(cy + away * Math.sin(angle)) };
          const road = streets.trails?.closest(clearing.post);
          if (road && Math.hypot(road.at.x - clearing.post.x, road.at.y - clearing.post.y) > 72 * 16) continue;
          out.push(clearing);
          return;
        }
      }
    }
  }
  plot("Briar Hollow", "burr", false, WEST_GATE, 45, -67);
  plot("Lampfen", "moth", false, WEST_GATE, 44, -148);
  plot("Red Cut", "burr", true, WEST_GATE, 156, -52);
  plot("Stag Run", "hart", false, WEST_GATE, -200, 6);
  plot("The Broken Bell", "bell", false, WEST_GATE, -134, -201);
  plot("Cinder Heath", "hart", true, WEST_GATE, -236, 240);
  const c: readonly Beast[] = ["moth", "hart", "burr", "bell"];
  for (const t of streets.towns) {
    if (t.kind === "capital") continue;
    const home = { x: t.square.x + t.square.w / 2, y: t.square.y + t.square.h / 2 };
    const a = 2.4 * t.id;
    plot(
      t.name + (t.id % 3 === 0 ? " Cut" : " Wilds"),
      c[(t.id - 1) % 4] ?? "burr",
      t.id % 3 === 0,
      home,
      Math.cos(a) * 60,
      Math.sin(a) * 60,
    );
  }
  return out;
}
