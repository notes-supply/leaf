import type { StreetInput } from "@sequoia-leaf/core";
import { teacherAt, workshop } from "@sequoia-leaf/core/places.ts";
import { BAY, garage, tyreRadius } from "@sequoia-leaf/country/city/buggy.ts";
import { PLACES } from "@sequoia-leaf/country/city/neighbours.ts";
import { near } from "@sequoia-leaf/country/city/range.ts";
import { shopTrail, type Streets, threshold, trailTo, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import { FOOT, SQUARE, TILE_PX } from "@sequoia-leaf/factory";
import { patterns } from "@sequoia-leaf/factory/field.ts";
import { BARK, CORAL, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";
import { facadeBounds, type Shop } from "@sequoia-leaf/world/city";

import { BOARD, SIGN_WORDS_AT, signBoard } from "../art/gate-sign.ts";
import { spr } from "../art/pal.ts";
import { trackMark } from "../city/clearing.ts";
import { emblem } from "../city/signs.ts";
import { atOnce } from "../steps.ts";
import type { Label } from "./card.ts";

const boards = new Map<string, HTMLCanvasElement>();
function board(text: string, paint: (g: Ctx) => void, icon = false) {
  const key = icon ? "icon/" + text : text;
  const saved = boards.get(key);
  if (saved) return saved;
  const w = icon ? 16 : widthOf(makeCanvas(1, 1).g, text, 1) + 19;
  const { c, g } = makeCanvas(w, BOARD);
  signBoard(g, w);
  paint(g);
  if (!icon) write(g, text, 15, SIGN_WORDS_AT, { px: 1, colour: INK, shadow: false });
  const sign = spr(c, w >> 1, BOARD).c;
  boards.set(key, sign);
  return sign;
}

function stop(text: string, at: Pt, walk: StreetInput, paint: (g: Ctx) => void, icon = false): Label {
  const x = at.x / 16,
    y = at.y / 16;
  return {
    x,
    y,
    text,
    walk,
    sign: board(text, paint, icon),
    otherwise: [
      { x, y, way: "down" },
      { x, y, way: "left" },
      { x, y, way: "right" },
    ],
  };
}

export function doorUnder(shops: readonly Shop[], at: Pt) {
  const shop = shops.findLast((lot) => {
    if (at.x < lot.x || at.x >= lot.x + lot.w || at.y >= lot.y + lot.h) return false;
    return at.y >= facadeBounds(lot).y;
  });
  return shop ? shopTrail(shop.use, shop.town) : undefined;
}

export function waypoint(streets: Streets, car: Walk["car"], at: Pt): Label | null {
  const edge = car?.driving ? Math.ceil(tyreRadius(car.model)) + FOOT : FOOT;
  const place = near(streets.places, at);
  let point: Pt | null = null;
  let best = Infinity;
  const tryAt = (x: number, y: number) => {
    const d = (x - at.x) ** 2 + (y - at.y) ** 2;
    if (d >= best || !streets.room(x, y, edge) || near(streets.places, { x, y }) !== place) return;
    point = { x, y };
    best = d;
  };
  tryAt(at.x, at.y);
  if (!point) {
    const reach = 3 * TILE_PX;
    for (let i = -reach; i <= reach; i += SQUARE)
      for (let j = -reach; j <= reach; j += SQUARE) tryAt(at.x + i, at.y + j);
  }
  if (!point) return null;
  const text = (car?.driving ? "Drive" : "Walk") + (place?.danger ? " · PvP" : " here");
  const mark = (p: Pt) =>
    stop(text, p, { kind: "travel", x: p.x, y: p.y, ...(place?.danger ? { pvp: place.id } : {}) }, (g) => {
      R(g, 5, 2, 1, 9, INK);
      R(g, 6, 2, 5, 5, INK);
      R(g, 11, 3, 2, 3, INK);
      R(g, 6, 3, 4, 3, place?.danger ? CORAL : GOLD[0]);
      R(g, 10, 4, 2, 1, place?.danger ? CORAL : GOLD[0]);
      R(g, 4, 10, 3, 1, BARK[2]);
    });
  return { ...mark(point), keep: true };
}

function wheel(g: Ctx) {
  ell(g, 8, 6, 5, 5, INK);
  ell(g, 8, 6, 3, 3, BARK[3]);
  R(g, 7, 5, 2, 2, INK);
}

const boardsByStreet = new WeakMap<Streets, { trails: Label[]; shops: Label[]; arrival: Label[] }>();

export function* prepareLandmarks(streets: Streets) {
  const trails: Label[] = [],
    shops: Label[] = [],
    arrival: Label[] = [];
  for (const p of streets.places) {
    trails.push(
      stop(p.name + (p.danger ? " · PvP" : ""), p.post, { kind: "track", index: p.id }, (g) =>
        trackMark(g, p.beast, 8, 6, p.danger ? CORAL : BARK[1]),
      ),
    );
    yield;
  }
  for (const shop of streets.shops) {
    const place = PLACES[shop.use];
    const local = shop.town !== undefined;
    const door = threshold(shop);
    (!local && place.address === 0 ? arrival : shops).push(
      stop(
        place.name,
        local ? { x: door.x, y: door.y - 76 } : door,
        { kind: "track", index: shopTrail(shop.use, shop.town) },
        (g) => g.drawImage(emblem(shop.use), 1, 1),
        local,
      ),
    );
    yield;
  }
  const host = teacherAt(workshop.id);
  if (host) arrival.push(stop(garage, BAY, { kind: "track", index: trailTo[host] }, wheel));
  const signs = { trails, shops, arrival };
  boardsByStreet.set(streets, signs);
  return signs;
}

export function landmarks(streets: Streets, car: Walk["car"], scale: number): Label[] {
  if (scale >= 10.24) return [];
  const parking =
    car && !car.driving ? [stop(patterns[car.model].name, car, { kind: "track", index: trailTo.car }, wheel)] : [];
  if (scale < 0.6) return parking;
  const { trails, shops, arrival } = boardsByStreet.get(streets) ?? atOnce(prepareLandmarks(streets));
  return scale < 1.5 ? [...parking, ...trails] : [...arrival, ...parking, ...trails, ...shops];
}
