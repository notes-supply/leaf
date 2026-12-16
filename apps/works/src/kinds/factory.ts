/** Both ends of the same lane. The notches identify a position across a face
 * without putting twelve labels over a three-tile building. */
import {
  DX,
  DY,
  type Factory,
  factoryId,
  factoryRates,
  HATCH,
  type HourlyRate,
  isItem,
  MINUTE,
  nextOf,
  NONE,
  type Opening,
  outerTile,
  outsOf,
  pieceOf,
  savedFactory,
  takes,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { num, powerText } from "@sequoia-leaf/kit/say.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { mill, mouth } from "../art/factory.ts";
import { laneLabel, roller } from "../art/fittings.ts";
import { CLAY, IRON, STEEL, TEAL } from "../art/pal.ts";
import { waysOutOf } from "../big.ts";
import { itemRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";

export function flowAt(f: Factory, p: Opening): "in" | "out" | null {
  if (p.count) return p.inward ? "in" : "out";
  const y = f.floor;
  const i = pieceOf(y, p.inner);
  if (i >= 0 && y.kind[i] !== NONE && nextOf(y, i) === p.wall) return "out";
  return takes(y, p.inner, p.wall) ? "in" : null;
}

export const compass = ["East", "South", "West", "North"];
/** The outside lane number is the coordinate along the actual face, so it reverses on some turns. */
function laneOf(f: Factory, p: Opening): number {
  const d = f.yard.dir[f.tile] ?? 0;
  const reversed = d === 2 || (d === 1 && !(p.side & 1)) || (d === 3 && !!(p.side & 1));
  return reversed ? f.ports.length / 4 - 1 - p.lane : p.lane;
}
export function lanesOf(f: Factory) {
  const y = f.yard;
  const ways = outsOf(y, f.tile);
  return f.ports.map((p, j) => {
    const side = ways[j]?.way ?? p.side;
    const lane = laneOf(f, p);
    return {
      side,
      lane,
      x: p.wall % f.floor.land.w,
      y: Math.floor(p.wall / f.floor.land.w),
      flow: flowAt(f, p),
      jam: !p.inward && p.count === p.cargo.length,
    };
  });
}

/** A pinned card is read every frame. Recount a floor only on edits or when
 * the next complete second reaches the meter. */
function reading(f: Factory) {
  const { draw, gives, seconds, input, output } = factoryRates(f);
  return { draw, gives, live: seconds > 0, input, output };
}
const readings = new WeakMap<Factory, { rev: number; second: number; at: ReturnType<typeof reading> }>();
function readMill(f: Factory) {
  const second = Math.floor(((f.yard.tick - (f.meter?.from ?? 0)) * 60) / MINUTE);
  const rev = f.yard.rev;
  const was = readings.get(f);
  if (was && was.rev === rev && was.second === second) return was.at;
  const at = reading(f);
  readings.set(f, { rev, second, at });
  return at;
}

export function millPrint(w: Yard, i: number, hover: { x: number; y: number } | null) {
  const f = w.inside ?? w.factories.get(i);
  if (!f) return;
  const plan = savedFactory(w, f.plan);
  const kind = f.yard.kind[f.tile];
  const lanes = lanesOf(f);
  const focus = w.inside ? (w.set[i] ?? -1) : lanes.findIndex((l) => l.jam);
  const nearby =
    hover && !w.inside && f.ports.length > 4
      ? f.ports.findIndex((p, j) => outerTile(f, j) === hover.x + hover.y * w.land.w && (p.count || lanes[j]?.flow))
      : -1;
  const pick = focus >= 0 ? focus : nearby;
  const { land } = f.floor;
  const pieces: number[] = [];
  for (let n = 0; n < f.floor.kind.length; n++)
    if (f.floor.kind[n] !== NONE && f.floor.kind[n] !== HATCH) pieces.push(n);
  return {
    id: factoryId(f),
    rates: readMill(f),
    name: plan?.name ?? "",
    hasPlans: w.factoryPlans.some((p) => p.kind === kind && p.walls === f.walls),
    version: f.version,
    lanes,
    pick,
    pieces,
    w: land.w,
    h: land.h,
  };
}
export type MillPrint = NonNullable<ReturnType<typeof millPrint>>;

/** A locator for the card, in floor order and yard order. It reads only the print,
 * so the two ends of the selected lane stay paired on a pinned card. */
function locator(m: MillPrint, follow?: (port: number) => void) {
  const { c, g } = makeCanvas(150, 64);
  const title = m.name || "Outside and inside";
  const note = el("span", "mill-note");
  let pick = m.pick;
  const size = m.lanes.length / 4;
  R(g, 0, 0, c.width, c.height, IRON[0]);
  R(g, 10, 12, 40, 40, INK);
  R(g, 12, 14, 36, 36, IRON[3]);
  for (let a = 1; a < size; a++) {
    R(g, 12 + (36 * a) / size, 14, 1, 36, IRON[1]);
    R(g, 12, 14 + (36 * a) / size, 36, 1, IRON[1]);
  }
  const sx = 64 / (m.w - 2),
    sy = 48 / (m.h - 2);
  R(g, 74, 6, 68, 52, INK);
  R(g, 76, 8, 64, 48, IRON[2]);
  for (const i of m.pieces) {
    R(
      g,
      76 + Math.floor(((i % m.w) - 1) * sx),
      8 + Math.floor((Math.floor(i / m.w) - 1) * sy),
      Math.floor(sx),
      Math.floor(sy),
      STEEL[2],
    );
  }
  for (const i of [0, 1, 2]) R(g, 57 + 4 * i, 31, 2, 2, STEEL[1]);
  const ends = m.lanes.map((l) => {
    const x = 30 + (DX[l.side] ?? 0) * 20 + (l.side & 1 ? ((l.lane + 0.5) * 36) / size - 18 : 0);
    const y = 32 + (DY[l.side] ?? 0) * 20 + (l.side & 1 ? 0 : ((l.lane + 0.5) * 36) / size - 18);
    const tx = 76 + Math.floor((l.x - 0.5) * sx);
    const ty = 8 + Math.floor((l.y - 0.5) * sy);
    return [
      [x, y],
      [tx, ty],
    ] as const;
  });
  const button = el(
    "button",
    "mill-follow",
    {
      type: "button",
      onpointermove: (e) => {
        if (e instanceof MouseEvent) highlight(nearest(e));
      },
      onpointerleave: () => highlight(m.pick),
      onkeydown: (e) => {
        if (!(e instanceof KeyboardEvent) || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        e.stopPropagation();
        highlight(pick < 0 ? 0 : (pick + (e.key === "ArrowRight" ? 1 : -1) + ends.length) % ends.length);
      },
      onclick: (e) => follow?.(e instanceof MouseEvent && e.detail ? nearest(e) : pick),
    },
    c,
  );
  function paint() {
    for (const [j, l] of m.lanes.entries()) {
      const use = j === pick;
      const pair = ends[j];
      if (!pair) continue;
      for (const [a, b] of pair) {
        R(g, a - 3, b - 3, 7, 7, use ? PAPER[1] : INK);
        R(
          g,
          a - 2,
          b - 2,
          5,
          5,
          l.jam ? CLAY[2] : use ? GOLD[1] : l.flow === "in" ? TEAL : l.flow === "out" ? GOLD[0] : IRON[4],
        );
        if (use) R(g, a - 1, b - 1, 3, 3, INK);
      }
    }
    const label = mouthName(m, pick);
    note.textContent = label || title;
    button.setAttribute("aria-label", label ? "Follow " + label : "Follow a wall opening");
  }
  c.className = "mill-locator";
  paint();
  if (!follow) {
    c.setAttribute("aria-label", "Outside on the left, floor on the right");
    return { body: c, note };
  }
  // Each half is a map. The whole area closest to an opening is its target.
  function nearest(e: MouseEvent): number {
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.x) * c.width) / rect.width;
    const y = ((e.clientY - rect.y) * c.height) / rect.height;
    let best = Infinity,
      at = m.pick;
    for (const [j, pair] of ends.entries()) {
      const [a, b] = pair[x < 65 ? 0 : 1];
      const distance = (x - a) ** 2 + (y - b) ** 2;
      if (distance < best) {
        best = distance;
        at = j;
      }
    }
    return at;
  }
  const highlight = (port: number) => {
    if (pick === port) return;
    pick = port;
    paint();
  };
  return { body: button, note };
}

function mouthName(m: MillPrint, pick: number) {
  const at = m.lanes[pick];
  return at
    ? compass[at.side] +
        " wall" +
        (m.lanes.length > 4 ? " · " + (at.lane + 1) : "") +
        (at.jam ? " · Backed up" : at.flow === "in" ? " · In" : at.flow === "out" ? " · Out" : "")
    : "";
}

function millBadge(side: number) {
  const pic = mill(side, "wait", 0).c;
  const { c, g } = makeCanvas(18, 19);
  g.imageSmoothingEnabled = false;
  g.drawImage(pic, 0, 4, pic.width, pic.height - 4, 0, 0, 18, 19);
  return c;
}

function rateRows({ live, input, output }: MillPrint["rates"]): Row[] {
  const row = (label: string, lines: HourlyRate[]) => ({
    label: label + " /h",
    things: lines.map((r) => ({ ref: itemRef(r.item), note: live ? num(r.actual) : num(r.plan) })),
  });
  return [
    ...(input.length ? [row(live ? "In" : "Needs", input)] : []),
    ...(output.length ? [row(live ? "Out" : "Makes", output)] : []),
  ];
}

function shell(side: number, dock: number): KindPage {
  return {
    picture: () => millBadge(side),
    slot: () => millBadge(side),
    draw(art, y, at) {
      const f = at.real ? y.factories.get(at.i) : undefined;
      const state = !at.powered ? "off" : at.working || f?.ports.some((p) => p.count) ? "work" : "wait";
      const s = mill(side, state, Math.floor(at.t * 5));
      at.stand(s, at.cx, at.foot, at.z, at.a);
      if (f) {
        const ways = waysOutOf(at, y.kind[at.i] ?? NONE, at.d);
        for (let j = 0; j < f.ports.length; j++) {
          const p = f.ports[j],
            way = ways[j];
          if (!p || !way) continue;
          const flow = flowAt(f, p);
          if (!flow) continue;
          const dx = DX[way.d] ?? 0,
            dy = DY[way.d] ?? 0;
          at.put(
            mouth(way.d, laneOf(f, p), !p.inward && p.count === p.cargo.length, false),
            way.x - dx - 8,
            way.y - dy - 8,
            at.z + 0.4,
            at.a,
          );
          const pic = art.m.pointer[(way.d + (flow === "in" ? 2 : 0)) & 3];
          if (pic) at.put(pic, way.x + dx * 4 - (pic.width >> 1), way.y + dy * 4 - (pic.height >> 1), at.z + 0.5, at.a);
        }
      }
      return at.foot - s.ay;
    },
    lamps: (_y, _i, x, foot, at, out) => out.push({ x, y: foot - 6, r: 18, power: at.bright * 0.5, reach: false }),
    standing: {
      stats: ({ mill }) =>
        mill
          ? [
              { label: "Draws", value: powerText(mill.rates.draw) },
              ...(mill.rates.gives ? [{ label: "Gives", value: powerText(mill.rates.gives) }] : []),
            ]
          : [],
      rows: ({ mill }) => (mill ? rateRows(mill.rates) : []),
      actions: (_art, p, h) => {
        const m = p.mill;
        return m
          ? [
              { label: "Step inside", on: () => h.mill.inside(m.id, m.pick) },
              { label: "Rates", look: "wood sm", on: () => h.mill.rates(m.id) },
              ...(m.hasPlans ? [{ label: "Replace layout", look: "wood sm", on: () => h.mill.replace(m.id) }] : []),
            ]
          : [];
      },
      blocks: (p, h) => {
        const m = p.mill;
        return m ? [locator(m, h && !p.visiting ? (port) => h.mill.inside(m.id, port) : undefined)] : [];
      },
    },
    faces: true,
    map: [IRON[4], IRON[1]],
    dot: GOLD[0],
    dock,
  };
}

export const factory = shell(1, 28);
export const factory2 = shell(2, 28.1);
export const factory3 = shell(3, 28.2);

export const hatch: KindPage = {
  picture: () => mouth(0, 0, false, true),
  draw(art, y, at) {
    const f = y.inside;
    const p = f?.ports[y.set[at.i] ?? -1];
    if (!p || !f) return null;
    const lane = laneOf(f, p);
    const flow = flowAt(f, p);
    const jam = !p.inward && p.count === p.cargo.length;
    const pic = flow
      ? roller(flow === "in" ? at.d : ([2, 3, 0, 1] as const)[at.d], flow === "in", at.t)
      : mouth(at.d, lane, false, true);
    at.put(pic, at.x, at.top, at.z, at.a);
    const item = p.count ? (p.cargo[0] ?? NONE) : (y.item[p.inner] ?? NONE);
    const good = isItem(item) ? art.item(item) : null;
    const x = at.cx - (DX[at.d] ?? 0) * 16,
      top = at.top + 8 - (DY[at.d] ?? 0) * 16;
    at.put(laneLabel(lane, flow, jam), x - 7, top - 7, at.z + 0.4, at.a);
    if (good) at.put(good, x - (good.width >> 1), top - (good.height >> 1), at.z + 0.5, at.a);
    else {
      const pip = art.m.pointerLit[flow === "out" ? (at.d + 2) & 3 : at.d];
      if (pip && flow) at.put(pip, x - (pip.width >> 1), top - (pip.height >> 1), at.z + 0.5, at.a);
    }
    return null;
  },
  standing: {
    actions: (_art, { mill }, h) =>
      mill
        ? [
            { label: "See outside", on: () => h.mill.outside(mill.pick) },
            { label: "Rates", look: "wood sm", on: () => h.mill.rates(mill.id) },
          ]
        : [],
    blocks: (p, h) => (p.mill ? [locator(p.mill, h && !p.visiting ? h.mill.outside : undefined)] : []),
  },
  map: [GOLD[1], IRON[0]],
  dot: GOLD[1],
};
