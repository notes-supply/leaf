/**
 * A fast merge may take a belt's or a tunnel's thing in before that line steps (`takeCrossing`, from
 * as far back as the line's first tile). The line then steps as if the thing had gone on in its own
 * step (`recordExit`). It keeps the same room and pull behind it as a normal exit gives, from
 * where the thing landed. Each case runs one tick from the same yard twice: once with the merge taking
 * the thing in early (`takeReady`), once leaving it to go on as its line steps; and compares the line's
 * room, its pull and where the thing landed.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { MERGING } from "../src/transport.ts";
import { takeReady } from "../src/transport/arrival.ts";
import { stepSegment } from "../src/transport/line.ts";
import { stepTunnel } from "../src/transport/tunnel.ts";
import { DELIVERY, wireOf } from "../src/wire.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const G = 8;
const SIDE = F.item("stone");
const ROW = F.item("plank");

/**
 * A grade 8 merge at (10, 8), a belt tile running east to the depot, with a belt behind it and a line
 * into it from the north: two or three belts, or a tunnel under one tile whose far mouth is beside the merge.
 * The line holds one thing at the edge of its first or second tile.
 */
function yard(tunnel: boolean, inside: boolean): F.Yard {
  const y = F.create({ land: bareLand(40, 20, [], [36, 8]), tier: 9, seed: 1 });
  for (let x = 6; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: G });
  if (tunnel) must(y, { do: "stand", pieces: [{ kind: "tunnel", x: 10, y: 5, dir: 1, span: 1, grade: G }] });
  else
    for (const z of inside ? [5, 6, 7] : [6, 7]) must(y, { do: "build", kind: "belt", x: 10, y: z, dir: 1, grade: G });
  if (tunnel && inside) {
    y.tunnels.under[0] = SIDE;
    y.tunnels.along[0] = F.ACROSS;
  } else {
    const first = F.at(y, 10, tunnel ? 5 : 6);
    y.item[first] = SIDE;
    y.prog[first] = F.ACROSS;
  }
  F.changed(y);
  return y;
}

/**
 * One tick of the merge, then of its line from the north: whether the merge took the line's thing in
 * early, the line's room and pull, and where the thing came to on the merge's line. With `short`, a
 * thing from behind comes in first, so the line's thing lands short of where it reaches.
 */
function tick(tunnel: boolean, short: boolean, early: boolean, inside: boolean) {
  const y = yard(tunnel, inside);
  const w = wireOf(y);
  const mergeTile = F.at(y, 10, 8);
  const merge = w.nodeOf[mergeTile] ?? -1;
  const end = F.at(y, 10, 7);
  const line = w.nodeOf[tunnel ? F.at(y, 10, 5) : end] ?? -1;
  const ways = w.waysIn[merge] ?? 0;
  expect((ways & MERGING) !== 0).toBe(true);
  // The merge steps taking nothing in; then, early, it takes the line's thing in (`takeReady`).
  w.waysIn[merge] = ways & ~MERGING;
  w.phase = (w.phase + 1) & 255 || 1;
  stepSegment(y, merge, w, w.waiting, DELIVERY);
  if (short) DELIVERY.hand(y, mergeTile, ROW, 2, 36, F.CARRY[G] ?? 0, false, w, 0);
  if (early) {
    w.waysIn[merge] = ways;
    takeReady(y, mergeTile, merge, w, DELIVERY);
  }
  const taken = (tunnel && inside ? y.tunnels.under[0] : y.item[F.at(y, 10, tunnel ? 5 : 6)]) === F.NONE;
  if (tunnel) stepTunnel(y, end, w, w.waiting, DELIVERY);
  else stepSegment(y, line, w, w.waiting, DELIVERY);
  let landed = -1;
  for (let x = 10; x <= 34; x++)
    if (y.item[F.at(y, x, 8)] === SIDE) landed = (x - 10) * F.ACROSS + (y.prog[F.at(y, x, 8)] ?? 0);
  return { taken, room: w.nodeHeadroom[line], pull: w.nodePull[line], landed };
}

describe("an early take leaves the line as a normal exit does", () => {
  for (const tunnel of [false, true])
    for (const inside of [false, true])
      for (const short of [false, true])
        test(`${tunnel ? "tunnel" : "belt"} ${inside ? "interior" : "entry"}, ${short ? "landing short of where it reaches" : "a thing that waited, pulled up"}`, () => {
          const early = tick(tunnel, short, true, inside);
          const normal = tick(tunnel, short, false, inside);
          // At grade VIII an empty belt pulls a waiting item two tiles in.
          // With the row already at 36, only 12 remain behind it. The next item
          // in either feeder must stay a whole tile behind that same landing.
          const end = (tunnel || inside ? 3 : 2) * F.ACROSS;
          const landed = short ? 36 - F.ACROSS : 2 * F.ACROSS;
          expect([normal.landed, normal.room]).toEqual([landed, end + landed - F.ACROSS]);
          expect([early.taken, normal.taken]).toEqual([true, false]);
          expect({ room: early.room, pull: early.pull, landed: early.landed }).toEqual({
            room: normal.room,
            pull: normal.pull,
            landed: normal.landed,
          });
        });
});
