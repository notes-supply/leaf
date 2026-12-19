import { along, edgeLength, type Point, ROAD_HALF, signposts, type Site, siteAt, type Town } from "@sequoia-leaf/world";
import { facadeBounds, WEST_GATE } from "@sequoia-leaf/world/city";

import { approach } from "../range.ts";
import type { Trails } from "../trails.ts";
import type { Streets, Walk } from "../walk.ts";
import { activity, type Choice, distance, type Fixture, near, offset, over, target } from "./kind.ts";

interface Arm {
  to: Town | Site;
  heading: number;
}
interface Fork {
  foot: Point;
  road: Point;
  arms: Arm[];
}

const bearing = (angle: number) => (Math.round((angle * 4) / Math.PI) + 8) % 8;
const compass = ["East", "South-east", "South", "South-west", "West", "North-west", "North", "North-east"] as const;
const px = ({ x, y }: Point) => ({ x: Math.round(x * 16), y: Math.round(y * 16) });
const posts = new WeakMap<Trails, Fork[]>();

function forks(trails: Trails, streets: Streets) {
  const world = trails.roads;
  const known = posts.get(trails);
  if (known) return known;
  const gate = trails.closest(px(WEST_GATE));
  const towns = world.towns.map((t) => (t.kind === "capital" && gate ? { ...t, node: gate.id } : t));
  const placed: Fork[] = [];
  const roofs = streets.lots.map(facadeBounds);
  for (const [id, names] of signposts(world, towns)) {
    const at = world.nodes[id];
    if (
      !at ||
      world.towns.some((t) => {
        const p = world.nodes[t.node];
        return p && distance(at, p) < 30;
      })
    )
      continue;
    const arms: Arm[] = [];
    const angles: number[] = [];
    let width = 0;
    for (const [i, to] of names) {
      const edge = world.edges[i];
      if (!edge) continue;
      const forward = edge.a === id;
      width = Math.max(width, ROAD_HALF[edge.kind]);
      const span = edgeLength(edge),
        look = Math.min(5, span);
      const p = along(edge, forward ? look : span - look);
      const heading = Math.atan2(p.y - at.y, p.x - at.x);
      angles.push(heading);
      arms.push({ to, heading });
    }
    arms.sort((a, b) => bearing(a.heading) - bearing(b.heading));
    angles.sort((a, b) => a - b);
    const road = px(at);
    const gaps = angles.map((a, i) => {
      const gap = (angles[i + 1] ?? (angles[0] ?? a) + 2 * Math.PI) - a;
      return { angle: a + gap / 2, gap };
    });
    const nearHomes = streets.residential(at.x, at.y);
    gaps.sort((a, b) => b.gap - a.gap);
    const choose = () => {
      for (const { angle, gap } of gaps) {
        for (const by of [0, -0.23, 0.23]) {
          const facing = angle + gap * by;
          for (let radius = width + 0.25; radius <= 3.25; radius += 0.5) {
            const x = at.x + radius * Math.cos(facing),
              y = at.y + radius * Math.sin(facing);
            const foot = px({ x, y });
            if (foot.y > road.y - 5 && Math.abs(foot.x - road.x) < 28) continue;
            if (trails.bed.covers(x, y, -0.1) || !trails.bed.covers(x, y, -0.95)) continue;
            if (siteAt(world, x, y) || !streets.clear(Math.floor(x), Math.floor(y))) continue;
            if (
              nearHomes &&
              roofs.some((r) => r.x < x + 1.25 && r.x + r.w > x - 1.25 && r.y < y + 0.25 && r.y + r.h > y - 3)
            )
              continue;
            return foot;
          }
        }
      }
      return null;
    };
    const foot = choose();
    if (foot) placed.push({ foot, road, arms });
  }
  posts.set(trails, placed);
  return placed;
}

function timber(arms: Arm[]): Fixture {
  const panels = arms.map(({ to, heading }) => ({ side: bearing(heading), town: "square" in to }));
  const key = panels.map((p) => p.side + (p.town ? "t" : "h")).join("");
  const top = -22 - panels.length * 8;
  return {
    key: "pointer/" + key,
    w: 40,
    h: 5 - top,
    light: { x: -7, y: -10, radius: 28 },
    paint(g) {
      const { INK, BARK, GOLD, PAPER, WATER, GREEN, CREAM } = g;
      g.oval(1, 0, 9, 2, BARK[0]);
      g.rect(-3, top, 6, 1 - top, INK);
      g.rect(-2, top + 1, 4, -top - 2, BARK[1]);
      g.rect(-2, top + 3, 1, -top - 5, BARK[4]);
      g.rect(-4, top, 8, 3, INK);
      g.rect(-3, top, 6, 2, BARK[3]);
      g.rect(-2, top - 1, 4, 2, GOLD[1]);
      for (const [n, p] of panels.entries()) {
        const y = top + 5 + n * 8;
        const tint = p.town ? GOLD[3] : WATER[3];
        const dx = Math.round(Math.cos((p.side * Math.PI) / 4)),
          dy = Math.round(Math.sin((p.side * Math.PI) / 4));
        g.save();
        if (dx < 0) g.scale(-1, 1);
        const x = dx ? -4 : -7;
        g.rect(x, y, dx ? 19 : 15, 8, INK);
        g.rect(x + 1, y + 1, dx ? 17 : 13, 6, p.town ? GOLD[0] : WATER[1]);
        if (dx) {
          for (let i = 0; i < 3; i++) {
            g.rect(15 + i, y + i + 1, 1, 6 - i * 2, INK);
            if (i < 2) g.rect(14 + i, y + i + 2, 1, 4 - i * 2, tint);
          }
          g.rect(0, y + 3, 2, 2, PAPER[2]);
          g.rect(3, y + 4, 3, 1, tint);
        } else {
          g.rect(-5, y + 4, 2, 1, tint);
          g.rect(4, y + 4, 2, 1, tint);
        }
        g.rect(x + 1, y + 1, dx ? 17 : 13, 1, tint);
        const u = Math.abs(dx),
          v = dy,
          endX = u * 12,
          endY = y + 4 + v * 2;
        const ink = p.town ? INK : CREAM;
        g.line(endX - u * 4, endY - v * 4, endX, endY, ink);
        for (const side of [-1, 1]) {
          const len = u && v ? 1 : 2;
          g.line(endX, endY, endX + len * (-u + v * side), endY + len * (-v - u * side), ink);
        }
        g.restore();
      }
      g.rect(-10, -16, 10, 2, INK);
      g.rect(-10, -16, 9, 1, GOLD[0]);
      g.rect(-8, -14, 2, 3, BARK[1]);
      g.rect(-10, -13, 6, 8, INK);
      g.rect(-9, -12, 4, 6, GOLD[0]);
      g.rect(-8, -11, 2, 4, CREAM);
      g.rect(-6, -4, 12, 5, INK);
      g.rect(-5, -4, 10, 4, g.SKY[2]);
      g.rect(-4, -4, 7, 1, g.SKY[4]);
      g.rect(2, -3, 3, 3, g.SKY[1]);
      for (const x of [-14, -12, 6, 9, 12]) {
        g.rect(x, -3, 1, 3, GREEN[1]);
        g.rect(x - 1, -4 + (x & 1), 2, 2, GREEN[3]);
      }
    },
  };
}

function directions(w: Walk, arms: Arm[]) {
  const offers: Choice[] = [];
  for (const { to, heading } of arms) {
    const node = w.streets.trails?.roads.nodes[to.node];
    if (!node) continue;
    const goal = "gate" in to ? approach(w.streets, to) : px(node);
    if (!goal) continue;
    const point = { x: goal.x, y: goal.y };
    const direction = compass[bearing(heading)];
    offers.push({ label: direction + " · " + to.name, towards: point, select: (visitor) => visitor.go(point) });
  }
  return offers;
}

export const wayposts = activity({
  prepare({ streets, add }) {
    if (!streets.trails) return;
    for (const { foot, road, arms } of forks(streets.trails, streets)) {
      const reachBy = distance(foot, road) + 12;
      const fixture = timber(arms);
      const above = offset(foot, 0, -fixture.h + 2);
      const towns = arms.filter(({ to }) => "square" in to).length;
      const text = !towns
        ? "Blue points to the gates."
        : towns === arms.length
          ? "Gold points to the towns."
          : "Gold to town. Blue to a yard.";
      add(
        target(foot, {
          action: "directions",
          label: "Read the waypost",
          caption: "Directions",
          fixture,
          destination: road,
          fromSeat: true,
          hit: over(foot, 18, fixture.h - 4),
          above,
          glyph: above,
          score: (w) => near(foot, w.body, reachBy),
          arrived: (w) => distance(foot, w.body) < reachBy,
          use: (w) => ({
            who: "Waypost",
            object: true,
            text,
            offers: directions(w, arms),
          }),
        }),
      );
    }
  },
});
