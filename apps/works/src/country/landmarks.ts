import type { StreetInput } from "@sequoia-leaf/core";
import { teacherAt, workshop } from "@sequoia-leaf/core/places.ts";
import { BAY, garage } from "@sequoia-leaf/country/city/buggy.ts";
import { PLACES } from "@sequoia-leaf/country/city/neighbours.ts";
import { shopTrail, type Streets, threshold, trailTo, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import { patterns } from "@sequoia-leaf/factory/field.ts";
import { BARK, CORAL, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { BOARD, SIGN_WORDS_AT, signBoard } from "../art/gate-sign.ts";
import { spr } from "../art/pal.ts";
import { trackMark } from "../city/clearing.ts";
import { emblem } from "../city/signs.ts";
import type { Label } from "./card.ts";

const boards = new Map<string, HTMLCanvasElement>();
function board(text: string, paint: (g: Ctx) => void) {
  const saved = boards.get(text);
  if (saved) return saved;
  const w = widthOf(makeCanvas(1, 1).g, text, 1) + 19;
  const { c, g } = makeCanvas(w, BOARD);
  signBoard(g, w);
  paint(g);
  write(g, text, 15, SIGN_WORDS_AT, { px: 1, colour: INK, shadow: false });
  const sign = spr(c, w >> 1, BOARD).c;
  boards.set(text, sign);
  return sign;
}

function stop(text: string, at: Pt, walk: StreetInput, paint: (g: Ctx) => void): Label {
  const x = at.x / 16,
    y = at.y / 16;
  return {
    x,
    y,
    text,
    walk,
    sign: board(text, paint),
    otherwise: [
      { x, y, way: "down" },
      { x, y, way: "left" },
      { x, y, way: "right" },
    ],
  };
}

function wheel(g: Ctx) {
  ell(g, 8, 6, 5, 5, INK);
  ell(g, 8, 6, 3, 3, BARK[3]);
  R(g, 7, 5, 2, 2, INK);
}

/** The map leaves room for homes and towns before it names individual doors. */
export function landmarks(streets: Streets, car: Walk["car"], scale: number): Label[] {
  const list: Label[] = [];
  if (scale >= 10.24) return list;
  if (car && !car.driving) list.push(stop(patterns[car.model].name, car, { kind: "track", index: trailTo.car }, wheel));
  if (scale < 0.6) return list;
  for (const p of streets.places) {
    list.push(
      stop(p.name + (p.danger ? " · PvP" : ""), p.post, { kind: "track", index: p.id }, (g) =>
        trackMark(g, p.beast, 8, 6, p.danger ? CORAL : BARK[1]),
      ),
    );
  }
  if (scale >= 1.5) {
    // At the lobby entrance the inn is the first place to read. A wider garage
    // board otherwise covers its door at the phone's neighbourhood scale.
    for (const shop of streets.shops) {
      const door = threshold(shop);
      const label = stop(PLACES[shop.use].name, door, { kind: "track", index: shopTrail(shop.use) }, (g) =>
        g.drawImage(emblem(shop.use), 1, 1),
      );
      if (PLACES[shop.use].address === 0) list.unshift(label);
      else list.push(label);
    }
    const host = teacherAt(workshop.id);
    if (host) list.splice(1, 0, stop(garage, BAY, { kind: "track", index: trailTo[host] }, wheel));
  }
  return list;
}
