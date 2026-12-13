/**
 * The Factory on the page (the rules' box, `kinds/box.ts`): one of its member's designs done in nine
 * tiles, drawn as a whole line under one roof (`art/factory.ts`), what it makes on boards over the
 * doors it leaves by. A brass pointer lies on each way out it uses (one thing leaves by the middle of
 * its front, two by the ends, three by all three). In hand, before it is paid for, each way out wears
 * its thing's picture and each tile of its back and sides one of the things it takes, so belts are
 * lined up first.
 *
 * Its card is a data card: its design by name (what it makes and how fast), what it makes and takes a
 * minute at its clock, and what it draws. Its clock runs down only (the rules refuse more than 100%).
 */
import {
  BOX,
  boxDesignAt,
  type Design,
  designOf,
  designReading,
  DX,
  DY,
  type Item,
  type Measured,
  paceOf,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Row, Stat } from "@sequoia-leaf/kit/card.ts";
import { BARK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { perMinute, powerText } from "@sequoia-leaf/kit/say.ts";

import { factoryOf, factorySmall, type FactoryState } from "../art/factory.ts";
import { waysOutOf } from "../big.ts";
import { itemRef } from "../ui/refs.ts";
import type { Drawn, KindPage } from "./kind.ts";

/** What a design gives and takes, and the way out each thing it gives leaves by: worked out once a measurement. */
interface Ports {
  readonly outs: readonly Item[];
  readonly ins: readonly Item[];
  readonly ports: readonly number[];
}
const PORTS = new WeakMap<Measured, Ports>();
function portsOf(d: Design): Ports {
  const had = PORTS.get(d.made);
  if (had) return had;
  const r = designReading(d);
  const made = {
    outs: r.outs.map((o) => o.item).slice(0, 3),
    ins: r.ins.map((o) => o.item),
    ports: [...paceOf(d.made).ports],
  };
  PORTS.set(d.made, made);
  return made;
}

/** The design a Factory drawn does: the one standing there, or in hand the one chosen for it. */
const designAt = (y: Yard, at: Drawn): Design | null =>
  designOf(y, at.real ? boxDesignAt(y, at.i) : (at.design ?? boxDesignAt(y, at.i)));

/** Things a minute, as a card's row. */
const row = (label: string, list: readonly { readonly item: Item; readonly a: number }[]): Row[] =>
  list.length === 0 ? [] : [{ label, things: list.map((t) => ({ ref: itemRef(t.item), note: perMinute(t.a) })) }];

/** In hand: a thing's picture a little way out from each way out, and on each tile of its back and sides one of the things it takes with a pointer in. */
function portsInHand(art: Parameters<NonNullable<KindPage["draw"]>>[0], at: Drawn, ports: Ports): void {
  const put = (pic: HTMLCanvasElement | undefined, x: number, y: number): void => {
    if (pic) at.put(pic, Math.round(x - pic.width / 2), Math.round(y - pic.height / 2), at.z + 0.6, at.a);
  };
  const ways = waysOutOf(at, BOX, at.d);
  ports.outs.forEach((thing, n) => {
    const way = ways[ports.ports[n] ?? -1];
    if (way) put(art.item(thing), way.x + (DX[way.d] ?? 0) * 9, way.y + (DY[way.d] ?? 0) * 9);
  });
  if (ports.ins.length === 0) return;
  const [cx, cy] = [at.x + at.w / 2, at.top + at.h / 2];
  let n = 0;
  for (const turn of [2, 3, 1]) {
    const side = (at.d + turn) & 3;
    const [dx, dy] = [DX[side] ?? 0, DY[side] ?? 0];
    for (const along of [-16, 0, 16]) {
      const [x, y] = [cx + dx * (at.w / 2) - dy * along, cy + dy * (at.h / 2) + dx * along];
      // The pointer lies on the edge pointing in; the thing waits a tile's half outside it.
      put(art.m.pointer[(side + 2) & 3], x - dx * 3, y - dy * 3);
      const thing = ports.ins[n % ports.ins.length];
      if (thing !== undefined) put(art.item(thing), x + dx * 9, y + dy * 9);
      n++;
    }
  }
}

export const box: KindPage = {
  picture: (p) => factoryOf(p.item, [], "wait", 0).c,
  slot: factorySmall,
  draw(art, y, at) {
    const d = designAt(y, at);
    const ports = d ? portsOf(d) : null;
    // At work while it works, and while what it made waits for room ahead, as a hall is.
    const run = at.real ? y.boxes.get(at.i) : undefined;
    const waits = run?.made.some((n) => n > 0) === true;
    const state: FactoryState = !at.powered && at.real ? "off" : at.working || (at.powered && waits) ? "work" : "wait";
    at.stand(factoryOf(art.item, ports?.outs ?? [], state, Math.floor(at.t * 4)), at.cx, at.foot, at.z, at.a);
    if (ports) {
      const ways = waysOutOf(at, BOX, at.d);
      ports.outs.forEach((_, n) => {
        const way = ways[ports.ports[n] ?? -1];
        const pic = way && art.m.pointer[way.d];
        if (way && pic) at.put(pic, way.x - (pic.width >> 1), way.y - (pic.height >> 1), at.z + 0.4, at.a);
      });
      if (!at.real) portsInHand(art, at, ports);
    }
    return at.foot - 60;
  },
  standing: {
    actions: (_art, p, hands) => {
      const id = p.factory?.inside;
      return id == null ? [] : [{ label: "Step inside", on: () => hands.design.inside(id, { x: p.x, y: p.y }) }];
    },
    said: (p) => (p.factory ? `${p.factory.said}.` : ""),
    rows: (p) => (p.factory ? [...row("Makes", p.factory.makes), ...row("Takes", p.factory.takes)] : []),
    stats: (p): Stat[] => (p.factory ? [{ label: "Draws", value: powerText(p.factory.draws) }] : []),
  },
  faces: true,
  map: [BARK[3], BARK[1]],
  dot: PAPER[1],
  dock: 28,
};
